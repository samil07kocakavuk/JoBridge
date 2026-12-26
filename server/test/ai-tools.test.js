import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getToolCatalog,
  isSideEffectTool,
  runTool,
  validateToolStep
} from '../src/modules/ai/tools.js';
import { config } from '../src/config.js';
import { generateJson } from '../src/integrations/gemini/client.js';
import {
  buildFallbackSuggestions,
  inferSuggestionTone,
  isYesNoQuestion,
  normalizeSuggestions
} from '../src/modules/ai/suggestions.js';
import { buildAcademicDraftFromAuthor } from '../src/modules/ai/planner.js';
import { isEmptyReadData, summarizeCompletedRead } from '../src/modules/ai/assistant.js';
import { sanitizeAcademicAiDraft } from '../src/modules/research/academic-ai.service.js';

const employer = { sub: '11111111-1111-4111-8111-111111111111', role: 'employer' };
const candidate = { sub: '22222222-2222-4222-8222-222222222222', role: 'candidate' };

test('employer catalog exposes interview and message tools and hides academic-only tools for non-academic employers', () => {
  const names = getToolCatalog('employer', employer).map((tool) => tool.name);
  assert.ok(names.includes('list_my_jobs'));
  assert.ok(names.includes('schedule_interview'));
  assert.ok(names.includes('send_application_message'));
  assert.ok(names.includes('create_job'));
  assert.ok(names.includes('reschedule_interview'));
  assert.ok(names.includes('cancel_interview'));
  assert.equal(names.includes('list_employer_research'), false);
  assert.equal(names.includes('list_employer_research_applications'), false);
  assert.equal(names.includes('apply_to_job'), false);

  const academicEmployerNames = getToolCatalog('employer', { ...employer, isAcademic: true }).map((tool) => tool.name);
  assert.ok(academicEmployerNames.includes('list_employer_research'));
  assert.ok(academicEmployerNames.includes('list_employer_research_applications'));
});

test('candidate catalog exposes apply but not interview scheduling', () => {
  const names = getToolCatalog('candidate').map((tool) => tool.name);
  assert.ok(names.includes('apply_to_job'));
  assert.ok(names.includes('list_my_applications'));
  assert.ok(names.includes('get_my_profile'));
  assert.ok(names.includes('assist_profile'));
  assert.ok(names.includes('tailor_profile'));
  assert.equal(names.includes('list_my_cvs'), false);
  assert.equal(names.includes('get_my_cv'), false);
  assert.equal(names.includes('create_cv'), false);
  assert.equal(names.includes('delete_cv'), false);
  assert.ok(names.includes('withdraw_application'));
  assert.ok(names.includes('list_my_interviews'));
  assert.ok(names.includes('list_my_conversations'));
  assert.ok(names.includes('get_job_detail'));
  assert.ok(names.includes('search_research_opportunities'));
  assert.ok(names.includes('toggle_academic_account'));
  assert.ok(names.includes('create_research'));
  assert.ok(names.includes('my_research_posts'));
  assert.ok(names.includes('research_applicants'));
  assert.equal(names.includes('list_my_jobs'), false);
  assert.equal(names.includes('schedule_interview'), false);
});

test('normalizeSuggestions handles strings, tones, deduplication, and cap', () => {
  const result = normalizeSuggestions([
    'Evet, devam et',
    { label: 'evet, devam et', tone: 'neutral' },
    { label: 'Hayır, vazgeç', tone: 'negative' },
    'Detayları göster',
    'Başka seçenek',
    'Beşinci öğe'
  ]);
  assert.equal(result.length, 4);
  assert.deepEqual(result[0], { label: 'Evet, devam et', text: 'Evet, devam et', tone: 'positive' });
  assert.deepEqual(result[1], { label: 'Hayır, vazgeç', text: 'Hayır, vazgeç', tone: 'negative' });
  assert.equal(inferSuggestionTone('Şimdilik kalsın'), 'negative');
  assert.equal(inferSuggestionTone('Olur, uygula'), 'positive');
});

test('isYesNoQuestion detects Turkish confirmation prompts and ignores open questions', () => {
  assert.equal(isYesNoQuestion('Bu ilanı yayınlamamı ister misin?'), true);
  assert.equal(isYesNoQuestion('Mülakatı iptal edeyim mi?'), true);
  assert.equal(isYesNoQuestion('Devam edelim mi?'), true);
  assert.equal(isYesNoQuestion('Hangi ilan için mülakat planlayayım?'), false);
  assert.equal(isYesNoQuestion('Tarih ve saat nedir?'), false);
});

test('buildFallbackSuggestions provides positive and negative options for questions', () => {
  const cancelReply = buildFallbackSuggestions({ reply: 'Bu mülakatı iptal edeyim mi?', role: 'employer' });
  assert.ok(cancelReply.some((item) => item.tone === 'positive' && item.label.includes('iptal')));
  assert.ok(cancelReply.some((item) => item.tone === 'negative'));

  const jobsReply = buildFallbackSuggestions({
    reply: 'Senin için ilanlar buldum.',
    role: 'candidate',
    data: { type: 'jobs', jobs: [{ id: '1' }, { id: '2' }] }
  });
  assert.equal(jobsReply.some((item) => /CV’lerimi|CV'lerimi/i.test(item.label)), false);
  assert.ok(jobsReply.some((item) => item.label === 'Profilimi göster'));

  assert.deepEqual(
    buildFallbackSuggestions({ reply: 'Onaylar mısın?', role: 'employer', hasPlan: true }),
    []
  );
});

test('buildAcademicDraftFromAuthor fills institution, orcid, and topics without inventing biography', () => {
  const draft = buildAcademicDraftFromAuthor({
    id: 'https://openalex.org/A5019378858',
    name: 'Emin Borandağ',
    orcid: 'https://orcid.org/0000-0001-5553-2707',
    worksCount: 84,
    citedByCount: 586,
    institutions: ['Manisa Celal Bayar University', 'Trakya University'],
    topics: ['Software Engineering Research', 'Artificial intelligence']
  });
  assert.equal(draft.orcid, '0000-0001-5553-2707');
  assert.equal(draft.institution, 'Manisa Celal Bayar University');
  assert.equal(draft.field, 'Software Engineering Research');
  assert.ok(draft.researchInterests.includes('Artificial intelligence'));
  assert.equal(draft.biography, undefined);
});

test('sanitizeAcademicAiDraft keeps valid fields and strips invalid ORCID or URLs', () => {
  const draft = sanitizeAcademicAiDraft({
    institution: 'Manisa Celal Bayar University',
    academicTitle: 'Doç. Dr.',
    orcid: 'https://orcid.org/0000-0001-5553-2707',
    scholarUrl: 'javascript:alert(1)',
    biography: 'Yazılım mühendisliği alanında araştırmacı.',
    department: '   '
  });
  assert.equal(draft.institution, 'Manisa Celal Bayar University');
  assert.equal(draft.academicTitle, 'Doç. Dr.');
  assert.equal(draft.orcid, '0000-0001-5553-2707');
  assert.equal(draft.scholarUrl, undefined);
  assert.equal(draft.department, undefined);
  assert.equal(draft.biography, 'Yazılım mühendisliği alanında araştırmacı.');
});

test('buildFallbackSuggestions offers direct selection buttons for academic_authors', () => {
  const single = buildFallbackSuggestions({
    reply: 'Eşleşen profil bulundu.',
    role: 'candidate',
    data: {
      type: 'academic_authors',
      authors: [{ id: 'https://openalex.org/A1', name: 'Emin Borandağ', worksCount: 84 }]
    }
  });
  assert.ok(single.some((item) => item.tone === 'positive' && item.text.includes('https://openalex.org/A1')));
  assert.ok(single.some((item) => item.tone === 'negative'));

  const multi = buildFallbackSuggestions({
    reply: 'Birden fazla profil bulundu.',
    role: 'candidate',
    data: {
      type: 'academic_authors',
      authors: [
        { id: 'https://openalex.org/A1', name: 'Emin Borandağ', worksCount: 84 },
        { id: 'https://openalex.org/A2', name: 'Emin Borandağ', worksCount: 1 }
      ]
    }
  });
  assert.ok(multi.some((item) => item.text.includes('https://openalex.org/A1')));
  assert.ok(multi.some((item) => item.text.includes('https://openalex.org/A2')));
  assert.ok(multi.some((item) => item.tone === 'negative'));
});

test('side-effect tools are marked for confirmation', () => {
  assert.equal(isSideEffectTool('schedule_interview'), true);
  assert.equal(isSideEffectTool('send_application_message'), true);
  assert.equal(isSideEffectTool('rank_applicants'), false);
});

test('unknown tool is rejected', () => {
  assert.throws(
    () => validateToolStep(employer, { tool: 'drop_database', args: {} }),
    (error) => error.code === 'AI_TOOL_UNKNOWN'
  );
});

test('role-restricted tool is rejected', () => {
  assert.throws(
    () => validateToolStep(candidate, { tool: 'schedule_interview', args: {} }),
    (error) => error.code === 'AI_TOOL_FORBIDDEN'
  );
});

test('invalid arguments are rejected', () => {
  assert.throws(
    () => validateToolStep(employer, {
      tool: 'schedule_interview',
      args: { applicationId: 'not-a-uuid' }
    }),
    (error) => error.code === 'AI_TOOL_ARGS_INVALID'
  );
});

test('valid message step passes and keeps side-effect marker', () => {
  const step = validateToolStep(employer, {
    tool: 'send_application_message',
    args: {
      applicationId: '33333333-3333-4333-8333-333333333333',
      body: 'Mülakata katılımınız zorunludur.'
    },
    label: 'Katılım mesajını gönder'
  });
  assert.equal(step.tool, 'send_application_message');
  assert.equal(step.sideEffect, true);
  assert.equal(step.args.body, 'Mülakata katılımınız zorunludur.');
});

test('update_application_status accepts optional rejectionReason and rejects overly long text', () => {
  const step = validateToolStep(employer, {
    tool: 'update_application_status',
    args: {
      applicationId: '33333333-3333-4333-8333-333333333333',
      status: 'rejected',
      rejectionReason: 'Pozisyon için daha kıdemli bir aday seçildi.'
    },
    label: 'Başvuruyu reddet'
  });
  assert.equal(step.tool, 'update_application_status');
  assert.equal(step.sideEffect, true);
  assert.equal(step.args.rejectionReason, 'Pozisyon için daha kıdemli bir aday seçildi.');

  assert.throws(
    () => validateToolStep(employer, {
      tool: 'update_application_status',
      args: {
        applicationId: '33333333-3333-4333-8333-333333333333',
        status: 'rejected',
        rejectionReason: 'x'.repeat(1001)
      }
    }),
    (error) => error.code === 'AI_TOOL_ARGS_INVALID'
  );
});

test('get_gap_report is candidate-only, read-only, and validates jobId UUID', () => {
  assert.ok(getToolCatalog('candidate', candidate).some((tool) => tool.name === 'get_gap_report'));
  assert.equal(getToolCatalog('employer', employer).some((tool) => tool.name === 'get_gap_report'), false);
  assert.equal(isSideEffectTool('get_gap_report'), false);

  const step = validateToolStep(candidate, {
    tool: 'get_gap_report',
    args: { jobId: '44444444-4444-4444-8444-444444444444' },
    label: 'Gap raporu getir'
  });
  assert.equal(step.tool, 'get_gap_report');
  assert.equal(step.sideEffect, false);

  assert.throws(
    () => validateToolStep(employer, {
      tool: 'get_gap_report',
      args: { jobId: '44444444-4444-4444-8444-444444444444' }
    }),
    (error) => error.code === 'AI_TOOL_FORBIDDEN'
  );

  assert.throws(
    () => validateToolStep(candidate, {
      tool: 'get_gap_report',
      args: { jobId: 'not-a-uuid' }
    }),
    (error) => error.code === 'AI_TOOL_ARGS_INVALID'
  );
});

test('P1 batch 1: application trash, saved items, and company profile tools enforce roles and side effects', () => {
  const empNames = getToolCatalog('employer', employer).map((tool) => tool.name);
  const candNames = getToolCatalog('candidate', candidate).map((tool) => tool.name);

  for (const name of ['list_application_trash', 'trash_application', 'restore_application', 'get_company_profile', 'update_company_profile']) {
    assert.ok(empNames.includes(name), `employer missing ${name}`);
    assert.equal(candNames.includes(name), false, `candidate should not have ${name}`);
  }

  for (const name of ['list_saved_jobs', 'save_job', 'unsave_job', 'list_saved_research', 'save_research', 'unsave_research']) {
    assert.ok(candNames.includes(name), `candidate missing ${name}`);
    assert.equal(empNames.includes(name), false, `employer should not have ${name}`);
  }

  assert.equal(isSideEffectTool('list_application_trash'), false);
  assert.equal(isSideEffectTool('trash_application'), true);
  assert.equal(isSideEffectTool('restore_application'), true);
  assert.equal(isSideEffectTool('list_saved_jobs'), false);
  assert.equal(isSideEffectTool('save_job'), true);
  assert.equal(isSideEffectTool('unsave_job'), true);
  assert.equal(isSideEffectTool('list_saved_research'), false);
  assert.equal(isSideEffectTool('save_research'), true);
  assert.equal(isSideEffectTool('unsave_research'), true);
  assert.equal(isSideEffectTool('get_company_profile'), false);
  assert.equal(isSideEffectTool('update_company_profile'), true);

  const companyPatch = validateToolStep(employer, {
    tool: 'update_company_profile',
    args: { name: 'JoBridge Labs', city: 'İstanbul' },
    label: 'Şirket profilini güncelle'
  });
  assert.equal(companyPatch.args.name, 'JoBridge Labs');
  assert.equal(companyPatch.args.city, 'İstanbul');
  assert.equal(companyPatch.sideEffect, true);

  assert.throws(
    () => validateToolStep(candidate, { tool: 'trash_application', args: { applicationId: '33333333-3333-4333-8333-333333333333' } }),
    (error) => error.code === 'AI_TOOL_FORBIDDEN'
  );
});

test('P1 batch 2: notifications, block/unblock, and academic update/delete tools enforce roles and schemas', () => {
  const empNames = getToolCatalog('employer', employer).map((tool) => tool.name);
  const candNames = getToolCatalog('candidate', candidate).map((tool) => tool.name);

  for (const name of ['list_notifications', 'mark_notification_read', 'mark_all_notifications_read']) {
    assert.ok(empNames.includes(name), `employer missing ${name}`);
    assert.ok(candNames.includes(name), `candidate missing ${name}`);
  }
  assert.equal(isSideEffectTool('list_notifications'), false);
  assert.equal(isSideEffectTool('mark_notification_read'), true);
  assert.equal(isSideEffectTool('mark_all_notifications_read'), true);

  for (const name of ['block_candidate', 'unblock_candidate']) {
    assert.ok(empNames.includes(name), `employer missing ${name}`);
    assert.equal(candNames.includes(name), false, `candidate should not have ${name}`);
    assert.equal(isSideEffectTool(name), true);
  }

  for (const name of ['update_research', 'delete_research']) {
    assert.ok(candNames.includes(name), `candidate missing ${name}`);
    assert.equal(empNames.includes(name), false, `employer should not have ${name}`);
    assert.equal(isSideEffectTool(name), true);
  }

  const updateRes = validateToolStep(candidate, {
    tool: 'update_research',
    args: { opportunityId: '55555555-5555-4555-8555-555555555555', status: 'closed' },
    label: 'Akademik ilanı kapat'
  });
  assert.equal(updateRes.args.status, 'closed');

  assert.throws(
    () => validateToolStep(candidate, { tool: 'block_candidate', args: { conversationId: '66666666-6666-4666-8666-666666666666' } }),
    (error) => error.code === 'AI_TOOL_FORBIDDEN'
  );
  assert.throws(
    () => validateToolStep(employer, { tool: 'delete_research', args: { opportunityId: '55555555-5555-4555-8555-555555555555' } }),
    (error) => error.code === 'AI_TOOL_FORBIDDEN'
  );
});

test('meet status, test summary, and admin read tools enforce roles and schemas', () => {
  const admin = { sub: '99999999-9999-4999-8999-999999999999', role: 'admin' };
  const empNames = getToolCatalog('employer', employer).map((tool) => tool.name);
  const candNames = getToolCatalog('candidate', candidate).map((tool) => tool.name);
  const adminNames = getToolCatalog('admin', admin).map((tool) => tool.name);

  assert.ok(empNames.includes('get_meet_status'));
  assert.equal(candNames.includes('get_meet_status'), false);
  assert.equal(isSideEffectTool('get_meet_status'), false);

  assert.ok(empNames.includes('get_test_summary'));
  assert.ok(candNames.includes('get_test_summary'));
  assert.equal(isSideEffectTool('get_test_summary'), false);

  for (const name of ['admin_platform_overview', 'admin_list_users', 'admin_list_jobs', 'admin_list_applications']) {
    assert.ok(adminNames.includes(name), `admin missing ${name}`);
    assert.equal(empNames.includes(name), false, `employer should not have ${name}`);
    assert.equal(candNames.includes(name), false, `candidate should not have ${name}`);
    assert.equal(isSideEffectTool(name), false);
  }

  assert.throws(
    () => validateToolStep(employer, { tool: 'admin_platform_overview', args: {} }),
    (error) => error.code === 'AI_TOOL_FORBIDDEN'
  );
  assert.throws(
    () => validateToolStep(candidate, { tool: 'get_test_summary', args: { applicationId: 'bad-id' } }),
    (error) => error.code === 'AI_TOOL_ARGS_INVALID'
  );
});

test('isEmptyReadData and summarizeCompletedRead return friendly direct empty messages instead of listing zero items', () => {
  assert.equal(isEmptyReadData({ type: 'employer_jobs', jobs: [] }), true);
  assert.equal(isEmptyReadData({ type: 'employer_jobs', jobs: [{ id: '1' }] }), false);
  assert.match(summarizeCompletedRead({ type: 'employer_jobs', jobs: [] }), /ilan bulunmuyor/i);

  assert.equal(isEmptyReadData({ type: 'applications', emptyKind: 'trash', applications: [] }), true);
  assert.match(summarizeCompletedRead({ type: 'applications', emptyKind: 'trash', applications: [] }), /çöp kutun şu an boş/i);

  assert.equal(isEmptyReadData({ type: 'jobs', emptyKind: 'saved_jobs', jobs: [] }), true);
  assert.match(summarizeCompletedRead({ type: 'jobs', emptyKind: 'saved_jobs', jobs: [] }), /kaydettiğin bir iş ilanı yok/i);

  assert.equal(isEmptyReadData({ type: 'research', emptyKind: 'saved_research', opportunities: [] }), true);
  assert.match(summarizeCompletedRead({ type: 'research', emptyKind: 'saved_research', opportunities: [] }), /kaydettiğin bir akademik fırsat yok/i);

  assert.equal(isEmptyReadData({ type: 'applicants', candidates: [] }), true);
  assert.match(summarizeCompletedRead({ type: 'applicants', candidates: [] }), /henüz başvuru gelmemiş/i);

  assert.equal(isEmptyReadData({ type: 'interviews', interviews: [] }), true);
  assert.match(summarizeCompletedRead({ type: 'interviews', interviews: [] }), /planlanmış bir mülakatın bulunmuyor/i);

  assert.equal(isEmptyReadData({ type: 'notifications', notifications: [], unreadCount: 0 }), true);
  assert.match(summarizeCompletedRead({ type: 'notifications', notifications: [], unreadCount: 0 }), /yeni bir bildirimin yok/i);

  assert.equal(isEmptyReadData({ type: 'test_summary', test: null }), true);
  assert.match(summarizeCompletedRead({ type: 'test_summary', test: null }), /teknik test kaydı yok/i);

  assert.equal(isEmptyReadData({ type: 'records', emptyKind: 'admin_users', items: [] }), true);
  assert.match(summarizeCompletedRead({ type: 'records', emptyKind: 'admin_users', items: [] }), /kullanıcı bulunamadı/i);

  assert.doesNotMatch(summarizeCompletedRead({ type: 'employer_jobs', jobs: [] }), /listelendi|0 ilan/i);

  assert.equal(isEmptyReadData({ type: 'research_applications', applications: [] }), true);
  assert.match(summarizeCompletedRead({ type: 'research_applications', applications: [] }), /akademik ilana başvurun/i);
});

test('fallback suggestions keep employer context for trash, company_profile, and academic rejections', () => {
  const trashChips = buildFallbackSuggestions({
    reply: 'Çöp kutun şu an boş.',
    role: 'employer',
    data: { type: 'applications', emptyKind: 'trash', applications: [] }
  }).map((item) => item.label);
  assert.ok(trashChips.includes('İlanlarımı göster'));
  assert.equal(trashChips.some((label) => /uygun ilanları bul/i.test(label)), false);

  const companyChips = buildFallbackSuggestions({
    reply: 'Şirket profili özetini aşağıya bıraktım.',
    role: 'employer',
    data: { type: 'company_profile', company: { name: 'JoBridge', completeness: 80 } }
  }).map((item) => item.label);
  assert.ok(companyChips.includes('İlanlarımı göster'));
  assert.equal(companyChips.some((label) => /Profilimi güçlendir/i.test(label)), false);
});

test('navigate routes job_new to /jobs/new and blocks academic_new for non-academic employers', async () => {
  const jobNew = await runTool(employer, { tool: 'navigate', args: { page: 'job_new' } });
  assert.equal(jobNew.result.path, '/jobs/new');

  await assert.rejects(
    () => runTool(employer, { tool: 'navigate', args: { page: 'academic_new' } }),
    (error) => error.code === 'FORBIDDEN'
  );
});

test('Gemini generateJson retries invalid JSON responses before succeeding', async (t) => {
  const prevGemini = { ...config.gemini };
  config.gemini.apiKey = 'test-gemini-key';
  config.gemini.model = 'gemini-test-primary';
  config.gemini.fallbackModel = 'gemini-test-fallback';
  t.after(() => Object.assign(config.gemini, prevGemini));

  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    attempts += 1;
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          candidates: [
            {
              content: {
                parts: [{ text: attempts === 1 ? 'not-valid-json' : '{"reply":"Hazır","steps":[]}' }]
              }
            }
          ]
        };
      }
    };
  });

  const result = await generateJson({ systemInstruction: 'sys', userPrompt: 'usr' });
  assert.deepEqual(result, { reply: 'Hazır', steps: [] });
  assert.equal(attempts, 2);
});
