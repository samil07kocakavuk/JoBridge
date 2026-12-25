import crypto from 'node:crypto';
import { google } from 'googleapis';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { meetRepository } from '../../modules/meet/meet.repository.js';

const SCOPES = [
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/calendar.events'
];

export function isGoogleConfigured() {
  return Boolean(
    config.google.clientId &&
      config.google.clientSecret &&
      config.google.redirectUri
  );
}

export function assertGoogleConfigured() {
  if (!isGoogleConfigured()) {
    throw new AppError(
      'GOOGLE_NOT_CONFIGURED',
      'Google OAuth yapılandırılmamış (.env içinde GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET ve GOOGLE_REDIRECT_URI gerekli)',
      503
    );
  }
}

function createOAuth2Client() {
  assertGoogleConfigured();
  return new google.auth.OAuth2(
    config.google.clientId,
    config.google.clientSecret,
    config.google.redirectUri
  );
}

export async function readUserStoredToken(userId) {
  if (!userId) return null;
  return meetRepository.getUserToken(userId);
}

export async function writeUserStoredToken(userId, data) {
  if (!userId) {
    throw new AppError('UNAUTHENTICATED', 'Kullanıcı oturumu bulunamadı', 401);
  }
  return meetRepository.saveUserToken(userId, data);
}

export async function clearUserStoredToken(userId) {
  if (!userId) return;
  await meetRepository.deleteUserToken(userId);
}

export function buildConsentUrl(state, loginHint = '') {
  const oauth2Client = createOAuth2Client();
  const cleanHint = String(loginHint ?? '').trim();
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: cleanHint ? 'consent' : 'consent select_account',
    include_granted_scopes: true,
    scope: SCOPES,
    ...(cleanHint ? { login_hint: cleanHint } : {}),
    state
  });
}

export async function exchangeCodeAndStoreUserToken(userId, code) {
  if (!userId) {
    throw new AppError('INVALID_OAUTH_STATE', 'OAuth state içinde işveren kimliği bulunamadı.', 400);
  }

  const oauth2Client = createOAuth2Client();
  let tokens;

  try {
    const result = await oauth2Client.getToken(code);
    tokens = result.tokens;
  } catch (error) {
    throw mapGoogleError(error, 'Google yetkilendirme kodu token ile değiştirilemedi');
  }

  const existing = await readUserStoredToken(userId);
  const refreshToken = tokens?.refresh_token || existing?.refresh_token;

  if (!refreshToken) {
    throw new AppError(
      'GOOGLE_NO_REFRESH_TOKEN',
      'Google refresh token dönmedi. Lütfen Google hesap izinlerinden uygulamayı kaldırıp tekrar bağlayın.',
      400
    );
  }

  oauth2Client.setCredentials({
    ...tokens,
    refresh_token: refreshToken
  });

  let organizerEmail = existing?.organizer || null;
  try {
    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const userInfo = await oauth2.userinfo.get();
    organizerEmail = userInfo?.data?.email || organizerEmail;
  } catch {
    try {
      const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
      const cal = await calendar.calendars.get({ calendarId: 'primary' });
      if (cal?.data?.id?.includes('@')) {
        organizerEmail = cal.data.id;
      }
    } catch {
      // Keep null if unavailable
    }
  }

  const record = {
    refresh_token: refreshToken,
    access_token: tokens?.access_token || undefined,
    expiry_date: tokens?.expiry_date || undefined,
    scope: tokens?.scope || existing?.scope || undefined,
    token_type: tokens?.token_type || 'Bearer',
    organizer: organizerEmail
  };

  await writeUserStoredToken(userId, record);
  return { organizer: organizerEmail };
}

async function getAuthenticatedClientForUser(userId) {
  const oauth2Client = createOAuth2Client();
  const stored = await readUserStoredToken(userId);

  if (!stored?.refresh_token) {
    throw new AppError(
      'GOOGLE_NOT_CONNECTED',
      'Bu işveren hesabına bağlı bir Google hesabı yok. Önce kendi Google hesabınızı bağlayın.',
      409
    );
  }

  oauth2Client.setCredentials({
    refresh_token: stored.refresh_token,
    access_token: stored.access_token || undefined,
    expiry_date: stored.expiry_date || undefined
  });

  oauth2Client.on('tokens', (newTokens) => {
    readUserStoredToken(userId)
      .then((current) => {
        if (!current?.refresh_token && !newTokens.refresh_token) return;
        const merged = {
          ...(current || {}),
          access_token: newTokens.access_token ?? current?.access_token,
          expiry_date: newTokens.expiry_date ?? current?.expiry_date,
          refresh_token: newTokens.refresh_token ?? current?.refresh_token
        };
        return writeUserStoredToken(userId, merged);
      })
      .catch(() => {});
  });

  return { oauth2Client, stored };
}

export async function insertMeetCalendarEventForUser(
  userId,
  { title, description, startAt, endAt, attendees = [] }
) {
  const { oauth2Client, stored } = await getAuthenticatedClientForUser(userId);
  const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

  const organizerLower = (stored.organizer || '').toLowerCase();
  const cleanAttendees = [...new Set(attendees.map((e) => e.trim().toLowerCase()))]
    .filter((email) => email && email !== organizerLower);

  let response;
  try {
    response = await calendar.events.insert({
      calendarId: 'primary',
      conferenceDataVersion: 1,
      sendUpdates: 'all',
      requestBody: {
        summary: title,
        description: description || undefined,
        start: { dateTime: startAt, timeZone: 'Europe/Istanbul' },
        end: { dateTime: endAt, timeZone: 'Europe/Istanbul' },
        attendees: cleanAttendees.map((email) => ({ email })),
        conferenceData: {
          createRequest: {
            requestId: crypto.randomUUID(),
            conferenceSolutionKey: { type: 'hangoutsMeet' }
          }
        }
      }
    });
  } catch (error) {
    throw mapGoogleError(error, 'Google Takvim etkinliği ve Meet bağlantısı oluşturulamadı');
  }

  const event = response.data;
  const meetLink =
    event.hangoutLink ||
    event.conferenceData?.entryPoints?.find((entry) => entry.entryPointType === 'video')?.uri ||
    null;

  if (!meetLink) {
    throw new AppError(
      'MEET_LINK_MISSING',
      'Etkinlik oluşturuldu ancak Google Meet bağlantısı üretilemedi.',
      502
    );
  }

  const organizer = event.organizer?.email || stored.organizer || null;
  if (organizer && organizer !== stored.organizer) {
    await writeUserStoredToken(userId, { ...stored, organizer }).catch(() => {});
  }

  return {
    eventId: event.id,
    meetLink,
    htmlLink: event.htmlLink || null,
    organizer,
    attendees: cleanAttendees,
    startAt: event.start?.dateTime || startAt,
    endAt: event.end?.dateTime || endAt
  };
}

export async function updateMeetCalendarEventForUser(
  userId,
  eventId,
  { title, description, startAt, endAt, attendees = [] }
) {
  const { oauth2Client, stored } = await getAuthenticatedClientForUser(userId);
  const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
  const organizerLower = (stored.organizer || '').toLowerCase();
  const cleanAttendees = [...new Set(attendees.map((email) => email.trim().toLowerCase()))]
    .filter((email) => email && email !== organizerLower);

  try {
    const response = await calendar.events.patch({
      calendarId: 'primary',
      eventId,
      conferenceDataVersion: 1,
      sendUpdates: 'all',
      requestBody: {
        summary: title,
        description: description || undefined,
        start: { dateTime: startAt, timeZone: 'Europe/Istanbul' },
        end: { dateTime: endAt, timeZone: 'Europe/Istanbul' },
        attendees: cleanAttendees.map((email) => ({ email }))
      }
    });
    const event = response.data;
    const meetLink =
      event.hangoutLink ||
      event.conferenceData?.entryPoints?.find((entry) => entry.entryPointType === 'video')?.uri ||
      null;
    return {
      eventId: event.id,
      meetLink,
      htmlLink: event.htmlLink || null,
      organizer: event.organizer?.email || stored.organizer || null,
      attendees: cleanAttendees,
      startAt: event.start?.dateTime || startAt,
      endAt: event.end?.dateTime || endAt
    };
  } catch (error) {
    throw mapGoogleError(error, 'Google Takvim etkinliği güncellenemedi');
  }
}

export async function deleteMeetCalendarEventForUser(userId, eventId) {
  const { oauth2Client } = await getAuthenticatedClientForUser(userId);
  const calendar = google.calendar({ version: 'v3', auth: oauth2Client });
  try {
    await calendar.events.delete({ calendarId: 'primary', eventId, sendUpdates: 'all' });
  } catch (error) {
    const status = Number(error?.code || error?.response?.status || 0);
    if (status !== 404 && status !== 410) {
      throw mapGoogleError(error, 'Google Takvim etkinliği iptal edilemedi');
    }
  }
  return { deleted: true };
}

function mapGoogleError(error, fallbackMessage) {
  const status = Number(error?.code || error?.response?.status || 0);
  const apiReason =
    error?.errors?.[0]?.reason ||
    error?.response?.data?.error?.errors?.[0]?.reason ||
    error?.response?.data?.error ||
    '';

  if (status === 401 || apiReason === 'invalid_grant') {
    return new AppError(
      'GOOGLE_AUTH_EXPIRED',
      'Google oturumu geçersiz veya süresi dolmuş. Lütfen kendi Google hesabınızı yeniden bağlayın.',
      401
    );
  }

  if (status === 403) {
    return new AppError(
      'GOOGLE_FORBIDDEN',
      'Google Calendar API yetki/izin hatası (Calendar API etkin mi ve calendar.events izni verildi mi kontrol edin).',
      403
    );
  }

  if (status === 429) {
    return new AppError(
      'GOOGLE_RATE_LIMIT',
      'Google API kota sınırına ulaşıldı. Lütfen biraz bekleyip tekrar deneyin.',
      429
    );
  }

  return new AppError('GOOGLE_API_ERROR', fallbackMessage, 502);
}
