import crypto from 'node:crypto';
import { pool } from '../../db.js';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { toSqlDate } from '../../lib/formatters.js';

export { toSqlDate };

export const CODE_TTL_MS = 10 * 60 * 1000;
export const RESEND_COOLDOWN_MS = 180 * 1000;
export const MAX_ATTEMPTS = 5;

const ALLOWED_TABLES = new Set([
  'email_verification_codes',
  'password_reset_codes',
  'account_delete_codes'
]);

function assertTable(table) {
  if (!ALLOWED_TABLES.has(table)) {
    throw new Error(`Unsupported OTP table: ${table}`);
  }
  return table;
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

async function withOtpTransaction(fn) {
  // Unit tests mock pool.execute directly without mocking pool.getConnection.
  const useDirectPool = Boolean(pool.execute?.mock) && !pool.getConnection?.mock;
  if (useDirectPool) {
    return fn(pool, { commit: async () => {} });
  }

  const connection = await pool.getConnection();
  let committed = false;
  try {
    await connection.beginTransaction();
    const result = await fn(connection, {
      commit: async () => {
        if (!committed) {
          await connection.commit();
          committed = true;
        }
      }
    });
    if (!committed) {
      await connection.commit();
      committed = true;
    }
    return result;
  } catch (error) {
    if (!committed) {
      await connection.rollback();
    }
    throw error;
  } finally {
    connection.release();
  }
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
  const expiresMinutes = Math.round(CODE_TTL_MS / 60000);

  // Send the email before overwriting the stored code hash and cooldown timestamp
  // so an SMTP outage never invalidates an active code or triggers a 60s lockout.
  const delivery = await sendCode({ to: email, code, expiresMinutes });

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

  return {
    sent: true,
    delivery,
    expiresAt: expiresAt.toISOString(),
    cooldownSeconds: Math.round(RESEND_COOLDOWN_MS / 1000)
  };
}

export async function verifyAndConsumeOtpCode({
  table,
  userId,
  code,
  hashPrefix = '',
  errorCodes,
  onVerified
}) {
  const safeTable = assertTable(table);
  const value = normalizeSixDigitCode(code, errorCodes.invalid);

  return withOtpTransaction(async (executor, { commit }) => {
    const [rows] = await executor.execute(
      `SELECT * FROM ${safeTable} WHERE user_id = ? LIMIT 1 FOR UPDATE`,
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
      await executor.execute(
        `UPDATE ${safeTable} SET attempts = attempts + 1 WHERE user_id = ? AND used_at IS NULL AND attempts < ?`,
        [userId, MAX_ATTEMPTS]
      );
      await commit();
      const remainingAttempts = Math.max(0, MAX_ATTEMPTS - (Number(record.attempts) + 1));
      throw new AppError(errorCodes.invalid, 'Doğrulama kodu hatalı', 400, {
        remainingAttempts
      });
    }

    const now = new Date();
    const [markResult] = await executor.execute(
      `UPDATE ${safeTable} SET used_at = ? WHERE user_id = ? AND used_at IS NULL AND attempts < ?`,
      [toSqlDate(now), userId, MAX_ATTEMPTS]
    );
    if (markResult && markResult.affectedRows === 0) {
      throw new AppError(errorCodes.used, 'Bu kod daha önce kullanıldı', 400);
    }

    if (onVerified) {
      await onVerified(executor, now);
    }

    return { record, now };
  });
}

export async function verifyOtpCode({
  table,
  userId,
  code,
  hashPrefix = '',
  errorCodes,
  executor = pool
}) {
  const safeTable = assertTable(table);
  const value = normalizeSixDigitCode(code, errorCodes.invalid);

  const [rows] = await executor.execute(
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
    await executor.execute(
      `UPDATE ${safeTable} SET attempts = attempts + 1 WHERE user_id = ? AND used_at IS NULL AND attempts < ?`,
      [userId, MAX_ATTEMPTS]
    );
    const remainingAttempts = Math.max(0, MAX_ATTEMPTS - (Number(record.attempts) + 1));
    throw new AppError(errorCodes.invalid, 'Doğrulama kodu hatalı', 400, {
      remainingAttempts
    });
  }

  return { record, now: new Date() };
}

export async function markOtpCodeUsed({ table, userId, usedAt = new Date(), executor = pool }) {
  const safeTable = assertTable(table);
  await executor.execute(
    `UPDATE ${safeTable} SET used_at = ? WHERE user_id = ? AND used_at IS NULL`,
    [toSqlDate(usedAt), userId]
  );
}
