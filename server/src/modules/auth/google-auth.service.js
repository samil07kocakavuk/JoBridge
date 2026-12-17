import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { google } from 'googleapis';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { usersRepository } from '../users/users.repository.js';

const LOGIN_SCOPES = [
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile'
];

function assertGoogleOAuthConfigured() {
  if (!config.google.clientId || !config.google.clientSecret || !config.google.redirectUri) {
    throw new AppError(
      'GOOGLE_NOT_CONFIGURED',
      'Google OAuth yapılandırılmamış (.env içinde GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET ve GOOGLE_REDIRECT_URI gerekli)',
      503
    );
  }
}

function createOAuthClient() {
  assertGoogleOAuthConfigured();
  return new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
    config.google.redirectUri
  );
}

function resolveAllowedOrigin(origin) {
  const fallback = config.corsOrigin[0] || 'http://localhost:5173';
  if (!origin || typeof origin !== 'string') return fallback;
  return config.corsOrigin.includes(origin) ? origin : fallback;
}

function resolveSafeRedirect(redirect) {
  if (typeof redirect !== 'string' || !redirect.startsWith('/') || redirect.startsWith('//')) {
    return '';
  }
  return redirect;
}

export function issueAuthToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      name: user.name
    },
    config.jwtSecret,
    { expiresIn: '7d' }
  );
}

export function buildGoogleLoginUrl({ role = 'candidate', origin = '', redirect = '' } = {}) {
  const oauth2Client = createOAuthClient();
  const safeRole = role === 'employer' ? 'employer' : 'candidate';
  const safeOrigin = resolveAllowedOrigin(origin);
  const safeRedirect = resolveSafeRedirect(redirect);

  const state = jwt.sign(
    {
      purpose: 'google_login',
      role: safeRole,
      origin: safeOrigin,
      redirect: safeRedirect
    },
    config.jwtSecret,
    { expiresIn: '10m' }
  );

  return oauth2Client.generateAuthUrl({
    access_type: 'online',
    prompt: 'select_account',
    scope: LOGIN_SCOPES,
    state
  });
}

export function tryDecodeGoogleLoginState(state) {
  if (!state || typeof state !== 'string') return null;
  try {
    const payload = jwt.verify(state, config.jwtSecret);
    return payload?.purpose === 'google_login' ? payload : null;
  } catch {
    return null;
  }
}

export async function completeGoogleLogin({ code, state, error }) {
  const decoded = tryDecodeGoogleLoginState(state);
  if (!decoded) {
    throw new AppError('INVALID_OAUTH_STATE', 'Google oturum doğrulama durumu geçersiz veya süresi doldu', 400);
  }

  const origin = resolveAllowedOrigin(decoded.origin);
  const redirect = resolveSafeRedirect(decoded.redirect);

  if (error) {
    throw new AppError('GOOGLE_AUTH_CANCELLED', 'Google ile giriş iptal edildi', 400, { origin });
  }
  if (!code || typeof code !== 'string') {
    throw new AppError('GOOGLE_CODE_MISSING', 'Google yetkilendirme kodu alınamadı', 400, { origin });
  }

  const oauth2Client = createOAuthClient();
  const { tokens } = await oauth2Client.getToken(code);
  oauth2Client.setCredentials(tokens);

  const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
  const profileResponse = await oauth2.userinfo.get();
  const googleEmail = String(profileResponse?.data?.email ?? '').trim().toLowerCase();
  const googleName = String(profileResponse?.data?.name ?? '').trim();

  if (!googleEmail) {
    throw new AppError('GOOGLE_EMAIL_MISSING', 'Google hesabından e-posta bilgisi alınamadı', 400, { origin });
  }

  let user = await usersRepository.findByEmailWithPassword(googleEmail);
  if (user) {
    if (user.isActive === false) {
      throw new AppError('ACCOUNT_DISABLED', 'Hesap yönetici tarafından kapatıldı', 403, { origin });
    }
    if (!user.emailVerified && profileResponse?.data?.verified_email !== false) {
      user = await usersRepository.markEmailVerified(user.id);
    }
  } else {
    const randomSecret = crypto.randomBytes(32).toString('hex');
    const passwordHash = await bcrypt.hash(randomSecret, 10);
    const displayName = googleName.length >= 2 ? googleName.slice(0, 100) : googleEmail.split('@')[0];
    user = await usersRepository.createWithPassword({
      id: crypto.randomUUID(),
      email: googleEmail,
      role: decoded.role === 'employer' ? 'employer' : 'candidate',
      name: displayName,
      passwordHash
    });
    if (profileResponse?.data?.verified_email !== false) {
      user = await usersRepository.markEmailVerified(user.id);
    }
  }

  const token = issueAuthToken(user);
  return { token, origin, redirect };
}
