import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { requireAuth } from '../../middleware/auth.js';
import { usersRepository } from '../users/users.repository.js';
import { issueVerificationCode, verifyEmailCode } from './email-verification.service.js';
import { buildGoogleLoginUrl, issueAuthToken } from './google-auth.service.js';

const router = Router();

const emailSchema = z
  .string()
  .trim()
  .email('Geçerli bir e-posta adresi gir')
  .max(255, 'E-posta çok uzun');

const passwordSchema = z
  .string()
  .min(8, 'Şifre en az 8 karakter olmalı')
  .max(72, 'Şifre en fazla 72 karakter olabilir')
  .regex(/\p{L}/u, 'Şifre en az bir harf içermeli')
  .regex(/\d/, 'Şifre en az bir rakam içermeli')
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, {
    message: 'Şifre en fazla 72 bayt olabilir'
  });

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Ad en az 2 karakter olmalı').max(100, 'Ad çok uzun'),
  email: emailSchema,
  password: passwordSchema,
  role: z.enum(['candidate', 'employer'], {
    message: 'Rol aday veya işveren olmalı'
  })
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Şifre gerekli').max(72, 'Şifre çok uzun')
});

// A valid bcrypt hash used only to keep timing similar for unknown e-mails.
const DUMMY_PASSWORD_HASH =
  '$2a$12$hZy1TS8aGDfIc20XkIqYN.gbnlGbKlDefS.VAWB1MvZW1W8SBxXRy';

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
    emailVerified: Boolean(user.emailVerified),
    authProvider: user.authProvider || 'password'
  };
}

function issueToken(user) {
  return issueAuthToken(user);
}

router.post('/register', async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body ?? {});
    const email = input.email.toLowerCase();

    const existing = await usersRepository.findByEmailWithPassword(email);
    if (existing) {
      throw new AppError('EMAIL_IN_USE', 'Bu e-posta ile bir hesap zaten var', 409);
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    let user;

    try {
      user = await usersRepository.createWithPassword({
        id: crypto.randomUUID(),
        email,
        role: input.role,
        name: input.name,
        passwordHash
      });
    } catch (error) {
      if (error?.code === 'ER_DUP_ENTRY') {
        throw new AppError('EMAIL_IN_USE', 'Bu e-posta ile bir hesap zaten var', 409);
      }
      throw error;
    }

    // Verification code is sent only when the user asks for it from Profile/Account.
    res.status(201).json({
      data: { token: issueToken(user), user: publicUser(user), verificationSent: false }
    });
  } catch (error) {
    next(error);
  }
});

router.get('/google/url', (req, res, next) => {
  try {
    const role = typeof req.query.role === 'string' ? req.query.role : 'candidate';
    const origin = typeof req.query.origin === 'string' ? req.query.origin : req.get('origin') || '';
    const redirect = typeof req.query.redirect === 'string' ? req.query.redirect : '';
    const url = buildGoogleLoginUrl({ role, origin, redirect });
    res.json({ data: { url } });
  } catch (error) {
    next(error);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body ?? {});
    const email = input.email.toLowerCase();
    const user = await usersRepository.findByEmailWithPassword(email);

    const passwordHash = user?.passwordHash || DUMMY_PASSWORD_HASH;
    const passwordOk = await bcrypt.compare(input.password, passwordHash);

    if (!user || !user.passwordHash || !passwordOk) {
      throw new AppError('INVALID_CREDENTIALS', 'E-posta veya şifre hatalı', 401);
    }
    if (user.isActive === false) {
      throw new AppError('ACCOUNT_DISABLED', 'Hesap yönetici tarafından kapatıldı', 403);
    }

    res.json({
      data: { token: issueToken(user), user: publicUser(user) }
    });
  } catch (error) {
    next(error);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await usersRepository.findById(req.user.sub);
    if (!user) {
      throw new AppError('UNAUTHENTICATED', 'Oturum kullanıcısı bulunamadı', 401);
    }
    if (user.isActive === false) {
      throw new AppError('ACCOUNT_DISABLED', 'Hesap yönetici tarafından kapatıldı', 403);
    }
    res.json({ data: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

router.delete('/account', requireAuth, async (req, res, next) => {
  try {
    const user = await usersRepository.findByEmailWithPassword(req.user.email);
    if (!user) {
      throw new AppError('UNAUTHENTICATED', 'Oturum kullanıcısı bulunamadı', 401);
    }

    if (user.authProvider === 'google') {
      const confirmEmail = String(req.body?.confirmEmail ?? '').trim().toLowerCase();
      if (!confirmEmail) {
        throw new AppError(
          'EMAIL_CONFIRM_REQUIRED',
          'Google ile giriş yaptın; hesabı silmek için e-posta adresini yaz',
          400
        );
      }
      if (confirmEmail !== String(user.email).toLowerCase()) {
        throw new AppError('EMAIL_CONFIRM_MISMATCH', 'E-posta adresi hesabınla eşleşmiyor', 422);
      }
    } else {
      const password = String(req.body?.password ?? '');
      if (!password) {
        throw new AppError('PASSWORD_REQUIRED', 'Hesabı silmek için şifreni gir', 400);
      }
      if (!user.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
        throw new AppError('INVALID_PASSWORD', 'Şifre hatalı', 401);
      }
    }

    await usersRepository.deleteAccount(req.user.sub);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.post(
  '/verify-email/confirm',
  requireAuth,
  async (req, res, next) => {
    try {
      const code = String(req.body?.code ?? '').trim();
      await verifyEmailCode(req.user.sub, code);
      const user = await usersRepository.findById(req.user.sub);
      res.json({ data: { verified: true, user: publicUser(user) } });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  '/verify-email/resend',
  requireAuth,
  async (req, res, next) => {
    try {
      const user = await usersRepository.findById(req.user.sub);
      if (!user) throw new AppError('UNAUTHENTICATED', 'Kullanıcı bulunamadı', 401);
      const result = await issueVerificationCode(user);
      res.json({ data: result });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
