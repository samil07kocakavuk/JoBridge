import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { joobleFixtures } from './jooble.fixtures.js';

const cache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 200;

function pruneCache(now = Date.now()) {
  for (const [key, entry] of cache.entries()) {
    if (!entry || entry.expiresAt <= now) {
      cache.delete(key);
    }
  }
  while (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

export function getJoobleStatus() {
  return {
    configured: Boolean(config.jooble.apiKey),
    provider: config.jooble.apiKey ? 'jooble' : 'fixture',
    baseUrl: config.jooble.baseUrl,
    dailyLimit: config.jooble.dailyLimit,
    note: config.jooble.apiKey
      ? 'Jooble API key yapılandırıldı.'
      : 'JOOBLE_API_KEY yok; fixture verisi kullanılıyor.'
  };
}

export async function searchJooble({ keywords = '', location = '', page = 1, resultOnPage = 20 } = {}) {
  if (!config.jooble.apiKey) {
    return {
      provider: 'fixture',
      totalCount: joobleFixtures.jobs.length,
      jobs: joobleFixtures.jobs,
      cached: false
    };
  }

  const cacheKey = `${keywords}|${location}|${page}|${resultOnPage}`;
  const now = Date.now();
  const cached = cache.get(cacheKey);
  if (cached) {
    if (cached.expiresAt > now) {
      return { ...cached.data, cached: true };
    }
    cache.delete(cacheKey);
  }

  let response;

  try {
    response = await fetch(`${config.jooble.baseUrl}/api/${config.jooble.apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        keywords,
        location,
        page,
        ResultOnPage: resultOnPage
      }),
      signal: AbortSignal.timeout(10_000)
    });
  } catch {
    throw new AppError('JOOBLE_UNAVAILABLE', 'Jooble API erişilemedi', 502);
  }

  if (!response.ok) {
    if (response.status === 403) {
      throw new AppError('JOOBLE_FORBIDDEN', 'Jooble API key geçersiz veya eksik', 502);
    }
    if (response.status === 429) {
      throw new AppError('JOOBLE_LIMIT', 'Jooble günlük 100 istek limiti aşıldı', 502);
    }
    throw new AppError('JOOBLE_ERROR', `Jooble API hatası: HTTP ${response.status}`, 502);
  }

  const data = await response.json();
  const result = {
    provider: 'jooble',
    totalCount: Number(data.totalCount ?? data.jobs?.length ?? 0),
    jobs: Array.isArray(data.jobs) ? data.jobs : []
  };

  cache.delete(cacheKey);
  pruneCache(Date.now());
  cache.set(cacheKey, { data: result, expiresAt: Date.now() + CACHE_TTL_MS });
  return { ...result, cached: false };
}
