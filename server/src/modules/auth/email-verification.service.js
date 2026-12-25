import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { sendVerificationCode } from '../../integrations/mail/mailer.js';
import {
  issueOtpCode,
  toSqlDate,
  verifyAndConsumeOtpCode
} from './email-code.service.js';

const TABLE = 'email_verification_codes';
const ERROR_CODES = {
  invalid: 'INVALID_VERIFICATION_CODE',
  notFound: 'VERIFICATION_CODE_NOT_FOUND',
  used: 'VERIFICATION_CODE_USED',
  expired: 'VERIFICATION_CODE_EXPIRED',
  locked: 'VERIFICATION_CODE_LOCKED'
};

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

  return issueOtpCode({
    table: TABLE,
    userId: user.id,
    email: user.email,
    sendCode: sendVerificationCode
  });
}

export async function verifyEmailCode(userId, code) {
  await verifyAndConsumeOtpCode({
    table: TABLE,
    userId,
    code,
    errorCodes: ERROR_CODES,
    onVerified: async (executor, now) => {
      const nowSql = toSqlDate(now);
      await executor.execute(
        'UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?',
        [nowSql, nowSql, userId]
      );
    }
  });
  return { verified: true };
}
