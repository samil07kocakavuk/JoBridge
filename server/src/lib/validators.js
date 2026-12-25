import path from 'node:path';
import { z } from 'zod';

/**
 * Returns true if the value parses as an http: or https: URL with a non-empty host.
 */
export function isHttpUrl(value) {
  const text = String(value ?? '').trim();
  if (!text) return false;
  try {
    const parsed = new URL(text);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Sanitizes a raw URL string, returning a normalized http(s) URL or null.
 */
export function cleanUrl(value, maxLength = 500) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, maxLength);
  if (!text) return null;
  try {
    const parsed = new URL(text);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Zod schema requiring a valid http:// or https:// URL within maxLength.
 */
export function httpUrlSchema({
  max = 500,
  message = 'Geçerli bir URL gir',
  maxMessage = 'URL çok uzun',
  schemeMessage = 'URL yalnızca http:// veya https:// olabilir'
} = {}) {
  return z
    .string()
    .trim()
    .max(max, maxMessage)
    .url(message)
    .refine(isHttpUrl, { message: schemeMessage });
}

/**
 * Zod schema allowing an http(s) URL, empty string, null, or undefined.
 */
export function optionalHttpUrlSchema(options = {}) {
  return z.union([httpUrlSchema(options), z.literal(''), z.null()]).optional();
}

function hasControlCharacters(value) {
  for (let idx = 0; idx < value.length; idx += 1) {
    const code = value.charCodeAt(idx);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

/**
 * Checks that a redirect/return path is strictly app-relative (starts with single '/'),
 * containing no scheme, protocol-relative '//', backslash '/\' or control characters.
 */
export function isSafeRelativePath(value) {
  if (typeof value !== 'string') return false;
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) {
    return false;
  }
  if (value.includes('\\') || hasControlCharacters(value)) {
    return false;
  }
  return true;
}

/**
 * Normalizes an HTTP(S) origin string (protocol + host + optional port), returning '' if invalid.
 */
export function normalizeHttpOrigin(value) {
  if (!value || typeof value !== 'string') return '';
  try {
    const parsed = new URL(value.trim());
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

/**
 * Validates an untrusted return/redirect origin against an allowlist of origins,
 * returning the normalized origin or fallbackOrigin.
 */
export function sanitizeReturnOrigin(
  origin,
  allowedOrigins = [],
  fallbackOrigin = 'http://localhost:5173'
) {
  const normalizedFallback = normalizeHttpOrigin(fallbackOrigin) || 'http://localhost:5173';
  const normalizedAllowed = Array.isArray(allowedOrigins)
    ? allowedOrigins.map(normalizeHttpOrigin).filter(Boolean)
    : [];
  const normalizedOrigin = normalizeHttpOrigin(origin);
  if (!normalizedOrigin) return normalizedFallback;
  return normalizedAllowed.includes(normalizedOrigin) ? normalizedOrigin : normalizedFallback;
}

/**
 * Sanitizes an untrusted app-relative return/redirect path, returning defaultPath if unsafe.
 */
export function sanitizeReturnPath(returnPath, defaultPath = '') {
  if (typeof returnPath !== 'string') return defaultPath;
  const trimmed = returnPath.trim();
  return isSafeRelativePath(trimmed) ? trimmed : defaultPath;
}

/**
 * Verifies that targetPath resolves strictly inside rootDir (preventing prefix bypasses
 * like /uploads/company-evil matching /uploads/company).
 */
export function isPathInsideRoot(targetPath, rootDir) {
  if (!targetPath || !rootDir) return false;
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(targetPath);
  const rootPrefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : `${resolvedRoot}${path.sep}`;
  return resolvedTarget.startsWith(rootPrefix);
}
