const store = new Map();
const history = new Map();

export const applicationsRepository = {
  async create(application) {
    store.set(application.id, application);
    return application;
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

  async listByEmployer() {
    return [];
  },

  async listByJob(jobId) {
    return [...store.values()].filter((application) => application.jobId === jobId);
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

    const next = { ...current, ...patch };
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

  async listHistory(applicationId) {
    return [...(history.get(applicationId) ?? [])];
  }
};
