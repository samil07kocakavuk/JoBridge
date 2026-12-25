import { stripHtml } from '../../lib/formatters.js';
import { extractSkills } from '../../lib/skills.js';
import { cleanUrl } from '../../lib/validators.js';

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
    url: cleanUrl(raw?.link) ?? '',
    postedAt: raw?.updated ?? null,
    skills: extractSkills(`${title} ${description}`),
    status: 'open',
    rawPayload: raw
  };
}
