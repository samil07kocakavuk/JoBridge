function decodeHtmlEntities(value) {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&hellip;/gi, '…')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

/**
 * Formats a Date or date-like value as a MySQL DATETIME(3) UTC string, or null if empty.
 */
export function toSqlDate(value) {
  if (value === null || value === undefined || value === '') return null;
  return new Date(value).toISOString().slice(0, 23).replace('T', ' ');
}

/**
 * Formats a Date or date-like value as an ISO-8601 UTC string, or null if empty.
 */
export function toIso(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

/**
 * Safely parses a JSON string (or returns already-parsed objects), falling back on null/undefined/error.
 */
export function parseJson(value, fallback = null) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return value;
}

/**
 * Strips HTML tags, decodes common HTML entities, and normalizes whitespace.
 */
export function stripHtml(value) {
  return decodeHtmlEntities(String(value ?? '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
}

/**
 * Fixes UTF-8 filenames mojibaked as latin1 by multipart/form-data (multer).
 * Example: "Ä°smail_Ã–zgeÃ§miÅŸ.pdf" -> "İsmail_Özgeçmiş.pdf".
 */
export function decodeUploadFilename(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  if (!/[\u00C2-\u00F4][\u0080-\u00BF]/.test(value)) return value;
  try {
    const decoded = Buffer.from(value, 'latin1').toString('utf8');
    if (decoded.includes('\uFFFD')) return value;
    return decoded;
  } catch {
    return value;
  }
}
