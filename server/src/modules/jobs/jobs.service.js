import crypto from 'node:crypto';
import { AppError } from '../../lib/errors.js';
import { jobsRepository } from './jobs.repository.js';
import { getJoobleStatus, searchJooble } from '../../integrations/jooble/jooble.client.js';
import { getLeverStatus, searchLever } from '../../integrations/lever/lever.client.js';
import { normalizeJoobleJob } from '../../integrations/jooble/jooble.normalizer.js';
import { profileService } from '../profile/profile.service.js';
import { buildAtsCvFromProfile, syncProfileToDefaultCv } from '../cv/cv.profile-sync.js';
import { applicationsRepository } from '../applications/applications.repository.js';
import { computeMatch } from '../matching/matching.service.js';
import { getMyCompany } from '../companies/companies.service.js';

function now() {
  return new Date().toISOString();
}

function normalizeText(value) {
  return String(value ?? '')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i')
    .trim();
}

function matchesKeyword(job, keywords) {
  const tokens = normalizeText(keywords).split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;

  const haystack = normalizeText([
    job.title,
    job.company,
    job.snippet,
    job.description,
    ...(job.skills ?? [])
  ].join(' '));

  return tokens.every((token) => haystack.includes(token));
}

function matchesCity(job, location) {
  const city = normalizeText(location);
  if (!city) return true;
  return normalizeText(job.city).includes(city);
}

function filterJoobleJobs(jobs, keywords, location) {
  return jobs.filter((job) => matchesKeyword(job, keywords) && matchesCity(job, location));
}

const KEYWORD_SYNONYMS = new Map([
  [normalizeText('yazılım'), 'software'],
  [normalizeText('yazılım mühendisi'), 'software engineer'],
  [normalizeText('yazılım geliştirici'), 'software developer'],
  [normalizeText('yazılım uzmanı'), 'software specialist'],
  [normalizeText('geliştirici'), 'developer'],
  [normalizeText('mühendis'), 'engineer']
]);

function synonymFor(keywords) {
  return KEYWORD_SYNONYMS.get(normalizeText(keywords)) ?? null;
}

async function resolveJooblePage({ keywords, location, page, resultOnPage }) {
  const primary = await searchJooble({
    keywords: keywords ?? '',
    location: location ?? '',
    page: page ?? 1,
    resultOnPage: resultOnPage ?? 20
  });

  let source = primary;
  let queryUsed = keywords;
  let normalized = primary.jobs.map(normalizeJoobleJob);
  let matched = filterJoobleJobs(normalized, keywords, location);
  let fallback = false;

  if (!matched.length) {
    const synonym = synonymFor(keywords);
    if (synonym) {
      try {
        const alternative = await searchJooble({
          keywords: synonym,
          location: location ?? '',
          page: page ?? 1,
          resultOnPage: resultOnPage ?? 20
        });
        const alternativeJobs = alternative.jobs.map(normalizeJoobleJob);
        const alternativeMatched = filterJoobleJobs(alternativeJobs, synonym, location);
        if (alternativeMatched.length) {
          source = alternative;
          queryUsed = synonym;
          normalized = alternativeJobs;
          matched = alternativeMatched;
          fallback = true;
        }
      } catch (error) {
        // Keep the primary result when the synonym query fails.
        console.warn('[jobs] Jooble synonym fallback failed:', error?.code || error?.message || error);
      }
    }
  }

  return {
    source: 'jooble',
    provider: source.provider,
    totalCount: source.totalCount,
    rawCount: normalized.length,
    matchedCount: matched.length,
    cached: source.cached,
    page: page ?? 1,
    queryUsed,
    fallback,
    jobs: matched
  };
}

export async function listJobs(filters = {}) {
  return jobsRepository.list(filters);
}

export async function getJob(id) {
  const job = await jobsRepository.findById(id);
  if (!job) {
    throw new AppError('JOB_NOT_FOUND', 'Job not found', 404);
  }
  return job;
}

async function resolveEmployerCompany(employerId, fallbackCompany = '') {
  try {
    const company = await getMyCompany(employerId);
    if (company?.id || company?.name?.trim()) {
      return {
        id: company.id ?? null,
        name: company.name?.trim() || String(fallbackCompany ?? '').trim() || 'Şirketim'
      };
    }
  } catch (error) {
    // Fallback gracefully in isolated/memory test runs.
    console.warn('[jobs] resolveEmployerCompany failed:', error?.code || error?.message || error);
  }
  return {
    id: null,
    name: String(fallbackCompany ?? '').trim() || 'Şirketim'
  };
}

function normalizeWorkplacePayload(input, fallbackCity = '') {
  if (!input?.workplaceAddress) {
    return {
      city: String(fallbackCity ?? '').trim(),
      workplaceAddress: null
    };
  }
  const wp = input.workplaceAddress;
  if (wp.isRemote) {
    return {
      city: 'Uzaktan',
      workplaceAddress: {
        id: wp.id || '',
        label: wp.label || '',
        isRemote: true,
        country: '',
        region: '',
        city: 'Uzaktan',
        district: '',
        postalCode: '',
        address: ''
      }
    };
  }
  const city = String(wp.city || fallbackCity || '').trim();
  return {
    city,
    workplaceAddress: {
      id: wp.id || '',
      label: wp.label || '',
      isRemote: false,
      country: String(wp.country ?? '').trim(),
      region: String(wp.region ?? '').trim(),
      city,
      district: String(wp.district ?? '').trim(),
      postalCode: String(wp.postalCode ?? '').trim(),
      address: String(wp.address ?? '').trim()
    }
  };
}

export async function createJob(employerId, input) {
  const timestamp = now();
  const employerCompany = await resolveEmployerCompany(employerId, input.company);
  const resolvedLocation = normalizeWorkplacePayload(input, input.city ?? '');
  const job = {
    id: crypto.randomUUID(),
    source: 'internal',
    externalId: null,
    employerId,
    companyId: employerCompany.id,
    title: input.title,
    company: employerCompany.name,
    city: resolvedLocation.city,
    workplaceAddress: resolvedLocation.workplaceAddress,
    description: input.description ?? '',
    snippet: input.description ?? '',
    salary: input.salary ?? '',
    employmentType: input.employmentType ?? '',
    openings: Math.max(1, Number(input.openings ?? 1)),
    url: '',
    postedAt: timestamp,
    skills: input.skills ?? [],
    status: input.status ?? 'open',
    rawPayload: null,
    createdAt: timestamp,
    updatedAt: timestamp
  };

  return jobsRepository.create(job);
}

export async function updateJob(employerId, id, patch) {
  const job = await getJob(id);

  if (job.source !== 'internal') {
    throw new AppError('JOB_READONLY', 'Jooble ilanları düzenlenemez', 400);
  }
  if (job.employerId !== employerId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu ilan size ait değil', 403);
  }

  const nextPatch = { ...patch, updatedAt: now() };
  const employerCompany = await resolveEmployerCompany(employerId, job.company || patch.company);
  nextPatch.company = employerCompany.name;
  if (employerCompany.id != null) {
    nextPatch.companyId = employerCompany.id;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'workplaceAddress')) {
    const resolvedLocation = normalizeWorkplacePayload(patch, patch.city ?? job.city ?? '');
    nextPatch.city = resolvedLocation.city;
    nextPatch.workplaceAddress = resolvedLocation.workplaceAddress;
  }

  return jobsRepository.update(id, nextPatch);
}

export async function deleteJob(employerId, id) {
  const job = await getJob(id);

  if (job.source !== 'internal') {
    throw new AppError('JOB_READONLY', 'Jooble ilanları silinemez', 400);
  }
  if (job.employerId !== employerId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu ilan size ait değil', 403);
  }

  await jobsRepository.remove(id);
}

export async function searchJoobleJobs({ q, city, page, resultOnPage }) {
  return resolveJooblePage({
    keywords: q,
    location: city,
    page,
    resultOnPage
  });
}

export async function importJoobleJobs({ keywords, location, page, resultOnPage }) {
  const result = await resolveJooblePage({ keywords, location, page, resultOnPage });

  let created = 0;
  let updated = 0;
  const jobs = [];

  for (const normalized of result.jobs) {
    const outcome = await jobsRepository.upsertByExternal(normalized);
    jobs.push(outcome.job);
    if (outcome.created) created += 1;
    else updated += 1;
  }

  return {
    ...result,
    created,
    updated,
    jobs
  };
}

export async function listRecommendedJobs(candidateId, { q, city, source } = {}) {
  const profile = await profileService.getProfile(candidateId);
  if (!profile) {
    throw new AppError('CV_REQUIRED', 'Profil bilgisi bulunamadı', 400);
  }

  const profileCv = buildAtsCvFromProfile(profile);
  const hasContent = Boolean(
    profileCv.headline?.trim() ||
    profileCv.summary?.trim() ||
    profileCv.skills?.length ||
    profileCv.experiences?.length ||
    profileCv.education?.length
  );
  if (!hasContent) {
    throw new AppError('CV_REQUIRED', 'Profil bilgisi eksik. Lütfen profilinizi tamamlayın.', 400);
  }

  const cv = await syncProfileToDefaultCv(candidateId, profile);
  const jobs = await jobsRepository.list({ q, city, source });
  const applications = await applicationsRepository.listByCandidate(candidateId);
  const applicationByJob = new Map(applications.map((item) => [item.jobId, item]));

  const scored = jobs.map((job) => {
    const match = computeMatch(profileCv, job);
    const application = applicationByJob.get(job.id);
    return {
      ...job,
      match,
      application: application
        ? { id: application.id, status: application.status, appliedAt: application.appliedAt }
        : null
    };
  });

  scored.sort((left, right) => {
    const diff = right.match.score - left.match.score;
    if (diff !== 0) return diff;
    return String(right.postedAt ?? '').localeCompare(String(left.postedAt ?? ''));
  });

  return {
    cv: {
      id: cv.id,
      title: cv.title,
      headline: cv.headline,
      skills: cv.skills ?? []
    },
    count: scored.length,
    jobs: scored
  };
}

export function joobleStatus() {
  return getJoobleStatus();
}

export function leverStatus() {
  return getLeverStatus();
}

export async function searchLeverJobs({ q, city, page, resultOnPage }) {
  const result = await searchLever();
  const matched = filterJoobleJobs(result.jobs, q, city);
  const pageNumber = page ?? 1;
  const perPage = resultOnPage ?? 20;
  const start = (pageNumber - 1) * perPage;

  return {
    source: 'lever',
    provider: 'lever',
    cached: true,
    totalCount: matched.length,
    rawCount: result.jobs.length,
    matchedCount: matched.length,
    page: pageNumber,
    queryUsed: q,
    fallback: false,
    boards: result.boards,
    errors: result.errors,
    jobs: matched.slice(start, start + perPage)
  };
}

export async function importLeverJobs({ q, city, page, resultOnPage }) {
  const result = await searchLever();
  const matched = filterJoobleJobs(result.jobs, q, city);

  let created = 0;
  let updated = 0;
  const jobs = [];

  for (const normalized of matched) {
    const outcome = await jobsRepository.upsertByExternal(normalized);
    jobs.push(outcome.job);
    if (outcome.created) created += 1;
    else updated += 1;
  }

  return {
    source: 'lever',
    provider: 'lever',
    cached: true,
    totalCount: matched.length,
    rawCount: result.jobs.length,
    matchedCount: matched.length,
    page: page ?? 1,
    boards: result.boards,
    errors: result.errors,
    created,
    updated,
    jobs
  };
}
