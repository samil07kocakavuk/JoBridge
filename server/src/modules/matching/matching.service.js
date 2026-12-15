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
      .toLocaleLowerCase('tr-TR')
      .replace(/[^a-z0-9ğüşöçıâîû]+/gi, ' ')
      .split(/\s+/)
      .filter((token) => token.length > 2 && !STOPWORDS.has(token))
  );
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function skillAppearsInText(skill, text) {
  const normalized = String(skill ?? '').trim();
  if (normalized.length < 2) return false;
  const pattern = new RegExp(`(?<![a-z0-9ğüşöçı])${escapeRegex(normalized)}(?![a-z0-9ğüşöçı])`, 'i');
  return pattern.test(text);
}

function textSimilarity(left, right) {
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const value of left) {
    if (right.has(value)) intersection += 1;
  }
  const union = left.size + right.size - intersection;
  const jaccard = union ? intersection / union : 0;
  const coverage = intersection / right.size;
  return 0.4 * jaccard + 0.6 * coverage;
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
  const isMatched = (skill) => cvSkillKeys.has(skillKey(skill)) || skillAppearsInText(skill, cvText);
  const matchedSkills = jobSkills.filter(isMatched);
  const missingSkills = jobSkills.filter((skill) => !isMatched(skill));

  const skillScore = jobSkills.length ? matchedSkills.length / jobSkills.length : 0;
  const cvTokens = tokenize([cvText, ...(cv?.skills ?? [])].join(' '));
  const jobTokens = tokenize([jobText, ...(job?.skills ?? [])].join(' '));
  const textScore = textSimilarity(cvTokens, jobTokens);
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
