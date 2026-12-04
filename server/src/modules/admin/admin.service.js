import crypto from 'node:crypto';
import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';

function toIso(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toSqlDate(value = new Date()) {
  return new Date(value).toISOString().slice(0, 23).replace('T', ' ');
}

function parseJson(value, fallback = null) {
  if (value == null) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

async function withTransaction(fn) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await fn(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function audit(connection, { actorId, action, entityType, entityId, before = null, after = null }) {
  await connection.execute(
    `INSERT INTO audit_log
       (id, actor_id, action, entity_type, entity_id, before_json, after_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      actorId,
      action,
      entityType,
      entityId,
      before == null ? null : JSON.stringify(before),
      after == null ? null : JSON.stringify(after),
      toSqlDate()
    ]
  );
}

async function findUser(id, connection = pool) {
  const [rows] = await connection.execute(
    'SELECT id, email, role, name, is_active, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
    [id]
  );
  return rows[0] ?? null;
}

function userShape(row) {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    name: row.name,
    isActive: row.is_active !== 0
  };
}

export async function overview() {
  const [userRows] = await pool.query(
    `SELECT
       COUNT(*) AS total,
       SUM(role = 'candidate') AS candidates,
       SUM(role = 'employer') AS employers,
       SUM(role = 'admin') AS admins,
       SUM(is_active = 0) AS inactive
     FROM users`
  );
  const [jobRows] = await pool.query(
    `SELECT
       COUNT(*) AS total,
       SUM(source = 'internal') AS internal_jobs,
       SUM(source <> 'internal') AS external_jobs,
       SUM(status = 'open') AS open_jobs,
       SUM(status = 'closed') AS closed_jobs
     FROM job_postings`
  );
  const [applicationRows] = await pool.query(
    `SELECT
       COUNT(*) AS total,
       SUM(status = 'applied') AS applied,
       SUM(status = 'shortlisted') AS shortlisted,
       SUM(status = 'interview') AS interview,
       SUM(status = 'rejected') AS rejected,
       SUM(status = 'withdrawn') AS withdrawn
     FROM applications`
  );
  const [messageRows] = await pool.query('SELECT COUNT(*) AS total FROM messages');
  const [notificationRows] = await pool.query('SELECT COUNT(*) AS total FROM notifications');
  const auditRows = await listAudit(8);

  const number = (value) => Number(value ?? 0);
  return {
    users: {
      total: number(userRows[0]?.total),
      candidates: number(userRows[0]?.candidates),
      employers: number(userRows[0]?.employers),
      admins: number(userRows[0]?.admins),
      inactive: number(userRows[0]?.inactive)
    },
    jobs: {
      total: number(jobRows[0]?.total),
      internal: number(jobRows[0]?.internal_jobs),
      external: number(jobRows[0]?.external_jobs),
      open: number(jobRows[0]?.open_jobs),
      closed: number(jobRows[0]?.closed_jobs)
    },
    applications: {
      total: number(applicationRows[0]?.total),
      applied: number(applicationRows[0]?.applied),
      shortlisted: number(applicationRows[0]?.shortlisted),
      interview: number(applicationRows[0]?.interview),
      rejected: number(applicationRows[0]?.rejected),
      withdrawn: number(applicationRows[0]?.withdrawn)
    },
    messages: number(messageRows[0]?.total),
    notifications: number(notificationRows[0]?.total),
    recentAudit: auditRows
  };
}

export async function listUsers({ q = '', role = '', limit = 100 } = {}) {
  const where = [];
  const params = [];
  if (q) {
    where.push('(u.email LIKE ? OR u.name LIKE ? OR u.id LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (role) {
    where.push('u.role = ?');
    params.push(role);
  }
  params.push(Math.min(Math.max(Number(limit) || 100, 1), 250));

  const [rows] = await pool.execute(
    `SELECT
       u.id, u.email, u.role, u.name, u.is_active, u.created_at, u.updated_at,
       (SELECT COUNT(*) FROM applications a WHERE a.candidate_id = u.id) AS application_count,
       (SELECT COUNT(*) FROM job_postings j WHERE j.employer_id = u.id) AS job_count
     FROM users u
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY u.created_at DESC
     LIMIT ?`,
    params
  );

  return rows.map((row) => ({
    ...userShape(row),
    applicationCount: Number(row.application_count ?? 0),
    jobCount: Number(row.job_count ?? 0),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  }));
}

export async function updateUser(actorId, id, input) {
  if (id === actorId && input.isActive === false) {
    throw new AppError('SELF_DISABLE', 'Kendi hesabını kapatamazsın', 400);
  }
  if (id === actorId && input.role !== undefined && input.role !== 'admin') {
    throw new AppError('SELF_ROLE', 'Kendi admin rolünü düşüremezsin', 400);
  }

  return withTransaction(async (connection) => {
    const current = await findUser(id, connection);
    if (!current) {
      throw new AppError('USER_NOT_FOUND', 'Kullanıcı bulunamadı', 404);
    }
    const before = userShape(current);
    const fields = [];
    const params = [];
    if (input.role !== undefined) {
      fields.push('role = ?');
      params.push(input.role);
    }
    if (input.isActive !== undefined) {
      fields.push('is_active = ?');
      params.push(input.isActive ? 1 : 0);
    }
    if (!fields.length) {
      throw new AppError('NO_CHANGES', 'Güncellenecek alan yok', 400);
    }
    params.push(id);
    await connection.execute(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, params);
    const updated = await findUser(id, connection);
    const after = userShape(updated);
    const action = before.isActive !== after.isActive
      ? (after.isActive ? 'user.activated' : 'user.deactivated')
      : 'user.role_changed';
    await audit(connection, {
      actorId,
      action,
      entityType: 'user',
      entityId: id,
      before,
      after
    });
    return after;
  });
}

export async function listJobs({ q = '', source = '', status = '', limit = 100 } = {}) {
  const where = [];
  const params = [];
  if (q) {
    where.push('(j.title LIKE ? OR j.company LIKE ? OR j.city LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (source) {
    where.push('j.source = ?');
    params.push(source);
  }
  if (status) {
    where.push('j.status = ?');
    params.push(status);
  }
  params.push(Math.min(Math.max(Number(limit) || 100, 1), 250));

  const [rows] = await pool.execute(
    `SELECT j.id, j.title, j.company, j.city, j.source, j.status, j.employer_id,
            j.posted_at, j.created_at,
            (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id) AS application_count
     FROM job_postings j
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY j.created_at DESC
     LIMIT ?`,
    params
  );

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    company: row.company,
    city: row.city,
    source: row.source,
    status: row.status,
    employerId: row.employer_id,
    postedAt: toIso(row.posted_at),
    createdAt: toIso(row.created_at),
    applicationCount: Number(row.application_count ?? 0)
  }));
}

export async function setJobStatus(actorId, id, status) {
  return withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT id, title, company, status FROM job_postings WHERE id = ? LIMIT 1',
      [id]
    );
    const current = rows[0];
    if (!current) {
      throw new AppError('JOB_NOT_FOUND', 'İlan bulunamadı', 404);
    }
    await connection.execute('UPDATE job_postings SET status = ?, updated_at = ? WHERE id = ?', [
      status,
      toSqlDate(),
      id
    ]);
    await audit(connection, {
      actorId,
      action: status === 'closed' ? 'job.closed' : 'job.reopened',
      entityType: 'job',
      entityId: id,
      before: { status: current.status },
      after: { status }
    });
    return { id, status };
  });
}

export async function deleteJob(actorId, id) {
  return withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT id, title, company, source, status FROM job_postings WHERE id = ? LIMIT 1',
      [id]
    );
    const current = rows[0];
    if (!current) {
      throw new AppError('JOB_NOT_FOUND', 'İlan bulunamadı', 404);
    }
    await connection.execute('DELETE FROM job_postings WHERE id = ?', [id]);
    await audit(connection, {
      actorId,
      action: 'job.deleted',
      entityType: 'job',
      entityId: id,
      before: current
    });
    return { id, deleted: true };
  });
}

export async function listApplications({ q = '', status = '', limit = 100 } = {}) {
  const where = [];
  const params = [];
  if (q) {
    where.push('(a.candidate_email LIKE ? OR a.candidate_name LIKE ? OR j.title LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (status) {
    where.push('a.status = ?');
    params.push(status);
  }
  params.push(Math.min(Math.max(Number(limit) || 100, 1), 250));

  const [rows] = await pool.execute(
    `SELECT a.id, a.candidate_id, a.candidate_email, a.candidate_name,
            a.job_id, j.title AS job_title, j.company,
            a.status, a.match_score, a.technical_score, a.applied_at
     FROM applications a
     JOIN job_postings j ON j.id = a.job_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY a.applied_at DESC
     LIMIT ?`,
    params
  );

  return rows.map((row) => ({
    id: row.id,
    candidateId: row.candidate_id,
    candidateEmail: row.candidate_email,
    candidateName: row.candidate_name,
    jobId: row.job_id,
    jobTitle: row.job_title,
    company: row.company,
    status: row.status,
    matchScore: row.match_score,
    technicalScore: row.technical_score == null ? null : Number(row.technical_score),
    appliedAt: toIso(row.applied_at)
  }));
}

export async function deleteApplication(actorId, id) {
  return withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      `SELECT a.id, a.candidate_id, a.job_id, j.title AS job_title, a.status, a.match_score
       FROM applications a JOIN job_postings j ON j.id = a.job_id
       WHERE a.id = ? LIMIT 1`,
      [id]
    );
    const current = rows[0];
    if (!current) {
      throw new AppError('APPLICATION_NOT_FOUND', 'Başvuru bulunamadı', 404);
    }
    await connection.execute('DELETE FROM applications WHERE id = ?', [id]);
    await audit(connection, {
      actorId,
      action: 'application.deleted',
      entityType: 'application',
      entityId: id,
      before: current
    });
    return { id, deleted: true };
  });
}

export async function listAudit(limit = 100) {
  const [rows] = await pool.execute(
    `SELECT al.*, u.name AS actor_name, u.email AS actor_email
     FROM audit_log al
     LEFT JOIN users u ON u.id = al.actor_id
     ORDER BY al.created_at DESC
     LIMIT ?`,
    [Math.min(Math.max(Number(limit) || 100, 1), 250)]
  );
  return rows.map((row) => ({
    id: row.id,
    actorId: row.actor_id,
    actorName: row.actor_name,
    actorEmail: row.actor_email,
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    before: parseJson(row.before_json),
    after: parseJson(row.after_json),
    createdAt: toIso(row.created_at)
  }));
}
