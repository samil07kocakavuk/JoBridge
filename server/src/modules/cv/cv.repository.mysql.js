import { pool } from '../../db.js';
import { normalizeSkill } from '../../lib/skills.js';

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

function rowToCv(row) {
  return {
    id: row.id,
    candidateId: row.candidate_id,
    title: row.title,
    headline: row.headline,
    summary: row.summary,
    experiences: parseJson(row.experiences, []),
    education: parseJson(row.education, []),
    projects: parseJson(row.projects, []),
    skills: parseJson(row.skills, []),
    file: row.file_path
      ? {
          originalName: row.file_original_name,
          storedName: row.file_stored_name,
          path: row.file_path,
          mimeType: row.file_mime_type,
          size: row.file_size == null ? 0 : Number(row.file_size),
          sha256: row.file_sha256
        }
      : null,
    rawText: row.raw_text,
    parsedJson: parseJson(row.parsed_json, null),
    isActive: Boolean(row.is_active),
    template: row.template ?? 'editorial',
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

async function ensureSkill(skillName) {
  const canonical = normalizeSkill(skillName) || String(skillName ?? '').trim();
  if (!canonical) return null;

  await pool.execute('INSERT IGNORE INTO skills (name) VALUES (?)', [canonical]);
  const [rows] = await pool.execute('SELECT id FROM skills WHERE name = ? LIMIT 1', [canonical]);
  return rows[0]?.id ?? null;
}

async function syncCandidateSkills(candidateId) {
  const [rows] = await pool.execute(
    'SELECT id, skills, headline, summary, is_active FROM cvs WHERE candidate_id = ?',
    [candidateId]
  );

  const skills = new Map();
  for (const row of rows) {
    for (const skill of parseJson(row.skills, [])) {
      const canonical = normalizeSkill(skill);
      if (canonical) skills.set(canonical.toLowerCase(), canonical);
    }
  }

  await pool.execute('DELETE FROM candidate_skills WHERE candidate_id = ?', [candidateId]);

  for (const skillName of skills.values()) {
    const skillId = await ensureSkill(skillName);
    if (skillId) {
      await pool.execute(
        'INSERT IGNORE INTO candidate_skills (candidate_id, skill_id) VALUES (?, ?)',
        [candidateId, skillId]
      );
    }
  }

  const active = rows.find((row) => row.is_active) ?? rows[0];
  if (active) {
    const timestamp = toSqlDate(new Date().toISOString());
    await pool.execute(
      `INSERT INTO candidate_profiles (user_id, headline, summary, city_id, created_at, updated_at)
       VALUES (?, ?, ?, NULL, ?, ?)
       ON DUPLICATE KEY UPDATE
         headline = VALUES(headline),
         summary = VALUES(summary),
         updated_at = VALUES(updated_at)`,
      [candidateId, active.headline ?? null, active.summary ?? null, timestamp, timestamp]
    );
  }
}

async function create(cv) {
  await pool.execute(
    `INSERT INTO cvs (
      id, candidate_id, title, headline, summary,
      experiences, education, projects, skills,
      file_original_name, file_stored_name, file_path, file_mime_type, file_size, file_sha256,
      raw_text, parsed_json, is_active, template, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      cv.id,
      cv.candidateId,
      cv.title,
      cv.headline ?? null,
      cv.summary ?? null,
      JSON.stringify(cv.experiences ?? []),
      JSON.stringify(cv.education ?? []),
      JSON.stringify(cv.projects ?? []),
      JSON.stringify(cv.skills ?? []),
      cv.file?.originalName ?? null,
      cv.file?.storedName ?? null,
      cv.file?.path ?? null,
      cv.file?.mimeType ?? null,
      cv.file?.size ?? null,
      cv.file?.sha256 ?? null,
      cv.rawText ?? null,
      cv.parsedJson == null ? null : JSON.stringify(cv.parsedJson),
      cv.isActive ? 1 : 0,
      cv.template ?? 'editorial',
      toSqlDate(cv.createdAt),
      toSqlDate(cv.updatedAt)
    ]
  );

  await syncCandidateSkills(cv.candidateId);
  return cv;
}

async function findById(id) {
  const [rows] = await pool.execute('SELECT * FROM cvs WHERE id = ? LIMIT 1', [id]);
  return rows[0] ? rowToCv(rows[0]) : null;
}

async function listByCandidate(candidateId) {
  const [rows] = await pool.execute(
    'SELECT * FROM cvs WHERE candidate_id = ? ORDER BY updated_at DESC',
    [candidateId]
  );
  return rows.map(rowToCv);
}

async function update(id, patch) {
  const sets = [];
  const values = [];

  const fields = {
    title: 'title',
    headline: 'headline',
    summary: 'summary',
    experiences: 'experiences',
    education: 'education',
    projects: 'projects',
    skills: 'skills',
    rawText: 'raw_text',
    parsedJson: 'parsed_json',
    isActive: 'is_active',
    template: 'template',
    updatedAt: 'updated_at'
  };

  for (const [key, column] of Object.entries(fields)) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;

    sets.push(`${column} = ?`);
    if (['experiences', 'education', 'projects', 'skills', 'parsedJson'].includes(key)) {
      values.push(patch[key] == null ? null : JSON.stringify(patch[key]));
    } else if (key === 'isActive') {
      values.push(patch[key] ? 1 : 0);
    } else if (key === 'updatedAt') {
      values.push(toSqlDate(patch[key]));
    } else {
      values.push(patch[key] ?? null);
    }
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'file')) {
    const file = patch.file;
    sets.push(
      'file_original_name = ?',
      'file_stored_name = ?',
      'file_path = ?',
      'file_mime_type = ?',
      'file_size = ?',
      'file_sha256 = ?'
    );
    values.push(
      file?.originalName ?? null,
      file?.storedName ?? null,
      file?.path ?? null,
      file?.mimeType ?? null,
      file?.size ?? null,
      file?.sha256 ?? null
    );
  }

  if (!sets.length) return findById(id);

  values.push(id);
  await pool.execute(`UPDATE cvs SET ${sets.join(', ')} WHERE id = ?`, values);
  const updated = await findById(id);
  if (updated) await syncCandidateSkills(updated.candidateId);
  return updated;
}

async function remove(id) {
  const current = await findById(id);
  const [result] = await pool.execute('DELETE FROM cvs WHERE id = ?', [id]);
  if (result.affectedRows > 0 && current) {
    await syncCandidateSkills(current.candidateId);
  }
  return result.affectedRows > 0;
}

async function deactivateAll(candidateId) {
  const timestamp = toSqlDate(new Date().toISOString());
  await pool.execute(
    'UPDATE cvs SET is_active = 0, updated_at = ? WHERE candidate_id = ? AND is_active = 1',
    [timestamp, candidateId]
  );
}

export const cvRepository = {
  create,
  findById,
  listByCandidate,
  update,
  remove,
  deactivateAll
};
