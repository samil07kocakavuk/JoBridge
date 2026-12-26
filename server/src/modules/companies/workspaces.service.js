import crypto from 'node:crypto';
import { config } from '../../config.js';
import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { toSqlDate } from '../../lib/formatters.js';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const COMPANY_ROLE_LABELS = {
  owner: 'Sahip',
  admin: 'Yönetici',
  member: 'Üye'
};

function isMissingTableError(error) {
  return error?.code === 'ER_NO_SUCH_TABLE';
}

export async function listUserCompanies(userId) {
  if (!userId || config.db.driver === 'memory') return [];
  try {
    const [rows] = await pool.execute(
      `SELECT c.id AS company_id, c.name AS company_name, c.logo_path, cm.role, cm.status
       FROM company_members cm
       JOIN companies c ON c.id = cm.company_id
       WHERE cm.user_id = ? AND cm.status = 'active'
       ORDER BY FIELD(cm.role, 'owner', 'admin', 'member'), c.name ASC`,
      [userId]
    );
    const seen = new Set(rows.map((row) => row.company_id));
    const list = rows.map((row) => ({
      companyId: row.company_id,
      name: row.company_name || 'Kurum',
      role: row.role,
      roleLabel: COMPANY_ROLE_LABELS[row.role] || 'Üye',
      status: row.status
    }));

    const [ownedRows] = await pool.execute(
      'SELECT id, name FROM companies WHERE owner_user_id = ? ORDER BY name ASC',
      [userId]
    );
    for (const row of ownedRows) {
      if (seen.has(row.id)) continue;
      list.push({
        companyId: row.id,
        name: row.name || 'Kurum',
        role: 'owner',
        roleLabel: COMPANY_ROLE_LABELS.owner,
        status: 'active'
      });
    }
    return list;
  } catch (error) {
    if (isMissingTableError(error)) {
      const [ownedRows] = await pool.execute(
        'SELECT id, name FROM companies WHERE owner_user_id = ? ORDER BY name ASC',
        [userId]
      );
      return ownedRows.map((row) => ({
        companyId: row.id,
        name: row.name || 'Kurum',
        role: 'owner',
        roleLabel: COMPANY_ROLE_LABELS.owner,
        status: 'active'
      }));
    }
    console.warn('[workspaces] listUserCompanies failed:', error?.code || error?.message || error);
    return [];
  }
}

export async function getActiveMembership(userId, companyId) {
  if (!userId || !companyId || config.db.driver === 'memory') return null;
  try {
    const [rows] = await pool.execute(
      `SELECT c.id AS company_id, c.name AS company_name, cm.role, cm.status
       FROM company_members cm
       JOIN companies c ON c.id = cm.company_id
       WHERE cm.user_id = ? AND cm.company_id = ?
       LIMIT 1`,
      [userId, companyId]
    );
    if (rows[0]) {
      if (rows[0].status !== 'active') return null;
      return {
        companyId: rows[0].company_id,
        name: rows[0].company_name || 'Kurum',
        role: rows[0].role,
        roleLabel: COMPANY_ROLE_LABELS[rows[0].role] || 'Üye',
        status: 'active'
      };
    }
    const [ownedRows] = await pool.execute(
      'SELECT id, name FROM companies WHERE id = ? AND owner_user_id = ? LIMIT 1',
      [companyId, userId]
    );
    if (!ownedRows[0]) return null;
    return {
      companyId: ownedRows[0].id,
      name: ownedRows[0].name || 'Kurum',
      role: 'owner',
      roleLabel: COMPANY_ROLE_LABELS.owner,
      status: 'active'
    };
  } catch (error) {
    if (isMissingTableError(error)) {
      const [ownedRows] = await pool.execute(
        'SELECT id, name FROM companies WHERE id = ? AND owner_user_id = ? LIMIT 1',
        [companyId, userId]
      );
      if (!ownedRows[0]) return null;
      return {
        companyId: ownedRows[0].id,
        name: ownedRows[0].name || 'Kurum',
        role: 'owner',
        roleLabel: COMPANY_ROLE_LABELS.owner,
        status: 'active'
      };
    }
    console.warn('[workspaces] getActiveMembership failed:', error?.code || error?.message || error);
    return null;
  }
}

export async function createCompanyWorkspace(userId, { name }) {
  const cleanName = String(name ?? '').trim().slice(0, 180);
  if (cleanName.length < 2) {
    throw new AppError('COMPANY_NAME_INVALID', 'Kurum adı en az 2 karakter olmalı', 422);
  }
  const memberId = crypto.randomUUID();
  const now = toSqlDate(new Date());
  let companyId;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [insertRes] = await connection.execute(
      `INSERT INTO companies (owner_user_id, name, created_at, updated_at)
       VALUES (?, ?, ?, ?)`,
      [userId, cleanName, now, now]
    );
    companyId = insertRes.insertId;
    await connection.execute(
      `INSERT INTO company_members (id, company_id, user_id, role, status, created_at, updated_at)
       VALUES (?, ?, ?, 'owner', 'active', ?, ?)`,
      [memberId, companyId, userId, now, now]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  return {
    companyId,
    name: cleanName,
    role: 'owner',
    roleLabel: COMPANY_ROLE_LABELS.owner,
    status: 'active'
  };
}

export async function listCompanyMembers(actorUserId, companyId) {
  const membership = await getActiveMembership(actorUserId, companyId);
  if (!membership) {
    throw new AppError('WORKSPACE_FORBIDDEN', 'Bu kurumun üyelerini görme yetkin yok', 403);
  }
  const [rows] = await pool.execute(
    `SELECT cm.user_id, cm.role, cm.status, cm.created_at, u.name, u.email
     FROM company_members cm
     JOIN users u ON u.id = cm.user_id
     WHERE cm.company_id = ? AND cm.status = 'active'
     ORDER BY FIELD(cm.role, 'owner', 'admin', 'member'), u.name ASC`,
    [companyId]
  );
  return rows.map((row) => ({
    userId: row.user_id,
    name: row.name,
    email: row.email,
    role: row.role,
    roleLabel: COMPANY_ROLE_LABELS[row.role] || 'Üye',
    status: row.status
  }));
}

export async function createCompanyInvite(actorUserId, companyId, { email, role = 'member' }) {
  const membership = await getActiveMembership(actorUserId, companyId);
  if (!membership || !['owner', 'admin'].includes(membership.role)) {
    throw new AppError('WORKSPACE_FORBIDDEN', 'Davet oluşturmak için kurum sahibi veya yöneticisi olmalısın', 403);
  }
  const normalizedEmail = String(email ?? '').trim().toLowerCase();
  if (!normalizedEmail.includes('@')) {
    throw new AppError('EMAIL_INVALID', 'Geçerli bir e-posta adresi gir', 422);
  }
  const safeRole = role === 'admin' ? 'admin' : 'member';
  const id = crypto.randomUUID();
  const token = crypto.randomBytes(16).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);

  await pool.execute(
    `INSERT INTO company_invites (id, company_id, email, role, token, invited_by, status, expires_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
    [id, companyId, normalizedEmail, safeRole, token, actorUserId, toSqlDate(expiresAt), toSqlDate(now), toSqlDate(now)]
  );

  return {
    id,
    companyId,
    companyName: membership.name,
    email: normalizedEmail,
    role: safeRole,
    roleLabel: COMPANY_ROLE_LABELS[safeRole],
    token,
    expiresAt: expiresAt.toISOString()
  };
}

export async function acceptCompanyInvite(userId, userEmail, token) {
  const cleanToken = String(token ?? '').trim();
  if (!cleanToken) {
    throw new AppError('INVITE_REQUIRED', 'Davet kodu gerekli', 422);
  }
  const [rows] = await pool.execute(
    `SELECT ci.*, c.name AS company_name
     FROM company_invites ci
     JOIN companies c ON c.id = ci.company_id
     WHERE ci.token = ?
     LIMIT 1`,
    [cleanToken]
  );
  const invite = rows[0];
  if (!invite) {
    throw new AppError('INVITE_NOT_FOUND', 'Davet kodu bulunamadı', 404);
  }
  if (invite.status !== 'pending') {
    throw new AppError('INVITE_USED', 'Bu davet kodu daha önce kullanılmış veya iptal edilmiş', 409);
  }
  if (new Date(invite.expires_at) <= new Date()) {
    throw new AppError('INVITE_EXPIRED', 'Bu davet kodunun süresi dolmuş', 410);
  }
  if (invite.email && userEmail && invite.email.toLowerCase() !== String(userEmail).toLowerCase()) {
    throw new AppError('INVITE_EMAIL_MISMATCH', 'Bu davet farklı bir e-posta adresine gönderilmiş', 403);
  }

  const now = toSqlDate(new Date());
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.execute(
      `INSERT INTO company_members (id, company_id, user_id, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'active', ?, ?)
       ON DUPLICATE KEY UPDATE role = VALUES(role), status = 'active', updated_at = VALUES(updated_at)`,
      [crypto.randomUUID(), invite.company_id, userId, invite.role, now, now]
    );
    await connection.execute(
      "UPDATE company_invites SET status = 'accepted', updated_at = ? WHERE id = ?",
      [now, invite.id]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  return {
    companyId: invite.company_id,
    name: invite.company_name || 'Kurum',
    role: invite.role,
    roleLabel: COMPANY_ROLE_LABELS[invite.role] || 'Üye',
    status: 'active'
  };
}

export async function revokeCompanyMember(actorUserId, companyId, targetUserId) {
  const actor = await getActiveMembership(actorUserId, companyId);
  if (!actor || actor.role !== 'owner') {
    throw new AppError('WORKSPACE_FORBIDDEN', 'Üye yetkisini kaldırmak için kurum sahibi olmalısın', 403);
  }
  if (actorUserId === targetUserId) {
    throw new AppError('WORKSPACE_SELF_REVOKE', 'Kurum sahibi kendi erişimini kaldıramaz', 409);
  }
  const [result] = await pool.execute(
    "UPDATE company_members SET status = 'revoked', updated_at = ? WHERE company_id = ? AND user_id = ?",
    [toSqlDate(new Date()), companyId, targetUserId]
  );
  if (!result.affectedRows) {
    throw new AppError('MEMBER_NOT_FOUND', 'Üye bulunamadı', 404);
  }
  return { companyId, userId: targetUserId, status: 'revoked' };
}
