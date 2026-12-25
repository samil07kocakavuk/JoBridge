import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { errorHandler } from '../src/middleware/error.js';
import { issueAuthToken } from '../src/modules/auth/google-auth.service.js';
import { usersRepository } from '../src/modules/users/users.repository.js';
import { companyUpdateSchema } from '../src/modules/companies/companies.schemas.js';
import companiesRoutes from '../src/modules/companies/companies.routes.js';
import {
  findOrCreateEmployerCompanyId,
  updateMyCompany
} from '../src/modules/companies/companies.service.js';
import {
  parseJobFromDocument,
  parseJobFromText
} from '../src/modules/jobs/job-document-import.service.js';
import jobsRoutes from '../src/modules/jobs/jobs.routes.js';
import { jobsRepository } from '../src/modules/jobs/jobs.repository.js';
import { jobsRepository as memoryJobsRepository } from '../src/modules/jobs/jobs.repository.memory.js';
import { normalizeJoobleJob } from '../src/integrations/jooble/jooble.normalizer.js';
import { normalizeLeverJob } from '../src/integrations/lever/lever.client.js';
import { analyticsOverview } from '../src/modules/analytics/analytics.service.js';
import { profileService } from '../src/modules/profile/profile.service.js';
import { applicationsRepository } from '../src/modules/applications/applications.repository.js';
import { cvRepository } from '../src/modules/cv/cv.repository.js';
import aiRoutes from '../src/modules/ai/ai.routes.js';
import {
  assistantReply,
  executeAssistantPlan
} from '../src/modules/ai/assistant.js';
import {
  draftJobFromPrompt,
  rankApplicantsForJob
} from '../src/modules/ai/ai.service.js';

async function startTestApp(setupRoutes) {
  const app = express();
  app.use(express.json());
  setupRoutes(app);
  app.use(errorHandler);

  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  };
}

async function requestJson(baseUrl, path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const arrayBuffer = await res.arrayBuffer();
  const buf = Buffer.from(arrayBuffer);
  const text = buf.toString('utf8');
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, json, text, buffer: buf };
}

function makeGeminiSuccessResponse(payloadObj, { fenced = false } = {}) {
  const serialized = JSON.stringify(payloadObj);
  const text = fenced ? `\`\`\`json\n${serialized}\n\`\`\`` : serialized;
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text }] } }]
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

// ============================================================================
// (a) Companies: ownership isolation, collision disambiguation, isPrimary, URLs
// ============================================================================

test('findOrCreateEmployerCompanyId matches only owner_user_id, never claims ownerless rows, and handles ER_DUP_ENTRY races', async (t) => {
  const users = new Map([
    ['emp-new-1234', { id: 'emp-new-1234', name: 'Ayşe İşveren', email: 'ayse@acme.test' }],
    ['emp-race-9999', { id: 'emp-race-9999', name: 'Ali Yarış', email: 'ali@acme.test' }],
    ['emp-exhaust-1', { id: 'emp-exhaust-1', name: 'Dolu Firma', email: 'dolu@acme.test' }]
  ]);

  let nextCompanyId = 100;
  const companies = [
    { id: 10, name: 'Trendyol', owner_user_id: null, email: null },
    { id: 20, name: 'OtherCo', owner_user_id: 'emp-other', email: 'other@co.test' },
    { id: 30, name: 'Acme (emprace9)', owner_user_id: 'emp-other', email: 'other2@co.test' },
    { id: 40, name: 'Acme', owner_user_id: null, email: null }
  ];
  const executedSql = [];
  let simulateConcurrentSameEmployerRace = false;

  t.mock.method(pool, 'execute', async (sql, params = []) => {
    const query = String(sql).trim();
    executedSql.push(query);

    if (query.startsWith('SELECT id FROM companies WHERE owner_user_id = ?')) {
      const found = companies.find((c) => c.owner_user_id === params[0]);
      return [found ? [{ id: found.id }] : []];
    }
    if (query.startsWith('SELECT name, email FROM users WHERE id = ?')) {
      const user = users.get(params[0]);
      return [user ? [{ name: user.name, email: user.email }] : []];
    }
    if (query.startsWith('SELECT id FROM companies WHERE name = ?')) {
      const found = companies.find((c) => c.name === params[0]);
      return [found ? [{ id: found.id }] : []];
    }
    if (query.startsWith('INSERT INTO companies (name, email, owner_user_id')) {
      const [name, email, ownerUserId] = params;
      if (ownerUserId === 'emp-exhaust-1') {
        const err = new Error('Duplicate entry');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }
      if (simulateConcurrentSameEmployerRace && ownerUserId === 'emp-race-9999') {
        simulateConcurrentSameEmployerRace = false;
        companies.push({
          id: 555,
          name: 'RaceCo',
          email,
          owner_user_id: ownerUserId
        });
        const err = new Error('Duplicate entry');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }
      if (companies.some((c) => c.name === name)) {
        const err = new Error('Duplicate entry');
        err.code = 'ER_DUP_ENTRY';
        throw err;
      }
      const id = ++nextCompanyId;
      companies.push({ id, name, email, owner_user_id: ownerUserId });
      return [{ insertId: id }];
    }
    return [[], []];
  });

  // 1) Must NOT claim owner_user_id IS NULL row ('Trendyol' id=10)
  const newId = await findOrCreateEmployerCompanyId('emp-new-1234', 'Trendyol');
  assert.notEqual(newId, 10);
  const ownedRow = companies.find((c) => c.id === newId);
  assert.equal(ownedRow.owner_user_id, 'emp-new-1234');
  assert.equal(ownedRow.name, 'Trendyol (empnew12)');
  assert.equal(companies.find((c) => c.id === 10).owner_user_id, null);
  assert.equal(
    executedSql.some((q) => q.startsWith('UPDATE companies')),
    false
  );

  // 2) Calling again for same employer returns existing owned ID without creating another row
  const countBeforeRepeat = companies.length;
  const repeatId = await findOrCreateEmployerCompanyId('emp-new-1234', 'Different Name');
  assert.equal(repeatId, newId);
  assert.equal(companies.length, countBeforeRepeat);

  // 3) Name collision where disambiguated name also collides on INSERT triggers ER_DUP_ENTRY salt retry
  const raceRetryId = await findOrCreateEmployerCompanyId('emp-race-9999', 'Acme');
  const raceRetryRow = companies.find((c) => c.id === raceRetryId);
  assert.equal(raceRetryRow.owner_user_id, 'emp-race-9999');
  assert.match(raceRetryRow.name, /^Acme \(emprace9-[0-9a-f]{4}\)$/);

  // 4) Concurrent same-employer race on ER_DUP_ENTRY returns the winning owned row ID
  simulateConcurrentSameEmployerRace = true;
  const wonId = await findOrCreateEmployerCompanyId('emp-race-win', 'RaceCo');
  // Note: user 'emp-race-win' doesn't exist so returns null; test with real user:
  assert.equal(wonId, null);
  users.set('emp-race-win', { id: 'emp-race-win', name: 'Win', email: 'win@test' });
  // Trigger same-employer race using emp-race-9999 removed from companies:
  const idx = companies.findIndex((c) => c.owner_user_id === 'emp-race-9999');
  companies.splice(idx, 1);
  simulateConcurrentSameEmployerRace = true;
  const winnerId = await findOrCreateEmployerCompanyId('emp-race-9999', 'RaceCo');
  assert.equal(winnerId, 555);

  // 5) Exhausting all 5 ER_DUP_ENTRY attempts throws 409 COMPANY_CREATE_CONFLICT
  await assert.rejects(
    () => findOrCreateEmployerCompanyId('emp-exhaust-1', 'BusyCo'),
    (err) => err?.code === 'COMPANY_CREATE_CONFLICT' && err?.status === 409
  );
});

test('updateMyCompany updates the isPrimary address rather than index 0 and skips Uzaktan city insertion', async (t) => {
  const cities = new Map([
    [1, 'İstanbul'],
    [2, 'Ankara']
  ]);
  let nextCityId = 3;
  const insertedCityNames = [];

  const companyRow = {
    id: 7,
    owner_user_id: 'emp-addr',
    name: 'Köprü Teknoloji',
    tagline: '',
    logo_path: null,
    country: 'Türkiye',
    region: 'Marmara',
    city_id: 1,
    district: 'Beşiktaş',
    postal_code: '34353',
    address: 'Eski Merkez 1',
    addresses: JSON.stringify([
      {
        id: 'branch-0',
        label: 'Ankara Şube',
        country: 'Türkiye',
        region: 'İç Anadolu',
        city: 'Ankara',
        district: 'Çankaya',
        postalCode: '06100',
        address: 'Tunalı 10',
        isPrimary: false
      },
      {
        id: 'hq-1',
        label: 'Genel Merkez',
        country: 'Türkiye',
        region: 'Marmara',
        city: 'İstanbul',
        district: 'Beşiktaş',
        postalCode: '34353',
        address: 'Eski Merkez 1',
        isPrimary: true
      }
    ]),
    company_size: '',
    founded_year: null,
    email: 'ik@kopru.test',
    phone: '',
    website: '',
    linkedin_url: '',
    github_url: '',
    custom_links: '[]',
    about: '',
    industry: ''
  };

  t.mock.method(pool, 'execute', async (sql, params = []) => {
    const query = String(sql).trim();
    if (query.startsWith('SELECT id FROM companies WHERE owner_user_id = ?')) {
      return [companyRow.owner_user_id === params[0] ? [{ id: companyRow.id }] : []];
    }
    if (query.startsWith('SELECT c.*, ci.name AS city')) {
      return [[{ ...companyRow, city: cities.get(companyRow.city_id) ?? null }]];
    }
    if (query.startsWith('SELECT id, title, city, salary, employment_type, posted_at')) {
      return [[]];
    }
    if (query.startsWith('INSERT IGNORE INTO cities')) {
      insertedCityNames.push(params[0]);
      if (![...cities.values()].includes(params[0])) {
        cities.set(++nextCityId, params[0]);
      }
      return [{ affectedRows: 1 }];
    }
    if (query.startsWith('SELECT id FROM cities WHERE name = ?')) {
      for (const [id, name] of cities.entries()) {
        if (name === params[0]) return [[{ id }]];
      }
      return [[]];
    }
    if (query.startsWith('UPDATE companies SET ')) {
      const setClause = query.slice('UPDATE companies SET '.length, query.indexOf(' WHERE id = ?'));
      const assignments = setClause.split(',').map((s) => s.trim().split(' = ')[0]);
      assignments.forEach((col, i) => {
        companyRow[col] = params[i];
      });
      return [{ affectedRows: 1 }];
    }
    return [[], []];
  });

  const updated = await updateMyCompany('emp-addr', {
    city: 'İzmir',
    district: 'Konak',
    address: 'Yeni Merkez 42'
  });

  assert.equal(updated.city, 'İzmir');
  assert.equal(updated.district, 'Konak');
  assert.equal(updated.address, 'Yeni Merkez 42');
  assert.equal(updated.addresses.length, 2);

  // Index 0 non-primary branch must remain intact
  assert.deepEqual(updated.addresses[0], {
    id: 'branch-0',
    label: 'Ankara Şube',
    country: 'Türkiye',
    region: 'İç Anadolu',
    city: 'Ankara',
    district: 'Çankaya',
    postalCode: '06100',
    address: 'Tunalı 10',
    isPrimary: false
  });
  // Index 1 primary address must carry the update
  assert.equal(updated.addresses[1].id, 'hq-1');
  assert.equal(updated.addresses[1].city, 'İzmir');
  assert.equal(updated.addresses[1].district, 'Konak');
  assert.equal(updated.addresses[1].address, 'Yeni Merkez 42');
  assert.equal(updated.addresses[1].isPrimary, true);

  // Updating city to 'Uzaktan' must NOT insert 'Uzaktan' into cities table
  const remoteUpdated = await updateMyCompany('emp-addr', { city: 'Uzaktan' });
  assert.equal(remoteUpdated.city, 'Uzaktan');
  assert.equal(companyRow.city_id, null);
  assert.equal(insertedCityNames.some((n) => n.toLowerCase() === 'uzaktan'), false);
});

test('companies.schemas and PATCH /api/companies/mine enforce http(s)-only URLs', async (t) => {
  for (const field of ['website', 'linkedinUrl', 'githubUrl']) {
    assert.equal(companyUpdateSchema.safeParse({ [field]: 'https://example.com/path' }).success, true);
    assert.equal(companyUpdateSchema.safeParse({ [field]: 'http://example.com' }).success, true);
    assert.equal(companyUpdateSchema.safeParse({ [field]: '' }).success, true);
    assert.equal(companyUpdateSchema.safeParse({ [field]: null }).success, true);

    for (const badUrl of ['javascript:alert(1)', 'data:text/html,xss', 'ftp://example.com/a', 'file:///etc/passwd']) {
      assert.equal(
        companyUpdateSchema.safeParse({ [field]: badUrl }).success,
        false,
        `Expected ${field}=${badUrl} to fail validation`
      );
    }
  }

  assert.equal(
    companyUpdateSchema.safeParse({ customLinks: [{ label: 'Blog', url: 'https://blog.example.com' }] }).success,
    true
  );
  assert.equal(
    companyUpdateSchema.safeParse({ customLinks: [{ label: 'Bad', url: 'javascript:alert(1)' }] }).success,
    false
  );
  assert.equal(
    companyUpdateSchema.safeParse({ customLinks: [{ label: 'Empty', url: '' }] }).success,
    false
  );

  t.mock.method(usersRepository, 'findById', async (id) =>
    id === 'emp-url-1'
      ? { id, email: 'emp@test.local', role: 'employer', name: 'Emp', isActive: true, emailVerified: true }
      : null
  );

  const srv = await startTestApp((app) => {
    app.use('/api/companies', companiesRoutes);
  });
  t.after(() => srv.close());

  const empToken = issueAuthToken({ id: 'emp-url-1', email: 'emp@test.local', role: 'employer', name: 'Emp' });
  const badRes = await requestJson(srv.baseUrl, '/api/companies/mine', {
    method: 'PATCH',
    token: empToken,
    body: { website: 'javascript:alert(document.cookie)' }
  });
  assert.equal(badRes.status, 400);
  assert.equal(badRes.json?.error?.code, 'VALIDATION_ERROR');
});

// ============================================================================
// (b) job-document-import.service.js & Gemini client payload + heuristic fallback
// ============================================================================

test('parseJobFromText sends { systemInstruction, userPrompt } to Gemini via fetch and normalizes output', async (t) => {
  const prevGemini = { ...config.gemini };
  config.gemini.apiKey = 'test-gemini-key';
  config.gemini.model = 'gemini-test-model';
  config.gemini.fallbackModel = 'gemini-test-fallback';
  config.gemini.baseUrl = 'https://gemini.mock.local/v1beta';
  t.after(() => Object.assign(config.gemini, prevGemini));

  const fetchCalls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    fetchCalls.push({ url: String(url), init, body: JSON.parse(init.body) });
    return makeGeminiSuccessResponse(
      {
        title: 'Kıdemli Backend Geliştirici',
        company: 'Acme Teknoloji',
        city: 'İstanbul',
        salary: '90.000 - 120.000 TL',
        employmentType: 'Tam zamanlı · Hibrit',
        description: '**Node.js** ve MySQL ile API geliştirme.',
        skills: ['nodejs', 'Express.js', 'GraphQL']
      },
      { fenced: true }
    );
  });

  const result = await parseJobFromText(
    'Kıdemli Backend Geliştirici ilanı. İstanbul ofis. Docker ve MySQL deneyimi arıyoruz.'
  );

  assert.equal(fetchCalls.length, 1);
  assert.equal(
    fetchCalls[0].url,
    'https://gemini.mock.local/v1beta/models/gemini-test-model:generateContent'
  );
  assert.equal(fetchCalls[0].init.method, 'POST');
  assert.equal(fetchCalls[0].init.headers['x-goog-api-key'], 'test-gemini-key');
  assert.ok(fetchCalls[0].init.signal instanceof AbortSignal);

  // Verify Gemini payload has non-empty systemInstruction and userPrompt in contents
  const systemText = fetchCalls[0].body.systemInstruction?.parts?.[0]?.text;
  const userText = fetchCalls[0].body.contents?.[0]?.parts?.[0]?.text;
  assert.equal(typeof systemText, 'string');
  assert.ok(systemText.includes('iş ilanı ayrıştırıcısısın'));
  assert.equal(typeof userText, 'string');
  assert.ok(userText.includes('Kıdemli Backend Geliştirici ilanı'));
  assert.equal(fetchCalls[0].body.generationConfig?.responseMimeType, 'application/json');

  assert.equal(result.meta.source, 'gemini');
  assert.equal(result.title, 'Kıdemli Backend Geliştirici');
  assert.equal(result.company, 'Acme Teknoloji');
  assert.equal(result.city, 'İstanbul');
  assert.equal(result.description, 'Node.js ve MySQL ile API geliştirme.');
  assert.ok(result.skills.includes('Node.js'));
  assert.ok(result.skills.includes('Express'));
  assert.ok(result.skills.includes('GraphQL'));
  assert.ok(result.skills.includes('Docker'));
  assert.ok(result.skills.includes('MySQL'));
});

test('parseJobFromText and parseJobFromDocument fall back to heuristic when Gemini fails or is unconfigured', async (t) => {
  const prevGemini = { ...config.gemini };
  t.after(() => Object.assign(config.gemini, prevGemini));

  // 1) Gemini HTTP 400 API error -> instant fallback without sleep
  config.gemini.apiKey = 'test-gemini-key';
  let fetchMode = 'api-error';
  let fetchCalledWhenUnconfigured = false;
  t.mock.method(globalThis, 'fetch', async () => {
    if (fetchMode === 'api-error') {
      return new Response(JSON.stringify({ error: { message: 'Invalid argument' } }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    if (fetchMode === 'invalid-json') {
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not valid json at all' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    fetchCalledWhenUnconfigured = true;
    throw new Error('Should not fetch when unconfigured');
  });

  const sampleText =
    '# Senior Node.js Developer\nİstanbul · Tam zamanlı · Hibrit\n80.000 - 100.000 TL\nDocker ve MySQL deneyimi.';
  const apiErrRes = await parseJobFromText(sampleText);
  assert.equal(apiErrRes.meta.source, 'heuristic');
  assert.equal(apiErrRes.meta.fallbackFrom, 'GEMINI_API_ERROR');
  assert.equal(apiErrRes.title, 'Senior Node.js Developer');
  assert.equal(apiErrRes.city, 'İstanbul');
  assert.equal(apiErrRes.salary, '80.000 - 100.000 TL');
  assert.equal(apiErrRes.employmentType, 'Tam zamanlı · Hibrit');
  assert.ok(apiErrRes.skills.includes('Node.js'));
  assert.ok(apiErrRes.skills.includes('Docker'));
  assert.ok(apiErrRes.skills.includes('MySQL'));

  // 2) Gemini invalid JSON -> heuristic fallback with GEMINI_INVALID_JSON
  fetchMode = 'invalid-json';
  const invalidJsonRes = await parseJobFromText(sampleText);
  assert.equal(invalidJsonRes.meta.source, 'heuristic');
  assert.equal(invalidJsonRes.meta.fallbackFrom, 'GEMINI_INVALID_JSON');

  // 3) Gemini unconfigured -> does not invoke fetch, parses TXT document heuristically
  config.gemini.apiKey = '';
  fetchMode = 'unconfigured';

  const docRes = await parseJobFromDocument({
    buffer: Buffer.from(
      'Full Stack Mühendis\nUzaktan çalışma, Yarı zamanlı\nReact, TypeScript ve Python ile geliştirme.',
      'utf8'
    ),
    mimetype: 'text/plain',
    originalname: 'ilan.txt'
  });
  assert.equal(fetchCalledWhenUnconfigured, false);
  assert.equal(docRes.meta.source, 'heuristic');
  assert.equal(docRes.meta.fallbackFrom, undefined);
  assert.equal(docRes.meta.format, 'txt');
  assert.equal(docRes.meta.filename, 'ilan.txt');
  assert.equal(docRes.city, 'Uzaktan');
  assert.equal(docRes.employmentType, 'Yarı zamanlı · Uzaktan');
  assert.ok(docRes.skills.includes('React'));
  assert.ok(docRes.skills.includes('TypeScript'));
  assert.ok(docRes.skills.includes('Python'));

  // 4) Too-short input rejects with 422 JOB_TEXT_TOO_SHORT
  await assert.rejects(
    () => parseJobFromText('kısa'),
    (err) => err?.code === 'JOB_TEXT_TOO_SHORT' && err?.status === 422
  );
});

// ============================================================================
// (c) jobs.routes.js, jobs.schemas.js, jobs.repository.memory.js parity
// ============================================================================

test('jobs.routes gates /lever/import and /jooble/import by role & verified email, and validates ats-cv overrides', async (t) => {
  const prevJooble = { ...config.jooble };
  config.jooble.apiKey = '';
  t.after(() => Object.assign(config.jooble, prevJooble));

  const users = new Map([
    ['cand-ver', { id: 'cand-ver', email: 'cand@test.local', role: 'candidate', name: 'Aday', isActive: true, emailVerified: true }],
    ['emp-unver', { id: 'emp-unver', email: 'unver@test.local', role: 'employer', name: 'Unver', isActive: true, emailVerified: false }],
    ['emp-ver', { id: 'emp-ver', email: 'ver@test.local', role: 'employer', name: 'Ver', isActive: true, emailVerified: true }]
  ]);

  t.mock.method(usersRepository, 'findById', async (id) => users.get(id) ?? null);
  t.mock.method(jobsRepository, 'findById', async (id) =>
    id === 'job-1'
      ? { id: 'job-1', source: 'internal', title: 'Backend Developer', company: 'Acme', description: 'Node.js MySQL', skills: ['Node.js', 'MySQL'] }
      : null
  );
  t.mock.method(jobsRepository, 'upsertByExternal', async (job) => ({
    job: { id: crypto.randomUUID(), ...job },
    created: true
  }));
  t.mock.method(profileService, 'getProfile', async () => ({
    firstName: 'Ayşe',
    lastName: 'Demir',
    email: 'cand@test.local',
    headline: 'Developer',
    summary: 'Backend dev',
    skills: ['Python', 'Node.js'],
    experiences: [],
    educations: [],
    projects: [],
    certificates: [],
    languages: []
  }));
  t.mock.method(pool, 'execute', async (sql) => {
    const query = String(sql).trim();
    if (query.includes('FROM candidate_job_activities')) return [[]];
    if (query.startsWith('INSERT INTO candidate_job_activities')) return [{ affectedRows: 1 }];
    return [[], []];
  });

  const origFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const target = String(url);
    if (target.startsWith('https://api.lever.co/v0/postings/')) {
      return new Response(
        JSON.stringify([
          {
            id: 'lever-1',
            text: 'Platform Engineer',
            categories: { location: 'İstanbul', commitment: 'Full-time', team: 'Core' },
            descriptionPlain: 'Node.js and Docker platform work',
            hostedUrl: 'https://jobs.lever.co/trendyol/lever-1',
            createdAt: 1730000000000
          }
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return origFetch(url, init);
  });

  const srv = await startTestApp((app) => {
    app.use('/api/jobs', jobsRoutes);
  });
  t.after(() => srv.close());

  const candToken = issueAuthToken(users.get('cand-ver'));
  const empUnverToken = issueAuthToken(users.get('emp-unver'));
  const empVerToken = issueAuthToken(users.get('emp-ver'));

  // 1) Candidate gets 403 FORBIDDEN on both import routes
  for (const path of ['/api/jobs/lever/import', '/api/jobs/jooble/import']) {
    const res = await requestJson(srv.baseUrl, path, { method: 'POST', token: candToken, body: {} });
    assert.equal(res.status, 403);
    assert.equal(res.json?.error?.code, 'FORBIDDEN');
  }

  // 2) Unverified employer gets 403 EMAIL_VERIFICATION_REQUIRED on both import routes
  for (const path of ['/api/jobs/lever/import', '/api/jobs/jooble/import']) {
    const res = await requestJson(srv.baseUrl, path, { method: 'POST', token: empUnverToken, body: {} });
    assert.equal(res.status, 403);
    assert.equal(res.json?.error?.code, 'EMAIL_VERIFICATION_REQUIRED');
  }

  // 3) Verified employer succeeds on both import routes
  const joobleRes = await requestJson(srv.baseUrl, '/api/jobs/jooble/import', {
    method: 'POST',
    token: empVerToken,
    body: { keywords: 'Node.js' }
  });
  assert.equal(joobleRes.status, 201);
  assert.equal(joobleRes.json?.data?.source, 'jooble');
  assert.ok(joobleRes.json?.data?.created >= 1);

  const leverRes = await requestJson(srv.baseUrl, '/api/jobs/lever/import', {
    method: 'POST',
    token: empVerToken,
    body: { q: 'Platform' }
  });
  assert.equal(leverRes.status, 201);
  assert.equal(leverRes.json?.data?.source, 'lever');
  assert.ok(leverRes.json?.data?.created >= 1);

  // 4) Invalid override bodies rejected with 400 on both ats-cv/preview and ats-cv/pdf
  const invalidBodies = [
    { headline: 123 },
    { headline: 'a'.repeat(201) },
    { summary: 'a'.repeat(4001) },
    { skills: 'Node.js' },
    { skills: [''] },
    { skills: [42] },
    { skills: Array.from({ length: 101 }, (_, i) => `Skill-${i}`) }
  ];
  for (const body of invalidBodies) {
    for (const endpoint of ['/api/jobs/job-1/ats-cv/preview', '/api/jobs/job-1/ats-cv/pdf']) {
      const res = await requestJson(srv.baseUrl, endpoint, { method: 'POST', token: candToken, body });
      assert.equal(res.status, 400, `Expected 400 on ${endpoint} for ${JSON.stringify(body).slice(0, 60)}`);
      assert.equal(res.json?.error?.code, 'VALIDATION_ERROR');
    }
  }

  // 5) Valid overrides succeed on both /ats-cv/preview and /ats-cv/pdf
  const validOverrides = {
    headline: 'Kıdemli Backend Geliştirici',
    summary: 'Özel uyarlanmış özet',
    skills: ['Python', 'Node.js']
  };
  const previewOk = await requestJson(srv.baseUrl, '/api/jobs/job-1/ats-cv/preview', {
    method: 'POST',
    token: candToken,
    body: validOverrides
  });
  assert.equal(previewOk.status, 200);
  assert.equal(previewOk.json?.data?.atsCv?.headline, 'Kıdemli Backend Geliştirici');
  assert.equal(previewOk.json?.data?.atsCv?.summary, 'Özel uyarlanmış özet');
  assert.equal(previewOk.json?.data?.atsCv?.skills?.[0], 'Node.js');

  const pdfOk = await requestJson(srv.baseUrl, '/api/jobs/job-1/ats-cv/pdf', {
    method: 'POST',
    token: candToken,
    body: validOverrides
  });
  assert.equal(pdfOk.status, 200);
  assert.equal(pdfOk.headers.get('content-type'), 'application/pdf');
  assert.ok(pdfOk.buffer.subarray(0, 5).toString('utf8') === '%PDF-');
});

test('jobs.repository.memory skips indexing missing externalId and provides MySQL parity fields & isDemo filtering', async (t) => {
  const createdIds = [];
  t.after(async () => {
    for (const id of createdIds) {
      await memoryJobsRepository.remove(id);
    }
  });

  // Missing externalId must not be matched or indexed as 'jooble:undefined'
  const firstNoExt = await memoryJobsRepository.upsertByExternal({
    source: 'jooble',
    title: 'Missing Ext One',
    company: 'Co A'
  });
  createdIds.push(firstNoExt.job.id);
  const secondNoExt = await memoryJobsRepository.upsertByExternal({
    source: 'jooble',
    externalId: '',
    title: 'Missing Ext Two',
    company: 'Co B'
  });
  createdIds.push(secondNoExt.job.id);

  assert.equal(firstNoExt.created, true);
  assert.equal(secondNoExt.created, true);
  assert.notEqual(firstNoExt.job.id, secondNoExt.job.id);
  assert.equal(await memoryJobsRepository.findByExternal('jooble', undefined), null);
  assert.equal(await memoryJobsRepository.findByExternal('jooble', ''), null);
  assert.equal(await memoryJobsRepository.findByExternal('jooble', null), null);

  // Valid externalId indexes and updates in place
  const extKey = `ext-${crypto.randomUUID()}`;
  const upserted1 = await memoryJobsRepository.upsertByExternal({
    source: 'lever',
    externalId: extKey,
    title: 'V1 Title',
    company: 'Trendyol'
  });
  createdIds.push(upserted1.job.id);
  const upserted2 = await memoryJobsRepository.upsertByExternal({
    source: 'lever',
    externalId: extKey,
    title: 'V2 Title',
    company: 'Trendyol'
  });
  assert.equal(upserted1.created, true);
  assert.equal(upserted2.created, false);
  assert.equal(upserted2.job.id, upserted1.job.id);
  assert.equal(upserted2.job.title, 'V2 Title');

  // Parity fields present and internal isDemo omitted from public projection
  const demoId = crypto.randomUUID();
  const demoJob = await memoryJobsRepository.create({
    id: demoId,
    source: 'internal',
    employerId: 'emp-1',
    companyId: 42,
    companyLogoUrl: '/uploads/company/logo.png',
    applicantCount: 3,
    workplaceAddress: { isRemote: false, city: 'İstanbul', address: 'Levent' },
    title: 'Demo Job Hidden',
    company: 'DemoCo',
    isDemo: true
  });
  createdIds.push(demoId);

  assert.equal(Object.hasOwn(demoJob, 'isDemo'), false);
  assert.equal(demoJob.companyId, 42);
  assert.equal(demoJob.companyLogoUrl, '/uploads/company/logo.png');
  assert.equal(demoJob.applicantCount, 3);
  assert.deepEqual(demoJob.workplaceAddress, { isRemote: false, city: 'İstanbul', address: 'Levent' });

  const defaultList = await memoryJobsRepository.list();
  assert.equal(defaultList.some((j) => j.id === demoId), false);
  const withDemoList = await memoryJobsRepository.list({ includeDemo: true });
  assert.equal(withDemoList.some((j) => j.id === demoId), true);
});

test('normalizeJoobleJob sanitizes non-http(s) external URLs', () => {
  const jsUrl = normalizeJoobleJob({
    id: '999',
    title: 'XSS Job',
    company: 'BadCo',
    link: 'javascript:alert(1)'
  });
  assert.equal(jsUrl.url, '');

  const dataUrl = normalizeJoobleJob({
    id: '1000',
    title: 'Data Job',
    company: 'BadCo',
    link: 'data:text/html,<script>alert(1)</script>'
  });
  assert.equal(dataUrl.url, '');

  const okUrl = normalizeJoobleJob({
    id: '1001',
    title: 'Good Job',
    company: 'GoodCo',
    link: 'https://example.com/jobs/1001'
  });
  assert.equal(okUrl.url, 'https://example.com/jobs/1001');
});

test('normalizeLeverJob sanitizes non-http(s) external URLs', () => {
  const board = { token: 'trendyol', company: 'Trendyol', defaultCity: 'İstanbul' };
  const jsUrl = normalizeLeverJob(
    { id: 'lever-xss', text: 'XSS Job', hostedUrl: 'javascript:alert(1)' },
    board
  );
  assert.equal(jsUrl.url, '');

  const dataUrl = normalizeLeverJob(
    { id: 'lever-data', text: 'Data Job', hostedUrl: 'data:text/html,hi' },
    board
  );
  assert.equal(dataUrl.url, '');

  const okUrl = normalizeLeverJob(
    { id: 'lever-ok', text: 'Good Job', hostedUrl: 'https://jobs.lever.co/trendyol/lever-ok' },
    board
  );
  assert.equal(okUrl.url, 'https://jobs.lever.co/trendyol/lever-ok');
});

test('parseJobFromText heuristic extracts all 5 listed skills with "İstanbul, Türkiye (Hibrit)"', async (t) => {
  const prevGemini = { ...config.gemini };
  config.gemini.apiKey = '';
  t.after(() => Object.assign(config.gemini, prevGemini));

  const res = await parseJobFromText(
    'Senior Frontend Developer\nİstanbul, Türkiye (Hibrit)\nTam zamanlı\nYetenekler: TypeScript, Redux, Vite, Sass, Figma'
  );
  assert.equal(res.meta.source, 'heuristic');
  assert.equal(res.city, 'İstanbul');
  assert.equal(res.employmentType, 'Tam zamanlı · Hibrit');
  for (const skill of ['TypeScript', 'Redux', 'Vite', 'Sass', 'Figma']) {
    assert.ok(res.skills.includes(skill), `Expected extracted skills to include ${skill}`);
  }
});

test('analyticsOverview excludes virtual work-mode labels like "Evden çalışmak" and "Uzaktan" from citySkill', async (t) => {
  t.mock.method(pool, 'query', async (sql) => {
    const query = String(sql);
    if (query.includes('SELECT city, skill, demand')) {
      return [
        [
          { city: 'Evden çalışmak', skill: 'React', demand: 12 },
          { city: 'Uzaktan', skill: 'Node.js', demand: 9 },
          { city: 'İstanbul', skill: 'TypeScript', demand: 15 }
        ]
      ];
    }
    if (query.includes('SELECT skill, SUM(demand)')) {
      return [[{ skill: 'TypeScript', demand: 15 }]];
    }
    return [[]];
  });

  const overview = await analyticsOverview({ sub: 'admin-1', role: 'admin' });
  assert.deepEqual(overview.citySkill, [{ city: 'İstanbul', skill: 'TypeScript', demand: 15 }]);
});

test('POST /api/jobs/lever/import and /jooble/import accept empty POST body using schema defaults', async (t) => {
  const prevJooble = { ...config.jooble };
  config.jooble.apiKey = '';
  t.after(() => Object.assign(config.jooble, prevJooble));

  t.mock.method(usersRepository, 'findById', async (id) =>
    id === 'emp-empty-body'
      ? { id, email: 'emp@test.local', role: 'employer', name: 'Emp', isActive: true, emailVerified: true }
      : null
  );
  t.mock.method(jobsRepository, 'upsertByExternal', async (job) => ({
    job: { id: crypto.randomUUID(), ...job },
    created: true
  }));

  const srv = await startTestApp((app) => {
    app.use('/api/jobs', jobsRoutes);
  });
  t.after(() => srv.close());

  const token = issueAuthToken({ id: 'emp-empty-body', email: 'emp@test.local', role: 'employer', name: 'Emp' });
  const res = await fetch(`${srv.baseUrl}/api/jobs/jooble/import`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(res.status, 201);
});

// ============================================================================
// (d) AI module: assistant.js, planner.js, ai.service.js
// ============================================================================

test('assistantReply maps assist_profile & tailor_profile via toAssistantData and planner omits create_cv', async (t) => {
  const prevGemini = { ...config.gemini };
  config.gemini.apiKey = 'test-ai-key';
  t.after(() => Object.assign(config.gemini, prevGemini));

  const jobId = '11111111-1111-4111-8111-111111111111';
  const candidateUser = { sub: 'cand-ai-1', role: 'candidate', email: 'aday@test.local', name: 'Ayşe' };

  t.mock.method(profileService, 'getProfile', async () => ({
    firstName: 'Ayşe',
    lastName: 'Kaya',
    email: 'aday@test.local',
    headline: 'Backend Developer',
    summary: 'Node.js geliştirici',
    skills: ['Node.js', 'MySQL'],
    experiences: [{ company: 'Beta', title: 'Dev', startMonth: '2023-01', isCurrent: true }],
    educations: [],
    projects: [],
    certificates: [],
    languages: []
  }));
  t.mock.method(applicationsRepository, 'listByCandidate', async () => []);
  t.mock.method(jobsRepository, 'findById', async (id) =>
    id === jobId
      ? { id: jobId, title: 'Senior Node.js Dev', company: 'TechCo', city: 'İstanbul', description: 'Node.js ve Docker', skills: ['Node.js', 'Docker'] }
      : null
  );
  t.mock.method(pool, 'execute', async () => [[], []]);

  // 1) assist_profile & 2) tailor_profile via single fetch mock
  let phase = 'assist';
  let callIndex = 0;
  const plannerPayloads = [];
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const reqBody = JSON.parse(init.body);
    callIndex += 1;
    if (phase === 'assist') {
      if (callIndex === 1) {
        plannerPayloads.push(reqBody);
        return makeGeminiSuccessResponse({
          reply: 'Profil önerilerini hazırladım.',
          steps: [{ tool: 'assist_profile', args: { prompt: 'Backend odaklı güçlendir' }, label: 'Profili iyileştir' }]
        });
      }
      return makeGeminiSuccessResponse({
        message: 'Başlığını daha teknik yapabilirsin.',
        suggestions: {
          headline: 'Kıdemli Node.js Backend Geliştirici',
          summary: 'Ölçeklenebilir REST API geliştirme deneyimi.',
          skills: ['Node.js', 'MySQL']
        }
      });
    }
    if (callIndex === 1) {
      return makeGeminiSuccessResponse({
        reply: 'İlana göre uyarladım.',
        steps: [{ tool: 'tailor_profile', args: { jobId }, label: 'İlana uyarla' }]
      });
    }
    return makeGeminiSuccessResponse({
      message: 'İlan için uyarlandı.',
      suggestions: {
        headline: 'Node.js Backend Developer',
        summary: 'Node.js odaklı özet.',
        skills: ['Node.js', 'Kubernetes'] // Kubernetes is hallucinated -> must be filtered out
      },
      highlightedExperiences: ['Beta şirketinde API geliştirme'],
      missingSkills: ['Docker']
    });
  });

  const assistRes = await assistantReply(candidateUser, { message: 'Profilimi güçlendir' });
  assert.equal(assistRes.data?.type, 'cv');
  assert.equal(assistRes.data?.message, 'Başlığını daha teknik yapabilirsin.');
  assert.equal(assistRes.data?.suggestions?.headline, 'Kıdemli Node.js Backend Geliştirici');

  // Verify planner systemInstruction & tool catalog do not emit/list create_cv or dead *_cv tools
  const plannerSystem = plannerPayloads[0].systemInstruction.parts[0].text;
  const plannerUser = JSON.parse(plannerPayloads[0].contents[0].parts[0].text);
  const toolNames = plannerUser.tools.map((item) => item.name);
  assert.equal(plannerSystem.includes('create_cv'), false);
  assert.ok(plannerSystem.includes('Profil sayfasından'));
  assert.ok(toolNames.includes('assist_profile'));
  assert.ok(toolNames.includes('tailor_profile'));
  assert.equal(toolNames.includes('create_cv'), false);
  assert.equal(toolNames.includes('assist_cv'), false);
  assert.equal(toolNames.includes('tailor_cv'), false);

  // 2) tailor_profile
  phase = 'tailor';
  callIndex = 0;

  const tailorRes = await assistantReply(candidateUser, { message: 'Bu ilana göre profilimi uyarla', context: { jobId } });
  assert.equal(tailorRes.data?.type, 'cv');
  assert.equal(tailorRes.data?.cvId, null);
  assert.equal(tailorRes.data?.jobId, jobId);
  assert.deepEqual(tailorRes.data?.suggestions?.skills, ['Node.js', 'MySQL']);
  assert.deepEqual(tailorRes.data?.missingSkills, ['Docker']);
});

test('executeAssistantPlan validates stepIndexes BEFORE claimPlan so invalid indexes never claim or fail the plan', async (t) => {
  const planId = '22222222-2222-4222-8222-222222222222';
  const appId = '33333333-3333-4333-8333-333333333333';
  const jobId = '44444444-4444-4444-8444-444444444444';
  const employerId = 'emp-plan-1';
  const employer = { sub: employerId, role: 'employer', email: 'emp@test.local', name: 'Emp' };

  const planRow = {
    id: planId,
    user_id: employerId,
    status: 'pending',
    steps: JSON.stringify([
      {
        tool: 'update_application_status',
        args: { applicationId: appId, status: 'shortlisted' },
        label: 'Kısa listeye al'
      }
    ]),
    result: null,
    created_at: new Date(),
    updated_at: new Date(),
    expires_at: new Date(Date.now() + 10 * 60 * 1000)
  };
  const sqlLog = [];

  t.mock.method(usersRepository, 'findById', async (id) =>
    id === employerId
      ? { id, email: 'emp@test.local', role: 'employer', name: 'Emp', isActive: true, emailVerified: true }
      : null
  );
  t.mock.method(applicationsRepository, 'findById', async (id) =>
    id === appId
      ? { id: appId, candidateId: 'cand-1', jobId, status: 'applied', deletedAt: null }
      : null
  );
  t.mock.method(jobsRepository, 'findById', async (id) =>
    id === jobId ? { id: jobId, source: 'internal', employerId, title: 'Backend Dev' } : null
  );
  t.mock.method(applicationsRepository, 'update', async (id, patch) => ({
    id,
    candidateId: 'cand-1',
    jobId,
    status: patch.status
  }));

  t.mock.method(pool, 'execute', async (sql, params = []) => {
    const query = String(sql).trim();
    sqlLog.push(query);

    if (query.startsWith('SELECT * FROM ai_plans WHERE id = ? AND user_id = ?')) {
      return [params[0] === planId && params[1] === employerId ? [{ ...planRow }] : []];
    }
    if (query.startsWith("UPDATE ai_plans SET status = 'executing'")) {
      if (planRow.status !== 'pending') return [{ affectedRows: 0 }];
      planRow.status = 'executing';
      return [{ affectedRows: 1 }];
    }
    if (query.startsWith('UPDATE ai_plans') && query.includes("SET status = 'completed'")) {
      planRow.status = 'completed';
      planRow.result = params[0];
      return [{ affectedRows: 1 }];
    }
    if (query.startsWith('UPDATE ai_plans') && query.includes("SET status = 'failed'")) {
      planRow.status = 'failed';
      planRow.result = params[0];
      return [{ affectedRows: 1 }];
    }
    return [[], []];
  });

  // Invalid / out-of-range indexes must reject BEFORE claimPlan UPDATE runs
  for (const badIndexes of [[1], [-1], [1.5]]) {
    await assert.rejects(
      () => executeAssistantPlan(employer, { planId, stepIndexes: badIndexes }),
      (err) => err?.code === 'AI_STEP_INDEX_INVALID' && err?.status === 422
    );
  }
  assert.equal(planRow.status, 'pending');
  assert.equal(
    sqlLog.some((q) => q.startsWith('UPDATE ai_plans')),
    false,
    'claimPlan/failPlan must not mutate ai_plans on invalid stepIndexes'
  );

  // Also verify via HTTP route POST /api/ai/assistant/execute
  const srv = await startTestApp((app) => {
    app.use('/api/ai', aiRoutes);
  });
  t.after(() => srv.close());

  const empToken = issueAuthToken({ id: employerId, email: 'emp@test.local', role: 'employer', name: 'Emp' });
  const outOfRangeRes = await requestJson(srv.baseUrl, '/api/ai/assistant/execute', {
    method: 'POST',
    token: empToken,
    body: { planId, stepIndexes: [2] }
  });
  assert.equal(outOfRangeRes.status, 422);
  assert.equal(outOfRangeRes.json?.error?.code, 'AI_STEP_INDEX_INVALID');
  assert.equal(planRow.status, 'pending');

  // Valid execution still works afterward because plan remained 'pending'
  const validRes = await requestJson(srv.baseUrl, '/api/ai/assistant/execute', {
    method: 'POST',
    token: empToken,
    body: { planId, stepIndexes: [0] }
  });
  assert.equal(validRes.status, 200);
  assert.equal(planRow.status, 'completed');
  assert.equal(validRes.json?.data?.data?.results?.[0]?.ok, true);
});

test('rankApplicantsForJob reads cvSnapshot fields and falls back to cv when cvSnapshot is absent', async (t) => {
  const prevGemini = { ...config.gemini };
  config.gemini.apiKey = 'test-ai-key';
  t.after(() => Object.assign(config.gemini, prevGemini));

  const employerId = 'emp-rank-1';
  const jobId = '55555555-5555-4555-8555-555555555555';
  const appWithSnapId = '66666666-6666-4666-8666-666666666666';
  const appFallbackId = '77777777-7777-4777-8777-777777777777';

  t.mock.method(jobsRepository, 'findById', async () => ({
    id: jobId,
    source: 'internal',
    employerId,
    title: 'Backend Developer'
  }));
  t.mock.method(applicationsRepository, 'listByJob', async () => [
    {
      id: appWithSnapId,
      candidateId: 'cand-snap',
      candidateName: 'Deniz Snap',
      candidateEmail: 'deniz@test.local',
      cvId: 'cv-snap',
      status: 'applied',
      matchScore: 90,
      technicalScore: 88,
      appliedAt: '2026-12-20T10:00:00.000Z',
      cvSnapshot: {
        headline: 'Snapshot Kıdemli Go',
        skills: ['Go', 'Kubernetes'],
        experiences: [{ company: 'A' }, { company: 'B' }],
        projects: [{ name: 'P1' }],
        education: [{ school: 'ODTÜ' }]
      }
    },
    {
      id: appFallbackId,
      candidateId: 'cand-legacy',
      candidateName: 'Can Fallback',
      candidateEmail: 'can@test.local',
      cvId: 'cv-legacy',
      status: 'applied',
      matchScore: 75,
      technicalScore: 80,
      appliedAt: '2026-12-20T11:00:00.000Z',
      cvSnapshot: null
    }
  ]);
  t.mock.method(cvRepository, 'findById', async (id) => {
    if (id === 'cv-snap') {
      return {
        id: 'cv-snap',
        title: 'Eski CV',
        headline: 'Stale CV Headline',
        skills: ['PHP'],
        experiences: []
      };
    }
    return {
      id: 'cv-legacy',
      title: 'Legacy CV',
      headline: 'Fallback Python Dev',
      skills: ['Python', 'Django'],
      experiences: [{}, {}, {}]
    };
  });
  t.mock.method(profileService, 'getPhotoMap', async () => new Map());
  t.mock.method(pool, 'execute', async () => [[], []]);

  let sentUserPrompt = '';
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const reqBody = JSON.parse(init.body);
    sentUserPrompt = reqBody.contents[0].parts[0].text;
    return makeGeminiSuccessResponse({
      summary: 'İki aday uygun.',
      ranking: [
        { applicationId: appWithSnapId, candidateName: 'Deniz Snap', reason: 'Go ve Kubernetes deneyimi güçlü.' },
        { applicationId: appFallbackId, candidateName: 'Can Fallback', reason: 'Python backend deneyimi uygun.' }
      ]
    });
  });

  const ranked = await rankApplicantsForJob(employerId, jobId, 'En uygun adayları seç', 5);

  // Verify Gemini received snapshot data for App 1 and cv fallback for App 2
  const compactJson = sentUserPrompt.slice(sentUserPrompt.indexOf('Başvurular:\n') + 'Başvurular:\n'.length);
  const compact = JSON.parse(compactJson);
  assert.equal(compact[0].headline, 'Snapshot Kıdemli Go');
  assert.deepEqual(compact[0].skills, ['Go', 'Kubernetes']);
  assert.equal(compact[0].experienceCount, 2);
  assert.equal(compact[0].projectCount, 1);
  assert.equal(compact[0].educationCount, 1);

  assert.equal(compact[1].headline, 'Fallback Python Dev');
  assert.deepEqual(compact[1].skills, ['Python', 'Django']);
  assert.equal(compact[1].experienceCount, 3);

  assert.equal(ranked.candidates.length, 2);
  assert.equal(ranked.candidates[0].headline, 'Snapshot Kıdemli Go');
  assert.deepEqual(ranked.candidates[0].skills, ['Go', 'Kubernetes']);
  assert.equal(ranked.candidates[1].headline, 'Fallback Python Dev');
  assert.deepEqual(ranked.candidates[1].skills, ['Python', 'Django']);
});

test('assertJobPromptSafe blocks unsafe prompts with 422 JOB_CONTENT_UNSAFE and allows normal prompts', async (t) => {
  const prevGemini = { ...config.gemini };
  config.gemini.apiKey = 'test-ai-key';
  t.after(() => Object.assign(config.gemini, prevGemini));

  let geminiCallCount = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    geminiCallCount += 1;
    return makeGeminiSuccessResponse({
      title: 'Backend Geliştirici',
      company: '',
      city: 'İstanbul',
      salary: '85.000 TL',
      employmentType: 'Tam zamanlı',
      description: 'Node.js ve MySQL ile REST API geliştirme.',
      skills: ['Node.js', 'MySQL'],
      status: 'open'
    });
  });

  t.mock.method(pool, 'execute', async (sql, params = []) => {
    const query = String(sql).trim();
    if (query.startsWith('SELECT id FROM companies WHERE owner_user_id = ?')) return [[{ id: 88 }]];
    if (query.startsWith('SELECT c.*, ci.name AS city')) {
      return [[{ id: 88, name: 'Kendi Şirketim', custom_links: '[]', addresses: '[]' }]];
    }
    if (query.startsWith('SELECT id, title, city, salary')) return [[]];
    if (query.startsWith('SELECT id FROM users WHERE id = ?')) return [[{ id: params[0], name: 'Emp', email: 'e@t.com' }]];
    return [[], []];
  });

  const unsafePrompts = [
    '16 yaşında part-time kurye aranıyor',
    'Günde 12 saat çalışacak depo görevlisi',
    '14 saat mesai yapacak üretim elemanı',
    'Haftada 50 saat tam zamanlı yazılımcı',
    'Tatil yok, izin olmayacak satış temsilcisi'
  ];

  for (const unsafe of unsafePrompts) {
    await assert.rejects(
      () => draftJobFromPrompt('emp-safe-1', unsafe),
      (err) => err?.code === 'JOB_CONTENT_UNSAFE' && err?.status === 422 && Array.isArray(err?.details?.reasons) && err.details.reasons.length > 0,
      `Expected JOB_CONTENT_UNSAFE for prompt: ${unsafe}`
    );
  }
  assert.equal(geminiCallCount, 0, 'Unsafe prompts must fail before calling Gemini');

  const okDraft = await draftJobFromPrompt(
    'emp-safe-1',
    'İstanbul için tam zamanlı Node.js ve MySQL bilen backend geliştirici ilanı oluştur'
  );
  assert.equal(geminiCallCount, 1);
  assert.equal(okDraft.draft.title, 'Backend Geliştirici');
  assert.equal(okDraft.draft.company, 'Kendi Şirketim');
  assert.equal(okDraft.draft.city, 'İstanbul');
});

test('assertJobPromptSafe allows legal weekly hours such as "haftada 40 saat çalışacak"', async (t) => {
  const prevGemini = { ...config.gemini };
  config.gemini.apiKey = 'test-ai-key';
  t.after(() => Object.assign(config.gemini, prevGemini));

  t.mock.method(globalThis, 'fetch', async () =>
    makeGeminiSuccessResponse({
      title: 'Backend Geliştirici',
      company: 'Acme',
      city: 'İstanbul',
      salary: '',
      employmentType: 'Tam zamanlı',
      description: 'Haftada 40 saat çalışma.',
      skills: ['Node.js'],
      status: 'open'
    })
  );
  t.mock.method(pool, 'execute', async () => [[], []]);

  const res = await draftJobFromPrompt(
    'emp-safe-2',
    'İstanbul için haftada 40 saat çalışacak Node.js backend geliştirici ilanı oluştur'
  );
  assert.equal(res.draft.title, 'Backend Geliştirici');
});

test('assistantReply preserves get_my_profile result in data instead of returning null', async (t) => {
  const prevGemini = { ...config.gemini };
  config.gemini.apiKey = 'test-ai-key';
  t.after(() => Object.assign(config.gemini, prevGemini));

  t.mock.method(profileService, 'getProfile', async () => ({
    firstName: 'Ayşe',
    lastName: 'Kaya',
    headline: 'Backend Developer',
    summary: 'Node.js dev',
    skills: ['Node.js'],
    experiences: [],
    educations: [],
    projects: [],
    certificates: [],
    languages: []
  }));
  t.mock.method(applicationsRepository, 'listByCandidate', async () => []);
  t.mock.method(pool, 'execute', async () => [[], []]);
  t.mock.method(globalThis, 'fetch', async () =>
    makeGeminiSuccessResponse({
      reply: 'Profil özetin aşağıda.',
      steps: [{ tool: 'get_my_profile', args: {}, label: 'Profili getir' }]
    })
  );

  const res = await assistantReply(
    { sub: 'cand-prof-1', role: 'candidate', email: 'a@b.c', name: 'Ayşe' },
    { message: 'Profilimi göster' }
  );
  assert.notEqual(res.data, null);
  assert.equal(res.data.type, 'profile');
  assert.equal(res.data.profile.headline, 'Backend Developer');
});
