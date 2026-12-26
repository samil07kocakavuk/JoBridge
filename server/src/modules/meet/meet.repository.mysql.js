import { pool } from '../../db.js';
import { parseJson, toIso, toSqlDate } from '../../lib/formatters.js';
import { decryptToken, encryptToken } from '../../lib/token-cipher.js';

function rowToInterview(row) {
  return {
    id: row.id,
    applicationId: row.application_id,
    employerId: row.employer_id,
    title: row.title,
    description: row.description,
    startAt: toIso(row.start_at),
    endAt: toIso(row.end_at),
    meetLink: row.meet_link,
    eventId: row.calendar_event_id,
    htmlLink: row.html_link,
    organizer: row.organizer_email,
    attendees: parseJson(row.attendees, []),
    status: row.status,
    joinStatus: row.join_status || 'approved',
    candidateJoinedAt: toIso(row.candidate_joined_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at)
  };
}

export const meetRepository = {
  async getUserToken(userId) {
    if (!userId) return null;
    const [rows] = await pool.execute(
      'SELECT * FROM user_google_tokens WHERE user_id = ? LIMIT 1',
      [userId]
    );
    const row = rows[0];
    if (!row) return null;
    return {
      userId: row.user_id,
      organizer: row.google_email,
      refresh_token: decryptToken(row.refresh_token),
      access_token: decryptToken(row.access_token),
      expiry_date: row.expiry_date ? Number(row.expiry_date) : undefined,
      scope: row.scope,
      token_type: row.token_type,
      createdAt: toIso(row.created_at),
      updatedAt: toIso(row.updated_at)
    };
  },

  async saveUserToken(userId, data) {
    if (!userId) throw new Error('userId is required to store Google OAuth token');
    const nowSql = toSqlDate(new Date().toISOString());
    await pool.execute(
      `INSERT INTO user_google_tokens (
        user_id, google_email, refresh_token, access_token, expiry_date,
        scope, token_type, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        google_email = COALESCE(VALUES(google_email), google_email),
        refresh_token = VALUES(refresh_token),
        access_token = VALUES(access_token),
        expiry_date = VALUES(expiry_date),
        scope = COALESCE(VALUES(scope), scope),
        token_type = COALESCE(VALUES(token_type), token_type),
        updated_at = VALUES(updated_at)`,
      [
        userId,
        data.organizer ?? null,
        encryptToken(data.refresh_token),
        data.access_token == null ? null : encryptToken(data.access_token),
        data.expiry_date ?? null,
        data.scope ?? null,
        data.token_type ?? 'Bearer',
        nowSql,
        nowSql
      ]
    );
    return this.getUserToken(userId);
  },

  async deleteUserToken(userId) {
    if (!userId) return;
    await pool.execute('DELETE FROM user_google_tokens WHERE user_id = ?', [userId]);
  },

  async upsertInterview(interview) {
    const nowIso = new Date().toISOString();
    const createdSql = toSqlDate(interview.createdAt ?? nowIso);
    const updatedSql = toSqlDate(interview.updatedAt ?? nowIso);

    await pool.execute(
      `INSERT INTO interviews (
        id, application_id, employer_id, title, description,
        start_at, end_at, meet_link, calendar_event_id, html_link,
        organizer_email, attendees, status, join_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        employer_id = VALUES(employer_id),
        title = VALUES(title),
        description = VALUES(description),
        start_at = VALUES(start_at),
        end_at = VALUES(end_at),
        meet_link = VALUES(meet_link),
        calendar_event_id = VALUES(calendar_event_id),
        html_link = VALUES(html_link),
        organizer_email = VALUES(organizer_email),
        attendees = VALUES(attendees),
        status = VALUES(status),
        join_status = VALUES(join_status),
        updated_at = VALUES(updated_at)`,
      [
        interview.id,
        interview.applicationId ?? null,
        interview.employerId ?? null,
        interview.title,
        interview.description ?? null,
        toSqlDate(interview.startAt),
        toSqlDate(interview.endAt),
        interview.meetLink,
        interview.eventId,
        interview.htmlLink ?? null,
        interview.organizer ?? null,
        JSON.stringify(interview.attendees ?? []),
        interview.status ?? 'scheduled',
        interview.joinStatus ?? 'pending',
        createdSql,
        updatedSql
      ]
    );

    if (interview.applicationId) {
      return this.findInterviewByApplicationId(interview.applicationId);
    }

    const [rows] = await pool.execute('SELECT * FROM interviews WHERE id = ? LIMIT 1', [
      interview.id
    ]);
    return rows[0] ? rowToInterview(rows[0]) : null;
  },

  async updateJoinStatus(id, employerId, joinStatus) {
    const [result] = await pool.execute(
      `UPDATE interviews
       SET join_status = ?, updated_at = ?
       WHERE id = ? AND (? IS NULL OR employer_id = ?)`,
      [joinStatus, toSqlDate(new Date()), id, employerId, employerId]
    );
    if (!result.affectedRows) return null;
    const [rows] = await pool.execute('SELECT * FROM interviews WHERE id = ? LIMIT 1', [id]);
    return rows[0] ? rowToInterview(rows[0]) : null;
  },

  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM interviews WHERE id = ? LIMIT 1', [id]);
    return rows[0] ? rowToInterview(rows[0]) : null;
  },

  async updateInterview(id, patch) {
    const current = await this.findById(id);
    if (!current) return null;
    return this.upsertInterview({
      ...current,
      ...patch,
      id: current.id,
      applicationId: current.applicationId,
      employerId: current.employerId,
      createdAt: current.createdAt,
      updatedAt: new Date().toISOString()
    });
  },

  async findInterviewByApplicationId(applicationId) {
    const [rows] = await pool.execute(
      'SELECT * FROM interviews WHERE application_id = ? LIMIT 1',
      [applicationId]
    );
    return rows[0] ? rowToInterview(rows[0]) : null;
  },

  async findInterviewsByApplicationIds(applicationIds) {
    const map = new Map();
    if (!applicationIds?.length) return map;
    const placeholders = applicationIds.map(() => '?').join(', ');
    const [rows] = await pool.execute(
      `SELECT * FROM interviews WHERE application_id IN (${placeholders})`,
      applicationIds
    );
    for (const row of rows) {
      const item = rowToInterview(row);
      if (item.applicationId) {
        map.set(item.applicationId, item);
      }
    }
    return map;
  },

  async listInterviewsByEmployer(employerId) {
    const [rows] = employerId
      ? await pool.execute(
          'SELECT * FROM interviews WHERE employer_id = ? ORDER BY start_at DESC LIMIT 50',
          [employerId]
        )
      : await pool.execute('SELECT * FROM interviews ORDER BY start_at DESC LIMIT 50');
    return rows.map(rowToInterview);
  },

  async markCandidateJoined(id) {
    const ts = toSqlDate(new Date());
    await pool.execute(
      `UPDATE interviews
       SET candidate_joined_at = COALESCE(candidate_joined_at, ?), updated_at = ?
       WHERE id = ?`,
      [ts, ts, id]
    );
    return this.findById(id);
  },

  async deleteInterview(id, employerId) {
    const [result] = await pool.execute(
      'DELETE FROM interviews WHERE id = ? AND (? IS NULL OR employer_id = ?)',
      [id, employerId, employerId]
    );
    return Boolean(result.affectedRows);
  }
};
