import { pool } from '../../db.js';
import { splitFullName } from '../../lib/names.js';

function toSqlDate(value) {
  return new Date(value).toISOString().slice(0, 23).replace('T', ' ');
}

function toIso(value) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toPublicUser(row) {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    name: row.name,
    isActive: row.is_active !== 0,
    emailVerified: Boolean(row.email_verified_at),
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

async function createWithPassword({ id, email, role, name, passwordHash, authProvider = 'password' }) {
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  const timestamp = toSqlDate(new Date().toISOString());
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    await connection.execute(
      `INSERT INTO users (id, email, role, name, password_hash, auth_provider, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, normalizedEmail, role, name, passwordHash, authProvider, timestamp, timestamp]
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
    "UPDATE users SET auth_provider = 'google', updated_at = ? WHERE id = ?",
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
  await pool.execute(
    'UPDATE users SET name = ?, updated_at = ? WHERE id = ?',
    [name, timestamp, id]
  );
  return findById(id);
}

async function deleteAccount(id) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute(
      "DELETE FROM job_postings WHERE employer_id = ? AND source = 'internal'",
      [id]
    );
    await connection.execute('DELETE FROM applications WHERE candidate_id = ?', [id]);
    await connection.execute('DELETE FROM cvs WHERE candidate_id = ?', [id]);
    await connection.execute('DELETE FROM users WHERE id = ?', [id]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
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

export const usersRepository = {
  createWithPassword,
  deleteAccount,
  findById,
  findByEmailWithPassword,
  linkGoogleAccount,
  markEmailVerified,
  updateName,
  updatePassword
};
