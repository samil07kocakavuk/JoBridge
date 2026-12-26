import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import nodemailer from 'nodemailer';
import bcrypt from 'bcryptjs';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { errorHandler } from '../src/middleware/error.js';
import { createRequireVerifiedEmail } from '../src/middleware/requireVerifiedEmail.js';
import {
  buildBrandedEmailHtml,
  buildCodeEmailHtml,
  buildDataExportEmailHtml,
  deliverEmail,
  sendDataExportEmail,
  sendPasswordResetCode,
  sendVerificationCode
} from '../src/integrations/mail/mailer.js';
import { BRAND_LOGO_CID } from '../src/integrations/mail/brandLogoPng.js';
import {
  hashOtpCode,
  parseUtcDate,
  safeEqual
} from '../src/modules/auth/email-code.service.js';
import {
  issuePasswordResetCode,
  resetPasswordWithCode
} from '../src/modules/auth/password-reset.service.js';
import { issueAuthToken } from '../src/modules/auth/google-auth.service.js';
import { usersRepository } from '../src/modules/users/users.repository.js';
import authRoutes from '../src/modules/auth/auth.routes.js';
import jobsRoutes from '../src/modules/jobs/jobs.routes.js';
import applicationsRoutes from '../src/modules/applications/applications.routes.js';
import messagesRoutes from '../src/modules/messages/messages.routes.js';
import researchRoutes from '../src/modules/research/research.routes.js';
import { meetApiRouter } from '../src/modules/meet/meet.routes.js';
import aiRoutes from '../src/modules/ai/ai.routes.js';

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
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

test('mailer template uses background-free brand logo, single-token Gmail-detectable OTP, 10-min expiry, and omits spam hints', async (t) => {
  const prevMode = config.mail.mode;
  config.mail.mode = 'console';
  t.after(() => {
    config.mail.mode = prevMode;
  });

  const verificationHtml = buildCodeEmailHtml({
    preheader: 'Doğrulama kodun: 482913',
    title: 'E-postanı doğrula',
    lead: 'Hesabını doğrulamak için kodu gir.',
    codeLabel: 'Doğrulama Kodu',
    code: '482913',
    expiresMinutes: 10,
    securityNote: 'Bu talebi sen yapmadıysan bu e-postayı yok sayabilirsin.'
  });

  assert.match(verificationHtml, /<table role="presentation"/);
  assert.equal(/<svg/i.test(verificationHtml), false);
  assert.equal(/display:\s*(flex|grid)/i.test(verificationHtml), false);
  assert.ok(verificationHtml.includes(`src="cid:${BRAND_LOGO_CID}"`));
  assert.ok(verificationHtml.includes('#2563eb'));
  assert.ok(verificationHtml.includes('Jo<span style="color:#2563eb;">Bridge</span>'));
  assert.equal(/background-color:#2563eb/i.test(verificationHtml), false);
  assert.equal(/spam/i.test(verificationHtml), false);
  assert.ok(verificationHtml.includes('E-postanı doğrula'));
  assert.ok(verificationHtml.includes('10 dakika'));
  assert.ok(verificationHtml.includes('Bu talebi sen yapmadıysan'));
  assert.ok(verificationHtml.includes('>482913</span>'), 'Expected single uninterrupted OTP text node for Gmail auto-detection');

  const escapedHtml = buildCodeEmailHtml({
    title: '<script>alert(1)</script>',
    lead: 'Test & check',
    codeLabel: 'Kod',
    code: '123456',
    expiresMinutes: 10,
    securityNote: 'Yok say'
  });
  assert.equal(escapedHtml.includes('<script>'), false);
  assert.ok(escapedHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

  const capturedLogs = [];
  t.mock.method(console, 'log', (msg) => capturedLogs.push(String(msg)));

  const verifyResult = await sendVerificationCode({ to: 'aday@example.com', code: '654321' });
  const resetResult = await sendPasswordResetCode({ to: 'aday@example.com', code: '112233' });
  const exportResult = await sendDataExportEmail({
    to: 'aday@example.com',
    name: 'Ayşe',
    pdfBuffer: Buffer.from('%PDF-1.4'),
    filename: 'raporum.pdf'
  });
  assert.deepEqual(verifyResult, { sent: true, mode: 'console' });
  assert.deepEqual(resetResult, { sent: true, mode: 'console' });
  assert.deepEqual(exportResult, { sent: true, mode: 'console' });
  assert.ok(capturedLogs.some((line) => line.includes('654321')));
  assert.ok(capturedLogs.some((line) => line.includes('112233')));
  assert.ok(capturedLogs.some((line) => line.includes('raporum.pdf')));

  const brandedHtml = buildBrandedEmailHtml({
    preheader: 'Özet',
    title: 'Başlık',
    lead: 'Giriş metni'
  });
  assert.ok(brandedHtml.includes('Jo<span style="color:#2563eb;">Bridge</span>'));
  assert.ok(brandedHtml.includes('JoBridge · Yetenek ve Kariyer Köprüsü'));

  const exportHtml = buildDataExportEmailHtml({
    name: '<b>Ayşe</b>',
    filename: 'jobridge-<test>.pdf'
  });
  assert.match(exportHtml, /<table role="presentation"/);
  assert.equal(/<svg/i.test(exportHtml), false);
  assert.equal(/display:\s*(flex|grid)/i.test(exportHtml), false);
  assert.equal(/spam/i.test(exportHtml), false);
  assert.ok(exportHtml.includes('#2563eb'));
  assert.ok(exportHtml.includes('Jo<span style="color:#2563eb;">Bridge</span>'));
  assert.ok(exportHtml.includes('Kişisel veri raporun hazır'));
  assert.ok(exportHtml.includes('&lt;b&gt;Ayşe&lt;/b&gt;'));
  assert.ok(exportHtml.includes('jobridge-&lt;test&gt;.pdf'));
});

test('deliverEmail sends branded SMTP messages, embeds inline CID logo without spam text, and wraps transport errors', async (t) => {
  const prevMail = { ...config.mail };
  config.mail.mode = 'smtp';
  config.mail.host = 'smtp.test.local';
  config.mail.port = 587;
  config.mail.user = 'mailer';
  config.mail.pass = 'secret';
  config.mail.from = 'JoBridge <no-reply@jobridge.local>';
  t.after(() => {
    Object.assign(config.mail, prevMail);
  });

  const sentCalls = [];
  let shouldReject = false;
  t.mock.method(nodemailer, 'createTransport', () => ({
    async sendMail(message) {
      if (shouldReject) throw new Error('SMTP connection lost');
      sentCalls.push(message);
    }
  }));

  const verifyRes = await sendVerificationCode({ to: 'aday@example.com', code: '246810' });
  assert.deepEqual(verifyRes, { sent: true, mode: 'smtp' });
  const exportRes = await sendDataExportEmail({
    to: 'aday@example.com',
    name: 'Ayşe Yılmaz',
    pdfBuffer: Buffer.from('pdf-bytes'),
    filename: 'verilerim.pdf'
  });
  assert.deepEqual(exportRes, { sent: true, mode: 'smtp' });

  assert.equal(sentCalls.length, 2);
  assert.ok(sentCalls[0].subject.startsWith('Doğrulama kodun: 246810'));
  assert.equal(sentCalls[0].headers?.['Auto-Submitted'], 'auto-generated');
  assert.ok(sentCalls[0].html.includes('Jo<span style="color:#2563eb;">Bridge</span>'));
  assert.ok(sentCalls[0].html.includes('>246810</span>'));
  assert.ok(sentCalls[0].text.includes('\n\n246810\n\n'));
  assert.equal(/spam/i.test(sentCalls[0].text), false);
  assert.equal(/spam/i.test(sentCalls[0].html), false);
  assert.equal(sentCalls[0].attachments?.[0]?.cid, BRAND_LOGO_CID);
  assert.equal(sentCalls[0].attachments?.[0]?.contentDisposition, 'inline');
  assert.equal(sentCalls[0].attachments?.[0]?.contentType, 'image/png');

  assert.ok(sentCalls[1].html.includes('Jo<span style="color:#2563eb;">Bridge</span>'));
  assert.ok(sentCalls[1].html.includes('verilerim.pdf'));
  assert.equal(/spam/i.test(sentCalls[1].html), false);
  assert.equal(sentCalls[1].attachments?.[0]?.filename, 'verilerim.pdf');
  assert.equal(sentCalls[1].attachments?.[0]?.contentType, 'application/pdf');
  assert.equal(sentCalls[1].attachments?.[1]?.cid, BRAND_LOGO_CID);

  shouldReject = true;
  await assert.rejects(
    () =>
      deliverEmail({
        to: 'aday@example.com',
        subject: 'Test',
        text: 'Test',
        html: '<p>Test</p>',
        failureMessage: 'Özel SMTP hatası'
      }),
    (error) => error?.code === 'MAIL_SEND_FAILED' && error?.status === 502 && error?.message === 'Özel SMTP hatası'
  );
});

test('shared OTP service powers password reset flow with cooldown, lockout, expiry, and reuse protection', async (t) => {
  const prevMode = config.mail.mode;
  config.mail.mode = 'console';
  t.after(() => {
    config.mail.mode = prevMode;
  });

  assert.notEqual(hashOtpCode('u1', '123456', ''), hashOtpCode('u1', '123456', 'reset:'));
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abcd'), false);
  assert.equal(parseUtcDate('2026-12-24 20:00:00.000').toISOString(), '2026-12-24T20:00:00.000Z');

  const usersByEmail = new Map([
    [
      'aday@example.com',
      { id: 'u-reset-1', email: 'aday@example.com', is_active: 1, password_hash: 'old-hash' }
    ],
    [
      'pasif@example.com',
      { id: 'u-reset-2', email: 'pasif@example.com', is_active: 0, password_hash: 'old-hash' }
    ]
  ]);
  const resetCodes = new Map();
  let lastResetCode = null;

  t.mock.method(console, 'log', (msg) => {
    const match = String(msg).match(/şifre sıfırlama kodu:\s*(\d{6})/);
    if (match) lastResetCode = match[1];
  });

  t.mock.method(pool, 'execute', async (sql, params = []) => {
    const query = String(sql).trim();
    if (query.startsWith('CREATE TABLE IF NOT EXISTS password_reset_codes')) {
      return [{ affectedRows: 0 }];
    }
    if (query.startsWith('SELECT id, email, is_active FROM users WHERE email = ?') ||
        query.startsWith('SELECT id, is_active FROM users WHERE email = ?')) {
      const user = usersByEmail.get(params[0]);
      return [user ? [{ ...user }] : []];
    }
    if (query.startsWith('SELECT sent_at, expires_at, used_at FROM password_reset_codes')) {
      const rec = resetCodes.get(params[0]);
      return [rec ? [{ ...rec }] : []];
    }
    if (query.startsWith('INSERT INTO password_reset_codes')) {
      const [userId, codeHash, expiresAt, sentAt] = params;
      resetCodes.set(userId, {
        user_id: userId,
        code_hash: codeHash,
        expires_at: new Date(`${String(expiresAt).replace(' ', 'T')}Z`),
        attempts: 0,
        sent_at: new Date(`${String(sentAt).replace(' ', 'T')}Z`),
        used_at: null
      });
      return [{ affectedRows: 1 }];
    }
    if (query.startsWith('SELECT * FROM password_reset_codes')) {
      const rec = resetCodes.get(params[0]);
      return [rec ? [{ ...rec }] : []];
    }
    if (query.startsWith('UPDATE password_reset_codes SET attempts = attempts + 1')) {
      const rec = resetCodes.get(params[0]);
      if (rec) rec.attempts += 1;
      return [{ affectedRows: 1 }];
    }
    if (query.startsWith('UPDATE users SET password_hash = ?')) {
      const [passwordHash, , , userId] = params;
      for (const user of usersByEmail.values()) {
        if (user.id === userId) user.password_hash = passwordHash;
      }
      return [{ affectedRows: 1 }];
    }
    if (query.startsWith('UPDATE password_reset_codes SET used_at = ?')) {
      const rec = resetCodes.get(params[1]);
      if (rec) rec.used_at = new Date(`${String(params[0]).replace(' ', 'T')}Z`);
      return [{ affectedRows: 1 }];
    }
    return [[], []];
  });

  // Unknown or inactive emails do not leak account existence
  assert.deepEqual(await issuePasswordResetCode('yok@example.com'), { sent: true });
  assert.deepEqual(await issuePasswordResetCode('pasif@example.com'), { sent: true });
  assert.equal(lastResetCode, null);

  const issued = await issuePasswordResetCode('ADAY@example.com');
  assert.equal(issued.sent, true);
  assert.equal(issued.cooldownSeconds, 180);
  assert.match(String(lastResetCode), /^\d{6}$/);

  await assert.rejects(
    () => issuePasswordResetCode('aday@example.com'),
    (error) =>
      error?.code === 'MAIL_RESEND_COOLDOWN' &&
      error?.status === 429 &&
      error?.details?.retryAfterSeconds > 0 &&
      error?.details?.codeAlreadyActive === true
  );

  const wrongCode = lastResetCode === '000000' ? '111111' : '000000';
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await assert.rejects(
      () => resetPasswordWithCode({ email: 'aday@example.com', code: wrongCode, newPassword: 'NewPassword1!' }),
      (error) =>
        error?.code === 'INVALID_RESET_CODE' &&
        error?.details?.remainingAttempts === 5 - attempt
    );
  }

  await assert.rejects(
    () => resetPasswordWithCode({ email: 'aday@example.com', code: lastResetCode, newPassword: 'NewPassword1!' }),
    (error) => error?.code === 'RESET_CODE_LOCKED' && error?.status === 429
  );

  const rec = resetCodes.get('u-reset-1');
  rec.attempts = 0;
  rec.expires_at = new Date(Date.now() - 1000);
  await assert.rejects(
    () => resetPasswordWithCode({ email: 'aday@example.com', code: lastResetCode, newPassword: 'NewPassword1!' }),
    (error) => error?.code === 'RESET_CODE_EXPIRED' && error?.status === 400
  );

  rec.expires_at = new Date(Date.now() + 5 * 60 * 1000);
  const resetResult = await resetPasswordWithCode({
    email: 'aday@example.com',
    code: lastResetCode,
    newPassword: 'NewPassword1!'
  });
  assert.deepEqual(resetResult, { reset: true });
  const updatedHash = usersByEmail.get('aday@example.com').password_hash;
  assert.equal(await bcrypt.compare('NewPassword1!', updatedHash), true);

  await assert.rejects(
    () => resetPasswordWithCode({ email: 'aday@example.com', code: lastResetCode, newPassword: 'NewPassword2!' }),
    (error) => error?.code === 'RESET_CODE_USED' && error?.status === 400
  );
});

test('requireVerifiedEmail blocks unverified candidate/employer with 403 and allows verified users & active admins', async (t) => {
  const users = new Map([
    ['cand-unverified', { id: 'cand-unverified', role: 'candidate', isActive: true, emailVerified: false }],
    ['emp-verified', { id: 'emp-verified', role: 'employer', isActive: true, emailVerified: true }],
    ['admin-unverified', { id: 'admin-unverified', role: 'admin', isActive: true, emailVerified: false }],
    ['disabled-user', { id: 'disabled-user', role: 'candidate', isActive: false, emailVerified: false }]
  ]);

  const guard = createRequireVerifiedEmail(async (id) => users.get(id) ?? null);
  const srv = await startTestApp((app) => {
    app.post(
      '/protected',
      (req, _res, next) => {
        if (req.headers['x-test-user']) {
          req.user = { sub: req.headers['x-test-user'] };
        }
        next();
      },
      guard,
      (_req, res) => res.json({ ok: true })
    );
  });
  t.after(() => srv.close());

  const noUser = await fetch(`${srv.baseUrl}/protected`, { method: 'POST' });
  assert.equal(noUser.status, 401);

  const missingDb = await fetch(`${srv.baseUrl}/protected`, {
    method: 'POST',
    headers: { 'x-test-user': 'ghost' }
  });
  assert.equal(missingDb.status, 401);

  const disabled = await fetch(`${srv.baseUrl}/protected`, {
    method: 'POST',
    headers: { 'x-test-user': 'disabled-user' }
  });
  assert.equal(disabled.status, 403);
  assert.equal((await disabled.json()).error.code, 'ACCOUNT_DISABLED');

  const unverified = await fetch(`${srv.baseUrl}/protected`, {
    method: 'POST',
    headers: { 'x-test-user': 'cand-unverified' }
  });
  assert.equal(unverified.status, 403);
  assert.deepEqual(await unverified.json(), {
    error: {
      code: 'EMAIL_VERIFICATION_REQUIRED',
      message: 'Bu işlemi gerçekleştirmek için e-postanı doğrulaman gerekiyor.'
    }
  });

  const admin = await fetch(`${srv.baseUrl}/protected`, {
    method: 'POST',
    headers: { 'x-test-user': 'admin-unverified' }
  });
  assert.equal(admin.status, 200);

  const verified = await fetch(`${srv.baseUrl}/protected`, {
    method: 'POST',
    headers: { 'x-test-user': 'emp-verified' }
  });
  assert.equal(verified.status, 200);
});

test('interactive endpoints require verified email while personal endpoints remain accessible', async (t) => {
  const prevMode = config.mail.mode;
  config.mail.mode = 'console';
  t.after(() => {
    config.mail.mode = prevMode;
  });

  const users = new Map([
    [
      'cand-1',
      {
        id: 'cand-1',
        email: 'aday@example.com',
        role: 'candidate',
        name: 'Ayşe Yılmaz',
        isActive: true,
        emailVerified: false,
        authProvider: 'password',
        hasPassword: true
      }
    ],
    [
      'emp-1',
      {
        id: 'emp-1',
        email: 'ik@firma.com',
        role: 'employer',
        name: 'Mehmet Demir',
        isActive: true,
        emailVerified: false,
        authProvider: 'password',
        hasPassword: true
      }
    ],
    [
      'admin-1',
      {
        id: 'admin-1',
        email: 'admin@firma.com',
        role: 'admin',
        name: 'Admin User',
        isActive: true,
        emailVerified: false,
        authProvider: 'password',
        hasPassword: true
      }
    ]
  ]);

  const verificationCodes = new Map();
  let lastLoggedCode = null;
  t.mock.method(console, 'log', (msg) => {
    const match = String(msg).match(/doğrulama kodu:\s*(\d{6})/);
    if (match) lastLoggedCode = match[1];
  });

  t.mock.method(usersRepository, 'findById', async (id) => {
    const user = users.get(id);
    return user ? { ...user } : null;
  });

  t.mock.method(pool, 'execute', async (sql, params = []) => {
    const query = String(sql).trim();
    if (query.startsWith('SELECT email_verified_at FROM users')) {
      const user = users.get(params[0]);
      if (!user) return [[]];
      return [[{ email_verified_at: user.emailVerified ? new Date().toISOString() : null }]];
    }
    if (query.startsWith('SELECT sent_at, expires_at, used_at FROM email_verification_codes')) {
      const record = verificationCodes.get(params[0]);
      return [record ? [{ ...record }] : []];
    }
    if (query.startsWith('INSERT INTO email_verification_codes')) {
      const [userId, codeHash, expiresAt, sentAt] = params;
      verificationCodes.set(userId, {
        user_id: userId,
        code_hash: codeHash,
        expires_at: new Date(`${String(expiresAt).replace(' ', 'T')}Z`),
        attempts: 0,
        sent_at: new Date(`${String(sentAt).replace(' ', 'T')}Z`),
        used_at: null
      });
      return [{ affectedRows: 1 }];
    }
    if (query.startsWith('SELECT * FROM email_verification_codes')) {
      const record = verificationCodes.get(params[0]);
      return [record ? [{ ...record }] : []];
    }
    if (query.startsWith('UPDATE email_verification_codes SET attempts = attempts + 1')) {
      const record = verificationCodes.get(params[0]);
      if (record) record.attempts += 1;
      return [{ affectedRows: 1 }];
    }
    if (query.startsWith('UPDATE users SET email_verified_at')) {
      const user = users.get(params[2]);
      if (user) user.emailVerified = true;
      return [{ affectedRows: 1 }];
    }
    if (query.startsWith('UPDATE email_verification_codes SET used_at')) {
      const record = verificationCodes.get(params[1]);
      if (record) record.used_at = params[0];
      return [{ affectedRows: 1 }];
    }
    if (query.includes('FROM conversations WHERE id = ?')) {
      return [[{ id: params[0], candidate_id: 'cand-1', employer_id: 'emp-1' }]];
    }
    if (query.startsWith('UPDATE messages SET read_at')) {
      return [{ affectedRows: 1 }];
    }
    if (query.includes('FROM job_postings')) {
      return [[{ id: 'job-1', source: 'internal', employer_id: 'emp-1', title: 'Backend Dev', company: 'JoBridge', status: 'open', skills: '[]' }]];
    }
    return [[], []];
  });

  const srv = await startTestApp((app) => {
    app.use('/api/auth', authRoutes);
    app.use('/api/jobs', jobsRoutes);
    app.use('/api/applications', applicationsRoutes);
    app.use('/api/conversations', messagesRoutes);
    app.use('/api/research', researchRoutes);
    app.use('/api/meet', meetApiRouter);
    app.use('/api/ai', aiRoutes);
  });
  t.after(() => srv.close());

  users.get('cand-1').isAcademic = true;
  const candToken = issueAuthToken(users.get('cand-1'));
  const empToken = issueAuthToken(users.get('emp-1'));
  const adminToken = issueAuthToken(users.get('admin-1'));
  const sampleId = '11111111-1111-4111-8111-111111111111';

  const gatedCases = [
    ['POST', `/api/jobs/${sampleId}/apply`, candToken, {}],
    ['DELETE', `/api/applications/${sampleId}`, candToken],
    ['POST', `/api/applications/${sampleId}/test/start`, candToken, {}],
    ['POST', `/api/applications/${sampleId}/test/submit`, candToken, { answers: [] }],
    ['POST', '/api/jobs', empToken, { title: 'Dev', company: 'Co' }],
    ['PATCH', `/api/jobs/${sampleId}`, empToken, { title: 'Updated' }],
    ['DELETE', `/api/jobs/${sampleId}`, empToken],
    ['PATCH', `/api/applications/${sampleId}/status`, empToken, { status: 'shortlisted' }],
    ['PATCH', `/api/applications/${sampleId}/meta`, empToken, { employerRating: 5 }],
    ['POST', `/api/applications/${sampleId}/interview`, empToken, {}],
    ['POST', '/api/conversations', candToken, { jobId: sampleId }],
    ['POST', `/api/conversations/${sampleId}/messages`, candToken, { body: 'Merhaba' }],
    ['DELETE', `/api/conversations/${sampleId}/messages/${sampleId}`, candToken],
    ['POST', `/api/research/opportunities/${sampleId}/apply`, candToken, { note: 'Niyet' }],
    ['POST', '/api/research/employer/opportunities', candToken, { title: 'Araştırma' }],
    ['POST', '/api/meet/create', empToken, { title: 'Mülakat' }],
    ['PATCH', `/api/meet/interviews/${sampleId}/join-status`, empToken, { joinStatus: 'approved' }],
    ['POST', '/api/ai/jobs', empToken, { prompt: 'Backend geliştirici ilanı aç' }],
    ['POST', '/api/ai/assistant/execute', candToken, { planId: sampleId }]
  ];

  for (const [method, path, token, body] of gatedCases) {
    const res = await requestJson(srv.baseUrl, path, { method, token, body });
    assert.equal(res.status, 403, `Expected 403 on ${method} ${path}, got ${res.status}`);
    assert.equal(
      res.json?.error?.code,
      'EMAIL_VERIFICATION_REQUIRED',
      `Expected EMAIL_VERIFICATION_REQUIRED on ${method} ${path}`
    );
  }

  // Personal & read actions must not trigger EMAIL_VERIFICATION_REQUIRED
  const meRes = await requestJson(srv.baseUrl, '/api/auth/me', { token: candToken });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.json?.data?.emailVerified, false);

  const saveRes = await requestJson(srv.baseUrl, '/api/jobs/job-1/save', {
    method: 'POST',
    token: candToken
  });
  assert.notEqual(saveRes.json?.error?.code, 'EMAIL_VERIFICATION_REQUIRED');

  const viewRes = await requestJson(srv.baseUrl, '/api/jobs/job-1/view', {
    method: 'POST',
    token: candToken
  });
  assert.notEqual(viewRes.json?.error?.code, 'EMAIL_VERIFICATION_REQUIRED');

  const markReadRes = await requestJson(srv.baseUrl, `/api/conversations/${sampleId}/read`, {
    method: 'POST',
    token: candToken
  });
  assert.equal(markReadRes.status, 200);
  assert.equal(markReadRes.json?.data?.updated, 1);

  const previewRes = await requestJson(srv.baseUrl, '/api/conversations/preview', {
    method: 'POST',
    token: candToken,
    body: {}
  });
  assert.notEqual(previewRes.json?.error?.code, 'EMAIL_VERIFICATION_REQUIRED');

  const joobleImportRes = await requestJson(srv.baseUrl, '/api/jobs/jooble/import', {
    method: 'POST',
    token: candToken,
    body: {}
  });
  assert.notEqual(joobleImportRes.json?.error?.code, 'EMAIL_VERIFICATION_REQUIRED');

  // Admin without emailVerified bypasses verification gate (validation runs instead)
  const adminMeetRes = await requestJson(srv.baseUrl, '/api/meet/create', {
    method: 'POST',
    token: adminToken,
    body: {}
  });
  assert.notEqual(adminMeetRes.json?.error?.code, 'EMAIL_VERIFICATION_REQUIRED');

  // Modal verification flow: resend -> cooldown -> wrong code -> valid code -> unlocked
  const resend1 = await requestJson(srv.baseUrl, '/api/auth/verify-email/resend', {
    method: 'POST',
    token: candToken
  });
  assert.equal(resend1.status, 200);
  assert.equal(resend1.json?.data?.sent, true);
  assert.equal(resend1.json?.data?.cooldownSeconds, 180);
  assert.match(String(lastLoggedCode), /^\d{6}$/);

  const resendCooldown = await requestJson(srv.baseUrl, '/api/auth/verify-email/resend', {
    method: 'POST',
    token: candToken
  });
  assert.equal(resendCooldown.status, 429);
  assert.equal(resendCooldown.json?.error?.code, 'MAIL_RESEND_COOLDOWN');
  assert.ok(resendCooldown.json?.error?.details?.retryAfterSeconds > 0);
  assert.equal(resendCooldown.json?.error?.details?.codeAlreadyActive, true);

  const badFormat = await requestJson(srv.baseUrl, '/api/auth/verify-email/confirm', {
    method: 'POST',
    token: candToken,
    body: { code: '123' }
  });
  assert.equal(badFormat.status, 400);
  assert.equal(badFormat.json?.error?.code, 'INVALID_VERIFICATION_CODE');

  const wrongCode = lastLoggedCode === '000000' ? '111111' : '000000';
  const badCode = await requestJson(srv.baseUrl, '/api/auth/verify-email/confirm', {
    method: 'POST',
    token: candToken,
    body: { code: wrongCode }
  });
  assert.equal(badCode.status, 400);
  assert.equal(badCode.json?.error?.code, 'INVALID_VERIFICATION_CODE');
  assert.equal(badCode.json?.error?.details?.remainingAttempts, 4);

  const confirmOk = await requestJson(srv.baseUrl, '/api/auth/verify-email/confirm', {
    method: 'POST',
    token: candToken,
    body: { code: lastLoggedCode }
  });
  assert.equal(confirmOk.status, 200);
  assert.equal(confirmOk.json?.data?.verified, true);
  assert.equal(confirmOk.json?.data?.user?.emailVerified, true);

  // Same JWT token is immediately unblocked on previously gated routes
  const sendAfterVerify = await requestJson(srv.baseUrl, `/api/conversations/${sampleId}/messages`, {
    method: 'POST',
    token: candToken,
    body: { body: '' }
  });
  assert.notEqual(sendAfterVerify.json?.error?.code, 'EMAIL_VERIFICATION_REQUIRED');
  assert.equal(sendAfterVerify.status, 400);

  // Resending after already verified reports alreadyVerified
  const resendAfter = await requestJson(srv.baseUrl, '/api/auth/verify-email/resend', {
    method: 'POST',
    token: candToken
  });
  assert.equal(resendAfter.status, 200);
  assert.deepEqual(resendAfter.json?.data, { sent: false, alreadyVerified: true });

  // Verify lockout after 5 wrong attempts and expired code handling for another unverified user
  const empResend = await requestJson(srv.baseUrl, '/api/auth/verify-email/resend', {
    method: 'POST',
    token: empToken
  });
  assert.equal(empResend.status, 200);
  const empCode = lastLoggedCode;
  const badEmpCode = empCode === '000000' ? '111111' : '000000';
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const wrongAttempt = await requestJson(srv.baseUrl, '/api/auth/verify-email/confirm', {
      method: 'POST',
      token: empToken,
      body: { code: badEmpCode }
    });
    assert.equal(wrongAttempt.status, 400);
    assert.equal(wrongAttempt.json?.error?.details?.remainingAttempts, 5 - attempt);
  }
  const lockedRes = await requestJson(srv.baseUrl, '/api/auth/verify-email/confirm', {
    method: 'POST',
    token: empToken,
    body: { code: empCode }
  });
  assert.equal(lockedRes.status, 429);
  assert.equal(lockedRes.json?.error?.code, 'VERIFICATION_CODE_LOCKED');

  const empRecord = verificationCodes.get('emp-1');
  empRecord.attempts = 0;
  empRecord.expires_at = new Date(Date.now() - 1000);
  const expiredRes = await requestJson(srv.baseUrl, '/api/auth/verify-email/confirm', {
    method: 'POST',
    token: empToken,
    body: { code: empCode }
  });
  assert.equal(expiredRes.status, 400);
  assert.equal(expiredRes.json?.error?.code, 'VERIFICATION_CODE_EXPIRED');
});

test('issueAuthToken and POST /api/auth/login respect rememberMe lifetime', async (t) => {
  const sampleUser = {
    id: 'remember-1',
    email: 'remember@example.com',
    role: 'candidate',
    name: 'Test Candidate'
  };

  const decodeExpDeltaSeconds = (jwtToken) => {
    const payload = JSON.parse(Buffer.from(jwtToken.split('.')[1], 'base64url').toString('utf8'));
    return payload.exp - payload.iat;
  };

  assert.equal(decodeExpDeltaSeconds(issueAuthToken(sampleUser, { rememberMe: true })), 30 * 24 * 3600);
  assert.equal(decodeExpDeltaSeconds(issueAuthToken(sampleUser)), 30 * 24 * 3600);
  assert.equal(decodeExpDeltaSeconds(issueAuthToken(sampleUser, { rememberMe: false })), 12 * 3600);

  const passwordHash = await bcrypt.hash('Test1234!', 10);
  t.mock.method(usersRepository, 'findByEmailWithPassword', async (email) =>
    email === sampleUser.email
      ? {
          ...sampleUser,
          passwordHash,
          isActive: true,
          emailVerified: true,
          authProvider: 'password',
          hasPassword: true
        }
      : null
  );

  const srv = await startTestApp((app) => {
    app.use('/api/auth', authRoutes);
  });
  t.after(() => srv.close());

  const shortLogin = await requestJson(srv.baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { email: sampleUser.email, password: 'Test1234!', rememberMe: false }
  });
  assert.equal(shortLogin.status, 200);
  assert.equal(shortLogin.json?.data?.rememberMe, false);
  assert.equal(decodeExpDeltaSeconds(shortLogin.json?.data?.token), 12 * 3600);

  const longLogin = await requestJson(srv.baseUrl, '/api/auth/login', {
    method: 'POST',
    body: { email: sampleUser.email, password: 'Test1234!', rememberMe: true }
  });
  assert.equal(longLogin.status, 200);
  assert.equal(longLogin.json?.data?.rememberMe, true);
  assert.equal(decodeExpDeltaSeconds(longLogin.json?.data?.token), 30 * 24 * 3600);
});

test('DELETE /api/auth/account requires current password for password accounts and OTP for Google-only accounts', async (t) => {
  const passwordHash = await bcrypt.hash('Test1234!', 10);
  const pwdUser = {
    id: 'del-pwd-1',
    email: 'delpwd@example.com',
    role: 'candidate',
    name: 'Del Password',
    passwordHash,
    isActive: true,
    emailVerified: true,
    authProvider: 'password',
    hasPassword: true
  };
  const googleUser = {
    id: 'del-google-1',
    email: 'delgoogle@example.com',
    role: 'candidate',
    name: 'Del Google',
    passwordHash: null,
    isActive: true,
    emailVerified: true,
    authProvider: 'google',
    hasPassword: false
  };

  let deletedIds = [];
  t.mock.method(usersRepository, 'findById', async (id) => {
    if (id === pwdUser.id) return pwdUser;
    if (id === googleUser.id) return googleUser;
    return null;
  });
  t.mock.method(usersRepository, 'findByEmailWithPassword', async (email) => {
    if (email === pwdUser.email) return pwdUser;
    if (email === googleUser.email) return googleUser;
    return null;
  });
  t.mock.method(usersRepository, 'deleteAccount', async (id) => {
    deletedIds.push(id);
  });

  const srv = await startTestApp((app) => {
    app.use('/api/auth', authRoutes);
  });
  t.after(() => srv.close());

  const pwdToken = issueAuthToken(pwdUser);
  const googleToken = issueAuthToken(googleUser);

  // Missing password -> 400
  const missingPwd = await requestJson(srv.baseUrl, '/api/auth/account', {
    method: 'DELETE',
    token: pwdToken,
    body: {}
  });
  assert.equal(missingPwd.status, 400);
  assert.equal(missingPwd.json?.error?.code, 'PASSWORD_REQUIRED');

  // Wrong password -> 401
  const wrongPwd = await requestJson(srv.baseUrl, '/api/auth/account', {
    method: 'DELETE',
    token: pwdToken,
    body: { password: 'WrongPassword1!' }
  });
  assert.equal(wrongPwd.status, 401);
  assert.equal(wrongPwd.json?.error?.code, 'INVALID_PASSWORD');

  // Password account cannot request delete-code
  const pwdCodeReq = await requestJson(srv.baseUrl, '/api/auth/account/delete-code', {
    method: 'POST',
    token: pwdToken
  });
  assert.equal(pwdCodeReq.status, 400);
  assert.equal(pwdCodeReq.json?.error?.code, 'PASSWORD_REAUTH_REQUIRED');

  // Correct password -> 204
  const okPwd = await requestJson(srv.baseUrl, '/api/auth/account', {
    method: 'DELETE',
    token: pwdToken,
    body: { password: 'Test1234!' }
  });
  assert.equal(okPwd.status, 204);
  assert.deepEqual(deletedIds, [pwdUser.id]);

  // Google-only account without code -> 400 INVALID_DELETE_CODE
  const missingCode = await requestJson(srv.baseUrl, '/api/auth/account', {
    method: 'DELETE',
    token: googleToken,
    body: {}
  });
  assert.equal(missingCode.status, 400);
  assert.equal(missingCode.json?.error?.code, 'INVALID_DELETE_CODE');
});
