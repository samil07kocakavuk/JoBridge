import crypto from 'node:crypto';
import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { publishToUser } from '../../realtime/event-bus.js';

function toSqlDate(value) {
  return new Date(value).toISOString().slice(0, 23).replace('T', ' ');
}

function toIso(value) {
  return value ? (value instanceof Date ? value.toISOString() : new Date(value).toISOString()) : null;
}

function rowToNotification(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link,
    readAt: toIso(row.read_at),
    createdAt: toIso(row.created_at)
  };
}

export async function createNotification({ userId, type, title, body = null, link = null }) {
  if (!userId) return null;
  const id = crypto.randomUUID();
  const timestamp = toSqlDate(new Date());
  await pool.execute(
    `INSERT INTO notifications (id, user_id, type, title, body, link, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, userId, type, title, body, link, timestamp]
  );

  publishToUser(userId, 'notification.created', {
    id,
    type,
    title,
    body,
    link,
    createdAt: timestamp.replace(' ', 'T') + 'Z'
  });
  return { id };
}

export async function listNotifications(userId, { unreadOnly = false } = {}) {
  const where = ['user_id = ?'];
  if (unreadOnly) where.push('read_at IS NULL');
  const [rows] = await pool.execute(
    `SELECT * FROM notifications
     WHERE ${where.join(' AND ')}
     ORDER BY created_at DESC
     LIMIT 100`,
    [userId]
  );
  return rows.map(rowToNotification);
}

export async function unreadNotificationCount(userId) {
  const [rows] = await pool.execute(
    'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND read_at IS NULL',
    [userId]
  );
  return Number(rows[0]?.count ?? 0);
}

export async function markNotificationRead(userId, id) {
  const [result] = await pool.execute(
    'UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?',
    [toSqlDate(new Date()), id, userId]
  );
  if (!result.affectedRows) {
    throw new AppError('NOTIFICATION_NOT_FOUND', 'Bildirim bulunamadı', 404);
  }
  return { id, read: true };
}

export async function markAllNotificationsRead(userId) {
  const [result] = await pool.execute(
    'UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE user_id = ? AND read_at IS NULL',
    [toSqlDate(new Date()), userId]
  );
  return { updated: result.affectedRows };
}

export async function clearNotifications(userId) {
  const [result] = await pool.execute(
    'DELETE FROM notifications WHERE user_id = ?',
    [userId]
  );
  return { deleted: result.affectedRows };
}
