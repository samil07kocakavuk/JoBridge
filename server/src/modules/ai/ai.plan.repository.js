import crypto from 'node:crypto';
import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';

const PLAN_TTL_MS = 15 * 60 * 1000;

function toSqlDate(value) {
  return new Date(value).toISOString().slice(0, 23).replace('T', ' ');
}

function toIso(value) {
  return value ? (value instanceof Date ? value.toISOString() : new Date(value).toISOString()) : null;
}

function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function rowToPlan(row) {
  return {
    id: row.id,
    userId: row.user_id,
    status: row.status,
    steps: parseJson(row.steps, []),
    result: parseJson(row.result, null),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    expiresAt: toIso(row.expires_at)
  };
}

export async function createPlan(userId, steps) {
  const id = crypto.randomUUID();
  const now = new Date();
  const expires = new Date(now.getTime() + PLAN_TTL_MS);
  await pool.execute(
    `INSERT INTO ai_plans (id, user_id, status, steps, created_at, updated_at, expires_at)
     VALUES (?, ?, 'pending', ?, ?, ?, ?)`,
    [id, userId, JSON.stringify(steps), toSqlDate(now), toSqlDate(now), toSqlDate(expires)]
  );
  return { id, steps, expiresAt: expires.toISOString() };
}

export async function getPlan(userId, planId) {
  const [rows] = await pool.execute(
    'SELECT * FROM ai_plans WHERE id = ? AND user_id = ? LIMIT 1',
    [planId, userId]
  );
  if (!rows[0]) {
    throw new AppError('AI_PLAN_NOT_FOUND', 'Plan bulunamadı veya size ait değil', 404);
  }
  return rowToPlan(rows[0]);
}

export async function updatePlanSteps(userId, planId, steps) {
  const now = new Date();
  const [result] = await pool.execute(
    `UPDATE ai_plans
     SET steps = ?, updated_at = ?
     WHERE id = ? AND user_id = ? AND status = 'pending' AND expires_at > ?`,
    [JSON.stringify(steps), toSqlDate(now), planId, userId, toSqlDate(now)]
  );
  if (!result.affectedRows) {
    throw new AppError('AI_PLAN_NOT_EDITABLE', 'Plan düzenlenemiyor; süresi dolmuş veya işlenmiş olabilir', 409);
  }
  return { id: planId, steps };
}

export async function cancelPlan(userId, planId) {
  const [result] = await pool.execute(
    `UPDATE ai_plans
     SET status = 'cancelled', updated_at = ?
     WHERE id = ? AND user_id = ? AND status = 'pending'`,
    [toSqlDate(new Date()), planId, userId]
  );
  if (!result.affectedRows) {
    throw new AppError('AI_PLAN_NOT_CANCELLABLE', 'Plan iptal edilemiyor; süresi dolmuş veya işlenmiş olabilir', 409);
  }
  return { id: planId, status: 'cancelled' };
}

export async function claimPlan(userId, planId) {
  const [rows] = await pool.execute(
    'SELECT * FROM ai_plans WHERE id = ? AND user_id = ? LIMIT 1',
    [planId, userId]
  );
  const row = rows[0];
  if (!row) {
    throw new AppError('AI_PLAN_NOT_FOUND', 'Plan bulunamadı veya size ait değil', 404);
  }
  const plan = rowToPlan(row);
  if (plan.status === 'completed') {
    return { plan, replay: true };
  }
  if (plan.status === 'cancelled') {
    throw new AppError('AI_PLAN_CANCELLED', 'Plan iptal edilmiş', 409);
  }
  if (plan.status !== 'pending') {
    throw new AppError('AI_PLAN_BUSY', 'Plan şu anda işleniyor veya daha önce tamamlandı', 409);
  }
  if (plan.expiresAt && new Date(plan.expiresAt) <= new Date()) {
    throw new AppError('AI_PLAN_EXPIRED', 'Planın onay süresi doldu; yeniden plan oluşturun', 410);
  }

  const [result] = await pool.execute(
    "UPDATE ai_plans SET status = 'executing', updated_at = ? WHERE id = ? AND user_id = ? AND status = 'pending'",
    [toSqlDate(new Date()), planId, userId]
  );
  if (!result.affectedRows) {
    const [latestRows] = await pool.execute(
      'SELECT * FROM ai_plans WHERE id = ? AND user_id = ? LIMIT 1',
      [planId, userId]
    );
    if (latestRows[0]?.status === 'completed') {
      return { plan: rowToPlan(latestRows[0]), replay: true };
    }
    throw new AppError('AI_PLAN_BUSY', 'Plan şu anda işleniyor', 409);
  }
  return { plan, replay: false };
}

export async function completePlan(userId, planId, payload) {
  await pool.execute(
    `UPDATE ai_plans
     SET status = 'completed', result = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
    [JSON.stringify(payload), toSqlDate(new Date()), planId, userId]
  );
}

export async function failPlan(userId, planId, error) {
  await pool.execute(
    `UPDATE ai_plans
     SET status = 'failed', result = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
    [JSON.stringify(error), toSqlDate(new Date()), planId, userId]
  );
}
