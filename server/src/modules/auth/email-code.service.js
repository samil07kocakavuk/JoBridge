import crypto from 'node:crypto';
import { pool } from '../../db.js';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';

export const CODE_TTL_MS = 10 * 60 * 1000;
export const RESEND_COOLDOWN_MS = 60 * 1000;
export const MAX_ATTEMPTS = 5;

const ALLOWED_TABLES = new Set(['email_verification_codes', 'password_reset_codes']);

function assertTable(table) {
  if (!ALLOWED_TABLES.has(table)) {
    throw new Error(`Unsupported OTP table: ${table}`);
  }
  return table;
}

export function toSqlDate(value) {
  return new Date(value).toISOString().slice(0, 23).replace('T', ' ');
}

export function parseUtcDate(value) {
  if (value instanceof Date) return value;
  const raw = String(value ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(raw)) {
    return new Date(`${raw.replace(' ', 'T')}Z`);
  }
  return new Date(raw);
}

export function hashOtpCode(userId, code, prefix = '') {
  return crypto
    .createHmac('sha256', config.jwtSecret)
    .update(`${prefix}${userId}:${code}`)
    .digest('hex');
}

export function safeEqual(left, right) {
  const a = Buffer.from(String(left), 'utf8');
  const b = Buffer.from(String(right), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function normalizeSixDigitCode(code, invalidErrorCode) {
  const value = String(code ?? '').trim();
  if (!/^\d{6}$/.test(value)) {
    throw new AppError(invalidErrorCode, '6 haneli doğrulama kodunu girin', 400);
  }
  return value;
}

export async function issueOtpCode({
  table,
  userId,
  email,
  hashPrefix = '',
  sendCode
}) {
  const safeTable = assertTable(table);

  const [existing] = await pool.execute(
    `SELECT sent_at, expires_at, used_at FROM ${safeTable} WHERE user_id = ? LIMIT 1`,
    [userId]
  );
  if (existing[0]?.sent_at) {
    const elapsed = Date.now() - parseUtcDate(existing[0].sent_at).getTime();
    if (elapsed < RESEND_COOLDOWN_MS) {
      const retryAfterSeconds = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
      const codeAlreadyActive = Boolean(
        !existing[0].used_at &&
          existing[0].expires_at &&
          parseUtcDate(existing[0].expires_at).getTime() > Date.now()
      );
      throw new AppError(
        'MAIL_RESEND_COOLDOWN',
        `Yeni kod için ${retryAfterSeconds} saniye bekleyin`,
        429,
        { retryAfterSeconds, codeAlreadyActive }
      );
    }
  }

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const codeHash = hashOtpCode(userId, code, hashPrefix);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CODE_TTL_MS);

  await pool.execute(
    `INSERT INTO ${safeTable}
       (user_id, code_hash, expires_at, attempts, sent_at, used_at)
     VALUES (?, ?, ?, 0, ?, NULL)
     ON DUPLICATE KEY UPDATE
       code_hash = VALUES(code_hash),
       expires_at = VALUES(expires_at),
       attempts = 0,
       sent_at = VALUES(sent_at),
       used_at = NULL`,
    [userId, codeHash, toSqlDate(expiresAt), toSqlDate(now)]
  );

  const expiresMinutes = Math.round(CODE_TTL_MS / 60000);
  const delivery = await sendCode({ to: email, code, expiresMinutes });

  return {
    sent: true,
    delivery,
    expiresAt: expiresAt.toISOString(),
    cooldownSeconds: Math.round(RESEND_COOLDOWN_MS / 1000)
  };
}

export async function verifyOtpCode({
  table,
  userId,
  code,
  hashPrefix = '',
  errorCodes
}) {
  const safeTable = assertTable(table);
  const value = normalizeSixDigitCode(code, errorCodes.invalid);

  const [rows] = await pool.execute(
    `SELECT * FROM ${safeTable} WHERE user_id = ? LIMIT 1`,
    [userId]
  );
  const record = rows[0];
  if (!record) {
    throw new AppError(errorCodes.notFound, 'Doğrulama kodu bulunamadı; yeni kod isteyin', 404);
  }
  if (record.used_at) {
    throw new AppError(errorCodes.used, 'Bu kod daha önce kullanıldı', 400);
  }
  if (parseUtcDate(record.expires_at).getTime() <= Date.now()) {
    throw new AppError(errorCodes.expired, 'Doğrulama kodunun süresi doldu; yeni kod isteyin', 400);
  }
  if (Number(record.attempts) >= MAX_ATTEMPTS) {
    throw new AppError(errorCodes.locked, 'Çok fazla hatalı deneme; yeni kod isteyin', 429);
  }

  const expected = hashOtpCode(userId, value, hashPrefix);
  if (!safeEqual(record.code_hash, expected)) {
    await pool.execute(
      `UPDATE ${safeTable} SET attempts = attempts + 1 WHERE user_id = ?`,
      [userId]
    );
    const remainingAttempts = Math.max(0, MAX_ATTEMPTS - (Number(record.attempts) + 1));
    throw new AppError(errorCodes.invalid, 'Doğrulama kodu hatalı', 400, {
      remainingAttempts
    });
  }

  return { record, now: new Date() };
}

export async function markOtpCodeUsed({ table, userId, usedAt = new Date() }) {
  const safeTable = assertTable(table);
  await pool.execute(
    `UPDATE ${safeTable} SET used_at = ? WHERE user_id = ?`,
    [toSqlDate(usedAt), userId]
  );
}
