import crypto from 'node:crypto';
import path from 'node:path';
import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { toIso, toSqlDate } from '../../lib/formatters.js';
import { profileService } from '../profile/profile.service.js';
import { applicationsRepository } from '../applications/applications.repository.js';
import { jobsRepository } from '../jobs/jobs.repository.js';
import { createNotification } from '../notifications/notifications.service.js';
import { publishToUser } from '../../realtime/event-bus.js';

function rowToMessage(row) {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    body: row.body,
    createdAt: toIso(row.created_at),
    readAt: toIso(row.read_at)
  };
}

async function getContext(applicationId, user) {
  const application = await applicationsRepository.findById(applicationId);
  if (!application) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Application not found', 404);
  }

  const job = await jobsRepository.findById(application.jobId);
  if (!job || job.source !== 'internal' || !job.employerId) {
    throw new AppError('MESSAGING_UNAVAILABLE', 'Bu ilan için mesajlaşma yok', 400);
  }

  const isCandidate = application.candidateId === user.sub;
  const isEmployer = job.employerId === user.sub;
  if (!isCandidate && !isEmployer) {
    throw new AppError('FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  return { application, job, isCandidate, isEmployer };
}

async function getConversationForUser(conversationId, userId) {
  const [rows] = await pool.execute(
    'SELECT * FROM conversations WHERE id = ? LIMIT 1',
    [conversationId]
  );
  const conversation = rows[0];
  if (!conversation) {
    throw new AppError('CONVERSATION_NOT_FOUND', 'Konuşma bulunamadı', 404);
  }
  if (conversation.candidate_id !== userId && conversation.employer_id !== userId) {
    throw new AppError('FORBIDDEN', 'Bu konuşmada yetkiniz yok', 403);
  }
  return conversation;
}

export async function startConversation(user, target) {
  const input = typeof target === 'string' ? { applicationId: target } : (target ?? {});
  if (input.applicationId) {
    const { application, job } = await getContext(input.applicationId, user);

    const [existing] = await pool.execute(
      `SELECT id, application_id
       FROM conversations
       WHERE application_id = ?
          OR (job_id = ? AND candidate_id = ?)
       ORDER BY (application_id IS NOT NULL) DESC, created_at ASC
       LIMIT 1`,
      [input.applicationId, job.id, application.candidateId]
    );
    if (existing[0]) {
      if (!existing[0].application_id) {
        await pool.execute(
          'UPDATE conversations SET application_id = ? WHERE id = ? AND application_id IS NULL',
          [input.applicationId, existing[0].id]
        );
      }
      return { id: existing[0].id, created: false };
    }

    const id = crypto.randomUUID();
    const timestamp = toSqlDate(new Date());
    try {
      await pool.execute(
        `INSERT INTO conversations
           (id, application_id, job_id, candidate_id, employer_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, input.applicationId, job.id, application.candidateId, job.employerId, timestamp, timestamp]
      );
      return { id, created: true };
    } catch (error) {
      if (error?.code === 'ER_DUP_ENTRY') {
        const [concurrent] = await pool.execute(
          'SELECT id FROM conversations WHERE application_id = ? LIMIT 1',
          [input.applicationId]
        );
        if (concurrent[0]) return { id: concurrent[0].id, created: false };
      }
      throw error;
    }
  }

  const jobId = input.jobId;
  if (!jobId) {
    throw new AppError('VALIDATION_ERROR', 'Başvuru veya ilan gerekli', 400);
  }
  if (user.role !== 'candidate') {
    throw new AppError('FORBIDDEN', 'İlan üzerinden mesajlaşmayı aday başlatabilir', 403);
  }

  const existingApp = await applicationsRepository.findByCandidateJob(user.sub, jobId);
  if (existingApp) {
    return startConversation(user, { applicationId: existingApp.id });
  }

  const job = await jobsRepository.findById(jobId);
  if (!job || job.source !== 'internal' || !job.employerId) {
    throw new AppError('MESSAGING_UNAVAILABLE', 'Bu ilan için mesajlaşma yok', 400);
  }

  const [existingByJob] = await pool.execute(
    'SELECT id FROM conversations WHERE job_id = ? AND candidate_id = ? LIMIT 1',
    [jobId, user.sub]
  );
  if (existingByJob[0]) return { id: existingByJob[0].id, created: false };

  const id = crypto.randomUUID();
  const timestamp = toSqlDate(new Date());
  await pool.execute(
    `INSERT INTO conversations
       (id, application_id, job_id, candidate_id, employer_id, created_at, updated_at)
     VALUES (?, NULL, ?, ?, ?, ?, ?)`,
    [id, jobId, user.sub, job.employerId, timestamp, timestamp]
  );
  return { id, created: true };
}

function companyLogoUrlFor(logoPath) {
  return logoPath ? `/uploads/company/${path.basename(logoPath)}` : '';
}

function parseEmailVisibility(raw) {
  let parsed = {};
  if (raw && typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = {};
    }
  } else if (raw && typeof raw === 'object') {
    parsed = raw;
  }
  return parsed?.email || 'employers';
}

function rowToConversation(row, viewerUserId = null) {
  const emailVisible =
    viewerUserId === row.candidate_id ||
    canEmployerSeeField(parseEmailVisibility(row.candidate_privacy));
  return {
    id: row.id,
    applicationId: row.application_id,
    applicationStatus: row.application_status ?? null,
    isBlockedByEmployer: Boolean(row.blocked_by_employer_at),
    blockedAt: toIso(row.blocked_by_employer_at),
    jobId: row.resolved_job_id ?? null,
    candidateId: row.candidate_id,
    employerId: row.employer_id,
    jobTitle: row.job_title,
    jobCompany: row.job_company,
    companyName: row.company_name || row.job_company || '',
    companyLogoUrl: companyLogoUrlFor(row.company_logo_path),
    candidateName: row.candidate_name,
    candidateEmail: emailVisible ? row.candidate_email : '',
    candidatePhotoUrl: row.candidate_photo ? `/uploads/profile/${path.basename(row.candidate_photo)}` : '',
    candidateHeadline: row.candidate_headline || '',
    employerName: row.employer_name,
    employerEmail: row.employer_email,
    lastMessage: row.last_body,
    lastMessageSenderId: row.last_sender_id ?? null,
    lastMessageAt: toIso(row.last_at),
    unread: Number(row.unread ?? 0),
    updatedAt: toIso(row.updated_at)
  };
}

const CONVERSATION_SELECT_SQL = `
  SELECT
    c.*,
    a.status AS application_status,
    COALESCE(c.job_id, a.job_id) AS resolved_job_id,
    j.title AS job_title,
    j.company AS job_company,
    COALESCE(co.name, j.company) AS company_name,
    COALESCE(
      co.logo_path,
      (SELECT c2.logo_path FROM companies c2 WHERE c2.owner_user_id = c.employer_id ORDER BY c2.updated_at DESC LIMIT 1)
    ) AS company_logo_path,
    uc.name AS candidate_name,
    uc.email AS candidate_email,
    ucp.photo_path AS candidate_photo,
    ucp.headline AS candidate_headline,
    ucp.privacy_settings AS candidate_privacy,
    ue.name AS employer_name,
    ue.email AS employer_email,
    (SELECT m.body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_body,
    (SELECT m.sender_id FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_sender_id,
    (SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_at,
    (SELECT COUNT(*) FROM messages m
      WHERE m.conversation_id = c.id AND m.sender_id <> ? AND m.read_at IS NULL) AS unread
  FROM conversations c
  LEFT JOIN applications a ON a.id = c.application_id
  LEFT JOIN job_postings j ON j.id = COALESCE(c.job_id, a.job_id)
  LEFT JOIN companies co ON co.id = j.company_id
  LEFT JOIN users uc ON uc.id = c.candidate_id
  LEFT JOIN candidate_profiles ucp ON ucp.user_id = c.candidate_id
  LEFT JOIN users ue ON ue.id = c.employer_id
`;

export async function previewConversationTarget(user, target) {
  const input = typeof target === 'string' ? { applicationId: target } : (target ?? {});
  let applicationId = null;
  let job = null;
  let candidateId = null;
  let employerId = null;

  if (input.applicationId) {
    const context = await getContext(input.applicationId, user);
    applicationId = input.applicationId;
    job = context.job;
    candidateId = context.application.candidateId;
    employerId = job.employerId;

    const [existingRows] = await pool.execute(
      `${CONVERSATION_SELECT_SQL}
       WHERE (c.application_id = ? OR (c.job_id = ? AND c.candidate_id = ?))
         AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id)
       ORDER BY (c.application_id IS NOT NULL) DESC, c.created_at ASC
       LIMIT 1`,
      [user.sub, applicationId, job.id, candidateId]
    );
    if (existingRows[0]) {
      if (!existingRows[0].application_id) {
        await pool.execute(
          'UPDATE conversations SET application_id = ? WHERE id = ? AND application_id IS NULL',
          [applicationId, existingRows[0].id]
        );
        existingRows[0].application_id = applicationId;
        existingRows[0].application_status = context.application.status ?? existingRows[0].application_status;
      }
      return {
        existingId: existingRows[0].id,
        conversation: rowToConversation(existingRows[0], user.sub)
      };
    }
  } else {
    const jobId = input.jobId;
    if (!jobId) {
      throw new AppError('VALIDATION_ERROR', 'Başvuru veya ilan gerekli', 400);
    }
    if (user.role !== 'candidate') {
      throw new AppError('FORBIDDEN', 'İlan üzerinden mesajlaşmayı aday başlatabilir', 403);
    }

    const existingApp = await applicationsRepository.findByCandidateJob(user.sub, jobId);
    if (existingApp) {
      return previewConversationTarget(user, { applicationId: existingApp.id });
    }

    job = await jobsRepository.findById(jobId);
    if (!job || job.source !== 'internal' || !job.employerId) {
      throw new AppError('MESSAGING_UNAVAILABLE', 'Bu ilan için mesajlaşma yok', 400);
    }
    candidateId = user.sub;
    employerId = job.employerId;

    const [existingRows] = await pool.execute(
      `${CONVERSATION_SELECT_SQL}
       WHERE c.job_id = ? AND c.candidate_id = ?
         AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id)
       LIMIT 1`,
      [user.sub, jobId, candidateId]
    );
    if (existingRows[0]) {
      return { existingId: existingRows[0].id, conversation: rowToConversation(existingRows[0], user.sub) };
    }
  }

  const [[candRows], [empRows]] = await Promise.all([
    pool.execute(
      `SELECT u.name, u.email, cp.photo_path, cp.headline, cp.privacy_settings
       FROM users u
       LEFT JOIN candidate_profiles cp ON cp.user_id = u.id
       WHERE u.id = ? LIMIT 1`,
      [candidateId]
    ),
    pool.execute(
      `SELECT u.name, u.email,
         (SELECT logo_path FROM companies WHERE owner_user_id = u.id ORDER BY updated_at DESC LIMIT 1) AS logo_path,
         (SELECT name FROM companies WHERE owner_user_id = u.id ORDER BY updated_at DESC LIMIT 1) AS company_name
       FROM users u WHERE u.id = ? LIMIT 1`,
      [employerId]
    )
  ]);

  const cand = candRows[0] ?? {};
  const emp = empRows[0] ?? {};
  const companyLogoUrl = job.companyLogoUrl || companyLogoUrlFor(emp.logo_path);
  const draftEmailVisible =
    user.sub === candidateId ||
    canEmployerSeeField(parseEmailVisibility(cand.privacy_settings));

  return {
    existingId: null,
    draft: {
      id: '__draft__',
      isDraft: true,
      applicationId,
      jobId: job.id,
      candidateId,
      employerId,
      jobTitle: job.title,
      jobCompany: job.company,
      companyName: job.company || emp.company_name || '',
      companyLogoUrl,
      candidateName: cand.name ?? null,
      candidateEmail: draftEmailVisible ? (cand.email ?? null) : '',
      candidatePhotoUrl: cand.photo_path ? `/uploads/profile/${path.basename(cand.photo_path)}` : '',
      candidateHeadline: cand.headline || '',
      employerName: emp.name ?? null,
      employerEmail: emp.email ?? null,
      lastMessage: null,
      lastMessageSenderId: null,
      lastMessageAt: null,
      unread: 0
    }
  };
}

export async function listConversations(userId) {
  const [rows] = await pool.execute(
    `${CONVERSATION_SELECT_SQL}
     WHERE (c.candidate_id = ? OR c.employer_id = ?)
       AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id)
     ORDER BY c.updated_at DESC`,
    [userId, userId, userId]
  );

  return rows.map((row) => rowToConversation(row, userId));
}

export async function listMessages(userId, conversationId) {
  await getConversationForUser(conversationId, userId);
  const [rows] = await pool.execute(
    'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, id ASC',
    [conversationId]
  );
  return rows.map(rowToMessage);
}

export async function sendMessage(user, conversationId, body) {
  const conversation = await getConversationForUser(conversationId, user.sub);
  if (conversation.blocked_by_employer_at) {
    if (user.sub === conversation.candidate_id) {
      throw new AppError(
        'CONVERSATION_BLOCKED',
        'İşveren bu sohbeti engellediği için mesaj gönderemezsiniz',
        403
      );
    }
    throw new AppError(
      'CONVERSATION_BLOCKED',
      'Mesaj göndermek için önce adayın engelini kaldırın',
      403
    );
  }
  const text = String(body ?? '').trim();
  if (!text) {
    throw new AppError('MESSAGE_EMPTY', 'Mesaj boş olamaz', 400);
  }
  if (text.length > 2000) {
    throw new AppError('MESSAGE_TOO_LONG', 'Mesaj 2000 karakteri aşamaz', 400);
  }

  const id = crypto.randomUUID();
  const timestamp = toSqlDate(new Date());
  await pool.execute(
    `INSERT INTO messages (id, conversation_id, sender_id, body, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [id, conversationId, user.sub, text, timestamp]
  );
  await pool.execute('UPDATE conversations SET updated_at = ? WHERE id = ?', [timestamp, conversationId]);

  const recipient = conversation.candidate_id === user.sub
    ? conversation.employer_id
    : conversation.candidate_id;
  const message = rowToMessage({
    id,
    conversation_id: conversationId,
    sender_id: user.sub,
    body: text,
    created_at: new Date(timestamp.replace(' ', 'T') + 'Z'),
    read_at: null
  });

  const [senderRows] = await pool.execute(
    'SELECT name, email FROM users WHERE id = ? LIMIT 1',
    [user.sub]
  );
  const senderLabel =
    senderRows[0]?.name || senderRows[0]?.email || user.name || user.email || 'Kullanıcı';

  await createNotification({
    userId: recipient,
    type: 'message',
    title: 'Yeni mesaj',
    body: `${senderLabel}: ${text.slice(0, 120)}`,
    link: `/messages?conversationId=${conversationId}`
  });

  publishToUser(recipient, 'message.created', { message, conversationId });
  publishToUser(user.sub, 'message.created', { message, conversationId });

  return message;
}

export async function markConversationRead(userId, conversationId) {
  await getConversationForUser(conversationId, userId);
  const [result] = await pool.execute(
    `UPDATE messages SET read_at = COALESCE(read_at, ?)
     WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL`,
    [toSqlDate(new Date()), conversationId, userId]
  );
  return { updated: result.affectedRows };
}

export async function deleteMessage(user, conversationId, messageId) {
  const conversation = await getConversationForUser(conversationId, user.sub);
  const [rows] = await pool.execute(
    'SELECT id, sender_id FROM messages WHERE id = ? AND conversation_id = ? LIMIT 1',
    [messageId, conversationId]
  );
  const target = rows[0];
  if (!target) {
    throw new AppError('MESSAGE_NOT_FOUND', 'Mesaj bulunamadı', 404);
  }
  if (target.sender_id !== user.sub) {
    throw new AppError('FORBIDDEN', 'Sadece kendi gönderdiğiniz mesajları silebilirsiniz', 403);
  }

  await pool.execute(
    'DELETE FROM messages WHERE id = ? AND conversation_id = ? AND sender_id = ?',
    [messageId, conversationId, user.sub]
  );

  const [latestRows] = await pool.execute(
    'SELECT MAX(created_at) AS latest_at FROM messages WHERE conversation_id = ?',
    [conversationId]
  );
  const latestAt = latestRows[0]?.latest_at ?? null;
  await pool.execute(
    'UPDATE conversations SET updated_at = COALESCE(?, created_at) WHERE id = ?',
    [latestAt ? toSqlDate(latestAt) : null, conversationId]
  );

  const recipient = conversation.candidate_id === user.sub
    ? conversation.employer_id
    : conversation.candidate_id;
  const payload = { messageId, conversationId };

  publishToUser(recipient, 'message.deleted', payload);
  publishToUser(user.sub, 'message.deleted', payload);

  return payload;
}

export async function deleteConversation(user, conversationId) {
  const conversation = await getConversationForUser(conversationId, user.sub);
  await pool.execute('DELETE FROM messages WHERE conversation_id = ?', [conversationId]);
  await pool.execute('DELETE FROM conversations WHERE id = ?', [conversationId]);

  const recipient = conversation.candidate_id === user.sub
    ? conversation.employer_id
    : conversation.candidate_id;
  const payload = { deleted: true, conversationId };

  if (recipient) {
    publishToUser(recipient, 'conversation.deleted', payload);
  }
  publishToUser(user.sub, 'conversation.deleted', payload);

  return payload;
}

function canEmployerSeeField(visibility) {
  return visibility === 'employers' || visibility === 'everyone';
}

export async function getConversationCandidateProfile(user, conversationId) {
  if (user.role !== 'employer' && user.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Bu işlem sadece işverenler içindir', 403);
  }
  const conversation = await getConversationForUser(conversationId, user.sub);
  const profile = await profileService.getProfile(conversation.candidate_id);
  if (!profile) {
    throw new AppError('PROFILE_NOT_FOUND', 'Aday profili bulunamadı', 404);
  }

  const privacy = profile.privacy ?? {};
  return {
    userId: profile.userId,
    name: profile.name,
    headline: profile.headline || '',
    summary: profile.summary || '',
    photoUrl: profile.photoUrl || '',
    city: profile.city || '',
    country: profile.country || '',
    industry: profile.industry || '',
    isSeeking: Boolean(profile.isSeeking),
    email: canEmployerSeeField(privacy.email ?? 'employers') ? profile.email : '',
    phone: canEmployerSeeField(privacy.phone ?? 'employers') ? profile.phone : '',
    address: canEmployerSeeField(privacy.address ?? 'only_me') ? profile.address : '',
    birthday: canEmployerSeeField(privacy.birthday ?? 'only_me') ? profile.birthday : '',
    linkedinUrl: profile.linkedinUrl || '',
    githubUrl: profile.githubUrl || '',
    portfolioUrl: profile.portfolioUrl || '',
    customLinks: profile.customLinks ?? [],
    skills: profile.skills ?? [],
    experiences: profile.experiences ?? [],
    educations: profile.educations ?? [],
    projects: profile.projects ?? [],
    certificates: profile.certificates ?? [],
    languages: profile.languages ?? [],
    applicationId: conversation.application_id ?? null,
    jobId: conversation.job_id ?? null
  };
}

export async function blockConversationCandidate(user, conversationId) {
  if (user.role !== 'employer' && user.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Bu işlem sadece işverenler içindir', 403);
  }
  const conversation = await getConversationForUser(conversationId, user.sub);
  if (conversation.application_id) {
    const [appRows] = await pool.execute(
      'SELECT status FROM applications WHERE id = ? LIMIT 1',
      [conversation.application_id]
    );
    if (appRows[0]?.status !== 'rejected') {
      throw new AppError(
        'ONLY_REJECTED_BLOCKABLE',
        'Sadece reddedilen adaylar engellenebilir',
        400
      );
    }
  } else if (conversation.job_id) {
    const [appRows] = await pool.execute(
      `SELECT status FROM applications
       WHERE candidate_id = ? AND job_id = ? AND status = 'rejected'
       LIMIT 1`,
      [conversation.candidate_id, conversation.job_id]
    );
    if (!appRows[0]) {
      throw new AppError(
        'ONLY_REJECTED_BLOCKABLE',
        'Sadece reddedilen adaylar engellenebilir',
        400
      );
    }
  } else {
    throw new AppError('ONLY_REJECTED_BLOCKABLE', 'Sadece reddedilen adaylar engellenebilir', 400);
  }

  const timestamp = toSqlDate(new Date());
  await pool.execute(
    'UPDATE conversations SET blocked_by_employer_at = ? WHERE id = ?',
    [timestamp, conversationId]
  );

  const payload = {
    conversationId,
    isBlockedByEmployer: true,
    blockedAt: new Date(timestamp.replace(' ', 'T') + 'Z').toISOString()
  };
  publishToUser(conversation.candidate_id, 'conversation.updated', payload);
  publishToUser(conversation.employer_id, 'conversation.updated', payload);
  return payload;
}

export async function unblockConversationCandidate(user, conversationId) {
  if (user.role !== 'employer' && user.role !== 'admin') {
    throw new AppError('FORBIDDEN', 'Bu işlem sadece işverenler içindir', 403);
  }
  const conversation = await getConversationForUser(conversationId, user.sub);
  await pool.execute(
    'UPDATE conversations SET blocked_by_employer_at = NULL WHERE id = ?',
    [conversationId]
  );

  const payload = {
    conversationId,
    isBlockedByEmployer: false,
    blockedAt: null
  };
  publishToUser(conversation.candidate_id, 'conversation.updated', payload);
  publishToUser(conversation.employer_id, 'conversation.updated', payload);
  return payload;
}
