import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config.js';
import { pool } from '../src/db.js';
import { cvRepository } from '../src/modules/cv/cv.repository.js';
import { cvRepository as mysqlCvRepository } from '../src/modules/cv/cv.repository.mysql.js';
import {
  buildAtsCvFromProfile,
  syncProfileToDefaultCv
} from '../src/modules/cv/cv.profile-sync.js';
import { renderAtsCvPdfBuffer } from '../src/modules/cv/cv.ats-pdf.js';
import { extractCvTextFromBuffer } from '../src/modules/cv/cv.parser.js';
import { parseCvTextWithGemini } from '../src/modules/cv/cv.ai.service.js';
import {
  certificateSchema,
  profileUpdateSchema,
  projectSchema
} from '../src/modules/profile/profile.schemas.js';
import {
  savePhotoFromDrive,
  savePhotoFromUrl
} from '../src/modules/profile/profile.storage.js';
import { profileService } from '../src/modules/profile/profile.service.js';
import { usersRepository } from '../src/modules/users/users.repository.js';
import { applicationsRepository } from '../src/modules/applications/applications.repository.js';
import { generateUserDataPdf } from '../src/modules/auth/data-export.service.js';

function assertValidPdfBuffer(buffer) {
  assert.ok(Buffer.isBuffer(buffer), 'Expected a Buffer');
  assert.ok(buffer.length > 100, 'Expected non-trivial PDF byte length');
  assert.equal(buffer.subarray(0, 5).toString('ascii'), '%PDF-');
  const tail = buffer.subarray(-32).toString('ascii');
  assert.ok(tail.includes('%%EOF'), `Expected %%EOF trailer, got tail: ${tail}`);
}

test('buildAtsCvFromProfile and syncProfileToDefaultCv clear deleted fields without resurrecting active CV data', async (t) => {
  const emptyProfile = {
    firstName: 'Ayşe',
    lastName: 'Yılmaz',
    email: 'ayse@example.com',
    headline: '',
    summary: '',
    skills: [],
    experiences: [],
    educations: [],
    projects: [],
    certificates: [],
    languages: []
  };

  const ats = buildAtsCvFromProfile(emptyProfile);
  assert.equal(ats.name, 'Ayşe Yılmaz');
  assert.equal(ats.headline, '');
  assert.equal(ats.summary, '');
  assert.deepEqual(ats.skills, []);
  assert.deepEqual(ats.experiences, []);
  assert.deepEqual(ats.education, []);
  assert.deepEqual(ats.projects, []);

  const activeCv = {
    id: 'cv-active-1',
    candidateId: 'cand-1',
    title: 'Eski CV',
    headline: 'Kıdemli Geliştirici',
    summary: 'Eski özet metni',
    skills: ['TypeScript', 'Node.js'],
    experiences: [{ company: 'OldCo', role: 'Dev', startDate: '2020-01', endDate: null }],
    education: [{ school: 'ODTÜ', degree: 'Lisans', startDate: '2015-09', endDate: '2019-06' }],
    projects: [{ name: 'OldProj', technologies: ['React'] }],
    isActive: true
  };

  let updatedPatch = null;
  t.mock.method(cvRepository, 'listByCandidate', async () => [activeCv]);
  t.mock.method(cvRepository, 'deactivateAll', async () => {
    throw new Error('deactivateAll should not be called when active CV is already active');
  });
  t.mock.method(cvRepository, 'update', async (id, patch) => {
    updatedPatch = { id, patch };
    return { ...activeCv, ...patch };
  });

  const synced = await syncProfileToDefaultCv('cand-1', emptyProfile);
  assert.ok(updatedPatch);
  assert.equal(updatedPatch.id, 'cv-active-1');
  assert.equal(updatedPatch.patch.headline, null);
  assert.equal(updatedPatch.patch.summary, null);
  assert.deepEqual(updatedPatch.patch.skills, []);
  assert.deepEqual(updatedPatch.patch.experiences, []);
  assert.deepEqual(updatedPatch.patch.education, []);
  assert.deepEqual(updatedPatch.patch.projects, []);
  assert.deepEqual(updatedPatch.patch.parsedJson.certificates, []);
  assert.deepEqual(updatedPatch.patch.parsedJson.languages, []);
  assert.equal(synced.isActive, true);
});

test('syncProfileToDefaultCv activates an inactive existing CV or creates one when none exist', async (t) => {
  const inactiveCv = { id: 'cv-inactive-1', candidateId: 'cand-2', isActive: false };
  const calls = [];

  t.mock.method(cvRepository, 'listByCandidate', async () => [inactiveCv]);
  t.mock.method(cvRepository, 'deactivateAll', async (cid) => {
    calls.push(['deactivateAll', cid]);
  });
  t.mock.method(cvRepository, 'update', async (id, patch) => {
    calls.push(['update', id, patch.isActive]);
    return { id, ...patch };
  });

  await syncProfileToDefaultCv('cand-2', { firstName: 'Can', lastName: 'Demir', skills: ['Go'] });
  assert.deepEqual(calls, [
    ['deactivateAll', 'cand-2'],
    ['update', 'cv-inactive-1', true]
  ]);

  let createdPayload = null;
  t.mock.method(cvRepository, 'listByCandidate', async () => []);
  t.mock.method(cvRepository, 'create', async (cv) => {
    createdPayload = cv;
    return cv;
  });

  await syncProfileToDefaultCv('cand-3', { firstName: 'Deniz', lastName: 'Kaya', skills: ['Rust'] });
  assert.ok(createdPayload);
  assert.equal(createdPayload.candidateId, 'cand-3');
  assert.equal(createdPayload.isActive, true);
  assert.equal(createdPayload.template, 'editorial');
  assert.equal(createdPayload.file, null);
  assert.deepEqual(createdPayload.skills, ['Rust']);
});

test('cv.repository.mysql create/update/remove do not touch candidate_skills or candidate_profiles', async (t) => {
  const executedSql = [];
  t.mock.method(pool, 'execute', async (sql) => {
    const normalized = String(sql).replace(/\s+/g, ' ').trim();
    executedSql.push(normalized);
    if (normalized.startsWith('SELECT * FROM cvs WHERE id = ?')) {
      return [[{
        id: 'cv-1',
        candidate_id: 'cand-1',
        title: 'Ham PDF',
        headline: null,
        summary: null,
        experiences: '[]',
        education: '[]',
        projects: '[]',
        skills: '[]',
        file_path: 'uploads/cv/raw.pdf',
        file_original_name: 'raw.pdf',
        file_stored_name: 'raw.pdf',
        file_mime_type: 'application/pdf',
        file_size: 1024,
        file_sha256: 'deadbeef',
        raw_text: null,
        parsed_json: null,
        is_active: 1,
        template: 'editorial',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }]];
    }
    return [{ affectedRows: 1 }];
  });

  const now = new Date().toISOString();
  await mysqlCvRepository.create({
    id: 'cv-1',
    candidateId: 'cand-1',
    title: 'Ham PDF',
    skills: [],
    experiences: [],
    education: [],
    projects: [],
    file: {
      originalName: 'raw.pdf',
      storedName: 'raw.pdf',
      path: 'uploads/cv/raw.pdf',
      mimeType: 'application/pdf',
      size: 1024,
      sha256: 'deadbeef'
    },
    isActive: true,
    createdAt: now,
    updatedAt: now
  });

  await mysqlCvRepository.update('cv-1', {
    title: 'Güncel PDF',
    skills: ['SQL'],
    updatedAt: now
  });

  const removed = await mysqlCvRepository.remove('cv-1');
  assert.equal(removed, true);
  assert.ok(executedSql.length >= 4);

  for (const sql of executedSql) {
    assert.equal(/candidate_skills/i.test(sql), false, `Unexpected candidate_skills query: ${sql}`);
    assert.equal(/candidate_profiles/i.test(sql), false, `Unexpected candidate_profiles query: ${sql}`);
  }
});

test('profile schemas reject javascript:/data: URLs and accept https URLs', () => {
  const badUrls = [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://files.example.com/cv.pdf'
  ];

  for (const badUrl of badUrls) {
    assert.equal(profileUpdateSchema.safeParse({ linkedinUrl: badUrl }).success, false);
    assert.equal(profileUpdateSchema.safeParse({ githubUrl: badUrl }).success, false);
    assert.equal(profileUpdateSchema.safeParse({ portfolioUrl: badUrl }).success, false);
    assert.equal(
      profileUpdateSchema.safeParse({ customLinks: [{ label: 'Site', url: badUrl }] }).success,
      false
    );
    assert.equal(projectSchema.safeParse({ name: 'Proje', url: badUrl }).success, false);
    assert.equal(
      certificateSchema.safeParse({ name: 'Cert', issuer: 'Org', credentialUrl: badUrl }).success,
      false
    );
  }

  assert.equal(
    profileUpdateSchema.safeParse({
      linkedinUrl: 'https://www.linkedin.com/in/aday',
      githubUrl: 'https://github.com/aday',
      portfolioUrl: 'https://aday.example.com',
      customLinks: [{ label: 'Blog', url: 'https://blog.example.com/yazi' }]
    }).success,
    true
  );
  assert.equal(
    projectSchema.safeParse({ name: 'Proje', url: 'https://github.com/aday/proje' }).success,
    true
  );
  assert.equal(
    certificateSchema.safeParse({
      name: 'Cert',
      issuer: 'Org',
      credentialUrl: 'https://certs.example.com/123'
    }).success,
    true
  );
});

test('savePhotoFromUrl and savePhotoFromDrive reject non-raster content types and >3MB streams (content-length and chunked)', async (t) => {
  const driveUrl = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view';
  const photoUrl = 'https://cdn.example.com/avatar';

  // 1. Non-raster & non-image content types (image/svg+xml, text/html)
  for (const contentType of ['image/svg+xml', 'text/html; charset=utf-8']) {
    t.mock.method(globalThis, 'fetch', async () =>
      new Response('<svg/>', { status: 200, headers: { 'content-type': contentType } })
    );
    assert.equal(await savePhotoFromUrl(photoUrl), null);

    await assert.rejects(
      () => savePhotoFromDrive(driveUrl),
      (err) => err.code === 'DRIVE_NOT_IMAGE' && err.status === 400
    );
  }

  // 2. Rejects > 3 MB via content-length header without buffering
  const overLimitBytes = 3 * 1024 * 1024 + 1;
  t.mock.method(globalThis, 'fetch', async () =>
    new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: {
        'content-type': 'image/png',
        'content-length': String(overLimitBytes)
      }
    })
  );
  assert.equal(await savePhotoFromUrl(photoUrl), null);
  await assert.rejects(
    () => savePhotoFromDrive(driveUrl),
    (err) => err.code === 'PHOTO_TOO_LARGE' && err.status === 413
  );

  // 3. Rejects > 3 MB via chunked ReadableStream without content-length and cancels stream
  const makeChunkedOverLimitResponse = (tracker) => {
    const chunk = new Uint8Array(1024 * 1024); // 1 MB per pull
    let pulled = 0;
    const stream = new ReadableStream({
      pull(controller) {
        pulled += 1;
        tracker.pulled = pulled;
        if (pulled > 10) {
          controller.close();
          return;
        }
        controller.enqueue(chunk);
      },
      cancel() {
        tracker.cancelled = true;
      }
    });
    return new Response(stream, {
      status: 200,
      headers: { 'content-type': 'image/jpeg' }
    });
  };

  const urlTracker = { pulled: 0, cancelled: false };
  t.mock.method(globalThis, 'fetch', async () => makeChunkedOverLimitResponse(urlTracker));
  assert.equal(await savePhotoFromUrl(photoUrl), null);
  assert.equal(urlTracker.cancelled, true);
  assert.ok(urlTracker.pulled <= 5, `Expected stream to abort early, pulled ${urlTracker.pulled}`);

  const driveTracker = { pulled: 0, cancelled: false };
  t.mock.method(globalThis, 'fetch', async () => makeChunkedOverLimitResponse(driveTracker));
  await assert.rejects(
    () => savePhotoFromDrive(driveUrl),
    (err) => err.code === 'PHOTO_TOO_LARGE' && err.status === 413
  );
  assert.equal(driveTracker.cancelled, true);
  assert.ok(driveTracker.pulled <= 5);

  // 4. Rejects non-https URLs without calling fetch
  let fetchCalled = false;
  t.mock.method(globalThis, 'fetch', async () => {
    fetchCalled = true;
    return new Response();
  });
  assert.equal(await savePhotoFromUrl('http://cdn.example.com/avatar.png'), null);
  assert.equal(fetchCalled, false);
});

test('renderAtsCvPdfBuffer and generateUserDataPdf emit valid PDFs with Turkish chars and page breaks', async (t) => {
  const turkish = 'ğüşıöç ĞÜŞİÖÇ';
  const longText = `Uzun açıklama ${turkish}. `.repeat(18);

  const atsPdf = await renderAtsCvPdfBuffer({
    name: `Çağrı Şahin ${turkish}`,
    headline: `Kıdemli Yazılım Mühendisi — ${turkish}`,
    contact: {
      email: 'cagri@example.com',
      phone: '+90 555 111 22 33',
      location: 'İstanbul, Türkiye'
    },
    summary: longText,
    skills: ['TypeScript', 'PostgreSQL', 'Mimari Tasarım', 'Ölçeklenebilir Sistemler'],
    experiences: Array.from({ length: 12 }, (_, idx) => ({
      role: `Mühendis #${idx + 1}`,
      company: `Şirket ${turkish}`,
      startDate: '2020-01',
      endDate: idx === 0 ? null : '2022-06',
      isCurrent: idx === 0,
      location: 'İzmir',
      description: longText
    })),
    education: Array.from({ length: 4 }, (_, idx) => ({
      school: `Üniversite #${idx + 1} ${turkish}`,
      degree: 'Yüksek Lisans',
      field: 'Bilgisayar Mühendisliği',
      startDate: '2014-09',
      endDate: '2018-06',
      grade: '3.85',
      description: longText
    })),
    projects: Array.from({ length: 4 }, (_, idx) => ({
      name: `Proje ${idx + 1} ${turkish}`,
      url: 'https://github.com/example/proj',
      technologies: ['Node.js', 'React'],
      description: longText
    })),
    certificates: [{ name: `Sertifika ${turkish}`, issuer: 'Kurum', issueDate: '2023-05' }],
    languages: [{ language: 'Türkçe', proficiency: 'native' }]
  });
  assertValidPdfBuffer(atsPdf);

  t.mock.method(usersRepository, 'findById', async () => ({
    id: 'user-export-1',
    name: `Yağmur Öztürk ${turkish}`,
    email: 'yagmur@example.com',
    role: 'candidate',
    emailVerified: true,
    authProvider: 'password',
    createdAt: '2025-01-01T00:00:00.000Z'
  }));
  t.mock.method(profileService, 'getProfile', async () => ({
    firstName: 'Yağmur',
    additionalName: 'İpek',
    lastName: 'Öztürk',
    headline: `Ürün Mühendisi ${turkish}`,
    industry: 'Yazılım',
    summary: longText,
    country: 'Türkiye',
    city: 'Ankara',
    experiences: Array.from({ length: 10 }, (_, idx) => ({
      title: `Pozisyon ${idx + 1} ${turkish}`,
      company: 'Anadolu Teknoloji',
      startMonth: '2021-01',
      endMonth: '2023-01',
      isCurrent: false,
      location: 'Ankara',
      description: longText
    })),
    educations: Array.from({ length: 4 }, (_, idx) => ({
      school: `İTÜ ${idx + 1}`,
      degree: 'Lisans',
      fieldOfStudy: 'Yazılım',
      startMonth: '2016-09',
      endMonth: '2020-06',
      isCurrent: false,
      description: longText
    }))
  }));
  t.mock.method(cvRepository, 'listByCandidate', async () => [
    { title: `Özgeçmiş ${turkish}`, skills: ['Node.js', 'SQL'], updatedAt: '2025-02-01T00:00:00.000Z' }
  ]);
  t.mock.method(applicationsRepository, 'listByCandidate', async () => [
    { jobTitle: `İlan ${turkish}`, status: 'submitted', createdAt: '2025-02-02T00:00:00.000Z', matchScore: 92 }
  ]);

  const exported = await generateUserDataPdf('user-export-1');
  assert.ok(exported);
  assert.equal(exported.user.id, 'user-export-1');
  assertValidPdfBuffer(exported.buffer);
});

test('extractCvTextFromBuffer handles txt/md and rejects missing/unsupported/corrupt/empty inputs', async () => {
  const txtRes = await extractCvTextFromBuffer({
    originalname: 'resume.txt',
    mimetype: 'text/plain',
    buffer: Buffer.from('  Merhaba\r\nDünya\u0000  ', 'utf8')
  });
  assert.equal(txtRes.format, 'txt');
  assert.equal(txtRes.text, 'Merhaba\nDünya');
  assert.equal(txtRes.truncated, false);

  const mdRes = await extractCvTextFromBuffer({
    originalname: 'resume.md',
    mimetype: 'application/octet-stream',
    buffer: Buffer.from('# Özgeçmiş\n- Node.js', 'utf8')
  });
  assert.equal(mdRes.format, 'md');
  assert.equal(mdRes.text, '# Özgeçmiş\n- Node.js');

  await assert.rejects(
    () => extractCvTextFromBuffer({ originalname: 'old.doc', mimetype: 'application/msword', buffer: Buffer.from('x') }),
    (err) => err.status === 415 && err.code === 'UNSUPPORTED_DOC'
  );

  await assert.rejects(
    () => extractCvTextFromBuffer({ originalname: 'photo.png', mimetype: 'image/png', buffer: Buffer.from('x') }),
    (err) => err.status === 415 && err.code === 'INVALID_FILE_TYPE'
  );

  await assert.rejects(
    () => extractCvTextFromBuffer({ originalname: 'resume.txt', mimetype: 'text/plain' }),
    (err) => err.status === 400 && err.code === 'FILE_REQUIRED'
  );

  await assert.rejects(
    () => extractCvTextFromBuffer({
      originalname: 'broken.pdf',
      mimetype: 'application/pdf',
      buffer: Buffer.from('not-a-valid-pdf-stream')
    }),
    (err) => err.status === 422 && err.code === 'CV_PARSE_FAILED'
  );

  await assert.rejects(
    () => extractCvTextFromBuffer({
      originalname: 'empty.txt',
      mimetype: 'text/plain',
      buffer: Buffer.from('   \n\t  ')
    }),
    (err) => err.status === 422 && err.code === 'CV_TEXT_EMPTY'
  );
});

test('parseCvTextWithGemini validates Gemini config, minimum length, and URL normalization', async (t) => {
  const prevApiKey = config.gemini.apiKey;
  t.after(() => {
    config.gemini.apiKey = prevApiKey;
  });

  config.gemini.apiKey = '';
  await assert.rejects(
    () => parseCvTextWithGemini('Yeterince uzun bir CV metni burada yer alıyor.'),
    (err) => err.status === 503 && err.code === 'GEMINI_NOT_CONFIGURED'
  );

  config.gemini.apiKey = 'test-gemini-key';
  await assert.rejects(
    () => parseCvTextWithGemini('Çok kısa'),
    (err) => err.status === 422 && err.code === 'CV_TEXT_TOO_SHORT'
  );

  t.mock.method(globalThis, 'fetch', async () =>
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    title: 'Test CV',
                    headline: 'Backend Developer',
                    summary: 'Deneyimli geliştirici',
                    skills: ['Node.js', 'node.js', 'SQL'],
                    experiences: [],
                    education: [],
                    projects: [
                      { name: 'UnsafeProj', url: 'javascript:alert(1)', technologies: ['JS'] },
                      { name: 'SafeProj', url: 'https://github.com/example/safe', technologies: ['TS'] }
                    ],
                    contact: {
                      email: 'dev@example.com',
                      phone: '+90 555 000 00 00',
                      linkedin: 'javascript:alert(1)',
                      github: 'https://github.com/example',
                      website: 'data:text/html,hi'
                    }
                  })
                }
              ]
            }
          }
        ]
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  );

  const parsed = await parseCvTextWithGemini('Node.js ve SQL konusunda 5 yıllık backend geliştirme deneyimi.');
  assert.equal(parsed.title, 'Test CV');
  assert.deepEqual(parsed.skills, ['Node.js', 'SQL']);
  assert.equal(parsed.contact.linkedin, null);
  assert.equal(parsed.contact.website, null);
  assert.equal(parsed.contact.github, 'https://github.com/example');
  assert.equal(parsed.projects[0].url, undefined);
  assert.equal(parsed.projects[1].url, 'https://github.com/example/safe');
});
