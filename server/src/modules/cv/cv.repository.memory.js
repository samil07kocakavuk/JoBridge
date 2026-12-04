const store = new Map();

// DEV ONLY: veri process belleğinde; restart'ta silinir.
// MySQL adapter gelince bu dosya cv.repository.mysql.js ile değiştirilecek.
export const cvRepository = {
  async create(cv) {
    store.set(cv.id, cv);
    return cv;
  },

  async listByCandidate(candidateId) {
    return [...store.values()]
      .filter((cv) => cv.candidateId === candidateId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },

  async findById(id) {
    return store.get(id) ?? null;
  },

  async update(id, patch) {
    const current = store.get(id);
    if (!current) return null;

    const next = { ...current, ...patch };
    store.set(id, next);
    return next;
  },

  async remove(id) {
    return store.delete(id);
  },

  async deactivateAll(candidateId) {
    const timestamp = new Date().toISOString();
    for (const cv of store.values()) {
      if (cv.candidateId === candidateId && cv.isActive) {
        cv.isActive = false;
        cv.updatedAt = timestamp;
      }
    }
  }
};
