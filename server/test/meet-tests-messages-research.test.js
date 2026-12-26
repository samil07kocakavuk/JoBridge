import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { google } from 'googleapis';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { errorHandler } from '../src/middleware/error.js';
import { issueAuthToken } from '../src/modules/auth/google-auth.service.js';
import { usersRepository } from '../src/modules/users/users.repository.js';
import { applicationsRepository } from '../src/modules/applications/applications.repository.js';
import { applicationsRepository as memoryApplicationsRepository } from '../src/modules/applications/applications.repository.memory.js';
import { jobsRepository } from '../src/modules/jobs/jobs.repository.js';
import { meetRepository } from '../src/modules/meet/meet.repository.js';
import {
  createMeetMeeting,
  sanitizeReturnOrigin,
  sanitizeReturnPath
} from '../src/modules/meet/meet.service.js';
import applicationsRoutes from '../src/modules/applications/applications.routes.js';
import { submitTest } from '../src/modules/tests/technical-test.service.js';
import messagesRoutes from '../src/modules/messages/messages.routes.js';
import * as messagesService from '../src/modules/messages/messages.service.js';
import researchRoutes from '../src/modules/research/research.routes.js';
import * as researchService from '../src/modules/research/research.service.js';
import { generateJson } from '../src/integrations/gemini/client.js';
import { searchJooble } from '../src/integrations/jooble/jooble.client.js';
import eventsRoutes from '../src/modules/events/events.routes.js';
import { profileService } from '../src/modules/profile/profile.service.js';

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
    close: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections?.();
        server.close((err) => (err ? reject(err) : resolve()));
      })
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
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

// ---------------------------------------------------------------------------
// (a) Meet service: IDOR / missing / trashed applicationId & return sanitization
// ---------------------------------------------------------------------------

test('createMeetMeeting rejects missing, trashed, and foreign applicationId before Google/DB/notification calls', async (t) => {
  const prevGoogle = { ...config.google };
  config.google.clientId = 'test-client-id';
  config.google.clientSecret = 'test-client-secret';
  config.google.redirectUri = 'http://localhost:3100/auth/google/callback';
  t.after(() => {
    Object.assign(config.google, prevGoogle);
  });

  const apps = new Map([
    ['app-trashed', { id: 'app-trashed', jobId: 'job-emp-1', candidateId: 'cand-1', deletedAt: '2026-12-01T00:00:00.000Z' }],
    ['app-foreign', { id: 'app-foreign', jobId: 'job-emp-2', candidateId: 'cand-1', deletedAt: null }],
    ['app-external', { id: 'app-external', jobId: 'job-ext', candidateId: 'cand-1', deletedAt: null }],
    ['app-no-job', { id: 'app-no-job', jobId: 'job-missing', candidateId: 'cand-1', deletedAt: null }]
  ]);
  const jobs = new Map([
    ['job-emp-1', { id: 'job-emp-1', source: 'internal', employerId: 'emp-1' }],
    ['job-emp-2', { id: 'job-emp-2', source: 'internal', employerId: 'emp-2' }],
    ['job-ext', { id: 'job-ext', source: 'jooble', employerId: 'emp-1' }]
  ]);

  t.mock.method(applicationsRepository, 'findById', async (id) => apps.get(id) ?? null);
  t.mock.method(jobsRepository, 'findById', async (id) => jobs.get(id) ?? null);

  const getUserTokenSpy = t.mock.method(meetRepository, 'getUserToken', async () => ({
    refresh_token: 'rt',
    organizer: 'org@example.com'
  }));
  const upsertSpy = t.mock.method(meetRepository, 'upsertInterview', async (rec) => rec);
  const calendarSpy = t.mock.method(google, 'calendar', () => {
    throw new Error('calendar must not be called');
  });
  const oauth2Spy = t.mock.method(google.auth, 'OAuth2', function () {
    throw new Error('OAuth2 must not be constructed');
  });
  const poolSpy = t.mock.method(pool, 'execute', async () => [[], []]);

  const input = {
    title: 'Teknik Mülakat',
    description: 'Görüşme',
    startAt: '2026-12-26T10:00:00.000Z',
    endAt: '2026-12-26T10:30:00.000Z',
    attendees: ['cand@example.com']
  };

  await assert.rejects(
    () => createMeetMeeting(input, { employerId: 'emp-1', applicationId: 'app-missing' }),
    (err) => err?.code === 'APPLICATION_NOT_FOUND' && err?.status === 404
  );

  await assert.rejects(
    () => createMeetMeeting(input, { employerId: 'emp-1', applicationId: 'app-trashed' }),
    (err) => err?.code === 'APPLICATION_NOT_FOUND' && err?.status === 404
  );

  await assert.rejects(
    () => createMeetMeeting(input, { employerId: 'emp-1', applicationId: 'app-no-job' }),
    (err) => err?.code === 'JOB_NOT_FOUND' && err?.status === 404
  );

  await assert.rejects(
    () => createMeetMeeting(input, { employerId: 'emp-1', applicationId: 'app-foreign' }),
    (err) => err?.code === 'JOB_FORBIDDEN' && err?.status === 403
  );

  await assert.rejects(
    () => createMeetMeeting(input, { employerId: 'emp-1', applicationId: 'app-external' }),
    (err) => err?.code === 'JOB_FORBIDDEN' && err?.status === 403
  );

  assert.equal(getUserTokenSpy.mock.callCount(), 0);
  assert.equal(upsertSpy.mock.callCount(), 0);
  assert.equal(calendarSpy.mock.callCount(), 0);
  assert.equal(oauth2Spy.mock.callCount(), 0);
  assert.equal(poolSpy.mock.callCount(), 0);
});

test('sanitizeReturnOrigin ignores wildcard and unknown origins; sanitizeReturnPath blocks unsafe paths', (t) => {
  const prevCors = config.corsOrigin;
  const prevRedirect = config.google.redirectUri;
  t.after(() => {
    config.corsOrigin = prevCors;
    config.google.redirectUri = prevRedirect;
  });

  config.corsOrigin = ['*', 'https://app.jobridge.local', 'ftp://ignored.local'];
  config.google.redirectUri = 'https://api.jobridge.local/auth/google/callback';

  assert.equal(sanitizeReturnOrigin('https://app.jobridge.local/some/path'), 'https://app.jobridge.local');
  assert.equal(sanitizeReturnOrigin('https://evil.example.com'), 'https://app.jobridge.local');
  assert.equal(sanitizeReturnOrigin('*'), 'https://app.jobridge.local');
  assert.equal(sanitizeReturnOrigin('javascript:alert(1)'), 'https://app.jobridge.local');
  assert.equal(sanitizeReturnOrigin(null), 'https://app.jobridge.local');

  // When corsOrigin only has '*', falls back to redirectUri origin (never '*')
  config.corsOrigin = ['*'];
  assert.equal(sanitizeReturnOrigin('https://evil.example.com'), 'https://api.jobridge.local');
  assert.equal(sanitizeReturnOrigin('*'), 'https://api.jobridge.local');

  // When both are empty/invalid, falls back to http://localhost:5173
  config.corsOrigin = ['*'];
  config.google.redirectUri = '';
  assert.equal(sanitizeReturnOrigin('https://evil.example.com'), 'http://localhost:5173');

  // sanitizeReturnPath
  assert.equal(sanitizeReturnPath('/employer/meet?tab=upcoming'), '/employer/meet?tab=upcoming');
  assert.equal(sanitizeReturnPath('  /jobs/123  '), '/jobs/123');
  assert.equal(sanitizeReturnPath('//evil.com'), '/meet');
  assert.equal(sanitizeReturnPath('/\\evil.com'), '/meet');
  assert.equal(sanitizeReturnPath('/meet\\evil'), '/meet');
  assert.equal(sanitizeReturnPath('https://evil.com/phish'), '/meet');
  assert.equal(sanitizeReturnPath('http://evil.com/phish'), '/meet');
  assert.equal(sanitizeReturnPath('/meet\r\nSet-Cookie: a=b'), '/meet');
  assert.equal(sanitizeReturnPath('/meet\n'), '/meet');
  assert.equal(sanitizeReturnPath('/meet\0'), '/meet');
  assert.equal(sanitizeReturnPath(''), '/meet');
  assert.equal(sanitizeReturnPath(null), '/meet');
});

// ---------------------------------------------------------------------------
// (b) Applications: email verification on trash/restore/permanent & memory repo parity
// ---------------------------------------------------------------------------

test('applications trash/restore/permanent routes require verified email for employers', async (t) => {
  const unverifiedEmployer = {
    id: 'emp-unverified-app',
    email: 'emp@example.com',
    role: 'employer',
    name: 'Emp',
    isActive: true,
    emailVerified: false
  };
  t.mock.method(usersRepository, 'findById', async (id) =>
    id === unverifiedEmployer.id ? { ...unverifiedEmployer } : null
  );

  const srv = await startTestApp((app) => {
    app.use('/api/applications', applicationsRoutes);
  });
  t.after(() => srv.close());

  const token = issueAuthToken(unverifiedEmployer);
  const appId = '22222222-2222-4222-8222-222222222222';

  for (const [method, path] of [
    ['POST', `/api/applications/${appId}/trash`],
    ['POST', `/api/applications/${appId}/restore`],
    ['DELETE', `/api/applications/${appId}/permanent`]
  ]) {
    const res = await requestJson(srv.baseUrl, path, { method, token });
    assert.equal(res.status, 403, `Expected 403 for ${method} ${path}`);
    assert.equal(res.json?.error?.code, 'EMAIL_VERIFICATION_REQUIRED');
  }
});

test('applications.repository.memory supports softDelete, restore, permanentDelete, purgeExpiredTrash, and visibility filtering', async (t) => {
  const jobs = new Map([
    ['mem-job-1', { id: 'mem-job-1', source: 'internal', employerId: 'mem-emp-1', title: 'Backend', company: 'Co', city: 'Istanbul', status: 'open' }],
    ['mem-job-2', { id: 'mem-job-2', source: 'internal', employerId: 'mem-emp-2', title: 'Frontend', company: 'Other', city: 'Ankara', status: 'open' }]
  ]);
  t.mock.method(jobsRepository, 'findById', async (id) => jobs.get(id) ?? null);

  const createdIds = [];
  t.after(async () => {
    for (const id of createdIds) {
      await memoryApplicationsRepository.softDelete(id, new Date(0).toISOString());
      await memoryApplicationsRepository.permanentDelete(id);
    }
  });

  const baseApp = (id, jobId, candidateId, matchScore) => ({
    id,
    jobId,
    candidateId,
    candidateName: 'Aday',
    candidateEmail: 'aday@example.com',
    status: 'applied',
    matchScore,
    appliedAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z'
  });

  await memoryApplicationsRepository.create(baseApp('mem-app-1', 'mem-job-1', 'mem-cand-1', 80));
  await memoryApplicationsRepository.create(baseApp('mem-app-2', 'mem-job-1', 'mem-cand-2', 70));
  await memoryApplicationsRepository.create(baseApp('mem-app-3', 'mem-job-2', 'mem-cand-1', 60));
  createdIds.push('mem-app-1', 'mem-app-2', 'mem-app-3');

  // permanentDelete must NOT delete an active (non-trashed) application
  await memoryApplicationsRepository.permanentDelete('mem-app-1');
  assert.ok(await memoryApplicationsRepository.findById('mem-app-1'));

  // softDelete hides from listByJob and listByEmployer, shows in listTrashByEmployer,
  // and keeps candidate view visible until permanentDelete
  const deletedAt = new Date().toISOString();
  await memoryApplicationsRepository.softDelete('mem-app-1', deletedAt);

  const candApps = await memoryApplicationsRepository.listByCandidate('mem-cand-1');
  assert.deepEqual(candApps.map((a) => a.id).sort(), ['mem-app-1', 'mem-app-3']);

  const jobApps = await memoryApplicationsRepository.listByJob('mem-job-1');
  assert.deepEqual(jobApps.map((a) => a.id), ['mem-app-2']);

  const empActive = await memoryApplicationsRepository.listByEmployer('mem-emp-1');
  assert.deepEqual(empActive.map((a) => a.id), ['mem-app-2']);

  const empTrash = await memoryApplicationsRepository.listTrashByEmployer('mem-emp-1');
  assert.deepEqual(empTrash.map((a) => a.id), ['mem-app-1']);

  // restore brings it back
  await memoryApplicationsRepository.restore('mem-app-1', new Date().toISOString());
  assert.equal((await memoryApplicationsRepository.findById('mem-app-1')).deletedAt, null);
  assert.equal((await memoryApplicationsRepository.listByEmployer('mem-emp-1')).length, 2);
  assert.equal((await memoryApplicationsRepository.listTrashByEmployer('mem-emp-1')).length, 0);

  // permanentDelete removes trashed item
  await memoryApplicationsRepository.softDelete('mem-app-1', deletedAt);
  await memoryApplicationsRepository.permanentDelete('mem-app-1');
  assert.equal(await memoryApplicationsRepository.findById('mem-app-1'), null);

  // purgeExpiredTrash deletes only expired items
  const oldDeletedAt = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
  const recentDeletedAt = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
  await memoryApplicationsRepository.softDelete('mem-app-2', oldDeletedAt);
  await memoryApplicationsRepository.softDelete('mem-app-3', recentDeletedAt);

  const purged = await memoryApplicationsRepository.purgeExpiredTrash(30);
  assert.equal(purged, 1);
  assert.equal(await memoryApplicationsRepository.findById('mem-app-2'), null);
  assert.ok(await memoryApplicationsRepository.findById('mem-app-3'));
});

// ---------------------------------------------------------------------------
// (c) Technical test service: concurrent submit, score preservation, expired test
// ---------------------------------------------------------------------------

test('submitTest rejects expired test with TEST_EXPIRED and concurrent submit with 409 TEST_ALREADY_SUBMITTED', async (t) => {
  const prevGeminiKey = config.gemini.apiKey;
  config.gemini.apiKey = '';
  t.after(() => {
    config.gemini.apiKey = prevGeminiKey;
  });

  const appRecord = {
    id: 'test-app-1',
    jobId: 'test-job-1',
    candidateId: 'test-cand-1',
    candidateName: 'Aday',
    deletedAt: null
  };
  t.mock.method(applicationsRepository, 'findById', async (id) =>
    id === appRecord.id ? appRecord : null
  );
  t.mock.method(jobsRepository, 'findById', async () => ({
    id: 'test-job-1',
    source: 'internal',
    employerId: 'test-emp-1'
  }));

  // 1) Expired test
  const expiredTestRow = {
    id: 'tt-expired',
    application_id: 'test-app-1',
    attempt_no: 1,
    status: 'in_progress',
    question_ids: JSON.stringify([1]),
    expires_at: new Date(Date.now() - 10_000)
  };
  const executedQueries = [];
  t.mock.method(pool, 'execute', async (sql, params) => {
    executedQueries.push({ sql: String(sql), params });
    if (String(sql).includes('FROM technical_tests')) {
      return [[expiredTestRow]];
    }
    return [{ affectedRows: 1 }];
  });

  await assert.rejects(
    () => submitTest('test-cand-1', 'test-app-1', []),
    (err) => err?.code === 'TEST_EXPIRED' && err?.status === 400
  );
  assert.ok(
    executedQueries.some((q) => q.sql.includes("UPDATE technical_tests SET status = 'expired'")),
    'Expected expired test status update'
  );

  // 2) Concurrent submit -> affectedRows: 0 -> 409 TEST_ALREADY_SUBMITTED
  const activeTestRow = {
    id: 'tt-active',
    application_id: 'test-app-1',
    attempt_no: 1,
    status: 'in_progress',
    question_ids: JSON.stringify([1]),
    expires_at: new Date(Date.now() + 60_000)
  };
  t.mock.method(pool, 'execute', async (sql) => {
    const q = String(sql);
    if (q.includes('FROM technical_tests')) return [[activeTestRow]];
    if (q.includes('FROM question_bank')) {
      return [[{ id: 1, skill: 'JS', kind: 'single', prompt: 'Q1', options: '["A) 1","B) 2"]', correct_option: 'A', answer_key: null, points: 1 }]];
    }
    return [{ affectedRows: 1 }];
  });

  let rolledBack = false;
  let released = false;
  t.mock.method(pool, 'getConnection', async () => ({
    async beginTransaction() {},
    async execute(sql) {
      if (String(sql).includes('UPDATE technical_tests')) {
        return [{ affectedRows: 0 }];
      }
      return [[]];
    },
    async commit() {
      throw new Error('Must not commit on concurrent conflict');
    },
    async rollback() {
      rolledBack = true;
    },
    release() {
      released = true;
    }
  }));

  await assert.rejects(
    () => submitTest('test-cand-1', 'test-app-1', [{ questionId: 1, answer: 'A' }]),
    (err) => err?.code === 'TEST_ALREADY_SUBMITTED' && err?.status === 409
  );
  assert.equal(rolledBack, true);
  assert.equal(released, true);
});

test('submitTest overwrites technical_score and technical_verified_at with the latest attempt score', async (t) => {
  const prevGeminiKey = config.gemini.apiKey;
  config.gemini.apiKey = '';
  t.after(() => {
    config.gemini.apiKey = prevGeminiKey;
  });

  t.mock.method(applicationsRepository, 'findById', async () => ({
    id: 'test-app-2',
    jobId: 'test-job-2',
    candidateId: 'test-cand-2',
    candidateName: 'Aday',
    deletedAt: null
  }));
  t.mock.method(jobsRepository, 'findById', async () => ({
    id: 'test-job-2',
    source: 'internal',
    employerId: null // skip notification insert
  }));

  const activeTestRow = {
    id: 'tt-attempt-2',
    application_id: 'test-app-2',
    attempt_no: 2,
    status: 'in_progress',
    question_ids: JSON.stringify([1, 2]),
    expires_at: new Date(Date.now() + 60_000)
  };
  t.mock.method(pool, 'execute', async (sql) => {
    const q = String(sql);
    if (q.includes('FROM technical_tests')) return [[activeTestRow]];
    if (q.includes('FROM question_bank')) {
      return [[
        { id: 1, skill: 'JS', kind: 'single', prompt: 'Q1', options: '["A) 1","B) 2"]', correct_option: 'A', answer_key: null, points: 1 },
        { id: 2, skill: 'JS', kind: 'single', prompt: 'Q2', options: '["A) 1","B) 2"]', correct_option: 'B', answer_key: null, points: 1 }
      ]];
    }
    return [{ affectedRows: 1 }];
  });

  let updatedScore = null;
  let committed = false;
  t.mock.method(pool, 'getConnection', async () => ({
    async beginTransaction() {},
    async execute(sql, params) {
      const q = String(sql);
      if (q.includes('UPDATE technical_tests')) return [{ affectedRows: 1 }];
      if (q.includes('UPDATE applications')) {
        updatedScore = params?.[0];
      }
      return [{ affectedRows: 1 }];
    },
    async commit() {
      committed = true;
    },
    async rollback() {},
    release() {}
  }));

  // Answer 0/2 -> score = 0 overwrites previous score
  const result = await submitTest('test-cand-2', 'test-app-2', [
    { questionId: 1, answer: 'B' },
    { questionId: 2, answer: 'A' }
  ]);
  assert.equal(result.score, 0);
  assert.equal(committed, true);
  assert.equal(updatedScore, 0, 'Latest attempt score must overwrite technical_score');
});

// ---------------------------------------------------------------------------
// (d) Messages: block/unblock verification, conversation dedup+backfill, email privacy
// ---------------------------------------------------------------------------

test('messages block/unblock routes return 403 EMAIL_VERIFICATION_REQUIRED for unverified employers', async (t) => {
  const unverifiedEmployer = {
    id: 'msg-emp-unverified',
    email: 'emp@example.com',
    role: 'employer',
    name: 'Emp',
    isActive: true,
    emailVerified: false
  };
  t.mock.method(usersRepository, 'findById', async (id) =>
    id === unverifiedEmployer.id ? { ...unverifiedEmployer } : null
  );

  const srv = await startTestApp((app) => {
    app.use('/api/conversations', messagesRoutes);
  });
  t.after(() => srv.close());

  const token = issueAuthToken(unverifiedEmployer);
  const convId = '33333333-3333-4333-8333-333333333333';

  for (const method of ['POST', 'DELETE']) {
    const res = await requestJson(srv.baseUrl, `/api/conversations/${convId}/block`, { method, token });
    assert.equal(res.status, 403);
    assert.equal(res.json?.error?.code, 'EMAIL_VERIFICATION_REQUIRED');
  }
});

test('startConversation reuses existing (job_id, candidate_id) conversation and backfills application_id', async (t) => {
  const appId = 'app-backfill-1';
  const jobId = 'job-backfill-1';
  const candId = 'cand-backfill-1';
  const empId = 'emp-backfill-1';
  const existingConvId = 'conv-existing-1';

  t.mock.method(applicationsRepository, 'findById', async (id) =>
    id === appId ? { id: appId, jobId, candidateId: candId } : null
  );
  t.mock.method(jobsRepository, 'findById', async (id) =>
    id === jobId ? { id: jobId, source: 'internal', employerId: empId } : null
  );

  const backfillCalls = [];
  let insertCalled = false;
  t.mock.method(pool, 'execute', async (sql, params = []) => {
    const q = String(sql);
    if (q.includes('SELECT id, application_id') && q.includes('FROM conversations')) {
      return [[{ id: existingConvId, application_id: null }]];
    }
    if (q.includes('UPDATE conversations SET application_id = ?')) {
      backfillCalls.push(params);
      return [{ affectedRows: 1 }];
    }
    if (q.includes('INSERT INTO conversations')) {
      insertCalled = true;
    }
    return [[], []];
  });

  const result = await messagesService.startConversation(
    { sub: empId, role: 'employer' },
    { applicationId: appId }
  );

  assert.deepEqual(result, { id: existingConvId, created: false });
  assert.equal(insertCalled, false);
  assert.deepEqual(backfillCalls, [[appId, existingConvId]]);
});

test('messages service masks candidateEmail for non-candidate viewers when privacy.email === only_me', async (t) => {
  const candId = 'cand-priv-1';
  const empId = 'emp-priv-1';
  const convId = 'conv-priv-1';

  const row = {
    id: convId,
    application_id: 'app-1',
    application_status: 'applied',
    blocked_by_employer_at: null,
    resolved_job_id: 'job-1',
    candidate_id: candId,
    employer_id: empId,
    job_title: 'Dev',
    job_company: 'Co',
    company_name: 'Co',
    company_logo_path: null,
    candidate_name: 'Gizli Aday',
    candidate_email: 'secret@example.com',
    candidate_photo: null,
    candidate_headline: 'Engineer',
    candidate_privacy: JSON.stringify({ email: 'only_me' }),
    employer_name: 'IK',
    employer_email: 'ik@co.com',
    last_body: 'Merhaba',
    last_sender_id: candId,
    last_at: new Date('2026-12-20T10:00:00.000Z'),
    unread: 0,
    updated_at: new Date('2026-12-20T10:00:00.000Z')
  };

  t.mock.method(pool, 'execute', async (sql) => {
    const q = String(sql);
    if (q.includes('FROM conversations c')) return [[row]];
    if (q.includes('SELECT * FROM conversations WHERE id = ?')) {
      return [[{ id: convId, candidate_id: candId, employer_id: empId, application_id: 'app-1', job_id: 'job-1' }]];
    }
    return [[], []];
  });

  t.mock.method(profileService, 'getProfile', async () => ({
    userId: candId,
    name: 'Gizli Aday',
    email: 'secret@example.com',
    phone: '+905551112233',
    address: 'Secret St',
    birthday: '2000-01-01',
    privacy: { email: 'only_me', phone: 'employers', address: 'only_me', birthday: 'only_me' }
  }));

  const empList = await messagesService.listConversations(empId);
  assert.equal(empList[0].candidateEmail, '');

  const candList = await messagesService.listConversations(candId);
  assert.equal(candList[0].candidateEmail, 'secret@example.com');

  const empProfile = await messagesService.getConversationCandidateProfile(
    { sub: empId, role: 'employer' },
    convId
  );
  assert.equal(empProfile.email, '');
  assert.equal(empProfile.phone, '+905551112233');
});

// ---------------------------------------------------------------------------
// (e) Research, Gemini AbortSignal, Jooble cache, SSE ready payload
// ---------------------------------------------------------------------------

test('GET /api/research/opportunities?q[]=x returns 400 and applyToOpportunity rejects expired deadline with 409', async (t) => {
  const srv = await startTestApp((app) => {
    app.use('/api/research', researchRoutes);
  });
  t.after(() => srv.close());

  const badQueryRes = await requestJson(srv.baseUrl, '/api/research/opportunities?q[]=x');
  assert.equal(badQueryRes.status, 400);
  assert.equal(badQueryRes.json?.error?.code, 'VALIDATION_ERROR');

  t.mock.method(pool, 'execute', async (sql) => {
    if (String(sql).includes('FROM research_opportunities ro')) {
      return [[{
        id: 'res-opp-1',
        title: 'AI Lab',
        type: 'internship',
        field: 'AI',
        country: 'TR',
        city: 'Istanbul',
        remote: 0,
        description: 'Desc',
        deadline: '2020-01-01',
        status: 'open',
        source: 'internal',
        verified: 1,
        institution_id: 'inst-1',
        institution_name: 'Uni',
        institution_country: 'TR',
        institution_verified: 1,
        lab_id: null,
        created_at: new Date('2020-01-01T00:00:00.000Z')
      }]];
    }
    return [[], []];
  });

  await assert.rejects(
    () => researchService.applyToOpportunity('cand-res-1', 'res-opp-1', 'Niyet'),
    (err) => err?.code === 'RESEARCH_OPPORTUNITY_EXPIRED' && err?.status === 409
  );
});

test('PATCH and DELETE /api/research/employer/opportunities/:id enforce ownership and update/delete cleanly', async (t) => {
  const owner = {
    id: 'emp-res-owner',
    email: 'owner@test.local',
    role: 'candidate',
    isAcademic: true,
    name: 'Owner',
    isActive: true,
    emailVerified: true
  };
  const other = {
    id: 'emp-res-other',
    email: 'other@test.local',
    role: 'candidate',
    isAcademic: true,
    name: 'Other',
    isActive: true,
    emailVerified: true
  };
  const employer = {
    id: 'emp-res-normal',
    email: 'employer@test.local',
    role: 'employer',
    isAcademic: false,
    name: 'Employer',
    isActive: true,
    emailVerified: true
  };

  t.mock.method(usersRepository, 'findById', async (id) => {
    if (id === owner.id) return { ...owner };
    if (id === other.id) return { ...other };
    if (id === employer.id) return { ...employer };
    return null;
  });

  const existingRow = {
    id: 'opp-edit-1',
    institution_id: 'inst-edit-1',
    lab_id: null,
    created_by: owner.id,
    title: 'Initial Title',
    type: 'Research Assistant',
    field: 'AI',
    country: 'Türkiye',
    city: 'İstanbul',
    remote: 0,
    description: 'Uzun akademik ilan açıklaması en az 20 karakter.',
    degree_level: 'Lisans',
    language: 'İngilizce',
    funding: '',
    deadline: null,
    official_url: '',
    source: 'internal',
    verified: 0,
    status: 'open',
    institution_name: 'İTÜ',
    institution_country: 'Türkiye',
    institution_city: 'İstanbul',
    institution_website: '',
    institution_about: '',
    institution_verified: 0,
    created_at: new Date('2026-12-20T10:00:00.000Z')
  };

  const executedQueries = [];
  t.mock.method(pool, 'execute', async (sql) => {
    const q = String(sql);
    if (q.includes('SELECT * FROM research_opportunities WHERE id = ?')) {
      return [[{ ...existingRow }]];
    }
    if (q.includes('SELECT id, created_by FROM research_opportunities WHERE id = ?')) {
      return [[{ id: existingRow.id, created_by: existingRow.created_by }]];
    }
    if (q.includes('FROM research_opportunities ro')) {
      return [[{ ...existingRow, status: 'closed' }]];
    }
    return [[], []];
  });

  t.mock.method(pool, 'getConnection', async () => ({
    beginTransaction: async () => {},
    execute: async (sql, params = []) => {
      executedQueries.push({ sql: String(sql), params });
      return [{ affectedRows: 1 }];
    },
    commit: async () => {},
    rollback: async () => {},
    release: () => {}
  }));

  const srv = await startTestApp((app) => {
    app.use('/api/research', researchRoutes);
  });
  t.after(() => srv.close());

  const ownerToken = issueAuthToken(owner);
  const otherToken = issueAuthToken(other);
  const employerToken = issueAuthToken(employer);

  const employerBlocked = await requestJson(srv.baseUrl, '/api/research/employer/opportunities/opp-edit-1', {
    method: 'PATCH',
    token: employerToken,
    body: { status: 'closed' }
  });
  assert.equal(employerBlocked.status, 403);

  const forbiddenPatch = await requestJson(srv.baseUrl, '/api/research/employer/opportunities/opp-edit-1', {
    method: 'PATCH',
    token: otherToken,
    body: { status: 'closed' }
  });
  assert.equal(forbiddenPatch.status, 403);

  const okPatch = await requestJson(srv.baseUrl, '/api/research/employer/opportunities/opp-edit-1', {
    method: 'PATCH',
    token: ownerToken,
    body: { status: 'closed' }
  });
  assert.equal(okPatch.status, 200);
  assert.equal(okPatch.json?.data?.status, 'closed');

  const forbiddenDelete = await requestJson(srv.baseUrl, '/api/research/employer/opportunities/opp-edit-1', {
    method: 'DELETE',
    token: otherToken
  });
  assert.equal(forbiddenDelete.status, 403);

  const okDelete = await requestJson(srv.baseUrl, '/api/research/employer/opportunities/opp-edit-1', {
    method: 'DELETE',
    token: ownerToken
  });
  assert.equal(okDelete.status, 204);
  assert.ok(executedQueries.some((q) => q.sql.includes('DELETE FROM research_opportunities WHERE id = ?')));
});

test('Gemini generateJson uses a fresh AbortSignal per retry attempt', async (t) => {
  const prevGemini = { ...config.gemini };
  config.gemini.apiKey = 'test-gemini-key';
  config.gemini.model = 'gemini-test-primary';
  config.gemini.fallbackModel = 'gemini-test-fallback';
  t.after(() => {
    Object.assign(config.gemini, prevGemini);
  });

  const capturedSignals = [];
  let callCount = 0;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    callCount += 1;
    capturedSignals.push(options?.signal);
    if (callCount === 1) {
      throw new Error('transient network failure');
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }]
        };
      }
    };
  });

  const result = await generateJson({
    systemInstruction: 'sys',
    userPrompt: 'usr'
  });
  assert.deepEqual(result, { ok: true });
  assert.equal(capturedSignals.length, 2);
  assert.ok(capturedSignals[0] instanceof AbortSignal);
  assert.ok(capturedSignals[1] instanceof AbortSignal);
  assert.notEqual(capturedSignals[0], capturedSignals[1]);
});

test('Jooble searchJooble bounds cache at 200 entries and prunes expired entries', async (t) => {
  const prevJooble = { ...config.jooble };
  config.jooble.apiKey = 'test-jooble-key';
  config.jooble.baseUrl = 'https://jooble.test.local';
  t.after(() => {
    Object.assign(config.jooble, prevJooble);
  });

  let now = 1_700_000_000_000;
  t.mock.method(Date, 'now', () => now);

  let fetchCalls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    fetchCalls += 1;
    return {
      ok: true,
      status: 200,
      async json() {
        return { totalCount: 1, jobs: [{ id: fetchCalls, title: `Job ${fetchCalls}` }] };
      }
    };
  });

  // Insert 205 unique queries with unique prefix so cache keys don't collide with other tests
  const prefix = `bound-${Math.random().toString(36).slice(2)}`;
  for (let i = 0; i < 205; i += 1) {
    const res = await searchJooble({ keywords: `${prefix}-${i}` });
    assert.equal(res.cached, false);
  }
  assert.equal(fetchCalls, 205);

  // Recent entry (#204) must still be cached
  const recentHit = await searchJooble({ keywords: `${prefix}-204` });
  assert.equal(recentHit.cached, true);
  assert.equal(fetchCalls, 205);

  // Oldest entry (#0) was evicted when cache reached 200
  const evictedMiss = await searchJooble({ keywords: `${prefix}-0` });
  assert.equal(evictedMiss.cached, false);
  assert.equal(fetchCalls, 206);

  // Advance past 10-minute TTL -> #204 is expired and re-fetched
  now += 10 * 60 * 1000 + 1;
  const expiredMiss = await searchJooble({ keywords: `${prefix}-204` });
  assert.equal(expiredMiss.cached, false);
  assert.equal(fetchCalls, 207);
});

test('GET /api/events/stream SSE ready payload omits connections field', async (t) => {
  const user = {
    id: 'sse-user-1',
    email: 'sse@example.com',
    role: 'candidate',
    name: 'SSE User',
    isActive: true,
    emailVerified: true
  };
  t.mock.method(usersRepository, 'findById', async (id) =>
    id === user.id ? { ...user } : null
  );

  const srv = await startTestApp((app) => {
    app.use('/api/events', eventsRoutes);
  });
  t.after(() => srv.close());

  const token = issueAuthToken(user);
  const controller = new AbortController();
  t.after(() => controller.abort());

  const res = await fetch(`${srv.baseUrl}/api/events/stream`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: controller.signal
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let readyPayload = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const match = buffer.match(/event: ready\ndata: ([^\n]+)\n/);
    if (match) {
      readyPayload = JSON.parse(match[1]);
      break;
    }
  }

  controller.abort();
  await reader.cancel().catch(() => {});

  assert.ok(readyPayload, 'Expected SSE ready event payload');
  assert.equal(readyPayload.userId, user.id);
  assert.equal(Object.prototype.hasOwnProperty.call(readyPayload, 'connections'), false);
});
