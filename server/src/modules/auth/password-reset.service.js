import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from '../../db.js';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { sendPasswordResetCode } from '../../integrations/mail/mailer.js';

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;

let tableEnsured = false;

async function ensureTable() {
  if (tableEnsured) return;
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS password_reset_codes (
      user_id VARCHAR(64) NOT NULL,
      code_hash CHAR(64) NOT NULL,
      expires_at DATETIME(3) NOT NULL,
      attempts INT NOT NULL DEFAULT 0,
      sent_at DATETIME(3) NOT NULL,
      used_at DATETIME(3) NULL,
      PRIMARY KEY (user_id),
      CONSTRAINT fk_password_reset_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  `);
  tableEnsured = true;
}

function toSqlDate(value) {
  return new Date(value).toISOString().slice(0, 23).replace('T', ' ');
}

function hashCode(userId, code) {
  return crypto
    .createHmac('sha256', config.jwtSecret)
    .update(`reset:${userId}:${code}`)
    .digest('hex');
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left), 'utf8');
  const b = Buffer.from(String(right), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function issuePasswordResetCode(rawEmail) {
  await ensureTable();
  const email = String(rawEmail ?? '').trim().toLowerCase();
  if (!email) {
    throw new AppError('EMAIL_REQUIRED', 'E-posta adresi gerekli', 400);
  }

  const [users] = await pool.execute(
    'SELECT id, email, is_active FROM users WHERE email = ? LIMIT 1',
    [email]
  );
  const user = users[0];
  if (!user || user.is_active === 0) {
    return { sent: true };
  }

  const [existing] = await pool.execute(
    'SELECT sent_at FROM password_reset_codes WHERE user_id = ? LIMIT 1',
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
    `INSERT INTO password_reset_codes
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

  const delivery = await sendPasswordResetCode({
    to: user.email,
    code,
    expiresMinutes: Math.round(CODE_TTL_MS / 60000)
  });

  return { sent: true, delivery, expiresAt: expiresAt.toISOString() };
}

export async function resetPasswordWithCode({ email: rawEmail, code, newPassword }) {
  await ensureTable();
  const email = String(rawEmail ?? '').trim().toLowerCase();
  const value = String(code ?? '').trim();

  if (!email) {
    throw new AppError('EMAIL_REQUIRED', 'E-posta adresi gerekli', 400);
  }
  if (!/^\d{6}$/.test(value)) {
    throw new AppError('INVALID_RESET_CODE', '6 haneli doğrulama kodunu girin', 400);
  }

  const [users] = await pool.execute(
    'SELECT id, is_active FROM users WHERE email = ? LIMIT 1',
    [email]
  );
  const user = users[0];
  if (!user || user.is_active === 0) {
    throw new AppError('RESET_CODE_NOT_FOUND', 'Doğrulama kodu bulunamadı; yeni kod isteyin', 404);
  }

  const [rows] = await pool.execute(
    'SELECT * FROM password_reset_codes WHERE user_id = ? LIMIT 1',
    [user.id]
  );
  const record = rows[0];
  if (!record) {
    throw new AppError('RESET_CODE_NOT_FOUND', 'Doğrulama kodu bulunamadı; yeni kod isteyin', 404);
  }
  if (record.used_at) {
    throw new AppError('RESET_CODE_USED', 'Bu kod daha önce kullanıldı', 400);
  }
  if (new Date(record.expires_at).getTime() <= Date.now()) {
    throw new AppError('RESET_CODE_EXPIRED', 'Doğrulama kodunun süresi doldu; yeni kod isteyin', 400);
  }
  if (record.attempts >= MAX_ATTEMPTS) {
    throw new AppError('RESET_CODE_LOCKED', 'Çok fazla hatalı deneme; yeni kod isteyin', 429);
  }

  const expected = hashCode(user.id, value);
  if (!safeEqual(record.code_hash, expected)) {
    await pool.execute(
      'UPDATE password_reset_codes SET attempts = attempts + 1 WHERE user_id = ?',
      [user.id]
    );
    throw new AppError('INVALID_RESET_CODE', 'Doğrulama kodu hatalı', 400);
  }

  const passwordHash = await bcrypt.hash(String(newPassword), 10);
  const now = toSqlDate(new Date());

  await pool.execute(
    'UPDATE users SET password_hash = ?, auth_provider = COALESCE(auth_provider, ?), updated_at = ? WHERE id = ?',
    [passwordHash, 'password', now, user.id]
  );
  await pool.execute(
    'UPDATE password_reset_codes SET used_at = ? WHERE user_id = ?',
    [now, user.id]
  );

  return { reset: true };
}
