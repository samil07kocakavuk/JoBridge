import bcrypt from 'bcryptjs';
import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { sendPasswordResetCode } from '../../integrations/mail/mailer.js';
import {
  issueOtpCode,
  markOtpCodeUsed,
  normalizeSixDigitCode,
  toSqlDate,
  verifyOtpCode
} from './email-code.service.js';

const TABLE = 'password_reset_codes';
const HASH_PREFIX = 'reset:';
const ERROR_CODES = {
  invalid: 'INVALID_RESET_CODE',
  notFound: 'RESET_CODE_NOT_FOUND',
  used: 'RESET_CODE_USED',
  expired: 'RESET_CODE_EXPIRED',
  locked: 'RESET_CODE_LOCKED'
};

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

  return issueOtpCode({
    table: TABLE,
    userId: user.id,
    email: user.email,
    hashPrefix: HASH_PREFIX,
    sendCode: sendPasswordResetCode
  });
}

export async function resetPasswordWithCode({ email: rawEmail, code, newPassword }) {
  await ensureTable();
  const email = String(rawEmail ?? '').trim().toLowerCase();
  if (!email) {
    throw new AppError('EMAIL_REQUIRED', 'E-posta adresi gerekli', 400);
  }
  normalizeSixDigitCode(code, ERROR_CODES.invalid);

  const [users] = await pool.execute(
    'SELECT id, is_active FROM users WHERE email = ? LIMIT 1',
    [email]
  );
  const user = users[0];
  if (!user || user.is_active === 0) {
    throw new AppError(ERROR_CODES.notFound, 'Doğrulama kodu bulunamadı; yeni kod isteyin', 404);
  }

  const { now } = await verifyOtpCode({
    table: TABLE,
    userId: user.id,
    code,
    hashPrefix: HASH_PREFIX,
    errorCodes: ERROR_CODES
  });

  const passwordHash = await bcrypt.hash(String(newPassword), 10);
  const nowSql = toSqlDate(now);

  await pool.execute(
    'UPDATE users SET password_hash = ?, auth_provider = COALESCE(auth_provider, ?), updated_at = ? WHERE id = ?',
    [passwordHash, 'password', nowSql, user.id]
  );
  await markOtpCodeUsed({ table: TABLE, userId: user.id, usedAt: now });

  return { reset: true };
}
