import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import nodemailer from 'nodemailer';
import { google } from 'googleapis';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { errorHandler } from '../src/middleware/error.js';
import { requireAuth, optionalAuth, requireRole } from '../src/middleware/auth.js';
import {
  encryptToken,
  decryptToken,
  isEncryptedToken
} from '../src/lib/token-cipher.js';
import {
  isHttpUrl,
  cleanUrl,
  httpUrlSchema,
  optionalHttpUrlSchema,
  isSafeRelativePath,
  isPathInsideRoot
} from '../src/lib/validators.js';
import {
  MAX_ATTEMPTS,
  hashOtpCode,
  issueOtpCode,
  toSqlDate,
  verifyAndConsumeOtpCode
} from '../src/modules/auth/email-code.service.js';
import {
  issueVerificationCode,
  verifyEmailCode
} from '../src/modules/auth/email-verification.service.js';
import {
  issuePasswordResetCode,
  resetPasswordWithCode
} from '../src/modules/auth/password-reset.service.js';
import {
  buildGoogleLoginUrl,
  completeGoogleLogin,
  issueAuthToken,
  resolveAllowedOrigin,
  resolveSafeRedirect,
  tryDecodeGoogleLoginState,
  verifyGoogleIdToken
} from '../src/modules/auth/google-auth.service.js';
import { usersRepository } from '../src/modules/users/users.repository.js';
import { profileService } from '../src/modules/profile/profile.service.js';
import authRoutes from '../src/modules/auth/auth.routes.js';

const VALID_HEX_KEY_1 = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const VALID_HEX_KEY_2 = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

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
      new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())))
  };
}

async function requestJson(baseUrl, path, { method = 'GET', token, headers = {}, body } = {}) {
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined) reqHeaders['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: reqHeaders,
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

// mailer.js caches its nodemailer transporter at module scope once created in smtp mode.
// Delegate through this mutable handler so every SMTP test in this file stays isolated.
let smtpSendMailHandler = async () => {};
let smtpTransportWrapped = false;

function ensureSmtpTransportMock(t) {
  if (!smtpTransportWrapped) {
    t.mock.method(nodemailer, 'createTransport', () => ({
      async sendMail(message) {
        return smtpSendMailHandler(message);
      }
    }));
    smtpTransportWrapped = true;
  }
}

function createTransactionalOtpMock({ users = new Map(), verificationCodes = new Map(), resetCodes = new Map() } = {}) {
  const txStats = {
    getConnectionCalls: 0,
    begins: 0,
    commits: 0,
    rollbacks: 0,
    releases: 0,
    forUpdateQueries: 0
  };

  function getCodeMap(query) {
    if (query.includes('email_verification_codes')) return verificationCodes;
    if (query.includes('password_reset_codes')) return resetCodes;
    return null;
  }

  function runQuery(sql, params = [], inTx = false) {
    const query = String(sql).trim();
    if (query.startsWith('CREATE TABLE IF NOT EXISTS password_reset_codes')) {
      return [{ affectedRows: 0 }];
    }
    if (query.startsWith('SELECT email_verified_at FROM users WHERE id = ?')) {
      for (const user of users.values()) {
        if (user.id === params[0]) {
          return [[{ email_verified_at: user.email_verified_at ?? null }]];
        }
      }
      return [[]];
    }
    if (
      query.startsWith('SELECT id, email, is_active FROM users WHERE email = ?') ||
      query.startsWith('SELECT id, is_active FROM users WHERE email = ?')
    ) {
      const user = users.get(params[0]);
      return [user ? [{ ...user }] : []];
    }

    const codeMap = getCodeMap(query);
    if (codeMap && query.startsWith('SELECT sent_at, expires_at, used_at FROM')) {
      const rec = codeMap.get(params[0]);
      return [rec ? [{ ...rec }] : []];
    }
    if (codeMap && query.startsWith('INSERT INTO')) {
      const [userId, codeHash, expiresAt, sentAt] = params;
      codeMap.set(userId, {
        user_id: userId,
        code_hash: codeHash,
        expires_at: String(expiresAt),
        attempts: 0,
        sent_at: String(sentAt),
        used_at: null
      });
      return [{ affectedRows: 1 }];
    }
    if (codeMap && query.startsWith('SELECT * FROM')) {
      if (inTx && query.includes('FOR UPDATE')) {
        txStats.forUpdateQueries += 1;
      }
      const rec = codeMap.get(params[0]);
      return [rec ? [{ ...rec }] : []];
    }
    if (codeMap && query.startsWith('UPDATE') && query.includes('SET attempts = attempts + 1')) {
      const [userId, maxAttempts] = params;
      const rec = codeMap.get(userId);
      if (rec && !rec.used_at && Number(rec.attempts) < Number(maxAttempts)) {
        rec.attempts = Number(rec.attempts) + 1;
        return [{ affectedRows: 1 }];
      }
      return [{ affectedRows: 0 }];
    }
    if (codeMap && query.startsWith('UPDATE') && query.includes('SET used_at = ?')) {
      const [usedAt, userId, maxAttempts] = params;
      const rec = codeMap.get(userId);
      if (rec && !rec.used_at && (maxAttempts === undefined || Number(rec.attempts) < Number(maxAttempts))) {
        rec.used_at = String(usedAt);
        return [{ affectedRows: 1 }];
      }
      return [{ affectedRows: 0 }];
    }
    if (query.startsWith('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?)')) {
      const [verifiedAt, , userId] = params;
      for (const user of users.values()) {
        if (user.id === userId) {
          user.email_verified_at = user.email_verified_at ?? verifiedAt;
          return [{ affectedRows: 1 }];
        }
      }
      return [{ affectedRows: 0 }];
    }
    if (query.startsWith('UPDATE users SET password_hash = ?')) {
      const [passwordHash, , , userId] = params;
      for (const user of users.values()) {
        if (user.id === userId) {
          user.password_hash = passwordHash;
          return [{ affectedRows: 1 }];
        }
      }
      return [{ affectedRows: 0 }];
    }
    throw new Error(`Unexpected SQL in OTP mock: ${query}`);
  }

  function snapshotMaps() {
    return {
      users: new Map([...users.entries()].map(([k, v]) => [k, { ...v }])),
      verificationCodes: new Map([...verificationCodes.entries()].map(([k, v]) => [k, { ...v }])),
      resetCodes: new Map([...resetCodes.entries()].map(([k, v]) => [k, { ...v }]))
    };
  }

  function restoreMaps(snap) {
    users.clear();
    for (const [k, v] of snap.users) users.set(k, v);
    verificationCodes.clear();
    for (const [k, v] of snap.verificationCodes) verificationCodes.set(k, v);
    resetCodes.clear();
    for (const [k, v] of snap.resetCodes) resetCodes.set(k, v);
  }

  return {
    txStats,
    execute: async (sql, params = []) => runQuery(sql, params, false),
    getConnection: async () => {
      txStats.getConnectionCalls += 1;
      let snap = null;
      return {
        beginTransaction: async () => {
          txStats.begins += 1;
          snap = snapshotMaps();
        },
        execute: async (sql, params = []) => runQuery(sql, params, true),
        commit: async () => {
          txStats.commits += 1;
          snap = null;
        },
        rollback: async () => {
          txStats.rollbacks += 1;
          if (snap) {
            restoreMaps(snap);
            snap = null;
          }
        },
        release: () => {
          txStats.releases += 1;
        }
      };
    }
  };
}

// ============================================================================
// (a) token-cipher.js & validators.js
// ============================================================================

test('token-cipher roundtrips tokens, enforces strict 64-hex key validation, and rejects tampered/malformed payloads', (t) => {
  const prevKey = config.security.tokenEncryptionKey;
  t.after(() => {
    config.security.tokenEncryptionKey = prevKey;
  });

  // Null / empty / plaintext handling
  assert.equal(encryptToken(null), null);
  assert.equal(encryptToken(undefined), undefined);
  assert.equal(encryptToken(''), '');
  assert.equal(decryptToken(null), null);
  assert.equal(decryptToken(''), '');
  assert.equal(decryptToken('legacy-plain-token'), 'legacy-plain-token');
  assert.equal(isEncryptedToken('enc:v1:abc'), true);
  assert.equal(isEncryptedToken('plain'), false);
  assert.equal(isEncryptedToken(null), false);

  // Missing key -> 503 TOKEN_ENCRYPTION_NOT_CONFIGURED
  config.security.tokenEncryptionKey = '   ';
  assert.throws(
    () => encryptToken('secret'),
    (err) => err?.code === 'TOKEN_ENCRYPTION_NOT_CONFIGURED' && err?.status === 503
  );

  // Strict 64-hex key validation -> 503 TOKEN_ENCRYPTION_INVALID_KEY
  const badKeys = [
    'short',
    'a'.repeat(63),
    'a'.repeat(65),
    `${'a'.repeat(63)}g`,
    '0123456789abcdef0123456789abcd!!0123456789abcdef0123456789abcdef',
    '32-byte-utf8-string-is-not-hex!!'
  ];
  for (const badKey of badKeys) {
    config.security.tokenEncryptionKey = badKey;
    assert.throws(
      () => encryptToken('secret'),
      (err) => err?.code === 'TOKEN_ENCRYPTION_INVALID_KEY' && err?.status === 503,
      `Expected invalid key rejection for ${badKey}`
    );
  }

  // Uppercase/lowercase 64-char hex works for roundtrip
  config.security.tokenEncryptionKey = VALID_HEX_KEY_1.toUpperCase();
  const payload = JSON.stringify({ access_token: 'ya29.çğıöşü', refresh_token: '1//0g' });
  const encrypted = encryptToken(payload);
  assert.equal(isEncryptedToken(encrypted), true);
  assert.equal(encryptToken(encrypted), encrypted); // idempotent on enc:v1: prefix
  assert.equal(decryptToken(encrypted), payload);

  // Valid key format check on decrypt as well
  const parts = encrypted.slice('enc:v1:'.length).split(':');
  assert.equal(parts.length, 3);
  assert.equal(Buffer.from(parts[0], 'base64').length, 12);
  assert.equal(Buffer.from(parts[1], 'base64').length, 16);

  // Wrong part count -> 500 TOKEN_CIPHERTEXT_INVALID
  assert.throws(
    () => decryptToken(`enc:v1:${parts[0]}:${parts[1]}`),
    (err) => err?.code === 'TOKEN_CIPHERTEXT_INVALID' && err?.status === 500
  );
  assert.throws(
    () => decryptToken(`enc:v1:${parts[0]}:${parts[1]}:${parts[2]}:extra`),
    (err) => err?.code === 'TOKEN_CIPHERTEXT_INVALID' && err?.status === 500
  );

  // Wrong IV length (8 or 16 bytes instead of 12) -> 500 TOKEN_CIPHERTEXT_INVALID
  for (const badIvBytes of [8, 16]) {
    const badIv = crypto.randomBytes(badIvBytes).toString('base64');
    assert.throws(
      () => decryptToken(`enc:v1:${badIv}:${parts[1]}:${parts[2]}`),
      (err) => err?.code === 'TOKEN_CIPHERTEXT_INVALID' && err?.status === 500
    );
  }

  // Wrong authTag length (12 or 8 bytes instead of 16) -> 500 TOKEN_CIPHERTEXT_INVALID
  for (const badTagBytes of [8, 12]) {
    const badTag = crypto.randomBytes(badTagBytes).toString('base64');
    assert.throws(
      () => decryptToken(`enc:v1:${parts[0]}:${badTag}:${parts[2]}`),
      (err) => err?.code === 'TOKEN_CIPHERTEXT_INVALID' && err?.status === 500
    );
  }

  // Tampered authTag (same 16-byte length) -> 500 TOKEN_DECRYPT_FAILED
  const tagBuf = Buffer.from(parts[1], 'base64');
  tagBuf[0] ^= 0xff;
  assert.throws(
    () => decryptToken(`enc:v1:${parts[0]}:${tagBuf.toString('base64')}:${parts[2]}`),
    (err) => err?.code === 'TOKEN_DECRYPT_FAILED' && err?.status === 500
  );

  // Tampered ciphertext -> 500 TOKEN_DECRYPT_FAILED
  const cipherBuf = Buffer.from(parts[2], 'base64');
  cipherBuf[0] ^= 0xff;
  assert.throws(
    () => decryptToken(`enc:v1:${parts[0]}:${parts[1]}:${cipherBuf.toString('base64')}`),
    (err) => err?.code === 'TOKEN_DECRYPT_FAILED' && err?.status === 500
  );

  // Wrong decryption key -> 500 TOKEN_DECRYPT_FAILED
  config.security.tokenEncryptionKey = VALID_HEX_KEY_2;
  assert.throws(
    () => decryptToken(encrypted),
    (err) => err?.code === 'TOKEN_DECRYPT_FAILED' && err?.status === 500
  );

  // Invalid key during decrypt -> 503 TOKEN_ENCRYPTION_INVALID_KEY (AppError preserved)
  config.security.tokenEncryptionKey = 'not-valid-hex';
  assert.throws(
    () => decryptToken(encrypted),
    (err) => err?.code === 'TOKEN_ENCRYPTION_INVALID_KEY' && err?.status === 503
  );
});

test('validators enforce http(s)-only URLs, safe relative redirect paths, and trailing-separator root containment', () => {
  const unsafeUrls = [
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://files.example.com/archive.zip',
    'file:///etc/passwd',
    'vbscript:msgbox(1)',
    '//evil.example.com/path',
    'http://',
    '   ',
    ''
  ];

  const requiredSchema = httpUrlSchema();
  const optionalSchema = optionalHttpUrlSchema();

  for (const raw of unsafeUrls) {
    assert.equal(isHttpUrl(raw), false, `isHttpUrl should reject ${raw}`);
    assert.equal(cleanUrl(raw), null, `cleanUrl should reject ${raw}`);
    assert.equal(requiredSchema.safeParse(raw).success, false, `httpUrlSchema should reject ${raw}`);
    if (raw !== '') {
      assert.equal(optionalSchema.safeParse(raw).success, false, `optionalHttpUrlSchema should reject ${raw}`);
    }
  }

  assert.equal(isHttpUrl('https://jobridge.example/jobs?id=1'), true);
  assert.equal(isHttpUrl('  http://example.com  '), true);
  assert.equal(cleanUrl('  HTTPS://Example.com/a?x=1  '), 'https://example.com/a?x=1');
  assert.equal(requiredSchema.safeParse('https://example.com/cv').success, true);
  assert.equal(optionalSchema.safeParse('').success, true);
  assert.equal(optionalSchema.safeParse(null).success, true);
  assert.equal(optionalSchema.safeParse(undefined).success, true);

  // isSafeRelativePath
  assert.equal(isSafeRelativePath('/'), true);
  assert.equal(isSafeRelativePath('/jobs/42?tab=details#top'), true);
  for (const unsafePath of [
    '//evil.com',
    '///evil.com',
    '/\\evil.com',
    '/foo\\bar',
    '\\evil',
    'https://evil.com',
    'dashboard',
    '',
    null,
    undefined,
    123,
    '/a\x00b',
    '/a\tb',
    '/a\nb',
    '/a\rb',
    '/a\x1fb',
    '/a\x7fb'
  ]) {
    assert.equal(isSafeRelativePath(unsafePath), false, `isSafeRelativePath should reject ${JSON.stringify(unsafePath)}`);
  }

  // isPathInsideRoot
  assert.equal(isPathInsideRoot('/uploads/logo.png', '/uploads'), true);
  assert.equal(isPathInsideRoot('/uploads/sub/logo.png', '/uploads/'), true);
  assert.equal(isPathInsideRoot('/uploads-evil/logo.png', '/uploads'), false);
  assert.equal(isPathInsideRoot('/uploads/../uploads-evil/logo.png', '/uploads'), false);
  assert.equal(isPathInsideRoot('/uploads', '/uploads'), false);
  assert.equal(isPathInsideRoot('/uploads/', '/uploads'), false);
  assert.equal(isPathInsideRoot('', '/uploads'), false);
  assert.equal(isPathInsideRoot('/uploads/a.png', ''), false);
});

// ============================================================================
// (b) OTP services: SMTP failure preservation, transactions, lockout, single-use, expiry, /forgot-password uniformity
// ============================================================================

test('SMTP sendCode failure preserves existing active OTP code and avoids triggering a 60s cooldown', async (t) => {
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

  ensureSmtpTransportMock(t);

  const users = new Map([
    [
      'cand@example.com',
      { id: 'u-smtp-1', email: 'cand@example.com', is_active: 1, email_verified_at: null, password_hash: 'old' }
    ]
  ]);
  const verificationCodes = new Map();
  const resetCodes = new Map();
  const mockDb = createTransactionalOtpMock({ users, verificationCodes, resetCodes });

  t.mock.method(pool, 'execute', mockDb.execute);
  t.mock.method(pool, 'getConnection', mockDb.getConnection);

  // 1) Initial verification send fails over SMTP -> nothing persisted, immediate retry succeeds
  let failSmtp = true;
  const sentMessages = [];
  smtpSendMailHandler = async (message) => {
    if (failSmtp) throw new Error('ECONNREFUSED');
    sentMessages.push(message);
  };

  await assert.rejects(
    () => issueVerificationCode({ id: 'u-smtp-1', email: 'cand@example.com' }),
    (err) => err?.code === 'MAIL_SEND_FAILED' && err?.status === 502
  );
  assert.equal(verificationCodes.has('u-smtp-1'), false, 'Failed SMTP must not insert code_hash/sent_at');

  // Recover immediately: no 60s MAIL_RESEND_COOLDOWN should block retry
  failSmtp = false;
  const issuedVerify = await issueVerificationCode({ id: 'u-smtp-1', email: 'cand@example.com' });
  assert.equal(issuedVerify.sent, true);
  assert.equal(verificationCodes.has('u-smtp-1'), true);

  // 2) Active password reset code whose 180s cooldown elapsed: resend SMTP failure preserves prior hash & sent_at
  const oldCode = '654321';
  const oldHash = hashOtpCode('u-smtp-1', oldCode, 'reset:');
  const oldSentAt = toSqlDate(Date.now() - 240_000);
  const oldExpiresAt = toSqlDate(Date.now() + 8 * 60_000);
  resetCodes.set('u-smtp-1', {
    user_id: 'u-smtp-1',
    code_hash: oldHash,
    expires_at: oldExpiresAt,
    attempts: 0,
    sent_at: oldSentAt,
    used_at: null
  });

  failSmtp = true;
  await assert.rejects(
    () => issuePasswordResetCode('cand@example.com'),
    (err) => err?.code === 'MAIL_SEND_FAILED' && err?.status === 502
  );

  const afterFailure = resetCodes.get('u-smtp-1');
  assert.equal(afterFailure.code_hash, oldHash);
  assert.equal(afterFailure.sent_at, oldSentAt);
  assert.equal(afterFailure.expires_at, oldExpiresAt);

  // Prior active code still works cleanly after the failed resend!
  const resetRes = await resetPasswordWithCode({
    email: 'cand@example.com',
    code: oldCode,
    newPassword: 'StrongPassword1!'
  });
  assert.deepEqual(resetRes, { reset: true });
  assert.equal(await bcrypt.compare('StrongPassword1!', users.get('cand@example.com').password_hash), true);
  assert.ok(resetCodes.get('u-smtp-1').used_at);

  // Direct issueOtpCode helper check: failed custom sendCode throws and triggers zero INSERTs
  const failingBefore = {
    user_id: 'u-smtp-direct',
    code_hash: hashOtpCode('u-smtp-direct', '111222'),
    expires_at: toSqlDate(Date.now() + 300_000),
    attempts: 1,
    sent_at: toSqlDate(Date.now() - 240_000),
    used_at: null
  };
  verificationCodes.set('u-smtp-direct', { ...failingBefore });
  await assert.rejects(
    () =>
      issueOtpCode({
        table: 'email_verification_codes',
        userId: 'u-smtp-direct',
        email: 'direct@example.com',
        sendCode: async () => {
          throw new Error('SMTP timeout');
        }
      }),
    /SMTP timeout/
  );
  assert.deepEqual(verificationCodes.get('u-smtp-direct'), failingBefore);
});

test('OTP verification uses transactions to persist 5 wrong-attempt lockout, enforce single-use/expiry, and rollback on failure', async (t) => {
  const prevMode = config.mail.mode;
  config.mail.mode = 'console';
  t.after(() => {
    config.mail.mode = prevMode;
  });

  const users = new Map([
    [
      'ver@example.com',
      { id: 'u-tx-1', email: 'ver@example.com', is_active: 1, email_verified_at: null, password_hash: 'h1' }
    ]
  ]);
  const verificationCodes = new Map();
  const resetCodes = new Map();
  const mockDb = createTransactionalOtpMock({ users, verificationCodes, resetCodes });

  let lastLoggedCode = null;
  t.mock.method(console, 'log', (msg) => {
    const m = String(msg).match(/(?:doğrulama|şifre sıfırlama) kodu:\s*(\d{6})/);
    if (m) lastLoggedCode = m[1];
  });
  t.mock.method(pool, 'execute', mockDb.execute);
  t.mock.method(pool, 'getConnection', mockDb.getConnection);

  await issueVerificationCode({ id: 'u-tx-1', email: 'ver@example.com' });
  const activeCode = lastLoggedCode;
  const wrongCode = activeCode === '000000' ? '111111' : '000000';

  // 5 wrong attempts must each COMMIT the incremented attempts counter and release the connection
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    await assert.rejects(
      () => verifyEmailCode('u-tx-1', wrongCode),
      (err) =>
        err?.code === 'INVALID_VERIFICATION_CODE' &&
        err?.status === 400 &&
        err?.details?.remainingAttempts === MAX_ATTEMPTS - attempt
    );
  }
  assert.equal(mockDb.txStats.getConnectionCalls, 5);
  assert.equal(mockDb.txStats.forUpdateQueries, 5);
  assert.equal(mockDb.txStats.commits, 5);
  assert.equal(mockDb.txStats.rollbacks, 0);
  assert.equal(mockDb.txStats.releases, 5);
  assert.equal(verificationCodes.get('u-tx-1').attempts, 5);

  // 6th attempt even with valid code is locked out (429) and rolls back read-only tx
  await assert.rejects(
    () => verifyEmailCode('u-tx-1', activeCode),
    (err) => err?.code === 'VERIFICATION_CODE_LOCKED' && err?.status === 429
  );
  assert.equal(mockDb.txStats.rollbacks, 1);
  assert.equal(mockDb.txStats.releases, 6);

  // Reset attempts to test expiry
  const rec = verificationCodes.get('u-tx-1');
  rec.attempts = 0;
  rec.expires_at = toSqlDate(Date.now() - 1000);
  await assert.rejects(
    () => verifyEmailCode('u-tx-1', activeCode),
    (err) => err?.code === 'VERIFICATION_CODE_EXPIRED' && err?.status === 400
  );
  assert.equal(rec.used_at, null);

  // Restore expiry on current map entry and force an error inside onVerified -> must rollback used_at!
  verificationCodes.get('u-tx-1').expires_at = toSqlDate(Date.now() + 5 * 60_000);
  await assert.rejects(
    () =>
      verifyAndConsumeOtpCode({
        table: 'email_verification_codes',
        userId: 'u-tx-1',
        code: activeCode,
        errorCodes: {
          invalid: 'INVALID_VERIFICATION_CODE',
          notFound: 'VERIFICATION_CODE_NOT_FOUND',
          used: 'VERIFICATION_CODE_USED',
          expired: 'VERIFICATION_CODE_EXPIRED',
          locked: 'VERIFICATION_CODE_LOCKED'
        },
        onVerified: async () => {
          throw new Error('Simulated DB failure in onVerified');
        }
      }),
    /Simulated DB failure in onVerified/
  );
  assert.equal(verificationCodes.get('u-tx-1').used_at, null, 'used_at must roll back if onVerified throws');

  // Successful verification commits both used_at and users.email_verified_at
  const verifiedRes = await verifyEmailCode('u-tx-1', activeCode);
  assert.deepEqual(verifiedRes, { verified: true });
  assert.ok(verificationCodes.get('u-tx-1').used_at);
  assert.ok(users.get('ver@example.com').email_verified_at);

  // Single-use: reusing consumed code is rejected
  await assert.rejects(
    () => verifyEmailCode('u-tx-1', activeCode),
    (err) => err?.code === 'VERIFICATION_CODE_USED' && err?.status === 400
  );

  // Concurrent race simulation: affectedRows === 0 when UPDATE marks used_at rejects with USED
  const raceCode = '246813';
  resetCodes.set('u-tx-1', {
    user_id: 'u-tx-1',
    code_hash: hashOtpCode('u-tx-1', raceCode, 'reset:'),
    expires_at: toSqlDate(Date.now() + 300_000),
    attempts: 0,
    sent_at: toSqlDate(Date.now() - 10_000),
    used_at: null
  });
  const baseGetConn = mockDb.getConnection;
  t.mock.method(pool, 'getConnection', async () => {
    const conn = await baseGetConn();
    const origExecute = conn.execute;
    conn.execute = async (sql, params) => {
      if (String(sql).includes('UPDATE password_reset_codes SET used_at = ?')) {
        return [{ affectedRows: 0 }];
      }
      return origExecute(sql, params);
    };
    return conn;
  });

  await assert.rejects(
    () =>
      resetPasswordWithCode({
        email: 'ver@example.com',
        code: raceCode,
        newPassword: 'AnotherPassword1!'
      }),
    (err) => err?.code === 'RESET_CODE_USED' && err?.status === 400
  );

  // Already-verified user calling issueVerificationCode skips SMTP and returns alreadyVerified
  const alreadyRes = await issueVerificationCode({ id: 'u-tx-1', email: 'ver@example.com' });
  assert.deepEqual(alreadyRes, { sent: false, alreadyVerified: true });

  // Password reset also enforces 5-attempt lockout persistence & single-use
  const resetLockCode = '357913';
  resetCodes.set('u-tx-1', {
    user_id: 'u-tx-1',
    code_hash: hashOtpCode('u-tx-1', resetLockCode, 'reset:'),
    expires_at: toSqlDate(Date.now() + 300_000),
    attempts: 0,
    sent_at: toSqlDate(Date.now() - 10_000),
    used_at: null
  });
  const badResetCode = '000000';
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    await assert.rejects(
      () =>
        resetPasswordWithCode({
          email: 'ver@example.com',
          code: badResetCode,
          newPassword: 'AnotherPassword1!'
        }),
      (err) =>
        err?.code === 'INVALID_RESET_CODE' &&
        err?.details?.remainingAttempts === MAX_ATTEMPTS - attempt
    );
  }
  await assert.rejects(
    () =>
      resetPasswordWithCode({
        email: 'ver@example.com',
        code: resetLockCode,
        newPassword: 'AnotherPassword1!'
      }),
    (err) => err?.code === 'RESET_CODE_LOCKED' && err?.status === 429
  );
});

test('POST /api/auth/forgot-password returns uniform { sent: true, cooldownSeconds: 180 } across unknown, inactive, fresh, and cooldown states', async (t) => {
  const prevMode = config.mail.mode;
  config.mail.mode = 'console';
  t.after(() => {
    config.mail.mode = prevMode;
  });

  const users = new Map([
    [
      'active@example.com',
      { id: 'u-fp-1', email: 'active@example.com', is_active: 1, password_hash: 'h1' }
    ],
    [
      'inactive@example.com',
      { id: 'u-fp-2', email: 'inactive@example.com', is_active: 0, password_hash: 'h2' }
    ]
  ]);
  const resetCodes = new Map();
  const mockDb = createTransactionalOtpMock({ users, resetCodes });

  let loggedResetEmails = 0;
  t.mock.method(console, 'log', (msg) => {
    if (String(msg).includes('şifre sıfırlama kodu:')) loggedResetEmails += 1;
  });
  t.mock.method(pool, 'execute', mockDb.execute);
  t.mock.method(pool, 'getConnection', mockDb.getConnection);

  const srv = await startTestApp((app) => {
    app.use('/api/auth', authRoutes);
  });
  t.after(() => srv.close());

  const expectedBody = { data: { sent: true, cooldownSeconds: 180 } };

  const unknownRes = await requestJson(srv.baseUrl, '/api/auth/forgot-password', {
    method: 'POST',
    body: { email: 'missing@example.com' }
  });
  assert.equal(unknownRes.status, 200);
  assert.deepEqual(unknownRes.json, expectedBody);

  const inactiveRes = await requestJson(srv.baseUrl, '/api/auth/forgot-password', {
    method: 'POST',
    body: { email: 'inactive@example.com' }
  });
  assert.equal(inactiveRes.status, 200);
  assert.deepEqual(inactiveRes.json, expectedBody);
  assert.equal(loggedResetEmails, 0);

  const activeFirstRes = await requestJson(srv.baseUrl, '/api/auth/forgot-password', {
    method: 'POST',
    body: { email: 'active@example.com' }
  });
  assert.equal(activeFirstRes.status, 200);
  assert.deepEqual(activeFirstRes.json, expectedBody);
  assert.equal(loggedResetEmails, 1);

  const activeCooldownRes = await requestJson(srv.baseUrl, '/api/auth/forgot-password', {
    method: 'POST',
    body: { email: 'active@example.com' }
  });
  assert.equal(activeCooldownRes.status, 200);
  assert.deepEqual(activeCooldownRes.json, expectedBody);
  assert.equal(loggedResetEmails, 1, 'Cooldown request must not send a second email');
});

// ============================================================================
// (c) google-auth.service.js
// ============================================================================

test('google-auth prevents CORS_ORIGIN=* wildcard/open-redirect leaks and strips unsafe redirect paths', async (t) => {
  const prevCors = [...config.corsOrigin];
  const prevGoogle = { ...config.google };
  config.corsOrigin = ['*'];
  config.google.clientId = 'test-client-id';
  config.google.clientSecret = 'test-client-secret';
  config.google.redirectUri = 'http://localhost:3100/auth/google/callback';
  t.after(() => {
    config.corsOrigin = prevCors;
    Object.assign(config.google, prevGoogle);
  });

  // Never yields '*' or attacker origin even when CORS_ORIGIN=*
  assert.equal(resolveAllowedOrigin('https://evil.com'), 'http://localhost:5173');
  assert.equal(resolveAllowedOrigin('*'), 'http://localhost:5173');
  assert.equal(
    resolveAllowedOrigin('https://evil.com', { requestHost: 'app.jobridge.local' }),
    'http://localhost:5173'
  );
  assert.equal(
    resolveAllowedOrigin('https://app.jobridge.local', { requestHost: 'app.jobridge.local' }),
    'https://app.jobridge.local'
  );
  assert.equal(resolveAllowedOrigin('http://localhost:5173'), 'http://localhost:5173');
  assert.equal(resolveAllowedOrigin('http://127.0.0.1:4173'), 'http://127.0.0.1:4173');

  // With non-localhost redirectUri and CORS_ORIGIN=*, fallback uses redirectOrigin instead of '*'
  config.google.redirectUri = 'https://api.jobridge.example/auth/google/callback';
  assert.equal(resolveAllowedOrigin('https://evil.com'), 'https://api.jobridge.example');
  assert.equal(resolveAllowedOrigin('https://api.jobridge.example'), 'https://api.jobridge.example');
  assert.notEqual(resolveAllowedOrigin('*'), '*');

  // Direct redirect sanitizer
  assert.equal(resolveSafeRedirect('/jobs/123?tab=apply'), '/jobs/123?tab=apply');
  for (const badRedirect of ['//evil.com', '/\\evil.com', '/foo\\bar', 'https://evil.com', '/a\nb']) {
    assert.equal(resolveSafeRedirect(badRedirect), '');
  }

  // buildGoogleLoginUrl + GET /api/auth/google/url embed safe origin/redirect into signed state
  const loginUrl = buildGoogleLoginUrl({
    origin: 'https://evil.com',
    redirect: '/\\evil.com',
    requestHost: 'app.jobridge.example'
  });
  const parsedAuthUrl = new URL(loginUrl);
  const statePayload = tryDecodeGoogleLoginState(parsedAuthUrl.searchParams.get('state'));
  assert.equal(statePayload.origin, 'https://api.jobridge.example');
  assert.equal(statePayload.redirect, '');

  const srv = await startTestApp((app) => {
    app.use('/api/auth', authRoutes);
  });
  t.after(() => srv.close());

  const urlRes = await requestJson(
    srv.baseUrl,
    '/api/auth/google/url?origin=https://evil.com&redirect=/%5Cevil.com'
  );
  assert.equal(urlRes.status, 200);
  const routeState = tryDecodeGoogleLoginState(new URL(urlRes.json.data.url).searchParams.get('state'));
  assert.equal(routeState.origin, 'https://api.jobridge.example');
  assert.equal(routeState.redirect, '');

  // Even if a state token ever carried origin='*' and redirect='/\\evil.com', completeGoogleLogin clamps both
  const legacyState = jwt.sign(
    { purpose: 'google_login', role: 'candidate', origin: '*', redirect: '/\\evil.com' },
    config.jwtSecret,
    { expiresIn: '5m' }
  );
  await assert.rejects(
    () => completeGoogleLogin({ state: legacyState, error: 'access_denied' }),
    (err) =>
      err?.code === 'GOOGLE_AUTH_CANCELLED' &&
      err?.details?.origin === 'https://api.jobridge.example'
  );
});

test('google-auth rejects unverified Google emails (verifiedEmail !== true) without creating or linking users', async (t) => {
  const prevGoogle = { ...config.google };
  config.google.clientId = 'test-client-id';
  config.google.clientSecret = 'test-client-secret';
  config.google.redirectUri = 'http://localhost:3100/auth/google/callback';
  t.after(() => {
    Object.assign(config.google, prevGoogle);
  });

  let createCalls = 0;
  let linkCalls = 0;
  let markVerifiedCalls = 0;
  let existingUser = null;

  t.mock.method(usersRepository, 'findByEmailWithPassword', async () => existingUser);
  t.mock.method(usersRepository, 'createWithPassword', async (input) => {
    createCalls += 1;
    return {
      ...input,
      isActive: true,
      emailVerified: false,
      hasPassword: false
    };
  });
  t.mock.method(usersRepository, 'linkGoogleAccount', async (id) => {
    linkCalls += 1;
    return { ...existingUser, id };
  });
  t.mock.method(usersRepository, 'markEmailVerified', async (id) => {
    markVerifiedCalls += 1;
    return {
      id,
      email: 'verified@example.com',
      role: 'candidate',
      name: 'Verified User',
      isActive: true,
      emailVerified: true,
      authProvider: 'google',
      hasPassword: false
    };
  });
  t.mock.method(profileService, 'getProfile', async () => null);

  let idTokenPayload = {
    email: 'unverified@example.com',
    email_verified: false,
    name: 'Unverified User'
  };
  let userInfoData = {
    email: 'unverified@example.com',
    verified_email: false,
    name: 'Unverified User'
  };

  t.mock.method(google.auth.OAuth2.prototype, 'verifyIdToken', async () => ({
    getPayload: () => idTokenPayload
  }));
  t.mock.method(google.auth.OAuth2.prototype, 'getToken', async () => ({
    tokens: { access_token: 'fake-access-token' }
  }));
  t.mock.method(google.auth.OAuth2.prototype, 'setCredentials', () => {});
  t.mock.method(google, 'oauth2', () => ({
    userinfo: {
      get: async () => ({ data: userInfoData })
    }
  }));

  // ID token flow with existing user in DB: verifiedEmail !== true still refuses to link or verify
  existingUser = {
    id: 'u-existing-unverified',
    email: 'unverified@example.com',
    role: 'candidate',
    name: 'Existing User',
    isActive: true,
    emailVerified: false,
    authProvider: 'password',
    hasPassword: true
  };
  for (const flag of [false, undefined, 'true']) {
    idTokenPayload = {
      email: 'unverified@example.com',
      email_verified: flag,
      name: 'Unverified User'
    };
    await assert.rejects(
      () => verifyGoogleIdToken({ credential: 'valid-looking-credential-token' }),
      (err) => err?.code === 'GOOGLE_EMAIL_UNVERIFIED' && err?.status === 403
    );
  }
  existingUser = null;
  assert.equal(createCalls, 0);
  assert.equal(linkCalls, 0);
  assert.equal(markVerifiedCalls, 0);

  // OAuth callback flow: verified_email !== true must reject before DB lookup/create/link
  const validState = jwt.sign(
    {
      purpose: 'google_login',
      role: 'candidate',
      origin: 'http://localhost:5173',
      redirect: '/profil'
    },
    config.jwtSecret,
    { expiresIn: '5m' }
  );
  userInfoData = {
    email: 'unverified@example.com',
    verified_email: false,
    name: 'Unverified User'
  };
  await assert.rejects(
    () => completeGoogleLogin({ code: 'auth-code-123', state: validState }),
    (err) =>
      err?.code === 'GOOGLE_EMAIL_UNVERIFIED' &&
      err?.status === 403 &&
      err?.details?.origin === 'http://localhost:5173'
  );
  assert.equal(createCalls, 0);
  assert.equal(linkCalls, 0);

  // Existing disabled user is rejected with 403 ACCOUNT_DISABLED even when Google email is verified
  existingUser = {
    id: 'u-google-disabled',
    email: 'disabled@example.com',
    role: 'candidate',
    name: 'Disabled User',
    isActive: false,
    emailVerified: true,
    authProvider: 'password',
    hasPassword: true
  };
  idTokenPayload = {
    email: 'disabled@example.com',
    email_verified: true,
    name: 'Disabled User'
  };
  await assert.rejects(
    () => verifyGoogleIdToken({ credential: 'valid-looking-credential-token' }),
    (err) => err?.code === 'ACCOUNT_DISABLED' && err?.status === 403
  );
  assert.equal(linkCalls, 0);

  // Valid verified_email === true creates & verifies new user cleanly
  existingUser = null;
  userInfoData = {
    email: 'verified@example.com',
    verified_email: true,
    name: 'Verified User',
    given_name: 'Verified',
    family_name: 'User'
  };
  const loginRes = await completeGoogleLogin({ code: 'auth-code-ok', state: validState });
  assert.equal(createCalls, 1);
  assert.equal(markVerifiedCalls, 1);
  assert.equal(loginRes.origin, 'http://localhost:5173');
  assert.equal(loginRes.redirect, '/profil');
  assert.equal(loginRes.googleHint.email, 'verified@example.com');
  assert.ok(jwt.verify(loginRes.token, config.jwtSecret));
});

// ============================================================================
// (d) middleware/auth.js
// ============================================================================

test('requireAuth, optionalAuth, and requireRole validate user existence, active status, and sync DB claims onto req.user', async (t) => {
  const dbUsers = new Map([
    [
      'u-active',
      {
        id: 'u-active',
        email: 'fresh-db@example.com',
        role: 'employer',
        name: 'Fresh DB Name',
        emailVerified: true,
        isActive: true
      }
    ],
    [
      'u-disabled',
      {
        id: 'u-disabled',
        email: 'disabled@example.com',
        role: 'candidate',
        name: 'Disabled User',
        emailVerified: true,
        isActive: false
      }
    ],
    [
      'u-downgraded',
      {
        id: 'u-downgraded',
        email: 'downgraded@example.com',
        role: 'candidate',
        name: 'Regular User',
        emailVerified: false,
        isActive: true
      }
    ]
  ]);

  let throwOnId = null;
  t.mock.method(usersRepository, 'findById', async (id) => {
    if (throwOnId === id) {
      throw new Error('DB connection dropped');
    }
    const user = dbUsers.get(id);
    return user ? { ...user } : null;
  });

  const srv = await startTestApp((app) => {
    app.get('/private', requireAuth, (req, res) => {
      res.json({ data: req.user });
    });
    app.get('/admin-only', requireAuth, requireRole('admin'), (req, res) => {
      res.json({ data: { ok: true, role: req.user.role } });
    });
    app.get('/public', optionalAuth, (req, res) => {
      res.json({ data: { user: req.user ?? null } });
    });
  });
  t.after(() => srv.close());

  // Missing / malformed / invalid tokens -> 401 UNAUTHENTICATED
  for (const authHeader of [undefined, 'Basic abc', 'Bearer', 'Bearer a b', 'Bearer not-a-jwt']) {
    const res = await requestJson(srv.baseUrl, '/private', {
      headers: authHeader ? { Authorization: authHeader } : {}
    });
    assert.equal(res.status, 401);
    assert.equal(res.json?.error?.code, 'UNAUTHENTICATED');
  }

  // Valid JWT whose user no longer exists in DB -> 401 UNAUTHENTICATED
  const ghostToken = issueAuthToken({
    id: 'u-deleted',
    email: 'ghost@example.com',
    role: 'candidate',
    name: 'Ghost'
  });
  const ghostRes = await requestJson(srv.baseUrl, '/private', { token: ghostToken });
  assert.equal(ghostRes.status, 401);
  assert.equal(ghostRes.json?.error?.code, 'UNAUTHENTICATED');

  // Valid JWT whose DB user has isActive === false -> 403 ACCOUNT_DISABLED
  const disabledToken = issueAuthToken({
    id: 'u-disabled',
    email: 'disabled@example.com',
    role: 'candidate',
    name: 'Disabled User'
  });
  const disabledRes = await requestJson(srv.baseUrl, '/private', { token: disabledToken });
  assert.equal(disabledRes.status, 403);
  assert.equal(disabledRes.json?.error?.code, 'ACCOUNT_DISABLED');

  // Stale JWT claims are overwritten by fresh DB values on req.user
  const staleToken = issueAuthToken({
    id: 'u-active',
    email: 'stale-jwt@example.com',
    role: 'candidate',
    name: 'Stale JWT Name'
  });
  const activeRes = await requestJson(srv.baseUrl, '/private', { token: staleToken });
  assert.equal(activeRes.status, 200);
  assert.equal(activeRes.json?.data?.sub, 'u-active');
  assert.equal(activeRes.json?.data?.email, 'fresh-db@example.com');
  assert.equal(activeRes.json?.data?.role, 'employer');
  assert.equal(activeRes.json?.data?.name, 'Fresh DB Name');
  assert.equal(activeRes.json?.data?.emailVerified, true);
  assert.equal(activeRes.json?.data?.isActive, true);

  // Stale JWT claiming admin role is blocked by DB-synced role in requireRole
  const staleAdminToken = issueAuthToken({
    id: 'u-downgraded',
    email: 'downgraded@example.com',
    role: 'admin',
    name: 'Regular User'
  });
  const adminRes = await requestJson(srv.baseUrl, '/admin-only', { token: staleAdminToken });
  assert.equal(adminRes.status, 403);
  assert.equal(adminRes.json?.error?.code, 'FORBIDDEN');

  // requireAuth propagates unexpected DB failures as 500 rather than swallowing them
  throwOnId = 'u-active';
  const origConsoleError = console.error;
  console.error = () => {};
  try {
    const privDbErr = await requestJson(srv.baseUrl, '/private', { token: staleToken });
    assert.equal(privDbErr.status, 500);
    assert.equal(privDbErr.json?.error?.code, 'INTERNAL');
  } finally {
    console.error = origConsoleError;
    throwOnId = null;
  }

  // optionalAuth: anonymous, invalid, missing, disabled, and DB-error all pass as req.user === null
  const pubAnon = await requestJson(srv.baseUrl, '/public');
  assert.equal(pubAnon.status, 200);
  assert.equal(pubAnon.json?.data?.user, null);

  const pubInvalid = await requestJson(srv.baseUrl, '/public', { token: 'bad.jwt.token' });
  assert.equal(pubInvalid.status, 200);
  assert.equal(pubInvalid.json?.data?.user, null);

  const pubGhost = await requestJson(srv.baseUrl, '/public', { token: ghostToken });
  assert.equal(pubGhost.status, 200);
  assert.equal(pubGhost.json?.data?.user, null);

  const pubDisabled = await requestJson(srv.baseUrl, '/public', { token: disabledToken });
  assert.equal(pubDisabled.status, 200);
  assert.equal(pubDisabled.json?.data?.user, null);

  throwOnId = 'u-active';
  const pubDbErr = await requestJson(srv.baseUrl, '/public', { token: staleToken });
  assert.equal(pubDbErr.status, 200);
  assert.equal(pubDbErr.json?.data?.user, null);
  throwOnId = null;

  // optionalAuth: active user gets DB-synced fields
  const pubActive = await requestJson(srv.baseUrl, '/public', { token: staleToken });
  assert.equal(pubActive.status, 200);
  assert.equal(pubActive.json?.data?.user?.email, 'fresh-db@example.com');
  assert.equal(pubActive.json?.data?.user?.role, 'employer');
  assert.equal(pubActive.json?.data?.user?.name, 'Fresh DB Name');
  assert.equal(pubActive.json?.data?.user?.emailVerified, true);
  assert.equal(pubActive.json?.data?.user?.isActive, true);
});
