import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';

function toIso(value) {
  return value instanceof Date ? value.toISOString() : value ? new Date(value).toISOString() : null;
}

function nullIfEmpty(value) {
  if (value === undefined) return undefined;
  const text = String(value ?? '').trim();
  return text || null;
}

function mapCompany(row, jobs = []) {
  return {
    id: row.id,
    name: row.name,
    city: row.city ?? '',
    website: row.website ?? '',
    about: row.about ?? '',
    industry: row.industry ?? '',
    jobs: jobs.map((job) => ({
      id: job.id,
      title: job.title,
      city: job.city ?? '',
      salary: job.salary ?? '',
      employmentType: job.employment_type ?? '',
      postedAt: toIso(job.posted_at)
    }))
  };
}

async function findEmployerCompanyId(employerId) {
  const [rows] = await pool.execute(
    `SELECT c.id
     FROM job_postings j
     JOIN companies c ON c.id = j.company_id
     WHERE j.employer_id = ? AND j.source = 'internal' AND j.company_id IS NOT NULL
     ORDER BY j.created_at DESC
     LIMIT 1`,
    [employerId]
  );
  return rows[0]?.id ?? null;
}

export async function getCompany(id) {
  const [rows] = await pool.execute(
    `SELECT c.*, ci.name AS city
     FROM companies c
     LEFT JOIN cities ci ON ci.id = c.city_id
     WHERE c.id = ?
     LIMIT 1`,
    [id]
  );
  if (!rows[0]) throw new AppError('COMPANY_NOT_FOUND', 'Şirket bulunamadı', 404);
  const [jobs] = await pool.execute(
    `SELECT id, title, city, salary, employment_type, posted_at
     FROM job_postings
     WHERE company_id = ? AND status = 'open'
     ORDER BY posted_at DESC
     LIMIT 20`,
    [id]
  );
  return mapCompany(rows[0], jobs);
}

export async function getMyCompany(employerId) {
  const companyId = await findEmployerCompanyId(employerId);
  if (!companyId) return null;
  return getCompany(companyId);
}

export async function updateMyCompany(employerId, patch) {
  const companyId = await findEmployerCompanyId(employerId);
  if (!companyId) {
    throw new AppError(
      'COMPANY_NOT_FOUND',
      'Şirket profili için önce kurum içi bir ilan oluşturun',
      404
    );
  }

  const sets = [];
  const values = [];
  const fields = {
    about: nullIfEmpty(patch.about),
    industry: nullIfEmpty(patch.industry),
    website: nullIfEmpty(patch.website)
  };
  for (const [column, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    sets.push(`${column} = ?`);
    values.push(value);
  }
  if (sets.length) {
    sets.push('updated_at = ?');
    values.push(new Date().toISOString().slice(0, 23).replace('T', ' '));
    values.push(companyId);
    await pool.execute(`UPDATE companies SET ${sets.join(', ')} WHERE id = ?`, values);
  }
  return getCompany(companyId);
}
