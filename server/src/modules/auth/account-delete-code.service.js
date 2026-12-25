import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { sendAccountDeleteCode } from '../../integrations/mail/mailer.js';
import {
  issueOtpCode,
  normalizeSixDigitCode,
  verifyAndConsumeOtpCode
} from './email-code.service.js';

const TABLE = 'account_delete_codes';
const HASH_PREFIX = 'delete:';
const ERROR_CODES = {
  invalid: 'INVALID_DELETE_CODE',
  notFound: 'DELETE_CODE_NOT_FOUND',
  used: 'DELETE_CODE_USED',
  expired: 'DELETE_CODE_EXPIRED',
  locked: 'DELETE_CODE_LOCKED'
};

let tableEnsured = false;

async function ensureTable() {
  if (tableEnsured) return;
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS account_delete_codes (
      user_id VARCHAR(64) NOT NULL,
      code_hash CHAR(64) NOT NULL,
      expires_at DATETIME(3) NOT NULL,
      attempts INT NOT NULL DEFAULT 0,
      sent_at DATETIME(3) NOT NULL,
      used_at DATETIME(3) NULL,
      PRIMARY KEY (user_id),
      CONSTRAINT fk_account_delete_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci
  `);
  tableEnsured = true;
}

export async function issueAccountDeleteCode(userId, email) {
  await ensureTable();
  if (!userId || !email) {
    throw new AppError('UNAUTHENTICATED', 'Oturum kullanıcısı bulunamadı', 401);
  }
  return issueOtpCode({
    table: TABLE,
    userId,
    email,
    hashPrefix: HASH_PREFIX,
    sendMail: ({ to, code, expiresMinutes }) =>
      sendAccountDeleteCode({ to, code, expiresMinutes }),
    cooldownMessage: (remainingSeconds) =>
      `Yeni kod için lütfen ${remainingSeconds} saniye bekleyin`
  });
}

export async function verifyAccountDeleteCode(userId, rawCode) {
  const code = normalizeSixDigitCode(rawCode, ERROR_CODES.invalid);
  await ensureTable();
  return verifyAndConsumeOtpCode({
    table: TABLE,
    userId,
    code,
    hashPrefix: HASH_PREFIX,
    errorCodes: ERROR_CODES
  });
}
