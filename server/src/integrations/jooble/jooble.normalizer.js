import { extractSkills } from '../../lib/skills.js';

function decodeEntities(value) {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&hellip;/gi, '…')
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

function stripHtml(value) {
  return decodeEntities(String(value ?? '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
}

export function normalizeJoobleJob(raw) {
  const description = stripHtml(raw?.snippet ?? raw?.description ?? '');
  const title = stripHtml(raw?.title) || 'Untitled';
  const company = stripHtml(raw?.company) || 'Bilinmeyen şirket';

  return {
    source: 'jooble',
    externalId: String(raw?.id ?? ''),
    employerId: null,
    title,
    company,
    city: stripHtml(raw?.location) || '',
    description,
    snippet: description,
    salary: stripHtml(raw?.salary) || '',
    employmentType: stripHtml(raw?.type) || '',
    url: raw?.link ?? '',
    postedAt: raw?.updated ?? null,
    skills: extractSkills(`${title} ${description}`),
    status: 'open',
    rawPayload: raw
  };
}
