import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getToolCatalog,
  isSideEffectTool,
  validateToolStep
} from '../src/modules/ai/tools.js';

const employer = { sub: '11111111-1111-4111-8111-111111111111', role: 'employer' };
const candidate = { sub: '22222222-2222-4222-8222-222222222222', role: 'candidate' };

test('employer catalog exposes interview and message tools but not candidate apply', () => {
  const names = getToolCatalog('employer').map((tool) => tool.name);
  assert.ok(names.includes('schedule_interview'));
  assert.ok(names.includes('send_application_message'));
  assert.ok(names.includes('create_job'));
  assert.ok(names.includes('reschedule_interview'));
  assert.ok(names.includes('cancel_interview'));
  assert.equal(names.includes('apply_to_job'), false);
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
  assert.equal(names.includes('schedule_interview'), false);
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
