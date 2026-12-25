import crypto from 'node:crypto';

const store = new Map();
const externalIndex = new Map();

function externalKey(source, externalId) {
  return `${source}:${externalId}`;
}

function normalizeStoredJob(job) {
  return {
    ...job,
    externalId: job.externalId ?? null,
    employerId: job.employerId ?? null,
    companyId: job.companyId ?? null,
    companyLogoUrl: job.companyLogoUrl ?? '',
    applicantCount: Number(job.applicantCount ?? 0),
    city: job.city ?? '',
    workplaceAddress: job.workplaceAddress ?? null,
    description: job.description ?? '',
    snippet: job.snippet ?? '',
    salary: job.salary ?? '',
    employmentType: job.employmentType ?? '',
    openings: Math.max(1, Number(job.openings ?? 1)),
    url: job.url ?? '',
    postedAt: job.postedAt ?? null,
    skills: Array.isArray(job.skills) ? [...job.skills] : [],
    status: job.status ?? 'open',
    rawPayload: job.rawPayload ?? null,
    isDemo: Boolean(job.isDemo)
  };
}

function toPublicJob(job) {
  const { isDemo: _isDemo, ...publicJob } = job;
  return publicJob;
}

export const jobsRepository = {
  async create(job) {
    const record = normalizeStoredJob(job);
    store.set(record.id, record);
    if (record.source && record.externalId) {
      externalIndex.set(externalKey(record.source, record.externalId), record.id);
    }
    return toPublicJob(record);
  },

  async list({ q, city, source, includeDemo = false, includeClosed = false } = {}) {
    let jobs = [...store.values()];

    if (!includeDemo) {
      jobs = jobs.filter((job) => !job.isDemo);
    }

    if (!includeClosed) {
      jobs = jobs.filter((job) => job.status !== 'closed');
    }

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

    return jobs
      .sort((a, b) => {
        const left = a.postedAt ?? a.createdAt ?? '';
        const right = b.postedAt ?? b.createdAt ?? '';
        return String(right).localeCompare(String(left));
      })
      .map(toPublicJob);
  },

  async findById(id) {
    const job = store.get(id);
    return job ? toPublicJob(job) : null;
  },

  async findByExternal(source, externalId) {
    if (!source || !externalId) return null;
    const id = externalIndex.get(externalKey(source, externalId));
    const job = id ? store.get(id) : null;
    return job ? toPublicJob(job) : null;
  },

  async update(id, patch) {
    const current = store.get(id);
    if (!current) return null;

    if (current.source && current.externalId) {
      externalIndex.delete(externalKey(current.source, current.externalId));
    }

    const next = normalizeStoredJob({ ...current, ...patch, id: current.id });
    store.set(id, next);
    if (next.source && next.externalId) {
      externalIndex.set(externalKey(next.source, next.externalId), next.id);
    }
    return toPublicJob(next);
  },

  async remove(id) {
    const job = store.get(id);
    if (job?.source && job?.externalId) {
      externalIndex.delete(externalKey(job.source, job.externalId));
    }
    return store.delete(id);
  },

  async upsertByExternal(job) {
    const existing = await this.findByExternal(job.source, job.externalId);
    const timestamp = new Date().toISOString();

    if (existing) {
      const updated = await this.update(existing.id, {
        ...job,
        id: existing.id,
        createdAt: existing.createdAt,
        updatedAt: timestamp
      });
      return { job: updated, created: false };
    }

    const created = await this.create({
      ...job,
      id: crypto.randomUUID(),
      createdAt: timestamp,
      updatedAt: timestamp
    });
    return { job: created, created: true };
  }
};
