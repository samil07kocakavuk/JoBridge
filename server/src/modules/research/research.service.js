import crypto from 'node:crypto';
import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { toIso, toSqlDate } from '../../lib/formatters.js';
import { listWorks } from './academic.service.js';
import { profileService } from '../profile/profile.service.js';
import { combinedProfile } from './academic-cv.js';

function nowSql() {
  return toSqlDate(new Date());
}

function rowToOpportunity(row) {
  return {
    id: row.id,
    createdBy: row.created_by,
    title: row.title,
    type: row.type,
    field: row.field,
    country: row.country,
    city: row.city ?? '',
    remote: Boolean(row.remote),
    description: row.description,
    degreeLevel: row.degree_level ?? '',
    language: row.language ?? '',
    funding: row.funding ?? '',
    deadline: row.deadline ? toIso(row.deadline) : null,
    officialUrl: row.official_url ?? '',
    source: row.source,
    verified: Boolean(row.verified),
    status: row.status,
    institution: {
      id: row.institution_id,
      name: row.institution_name,
      country: row.institution_country,
      city: row.institution_city ?? '',
      website: row.institution_website ?? '',
      about: row.institution_about ?? '',
      verified: Boolean(row.institution_verified)
    },
    lab: row.lab_id
      ? {
          id: row.lab_id,
          name: row.lab_name,
          field: row.lab_field ?? '',
          piName: row.lab_pi_name ?? '',
          website: row.lab_website ?? '',
          about: row.lab_about ?? ''
        }
      : null,
    saved: Boolean(row.saved),
    applicationStatus: row.application_status ?? null,
    createdAt: toIso(row.created_at)
  };
}

const BASE_SELECT = `
  SELECT ro.*,
    ri.name AS institution_name, ri.country AS institution_country,
    ri.city AS institution_city, ri.website AS institution_website,
    ri.about AS institution_about, ri.verified AS institution_verified,
    rl.name AS lab_name, rl.field AS lab_field, rl.pi_name AS lab_pi_name,
    rl.website AS lab_website, rl.about AS lab_about
  FROM research_opportunities ro
  JOIN research_institutions ri ON ri.id = ro.institution_id
  LEFT JOIN research_labs rl ON rl.id = ro.lab_id
`;

async function enrichForCandidate(rows, candidateId) {
  if (!candidateId || !rows.length) return rows.map((row) => rowToOpportunity(row));
  const ids = rows.map((row) => row.id);
  const placeholders = ids.map(() => '?').join(', ');
  const [savedRes, appsRes, academicProfile, works, career] = await Promise.all([
    pool.execute(
      `SELECT opportunity_id FROM saved_research_opportunities WHERE candidate_id = ? AND opportunity_id IN (${placeholders})`,
      [candidateId, ...ids]
    ),
    pool.execute(
      `SELECT opportunity_id, status FROM research_applications WHERE candidate_id = ? AND opportunity_id IN (${placeholders})`,
      [candidateId, ...ids]
    ),
    getProfile(candidateId).catch(() => ({})),
    listWorks(candidateId).catch(() => []),
    profileService.getProfile(candidateId).catch(() => null)
  ]);
  const savedSet = new Set(savedRes[0].map((item) => item.opportunity_id));
  const applicationMap = new Map(appsRes[0].map((item) => [item.opportunity_id, item.status]));
  const hasProfileData = Boolean(
    works.length ||
    Object.entries(academicProfile ?? {}).some(([key, value]) => key !== 'updatedAt' && typeof value === 'string' && value.trim()) ||
    career?.summary ||
    career?.skills?.length ||
    career?.experiences?.length ||
    career?.educations?.length
  );
  return rows.map((row) => {
    const item = rowToOpportunity({
      ...row,
      saved: savedSet.has(row.id),
      application_status: applicationMap.get(row.id) ?? null
    });
    if (hasProfileData) {
      try {
        item.match = combinedProfile(academicProfile ?? {}, works, career ?? {}, item).match ?? null;
      } catch (error) {
        console.warn('[research] match score calculation failed:', item.id, error?.code || error?.message || error);
        item.match = null;
      }
    } else {
      item.match = null;
    }
    return item;
  });
}

export async function listOpportunities({ q, field, country, type, remote, limit = 40 } = {}, candidateId = null) {
  const where = ["ro.status = 'open'", '(ro.deadline IS NULL OR ro.deadline >= CURDATE())'];
  const values = [];
  if (q?.trim()) {
    where.push('(ro.title LIKE ? OR ro.description LIKE ? OR ro.field LIKE ? OR ri.name LIKE ?)');
    const like = `%${q.trim()}%`;
    values.push(like, like, like, like);
  }
  if (field?.trim()) {
    where.push('ro.field LIKE ?');
    values.push(`%${field.trim()}%`);
  }
  if (country?.trim()) {
    where.push('ro.country LIKE ?');
    values.push(`%${country.trim()}%`);
  }
  if (type?.trim()) {
    where.push('ro.type = ?');
    values.push(type.trim());
  }
  if (remote === true || remote === 'true' || remote === '1') where.push('ro.remote = 1');
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 40));
  const [rows] = await pool.execute(
    `${BASE_SELECT} WHERE ${where.join(' AND ')} ORDER BY ro.deadline IS NULL, ro.deadline ASC, ro.created_at DESC LIMIT ${safeLimit}`,
    values
  );
  return enrichForCandidate(rows, candidateId);
}

export async function getMeta() {
  const [fields] = await pool.execute("SELECT DISTINCT field FROM research_opportunities WHERE status = 'open' ORDER BY field");
  const [countries] = await pool.execute("SELECT DISTINCT country FROM research_opportunities WHERE status = 'open' ORDER BY country");
  const [types] = await pool.execute("SELECT DISTINCT type FROM research_opportunities WHERE status = 'open' ORDER BY type");
  return {
    fields: fields.map((row) => row.field),
    countries: countries.map((row) => row.country),
    types: types.map((row) => row.type)
  };
}

export async function getOpportunity(id, candidateId = null) {
  const [rows] = await pool.execute(`${BASE_SELECT} WHERE ro.id = ? LIMIT 1`, [id]);
  if (!rows[0]) throw new AppError('RESEARCH_OPPORTUNITY_NOT_FOUND', 'Araştırma fırsatı bulunamadı', 404);
  const [item] = await enrichForCandidate(rows, candidateId);
  return item;
}

export async function saveOpportunity(candidateId, opportunityId) {
  await getOpportunity(opportunityId);
  await pool.execute(
    'INSERT IGNORE INTO saved_research_opportunities (candidate_id, opportunity_id, created_at) VALUES (?, ?, ?)',
    [candidateId, opportunityId, nowSql()]
  );
  return { saved: true };
}

export async function unsaveOpportunity(candidateId, opportunityId) {
  await pool.execute(
    'DELETE FROM saved_research_opportunities WHERE candidate_id = ? AND opportunity_id = ?',
    [candidateId, opportunityId]
  );
  return { saved: false };
}

export async function listSaved(candidateId) {
  const [rows] = await pool.execute(
    `${BASE_SELECT}
     JOIN saved_research_opportunities s ON s.opportunity_id = ro.id
     WHERE s.candidate_id = ? AND ro.status = 'open'
     ORDER BY s.created_at DESC`,
    [candidateId]
  );
  return enrichForCandidate(rows, candidateId);
}

export async function academicCv(candidateId, opportunity) {
  const [profile, works, career] = await Promise.all([
    getProfile(candidateId), listWorks(candidateId), profileService.getProfile(candidateId)
  ]);
  const snapshot = combinedProfile(profile, works, career ?? {}, opportunity);
  const revision = crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  return { snapshot, revision };
}

export async function applyToOpportunity(candidateId, opportunityId, note = '', previewRevision) {
  const opportunity = await getOpportunity(opportunityId);
  if (opportunity.createdBy === candidateId) {
    throw new AppError('OWN_OPPORTUNITY', 'Kendi ilanına başvuramazsın', 409);
  }
  if (opportunity.status !== 'open') {
    throw new AppError('RESEARCH_OPPORTUNITY_CLOSED', 'Bu fırsat başvuruya kapalı', 409);
  }
  if (opportunity.deadline && opportunity.deadline.slice(0, 10) < new Date().toISOString().slice(0, 10)) {
    throw new AppError('RESEARCH_OPPORTUNITY_EXPIRED', 'Bu fırsatın son başvuru tarihi geçmiş', 409);
  }
  const [existing] = await pool.execute(
    'SELECT id FROM research_applications WHERE opportunity_id = ? AND candidate_id = ? LIMIT 1',
    [opportunityId, candidateId]
  );
  if (existing[0]) {
    throw new AppError('RESEARCH_APPLICATION_EXISTS', 'Bu fırsata zaten başvurdun', 409);
  }
  const { snapshot, revision } = await academicCv(candidateId, opportunity);
  if (previewRevision !== revision) {
    throw new AppError('PREVIEW_CHANGED', 'Başvuru içeriği değişti. Önizlemeyi yenileyip tekrar onayla.', 409);
  }
  if (!snapshot.degreeLevel.trim() || !snapshot.researchInterests.trim()) {
    throw new AppError('ACADEMIC_PROFILE_REQUIRED', 'Akademik profilinde derece ve araştırma alanlarını doldur.', 422);
  }
  const timestamp = nowSql();
  const id = crypto.randomUUID();
  try {
    await pool.execute(
      `INSERT INTO research_applications (id, opportunity_id, candidate_id, status, note, academic_snapshot, created_at, updated_at)
       VALUES (?, ?, ?, 'applied', ?, ?, ?, ?)`,
      [id, opportunityId, candidateId, note || null, JSON.stringify(snapshot), timestamp, timestamp]
    );
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') {
      throw new AppError('RESEARCH_APPLICATION_EXISTS', 'Bu fırsata zaten başvurdun', 409);
    }
    throw error;
  }
  return { id, opportunityId, status: 'applied', note: note || '' };
}

export async function listApplications(candidateId) {
  const [rows] = await pool.execute(
    `SELECT ra.*, ro.title, ro.type, ro.field, ro.country, ro.deadline,
            ri.name AS institution_name
     FROM research_applications ra
     JOIN research_opportunities ro ON ro.id = ra.opportunity_id
     JOIN research_institutions ri ON ri.id = ro.institution_id
     WHERE ra.candidate_id = ?
     ORDER BY ra.created_at DESC`,
    [candidateId]
  );
  return rows.map((row) => ({
    id: row.id,
    opportunityId: row.opportunity_id,
    title: row.title,
    type: row.type,
    field: row.field,
    country: row.country,
    deadline: row.deadline ? toIso(row.deadline) : null,
    institutionName: row.institution_name,
    status: row.status,
    note: row.note ?? '',
    createdAt: toIso(row.created_at)
  }));
}

export async function getProfile(userId) {
  const [rows] = await pool.execute(
    'SELECT * FROM student_research_profiles WHERE user_id = ? LIMIT 1',
    [userId]
  );
  const row = rows[0];
  return {
    academicTitle: row?.academic_title ?? '',
    institution: row?.institution ?? '',
    department: row?.department ?? '',
    biography: row?.biography ?? '',
    field: row?.field ?? '',
    degreeLevel: row?.degree_level ?? '',
    researchInterests: row?.research_interests ?? '',
    methods: row?.methods ?? '',
    publications: row?.publications ?? '',
    languages: row?.languages ?? '',
    orcid: row?.orcid ?? '',
    scholarUrl: row?.scholar_url ?? ''
  };
}

export async function updateProfile(userId, input) {
  const fields = {
    academic_title: input.academicTitle,
    institution: input.institution,
    department: input.department,
    biography: input.biography,
    field: input.field,
    degree_level: input.degreeLevel,
    research_interests: input.researchInterests,
    methods: input.methods,
    publications: input.publications,
    languages: input.languages,
    orcid: input.orcid,
    scholar_url: input.scholarUrl
  };
  const sets = [];
  const values = [];
  for (const [column, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    sets.push(`${column} = ?`);
    values.push(value || null);
  }
  if (!sets.length) return getProfile(userId);
  const timestamp = nowSql();
  await pool.execute(
    'INSERT IGNORE INTO student_research_profiles (user_id, updated_at) VALUES (?, ?)',
    [userId, timestamp]
  );
  sets.push('updated_at = ?');
  values.push(timestamp, userId);
  await pool.execute(`UPDATE student_research_profiles SET ${sets.join(', ')} WHERE user_id = ?`, values);
  return getProfile(userId);
}

export async function createOpportunity(employerId, input) {
  const connection = await pool.getConnection();
  const timestamp = nowSql();
  try {
    await connection.beginTransaction();
    let [institutions] = await connection.execute(
      'SELECT id FROM research_institutions WHERE name = ? AND created_by = ? LIMIT 1',
      [input.institutionName, employerId]
    );
    let institutionId = institutions[0]?.id;
    if (!institutionId) {
      institutionId = crypto.randomUUID();
      await connection.execute(
        `INSERT INTO research_institutions
         (id, name, country, city, website, about, verified, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
        [institutionId, input.institutionName, input.institutionCountry, input.institutionCity || null,
          input.institutionWebsite || null, input.institutionAbout || null, employerId, timestamp, timestamp]
      );
    }

    let labId = null;
    if (input.labName) {
      const [labs] = await connection.execute(
        'SELECT id FROM research_labs WHERE institution_id = ? AND name = ? LIMIT 1',
        [institutionId, input.labName]
      );
      labId = labs[0]?.id;
      if (!labId) {
        labId = crypto.randomUUID();
        await connection.execute(
          `INSERT INTO research_labs
           (id, institution_id, name, field, pi_name, website, about, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [labId, institutionId, input.labName, input.labField || null, input.labPiName || null,
            input.labWebsite || null, input.labAbout || null, timestamp, timestamp]
        );
      }
    }

    const id = crypto.randomUUID();
    await connection.execute(
      `INSERT INTO research_opportunities
       (id, institution_id, lab_id, created_by, title, type, field, country, city, remote,
        description, degree_level, language, funding, deadline, official_url, source, verified, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'internal', 0, 'open', ?, ?)`,
      [id, institutionId, labId, employerId, input.title, input.type, input.field,
        input.institutionCountry, input.institutionCity || null, input.remote ? 1 : 0,
        input.description, input.degreeLevel || null, input.language || null, input.funding || null,
        input.deadline || null, input.officialUrl || null, timestamp, timestamp]
    );
    await connection.commit();
    return getOpportunity(id);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function listEmployerOpportunities(employerId) {
  const [rows] = await pool.execute(
    `${BASE_SELECT} WHERE ro.created_by = ? ORDER BY ro.created_at DESC LIMIT 100`,
    [employerId]
  );
  return rows.map((row) => rowToOpportunity(row));
}

export async function updateOpportunity(employerId, id, input, { isAdmin = false } = {}) {
  const [rows] = await pool.execute(
    'SELECT * FROM research_opportunities WHERE id = ? LIMIT 1',
    [id]
  );
  const existing = rows[0];
  if (!existing) {
    throw new AppError('RESEARCH_NOT_FOUND', 'Akademik fırsat bulunamadı', 404);
  }
  if (!isAdmin && existing.created_by !== employerId) {
    throw new AppError('FORBIDDEN', 'Bu akademik ilanı düzenleme yetkiniz yok', 403);
  }

  const connection = await pool.getConnection();
  const timestamp = nowSql();
  try {
    await connection.beginTransaction();

    let institutionId = existing.institution_id;
    const instSets = [];
    const instVals = [];
    if (input.institutionName !== undefined) { instSets.push('name = ?'); instVals.push(input.institutionName); }
    if (input.institutionCountry !== undefined) { instSets.push('country = ?'); instVals.push(input.institutionCountry); }
    if (input.institutionCity !== undefined) { instSets.push('city = ?'); instVals.push(input.institutionCity || null); }
    if (input.institutionWebsite !== undefined) { instSets.push('website = ?'); instVals.push(input.institutionWebsite || null); }
    if (input.institutionAbout !== undefined) { instSets.push('about = ?'); instVals.push(input.institutionAbout || null); }
    if (instSets.length) {
      instSets.push('updated_at = ?');
      instVals.push(timestamp, institutionId);
      await connection.execute(`UPDATE research_institutions SET ${instSets.join(', ')} WHERE id = ?`, instVals);
    }

    let labId = existing.lab_id;
    if (input.labName !== undefined) {
      const cleanLabName = String(input.labName || '').trim();
      if (!cleanLabName) {
        labId = null;
      } else if (labId) {
        await connection.execute(
          `UPDATE research_labs
           SET name = ?, field = ?, pi_name = ?, website = ?, about = ?, updated_at = ?
           WHERE id = ?`,
          [
            cleanLabName,
            input.labField !== undefined ? (input.labField || null) : null,
            input.labPiName !== undefined ? (input.labPiName || null) : null,
            input.labWebsite !== undefined ? (input.labWebsite || null) : null,
            input.labAbout !== undefined ? (input.labAbout || null) : null,
            timestamp,
            labId
          ]
        );
      } else {
        const [labs] = await connection.execute(
          'SELECT id FROM research_labs WHERE institution_id = ? AND name = ? LIMIT 1',
          [institutionId, cleanLabName]
        );
        labId = labs[0]?.id;
        if (!labId) {
          labId = crypto.randomUUID();
          await connection.execute(
            `INSERT INTO research_labs
             (id, institution_id, name, field, pi_name, website, about, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              labId,
              institutionId,
              cleanLabName,
              input.labField || null,
              input.labPiName || null,
              input.labWebsite || null,
              input.labAbout || null,
              timestamp,
              timestamp
            ]
          );
        }
      }
    } else if (labId && (input.labField !== undefined || input.labPiName !== undefined || input.labWebsite !== undefined || input.labAbout !== undefined)) {
      const labSets = [];
      const labVals = [];
      if (input.labField !== undefined) { labSets.push('field = ?'); labVals.push(input.labField || null); }
      if (input.labPiName !== undefined) { labSets.push('pi_name = ?'); labVals.push(input.labPiName || null); }
      if (input.labWebsite !== undefined) { labSets.push('website = ?'); labVals.push(input.labWebsite || null); }
      if (input.labAbout !== undefined) { labSets.push('about = ?'); labVals.push(input.labAbout || null); }
      if (labSets.length) {
        labSets.push('updated_at = ?');
        labVals.push(timestamp, labId);
        await connection.execute(`UPDATE research_labs SET ${labSets.join(', ')} WHERE id = ?`, labVals);
      }
    }

    const oppSets = ['lab_id = ?'];
    const oppVals = [labId];
    if (input.title !== undefined) { oppSets.push('title = ?'); oppVals.push(input.title); }
    if (input.type !== undefined) { oppSets.push('type = ?'); oppVals.push(input.type); }
    if (input.field !== undefined) { oppSets.push('field = ?'); oppVals.push(input.field); }
    if (input.institutionCountry !== undefined) { oppSets.push('country = ?'); oppVals.push(input.institutionCountry); }
    if (input.institutionCity !== undefined) { oppSets.push('city = ?'); oppVals.push(input.institutionCity || null); }
    if (input.remote !== undefined) { oppSets.push('remote = ?'); oppVals.push(input.remote ? 1 : 0); }
    if (input.description !== undefined) { oppSets.push('description = ?'); oppVals.push(input.description); }
    if (input.degreeLevel !== undefined) { oppSets.push('degree_level = ?'); oppVals.push(input.degreeLevel || null); }
    if (input.language !== undefined) { oppSets.push('language = ?'); oppVals.push(input.language || null); }
    if (input.funding !== undefined) { oppSets.push('funding = ?'); oppVals.push(input.funding || null); }
    if (input.deadline !== undefined) { oppSets.push('deadline = ?'); oppVals.push(input.deadline || null); }
    if (input.officialUrl !== undefined) { oppSets.push('official_url = ?'); oppVals.push(input.officialUrl || null); }
    if (input.status !== undefined) { oppSets.push('status = ?'); oppVals.push(input.status); }

    oppSets.push('updated_at = ?');
    oppVals.push(timestamp, id);
    await connection.execute(`UPDATE research_opportunities SET ${oppSets.join(', ')} WHERE id = ?`, oppVals);

    await connection.commit();
    return getOpportunity(id);
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function deleteOpportunity(employerId, id, { isAdmin = false } = {}) {
  const [rows] = await pool.execute(
    'SELECT id, created_by FROM research_opportunities WHERE id = ? LIMIT 1',
    [id]
  );
  const existing = rows[0];
  if (!existing) {
    throw new AppError('RESEARCH_NOT_FOUND', 'Akademik fırsat bulunamadı', 404);
  }
  if (!isAdmin && existing.created_by !== employerId) {
    throw new AppError('FORBIDDEN', 'Bu akademik ilanı silme yetkiniz yok', 403);
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute('DELETE FROM saved_research_opportunities WHERE opportunity_id = ?', [id]);
    await connection.execute('DELETE FROM research_applications WHERE opportunity_id = ?', [id]);
    await connection.execute('DELETE FROM research_opportunities WHERE id = ?', [id]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function employerApplications(employerId) {
  const [rows] = await pool.execute(
    `SELECT a.id, a.note, a.academic_snapshot AS profile, u.name, o.title, o.id AS opportunityId
     FROM research_applications a JOIN research_opportunities o ON o.id = a.opportunity_id
     JOIN users u ON u.id = a.candidate_id
     WHERE o.created_by = ? ORDER BY a.created_at DESC`, [employerId]
  );
  return rows;
}
