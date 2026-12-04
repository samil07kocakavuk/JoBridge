import { pool } from '../../db.js';

function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return value;
}

function toIso(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toSqlDate(value) {
  if (!value) return null;
  return new Date(value).toISOString().slice(0, 23).replace('T', ' ');
}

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
    appliedAt: toIso(row.applied_at),
    updatedAt: toIso(row.updated_at)
  };
}

async function create(application) {
  await pool.execute(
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

async function listByJob(jobId) {
  const [rows] = await pool.execute(
    'SELECT * FROM applications WHERE job_id = ? ORDER BY match_score DESC, applied_at ASC',
    [jobId]
  );
  return rows.map(rowToApplication);
}

async function update(id, patch) {
  if (Object.prototype.hasOwnProperty.call(patch, 'status')) {
    await pool.execute('CALL sp_set_application_status(?, ?, ?)', [
      id,
      patch.status,
      toSqlDate(patch.updatedAt ?? new Date().toISOString())
    ]);
    return findById(id);
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'updatedAt')) {
    await pool.execute('UPDATE applications SET updated_at = ? WHERE id = ?', [
      toSqlDate(patch.updatedAt),
      id
    ]);
  }

  return findById(id);
}

export const applicationsRepository = {
  create,
  findById,
  findByCandidateJob,
  listByCandidate,
  listByJob,
  update
};
