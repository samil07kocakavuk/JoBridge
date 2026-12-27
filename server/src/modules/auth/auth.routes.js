import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import { hasFirstAndLastName, normalizeFullName } from '../../lib/names.js';
import { requireAuth } from '../../middleware/auth.js';
import { usersRepository } from '../users/users.repository.js';
import { findOrCreateEmployerCompanyId } from '../companies/companies.service.js';
import { getActiveMembership, listUserCompanies } from '../companies/workspaces.service.js';
import { issueVerificationCode, verifyEmailCode } from './email-verification.service.js';
import { issuePasswordResetCode, resetPasswordWithCode } from './password-reset.service.js';
import {
  issueAccountDeleteCode,
  verifyAccountDeleteCode
} from './account-delete-code.service.js';
import { config } from '../../config.js';
import { buildGoogleLoginUrl, issueAuthToken, verifyGoogleIdToken } from './google-auth.service.js';
import { generateUserDataPdf } from './data-export.service.js';
import { sendDataExportEmail } from '../../integrations/mail/mailer.js';

const router = Router();

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Geçerli bir e-posta adresi gir')
  .max(255, 'E-posta çok uzun');

const passwordSchema = z
  .string()
  .min(8, 'Şifre en az 8 karakter olmalı')
  .max(72, 'Şifre en fazla 72 karakter olabilir')
  .regex(/\p{Lu}/u, 'Şifre en az bir büyük harf içermeli')
  .regex(/\p{Ll}/u, 'Şifre en az bir küçük harf içermeli')
  .regex(/\d/, 'Şifre en az bir rakam içermeli')
  .regex(/[^\p{L}\d\s]/u, 'Şifre en az bir özel karakter içermeli')
  .refine((value) => !/\s/.test(value), {
    message: 'Şifre boşluk içeremez'
  })
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, {
    message: 'Şifre en fazla 72 bayt olabilir'
  });

const registerSchema = z.object({
  name: z
    .string()
    .transform((value) => normalizeFullName(value))
    .refine((value) => value.length <= 100, { message: 'Ad soyad çok uzun' })
    .refine((value) => value.length >= 2 && hasFirstAndLastName(value), {
      message: 'Lütfen adınızı ve soyadınızı doğru yazdığınızdan emin olun'
    }),
  email: emailSchema,
  password: passwordSchema,
  role: z.enum(['candidate', 'employer'], {
    message: 'Rol aday veya işveren olmalı'
  }),
  companyName: z.string().trim().max(180, 'Şirket adı çok uzun').optional().default(''),
  acceptLegal: z.boolean().refine((value) => value === true, {
    message: 'Kullanıcı Sözleşmesi ve KVKK aydınlatma metnini onaylamalısınız'
  }),
  acceptMarketing: z.boolean().optional().default(false)
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Şifre gerekli').max(72, 'Şifre çok uzun'),
  rememberMe: z.boolean().optional().default(true)
});

// A valid bcrypt hash generated at startup to keep timing similar for unknown e-mails.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 10);

function publicUser(user, role = user.role, workspace = null) {
  const result = {
    id: user.id,
    email: user.email,
    role,
    name: user.name,
    isAcademic: Boolean(user.isAcademic),
    emailVerified: Boolean(user.emailVerified),
    legalAcceptedAt: user.legalAcceptedAt ?? null,
    marketingOptIn: Boolean(user.marketingOptIn),
    marketingOptInAt: user.marketingOptInAt ?? null,
    authProvider: user.authProvider || 'password',
    hasPassword: Boolean(user.hasPassword ?? user.passwordHash)
  };
  if (workspace) {
    result.workspace = workspace.workspace ?? role;
    result.activeCompanyId = workspace.activeCompanyId ?? null;
    result.activeCompanyName = workspace.activeCompanyName ?? null;
    result.activeCompanyRole = workspace.activeCompanyRole ?? null;
    if (workspace.workspaceRevoked) result.workspaceRevoked = true;
  }
  return result;
}

function issueToken(user, options) {
  return issueAuthToken(user, options);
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

    const consentAt = new Date().toISOString();
    try {
      user = await usersRepository.createWithPassword({
        id: crypto.randomUUID(),
        email,
        role: input.role,
        name: input.name,
        passwordHash,
        legalAcceptedAt: consentAt,
        marketingOptIn: Boolean(input.acceptMarketing),
        marketingOptInAt: input.acceptMarketing ? consentAt : null
      });
      if (input.role === 'employer' && config.db.driver !== 'memory') {
        await findOrCreateEmployerCompanyId(user.id, input.companyName);
      }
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

router.get('/google/config', (req, res) => {
  res.json({
    data: {
      enabled: Boolean(config.google.clientId),
      clientId: config.google.clientId || null
    }
  });
});

router.get('/google/url', (req, res, next) => {
  try {
    const role = typeof req.query.role === 'string' ? req.query.role : 'candidate';
    const origin = typeof req.query.origin === 'string' ? req.query.origin : req.get('origin') || '';
    const redirect = typeof req.query.redirect === 'string' ? req.query.redirect : '';
    const loginHint = typeof req.query.loginHint === 'string' ? req.query.loginHint : '';
    const requestHost = req.get('host') || '';
    const url = buildGoogleLoginUrl({ role, origin, redirect, loginHint, requestHost });
    res.json({ data: { url } });
  } catch (error) {
    next(error);
  }
});

router.post('/google/token', async (req, res, next) => {
  try {
    const schema = z.object({
      credential: z.string().min(10, 'Google doğrulama bileti geçersiz'),
      role: z.enum(['candidate', 'employer']).optional().default('candidate')
    });
    const input = schema.parse(req.body ?? {});
    const result = await verifyGoogleIdToken({
      credential: input.credential,
      role: input.role
    });
    res.json({
      data: {
        token: result.token,
        user: publicUser(result.user),
        googleHint: result.googleHint
      }
    });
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
      data: {
        token: issueToken(user, { rememberMe: input.rememberMe }),
        user: publicUser(user),
        rememberMe: input.rememberMe
      }
    });
  } catch (error) {
    next(error);
  }
});

router.post('/workspace', requireAuth, async (req, res, next) => {
  try {
    const { role, companyId } = z.object({
      role: z.enum(['candidate', 'employer']),
      companyId: z.coerce.number().int().positive().optional().nullable()
    }).parse(req.body ?? {});
    const user = await usersRepository.findById(req.user.sub);
    const roles = ['candidate', 'employer'];
    if (!user || user.isActive === false || !roles.includes(user.role)) {
      throw new AppError('WORKSPACE_FORBIDDEN', 'İşveren alanına erişimin yok', 403);
    }
    const rememberMe = req.user.exp - req.user.iat > 12 * 3600;
    const companies = await listUserCompanies(user.id);

    if (role === 'candidate') {
      const ws = { workspace: 'candidate', activeCompanyId: null, activeCompanyName: null, activeCompanyRole: null };
      const token = issueToken({ ...user, role: 'candidate' }, { rememberMe, ...ws });
      res.json({ data: { token, user: publicUser(user, 'candidate', ws), workspaces: { candidate: true, companies }, rememberMe } });
      return;
    }

    let membership = null;
    if (companyId) {
      membership = await getActiveMembership(user.id, companyId);
    } else if (companies.length) {
      membership = companies[0];
    }
    if (!membership) {
      throw new AppError(
        'WORKSPACE_FORBIDDEN',
        'İşveren alanına erişimin yok. Önce bir kurum oluştur veya davet kabul et.',
        403
      );
    }
    const ws = {
      workspace: 'employer',
      activeCompanyId: membership.companyId,
      activeCompanyName: membership.name,
      activeCompanyRole: membership.role
    };
    const token = issueToken({ ...user, role: 'employer' }, { rememberMe, ...ws });
    res.json({ data: { token, user: publicUser(user, 'employer', ws), workspaces: { candidate: true, companies }, rememberMe } });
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
    res.json({ data: publicUser(user, req.user.role, req.user) });
  } catch (error) {
    next(error);
  }
});

router.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const schema = z.object({
      name: z
        .string()
        .transform((value) => normalizeFullName(value))
        .refine((value) => value.length <= 100, { message: 'Ad soyad çok uzun' })
        .refine((value) => value.length >= 2 && hasFirstAndLastName(value), {
          message: 'Lütfen adınızı ve soyadınızı doğru yazdığınızdan emin olun'
        })
        .optional(),
      isAcademic: z.boolean().optional()
    }).refine((data) => data.name !== undefined || data.isAcademic !== undefined, {
      message: 'Güncellenecek en az bir alan gerekli'
    });
    const input = schema.parse(req.body ?? {});
    let updated = null;
    if (input.name !== undefined) {
      updated = await usersRepository.updateName(req.user.sub, input.name);
      if (!updated) {
        throw new AppError('UNAUTHENTICATED', 'Oturum kullanıcısı bulunamadı', 401);
      }
    }
    if (input.isAcademic !== undefined) {
      if (req.user.role !== 'candidate') {
        throw new AppError('FORBIDDEN', 'Akademik hesap yalnızca aday hesaplarında açılabilir', 403);
      }
      updated = await usersRepository.updateAcademicMode(req.user.sub, input.isAcademic);
      if (!updated) {
        throw new AppError('UNAUTHENTICATED', 'Oturum kullanıcısı bulunamadı', 401);
      }
    }
    res.json({ data: publicUser(updated, req.user.role, req.user) });
  } catch (error) {
    next(error);
  }
});

router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const schema = z.object({
      currentPassword: z.string().max(72).optional(),
      newPassword: passwordSchema
    });
    const input = schema.parse(req.body ?? {});
    const user = await usersRepository.findByEmailWithPassword(req.user.email);
    if (!user) {
      throw new AppError('UNAUTHENTICATED', 'Oturum kullanıcısı bulunamadı', 401);
    }
    if (user.passwordHash) {
      const current = String(input.currentPassword ?? '');
      if (!current) {
        throw new AppError('CURRENT_PASSWORD_REQUIRED', 'Mevcut şifreni gir', 400);
      }
      if (!(await bcrypt.compare(current, user.passwordHash))) {
        throw new AppError('INVALID_PASSWORD', 'Mevcut şifre hatalı', 401);
      }
      if (input.newPassword === current) {
        throw new AppError('SAME_PASSWORD', 'Yeni şifre mevcut şifreyle aynı olamaz', 400);
      }
    }
    const nextHash = await bcrypt.hash(input.newPassword, 12);
    const updated = await usersRepository.updatePassword(user.id, nextHash);
    res.json({ data: publicUser(updated, req.user.role) });
  } catch (error) {
    next(error);
  }
});

router.get('/export-data/pdf', requireAuth, async (req, res, next) => {
  try {
    const result = await generateUserDataPdf(req.user.sub);
    if (!result) {
      throw new AppError('UNAUTHENTICATED', 'Oturum kullanıcısı bulunamadı', 401);
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="jobridge-verilerim.pdf"');
    res.send(result.buffer);
  } catch (error) {
    next(error);
  }
});

router.post('/export-data/email', requireAuth, async (req, res, next) => {
  try {
    const result = await generateUserDataPdf(req.user.sub);
    if (!result) {
      throw new AppError('UNAUTHENTICATED', 'Oturum kullanıcısı bulunamadı', 401);
    }
    const mailResult = await sendDataExportEmail({
      to: result.user.email,
      name: result.user.name,
      pdfBuffer: result.buffer,
      filename: 'jobridge-verilerim.pdf'
    });
    res.json({
      data: {
        sent: mailResult.sent,
        mode: mailResult.mode,
        email: result.user.email
      }
    });
  } catch (error) {
    next(error);
  }
});

router.post('/account/delete-code', requireAuth, async (req, res, next) => {
  try {
    const user = await usersRepository.findByEmailWithPassword(req.user.email);
    if (!user) {
      throw new AppError('UNAUTHENTICATED', 'Oturum kullanıcısı bulunamadı', 401);
    }
    if (user.passwordHash) {
      throw new AppError(
        'PASSWORD_REAUTH_REQUIRED',
        'Şifreli hesaplar için mevcut şifrenizle doğrulama yapmalısınız',
        400
      );
    }
    const result = await issueAccountDeleteCode(user.id, user.email);
    res.json({ data: result });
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

    if (user.passwordHash) {
      const password = String(req.body?.password ?? '');
      if (!password) {
        throw new AppError('PASSWORD_REQUIRED', 'Hesabı silmek için mevcut şifrenizi girin', 400);
      }
      const passwordOk = await bcrypt.compare(password, user.passwordHash);
      if (!passwordOk) {
        throw new AppError('INVALID_PASSWORD', 'Mevcut şifreniz hatalı', 401);
      }
    } else {
      const code = String(req.body?.code ?? '').trim();
      await verifyAccountDeleteCode(user.id, code);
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
      const currentUser = await usersRepository.findById(req.user.sub);
      if (!currentUser) {
        throw new AppError('UNAUTHENTICATED', 'Oturum kullanıcısı bulunamadı', 401);
      }
      if (currentUser.isActive === false) {
        throw new AppError('ACCOUNT_DISABLED', 'Hesap yönetici tarafından kapatıldı', 403);
      }
      const code = String(req.body?.code ?? '').trim();
      await verifyEmailCode(req.user.sub, code);
      const user = await usersRepository.findById(req.user.sub);
      res.json({ data: { verified: true, user: publicUser(user, req.user.role) } });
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
      if (user.isActive === false) {
        throw new AppError('ACCOUNT_DISABLED', 'Hesap yönetici tarafından kapatıldı', 403);
      }
      const result = await issueVerificationCode(user);
      res.json({ data: result });
    } catch (error) {
      next(error);
    }
  }
);

const forgotPasswordSchema = z.object({
  email: emailSchema
});

const resetPasswordSchema = z.object({
  email: emailSchema,
  code: z.string().trim().regex(/^\d{6}$/, '6 haneli doğrulama kodunu girin'),
  newPassword: passwordSchema
});

router.post('/forgot-password', async (req, res, next) => {
  try {
    const { email } = forgotPasswordSchema.parse(req.body ?? {});
    try {
      await issuePasswordResetCode(email);
    } catch (error) {
      if (error?.code !== 'MAIL_RESEND_COOLDOWN') {
        throw error;
      }
    }
    res.json({ data: { sent: true, cooldownSeconds: 180 } });
  } catch (error) {
    next(error);
  }
});

router.post('/reset-password', async (req, res, next) => {
  try {
    const { email, code, newPassword } = resetPasswordSchema.parse(req.body ?? {});
    const result = await resetPasswordWithCode({ email, code, newPassword });
    res.json({ data: result });
  } catch (error) {
    next(error);
  }
});

export default router;
