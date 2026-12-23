import { normalizeSkill } from '../../lib/skills.js';

const TR_CHAR_MAP = {
  ç: 'c',
  Ç: 'c',
  ğ: 'g',
  Ğ: 'g',
  ı: 'i',
  İ: 'i',
  I: 'i',
  ö: 'o',
  Ö: 'o',
  ş: 's',
  Ş: 's',
  ü: 'u',
  Ü: 'u'
};

export function normalizeMergeKey(value) {
  return String(value ?? '')
    .trim()
    .replace(/[çÇğĞıİIöÖşŞüÜ]/g, (ch) => TR_CHAR_MAP[ch] ?? ch)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function namesMatchFuzzy(a, b, minPrefixLen = 4) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= minPrefixLen && b.startsWith(a)) return true;
  if (b.length >= minPrefixLen && a.startsWith(b)) return true;
  return false;
}

export function mergeText(existingText, incomingText, maxLen = 2000) {
  const existing = String(existingText ?? '').trim();
  const incoming = String(incomingText ?? '').trim();
  if (!incoming) return existing;
  if (!existing) return incoming.slice(0, maxLen);

  const normExisting = normalizeMergeKey(existing);
  const normIncoming = normalizeMergeKey(incoming);
  if (!normIncoming || normExisting === normIncoming) return existing;
  if (normExisting.includes(normIncoming)) return existing;
  if (normIncoming.includes(normExisting)) return incoming.slice(0, maxLen);

  const seen = new Set(
    existing
      .split(/\r?\n/)
      .map((line) => normalizeMergeKey(line))
      .filter(Boolean)
  );
  const extraLines = incoming
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => {
      const key = normalizeMergeKey(line);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });

  if (!extraLines.length) return existing;
  return `${existing}\n${extraLines.join('\n')}`.slice(0, maxLen);
}

export function mergeUniqueList(existingList = [], incomingList = [], maxItems = 30) {
  const merged = new Map();
  for (const raw of [...(existingList ?? []), ...(incomingList ?? [])]) {
    const label = normalizeSkill(raw) || String(raw ?? '').trim();
    const key = normalizeMergeKey(label);
    if (!label || !key) continue;
    if (!merged.has(key)) {
      merged.set(key, label);
    }
    if (merged.size >= maxItems) break;
  }
  return [...merged.values()];
}

function isYearMonth(value) {
  return /^\d{4}-\d{2}$/.test(String(value ?? '').trim());
}

export function pickEarlierMonth(a, b) {
  const validA = isYearMonth(a) ? String(a).trim() : '';
  const validB = isYearMonth(b) ? String(b).trim() : '';
  if (!validA) return validB;
  if (!validB) return validA;
  return validA <= validB ? validA : validB;
}

export function pickLaterMonth(a, b) {
  const validA = isYearMonth(a) ? String(a).trim() : '';
  const validB = isYearMonth(b) ? String(b).trim() : '';
  if (!validA) return validB;
  if (!validB) return validA;
  return validA >= validB ? validA : validB;
}

export function findMatchingExperience(list = [], incoming = {}) {
  const inCompany = normalizeMergeKey(incoming.company);
  const inTitle = normalizeMergeKey(incoming.title);
  if (!inCompany || !inTitle) return null;

  return (
    list.find((item) => {
      const exCompany = normalizeMergeKey(item.company);
      const exTitle = normalizeMergeKey(item.title);
      return exTitle === inTitle && namesMatchFuzzy(exCompany, inCompany, 3);
    }) ?? null
  );
}

export function mergeExperienceData(existing, incoming, fallbackMonth) {
  const inStart = isYearMonth(incoming.startDate) ? String(incoming.startDate).trim() : '';
  const inEnd = isYearMonth(incoming.endDate) ? String(incoming.endDate).trim() : '';
  const exStart = isYearMonth(existing.startMonth) ? String(existing.startMonth).trim() : '';
  const exEnd = isYearMonth(existing.endMonth) ? String(existing.endMonth).trim() : '';

  const startMonth = pickEarlierMonth(exStart, inStart) || fallbackMonth;
  let endMonth = null;
  let isCurrent = false;

  if (exEnd && inEnd) {
    endMonth = pickLaterMonth(exEnd, inEnd);
    isCurrent = false;
  } else if (exEnd) {
    endMonth = exEnd;
    isCurrent = Boolean(existing.isCurrent && !exEnd);
  } else if (inEnd) {
    endMonth = inEnd;
    isCurrent = false;
  } else {
    isCurrent = Boolean(existing.isCurrent || inStart);
  }

  return {
    title: String(existing.title ?? '').trim() || incoming.title,
    employmentType: existing.employmentType || 'full_time',
    company:
      String(existing.company ?? '').trim().length >= incoming.company.length
        ? String(existing.company).trim()
        : incoming.company,
    location: String(existing.location ?? '').trim() || String(incoming.location ?? '').trim(),
    locationType: existing.locationType || 'on_site',
    startMonth,
    endMonth,
    isCurrent,
    description: mergeText(existing.description, incoming.description, 2000)
  };
}

export function findMatchingEducation(list = [], incoming = {}) {
  const inSchool = normalizeMergeKey(incoming.school);
  const inDegree = normalizeMergeKey(incoming.degree);
  const inField = normalizeMergeKey(incoming.fieldOfStudy);
  if (!inSchool) return null;

  return (
    list.find((item) => {
      const exSchool = normalizeMergeKey(item.school);
      if (!namesMatchFuzzy(exSchool, inSchool, 5)) return false;

      const exDegree = normalizeMergeKey(item.degree);
      const exField = normalizeMergeKey(item.fieldOfStudy);

      if (!exDegree || !inDegree) return true;
      if (exDegree === inDegree) return true;
      if (exField && inField && exField === inField) return true;
      return false;
    }) ?? null
  );
}

export function mergeEducationData(existing, incoming, fallbackMonth) {
  const inStart = isYearMonth(incoming.startDate) ? String(incoming.startDate).trim() : '';
  const inEnd = isYearMonth(incoming.endDate) ? String(incoming.endDate).trim() : '';
  const exStart = isYearMonth(existing.startMonth) ? String(existing.startMonth).trim() : '';
  const exEnd = isYearMonth(existing.endMonth) ? String(existing.endMonth).trim() : '';

  const startMonth = pickEarlierMonth(exStart, inStart) || fallbackMonth;
  const endMonth = pickLaterMonth(exEnd, inEnd) || null;

  return {
    school:
      String(existing.school ?? '').trim().length >= incoming.school.length
        ? String(existing.school).trim()
        : incoming.school,
    degree: String(existing.degree ?? '').trim() || incoming.degree,
    fieldOfStudy: String(existing.fieldOfStudy ?? '').trim() || incoming.fieldOfStudy,
    startMonth,
    endMonth,
    isCurrent: endMonth ? false : Boolean(existing.isCurrent),
    grade: String(existing.grade ?? '').trim() || String(incoming.grade ?? '').trim(),
    description: mergeText(existing.description, incoming.description, 2000)
  };
}

export function findMatchingProject(list = [], incoming = {}) {
  const inName = normalizeMergeKey(incoming.name);
  if (!inName) return null;
  return list.find((item) => normalizeMergeKey(item.name) === inName) ?? null;
}

export function mergeProjectData(existing, incoming) {
  const startMonth = pickEarlierMonth(existing.startMonth, incoming.startDate) || null;
  const endMonth = pickLaterMonth(existing.endMonth, incoming.endDate) || null;

  return {
    name: String(existing.name ?? '').trim() || incoming.name,
    description: mergeText(existing.description, incoming.description, 2000),
    technologies: mergeUniqueList(existing.technologies, incoming.technologies, 30),
    url: String(existing.url ?? '').trim() || String(incoming.url ?? '').trim(),
    startMonth,
    endMonth,
    isCurrent: endMonth ? false : Boolean(existing.isCurrent)
  };
}

export function findMatchingCertificate(list = [], incoming = {}) {
  const inName = normalizeMergeKey(incoming.name);
  if (!inName) return null;
  const inIssuer = normalizeMergeKey(incoming.issuer);
  return (
    list.find((item) => {
      const exName = normalizeMergeKey(item.name);
      if (exName !== inName) return false;
      const exIssuer = normalizeMergeKey(item.issuer);
      if (!exIssuer || !inIssuer) return true;
      return namesMatchFuzzy(exIssuer, inIssuer, 4);
    }) ?? null
  );
}

export function mergeCertificateData(existing, incoming) {
  return {
    name: String(existing.name ?? '').trim() || incoming.name,
    issuer: String(existing.issuer ?? '').trim() || incoming.issuer,
    issueMonth: String(existing.issueMonth ?? '').trim() || String(incoming.issueDate ?? '').trim() || null,
    expirationMonth:
      String(existing.expirationMonth ?? '').trim() || String(incoming.expirationDate ?? '').trim() || null,
    credentialId: String(existing.credentialId ?? '').trim() || String(incoming.credentialId ?? '').trim(),
    credentialUrl: String(existing.credentialUrl ?? '').trim() || String(incoming.credentialUrl ?? '').trim()
  };
}

const PROFICIENCY_RANK = {
  beginner: 1,
  intermediate: 2,
  advanced: 3,
  fluent: 4,
  native: 5
};

export function normalizeProficiency(value) {
  const raw = normalizeMergeKey(value);
  if (!raw) return 'intermediate';
  if (raw.includes('native') || raw.includes('ana dil') || raw.includes('anadil')) return 'native';
  if (raw.includes('fluent') || raw.includes('akici') || raw.includes('c2')) return 'fluent';
  if (raw.includes('advanced') || raw.includes('ileri') || raw.includes('c1')) return 'advanced';
  if (raw.includes('intermediate') || raw.includes('orta') || raw.includes('b1') || raw.includes('b2')) {
    return 'intermediate';
  }
  if (raw.includes('beginner') || raw.includes('baslangic') || raw.includes('temel') || raw.includes('a1') || raw.includes('a2')) {
    return 'beginner';
  }
  return PROFICIENCY_RANK[raw] ? raw : 'intermediate';
}

export function findMatchingLanguage(list = [], incoming = {}) {
  const inLang = normalizeMergeKey(incoming.language);
  if (!inLang) return null;
  return list.find((item) => normalizeMergeKey(item.language) === inLang) ?? null;
}

export function pickHigherProficiency(existingProf, incomingProf) {
  const ex = normalizeProficiency(existingProf);
  const inc = normalizeProficiency(incomingProf);
  return (PROFICIENCY_RANK[inc] ?? 0) > (PROFICIENCY_RANK[ex] ?? 0) ? inc : ex;
}
