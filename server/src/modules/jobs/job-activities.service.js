import { pool } from '../../db.js';
import { profileService } from '../profile/profile.service.js';
import { buildAtsCvFromProfile } from '../cv/cv.profile-sync.js';
import { computeMatch } from '../matching/matching.service.js';
import { skillKey } from '../../lib/skills.js';
import * as jobsService from './jobs.service.js';

function nowSql() {
  return new Date().toISOString().slice(0, 23).replace('T', ' ');
}

function toIso(value) {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export async function listActivities(userId) {
  const [rows] = await pool.execute(
    `SELECT job_id, is_saved, viewed_at, cv_generated_at, updated_at
     FROM candidate_job_activities
     WHERE user_id = ?
     ORDER BY updated_at DESC`,
    [userId]
  );

  const activities = rows.map((row) => ({
    jobId: row.job_id,
    isSaved: Boolean(row.is_saved),
    viewedAt: toIso(row.viewed_at),
    cvGeneratedAt: toIso(row.cv_generated_at),
    updatedAt: toIso(row.updated_at)
  }));

  return {
    viewedJobIds: activities.filter((a) => a.viewedAt).map((a) => a.jobId),
    savedJobIds: activities.filter((a) => a.isSaved).map((a) => a.jobId),
    cvGeneratedJobIds: activities.filter((a) => a.cvGeneratedAt).map((a) => a.jobId),
    activities
  };
}

export async function recordView(userId, jobId) {
  await jobsService.getJob(jobId);
  const ts = nowSql();
  await pool.execute(
    `INSERT INTO candidate_job_activities (user_id, job_id, is_saved, viewed_at, updated_at)
     VALUES (?, ?, 0, ?, ?)
     ON DUPLICATE KEY UPDATE
       viewed_at = COALESCE(viewed_at, VALUES(viewed_at)),
       updated_at = VALUES(updated_at)`,
    [userId, jobId, ts, ts]
  );
  return listActivities(userId);
}

export async function setSaved(userId, jobId, isSaved) {
  await jobsService.getJob(jobId);
  const ts = nowSql();
  await pool.execute(
    `INSERT INTO candidate_job_activities (user_id, job_id, is_saved, updated_at)
     VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       is_saved = VALUES(is_saved),
       updated_at = VALUES(updated_at)`,
    [userId, jobId, isSaved ? 1 : 0, ts]
  );
  return listActivities(userId);
}

export async function recordCvGenerated(userId, jobId) {
  const ts = nowSql();
  await pool.execute(
    `INSERT INTO candidate_job_activities (user_id, job_id, is_saved, cv_generated_at, updated_at)
     VALUES (?, ?, 1, ?, ?)
     ON DUPLICATE KEY UPDATE
       is_saved = 1,
       cv_generated_at = VALUES(cv_generated_at),
       updated_at = VALUES(updated_at)`,
    [userId, jobId, ts, ts]
  );
}

export async function recordCvGeneratedOnApply(userId, jobId) {
  const ts = nowSql();
  await pool.execute(
    `INSERT INTO candidate_job_activities (user_id, job_id, is_saved, cv_generated_at, updated_at)
     VALUES (?, ?, 0, ?, ?)
     ON DUPLICATE KEY UPDATE
       cv_generated_at = VALUES(cv_generated_at),
       updated_at = VALUES(updated_at)`,
    [userId, jobId, ts, ts]
  );
}

export async function buildTailoredAtsCv(userId, jobId, overrides = {}) {
  const [profile, job] = await Promise.all([
    profileService.getProfile(userId),
    jobsService.getJob(jobId)
  ]);

  const base = buildAtsCvFromProfile(profile || {});
  const match = computeMatch(
    {
      title: base.title,
      headline: overrides.headline ?? base.headline,
      summary: overrides.summary ?? base.summary,
      skills: Array.isArray(overrides.skills) ? overrides.skills : base.skills,
      experiences: base.experiences,
      projects: base.projects,
      education: base.education
    },
    job
  );

  const matchedSet = new Set((match.matchedSkills ?? []).map(skillKey));
  const rawSkills = Array.isArray(overrides.skills) ? overrides.skills : base.skills;
  const prioritizedSkills = [
    ...rawSkills.filter((s) => matchedSet.has(skillKey(s))),
    ...rawSkills.filter((s) => !matchedSet.has(skillKey(s)))
  ];

  const atsCv = {
    ...base,
    title: `${base.name} — ${job.title} (${job.company})`,
    headline: (overrides.headline ?? base.headline) || job.title,
    summary: overrides.summary ?? base.summary,
    skills: prioritizedSkills
  };

  await recordCvGenerated(userId, jobId);

  return {
    atsCv,
    match,
    job: {
      id: job.id,
      title: job.title,
      company: job.company
    }
  };
}
