import { AppError } from '../lib/errors.js';
import { usersRepository } from '../modules/users/users.repository.js';

/**
 * Ensures the authenticated user has a verified email in the database before
 * performing actions that interact with other users. Active admins are exempt
 * because CLI-provisioned admin accounts do not go through email signup.
 */
export function createRequireVerifiedEmail(findUserById = (id) => usersRepository.findById(id)) {
  return async function requireVerifiedEmail(req, res, next) {
    if (!req.user?.sub) {
      return next(new AppError('UNAUTHENTICATED', 'Missing authenticated user', 401));
    }

    try {
      const user = await findUserById(req.user.sub);
      if (!user) {
        return next(new AppError('UNAUTHENTICATED', 'Oturum kullanıcısı bulunamadı', 401));
      }
      if (user.isActive === false) {
        return next(new AppError('ACCOUNT_DISABLED', 'Hesap yönetici tarafından kapatıldı', 403));
      }
      if (user.role === 'admin') {
        return next();
      }
      if (!user.emailVerified) {
        return next(
          new AppError(
            'EMAIL_VERIFICATION_REQUIRED',
            'Bu işlemi gerçekleştirmek için e-postanı doğrulaman gerekiyor.',
            403
          )
        );
      }

      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export const requireVerifiedEmail = createRequireVerifiedEmail();
