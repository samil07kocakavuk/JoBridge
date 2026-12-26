import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import {
  normalizeHttpOrigin,
  sanitizeReturnOrigin as sanitizeReturnOriginWithAllowlist,
  sanitizeReturnPath as sanitizeReturnPathWithDefault
} from '../../lib/validators.js';
import { pool } from '../../db.js';
import { applicationsRepository } from '../applications/applications.repository.js';
import { jobsRepository } from '../jobs/jobs.repository.js';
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
  if (!employerId) {
    throw new AppError('UNAUTHENTICATED', 'İşveren kimliği bulunamadı', 401);
  }

  if (applicationId) {
    const application = await applicationsRepository.findById(applicationId);
    if (!application || application.deletedAt) {
      throw new AppError('APPLICATION_NOT_FOUND', 'Başvuru bulunamadı', 404);
    }
    const job = await jobsRepository.findById(application.jobId);
    if (!job) {
      throw new AppError('JOB_NOT_FOUND', 'İlan bulunamadı', 404);
    }
    if (job.source !== 'internal' || job.employerId !== employerId) {
      throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
    }
  }

  assertGoogleConfigured();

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

export async function markInterviewCandidateJoined({ interviewId, candidateId }) {
  const interview = await meetRepository.findById(interviewId);
  if (!interview || !interview.applicationId) {
    throw new AppError('INTERVIEW_NOT_FOUND', 'Mülakat bulunamadı', 404);
  }
  const application = await applicationsRepository.findById(interview.applicationId);
  if (!application || application.candidateId !== candidateId) {
    throw new AppError('FORBIDDEN', 'Bu mülakata erişim yetkiniz yok', 403);
  }
  const updated = await meetRepository.markCandidateJoined(interviewId);
  return updated ?? interview;
}

export async function deleteInterview({ interviewId, employerId }) {
  const interview = await meetRepository.findById(interviewId);
  if (!interview || (employerId && interview.employerId !== employerId)) {
    throw new AppError('INTERVIEW_NOT_FOUND', 'Mülakat bulunamadı veya yetkiniz yok', 404);
  }
  const endMs = new Date(interview.endAt || interview.startAt).getTime();
  const isPast = Number.isFinite(endMs) && endMs < Date.now();
  if (!isPast && interview.status !== 'cancelled') {
    throw new AppError(
      'INTERVIEW_STILL_ACTIVE',
      'Sadece tarihi geçmiş veya iptal edilmiş mülakatlar silinebilir.',
      409
    );
  }
  const deleted = await meetRepository.deleteInterview(interviewId, employerId);
  if (!deleted) {
    throw new AppError('INTERVIEW_NOT_FOUND', 'Mülakat bulunamadı veya yetkiniz yok', 404);
  }
  return { deleted: true, interviewId };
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

export function sanitizeReturnOrigin(origin) {
  const allowedOrigins = [];
  for (const item of config.corsOrigin ?? []) {
    if (!item || item === '*') continue;
    const normalized = normalizeHttpOrigin(item);
    if (normalized && !allowedOrigins.includes(normalized)) {
      allowedOrigins.push(normalized);
    }
  }

  const redirectOrigin = normalizeHttpOrigin(config.google?.redirectUri);
  if (!allowedOrigins.length && redirectOrigin) {
    allowedOrigins.push(redirectOrigin);
  }

  const fallback = allowedOrigins[0] || 'http://localhost:5173';
  return sanitizeReturnOriginWithAllowlist(origin, allowedOrigins, fallback);
}

export function sanitizeReturnPath(returnPath) {
  return sanitizeReturnPathWithDefault(returnPath, '/meet');
}
