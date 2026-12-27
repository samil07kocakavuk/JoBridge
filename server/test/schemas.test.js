import test from 'node:test';
import assert from 'node:assert/strict';
import { cvCreateSchema } from '../src/modules/cv/cv.schemas.js';
import { applicationStatusSchema } from '../src/modules/applications/applications.schemas.js';
import { messageCreateSchema } from '../src/modules/messages/messages.schemas.js';
import { adminUserUpdateSchema } from '../src/modules/admin/admin.schemas.js';
import { assistantSchema, executePlanSchema, updatePlanSchema } from '../src/modules/ai/ai.schemas.js';
import { joinStatusSchema } from '../src/modules/meet/meet.schemas.js';
import { hasFirstAndLastName, normalizeFullName, splitFullName } from '../src/lib/names.js';
import { usersRepository as memoryUsersRepository } from '../src/modules/users/users.repository.memory.js';

test('CV schema accepts a minimal valid CV', () => {
  const result = cvCreateSchema.safeParse({ title: 'Backend CV', skills: ['Node.js'] });
  assert.equal(result.success, true);
});

test('CV schema rejects an invalid month', () => {
  const result = cvCreateSchema.safeParse({
    title: 'Backend CV',
    experiences: [{ company: 'Acme', role: 'Dev', startDate: '2022-13' }]
  });
  assert.equal(result.success, false);
});

test('application status accepts interview and rejects arbitrary status', () => {
  assert.equal(applicationStatusSchema.safeParse({ status: 'interview' }).success, true);
  assert.equal(applicationStatusSchema.safeParse({ status: 'hired' }).success, false);
});

test('message schema trims and rejects empty bodies', () => {
  const valid = messageCreateSchema.safeParse({ body: '  Merhaba  ' });
  assert.equal(valid.success, true);
  assert.equal(valid.data.body, 'Merhaba');
  assert.equal(messageCreateSchema.safeParse({ body: '   ' }).success, false);
});

test('admin schema requires at least one update field', () => {
  assert.equal(adminUserUpdateSchema.safeParse({}).success, false);
  assert.equal(adminUserUpdateSchema.safeParse({ isActive: false }).success, true);
});

test('assistant accepts bounded history and execution accepts a plan ID', () => {
  const assistant = assistantSchema.safeParse({
    message: 'Mülakat planla ve katılım mesajı gönder',
    history: [{ role: 'user', text: 'Merhaba' }]
  });
  assert.equal(assistant.success, true);
  assert.equal(assistant.data.history.length, 1);

  const plan = executePlanSchema.safeParse({
    planId: '33333333-3333-4333-8333-333333333333',
    stepIndexes: [0]
  });
  assert.equal(plan.success, true);
  assert.equal(executePlanSchema.safeParse({ planId: 'not-a-uuid' }).success, false);
  assert.equal(
    updatePlanSchema.safeParse({
      steps: [{ tool: 'send_application_message', args: { applicationId: '33333333-3333-4333-8333-333333333333', body: 'Yeni metin' } }]
    }).success,
    true
  );
});

test('Meet join approval accepts only approved or rejected', () => {
  assert.equal(joinStatusSchema.safeParse({ joinStatus: 'approved' }).success, true);
  assert.equal(joinStatusSchema.safeParse({ joinStatus: 'rejected' }).success, true);
  assert.equal(joinStatusSchema.safeParse({ joinStatus: 'pending' }).success, false);
});

test('Full name validation rejects single words and splits two or more words correctly', () => {
  assert.equal(hasFirstAndLastName(''), false);
  assert.equal(hasFirstAndLastName('Emre'), false);
  assert.equal(hasFirstAndLastName('   Emre   '), false);
  assert.equal(hasFirstAndLastName('Emre .'), false);
  assert.equal(hasFirstAndLastName('Emre Durmuş'), true);
  assert.equal(hasFirstAndLastName('Ali   Veli   Can'), true);
  assert.equal(normalizeFullName('  Ali   Veli  '), 'Ali Veli');

  assert.deepEqual(splitFullName('Emre'), { firstName: 'Emre', additionalName: '', lastName: '' });
  assert.deepEqual(splitFullName('Emre Durmuş'), {
    firstName: 'Emre',
    additionalName: '',
    lastName: 'Durmuş'
  });
  assert.deepEqual(splitFullName('Ali Veli Can'), {
    firstName: 'Ali',
    additionalName: 'Veli',
    lastName: 'Can'
  });
  assert.deepEqual(splitFullName('  Ali  Veli  Mehmet  Can  '), {
    firstName: 'Ali',
    additionalName: 'Veli Mehmet',
    lastName: 'Can'
  });
});

test('Users repository prevents creating multiple accounts with the same email', async () => {
  const email = `unique-${crypto.randomUUID()}@example.com`;
  const created = await memoryUsersRepository.createWithPassword({
    id: crypto.randomUUID(),
    email: `  ${email.toUpperCase()}  `,
    role: 'candidate',
    name: 'Emre Durmuş',
    passwordHash: 'hash'
  });

  assert.equal(created.email, email);

  await assert.rejects(
    () =>
      memoryUsersRepository.createWithPassword({
        id: crypto.randomUUID(),
        email: email.toUpperCase(),
        role: 'employer',
        name: 'Emre Durmuş',
        passwordHash: 'hash'
      }),
    (error) => error?.code === 'ER_DUP_ENTRY'
  );
});

test('job update schema leaves omitted openings untouched', async () => {
  const { jobCreateSchema, jobUpdateSchema } = await import('../src/modules/jobs/jobs.schemas.js');
  assert.equal(jobCreateSchema.parse({ title: 'Backend Developer' }).openings, 1);
  assert.equal('openings' in jobUpdateSchema.parse({ status: 'closed' }), false);
  assert.equal(jobUpdateSchema.parse({ openings: '3' }).openings, 3);
});
