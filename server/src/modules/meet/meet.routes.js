import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { requireVerifiedEmail } from '../../middleware/requireVerifiedEmail.js';
import { asyncHandler } from '../../lib/async-handler.js';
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

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderCallbackHtml({ ok, title, message, organizer, returnUrl }) {
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const safeOrganizer = organizer ? escapeHtml(organizer) : '';
  const safeReturnUrl = escapeHtml(returnUrl || `${meetService.sanitizeReturnOrigin()}/meet`);
  const accentColor = ok ? '#566641' : '#cf4a32';

  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle} · İstihdam Masası</title>
  <style>
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      background: #f2eee5;
      color: #181512;
      font-family: system-ui, -apple-system, Segoe UI, sans-serif;
      padding: 24px;
    }
    .card {
      max-width: 480px;
      width: 100%;
      background: #fbf8f1;
      border: 1px solid #b8ac97;
      box-shadow: 5px 5px 0 rgba(24, 21, 18, 0.08);
      padding: 32px;
    }
    .eyebrow {
      font-family: Consolas, monospace;
      font-size: 11px;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: ${accentColor};
      margin: 0 0 12px;
    }
    h1 {
      font-family: Georgia, serif;
      font-weight: 400;
      font-size: 28px;
      margin: 0 0 12px;
    }
    p {
      margin: 0 0 16px;
      color: #423d34;
      line-height: 1.55;
      font-size: 15px;
    }
    .meta {
      font-family: Consolas, monospace;
      font-size: 12px;
      padding: 10px 12px;
      background: #e8e1d3;
      border: 1px solid #d7cebd;
      margin-bottom: 20px;
    }
    .btn {
      display: inline-block;
      padding: 11px 18px;
      background: #181512;
      color: #f2eee5;
      text-decoration: none;
      font-family: Consolas, monospace;
      font-size: 11px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      border: 1px solid #181512;
    }
    .btn:hover {
      background: #cf4a32;
      border-color: #cf4a32;
    }
  </style>
</head>
<body>
  <div class="card">
    <p class="eyebrow">${ok ? 'Google OAuth · Bağlandı' : 'Google OAuth · Hata'}</p>
    <h1>${safeTitle}</h1>
    <p>${safeMessage}</p>
    ${safeOrganizer ? `<div class="meta">Organizer: ${safeOrganizer}</div>` : ''}
    <a class="btn" href="${safeReturnUrl}">Uygulamaya dön →</a>
  </div>
</body>
</html>`;
}

googleCallbackRouter.get('/google/callback', async (req, res) => {
  const loginState = tryDecodeGoogleLoginState(req.query.state);
  if (loginState) {
    const origin = meetService.sanitizeReturnOrigin(loginState.origin);
    try {
      const result = await completeGoogleLogin({
        code: req.query.code,
        state: req.query.state,
        error: req.query.error
      });
      const fragment = new URLSearchParams({ google_token: result.token });
      if (result.redirect) fragment.set('redirect', result.redirect);
      if (result.googleHint) fragment.set('google_hint', JSON.stringify(result.googleHint));
      res.redirect(302, `${result.origin}/login#${fragment.toString()}`);
      return;
    } catch (error) {
      const message =
        error?.name === 'AppError'
          ? error.message
          : 'Google ile giriş tamamlanamadı.';
      res.redirect(302, `${origin}/login?google_error=${encodeURIComponent(message)}`);
      return;
    }
  }

  try {
    const result = await meetService.handleOAuthCallback({
      code: req.query.code,
      state: req.query.state,
      error: req.query.error
    });
    const separator = result.returnPath.includes('?') ? '&' : '?';
    const returnUrl = `${result.returnOrigin}${result.returnPath}${separator}connected=1`;
    res
      .status(200)
      .type('html')
      .send(
        renderCallbackHtml({
          ok: true,
          title: 'Google hesabı bağlandı.',
          message:
            'Google Takvim ve Meet bağlantısı tamamlandı. Bu pencereyi kapatabilir veya aşağıdaki butonla uygulamaya dönebilirsiniz.',
          organizer: result.organizer,
          returnUrl
        })
      );
  } catch (error) {
    const status =
      error?.status && Number.isInteger(error.status) && error.status >= 400 && error.status < 600
        ? error.status
        : 502;
    const message =
      error?.name === 'AppError'
        ? error.message
        : 'Google hesabı bağlanırken beklenmeyen bir hata oluştu.';
    res
      .status(status)
      .type('html')
      .send(
        renderCallbackHtml({
          ok: false,
          title: 'Bağlantı tamamlanamadı.',
          message,
          returnUrl: `${meetService.sanitizeReturnOrigin()}/meet`
        })
      );
  }
});
