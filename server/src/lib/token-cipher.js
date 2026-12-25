import crypto from 'node:crypto';
import { config } from '../config.js';
import { AppError } from './errors.js';

const PREFIX = 'enc:v1:';
const KEY_HEX_PATTERN = /^[0-9a-f]{64}$/i;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

function key() {
  const value = String(config.security.tokenEncryptionKey ?? '').trim();
  if (!value) {
    throw new AppError(
      'TOKEN_ENCRYPTION_NOT_CONFIGURED',
      'TOKEN_ENCRYPTION_KEY yapılandırılmamış',
      503
    );
  }
  if (!KEY_HEX_PATTERN.test(value)) {
    throw new AppError(
      'TOKEN_ENCRYPTION_INVALID_KEY',
      'TOKEN_ENCRYPTION_KEY 64 karakter hex (32 byte) olmalı',
      503
    );
  }
  return Buffer.from(value, 'hex');
}

export function encryptToken(value) {
  if (value == null || value === '') return value;
  if (String(value).startsWith(PREFIX)) return value;

  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv, {
    authTagLength: AUTH_TAG_BYTES
  });
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptToken(value) {
  if (value == null || value === '') return value;
  const raw = String(value);
  if (!raw.startsWith(PREFIX)) return raw;

  const parts = raw.slice(PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new AppError('TOKEN_CIPHERTEXT_INVALID', 'Şifreli token biçimi geçersiz', 500);
  }
  try {
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const encrypted = Buffer.from(parts[2], 'base64');
    if (iv.length !== IV_BYTES || tag.length !== AUTH_TAG_BYTES) {
      throw new AppError('TOKEN_CIPHERTEXT_INVALID', 'Şifreli token biçimi geçersiz', 500);
    }
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv, {
      authTagLength: AUTH_TAG_BYTES
    });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('TOKEN_DECRYPT_FAILED', 'Token çözülemedi', 500);
  }
}

export function isEncryptedToken(value) {
  return String(value ?? '').startsWith(PREFIX);
}
