import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { AppError } from '../lib/errors.js';
import { usersRepository } from '../modules/users/users.repository.js';

function extractBearerToken(req) {
  const header = String(req.headers.authorization ?? '').trim();
  if (!header) return null;
  const parts = header.split(/\s+/);
  if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
    return null;
  }
  return parts[1];
}

function mergeDbUser(payload, user) {
  return {
    ...payload,
    email: user.email ?? payload.email,
    role: user.role ?? payload.role,
    name: user.name ?? payload.name,
    emailVerified: Boolean(user.emailVerified),
    isActive: user.isActive !== false
  };
}

export async function requireAuth(req, res, next) {
  const token = extractBearerToken(req);

  if (!token) {
    return next(new AppError('UNAUTHENTICATED', 'Missing bearer token', 401));
  }

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    return next(new AppError('UNAUTHENTICATED', 'Invalid or expired token', 401));
  }

  try {
    const user = await usersRepository.findById(payload.sub);
    if (!user) {
      return next(new AppError('UNAUTHENTICATED', 'Oturum kullanıcısı bulunamadı', 401));
    }
    if (user.isActive === false) {
      return next(new AppError('ACCOUNT_DISABLED', 'Hesap yönetici tarafından kapatıldı', 403));
    }
    req.user = mergeDbUser(payload, user);
    return next();
  } catch (error) {
    return next(error);
  }
}

export async function optionalAuth(req, _res, next) {
  const token = extractBearerToken(req);

  if (token) {
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      const user = await usersRepository.findById(payload.sub);
      if (user && user.isActive !== false) {
        req.user = mergeDbUser(payload, user);
      }
    } catch {
      // Treat expired/invalid tokens or lookup failures as unauthenticated on public read endpoints.
    }
  }

  return next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError('FORBIDDEN', 'Insufficient role', 403));
    }
    return next();
  };
}
