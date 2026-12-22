import crypto from 'node:crypto';
import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { applicationsRepository } from '../applications/applications.repository.js';
import { jobsRepository } from '../jobs/jobs.repository.js';
import { createNotification } from '../notifications/notifications.service.js';
import { publishToUser } from '../../realtime/event-bus.js';

function toSqlDate(value) {
  return new Date(value).toISOString().slice(0, 23).replace('T', ' ');
}

function toIso(value) {
  return value ? (value instanceof Date ? value.toISOString() : new Date(value).toISOString()) : null;
}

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
      'SELECT id FROM conversations WHERE application_id = ? LIMIT 1',
      [input.applicationId]
    );
    if (existing[0]) return { id: existing[0].id, created: false };

    const id = crypto.randomUUID();
    const timestamp = toSqlDate(new Date());
    await pool.execute(
      `INSERT INTO conversations
         (id, application_id, job_id, candidate_id, employer_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, input.applicationId, job.id, application.candidateId, job.employerId, timestamp, timestamp]
    );
    return { id, created: true };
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

export async function listConversations(userId) {
  const [rows] = await pool.execute(
    `SELECT
       c.*,
       COALESCE(c.job_id, a.job_id) AS resolved_job_id,
       j.title AS job_title,
       j.company AS job_company,
       uc.name AS candidate_name,
       uc.email AS candidate_email,
       ucp.photo_path AS candidate_photo,
       ue.name AS employer_name,
       ue.email AS employer_email,
       (SELECT body FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_body,
       (SELECT created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS last_at,
       (SELECT COUNT(*) FROM messages m
          WHERE m.conversation_id = c.id AND m.sender_id <> ? AND m.read_at IS NULL) AS unread
     FROM conversations c
     LEFT JOIN applications a ON a.id = c.application_id
     LEFT JOIN job_postings j ON j.id = COALESCE(c.job_id, a.job_id)
     LEFT JOIN users uc ON uc.id = c.candidate_id
     LEFT JOIN candidate_profiles ucp ON ucp.user_id = c.candidate_id
     LEFT JOIN users ue ON ue.id = c.employer_id
     WHERE c.candidate_id = ? OR c.employer_id = ?
     ORDER BY c.updated_at DESC`,
    [userId, userId, userId]
  );

  return rows.map((row) => ({
    id: row.id,
    applicationId: row.application_id,
    jobId: row.resolved_job_id ?? null,
    candidateId: row.candidate_id,
    employerId: row.employer_id,
    jobTitle: row.job_title,
    jobCompany: row.job_company,
    candidateName: row.candidate_name,
    candidateEmail: row.candidate_email,
    candidatePhotoUrl: row.candidate_photo ? `/uploads/profile/${row.candidate_photo.split(/[\\/]/).pop()}` : '',
    employerName: row.employer_name,
    employerEmail: row.employer_email,
    lastMessage: row.last_body,
    lastMessageAt: toIso(row.last_at),
    unread: Number(row.unread ?? 0),
    updatedAt: toIso(row.updated_at)
  }));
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
  const text = String(body ?? '').trim();
  if (!text) {
    throw new AppError('MESSAGE_EMPTY', 'Mesaj boş olamaz', 400);
  }
  if (text.length > 4000) {
    throw new AppError('MESSAGE_TOO_LONG', 'Mesaj 4000 karakteri aşamaz', 400);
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

  await createNotification({
    userId: recipient,
    type: 'message',
    title: 'Yeni mesaj',
    body: `${user.name || user.email || 'Kullanıcı'}: ${text.slice(0, 120)}`,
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
