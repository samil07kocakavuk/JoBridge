import test from 'node:test';
import assert from 'node:assert/strict';
import { validateToolStep } from '../src/modules/ai/tools.js';
import { researchProfileSchema } from '../src/modules/research/research.schemas.js';
import { decodeUploadFilename } from '../src/lib/formatters.js';

test('decodeUploadFilename fixes UTF-8 Turkish filenames mojibaked as latin1', () => {
  const original = 'İsmailŞamil_Özgeçmiş.pdf';
  const mojibake = Buffer.from(original, 'utf8').toString('latin1');
  assert.equal(decodeUploadFilename(mojibake), original);
  assert.equal(decodeUploadFilename('resume_2026.pdf'), 'resume_2026.pdf');
  assert.equal(decodeUploadFilename(original), original);
});

test('research profile retains academic identity fields', () => {
  const fields = { institution: 'İTÜ', department: 'Bilgisayar', academicTitle: 'Doçent', biography: 'Yapay zeka' };
  assert.deepEqual(researchProfileSchema.parse(fields), fields);
});

test('academic applications require confirmation and the candidate workspace', () => {
  const step = { tool: 'apply_research', args: { opportunityId: 'a265b95f-1633-414b-b168-c193913f1331' } };
  assert.equal(validateToolStep({ role: 'candidate' }, step).sideEffect, true);
  assert.throws(() => validateToolStep({ role: 'employer' }, step), { code: 'AI_TOOL_FORBIDDEN' });
});
