import crypto from 'node:crypto';
import { AppError } from '../../lib/errors.js';
import { applicationsRepository } from './applications.repository.js';
import { cvRepository } from '../cv/cv.repository.js';
import { jobsRepository } from '../jobs/jobs.repository.js';
import { computeMatch } from '../matching/matching.service.js';
import { createNotification } from '../notifications/notifications.service.js';

function now() {
  return new Date().toISOString();
}

async function getJobOrThrow(jobId) {
  const job = await jobsRepository.findById(jobId);
  if (!job) {
    throw new AppError('JOB_NOT_FOUND', 'Job not found', 404);
  }
  return job;
}

async function resolveCv(candidateId, cvId) {
  if (cvId) {
    const cv = await cvRepository.findById(cvId);
    if (!cv || cv.candidateId !== candidateId) {
      throw new AppError('CV_NOT_FOUND', 'CV not found', 404);
    }
    return cv;
  }

  const cvs = await cvRepository.listByCandidate(candidateId);
  const active = cvs.find((cv) => cv.isActive) ?? cvs[0];
  if (!active) {
    throw new AppError('CV_REQUIRED', 'Başvuru için önce bir CV oluştur', 400);
  }
  return active;
}

function jobSummary(job) {
  if (!job) return null;
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    city: job.city,
    source: job.source,
    status: job.status,
    url: job.url
  };
}

function hideEmployerReview(application) {
  const { employerNote, employerRating, ...visible } = application;
  return visible;
}

function cvSummary(cv) {
  if (!cv) return null;
  return {
    id: cv.id,
    title: cv.title,
    headline: cv.headline,
    skills: cv.skills ?? [],
    experienceCount: cv.experiences?.length ?? 0
  };
}

export async function previewMatch(candidateId, jobId, cvId) {
  const job = await getJobOrThrow(jobId);
  const cv = await resolveCv(candidateId, cvId);
  const match = computeMatch(cv, job);

  return {
    jobId: job.id,
    jobTitle: job.title,
    cvId: cv.id,
    cvTitle: cv.title,
    ...match
  };
}

export async function applyToJob(user, jobId, cvId) {
  const job = await getJobOrThrow(jobId);

  if (job.status === 'closed') {
    throw new AppError('JOB_CLOSED', 'Bu ilan başvuruya kapalı', 400);
  }

  const existing = await applicationsRepository.findByCandidateJob(user.sub, jobId);
  if (existing) {
    throw new AppError('ALREADY_APPLIED', 'Bu ilana zaten başvurdunuz', 409);
  }

  const cv = await resolveCv(user.sub, cvId);
  const match = computeMatch(cv, job);
  const timestamp = now();

  const application = {
    id: crypto.randomUUID(),
    candidateId: user.sub,
    candidateEmail: user.email ?? null,
    candidateName: user.name ?? null,
    jobId: job.id,
    cvId: cv.id,
    status: 'applied',
    matchScore: match.score,
    matchComponents: match.components,
    matchedSkills: match.matchedSkills,
    missingSkills: match.missingSkills,
    modelVersion: match.modelVersion,
    appliedAt: timestamp,
    updatedAt: timestamp
  };

  const created = await applicationsRepository.create(application);

  if (job.source === 'internal' && job.employerId) {
    await createNotification({
      userId: job.employerId,
      type: 'application',
      title: 'Yeni başvuru',
      body: `${user.name || user.email || 'Aday'} — ${job.title}`,
      link: `/jobs/${job.id}/applicants`
    });
  }

  return created;
}

export async function listApplicationsByCandidate(candidateId) {
  const applications = await applicationsRepository.listByCandidate(candidateId);
  const result = [];

  for (const application of applications) {
    const job = await jobsRepository.findById(application.jobId);
    result.push({ ...hideEmployerReview(application), job: jobSummary(job) });
  }

  return result;
}

export async function getApplication(candidateId, id) {
  const application = await applicationsRepository.findById(id);
  if (!application || application.candidateId !== candidateId) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Application not found', 404);
  }

  const job = await jobsRepository.findById(application.jobId);
  return { ...hideEmployerReview(application), job: jobSummary(job) };
}

export async function listApplicantsForJob(employerId, jobId) {
  const job = await getJobOrThrow(jobId);

  if (job.source !== 'internal') {
    throw new AppError('JOB_EXTERNAL', 'Jooble ilanları için başvuran listesi yok', 400);
  }
  if (job.employerId !== employerId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu ilan size ait değil', 403);
  }

  const applications = await applicationsRepository.listByJob(jobId);
  const result = [];

  for (const application of applications) {
    const cv = await cvRepository.findById(application.cvId);
    result.push({ ...application, cv: cvSummary(cv) });
  }

  return result.sort((a, b) => {
    const technicalDiff = (b.technicalScore ?? -1) - (a.technicalScore ?? -1);
    if (technicalDiff !== 0) return technicalDiff;
    return b.matchScore - a.matchScore || a.appliedAt.localeCompare(b.appliedAt);
  });
}

export async function updateApplicationStatus(employerId, id, status) {
  const application = await applicationsRepository.findById(id);
  if (!application) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Application not found', 404);
  }

  const job = await getJobOrThrow(application.jobId);
  if (job.source !== 'internal' || job.employerId !== employerId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  const updated = await applicationsRepository.update(id, {
    status,
    updatedAt: now(),
    changedBy: employerId
  });

  if (updated) {
    const labels = {
      shortlisted: 'Kısa liste',
      rejected: 'Reddedildi',
      interview: 'Mülakat'
    };
    await createNotification({
      userId: application.candidateId,
      type: 'application_status',
      title: `Başvuru durumu: ${labels[status] ?? status}`,
      body: `${job.title} başvurun güncellendi.`,
      link: '/applications'
    });
  }

  return updated;
}

export async function withdrawApplication(candidateId, id) {
  const application = await applicationsRepository.findById(id);
  if (!application || application.candidateId !== candidateId) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Application not found', 404);
  }

  return applicationsRepository.update(id, {
    status: 'withdrawn',
    updatedAt: now(),
    changedBy: candidateId
  });
}

export async function getApplicantDetail(employerId, id) {
  const application = await applicationsRepository.findById(id);
  if (!application) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Application not found', 404);
  }

  const job = await getJobOrThrow(application.jobId);
  if (job.source !== 'internal' || job.employerId !== employerId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  const cv = await cvRepository.findById(application.cvId);
  const history = await applicationsRepository.listHistory(id);

  return {
    ...application,
    job: jobSummary(job),
    cv: cv
      ? {
          id: cv.id,
          title: cv.title,
          headline: cv.headline,
          summary: cv.summary,
          skills: cv.skills ?? [],
          experiences: cv.experiences ?? [],
          education: cv.education ?? [],
          projects: cv.projects ?? [],
          isActive: cv.isActive,
          file: cv.file
        }
      : null,
    history
  };
}

export async function updateApplicationMeta(employerId, id, patch) {
  const application = await applicationsRepository.findById(id);
  if (!application) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Application not found', 404);
  }

  const job = await getJobOrThrow(application.jobId);
  if (job.source !== 'internal' || job.employerId !== employerId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  await applicationsRepository.updateMeta(id, { ...patch, updatedAt: now() });
  return getApplicantDetail(employerId, id);
}

export async function getApplicationHistory(user, id) {
  const application = await applicationsRepository.findById(id);
  if (!application) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Application not found', 404);
  }

  if (user.role === 'candidate' && application.candidateId !== user.sub) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  if (user.role === 'employer') {
    const job = await getJobOrThrow(application.jobId);
    if (job.source !== 'internal' || job.employerId !== user.sub) {
      throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
    }
  }

  return applicationsRepository.listHistory(id);
}
