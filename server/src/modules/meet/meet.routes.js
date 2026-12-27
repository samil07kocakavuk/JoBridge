import { Router } from 'express';
import { config } from '../../config.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { requireVerifiedEmail } from '../../middleware/requireVerifiedEmail.js';
import { asyncHandler } from '../../lib/async-handler.js';
import { normalizeHttpOrigin } from '../../lib/validators.js';
import { createMeetSchema, joinStatusSchema } from './meet.schemas.js';
import * as meetService from './meet.service.js';
import { completeGoogleLogin, tryDecodeGoogleLoginState } from '../auth/google-auth.service.js';

export const meetApiRouter = Router();
export const googleCallbackRouter = Router();

meetApiRouter.get(
  '/status',
  requireAuth,
  requireRole('employer', 'admin'),
  asyncHandler(async (req, res) => {
    const status = await meetService.getMeetStatusForUser(req.user.sub);
    res.json({ data: status });
  })
);

meetApiRouter.get(
  '/oauth-url',
  requireAuth,
  requireRole('employer', 'admin'),
  asyncHandler(async (req, res) => {
    const returnOrigin =
      typeof req.query.origin === 'string' && req.query.origin
        ? req.query.origin
        : req.headers.origin || req.headers.referer;
    const returnPath =
      typeof req.query.returnPath === 'string' && req.query.returnPath
        ? req.query.returnPath
        : '/meet';
    const loginHint =
      typeof req.query.loginHint === 'string' ? req.query.loginHint.trim() : '';
    const result = meetService.createOAuthAuthorizationUrl({
      userId: req.user.sub,
      returnOrigin,
      returnPath,
      loginHint
    });
    res.json({ data: result });
  })
);

meetApiRouter.post(
  '/disconnect',
  requireAuth,
  requireRole('employer', 'admin'),
  asyncHandler(async (req, res) => {
    const result = await meetService.disconnectUserGoogleAccount(req.user.sub);
    res.json({ data: result });
  })
);

meetApiRouter.get(
  '/interviews',
  requireAuth,
  requireRole('employer', 'admin'),
  asyncHandler(async (req, res) => {
    const interviews = await meetService.listEmployerInterviews(
      req.user.role === 'admin' ? null : req.user.sub
    );
    res.json({ data: interviews });
  })
);

meetApiRouter.post(
  '/create',
  requireAuth,
  requireRole('employer', 'admin'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const input = createMeetSchema.parse(req.body ?? {});
    const meeting = await meetService.createMeetMeeting(input, {
      employerId: req.user.sub,
      applicationId: input.applicationId ?? null
    });
    res.status(201).json({ data: meeting });
  })
);

meetApiRouter.patch(
  '/interviews/:id/join-status',
  requireAuth,
  requireRole('employer', 'admin'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const input = joinStatusSchema.parse(req.body ?? {});
    const interview = await meetService.setInterviewJoinStatus({
      interviewId: req.params.id,
      employerId: req.user.role === 'admin' ? null : req.user.sub,
      joinStatus: input.joinStatus
    });
    res.json({ data: interview });
  })
);

meetApiRouter.post(
  '/interviews/:id/join',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const interview = await meetService.markInterviewCandidateJoined({
      interviewId: req.params.id,
      candidateId: req.user.sub
    });
    res.json({ data: interview });
  })
);

meetApiRouter.delete(
  '/interviews/:id',
  requireAuth,
  requireRole('employer', 'admin'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const result = await meetService.deleteInterview({
      interviewId: req.params.id,
      employerId: req.user.role === 'admin' ? null : req.user.sub
    });
    res.json({ data: result });
  })
);

function resolveTrustedRedirectOrigin(candidateOrigin) {
  const configuredOrigins = (Array.isArray(config.corsOrigin) ? config.corsOrigin : [])
    .map((item) => normalizeHttpOrigin(item))
    .filter(Boolean);
  const redirectOrigin = normalizeHttpOrigin(config.google.redirectUri);
  const allowlist = [
    ...new Set([
      ...configuredOrigins,
      ...(redirectOrigin && redirectOrigin !== 'http://localhost:3100' ? [redirectOrigin] : []),
      'http://localhost:5173',
      'http://127.0.0.1:5173'
    ])
  ];
  const fallback = allowlist[0] || 'http://localhost:5173';
  const normalized = normalizeHttpOrigin(candidateOrigin);
  if (!normalized) return fallback;
  const idx = allowlist.indexOf(normalized);
  return idx >= 0 ? allowlist[idx] : fallback;
}

function resolveTrustedMeetPath(candidatePath) {
  switch (String(candidatePath ?? '').split('?')[0].split('#')[0].trim()) {
    case '/employer/applications':
      return '/employer/applications';
    case '/employer':
      return '/employer';
    case '/account':
      return '/account';
    default:
      return '/meet';
  }
}

googleCallbackRouter.get('/google/callback', async (req, res) => {
  const loginState = tryDecodeGoogleLoginState(req.query.state);
  if (loginState) {
    const trustedOrigin = resolveTrustedRedirectOrigin(loginState.origin);
    try {
      const result = await completeGoogleLogin({
        code: req.query.code,
        state: req.query.state,
        error: req.query.error
      });
      const finalOrigin = resolveTrustedRedirectOrigin(result.origin);
      const fragment = new URLSearchParams({ google_token: result.token });
      if (result.redirect) fragment.set('redirect', result.redirect);
      if (result.googleHint) fragment.set('google_hint', JSON.stringify(result.googleHint));
      res.redirect(302, `${finalOrigin}/login#${fragment.toString()}`);
      return;
    } catch (error) {
      const message =
        error?.name === 'AppError'
          ? error.message
          : 'Google ile giriş tamamlanamadı.';
      res.redirect(302, `${trustedOrigin}/login?google_error=${encodeURIComponent(message)}`);
      return;
    }
  }

  try {
    const result = await meetService.handleOAuthCallback({
      code: req.query.code,
      state: req.query.state,
      error: req.query.error
    });
    const trustedOrigin = resolveTrustedRedirectOrigin(result.returnOrigin);
    const trustedPath = resolveTrustedMeetPath(result.returnPath);
    res.redirect(302, `${trustedOrigin}${trustedPath}?connected=1`);
  } catch (error) {
    const trustedOrigin = resolveTrustedRedirectOrigin('');
    const message =
      error?.name === 'AppError'
        ? error.message
        : 'Google hesabı bağlanırken beklenmeyen bir hata oluştu.';
    res.redirect(302, `${trustedOrigin}/meet?google_error=${encodeURIComponent(message)}`);
  }
});
