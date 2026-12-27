import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { toIso } from '../../lib/formatters.js';
import { splitFullName } from '../../lib/names.js';
import { normalizeSkill } from '../../lib/skills.js';
import {
  findMatchingCertificate,
  findMatchingEducation,
  findMatchingExperience,
  findMatchingLanguage,
  findMatchingProject,
  mergeCertificateData,
  mergeEducationData,
  mergeExperienceData,
  mergeProjectData,
  normalizeProficiency,
  pickHigherProficiency
} from './profile.merge.js';
import { syncProfileToDefaultCv } from '../cv/cv.profile-sync.js';
import { photoUrlFor } from './profile.storage.js';
import { getSoapClient } from '../../soap/cv-soap-client.js';

async function fetchSoapProfileMetrics(userId) {
  try {
    const [cvRows] = await pool.execute(
      `SELECT id FROM cvs
       WHERE candidate_id = ?
       ORDER BY is_active DESC, updated_at DESC
       LIMIT 1`,
      [userId]
    );
    const cvId = cvRows[0]?.id;
    if (!cvId) return { soapValidation: null, soapSummary: null };

    const client = await getSoapClient();
    const [[validation], [summary]] = await Promise.all([
      client.ValidateCvAsync({ cvId }),
      client.GetCvSummaryAsync({ cvId })
    ]);
    return {
      soapValidation: validation ?? null,
      soapSummary: summary ?? null
    };
  } catch (error) {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('[profile] SOAP metrics unavailable, using local fallback:', error?.message || error);
    }
    return { soapValidation: null, soapSummary: null };
  }
}

const DEFAULT_PRIVACY = {
  email: 'employers',
  phone: 'employers',
  address: 'only_me',
  birthday: 'only_me',
  noExperience: false
};

function toDateOnly(value) {
  if (!value) return '';
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(value).slice(0, 10);
}

function nullIfEmpty(value) {
  if (value === undefined) return undefined;
  const text = String(value ?? '').trim();
  return text ? text : null;
}

function cleanHttpUrl(value, maxLength = 500) {
  const text = nullIfEmpty(value);
  if (!text) return null;
  try {
    const parsed = new URL(text.slice(0, maxLength));
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const normalized = parsed.toString();
    return normalized.length <= maxLength ? normalized : null;
  } catch {
    return null;
  }
}

function parsePrivacy(raw) {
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
  return {
    email: parsed.email || DEFAULT_PRIVACY.email,
    phone: parsed.phone || DEFAULT_PRIVACY.phone,
    address: parsed.address || DEFAULT_PRIVACY.address,
    birthday: parsed.birthday || DEFAULT_PRIVACY.birthday,
    noExperience: Boolean(parsed.noExperience)
  };
}

function parseCustomLinks(raw) {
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
  if (!Array.isArray(parsed.customLinks)) return [];
  return parsed.customLinks
    .map((item) => ({
      label: String(item?.label ?? '').trim().slice(0, 60),
      url: cleanHttpUrl(item?.url, 500) || ''
    }))
    .filter((item) => item.label && item.url);
}

function parseNameParts(raw, fallbackName, additionalNameColumn = '') {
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
  if (parsed.nameParts && typeof parsed.nameParts === 'object') {
    const firstName = String(parsed.nameParts.firstName ?? '').trim();
    const lastName = String(parsed.nameParts.lastName ?? '').trim();
    const reconstructed = [firstName, String(additionalNameColumn ?? '').trim(), lastName]
      .filter(Boolean)
      .join(' ')
      .trim();
    const dbName = String(fallbackName ?? '').trim();
    if (!dbName || reconstructed === dbName) {
      return {
        firstName,
        additionalName: '',
        lastName,
        hasExplicitParts: true
      };
    }
  }
  return {
    ...splitFullName(fallbackName),
    hasExplicitParts: false
  };
}

function buildDefaultSlug(name, userId) {
  const trMap = { ç: 'c', ğ: 'g', ı: 'i', İ: 'i', ö: 'o', ş: 's', ü: 'u' };
  const base = String(name || 'kullanici')
    .replace(/[çğıİöşü]/g, (ch) => trMap[ch] || ch)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50) || 'kullanici';
  const suffix = String(userId || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 4).toLowerCase();
  return suffix ? `${base}-${suffix}` : base;
}

async function ensureCity(name) {
  const city = nullIfEmpty(name);
  if (!city) return null;

  await pool.execute('INSERT IGNORE INTO cities (name) VALUES (?)', [city]);
  const [rows] = await pool.execute('SELECT id FROM cities WHERE name = ? LIMIT 1', [city]);
  return rows[0]?.id ?? null;
}

async function getProfile(userId) {
  const [rows] = await pool.execute(
    `SELECT
       u.id AS user_id, u.name, u.email,
       cp.headline, cp.additional_name, cp.summary, cp.photo_path, cp.photo_original_path,
       cp.city_id, cp.district, cp.postal_code, cp.country, cp.region, cp.industry, cp.is_seeking,
       cp.linkedin_url, cp.github_url, cp.portfolio_url, cp.profile_slug,
       cp.phone, cp.phone_type, cp.address, cp.birthday, cp.website_type,
       cp.privacy_settings, cp.updated_at,
       c.name AS city
     FROM users u
     LEFT JOIN candidate_profiles cp ON cp.user_id = u.id
     LEFT JOIN cities c ON c.id = cp.city_id
     WHERE u.id = ? AND u.role IN ('candidate', 'employer')
     LIMIT 1`,
    [userId]
  );

  const row = rows[0];
  if (!row) return null;

  const parsedName = parseNameParts(row.privacy_settings, row.name, row.additional_name);
  const { firstName, lastName } = parsedName;
  const additionalName = parsedName.hasExplicitParts
    ? (row.additional_name ?? '')
    : (parsedName.additionalName || '');
  const fields = [
    row.headline,
    row.summary,
    row.city,
    row.linkedin_url,
    row.github_url,
    row.portfolio_url
  ];
  const filled = fields.filter(Boolean).length;
  const completeness = Math.round((filled / fields.length) * 100);

  const [expRows] = await pool.execute(
    `SELECT id, title, employment_type, company, location, location_type,
            start_month, end_month, is_current, description
     FROM candidate_experiences
     WHERE user_id = ?
     ORDER BY is_current DESC, start_month DESC, created_at DESC`,
    [userId]
  );

  const [eduRows] = await pool.execute(
    `SELECT id, school, degree, field_of_study, start_month, end_month,
            is_current, grade, description
     FROM candidate_educations
     WHERE user_id = ?
     ORDER BY is_current DESC, start_month DESC, created_at DESC`,
    [userId]
  );

  const [skillRows] = await pool.execute(
    `SELECT s.name
     FROM candidate_skills cs
     JOIN skills s ON s.id = cs.skill_id
     WHERE cs.candidate_id = ?
     ORDER BY s.name ASC`,
    [userId]
  );

  const [projectRows] = await pool.execute(
    `SELECT id, name, description, technologies, url, start_month, end_month, is_current
     FROM candidate_projects
     WHERE user_id = ?
     ORDER BY is_current DESC, COALESCE(start_month, '') DESC, created_at DESC`,
    [userId]
  );

  const [certificateRows] = await pool.execute(
    `SELECT id, name, issuer, issue_month, expiration_month, credential_id, credential_url
     FROM candidate_certificates
     WHERE user_id = ?
     ORDER BY COALESCE(issue_month, '') DESC, created_at DESC`,
    [userId]
  );

  const [languageRows] = await pool.execute(
    `SELECT id, language, proficiency
     FROM candidate_languages
     WHERE user_id = ?
     ORDER BY created_at ASC`,
    [userId]
  );

  const parseTech = (val) => {
    if (Array.isArray(val)) return val;
    if (typeof val === 'string') {
      try {
        const parsed = JSON.parse(val);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  };

  const { soapValidation, soapSummary } = await fetchSoapProfileMetrics(userId);
  const effectiveCompleteness = soapValidation?.found
    ? Number(soapValidation.completenessScore ?? completeness)
    : completeness;

  return {
    userId: row.user_id,
    name: row.name,
    firstName,
    lastName,
    additionalName,
    email: row.email,
    headline: row.headline ?? '',
    summary: row.summary ?? '',
    photoUrl: photoUrlFor(row.photo_path),
    photoOriginalUrl: photoUrlFor(row.photo_original_path) || photoUrlFor(row.photo_path),
    country: row.country ?? '',
    region: row.region ?? '',
    city: row.city ?? '',
    cityId: row.city_id ?? null,
    district: row.district ?? '',
    postalCode: row.postal_code ?? '',
    industry: row.industry ?? '',
    profileSlug: row.profile_slug || buildDefaultSlug(row.name, row.user_id),
    phone: row.phone ?? '',
    phoneType: row.phone_type ?? 'mobile',
    address: row.address ?? '',
    birthday: toDateOnly(row.birthday),
    linkedinUrl: row.linkedin_url ?? '',
    githubUrl: row.github_url ?? '',
    portfolioUrl: row.portfolio_url ?? '',
    websiteType: row.website_type ?? 'portfolio',
    customLinks: parseCustomLinks(row.privacy_settings),
    privacy: parsePrivacy(row.privacy_settings),
    isSeeking: row.is_seeking === null || row.is_seeking === undefined ? true : Boolean(row.is_seeking),
    experiences: expRows.map((exp) => ({
      id: exp.id,
      title: exp.title,
      employmentType: exp.employment_type,
      company: exp.company,
      location: exp.location ?? '',
      locationType: exp.location_type,
      startMonth: exp.start_month,
      endMonth: exp.end_month ?? '',
      isCurrent: Boolean(exp.is_current),
      description: exp.description ?? ''
    })),
    educations: eduRows.map((edu) => ({
      id: edu.id,
      school: edu.school,
      degree: edu.degree ?? '',
      fieldOfStudy: edu.field_of_study ?? '',
      startMonth: edu.start_month,
      endMonth: edu.end_month ?? '',
      isCurrent: Boolean(edu.is_current),
      grade: edu.grade ?? '',
      description: edu.description ?? ''
    })),
    skills: skillRows.map((row) => row.name),
    projects: projectRows.map((proj) => ({
      id: proj.id,
      name: proj.name,
      description: proj.description ?? '',
      technologies: parseTech(proj.technologies),
      url: proj.url ?? '',
      startMonth: proj.start_month ?? '',
      endMonth: proj.end_month ?? '',
      isCurrent: Boolean(proj.is_current)
    })),
    certificates: certificateRows.map((cert) => ({
      id: cert.id,
      name: cert.name,
      issuer: cert.issuer,
      issueMonth: cert.issue_month ?? '',
      expirationMonth: cert.expiration_month ?? '',
      credentialId: cert.credential_id ?? '',
      credentialUrl: cert.credential_url ?? ''
    })),
    languages: languageRows.map((lang) => ({
      id: lang.id,
      language: lang.language,
      proficiency: lang.proficiency
    })),
    completeness: effectiveCompleteness,
    soapValidation,
    soapSummary,
    updatedAt: toIso(row.updated_at)
  };
}

async function getProfileAndSyncCv(userId) {
  const profile = await getProfile(userId);
  if (profile) {
    await syncProfileToDefaultCv(userId, profile).catch(() => {});
  }
  return profile;
}

async function updateProfile(userId, patch) {
  const current = await getProfile(userId);
  if (!current) return null;

  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');

  let nextNameParts = null;
  if (patch.firstName !== undefined || patch.lastName !== undefined || patch.additionalName !== undefined) {
    const nextFirst = patch.firstName !== undefined ? String(patch.firstName).trim() : current.firstName;
    const nextAdditional = patch.additionalName !== undefined ? String(patch.additionalName).trim() : current.additionalName;
    const nextLast = patch.lastName !== undefined ? String(patch.lastName).trim() : current.lastName;
    nextNameParts = { firstName: nextFirst, lastName: nextLast };
    const combinedName = [nextFirst, nextAdditional, nextLast].filter(Boolean).join(' ').trim();
    if (combinedName) {
      await pool.execute('UPDATE users SET name = ?, updated_at = ? WHERE id = ?', [
        combinedName,
        timestamp,
        userId
      ]);
    }
  }

  const cityId = patch.city !== undefined ? await ensureCity(patch.city) : undefined;
  const sets = [];
  const values = [];

  const slugValue =
    patch.profileSlug === undefined
      ? undefined
      : nullIfEmpty(patch.profileSlug)?.toLowerCase() ?? null;

  const fields = {
    additional_name: nullIfEmpty(patch.additionalName),
    headline: nullIfEmpty(patch.headline),
    summary: nullIfEmpty(patch.summary),
    country: nullIfEmpty(patch.country),
    region: nullIfEmpty(patch.region),
    district: nullIfEmpty(patch.district),
    postal_code: nullIfEmpty(patch.postalCode),
    industry: nullIfEmpty(patch.industry),
    profile_slug: slugValue,
    phone: nullIfEmpty(patch.phone),
    phone_type: patch.phoneType,
    address: nullIfEmpty(patch.address),
    birthday: nullIfEmpty(patch.birthday),
    linkedin_url: nullIfEmpty(patch.linkedinUrl),
    github_url: nullIfEmpty(patch.githubUrl),
    portfolio_url: nullIfEmpty(patch.portfolioUrl),
    website_type: patch.websiteType
  };

  for (const [column, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    sets.push(`${column} = ?`);
    values.push(value);
  }

  if (patch.isSeeking !== undefined) {
    sets.push('is_seeking = ?');
    values.push(patch.isSeeking ? 1 : 0);
  }

  if (cityId !== undefined) {
    sets.push('city_id = ?');
    values.push(cityId);
  }

  if (patch.privacy !== undefined || patch.customLinks !== undefined || nextNameParts !== null) {
    const mergedPrivacy = {
      ...current.privacy,
      ...(patch.privacy ?? {}),
      customLinks: patch.customLinks !== undefined ? patch.customLinks : (current.customLinks ?? []),
      nameParts: nextNameParts ?? { firstName: current.firstName, lastName: current.lastName }
    };
    sets.push('privacy_settings = ?');
    values.push(JSON.stringify(mergedPrivacy));
  }

  if (!sets.length) return getProfile(userId);

  await pool.execute(
    'INSERT IGNORE INTO candidate_profiles (user_id, created_at, updated_at) VALUES (?, ?, ?)',
    [userId, timestamp, timestamp]
  );

  sets.push('updated_at = ?');
  values.push(timestamp);
  values.push(userId);

  try {
    await pool.execute(
      `UPDATE candidate_profiles SET ${sets.join(', ')} WHERE user_id = ?`,
      values
    );
  } catch (error) {
    if (error?.code === 'ER_DUP_ENTRY') {
      throw new AppError('PROFILE_SLUG_TAKEN', "Bu profil URL'i zaten kullanımda", 409);
    }
    throw error;
  }

  return getProfileAndSyncCv(userId);
}

async function setPhoto(userId, photoPath, originalPath = undefined) {
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  await pool.execute(
    'INSERT IGNORE INTO candidate_profiles (user_id, created_at, updated_at) VALUES (?, ?, ?)',
    [userId, timestamp, timestamp]
  );
  if (photoPath === null) {
    await pool.execute(
      'UPDATE candidate_profiles SET photo_path = NULL, photo_original_path = NULL, updated_at = ? WHERE user_id = ?',
      [timestamp, userId]
    );
  } else if (originalPath !== undefined) {
    await pool.execute(
      'UPDATE candidate_profiles SET photo_path = ?, photo_original_path = ?, updated_at = ? WHERE user_id = ?',
      [photoPath, originalPath, timestamp, userId]
    );
  } else {
    await pool.execute(
      'UPDATE candidate_profiles SET photo_path = ?, updated_at = ? WHERE user_id = ?',
      [photoPath, timestamp, userId]
    );
  }
  return getProfileAndSyncCv(userId);
}

async function getPhotoMap(userIds) {
  const ids = [...new Set((userIds ?? []).filter(Boolean))];
  const map = new Map();
  if (!ids.length) return map;
  const placeholders = ids.map(() => '?').join(', ');
  const [rows] = await pool.execute(
    `SELECT user_id, photo_path FROM candidate_profiles WHERE user_id IN (${placeholders})`,
    ids
  );
  for (const row of rows) map.set(row.user_id, photoUrlFor(row.photo_path));
  return map;
}

async function createExperience(userId, data) {
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  const id = crypto.randomUUID();
  const endMonth = data.isCurrent ? null : nullIfEmpty(data.endMonth) ?? null;
  await pool.execute(
    `INSERT INTO candidate_experiences
      (id, user_id, title, employment_type, company, location, location_type,
       start_month, end_month, is_current, description, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      data.title,
      data.employmentType,
      data.company,
      nullIfEmpty(data.location) ?? null,
      data.locationType,
      data.startMonth,
      endMonth,
      data.isCurrent ? 1 : 0,
      nullIfEmpty(data.description) ?? null,
      timestamp,
      timestamp
    ]
  );
  return getProfileAndSyncCv(userId);
}

async function updateExperience(userId, expId, data) {
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  const endMonth = data.isCurrent ? null : nullIfEmpty(data.endMonth) ?? null;
  const [result] = await pool.execute(
    `UPDATE candidate_experiences
     SET title = ?, employment_type = ?, company = ?, location = ?, location_type = ?,
         start_month = ?, end_month = ?, is_current = ?, description = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
    [
      data.title,
      data.employmentType,
      data.company,
      nullIfEmpty(data.location) ?? null,
      data.locationType,
      data.startMonth,
      endMonth,
      data.isCurrent ? 1 : 0,
      nullIfEmpty(data.description) ?? null,
      timestamp,
      expId,
      userId
    ]
  );
  if (!result.affectedRows) {
    throw new AppError('EXPERIENCE_NOT_FOUND', 'Deneyim kaydı bulunamadı', 404);
  }
  return getProfileAndSyncCv(userId);
}

async function deleteExperience(userId, expId) {
  const [result] = await pool.execute(
    'DELETE FROM candidate_experiences WHERE id = ? AND user_id = ?',
    [expId, userId]
  );
  if (!result.affectedRows) {
    throw new AppError('EXPERIENCE_NOT_FOUND', 'Deneyim kaydı bulunamadı', 404);
  }
  return getProfileAndSyncCv(userId);
}

async function createEducation(userId, data) {
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  const id = crypto.randomUUID();
  const endMonth = data.isCurrent ? null : nullIfEmpty(data.endMonth) ?? null;
  await pool.execute(
    `INSERT INTO candidate_educations
      (id, user_id, school, degree, field_of_study, start_month, end_month,
       is_current, grade, description, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      data.school,
      nullIfEmpty(data.degree) ?? null,
      nullIfEmpty(data.fieldOfStudy) ?? null,
      data.startMonth,
      endMonth,
      data.isCurrent ? 1 : 0,
      nullIfEmpty(data.grade) ?? null,
      nullIfEmpty(data.description) ?? null,
      timestamp,
      timestamp
    ]
  );
  return getProfileAndSyncCv(userId);
}

async function updateEducation(userId, eduId, data) {
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  const endMonth = data.isCurrent ? null : nullIfEmpty(data.endMonth) ?? null;
  const [result] = await pool.execute(
    `UPDATE candidate_educations
     SET school = ?, degree = ?, field_of_study = ?, start_month = ?, end_month = ?,
         is_current = ?, grade = ?, description = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
    [
      data.school,
      nullIfEmpty(data.degree) ?? null,
      nullIfEmpty(data.fieldOfStudy) ?? null,
      data.startMonth,
      endMonth,
      data.isCurrent ? 1 : 0,
      nullIfEmpty(data.grade) ?? null,
      nullIfEmpty(data.description) ?? null,
      timestamp,
      eduId,
      userId
    ]
  );
  if (!result.affectedRows) {
    throw new AppError('EDUCATION_NOT_FOUND', 'Eğitim kaydı bulunamadı', 404);
  }
  return getProfileAndSyncCv(userId);
}

async function deleteEducation(userId, eduId) {
  const [result] = await pool.execute(
    'DELETE FROM candidate_educations WHERE id = ? AND user_id = ?',
    [eduId, userId]
  );
  if (!result.affectedRows) {
    throw new AppError('EDUCATION_NOT_FOUND', 'Eğitim kaydı bulunamadı', 404);
  }
  return getProfileAndSyncCv(userId);
}

async function updateSkills(userId, skills = []) {
  const deduped = new Map();
  for (const item of skills) {
    const canonical = normalizeSkill(item) || String(item ?? '').trim();
    if (!canonical) continue;
    deduped.set(canonical.toLocaleLowerCase('tr-TR'), canonical);
  }

  await pool.execute('DELETE FROM candidate_skills WHERE candidate_id = ?', [userId]);
  for (const skillName of deduped.values()) {
    await pool.execute('INSERT IGNORE INTO skills (name) VALUES (?)', [skillName]);
    const [rows] = await pool.execute('SELECT id FROM skills WHERE name = ? LIMIT 1', [skillName]);
    const skillId = rows[0]?.id;
    if (skillId) {
      await pool.execute(
        'INSERT IGNORE INTO candidate_skills (candidate_id, skill_id) VALUES (?, ?)',
        [userId, skillId]
      );
    }
  }
  return getProfileAndSyncCv(userId);
}

async function createProject(userId, data) {
  const id = crypto.randomUUID();
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  const endMonth = data.isCurrent ? null : nullIfEmpty(data.endMonth) ?? null;
  await pool.execute(
    `INSERT INTO candidate_projects
       (id, user_id, name, description, technologies, url, start_month, end_month, is_current, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      data.name,
      nullIfEmpty(data.description) ?? null,
      JSON.stringify(data.technologies ?? []),
      nullIfEmpty(data.url) ?? null,
      nullIfEmpty(data.startMonth) ?? null,
      endMonth,
      data.isCurrent ? 1 : 0,
      timestamp,
      timestamp
    ]
  );
  return getProfileAndSyncCv(userId);
}

async function updateProject(userId, projectId, data) {
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  const endMonth = data.isCurrent ? null : nullIfEmpty(data.endMonth) ?? null;
  const [result] = await pool.execute(
    `UPDATE candidate_projects
     SET name = ?, description = ?, technologies = ?, url = ?, start_month = ?, end_month = ?, is_current = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
    [
      data.name,
      nullIfEmpty(data.description) ?? null,
      JSON.stringify(data.technologies ?? []),
      nullIfEmpty(data.url) ?? null,
      nullIfEmpty(data.startMonth) ?? null,
      endMonth,
      data.isCurrent ? 1 : 0,
      timestamp,
      projectId,
      userId
    ]
  );
  if (!result.affectedRows) {
    throw new AppError('PROJECT_NOT_FOUND', 'Proje kaydı bulunamadı', 404);
  }
  return getProfileAndSyncCv(userId);
}

async function deleteProject(userId, projectId) {
  const [result] = await pool.execute(
    'DELETE FROM candidate_projects WHERE id = ? AND user_id = ?',
    [projectId, userId]
  );
  if (!result.affectedRows) {
    throw new AppError('PROJECT_NOT_FOUND', 'Proje kaydı bulunamadı', 404);
  }
  return getProfileAndSyncCv(userId);
}

async function createCertificate(userId, data) {
  const id = crypto.randomUUID();
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  await pool.execute(
    `INSERT INTO candidate_certificates
       (id, user_id, name, issuer, issue_month, expiration_month, credential_id, credential_url, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      userId,
      data.name,
      data.issuer,
      nullIfEmpty(data.issueMonth) ?? null,
      nullIfEmpty(data.expirationMonth) ?? null,
      nullIfEmpty(data.credentialId) ?? null,
      nullIfEmpty(data.credentialUrl) ?? null,
      timestamp,
      timestamp
    ]
  );
  return getProfileAndSyncCv(userId);
}

async function updateCertificate(userId, certId, data) {
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  const [result] = await pool.execute(
    `UPDATE candidate_certificates
     SET name = ?, issuer = ?, issue_month = ?, expiration_month = ?, credential_id = ?, credential_url = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
    [
      data.name,
      data.issuer,
      nullIfEmpty(data.issueMonth) ?? null,
      nullIfEmpty(data.expirationMonth) ?? null,
      nullIfEmpty(data.credentialId) ?? null,
      nullIfEmpty(data.credentialUrl) ?? null,
      timestamp,
      certId,
      userId
    ]
  );
  if (!result.affectedRows) {
    throw new AppError('CERTIFICATE_NOT_FOUND', 'Sertifika kaydı bulunamadı', 404);
  }
  return getProfileAndSyncCv(userId);
}

async function deleteCertificate(userId, certId) {
  const [result] = await pool.execute(
    'DELETE FROM candidate_certificates WHERE id = ? AND user_id = ?',
    [certId, userId]
  );
  if (!result.affectedRows) {
    throw new AppError('CERTIFICATE_NOT_FOUND', 'Sertifika kaydı bulunamadı', 404);
  }
  return getProfileAndSyncCv(userId);
}

async function createLanguage(userId, data) {
  const id = crypto.randomUUID();
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  await pool.execute(
    `INSERT INTO candidate_languages (id, user_id, language, proficiency, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, userId, data.language, data.proficiency, timestamp, timestamp]
  );
  return getProfileAndSyncCv(userId);
}

async function updateLanguage(userId, langId, data) {
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  const [result] = await pool.execute(
    `UPDATE candidate_languages SET language = ?, proficiency = ?, updated_at = ? WHERE id = ? AND user_id = ?`,
    [data.language, data.proficiency, timestamp, langId, userId]
  );
  if (!result.affectedRows) {
    throw new AppError('LANGUAGE_NOT_FOUND', 'Dil kaydı bulunamadı', 404);
  }
  return getProfileAndSyncCv(userId);
}

async function deleteLanguage(userId, langId) {
  const [result] = await pool.execute(
    'DELETE FROM candidate_languages WHERE id = ? AND user_id = ?',
    [langId, userId]
  );
  if (!result.affectedRows) {
    throw new AppError('LANGUAGE_NOT_FOUND', 'Dil kaydı bulunamadı', 404);
  }
  return getProfileAndSyncCv(userId);
}

async function importFromParsedCv(userId, parsed = {}) {
  const existing = await getProfile(userId);
  if (!existing) {
    throw new AppError('PROFILE_NOT_FOUND', 'Aday profili bulunamadı', 404);
  }

  const profilePatch = {};
  if (!existing.headline && parsed.headline) {
    profilePatch.headline = String(parsed.headline).trim().slice(0, 200);
  }
  if (!existing.summary && parsed.summary) {
    profilePatch.summary = String(parsed.summary).trim().slice(0, 4000);
  }
  if (!existing.phone && parsed.contact?.phone) {
    profilePatch.phone = String(parsed.contact.phone).trim().slice(0, 40);
  }
  const linkedinUrl = cleanHttpUrl(parsed.contact?.linkedin, 500);
  if (!existing.linkedinUrl && linkedinUrl) {
    profilePatch.linkedinUrl = linkedinUrl;
  }
  const githubUrl = cleanHttpUrl(parsed.contact?.github, 500);
  if (!existing.githubUrl && githubUrl) {
    profilePatch.githubUrl = githubUrl;
  }
  const websiteUrl = cleanHttpUrl(parsed.contact?.website, 500);
  if (!existing.portfolioUrl && websiteUrl) {
    profilePatch.portfolioUrl = websiteUrl;
  }

  if (Object.keys(profilePatch).length > 0) {
    await updateProfile(userId, profilePatch);
  }

  if (Array.isArray(parsed.skills) && parsed.skills.length > 0) {
    const mergedSkills = [...(existing.skills ?? []), ...parsed.skills];
    await updateSkills(userId, mergedSkills);
  }

  const fallbackMonth = new Date().toISOString().slice(0, 7);

  const currentExperiences = [...(existing.experiences ?? [])];
  for (const exp of parsed.experiences ?? []) {
    const company = String(exp?.company ?? '').trim().slice(0, 140);
    const title = String(exp?.role ?? exp?.title ?? '').trim().slice(0, 140);
    if (!company || !title) continue;

    const incoming = {
      company,
      title,
      location: String(exp?.location ?? '').trim().slice(0, 120),
      startDate: exp?.startDate,
      endDate: exp?.endDate,
      description: exp?.description ? String(exp.description).slice(0, 2000) : ''
    };
    const match = findMatchingExperience(currentExperiences, incoming);
    if (match) {
      const merged = mergeExperienceData(match, incoming, fallbackMonth);
      await updateExperience(userId, match.id, merged);
      Object.assign(match, merged);
      continue;
    }

    const startMonth = /^\d{4}-\d{2}$/.test(String(exp.startDate ?? '')) ? exp.startDate : fallbackMonth;
    const endMonth = /^\d{4}-\d{2}$/.test(String(exp.endDate ?? '')) ? exp.endDate : null;
    const created = {
      title,
      employmentType: 'full_time',
      company,
      location: incoming.location,
      locationType: 'on_site',
      startMonth,
      endMonth,
      isCurrent: Boolean(exp.startDate && !endMonth),
      description: incoming.description
    };
    const updatedProfile = await createExperience(userId, created);
    currentExperiences.splice(0, currentExperiences.length, ...(updatedProfile?.experiences ?? []));
  }

  const currentEducations = [...(existing.educations ?? [])];
  for (const edu of parsed.education ?? []) {
    const school = String(edu?.school ?? '').trim().slice(0, 140);
    if (!school) continue;
    const degree = String(edu?.degree ?? '').trim().slice(0, 120);
    const fieldOfStudy = edu.field ? String(edu.field).trim().slice(0, 140) : '';

    const incoming = {
      school,
      degree,
      fieldOfStudy,
      startDate: edu?.startDate,
      endDate: edu?.endDate,
      grade: String(edu?.grade ?? '').trim().slice(0, 40),
      description: edu?.description ? String(edu.description).slice(0, 2000) : ''
    };
    const match = findMatchingEducation(currentEducations, incoming);
    if (match) {
      const merged = mergeEducationData(match, incoming, fallbackMonth);
      await updateEducation(userId, match.id, merged);
      Object.assign(match, merged);
      continue;
    }

    const startMonth = /^\d{4}-\d{2}$/.test(String(edu.startDate ?? '')) ? edu.startDate : fallbackMonth;
    const endMonth = /^\d{4}-\d{2}$/.test(String(edu.endDate ?? '')) ? edu.endDate : null;
    const updatedProfile = await createEducation(userId, {
      school,
      degree,
      fieldOfStudy,
      startMonth,
      endMonth,
      isCurrent: false,
      grade: incoming.grade,
      description: incoming.description
    });
    currentEducations.splice(0, currentEducations.length, ...(updatedProfile?.educations ?? []));
  }

  const currentProjects = [...(existing.projects ?? [])];
  for (const proj of parsed.projects ?? []) {
    const name = String(proj?.name ?? '').trim().slice(0, 140);
    if (!name) continue;

    const incoming = {
      name,
      description: proj?.description ? String(proj.description).slice(0, 2000) : '',
      technologies: Array.isArray(proj?.technologies) ? proj.technologies.slice(0, 30) : [],
      url: cleanHttpUrl(proj?.url, 500) ?? '',
      startDate: proj?.startDate ?? null,
      endDate: proj?.endDate ?? null
    };
    const match = findMatchingProject(currentProjects, incoming);
    if (match) {
      const merged = mergeProjectData(match, incoming);
      await updateProject(userId, match.id, merged);
      Object.assign(match, merged);
      continue;
    }

    const startMonth = /^\d{4}-\d{2}$/.test(String(incoming.startDate ?? '')) ? incoming.startDate : null;
    const endMonth = /^\d{4}-\d{2}$/.test(String(incoming.endDate ?? '')) ? incoming.endDate : null;
    const updatedProfile = await createProject(userId, {
      name,
      description: incoming.description,
      technologies: incoming.technologies,
      url: incoming.url,
      startMonth,
      endMonth,
      isCurrent: false
    });
    currentProjects.splice(0, currentProjects.length, ...(updatedProfile?.projects ?? []));
  }

  const currentCertificates = [...(existing.certificates ?? [])];
  for (const cert of parsed.certificates ?? []) {
    const name = String(cert?.name ?? '').trim().slice(0, 160);
    const issuer = String(cert?.issuer ?? '').trim().slice(0, 160);
    if (!name || !issuer) continue;

    const incoming = {
      name,
      issuer,
      issueDate: cert?.issueDate ?? cert?.issueMonth ?? null,
      expirationDate: cert?.expirationDate ?? cert?.expirationMonth ?? null,
      credentialId: cert?.credentialId ? String(cert.credentialId).trim().slice(0, 120) : '',
      credentialUrl: cleanHttpUrl(cert?.credentialUrl, 500) ?? ''
    };
    const match = findMatchingCertificate(currentCertificates, incoming);
    if (match) {
      const merged = mergeCertificateData(match, incoming);
      await updateCertificate(userId, match.id, merged);
      Object.assign(match, merged);
      continue;
    }

    const updatedProfile = await createCertificate(userId, {
      name,
      issuer,
      issueMonth: /^\d{4}-\d{2}$/.test(String(incoming.issueDate ?? '')) ? incoming.issueDate : null,
      expirationMonth: /^\d{4}-\d{2}$/.test(String(incoming.expirationDate ?? '')) ? incoming.expirationDate : null,
      credentialId: incoming.credentialId,
      credentialUrl: incoming.credentialUrl
    });
    currentCertificates.splice(0, currentCertificates.length, ...(updatedProfile?.certificates ?? []));
  }

  const currentLanguages = [...(existing.languages ?? [])];
  for (const lang of parsed.languages ?? []) {
    const language = String(lang?.language ?? lang?.name ?? '').trim().slice(0, 100);
    if (!language) continue;
    const proficiency = normalizeProficiency(lang?.proficiency ?? lang?.level);

    const match = findMatchingLanguage(currentLanguages, { language });
    if (match) {
      const best = pickHigherProficiency(match.proficiency, proficiency);
      if (best !== match.proficiency) {
        await updateLanguage(userId, match.id, { language: match.language, proficiency: best });
        match.proficiency = best;
      }
      continue;
    }

    const updatedProfile = await createLanguage(userId, { language, proficiency });
    currentLanguages.splice(0, currentLanguages.length, ...(updatedProfile?.languages ?? []));
  }

  return getProfileAndSyncCv(userId);
}

async function resetProfile(userId) {
  const existing = await getProfile(userId);
  if (!existing) {
    throw new AppError('PROFILE_NOT_FOUND', 'Aday profili bulunamadı', 404);
  }

  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  const [rows] = await pool.execute(
    'SELECT privacy_settings FROM candidate_profiles WHERE user_id = ? LIMIT 1',
    [userId]
  );
  let nextPrivacy = {};
  if (rows[0]?.privacy_settings) {
    try {
      const parsed =
        typeof rows[0].privacy_settings === 'string'
          ? JSON.parse(rows[0].privacy_settings)
          : rows[0].privacy_settings;
      if (parsed?.nameParts) {
        nextPrivacy = { nameParts: parsed.nameParts };
      }
    } catch {
      nextPrivacy = {};
    }
  }

  const [cvRows] = await pool.execute(
    'SELECT id, file_path FROM cvs WHERE candidate_id = ?',
    [userId]
  );
  const filePathsToRemove = cvRows.map((row) => row.file_path).filter(Boolean);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute(
      `UPDATE candidate_profiles
       SET headline = NULL,
           summary = NULL,
           city_id = NULL,
           district = NULL,
           postal_code = NULL,
           country = NULL,
           region = NULL,
           industry = NULL,
           linkedin_url = NULL,
           github_url = NULL,
           portfolio_url = NULL,
           phone = NULL,
           phone_type = 'mobile',
           address = NULL,
           birthday = NULL,
           website_type = 'portfolio',
           privacy_settings = ?,
           updated_at = ?
       WHERE user_id = ?`,
      [JSON.stringify(nextPrivacy), timestamp, userId]
    );
    await connection.execute('DELETE FROM candidate_skills WHERE candidate_id = ?', [userId]);
    await connection.execute('DELETE FROM candidate_experiences WHERE user_id = ?', [userId]);
    await connection.execute('DELETE FROM candidate_educations WHERE user_id = ?', [userId]);
    await connection.execute('DELETE FROM candidate_projects WHERE user_id = ?', [userId]);
    await connection.execute('DELETE FROM candidate_certificates WHERE user_id = ?', [userId]);
    await connection.execute('DELETE FROM candidate_languages WHERE user_id = ?', [userId]);

    for (const cvRow of cvRows) {
      const [appRefs] = await connection.execute(
        'SELECT 1 FROM applications WHERE cv_id = ? LIMIT 1',
        [cvRow.id]
      );
      if (appRefs.length > 0) {
        await connection.execute(
          `UPDATE cvs
           SET headline = NULL,
               summary = NULL,
               skills = '[]',
               experiences = '[]',
               education = '[]',
               projects = '[]',
               raw_text = NULL,
               parsed_json = NULL,
               file_original_name = NULL,
               file_stored_name = NULL,
               file_mime_type = NULL,
               file_size = NULL,
               file_path = NULL,
               is_active = 0,
               updated_at = ?
           WHERE id = ? AND candidate_id = ?`,
          [timestamp, cvRow.id, userId]
        );
      } else {
        await connection.execute(
          'DELETE FROM cvs WHERE id = ? AND candidate_id = ?',
          [cvRow.id, userId]
        );
      }
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const uploadsRoot = path.resolve(serverRoot, 'uploads');
  for (const relPath of filePathsToRemove) {
    const absPath = path.resolve(serverRoot, relPath);
    if (absPath.startsWith(uploadsRoot + path.sep)) {
      await fs.unlink(absPath).catch(() => {});
    }
  }

  return getProfile(userId);
}

export const profileService = {
  getProfile,
  updateProfile,
  resetProfile,
  importFromParsedCv,
  setPhoto,
  getPhotoMap,
  createExperience,
  updateExperience,
  deleteExperience,
  createEducation,
  updateEducation,
  deleteEducation,
  updateSkills,
  createProject,
  updateProject,
  deleteProject,
  createCertificate,
  updateCertificate,
  deleteCertificate,
  createLanguage,
  updateLanguage,
  deleteLanguage
};
