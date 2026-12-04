import { AppError } from '../../lib/errors.js';
import { extractSkills } from '../../lib/skills.js';

const BOARDS = [
  { token: 'trendyol', company: 'Trendyol', defaultCity: '' },
  { token: 'peakgames', company: 'Peak Games', defaultCity: 'İstanbul' },
  { token: 'dreamgames', company: 'DreamGames', defaultCity: 'İstanbul' }
];

const CACHE_TTL_MS = 10 * 60 * 1000;
const cache = new Map();

function stripHtml(value) {
  return String(value ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function isEmploymentType(value) {
  return /^(full.?time|part.?time|contract|intern(ship)?|temporary)$/i.test(String(value ?? '').trim());
}

function normalizeLeverJob(raw, board) {
  const title = stripHtml(raw?.text) || 'Untitled';
  const location = stripHtml(raw?.categories?.location);
  const commitment = stripHtml(raw?.categories?.commitment);
  const team = stripHtml(raw?.categories?.team);
  const description = stripHtml(raw?.descriptionPlain || raw?.description);
  const city = isEmploymentType(location) ? board.defaultCity : location;
  const createdAt = Number(raw?.createdAt);

  return {
    source: 'lever',
    externalId: String(raw?.id ?? ''),
    employerId: null,
    title,
    company: board.company,
    city,
    description,
    snippet: description,
    salary: '',
    employmentType: commitment || (isEmploymentType(location) ? location : ''),
    url: raw?.hostedUrl ?? '',
    postedAt: Number.isFinite(createdAt) ? new Date(createdAt).toISOString() : null,
    skills: extractSkills(`${title} ${description} ${team}`),
    status: 'open',
    rawPayload: { ...raw, board: board.token }
  };
}

async function fetchBoard(board) {
  const cached = cache.get(board.token);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.jobs;
  }

  let response;
  try {
    response = await fetch(`https://api.lever.co/v0/postings/${board.token}?mode=json`, {
      signal: AbortSignal.timeout(12_000)
    });
  } catch {
    throw new AppError('LEVER_UNAVAILABLE', `${board.company} kariyer sayfasına erişilemedi`, 502);
  }

  if (!response.ok) {
    throw new AppError('LEVER_ERROR', `${board.company} Lever hatası: HTTP ${response.status}`, 502);
  }

  const data = await response.json();
  const jobs = Array.isArray(data) ? data.map((raw) => normalizeLeverJob(raw, board)) : [];
  cache.set(board.token, { jobs, expiresAt: Date.now() + CACHE_TTL_MS });
  return jobs;
}

export function getLeverStatus() {
  return {
    configured: true,
    provider: 'lever',
    boards: BOARDS.map((board) => ({ token: board.token, company: board.company })),
    note: 'Trendyol, Peak Games ve DreamGames public Lever kariyer sayfaları.'
  };
}

export async function searchLever() {
  const results = await Promise.allSettled(BOARDS.map(fetchBoard));
  const jobs = [];
  const errors = [];

  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      jobs.push(...result.value);
    } else {
      errors.push({
        board: BOARDS[index].token,
        message: result.reason?.message ?? 'Bilinmeyen hata'
      });
    }
  });

  if (!jobs.length && errors.length === BOARDS.length) {
    throw new AppError('LEVER_UNAVAILABLE', 'Şirket kariyer sayfalarına erişilemedi', 502);
  }

  return {
    provider: 'lever',
    boards: BOARDS.map((board) => ({ token: board.token, company: board.company })),
    errors,
    jobs
  };
}
