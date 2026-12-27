import crypto from 'node:crypto';
import { AppError } from '../../lib/errors.js';
import { applicationsRepository } from './applications.repository.js';
import { cvRepository } from '../cv/cv.repository.js';
import { jobsRepository } from '../jobs/jobs.repository.js';
import { computeMatch } from '../matching/matching.service.js';
import { createNotification } from '../notifications/notifications.service.js';
import { profileService } from '../profile/profile.service.js';
import {
  buildAtsCvFromProfile,
  hasCvContent,
  hasProfileContent,
  syncProfileToDefaultCv
} from '../cv/cv.profile-sync.js';
import { renderAtsCvPdfBuffer } from '../cv/cv.ats-pdf.js';
import { recordCvGeneratedOnApply } from '../jobs/job-activities.service.js';
import { skillKey } from '../../lib/skills.js';
import {
  createMeetMeeting,
  getInterviewByApplicationId,
  getInterviewsMapByApplicationIds,
  getMeetStatusForUser
} from '../meet/meet.service.js';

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

async function resolveCv(candidateId, cvId, { requireContent = false } = {}) {
  if (cvId) {
    const cv = await cvRepository.findById(cvId);
    if (!cv || cv.candidateId !== candidateId) {
      throw new AppError('CV_NOT_FOUND', 'CV not found', 404);
    }
    if (requireContent && !hasCvContent(cv)) {
      throw new AppError('CV_REQUIRED', 'Başvuru yapmadan önce profil bilgilerinizi doldurarak CV oluşturun', 400);
    }
    return cv;
  }

  const profile = await profileService.getProfile(candidateId);
  if (profile && (!requireContent || hasProfileContent(profile))) {
    const synced = await syncProfileToDefaultCv(candidateId, profile);
    if (synced) return synced;
  }

  const cvs = await cvRepository.listByCandidate(candidateId);
  const active = cvs.find((cv) => cv.isActive) ?? cvs[0];
  if (!active || (requireContent && !hasCvContent(active))) {
    throw new AppError('CV_REQUIRED', 'Başvuru yapmadan önce profil bilgilerinizi doldurarak CV oluşturun', 400);
  }
  return active;
}

function jobSummary(job) {
  if (!job) return null;
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    companyId: job.companyId ?? null,
    city: job.city,
    source: job.source,
    status: job.status,
    url: job.url
  };
}

function hideEmployerReview(application) {
  const { employerNote: _employerNote, employerRating: _employerRating, ...visible } = application;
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
  const [cv, profile] = await Promise.all([
    resolveCv(candidateId, cvId),
    profileService.getProfile(candidateId)
  ]);
  const scoringProfile = hasProfileContent(profile)
    ? buildAtsCvFromProfile(profile)
    : cv;
  const match = computeMatch(scoringProfile, job);
  const existingApps = await applicationsRepository.listByJob(jobId);
  const totalApplicants = existingApps.length;
  const mine = existingApps.find((app) => app.candidateId === candidateId);
  const myExisting = mine ?? (await applicationsRepository.findByCandidateJob(candidateId, jobId));
  const targetScore = myExisting ? Number(myExisting.matchScore ?? match.score) : match.score;
  const rank = totalApplicants
    ? existingApps.filter((app) => Number(app.matchScore ?? 0) > targetScore).length + 1
    : 1;

  return {
    jobId: job.id,
    jobTitle: job.title,
    cvId: cv.id,
    cvTitle: scoringProfile.title || cv.title,
    totalApplicants,
    rank,
    isApplied: Boolean(myExisting),
    ...match
  };
}

export async function applyToJob(user, jobId, cvId) {
  const job = await getJobOrThrow(jobId);
  if (job.employerId === user.sub) {
    throw new AppError('OWN_JOB', 'Kendi ilanına başvuramazsın', 409);
  }

  if (job.source && job.source !== 'internal') {
    throw new AppError(
      'EXTERNAL_JOB_APPLY_UNSUPPORTED',
      'Harici kaynaklı ilanlara yalnızca ilanın resmi bağlantısı üzerinden başvurulabilir.',
      400
    );
  }

  if (job.status === 'closed') {
    throw new AppError('JOB_CLOSED', 'Bu ilan başvuruya kapalı', 400);
  }

  const existing = await applicationsRepository.findByCandidateJob(user.sub, jobId);
  if (existing) {
    if (existing.status === 'rejected') {
      throw new AppError(
        'ALREADY_APPLIED',
        'Bu ilana yaptığınız başvuru reddedildi; tekrar başvuramazsınız',
        409
      );
    }
    throw new AppError('ALREADY_APPLIED', 'Bu ilana zaten başvurdunuz', 409);
  }

  const [cv, profile] = await Promise.all([
    resolveCv(user.sub, cvId, { requireContent: true }),
    profileService.getProfile(user.sub)
  ]);
  const candidateName = profile?.name || user.name || null;
  const candidateEmail = profile?.email || user.email || null;
  const baseSnapshot = hasProfileContent(profile)
    ? buildAtsCvFromProfile(profile)
    : buildAtsCvFromProfile({
        name: candidateName || candidateEmail || 'Aday',
        email: candidateEmail || '',
        headline: cv.headline || '',
        summary: cv.summary || '',
        skills: cv.skills ?? [],
        experiences: [],
        educations: []
      });
  const preMatch = computeMatch(baseSnapshot, job);
  const matchedSet = new Set((preMatch.matchedSkills ?? []).map(skillKey));
  const prioritizedSkills = [
    ...(baseSnapshot.skills ?? []).filter((skill) => matchedSet.has(skillKey(skill))),
    ...(baseSnapshot.skills ?? []).filter((skill) => !matchedSet.has(skillKey(skill)))
  ];
  const cvSnapshot = {
    ...baseSnapshot,
    title: `${baseSnapshot.name} — ${job.title} (${job.company})`,
    headline: baseSnapshot.headline || job.title,
    skills: prioritizedSkills
  };
  const match = computeMatch(cvSnapshot ?? cv, job);
  const timestamp = now();

  const application = {
    id: crypto.randomUUID(),
    candidateId: user.sub,
    candidateEmail,
    candidateName,
    jobId: job.id,
    cvId: cv.id,
    status: 'applied',
    matchScore: match.score,
    matchComponents: match.components,
    matchedSkills: match.matchedSkills,
    missingSkills: match.missingSkills,
    modelVersion: match.modelVersion,
    cvSnapshot,
    appliedAt: timestamp,
    updatedAt: timestamp
  };

  const created = await applicationsRepository.create(application);
  await recordCvGeneratedOnApply(user.sub, job.id).catch(() => {});

  if (job.source === 'internal' && job.employerId) {
    await createNotification({
      userId: job.employerId,
      type: 'application',
      title: 'Yeni başvuru',
      body: `${candidateName || candidateEmail || 'Aday'} — ${job.title}`,
      link: `/jobs/${job.id}/applicants`
    });
  }

  return created;
}

export async function listApplicationsByCandidate(candidateId) {
  const applications = await applicationsRepository.listByCandidate(candidateId);
  const interviewsMap = await getInterviewsMapByApplicationIds(
    applications.map((item) => item.id)
  );
  const result = [];

  for (const application of applications) {
    const job = await jobsRepository.findById(application.jobId);
    result.push({
      ...hideEmployerReview(application),
      job: jobSummary(job),
      interview: interviewsMap.get(application.id) ?? null
    });
  }

  return result;
}

export async function getApplication(candidateId, id) {
  const application = await applicationsRepository.findById(id);
  if (!application || application.candidateId !== candidateId) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Application not found', 404);
  }

  const [job, interview] = await Promise.all([
    jobsRepository.findById(application.jobId),
    getInterviewByApplicationId(application.id)
  ]);
  return { ...hideEmployerReview(application), job: jobSummary(job), interview };
}

export async function listApplicationsForEmployer(employerId) {
  return applicationsRepository.listByEmployer(employerId);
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
  const [interviewsMap, photoMap] = await Promise.all([
    getInterviewsMapByApplicationIds(applications.map((item) => item.id)),
    profileService.getPhotoMap(applications.map((item) => item.candidateId))
  ]);
  const result = [];

  for (const application of applications) {
    const cv = await cvRepository.findById(application.cvId);
    result.push({
      ...application,
      candidatePhotoUrl: photoMap.get(application.candidateId) ?? '',
      cv: cvSummary(cv),
      interview: interviewsMap.get(application.id) ?? null
    });
  }

  return result.sort((a, b) => {
    const technicalDiff = (b.technicalScore ?? -1) - (a.technicalScore ?? -1);
    if (technicalDiff !== 0) return technicalDiff;
    return b.matchScore - a.matchScore || a.appliedAt.localeCompare(b.appliedAt);
  });
}

function defaultInterviewWindow() {
  const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  return {
    startAt: start.toISOString(),
    endAt: end.toISOString()
  };
}

export async function updateApplicationStatus(employerId, id, status, interviewInput, rejectionReason = null) {
  const application = await applicationsRepository.findById(id);
  if (!application || application.deletedAt) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Application not found', 404);
  }

  const job = await getJobOrThrow(application.jobId);
  if (job.source !== 'internal' || job.employerId !== employerId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  if (application.status === 'withdrawn') {
    throw new AppError('APPLICATION_WITHDRAWN', 'Aday tarafından geri çekilen başvuru güncellenemez', 409);
  }

  // A rejected application can only be reopened ("Reddi geri al" -> reviewing).
  // Jumping straight to shortlisted/interview would silently erase the rejection.
  if (application.status === 'rejected' && status !== 'reviewing' && status !== 'rejected') {
    throw new AppError(
      'APPLICATION_REJECTED',
      'Reddedilen başvuru önce "Reddi geri al" ile incelemeye alınmalı',
      409
    );
  }

  let scheduledInterview = null;

  if (status === 'interview') {
    const meetStatus = await getMeetStatusForUser(employerId);

    if (interviewInput) {
      const attendees = new Set(interviewInput.attendees ?? []);
      if (application.candidateEmail) attendees.add(application.candidateEmail);

      scheduledInterview = await createMeetMeeting(
        {
          title:
            interviewInput.title ||
            `Mülakat: ${job.title} (${job.company}) — ${application.candidateName || 'Aday'}`,
          description:
            interviewInput.description ||
            `${job.company} · ${job.title} pozisyonu için JoBridge mülakat görüşmesi.`,
          startAt: interviewInput.startAt,
          endAt: interviewInput.endAt,
          attendees: [...attendees]
        },
        {
          employerId,
          applicationId: application.id
        }
      );
    } else if (meetStatus.configured && meetStatus.connected) {
      const existing = await getInterviewByApplicationId(application.id);
      if (existing) {
        scheduledInterview = existing;
      } else {
        const window = defaultInterviewWindow();
        const attendees = application.candidateEmail ? [application.candidateEmail] : [];
        scheduledInterview = await createMeetMeeting(
          {
            title: `Mülakat: ${job.title} (${job.company}) — ${application.candidateName || 'Aday'}`,
            description: `${job.company} · ${job.title} pozisyonu için JoBridge mülakat görüşmesi.`,
            startAt: window.startAt,
            endAt: window.endAt,
            attendees
          },
          {
            employerId,
            applicationId: application.id
          }
        );
      }
    }
  }

  const cleanRejectionReason =
    status === 'rejected' && rejectionReason ? String(rejectionReason).trim().slice(0, 1000) : null;

  const updated = await applicationsRepository.update(id, {
    status,
    rejectionReason: cleanRejectionReason,
    updatedAt: now(),
    changedBy: employerId
  });

  const interview = scheduledInterview ?? (await getInterviewByApplicationId(application.id));

  if (updated) {
    const labels = {
      reviewing: 'İnceleniyor',
      shortlisted: 'Kısa liste',
      rejected: 'Reddedildi',
      interview: 'Mülakat'
    };
    const meetNote = interview?.meetLink ? ` Google Meet: ${interview.meetLink}` : '';
    const reasonNote = cleanRejectionReason ? ` Açıklama: ${cleanRejectionReason}` : '';
    await createNotification({
      userId: application.candidateId,
      type: 'application_status',
      title: `Başvuru durumu: ${labels[status] ?? status}`,
      body: `${job.title} başvurun güncellendi.${meetNote}${reasonNote}`,
      link: '/applications'
    });
  }

  return updated ? { ...updated, interview } : updated;
}

export async function scheduleApplicationInterview(employerId, id, interviewInput) {
  return updateApplicationStatus(employerId, id, 'interview', interviewInput);
}

export async function withdrawApplication(candidateId, id) {
  const application = await applicationsRepository.findById(id);
  if (!application || application.candidateId !== candidateId) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Application not found', 404);
  }
  if (application.status === 'rejected') {
    throw new AppError('APPLICATION_REJECTED', 'Reddedilen başvuru geri çekilemez', 400);
  }
  if (application.status === 'withdrawn') {
    return application;
  }

  return applicationsRepository.update(id, {
    status: 'withdrawn',
    updatedAt: now(),
    changedBy: candidateId
  });
}

export async function getApplicantDetail(employerId, id) {
  const application = await applicationsRepository.findById(id);
  if (!application || application.deletedAt) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Application not found', 404);
  }

  const job = await getJobOrThrow(application.jobId);
  if (job.source !== 'internal' || job.employerId !== employerId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  if (application.status === 'withdrawn') {
    throw new AppError('APPLICATION_WITHDRAWN', 'Aday tarafından geri çekilen başvuru güncellenemez', 409);
  }

  const [cv, history, interview, photoMap] = await Promise.all([
    cvRepository.findById(application.cvId),
    applicationsRepository.listHistory(id),
    getInterviewByApplicationId(application.id),
    profileService.getPhotoMap([application.candidateId])
  ]);

  let cvSnapshot = application.cvSnapshot ?? null;
  if (!cvSnapshot) {
    const profile = await profileService.getProfile(application.candidateId);
    if (profile) cvSnapshot = buildAtsCvFromProfile(profile);
  }

  return {
    ...application,
    cvSnapshot,
    candidatePhotoUrl: photoMap.get(application.candidateId) ?? '',
    interview,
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

export async function getApplicantCvPdf(employerId, id) {
  const detail = await getApplicantDetail(employerId, id);
  const atsCv = detail.cvSnapshot ?? {
    name: detail.candidateName || detail.candidateEmail || 'Aday',
    title: detail.cv?.title || 'ATS CV',
    headline: detail.cv?.headline || '',
    summary: detail.cv?.summary || '',
    contact: { email: detail.candidateEmail || '' },
    skills: detail.cv?.skills ?? [],
    experiences: detail.cv?.experiences ?? [],
    education: detail.cv?.education ?? [],
    projects: detail.cv?.projects ?? [],
    certificates: [],
    languages: []
  };
  const buffer = await renderAtsCvPdfBuffer(atsCv);
  const safeName = (detail.candidateName || 'aday').replace(/[^a-zA-Z0-9_-]/g, '-');
  return { buffer, filename: `${safeName}-ats-cv.pdf` };
}

export async function updateApplicationMeta(employerId, id, patch) {
  const application = await applicationsRepository.findById(id);
  if (!application || application.deletedAt) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Application not found', 404);
  }

  const job = await getJobOrThrow(application.jobId);
  if (job.source !== 'internal' || job.employerId !== employerId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  if (application.status === 'withdrawn') {
    throw new AppError('APPLICATION_WITHDRAWN', 'Aday tarafından geri çekilen başvuru güncellenemez', 409);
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

export const APPLICATION_TRASH_RETENTION_DAYS = 30;

function withTrashExpiry(item) {
  const deletedMs = item.deletedAt ? new Date(item.deletedAt).getTime() : Date.now();
  const expiresMs = deletedMs + APPLICATION_TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const remainingDays = Math.max(0, Math.ceil((expiresMs - Date.now()) / (24 * 60 * 60 * 1000)));
  return {
    ...item,
    expiresAt: new Date(expiresMs).toISOString(),
    remainingDays
  };
}

export async function listTrashForEmployer(employerId) {
  if (typeof applicationsRepository.purgeExpiredTrash === 'function') {
    await applicationsRepository.purgeExpiredTrash(APPLICATION_TRASH_RETENTION_DAYS);
  }
  if (typeof applicationsRepository.listTrashByEmployer !== 'function') {
    return [];
  }
  const items = await applicationsRepository.listTrashByEmployer(employerId);
  return items.map(withTrashExpiry);
}

export async function moveApplicationToTrash(employerId, id) {
  const application = await applicationsRepository.findById(id);
  if (!application) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Başvuru bulunamadı', 404);
  }
  const job = await getJobOrThrow(application.jobId);
  if (job.source !== 'internal' || job.employerId !== employerId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  if (application.status === 'withdrawn') {
    throw new AppError('APPLICATION_WITHDRAWN', 'Aday tarafından geri çekilen başvuru güncellenemez', 409);
  }
  if (application.status !== 'rejected') {
    throw new AppError('ONLY_REJECTED_DELETABLE', 'Sadece reddedilen başvurular çöp kutusuna taşınabilir', 400);
  }
  if (application.deletedAt) {
    return withTrashExpiry(application);
  }
  const updated = await applicationsRepository.softDelete(id, now());
  return withTrashExpiry(updated);
}

export async function restoreApplicationFromTrash(employerId, id) {
  const application = await applicationsRepository.findById(id);
  if (!application) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Başvuru bulunamadı', 404);
  }
  const job = await getJobOrThrow(application.jobId);
  if (job.source !== 'internal' || job.employerId !== employerId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  if (application.status === 'withdrawn') {
    throw new AppError('APPLICATION_WITHDRAWN', 'Aday tarafından geri çekilen başvuru güncellenemez', 409);
  }
  return applicationsRepository.restore(id, now());
}

export async function permanentlyDeleteApplication(employerId, id) {
  const application = await applicationsRepository.findById(id);
  if (!application) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Başvuru bulunamadı', 404);
  }
  const job = await getJobOrThrow(application.jobId);
  if (job.source !== 'internal' || job.employerId !== employerId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  if (application.status === 'withdrawn') {
    throw new AppError('APPLICATION_WITHDRAWN', 'Aday tarafından geri çekilen başvuru güncellenemez', 409);
  }
  if (!application.deletedAt) {
    throw new AppError('NOT_IN_TRASH', 'Başvuru önce çöp kutusuna taşınmalı', 400);
  }
  await applicationsRepository.permanentDelete(id);
  return { deleted: true, id };
}
