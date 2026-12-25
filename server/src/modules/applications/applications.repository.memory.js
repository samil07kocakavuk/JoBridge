import { jobsRepository } from '../jobs/jobs.repository.js';

const store = new Map();
const history = new Map();

export const applicationsRepository = {
  async create(application) {
    const record = {
      employerNote: '',
      rejectionReason: '',
      employerRating: null,
      technicalScore: null,
      technicalVerifiedAt: null,
      deletedAt: null,
      ...application
    };
    store.set(record.id, record);
    return record;
  },

  async findById(id) {
    return store.get(id) ?? null;
  },

  async findByCandidateJob(candidateId, jobId) {
    return (
      [...store.values()].find(
        (application) => application.candidateId === candidateId && application.jobId === jobId
      ) ?? null
    );
  },

  async listByCandidate(candidateId) {
    return [...store.values()]
      .filter((application) => application.candidateId === candidateId)
      .sort((a, b) => b.appliedAt.localeCompare(a.appliedAt));
  },

  async listByEmployer(employerId) {
    const items = [...store.values()]
      .filter((application) => !application.deletedAt)
      .sort((a, b) => b.appliedAt.localeCompare(a.appliedAt));
    const result = [];
    for (const application of items) {
      const job = await jobsRepository.findById(application.jobId);
      if (!job || job.source !== 'internal' || job.employerId !== employerId) continue;
      result.push({
        ...application,
        jobTitle: job.title,
        jobCompany: job.company,
        jobCity: job.city,
        jobStatus: job.status,
        candidatePhotoUrl: ''
      });
    }
    return result;
  },

  async listTrashByEmployer(employerId) {
    const items = [...store.values()]
      .filter((application) => Boolean(application.deletedAt))
      .sort((a, b) => String(b.deletedAt).localeCompare(String(a.deletedAt)));
    const result = [];
    for (const application of items) {
      const job = await jobsRepository.findById(application.jobId);
      if (!job || job.source !== 'internal' || job.employerId !== employerId) continue;
      result.push({
        ...application,
        jobTitle: job.title,
        jobCompany: job.company,
        jobCity: job.city,
        jobStatus: job.status,
        candidatePhotoUrl: ''
      });
    }
    return result;
  },

  async listByJob(jobId) {
    return [...store.values()]
      .filter((application) => application.jobId === jobId && !application.deletedAt)
      .sort((a, b) => (b.matchScore - a.matchScore) || a.appliedAt.localeCompare(b.appliedAt));
  },

  async update(id, patch) {
    const current = store.get(id);
    if (!current) return null;

    if (patch.status && patch.status !== current.status) {
      const list = history.get(id) ?? [];
      list.push({
        id: list.length + 1,
        applicationId: id,
        fromStatus: current.status,
        toStatus: patch.status,
        changedBy: patch.changedBy ?? null,
        changedAt: patch.updatedAt ?? new Date().toISOString()
      });
      history.set(id, list);
    }

    const next = {
      ...current,
      ...patch,
      ...(Object.prototype.hasOwnProperty.call(patch, 'status')
        ? {
            rejectionReason:
              patch.status === 'rejected'
                ? (patch.rejectionReason ? String(patch.rejectionReason).trim() : '')
                : ''
          }
        : {})
    };
    store.set(id, next);
    return next;
  },

  async updateMeta(id, patch) {
    const current = store.get(id);
    if (!current) return null;
    const next = {
      ...current,
      ...(Object.prototype.hasOwnProperty.call(patch, 'employerNote')
        ? { employerNote: patch.employerNote ?? '' }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(patch, 'employerRating')
        ? { employerRating: patch.employerRating }
        : {}),
      updatedAt: patch.updatedAt ?? new Date().toISOString()
    };
    store.set(id, next);
    return next;
  },

  async softDelete(id, deletedAt) {
    const current = store.get(id);
    if (!current) return null;
    const next = {
      ...current,
      deletedAt,
      updatedAt: deletedAt
    };
    store.set(id, next);
    return next;
  },

  async restore(id, restoredAt) {
    const current = store.get(id);
    if (!current) return null;
    const next = {
      ...current,
      deletedAt: null,
      updatedAt: restoredAt
    };
    store.set(id, next);
    return next;
  },

  async permanentDelete(id) {
    const current = store.get(id);
    if (!current || !current.deletedAt) return;
    store.delete(id);
    history.delete(id);
  },

  async purgeExpiredTrash(retentionDays = 30) {
    const days = Math.max(1, Number(retentionDays) || 30);
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    let deleted = 0;
    for (const [id, application] of store.entries()) {
      if (application.deletedAt && new Date(application.deletedAt).getTime() < cutoff) {
        store.delete(id);
        history.delete(id);
        deleted += 1;
      }
    }
    return deleted;
  },

  async listHistory(applicationId) {
    return [...(history.get(applicationId) ?? [])];
  }
};
