import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { pool } from '../../db.js';
import { createNotification } from '../notifications/notifications.service.js';
import { meetRepository } from './meet.repository.js';
import {
  assertGoogleConfigured,
  buildConsentUrl,
  clearUserStoredToken,
  deleteMeetCalendarEventForUser,
  exchangeCodeAndStoreUserToken,
  insertMeetCalendarEventForUser,
  updateMeetCalendarEventForUser,
  isGoogleConfigured,
  readUserStoredToken
} from '../../integrations/google/calendar.client.js';

export async function getMeetStatusForUser(userId) {
  const configured = isGoogleConfigured();
  if (!configured) {
    return {
      configured: false,
      connected: false,
      organizer: null
    };
  }

  const stored = await readUserStoredToken(userId);
  const connected = Boolean(stored?.refresh_token);

  return {
    configured: true,
    connected,
    organizer: connected ? stored?.organizer ?? null : null
  };
}

export function createOAuthAuthorizationUrl({ userId, returnOrigin, returnPath, loginHint } = {}) {
  assertGoogleConfigured();

  if (!userId) {
    throw new AppError('UNAUTHENTICATED', 'Google hesabı bağlamak için işveren oturumu gerekli', 401);
  }

  const state = jwt.sign(
    {
      purpose: 'google_oauth',
      uid: userId,
      origin: sanitizeReturnOrigin(returnOrigin),
      path: sanitizeReturnPath(returnPath),
      nonce: crypto.randomBytes(12).toString('hex')
    },
    config.jwtSecret,
    { expiresIn: '15m' }
  );

  const url = buildConsentUrl(state, loginHint);
  return { url };
}

export async function handleOAuthCallback({ code, state, error }) {
  if (error) {
    throw new AppError(
      'GOOGLE_OAUTH_DENIED',
      'Google yetkilendirme işlemi iptal edildi veya reddedildi.',
      400
    );
  }

  if (!state || typeof state !== 'string') {
    throw new AppError('INVALID_OAUTH_STATE', 'OAuth state parametresi eksik.', 400);
  }

  let decoded;
  try {
    decoded = jwt.verify(state, config.jwtSecret);
  } catch {
    throw new AppError(
      'INVALID_OAUTH_STATE',
      'OAuth state geçersiz veya süresi dolmuş. Lütfen bağlantıyı kendi işveren hesabınızdan tekrar başlatın.',
      400
    );
  }

  if (decoded?.purpose !== 'google_oauth' || !decoded?.uid) {
    throw new AppError('INVALID_OAUTH_STATE', 'Geçersiz OAuth state türü.', 400);
  }

  if (!code || typeof code !== 'string') {
    throw new AppError('MISSING_OAUTH_CODE', 'Google yetkilendirme kodu eksik.', 400);
  }

  const result = await exchangeCodeAndStoreUserToken(decoded.uid, code);
  return {
    userId: decoded.uid,
    organizer: result.organizer,
    returnOrigin: sanitizeReturnOrigin(decoded.origin),
    returnPath: sanitizeReturnPath(decoded.path)
  };
}

export async function disconnectUserGoogleAccount(userId) {
  await clearUserStoredToken(userId);
  return { connected: false, organizer: null };
}

export async function createMeetMeeting(input, { employerId, applicationId = null } = {}) {
  assertGoogleConfigured();

  if (!employerId) {
    throw new AppError('UNAUTHENTICATED', 'İşveren kimliği bulunamadı', 401);
  }

  const stored = await readUserStoredToken(employerId);
  if (!stored?.refresh_token) {
    const { url } = createOAuthAuthorizationUrl({ userId: employerId });
    throw new AppError(
      'GOOGLE_NOT_CONNECTED',
      'Kendi işveren profilinize bağlı bir Google hesabı yok. Önce kendi Google hesabınızı bağlayın.',
      409,
      { oauthUrl: url }
    );
  }

  const event = await insertMeetCalendarEventForUser(employerId, input);
  const nowIso = new Date().toISOString();

  const record = {
    id: crypto.randomUUID(),
    applicationId: applicationId ?? null,
    employerId,
    title: input.title,
    description: input.description ?? '',
    startAt: event.startAt,
    endAt: event.endAt,
    meetLink: event.meetLink,
    eventId: event.eventId,
    htmlLink: event.htmlLink,
    organizer: event.organizer,
    attendees: event.attendees,
    status: 'scheduled',
    joinStatus: applicationId ? 'approved' : 'pending',
    createdAt: nowIso,
    updatedAt: nowIso
  };

  let persisted = record;
  try {
    persisted = (await meetRepository.upsertInterview(record)) ?? record;
  } catch {
    // Keep returning live Meet result
  }

  if (applicationId && persisted?.meetLink) {
    try {
      const [rows] = await pool.execute(
        'SELECT candidate_id FROM applications WHERE id = ? LIMIT 1',
        [applicationId]
      );
      const candidateId = rows[0]?.candidate_id;
      if (candidateId) {
        const startText = persisted.startAt
          ? new Date(persisted.startAt).toLocaleString('tr-TR', {
              dateStyle: 'medium',
              timeStyle: 'short'
            })
          : '';
        await createNotification({
          userId: candidateId,
          type: 'interview',
          title: 'Yeni Google Meet mülakat daveti',
          body: `${persisted.title}${startText ? ` · ${startText}` : ''} · Meet: ${persisted.meetLink}`,
          link: '/applications'
        });
      }
    } catch {
      // Notification is best-effort.
    }
  }

  return persisted;
}

export async function listEmployerInterviews(employerId) {
  try {
    return await meetRepository.listInterviewsByEmployer(employerId);
  } catch {
    return [];
  }
}

export async function rescheduleInterview({
  interviewId,
  employerId,
  startAt,
  endAt,
  title,
  description,
  attendees
}) {
  const interview = await meetRepository.findById(interviewId);
  if (!interview) {
    throw new AppError('INTERVIEW_NOT_FOUND', 'Mülakat bulunamadı', 404);
  }
  if (employerId && interview.employerId !== employerId) {
    throw new AppError('INTERVIEW_FORBIDDEN', 'Bu mülakat üzerinde yetkiniz yok', 403);
  }

  let event = null;
  let warning = null;
  if (interview.eventId) {
    try {
      event = await updateMeetCalendarEventForUser(employerId || interview.employerId, interview.eventId, {
        title: title || interview.title,
        description: description ?? interview.description,
        startAt,
        endAt,
        attendees: attendees ?? interview.attendees ?? []
      });
    } catch (error) {
      if (!['GOOGLE_NOT_CONNECTED', 'GOOGLE_NOT_CONFIGURED'].includes(error.code)) throw error;
      warning = 'Google Meet bağlı değil; mülakat yalnızca uygulama içinde güncellendi.';
    }
  }

  const updated = await meetRepository.updateInterview(interviewId, {
    title: title || interview.title,
    description: description ?? interview.description,
    startAt: event?.startAt || startAt,
    endAt: event?.endAt || endAt,
    meetLink: event?.meetLink || interview.meetLink,
    htmlLink: event?.htmlLink || interview.htmlLink,
    attendees: event?.attendees || attendees || interview.attendees || [],
    status: 'scheduled',
    joinStatus: 'pending'
  });
  return { interview: updated, warning };
}

export async function cancelInterview({ interviewId, employerId }) {
  const interview = await meetRepository.findById(interviewId);
  if (!interview) {
    throw new AppError('INTERVIEW_NOT_FOUND', 'Mülakat bulunamadı', 404);
  }
  if (employerId && interview.employerId !== employerId) {
    throw new AppError('INTERVIEW_FORBIDDEN', 'Bu mülakat üzerinde yetkiniz yok', 403);
  }

  let warning = null;
  if (interview.eventId) {
    try {
      await deleteMeetCalendarEventForUser(employerId || interview.employerId, interview.eventId);
    } catch (error) {
      if (!['GOOGLE_NOT_CONNECTED', 'GOOGLE_NOT_CONFIGURED'].includes(error.code)) throw error;
      warning = 'Google Meet bağlı değil; mülakat yalnızca uygulama içinde iptal edildi.';
    }
  }

  const updated = await meetRepository.updateInterview(interviewId, {
    status: 'cancelled',
    joinStatus: 'rejected'
  });
  return { interview: updated, warning };
}

export async function setInterviewJoinStatus({ interviewId, employerId, joinStatus }) {
  const updated = await meetRepository.updateJoinStatus(interviewId, employerId, joinStatus);
  if (!updated) {
    throw new AppError('INTERVIEW_NOT_FOUND', 'Mülakat bulunamadı veya yetkiniz yok', 404);
  }
  return updated;
}

export async function getInterviewsMapByApplicationIds(applicationIds) {
  try {
    return await meetRepository.findInterviewsByApplicationIds(applicationIds);
  } catch {
    return new Map();
  }
}

export async function getInterviewByApplicationId(applicationId) {
  try {
    return await meetRepository.findInterviewByApplicationId(applicationId);
  } catch {
    return null;
  }
}

function sanitizeReturnOrigin(origin) {
  if (!origin || typeof origin !== 'string') return 'http://localhost:5173';
  try {
    const parsed = new URL(origin);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.origin;
    }
  } catch {
    // ignore invalid URL
  }
  return 'http://localhost:5173';
}

function sanitizeReturnPath(path) {
  if (!path || typeof path !== 'string' || !path.startsWith('/')) return '/meet';
  if (path.startsWith('//')) return '/meet';
  return path;
}
