import crypto from 'node:crypto';
import { pool } from '../../db.js';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { sendVerificationCode } from '../../integrations/mail/mailer.js';

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

function toSqlDate(value) {
  return new Date(value).toISOString().slice(0, 23).replace('T', ' ');
}

function hashCode(userId, code) {
  return crypto
    .createHmac('sha256', config.jwtSecret)
    .update(`${userId}:${code}`)
    .digest('hex');
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left), 'utf8');
  const b = Buffer.from(String(right), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function issueVerificationCode(user) {
  if (!user?.id || !user?.email) {
    throw new AppError('USER_REQUIRED', 'Doğrulama için kullanıcı gerekli', 400);
  }

  const [users] = await pool.execute(
    'SELECT email_verified_at FROM users WHERE id = ? LIMIT 1',
    [user.id]
  );
  if (!users[0]) throw new AppError('USER_NOT_FOUND', 'Kullanıcı bulunamadı', 404);
  if (users[0].email_verified_at) {
    return { sent: false, alreadyVerified: true };
  }

  const [existing] = await pool.execute(
    'SELECT sent_at FROM email_verification_codes WHERE user_id = ? LIMIT 1',
    [user.id]
  );
  if (existing[0]?.sent_at) {
    const elapsed = Date.now() - new Date(existing[0].sent_at).getTime();
    if (elapsed < RESEND_COOLDOWN_MS) {
      throw new AppError(
        'MAIL_RESEND_COOLDOWN',
        `Yeni kod için ${Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000)} saniye bekleyin`,
        429
      );
    }
  }

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const codeHash = hashCode(user.id, code);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CODE_TTL_MS);

  await pool.execute(
    `INSERT INTO email_verification_codes
       (user_id, code_hash, expires_at, attempts, sent_at, used_at)
     VALUES (?, ?, ?, 0, ?, NULL)
     ON DUPLICATE KEY UPDATE
       code_hash = VALUES(code_hash),
       expires_at = VALUES(expires_at),
       attempts = 0,
       sent_at = VALUES(sent_at),
       used_at = NULL`,
    [user.id, codeHash, toSqlDate(expiresAt), toSqlDate(now)]
  );

  const delivery = await sendVerificationCode({
    to: user.email,
    code,
    expiresMinutes: Math.round(CODE_TTL_MS / 60000)
  });

  return { sent: true, delivery, expiresAt: expiresAt.toISOString() };
}

export async function verifyEmailCode(userId, code) {
  const value = String(code ?? '').trim();
  if (!/^\d{6}$/.test(value)) {
    throw new AppError('INVALID_VERIFICATION_CODE', '6 haneli doğrulama kodunu girin', 400);
  }

  const [rows] = await pool.execute(
    'SELECT * FROM email_verification_codes WHERE user_id = ? LIMIT 1',
    [userId]
  );
  const record = rows[0];
  if (!record) {
    throw new AppError('VERIFICATION_CODE_NOT_FOUND', 'Doğrulama kodu bulunamadı; yeni kod isteyin', 404);
  }
  if (record.used_at) {
    throw new AppError('VERIFICATION_CODE_USED', 'Bu kod daha önce kullanıldı', 400);
  }
  if (new Date(record.expires_at).getTime() < Date.now()) {
    throw new AppError('VERIFICATION_CODE_EXPIRED', 'Doğrulama kodunun süresi doldu; yeni kod isteyin', 400);
  }
  if (Number(record.attempts) >= MAX_ATTEMPTS) {
    throw new AppError('VERIFICATION_CODE_LOCKED', 'Çok fazla hatalı deneme; yeni kod isteyin', 429);
  }

  const matches = safeEqual(record.code_hash, hashCode(userId, value));
  if (!matches) {
    await pool.execute(
      'UPDATE email_verification_codes SET attempts = attempts + 1 WHERE user_id = ?',
      [userId]
    );
    throw new AppError('INVALID_VERIFICATION_CODE', 'Doğrulama kodu hatalı', 400);
  }

  const now = new Date();
  await pool.execute(
    'UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?',
    [toSqlDate(now), toSqlDate(now), userId]
  );
  await pool.execute(
    'UPDATE email_verification_codes SET used_at = ? WHERE user_id = ?',
    [toSqlDate(now), userId]
  );
  return { verified: true };
}
