import crypto from 'node:crypto';
import path from 'node:path';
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

let jobColumnsEnsured = false;

async function ensureJobColumns() {
  if (jobColumnsEnsured) return;
  try {
    const [cols] = await pool.execute(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'job_postings'`
    );
    const existing = new Set(cols.map((c) => String(c.COLUMN_NAME ?? c.column_name ?? '').toLowerCase()));
    if (!existing.has('workplace_address')) {
      await pool.execute('ALTER TABLE job_postings ADD COLUMN workplace_address JSON NULL');
    }
  } catch {
    // Allow isolated/mocked DB tests to continue cleanly.
  } finally {
    jobColumnsEnsured = true;
  }
}

function rowToJob(row) {
  return {
    id: row.id,
    source: row.source,
    externalId: row.external_id,
    employerId: row.employer_id,
    companyId: row.company_id ?? null,
    companyLogoUrl: row.company_logo_path ? `/uploads/company/${path.basename(row.company_logo_path)}` : '',
    applicantCount: Number(row.applicant_count ?? 0),
    title: row.title,
    company: row.company,
    city: row.city,
    workplaceAddress: parseJson(row.workplace_address, null),
    description: row.description,
    snippet: row.snippet,
    salary: row.salary,
    employmentType: row.employment_type,
    url: row.url,
    postedAt: toIso(row.posted_at),
    skills: parseJson(row.skills, []),
    status: row.status,
    rawPayload: parseJson(row.raw_payload, null),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

async function ensureCity(name) {
  const value = String(name ?? '').trim();
  if (!value) return null;

  await pool.execute('INSERT IGNORE INTO cities (name) VALUES (?)', [value]);
  const [rows] = await pool.execute('SELECT id FROM cities WHERE name = ? LIMIT 1', [value]);
  return rows[0]?.id ?? null;
}

async function ensureCompany(name, cityId) {
  const value = String(name ?? '').trim();
  if (!value) return null;

  const timestamp = toSqlDate(new Date().toISOString());
  await pool.execute(
    `INSERT INTO companies (name, city_id, created_at, updated_at)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       city_id = VALUES(city_id),
       updated_at = VALUES(updated_at)`,
    [value, cityId, timestamp, timestamp]
  );
  const [rows] = await pool.execute('SELECT id FROM companies WHERE name = ? LIMIT 1', [value]);
  return rows[0]?.id ?? null;
}

async function ensureSkill(skillName) {
  const canonical = normalizeSkill(skillName) || String(skillName ?? '').trim();
  if (!canonical) return null;

  await pool.execute('INSERT IGNORE INTO skills (name) VALUES (?)', [canonical]);
  const [rows] = await pool.execute('SELECT id FROM skills WHERE name = ? LIMIT 1', [canonical]);
  return rows[0]?.id ?? null;
}

async function syncJobRequirements(jobId, skills) {
  await pool.execute('DELETE FROM job_requirements WHERE job_id = ?', [jobId]);

  const unique = new Map();
  for (const skill of skills ?? []) {
    const canonical = normalizeSkill(skill);
    if (canonical) unique.set(canonical.toLowerCase(), canonical);
  }

  for (const skillName of unique.values()) {
    const skillId = await ensureSkill(skillName);
    if (skillId) {
      await pool.execute(
        'INSERT IGNORE INTO job_requirements (job_id, skill_id, weight, mandatory) VALUES (?, ?, 1.00, 1)',
        [jobId, skillId]
      );
    }
  }
}

async function create(job) {
  await ensureJobColumns();
  const cityId = await ensureCity(job.city);
  const companyId = await ensureCompany(job.company, cityId);

  await pool.execute(
    `INSERT INTO job_postings (
      id, source, external_id, employer_id, company_id, city_id, title, company, city,
      workplace_address, description, snippet, salary, employment_type, url, posted_at,
      skills, status, raw_payload, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      job.id,
      job.source,
      job.externalId ?? null,
      job.employerId ?? null,
      companyId,
      cityId,
      job.title,
      job.company,
      job.city ?? '',
      job.workplaceAddress == null ? null : JSON.stringify(job.workplaceAddress),
      job.description ?? '',
      job.snippet ?? '',
      job.salary ?? '',
      job.employmentType ?? '',
      job.url ?? '',
      toSqlDate(job.postedAt),
      JSON.stringify(job.skills ?? []),
      job.status ?? 'open',
      job.rawPayload == null ? null : JSON.stringify(job.rawPayload),
      toSqlDate(job.createdAt),
      toSqlDate(job.updatedAt)
    ]
  );

  await syncJobRequirements(job.id, job.skills ?? []);
  return job;
}

const JOB_SELECT_SQL = `
  SELECT
    j.*,
    c.logo_path AS company_logo_path,
    (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id) AS applicant_count
  FROM job_postings j
  LEFT JOIN companies c ON c.id = j.company_id
`;

async function findById(id) {
  await ensureJobColumns();
  const [rows] = await pool.execute(`${JOB_SELECT_SQL} WHERE j.id = ? LIMIT 1`, [id]);
  return rows[0] ? rowToJob(rows[0]) : null;
}

async function findByExternal(source, externalId) {
  if (!externalId) return null;
  await ensureJobColumns();

  const [rows] = await pool.execute(
    `${JOB_SELECT_SQL} WHERE j.source = ? AND j.external_id = ? LIMIT 1`,
    [source, externalId]
  );
  return rows[0] ? rowToJob(rows[0]) : null;
}

async function list({ q, city, source, includeDemo = false } = {}) {
  await ensureJobColumns();
  const where = ['j.is_demo = 0'];
  const values = [];

  if (includeDemo) {
    where.length = 0;
  }

  if (source) {
    where.push('j.source = ?');
    values.push(source);
  }

  if (city) {
    where.push('j.city LIKE ?');
    values.push(`%${city}%`);
  }

  if (q) {
    where.push('(j.title LIKE ? OR j.company LIKE ? OR j.description LIKE ?)');
    const needle = `%${q}%`;
    values.push(needle, needle, needle);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows] = await pool.execute(
    `${JOB_SELECT_SQL} ${whereSql} ORDER BY j.posted_at DESC`,
    values
  );
  return rows.map(rowToJob);
}

async function update(id, patch) {
  const current = await findById(id);
  if (!current) return null;

  const sets = [];
  const values = [];

  const fields = {
    title: 'title',
    company: 'company',
    city: 'city',
    workplaceAddress: 'workplace_address',
    description: 'description',
    snippet: 'snippet',
    salary: 'salary',
    employmentType: 'employment_type',
    url: 'url',
    postedAt: 'posted_at',
    skills: 'skills',
    status: 'status',
    rawPayload: 'raw_payload',
    updatedAt: 'updated_at'
  };

  for (const [key, column] of Object.entries(fields)) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;

    sets.push(`${column} = ?`);
    if (key === 'skills') {
      values.push(JSON.stringify(patch[key] ?? []));
    } else if (key === 'rawPayload' || key === 'workplaceAddress') {
      values.push(patch[key] == null ? null : JSON.stringify(patch[key]));
    } else if (key === 'postedAt' || key === 'updatedAt') {
      values.push(toSqlDate(patch[key]));
    } else {
      values.push(patch[key] ?? null);
    }
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'city')) {
    const cityId = await ensureCity(patch.city);
    sets.push('city_id = ?');
    values.push(cityId);
  }

  if (Object.prototype.hasOwnProperty.call(patch, 'company')) {
    const cityId = await ensureCity(patch.city ?? current.city);
    const companyId = await ensureCompany(patch.company, cityId);
    sets.push('company_id = ?');
    values.push(companyId);
  }

  if (!sets.length) return current;

  values.push(id);
  await pool.execute(`UPDATE job_postings SET ${sets.join(', ')} WHERE id = ?`, values);

  if (Object.prototype.hasOwnProperty.call(patch, 'skills')) {
    await syncJobRequirements(id, patch.skills ?? []);
  }

  return findById(id);
}

async function remove(id) {
  const [result] = await pool.execute('DELETE FROM job_postings WHERE id = ?', [id]);
  return result.affectedRows > 0;
}

async function upsertByExternal(job) {
  const existing = await findByExternal(job.source, job.externalId);
  const timestamp = new Date().toISOString();

  if (existing) {
    await update(existing.id, { ...job, updatedAt: timestamp });
    return { job: await findById(existing.id), created: false };
  }

  const created = {
    ...job,
    id: crypto.randomUUID(),
    createdAt: timestamp,
    updatedAt: timestamp
  };
  await create(created);
  return { job: created, created: true };
}

export const jobsRepository = {
  create,
  findById,
  findByExternal,
  list,
  update,
  remove,
  upsertByExternal
};
