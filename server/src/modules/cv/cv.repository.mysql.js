import { pool } from '../../db.js';
import { decodeUploadFilename, parseJson, toIso, toSqlDate } from '../../lib/formatters.js';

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
          originalName: decodeUploadFilename(row.file_original_name),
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
  return findById(id);
}

async function remove(id) {
  const [result] = await pool.execute('DELETE FROM cvs WHERE id = ?', [id]);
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
