import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { google } from 'googleapis';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import {
  normalizeHttpOrigin,
  sanitizeReturnOrigin,
  sanitizeReturnPath
} from '../../lib/validators.js';
import { usersRepository } from '../users/users.repository.js';
import { findOrCreateEmployerCompanyId } from '../companies/companies.service.js';
import { profileService } from '../profile/profile.service.js';
import { savePhotoFromUrl } from '../profile/profile.storage.js';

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

export function resolveAllowedOrigin(origin, { requestHost = '', allowStateOrigin = false } = {}) {
  const configured = (Array.isArray(config.corsOrigin) ? config.corsOrigin : [])
    .map((item) => String(item ?? '').trim())
    .filter(Boolean);
  const allowAny = configured.includes('*');
  const explicitOrigins = configured
    .filter((item) => item !== '*')
    .map(normalizeHttpOrigin)
    .filter(Boolean);
  const redirectOrigin = normalizeHttpOrigin(config.google.redirectUri);

  const fallback =
    explicitOrigins[0] ||
    (redirectOrigin && redirectOrigin !== 'http://localhost:3100' ? redirectOrigin : '') ||
    'http://localhost:5173';

  if (explicitOrigins.length > 0) {
    return sanitizeReturnOrigin(origin, explicitOrigins, fallback);
  }

  const normalized = normalizeHttpOrigin(origin);
  if (!normalized) return fallback;

  if (allowAny) {
    if (allowStateOrigin) return normalized;
    try {
      const parsed = new URL(normalized);
      if (
        normalized === redirectOrigin ||
        (requestHost && parsed.host === requestHost) ||
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1'
      ) {
        return normalized;
      }
    } catch {
      return fallback;
    }
  }

  return fallback;
}

export function resolveSafeRedirect(redirect) {
  return sanitizeReturnPath(redirect, '');
}

export function issueAuthToken(user, { rememberMe = true, workspace, activeCompanyId, activeCompanyName, activeCompanyRole } = {}) {
  const claims = {
    sub: user.id,
    email: user.email,
    role: user.role,
    name: user.name
  };
  if (workspace) claims.workspace = workspace;
  if (activeCompanyId) claims.activeCompanyId = activeCompanyId;
  if (activeCompanyName) claims.activeCompanyName = activeCompanyName;
  if (activeCompanyRole) claims.activeCompanyRole = activeCompanyRole;
  return jwt.sign(
    claims,
    config.jwtSecret,
    { expiresIn: rememberMe ? '30d' : '12h' }
  );
}

export function buildGoogleLoginUrl({
  role = 'candidate',
  origin = '',
  redirect = '',
  loginHint = '',
  requestHost = ''
} = {}) {
  const oauth2Client = createOAuthClient();
  const safeRole = role === 'employer' ? 'employer' : 'candidate';
  const safeOrigin = resolveAllowedOrigin(origin, { requestHost });
  const safeRedirect = resolveSafeRedirect(redirect);
  const safeHint = typeof loginHint === 'string' ? loginHint.trim().toLowerCase() : '';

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

  const authParams = {
    access_type: 'online',
    scope: LOGIN_SCOPES,
    state
  };
  if (safeHint) {
    authParams.login_hint = safeHint;
  } else {
    authParams.prompt = 'select_account';
  }

  return oauth2Client.generateAuthUrl(authParams);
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

function upgradeGooglePictureUrl(rawPicture) {
  const url = String(rawPicture ?? '').trim();
  if (!url) return '';
  return url.replace(/=s\d+-c$/, '=s256-c');
}

async function syncGoogleCandidateProfile(user, { givenName, familyName, picture }) {
  if (!user || user.role !== 'candidate') return null;

  try {
    let profile = await profileService.getProfile(user.id);
    if (!profile) return null;

    if ((givenName || familyName) && !profile.privacy?.nameParts) {
      profile = await profileService.updateProfile(user.id, {
        firstName: givenName || profile.firstName || user.name,
        lastName: familyName || profile.lastName || ''
      });
    }

    if (!profile.photoUrl && picture) {
      const savedPath = await savePhotoFromUrl(upgradeGooglePictureUrl(picture));
      if (savedPath) {
        profile = await profileService.setPhoto(user.id, savedPath, savedPath);
      }
    }

    return profile;
  } catch {
    return null;
  }
}

async function resolveOrCreateGoogleUser({
  email,
  verifiedEmail,
  name,
  givenName = '',
  familyName = '',
  picture = '',
  role = 'candidate',
  origin = ''
}) {
  const googleEmail = String(email ?? '').trim().toLowerCase();
  const googleName = String(name ?? '').trim();
  const cleanGivenName = String(givenName ?? '').trim();
  const cleanFamilyName = String(familyName ?? '').trim();
  const cleanPicture = upgradeGooglePictureUrl(picture);

  if (!googleEmail) {
    throw new AppError(
      'GOOGLE_EMAIL_MISSING',
      'Google hesabından e-posta bilgisi alınamadı',
      400,
      origin ? { origin } : undefined
    );
  }

  if (verifiedEmail !== true) {
    throw new AppError(
      'GOOGLE_EMAIL_UNVERIFIED',
      'Bu Google hesabının e-posta adresi doğrulanmamış',
      403,
      origin ? { origin } : undefined
    );
  }

  let user = await usersRepository.findByEmailWithPassword(googleEmail);
  if (user) {
    if (user.isActive === false) {
      throw new AppError(
        'ACCOUNT_DISABLED',
        'Hesap yönetici tarafından kapatıldı',
        403,
        origin ? { origin } : undefined
      );
    }
    if (!user.emailVerified) {
      user = await usersRepository.markEmailVerified(user.id);
    }
    user = await usersRepository.linkGoogleAccount(user.id);
  } else {
    const fallbackName = [cleanGivenName, cleanFamilyName].filter(Boolean).join(' ').trim() || googleEmail.split('@')[0];
    const displayName = (googleName.length >= 2 ? googleName : fallbackName).slice(0, 100);
    try {
      user = await usersRepository.createWithPassword({
        id: crypto.randomUUID(),
        email: googleEmail,
        role: role === 'employer' ? 'employer' : 'candidate',
        name: displayName,
        passwordHash: null,
        authProvider: 'google'
      });
      if (verifiedEmail === true) {
        user = await usersRepository.markEmailVerified(user.id);
      }
    } catch (error) {
      if (error?.code !== 'ER_DUP_ENTRY') throw error;
      user = await usersRepository.findByEmailWithPassword(googleEmail);
      if (!user) throw error;
      if (user.isActive === false) {
        throw new AppError(
          'ACCOUNT_DISABLED',
          'Hesap yönetici tarafından kapatıldı',
          403,
          origin ? { origin } : undefined
        );
      }
    }
  }

  if (user.role === 'employer' && config.db.driver !== 'memory') {
    await findOrCreateEmployerCompanyId(user.id);
  }

  const profile = await syncGoogleCandidateProfile(user, {
    givenName: cleanGivenName,
    familyName: cleanFamilyName,
    picture: cleanPicture
  });

  const token = issueAuthToken(user);
  const firstName =
    cleanGivenName ||
    profile?.firstName ||
    String(googleName || user.name || '').trim().split(/\s+/)[0] ||
    googleEmail.split('@')[0];

  const googleHint = {
    email: user.email,
    name: googleName || user.name || firstName,
    firstName,
    picture: cleanPicture || profile?.photoUrl || ''
  };

  return { token, user, googleHint };
}

export async function verifyGoogleIdToken({ credential, role = 'candidate' } = {}) {
  if (!credential || typeof credential !== 'string') {
    throw new AppError('GOOGLE_TOKEN_MISSING', 'Google kimlik doğrulama bileti gerekli', 400);
  }

  const oauth2Client = createOAuthClient();
  let ticket;
  try {
    ticket = await oauth2Client.verifyIdToken({
      idToken: credential,
      audience: config.google.clientId
    });
  } catch {
    throw new AppError('INVALID_GOOGLE_TOKEN', 'Google kimlik doğrulama bileti doğrulanamadı', 401);
  }

  const payload = ticket.getPayload();
  if (!payload) {
    throw new AppError('INVALID_GOOGLE_TOKEN', 'Google kimlik bilgisi boş döndü', 401);
  }

  return resolveOrCreateGoogleUser({
    email: payload.email,
    verifiedEmail: payload.email_verified,
    name: payload.name,
    givenName: payload.given_name,
    familyName: payload.family_name,
    picture: payload.picture,
    role
  });
}

export async function completeGoogleLogin({ code, state, error }) {
  const decoded = tryDecodeGoogleLoginState(state);
  if (!decoded) {
    throw new AppError('INVALID_OAUTH_STATE', 'Google oturum doğrulama durumu geçersiz veya süresi doldu', 400);
  }

  const origin = resolveAllowedOrigin(decoded.origin, { allowStateOrigin: true });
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
  const info = profileResponse?.data ?? {};

  const result = await resolveOrCreateGoogleUser({
    email: info.email,
    verifiedEmail: info.verified_email,
    name: info.name,
    givenName: info.given_name,
    familyName: info.family_name,
    picture: info.picture,
    role: decoded.role,
    origin
  });

  return { token: result.token, googleHint: result.googleHint, origin, redirect };
}
