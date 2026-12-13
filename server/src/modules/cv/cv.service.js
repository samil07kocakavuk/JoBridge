import crypto from 'node:crypto';
import { AppError } from '../../lib/errors.js';
import { cvRepository } from './cv.repository.js';

function now() {
  return new Date().toISOString();
}

async function getOwnedCv(candidateId, id) {
  const cv = await cvRepository.findById(id);
  if (!cv || cv.candidateId !== candidateId) {
    throw new AppError('CV_NOT_FOUND', 'CV not found', 404);
  }
  return cv;
}

export async function createCv(candidateId, input) {
  const timestamp = now();
  const cv = {
    id: crypto.randomUUID(),
    candidateId,
    title: input.title,
    headline: input.headline ?? null,
    summary: input.summary ?? null,
    experiences: input.experiences ?? [],
    education: input.education ?? [],
    projects: input.projects ?? [],
    skills: input.skills ?? [],
    file: null,
    rawText: null,
    parsedJson: null,
    isActive: false,
    template: input.template ?? 'editorial',
    createdAt: timestamp,
    updatedAt: timestamp
  };

  if (input.isActive) {
    await cvRepository.deactivateAll(candidateId);
    cv.isActive = true;
  }

  return cvRepository.create(cv);
}

function toSummary(cv) {
  const { rawText: _rawText, ...summary } = cv;
  return summary;
}

export async function listCvs(candidateId) {
  const cvs = await cvRepository.listByCandidate(candidateId);
  return cvs.map(toSummary);
}

export async function getCv(candidateId, id) {
  return getOwnedCv(candidateId, id);
}

export async function updateCv(candidateId, id, patch) {
  await getOwnedCv(candidateId, id);

  if (patch.isActive === true) {
    await cvRepository.deactivateAll(candidateId);
  }

  return cvRepository.update(id, { ...patch, updatedAt: now() });
}

export async function deleteCv(candidateId, id) {
  await getOwnedCv(candidateId, id);
  await cvRepository.remove(id);
}

export async function activateCv(candidateId, id) {
  await getOwnedCv(candidateId, id);
  await cvRepository.deactivateAll(candidateId);
  return cvRepository.update(id, { isActive: true, updatedAt: now() });
}

export async function attachFile(candidateId, id, file, extra = {}) {
  await getOwnedCv(candidateId, id);
  return cvRepository.update(id, {
    file,
    rawText: extra.rawText ?? null,
    updatedAt: now()
  });
}
