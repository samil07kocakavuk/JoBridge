import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../../db.js';
import { toIso, toSqlDate } from '../../lib/formatters.js';
import { splitFullName } from '../../lib/names.js';
import { isPathInsideRoot } from '../../lib/validators.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(here, '../../..');
const PROFILE_UPLOAD_DIR = path.resolve(serverRoot, 'uploads/profile');
const CV_UPLOAD_DIR = path.resolve(serverRoot, 'uploads/cv');
const COMPANY_UPLOAD_DIR = path.resolve(serverRoot, 'uploads/company');

function parseJsonObject(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return { ...raw };
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

async function removeUploadFile(filePath, expectedRoot) {
  if (!filePath) return;
  const abs = path.isAbsolute(filePath)
    ? path.resolve(filePath)
    : path.resolve(serverRoot, filePath);
  if (!isPathInsideRoot(abs, expectedRoot)) return;
  await fs.promises.unlink(abs).catch(() => {});
}

function toPublicUser(row) {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    name: row.name,
    isActive: row.is_active !== 0,
    isAcademic: Boolean(row.is_academic),
    emailVerified: Boolean(row.email_verified_at),
    legalAcceptedAt: toIso(row.legal_accepted_at),
    marketingOptIn: Boolean(row.marketing_opt_in),
    marketingOptInAt: toIso(row.marketing_opt_in_at),
    authProvider: row.auth_provider || 'password',
    hasPassword: Boolean(row.password_hash),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

async function findById(id) {
  const [rows] = await pool.execute('SELECT * FROM users WHERE id = ? LIMIT 1', [id]);
  return rows[0] ? toPublicUser(rows[0]) : null;
}

async function findByEmailWithPassword(email) {
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  if (!normalizedEmail) return null;
  const [rows] = await pool.execute(
    'SELECT * FROM users WHERE email = ? LIMIT 1',
    [normalizedEmail]
  );
  if (!rows[0]) return null;

  return {
    ...toPublicUser(rows[0]),
    passwordHash: rows[0].password_hash
  };
}

async function createWithPassword({
  id,
  email,
  role,
  name,
  passwordHash,
  authProvider = 'password',
  legalAcceptedAt = null,
  marketingOptIn = false,
  marketingOptInAt = null
}) {
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  const timestamp = toSqlDate(new Date().toISOString());
  const legalSql = legalAcceptedAt ? toSqlDate(legalAcceptedAt) : null;
  const mktFlag = marketingOptIn ? 1 : 0;
  const mktSql = marketingOptIn && marketingOptInAt ? toSqlDate(marketingOptInAt) : null;
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    await connection.execute(
      `INSERT INTO users
         (id, email, role, name, password_hash, auth_provider, legal_accepted_at, marketing_opt_in, marketing_opt_in_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, normalizedEmail, role, name, passwordHash, authProvider, legalSql, mktFlag, mktSql, timestamp, timestamp]
    );

    if (role === 'candidate') {
      const { firstName, additionalName, lastName } = splitFullName(name);
      const initialPrivacy = JSON.stringify({ nameParts: { firstName, lastName } });
      await connection.execute(
        `INSERT INTO candidate_profiles
           (user_id, additional_name, headline, summary, city_id, privacy_settings, created_at, updated_at)
         VALUES (?, ?, NULL, NULL, NULL, ?, ?, ?)`,
        [id, additionalName || null, initialPrivacy, timestamp, timestamp]
      );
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

async function linkGoogleAccount(id) {
  const timestamp = toSqlDate(new Date().toISOString());
  await pool.execute(
    "UPDATE users SET auth_provider = CASE WHEN password_hash IS NULL THEN 'google' ELSE auth_provider END, updated_at = ? WHERE id = ?",
    [timestamp, id]
  );
  return findById(id);
}

async function updatePassword(id, passwordHash) {
  const timestamp = toSqlDate(new Date().toISOString());
  await pool.execute(
    'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?',
    [passwordHash, timestamp, id]
  );
  return findById(id);
}

async function updateName(id, name) {
  const timestamp = toSqlDate(new Date().toISOString());
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    const [userRows] = await connection.execute(
      'SELECT role FROM users WHERE id = ? LIMIT 1 FOR UPDATE',
      [id]
    );
    if (!userRows[0]) {
      await connection.rollback();
      return null;
    }

    await connection.execute(
      'UPDATE users SET name = ?, updated_at = ? WHERE id = ?',
      [name, timestamp, id]
    );

    if (userRows[0].role === 'candidate') {
      const { firstName, additionalName, lastName } = splitFullName(name);
      const [profileRows] = await connection.execute(
        'SELECT privacy_settings FROM candidate_profiles WHERE user_id = ? LIMIT 1 FOR UPDATE',
        [id]
      );
      if (profileRows[0]) {
        const nextPrivacy = parseJsonObject(profileRows[0].privacy_settings);
        nextPrivacy.nameParts = { firstName, lastName };
        await connection.execute(
          'UPDATE candidate_profiles SET additional_name = ?, privacy_settings = ?, updated_at = ? WHERE user_id = ?',
          [additionalName || null, JSON.stringify(nextPrivacy), timestamp, id]
        );
      } else {
        await connection.execute(
          `INSERT INTO candidate_profiles
             (user_id, additional_name, headline, summary, city_id, privacy_settings, created_at, updated_at)
           VALUES (?, ?, NULL, NULL, NULL, ?, ?, ?)`,
          [id, additionalName || null, JSON.stringify({ nameParts: { firstName, lastName } }), timestamp, timestamp]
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

  return findById(id);
}

async function deleteAccount(id) {
  const connection = await pool.getConnection();
  const filesToDelete = [];

  try {
    await connection.beginTransaction();

    const [profileRows] = await connection.execute(
      'SELECT photo_path, photo_original_path FROM candidate_profiles WHERE user_id = ?',
      [id]
    );
    const [cvRows] = await connection.execute(
      'SELECT file_path FROM cvs WHERE candidate_id = ? AND file_path IS NOT NULL',
      [id]
    );
    const [companyRows] = await connection.execute(
      'SELECT id, logo_path FROM companies WHERE owner_user_id = ?',
      [id]
    );

    await connection.execute(
      "DELETE FROM job_postings WHERE employer_id = ? AND source = 'internal'",
      [id]
    );
    await connection.execute('DELETE FROM applications WHERE candidate_id = ?', [id]);
    await connection.execute('DELETE FROM cvs WHERE candidate_id = ?', [id]);

    const nowSql = toSqlDate(new Date().toISOString());
    for (const company of companyRows) {
      const [refRows] = await connection.execute(
        'SELECT COUNT(*) AS cnt FROM job_postings WHERE company_id = ?',
        [company.id]
      );
      if (Number(refRows[0]?.cnt ?? 0) === 0) {
        await connection.execute('DELETE FROM companies WHERE id = ?', [company.id]);
      } else {
        await connection.execute(
          'UPDATE companies SET owner_user_id = NULL, logo_path = NULL, updated_at = ? WHERE id = ?',
          [nowSql, company.id]
        );
      }
      if (company.logo_path) {
        filesToDelete.push({ path: company.logo_path, root: COMPANY_UPLOAD_DIR });
      }
    }

    for (const row of profileRows) {
      if (row.photo_path) filesToDelete.push({ path: row.photo_path, root: PROFILE_UPLOAD_DIR });
      if (row.photo_original_path) {
        filesToDelete.push({ path: row.photo_original_path, root: PROFILE_UPLOAD_DIR });
      }
    }
    for (const row of cvRows) {
      if (row.file_path) filesToDelete.push({ path: row.file_path, root: CV_UPLOAD_DIR });
    }

    await connection.execute('DELETE FROM users WHERE id = ?', [id]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  for (const item of filesToDelete) {
    await removeUploadFile(item.path, item.root);
  }
}

async function markEmailVerified(id) {
  const timestamp = toSqlDate(new Date().toISOString());
  await pool.execute(
    'UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?), updated_at = ? WHERE id = ?',
    [timestamp, timestamp, id]
  );
  return findById(id);
}

async function updateAcademicMode(id, isAcademic) {
  const timestamp = toSqlDate(new Date().toISOString());
  const [result] = await pool.execute(
    'UPDATE users SET is_academic = ?, updated_at = ? WHERE id = ?',
    [isAcademic ? 1 : 0, timestamp, id]
  );
  if (!result.affectedRows) return null;
  return findById(id);
}

export const usersRepository = {
  createWithPassword,
  deleteAccount,
  findById,
  findByEmailWithPassword,
  linkGoogleAccount,
  markEmailVerified,
  updateAcademicMode,
  updateName,
  updatePassword
};
