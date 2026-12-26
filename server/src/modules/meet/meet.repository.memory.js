const userTokenStore = new Map();
const interviewStore = new Map();

export const meetRepository = {
  async getUserToken(userId) {
    if (!userId) return null;
    return userTokenStore.get(userId) ?? null;
  },

  async saveUserToken(userId, data) {
    if (!userId) throw new Error('userId is required to store Google OAuth token');
    const now = new Date().toISOString();
    const existing = userTokenStore.get(userId);
    const record = {
      userId,
      organizer: data.organizer ?? existing?.organizer ?? null,
      refresh_token: data.refresh_token,
      access_token: data.access_token ?? null,
      expiry_date: data.expiry_date ?? null,
      scope: data.scope ?? null,
      token_type: data.token_type ?? 'Bearer',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    };
    userTokenStore.set(userId, record);
    return record;
  },

  async deleteUserToken(userId) {
    if (!userId) return;
    userTokenStore.delete(userId);
  },

  async upsertInterview(interview) {
    if (interview.applicationId) {
      for (const [key, item] of interviewStore.entries()) {
        if (item.applicationId === interview.applicationId && key !== interview.id) {
          interviewStore.delete(key);
        }
      }
    }
    interviewStore.set(interview.id, { joinStatus: 'pending', ...interview });
    return interviewStore.get(interview.id);
  },

  async updateJoinStatus(id, employerId, joinStatus) {
    const item = interviewStore.get(id);
    if (!item) return null;
    if (employerId && item.employerId !== employerId) return null;
    item.joinStatus = joinStatus;
    item.updatedAt = new Date().toISOString();
    return { ...item };
  },

  async findById(id) {
    const item = interviewStore.get(id);
    return item ? { ...item } : null;
  },

  async updateInterview(id, patch) {
    const item = interviewStore.get(id);
    if (!item) return null;
    const updated = { ...item, ...patch, id, updatedAt: new Date().toISOString() };
    interviewStore.set(id, updated);
    return { ...updated };
  },

  async findInterviewByApplicationId(applicationId) {
    for (const item of interviewStore.values()) {
      if (item.applicationId === applicationId) return { ...item };
    }
    return null;
  },

  async findInterviewsByApplicationIds(applicationIds) {
    const set = new Set(applicationIds);
    const map = new Map();
    for (const item of interviewStore.values()) {
      if (item.applicationId && set.has(item.applicationId)) {
        map.set(item.applicationId, { ...item });
      }
    }
    return map;
  },

  async listInterviewsByEmployer(employerId) {
    return [...interviewStore.values()]
      .filter((item) => !employerId || item.employerId === employerId)
      .sort((a, b) => b.startAt.localeCompare(a.startAt));
  },

  async markCandidateJoined(id) {
    const item = interviewStore.get(id);
    if (!item) return null;
    if (!item.candidateJoinedAt) {
      item.candidateJoinedAt = new Date().toISOString();
    }
    item.updatedAt = new Date().toISOString();
    return { ...item };
  },

  async deleteInterview(id, employerId) {
    const item = interviewStore.get(id);
    if (!item) return false;
    if (employerId && item.employerId !== employerId) return false;
    interviewStore.delete(id);
    return true;
  }
};
