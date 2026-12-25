import path from 'node:path';
import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { parseJson, toIso, toSqlDate } from '../../lib/formatters.js';

function rowToApplication(row) {
  return {
    id: row.id,
    candidateId: row.candidate_id,
    candidateEmail: row.candidate_email,
    candidateName: row.candidate_name,
    jobId: row.job_id,
    cvId: row.cv_id,
    status: row.status,
    matchScore: row.match_score,
    matchComponents: parseJson(row.match_components, {}),
    matchedSkills: parseJson(row.matched_skills, []),
    missingSkills: parseJson(row.missing_skills, []),
    modelVersion: row.model_version,
    cvSnapshot: parseJson(row.cv_snapshot, null),
    employerNote: row.employer_note ?? '',
    rejectionReason: row.rejection_reason ?? '',
    employerRating: row.employer_rating == null ? null : Number(row.employer_rating),
    technicalScore: row.technical_score == null ? null : Number(row.technical_score),
    technicalVerifiedAt: toIso(row.technical_verified_at),
    appliedAt: toIso(row.applied_at),
    updatedAt: toIso(row.updated_at),
    deletedAt: toIso(row.deleted_at)
  };
}

async function create(application) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute(
      'CALL sp_apply_to_job(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        application.id,
        application.candidateId,
        application.candidateEmail ?? null,
        application.candidateName ?? null,
        application.jobId,
        application.cvId,
        application.status,
        application.matchScore,
        JSON.stringify(application.matchComponents ?? {}),
        JSON.stringify(application.matchedSkills ?? []),
        JSON.stringify(application.missingSkills ?? []),
        application.modelVersion,
        toSqlDate(application.appliedAt),
        toSqlDate(application.updatedAt)
      ]
    );

    if (application.cvSnapshot) {
      await connection.execute('UPDATE applications SET cv_snapshot = ? WHERE id = ?', [
        JSON.stringify(application.cvSnapshot),
        application.id
      ]);
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    if (error?.sqlMessage === 'ALREADY_APPLIED' || error?.code === 'ER_DUP_ENTRY') {
      throw new AppError('ALREADY_APPLIED', 'Bu ilana zaten başvurdunuz', 409);
    }
    throw error;
  } finally {
    connection.release();
  }

  return findById(application.id);
}

async function findById(id) {
  const [rows] = await pool.execute('SELECT * FROM applications WHERE id = ? LIMIT 1', [id]);
  return rows[0] ? rowToApplication(rows[0]) : null;
}

async function findByCandidateJob(candidateId, jobId) {
  const [rows] = await pool.execute(
    'SELECT * FROM applications WHERE candidate_id = ? AND job_id = ? LIMIT 1',
    [candidateId, jobId]
  );
  return rows[0] ? rowToApplication(rows[0]) : null;
}

async function listByCandidate(candidateId) {
  const [rows] = await pool.execute(
    'SELECT * FROM applications WHERE candidate_id = ? ORDER BY applied_at DESC',
    [candidateId]
  );
  return rows.map(rowToApplication);
}

async function listByEmployer(employerId) {
  const [rows] = await pool.execute(
    `SELECT
       a.*,
       j.title AS job_title,
       j.company AS job_company,
       j.city AS job_city,
       j.status AS job_status,
       cp.photo_path AS candidate_photo
     FROM applications a
     JOIN job_postings j ON j.id = a.job_id
     LEFT JOIN candidate_profiles cp ON cp.user_id = a.candidate_id
     WHERE j.employer_id = ? AND j.source = 'internal' AND a.deleted_at IS NULL
     ORDER BY a.applied_at DESC`,
    [employerId]
  );

  return rows.map((row) => ({
    ...rowToApplication(row),
    jobTitle: row.job_title,
    jobCompany: row.job_company,
    jobCity: row.job_city,
    jobStatus: row.job_status,
    candidatePhotoUrl: row.candidate_photo
      ? `/uploads/profile/${path.basename(row.candidate_photo)}`
      : ''
  }));
}

async function listTrashByEmployer(employerId) {
  const [rows] = await pool.execute(
    `SELECT
       a.*,
       j.title AS job_title,
       j.company AS job_company,
       j.city AS job_city,
       j.status AS job_status,
       cp.photo_path AS candidate_photo
     FROM applications a
     JOIN job_postings j ON j.id = a.job_id
     LEFT JOIN candidate_profiles cp ON cp.user_id = a.candidate_id
     WHERE j.employer_id = ? AND j.source = 'internal' AND a.deleted_at IS NOT NULL
     ORDER BY a.deleted_at DESC`,
    [employerId]
  );

  return rows.map((row) => ({
    ...rowToApplication(row),
    jobTitle: row.job_title,
    jobCompany: row.job_company,
    jobCity: row.job_city,
    jobStatus: row.job_status,
    candidatePhotoUrl: row.candidate_photo
      ? `/uploads/profile/${path.basename(row.candidate_photo)}`
      : ''
  }));
}

async function softDelete(id, deletedAt) {
  await pool.execute(
    'UPDATE applications SET deleted_at = ?, updated_at = ? WHERE id = ?',
    [toSqlDate(deletedAt), toSqlDate(deletedAt), id]
  );
  return findById(id);
}

async function restore(id, restoredAt) {
  await pool.execute(
    'UPDATE applications SET deleted_at = NULL, updated_at = ? WHERE id = ?',
    [toSqlDate(restoredAt), id]
  );
  return findById(id);
}

async function permanentDelete(id) {
  await pool.execute('DELETE FROM applications WHERE id = ? AND deleted_at IS NOT NULL', [id]);
}

async function purgeExpiredTrash(retentionDays = 30) {
  const days = Math.max(1, Number(retentionDays) || 30);
  const [result] = await pool.execute(
    'DELETE FROM applications WHERE deleted_at IS NOT NULL AND deleted_at < DATE_SUB(NOW(3), INTERVAL ? DAY)',
    [days]
  );
  return result?.affectedRows ?? 0;
}

async function listByJob(jobId) {
  const [rows] = await pool.execute(
    'SELECT * FROM applications WHERE job_id = ? AND deleted_at IS NULL ORDER BY match_score DESC, applied_at ASC',
    [jobId]
  );
  return rows.map(rowToApplication);
}

async function appendHistory(connection, applicationId, fromStatus, toStatus, changedBy, changedAt) {
  await connection.execute(
    `INSERT INTO application_status_history
       (application_id, from_status, to_status, changed_by, changed_at)
     VALUES (?, ?, ?, ?, ?)`,
    [applicationId, fromStatus ?? null, toStatus, changedBy ?? null, changedAt]
  );
}

async function update(id, patch) {
  if (Object.prototype.hasOwnProperty.call(patch, 'status')) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.execute(
        'SELECT * FROM applications WHERE id = ? LIMIT 1 FOR UPDATE',
        [id]
      );
      const current = rows[0] ? rowToApplication(rows[0]) : null;
      if (!current) {
        await connection.rollback();
        return null;
      }

      const changedAt = toSqlDate(patch.updatedAt ?? new Date().toISOString());
      await connection.execute('CALL sp_set_application_status(?, ?, ?)', [
        id,
        patch.status,
        changedAt
      ]);
      if (current.status !== patch.status) {
        await appendHistory(connection, id, current.status, patch.status, patch.changedBy, changedAt);
      }
      if (patch.status === 'rejected') {
        const reason = patch.rejectionReason == null ? null : String(patch.rejectionReason).trim() || null;
        await connection.execute('UPDATE applications SET rejection_reason = ? WHERE id = ?', [reason, id]);
      } else {
        await connection.execute('UPDATE applications SET rejection_reason = NULL WHERE id = ?', [id]);
      }

      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
    return findById(id);
  }

  const current = await findById(id);
  if (!current) return null;

  if (Object.prototype.hasOwnProperty.call(patch, 'updatedAt')) {
    await pool.execute('UPDATE applications SET updated_at = ? WHERE id = ?', [
      toSqlDate(patch.updatedAt),
      id
    ]);
  }

  return findById(id);
}

async function updateMeta(id, patch) {
  const sets = [];
  const values = [];

  if (Object.prototype.hasOwnProperty.call(patch, 'employerNote')) {
    sets.push('employer_note = ?');
    values.push(patch.employerNote == null || patch.employerNote === '' ? null : patch.employerNote);
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'employerRating')) {
    sets.push('employer_rating = ?');
    values.push(patch.employerRating == null ? null : patch.employerRating);
  }

  if (!sets.length) return findById(id);

  sets.push('updated_at = ?');
  values.push(toSqlDate(patch.updatedAt ?? new Date().toISOString()));
  values.push(id);

  await pool.execute(`UPDATE applications SET ${sets.join(', ')} WHERE id = ?`, values);
  return findById(id);
}

async function listHistory(applicationId) {
  const [rows] = await pool.execute(
    `SELECT id, application_id, from_status, to_status, changed_by, changed_at
     FROM application_status_history
     WHERE application_id = ?
     ORDER BY changed_at ASC, id ASC`,
    [applicationId]
  );

  return rows.map((row) => ({
    id: Number(row.id),
    applicationId: row.application_id,
    fromStatus: row.from_status,
    toStatus: row.to_status,
    changedBy: row.changed_by,
    changedAt: toIso(row.changed_at)
  }));
}

export const applicationsRepository = {
  create,
  findById,
  findByCandidateJob,
  listByCandidate,
  listByEmployer,
  listTrashByEmployer,
  listByJob,
  update,
  updateMeta,
  softDelete,
  restore,
  permanentDelete,
  purgeExpiredTrash,
  listHistory
};
