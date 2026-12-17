import { pool } from '../../db.js';
import { photoUrlFor } from './profile.storage.js';

function toIso(value) {
  return value instanceof Date ? value.toISOString() : value ? new Date(value).toISOString() : null;
}

function nullIfEmpty(value) {
  if (value === undefined) return undefined;
  const text = String(value ?? '').trim();
  return text ? text : null;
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
       cp.headline, cp.summary, cp.photo_path, cp.city_id, cp.is_seeking,
       cp.linkedin_url, cp.github_url, cp.portfolio_url,
       cp.updated_at,
       c.name AS city
     FROM users u
     LEFT JOIN candidate_profiles cp ON cp.user_id = u.id
     LEFT JOIN cities c ON c.id = cp.city_id
     WHERE u.id = ? AND u.role = 'candidate'
     LIMIT 1`,
    [userId]
  );

  const row = rows[0];
  if (!row) return null;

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

  return {
    userId: row.user_id,
    name: row.name,
    email: row.email,
    headline: row.headline ?? '',
    summary: row.summary ?? '',
    photoUrl: photoUrlFor(row.photo_path),
    city: row.city ?? '',
    cityId: row.city_id ?? null,
    linkedinUrl: row.linkedin_url ?? '',
    githubUrl: row.github_url ?? '',
    portfolioUrl: row.portfolio_url ?? '',
    isSeeking: row.is_seeking === null || row.is_seeking === undefined ? true : Boolean(row.is_seeking),
    completeness,
    updatedAt: toIso(row.updated_at)
  };
}

async function updateProfile(userId, patch) {
  const cityId = patch.city !== undefined ? await ensureCity(patch.city) : undefined;
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');

  const sets = [];
  const values = [];

  const fields = {
    headline: nullIfEmpty(patch.headline),
    summary: nullIfEmpty(patch.summary),
    linkedin_url: nullIfEmpty(patch.linkedinUrl),
    github_url: nullIfEmpty(patch.githubUrl),
    portfolio_url: nullIfEmpty(patch.portfolioUrl)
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

  if (!sets.length) return getProfile(userId);

  await pool.execute(
    'INSERT IGNORE INTO candidate_profiles (user_id, created_at, updated_at) VALUES (?, ?, ?)',
    [userId, timestamp, timestamp]
  );

  sets.push('updated_at = ?');
  values.push(timestamp);
  values.push(userId);

  await pool.execute(
    `UPDATE candidate_profiles SET ${sets.join(', ')} WHERE user_id = ?`,
    values
  );

  return getProfile(userId);
}

async function setPhoto(userId, photoPath) {
  const timestamp = new Date().toISOString().slice(0, 23).replace('T', ' ');
  await pool.execute(
    'INSERT IGNORE INTO candidate_profiles (user_id, created_at, updated_at) VALUES (?, ?, ?)',
    [userId, timestamp, timestamp]
  );
  await pool.execute(
    'UPDATE candidate_profiles SET photo_path = ?, updated_at = ? WHERE user_id = ?',
    [photoPath, timestamp, userId]
  );
  return getProfile(userId);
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

export const profileService = { getProfile, updateProfile, setPhoto, getPhotoMap };
