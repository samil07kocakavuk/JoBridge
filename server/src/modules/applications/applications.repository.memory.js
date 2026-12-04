const store = new Map();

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

  async listByJob(jobId) {
    return [...store.values()].filter((application) => application.jobId === jobId);
  },

  async update(id, patch) {
    const current = store.get(id);
    if (!current) return null;

    const next = { ...current, ...patch };
    store.set(id, next);
    return next;
  }
};
