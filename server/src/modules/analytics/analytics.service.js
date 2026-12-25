import { pool } from '../../db.js';

const VIRTUAL_WORK_MODE_LABELS = new Set([
  'evden calismak',
  'evden calisma',
  'uzaktan',
  'uzaktan calisma',
  'uzaktan calismak',
  'remote',
  'hibrit',
  'hybrid',
  'is yerinde',
  'on-site',
  'onsite'
]);

function isVirtualWorkModeCity(city) {
  const normalized = String(city ?? '')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i')
    .replace(/\s+/g, ' ')
    .trim();
  return !normalized || VIRTUAL_WORK_MODE_LABELS.has(normalized);
}

function number(value) {
  return Number(value ?? 0);
}

export async function analyticsOverview(user) {
  const employerFilter = user.role === 'employer' ? 'WHERE employer_id = ?' : '';
  const employerParams = user.role === 'employer' ? [user.sub] : [];

  const [citySkillRows] = await pool.query(
    `SELECT city, skill, demand
     FROM vw_city_skill_demand
     ORDER BY demand DESC, city ASC, skill ASC
     LIMIT 100`
  );

  const [topSkillRows] = await pool.query(
    `SELECT skill, SUM(demand) AS demand
     FROM vw_city_skill_demand
     GROUP BY skill
     ORDER BY demand DESC, skill ASC
     LIMIT 10`
  );

  const [funnelRows] = await pool.query(
    `SELECT job_id, title, employer_id, applications, applied, shortlisted, interview, rejected, avg_match_score
     FROM vw_application_funnel
     ${employerFilter}
     ${employerFilter ? 'AND' : 'WHERE'} applications > 0
     ORDER BY applications DESC
     LIMIT 50`,
    employerParams
  );

  const citySkill = citySkillRows
    .filter((row) => !isVirtualWorkModeCity(row.city))
    .slice(0, 50)
    .map((row) => ({
      city: row.city,
      skill: row.skill,
      demand: number(row.demand)
    }));
  const topSkills = topSkillRows.map((row) => ({
    skill: row.skill,
    demand: number(row.demand)
  }));
  const funnel = funnelRows.map((row) => ({
    jobId: row.job_id,
    title: row.title,
    employerId: row.employer_id,
    applications: number(row.applications),
    applied: number(row.applied),
    shortlisted: number(row.shortlisted),
    interview: number(row.interview),
    rejected: number(row.rejected),
    avgMatchScore: row.avg_match_score == null ? null : Number(row.avg_match_score)
  }));

  const totals = funnel.reduce(
    (acc, row) => ({
      applications: acc.applications + row.applications,
      applied: acc.applied + row.applied,
      shortlisted: acc.shortlisted + row.shortlisted,
      interview: acc.interview + row.interview,
      rejected: acc.rejected + row.rejected
    }),
    { applications: 0, applied: 0, shortlisted: 0, interview: 0, rejected: 0 }
  );

  const shortlistRate = totals.applications
    ? Math.round(((totals.shortlisted + totals.interview) / totals.applications) * 1000) / 10
    : 0;
  const interviewRate = totals.applications
    ? Math.round((totals.interview / totals.applications) * 1000) / 10
    : 0;

  return {
    scope: user.role === 'employer' ? 'employer' : 'all',
    totals: {
      ...totals,
      shortlistRate,
      interviewRate
    },
    citySkill,
    topSkills,
    funnel
  };
}
