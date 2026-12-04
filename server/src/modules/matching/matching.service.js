import { extractSkills, normalizeSkill, skillKey } from '../../lib/skills.js';

const STOPWORDS = new Set([
  've', 'ile', 'için', 'bir', 'bu', 'da', 'de', 'olan', 'olarak', 'gibi', 'en', 'çok',
  'daha', 'veya', 'ama', 'fakat', 'the', 'and', 'for', 'with', 'from', 'this', 'that',
  'will', 'are', 'you', 'your', 'our', 'have', 'has', 'job', 'role', 'work', 'team',
  'ilan', 'şirket', 'aday', 'deneyim', 'tecrübe', 'geliştirme', 'geliştirici', 'developer'
]);

function tokenize(text) {
  return new Set(
    String(text ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9ğüşöçıâîû]+/gi, ' ')
      .split(/\s+/)
      .filter((token) => token.length > 2 && !STOPWORDS.has(token))
  );
}

function jaccard(left, right) {
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const value of left) {
    if (right.has(value)) intersection += 1;
  }
  const union = left.size + right.size - intersection;
  return union ? intersection / union : 0;
}

function uniqueSkills(values) {
  const map = new Map();
  for (const value of values ?? []) {
    const canonical = normalizeSkill(value);
    if (canonical) map.set(skillKey(canonical), canonical);
  }
  return [...map.values()];
}

export function computeMatch(cv, job) {
  const cvText = [
    cv?.title,
    cv?.headline,
    cv?.summary,
    ...(cv?.experiences ?? []).flatMap((item) => [
      item.role,
      item.company,
      item.description,
      ...(item.technologies ?? [])
    ]),
    ...(cv?.projects ?? []).flatMap((item) => [item.name, item.description, ...(item.technologies ?? [])]),
    ...(cv?.education ?? []).flatMap((item) => [item.school, item.degree, item.field])
  ].join(' ');

  const jobText = [job?.title, job?.company, job?.description, job?.snippet].join(' ');

  const cvSkills = uniqueSkills([...(cv?.skills ?? []), ...extractSkills(cvText)]);
  const jobSkills = uniqueSkills([...(job?.skills ?? []), ...extractSkills(jobText)]);

  const cvSkillKeys = new Set(cvSkills.map(skillKey));
  const matchedSkills = jobSkills.filter((skill) => cvSkillKeys.has(skillKey(skill)));
  const missingSkills = jobSkills.filter((skill) => !cvSkillKeys.has(skillKey(skill)));

  const skillScore = jobSkills.length ? matchedSkills.length / jobSkills.length : 0;
  const textScore = jaccard(tokenize(cvText), tokenize(jobText));
  const experienceScore = Math.min(1, (cv?.experiences?.length ?? 0) / 3);

  const total = Math.round(skillScore * 60 + textScore * 25 + experienceScore * 15);

  return {
    score: Math.max(0, Math.min(100, total)),
    components: {
      skills: Math.round(skillScore * 100),
      text: Math.round(textScore * 100),
      experience: Math.round(experienceScore * 100)
    },
    matchedSkills,
    missingSkills,
    modelVersion: 'v1'
  };
}
