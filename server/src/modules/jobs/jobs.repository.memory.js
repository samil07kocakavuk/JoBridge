import crypto from 'node:crypto';

const store = new Map();
const externalIndex = new Map();

function externalKey(source, externalId) {
  return `${source}:${externalId}`;
}

export const jobsRepository = {
  async create(job) {
    store.set(job.id, job);
    if (job.externalId) {
      externalIndex.set(externalKey(job.source, job.externalId), job.id);
    }
    return job;
  },

  async list({ q, city, source } = {}) {
    let jobs = [...store.values()];

    if (source) {
      jobs = jobs.filter((job) => job.source === source);
    }

    if (city) {
      const needle = city.toLowerCase();
      jobs = jobs.filter((job) => job.city?.toLowerCase().includes(needle));
    }

    if (q) {
      const needle = q.toLowerCase();
      jobs = jobs.filter((job) =>
        `${job.title} ${job.company} ${job.description}`.toLowerCase().includes(needle)
      );
    }

    return jobs.sort((a, b) => {
      const left = a.postedAt ?? a.createdAt ?? '';
      const right = b.postedAt ?? b.createdAt ?? '';
      return String(right).localeCompare(String(left));
    });
  },

  async findById(id) {
    return store.get(id) ?? null;
  },

  async findByExternal(source, externalId) {
    const id = externalIndex.get(externalKey(source, externalId));
    return id ? store.get(id) : null;
  },

  async update(id, patch) {
    const current = store.get(id);
    if (!current) return null;

    const next = { ...current, ...patch };
    store.set(id, next);
    return next;
  },

  async remove(id) {
    const job = store.get(id);
    if (job?.externalId) {
      externalIndex.delete(externalKey(job.source, job.externalId));
    }
    return store.delete(id);
  },

  async upsertByExternal(job) {
    const existing = await this.findByExternal(job.source, job.externalId);
    const timestamp = new Date().toISOString();

    if (existing) {
      const next = {
        ...existing,
        ...job,
        id: existing.id,
        createdAt: existing.createdAt,
        updatedAt: timestamp
      };
      store.set(existing.id, next);
      return { job: next, created: false };
    }

    const created = {
      ...job,
      id: crypto.randomUUID(),
      createdAt: timestamp,
      updatedAt: timestamp
    };
    await this.create(created);
    return { job: created, created: true };
  }
};
