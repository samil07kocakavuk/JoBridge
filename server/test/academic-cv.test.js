import test from 'node:test';
import assert from 'node:assert/strict';
import { authorDraft, parseAcademicText, combinedProfile } from '../src/modules/research/academic-cv.js';

test('author topics fill the profile without guessing the current institution or importing papers', () => {
  const draft = authorDraft({ orcid: 'https://orcid.org/0000-0002-1006-2227', topics: ['Software Testing'], institutions: ['A', 'B'] });
  assert.equal(draft.orcid, '0000-0002-1006-2227');
  assert.equal(draft.researchInterests, 'Software Testing');
  assert.equal(draft.institution, undefined);
  assert.equal(draft.publications, undefined);
});

test('academic CV extraction recognizes Turkish labels and multiline publications', () => {
  const draft = parseAcademicText('Üniversite: Ege Üniversitesi\nDerece: Doktora\nYayınlar\nBirinci çalışma\nİkinci çalışma\nDiller: Türkçe');
  assert.equal(draft.institution, 'Ege Üniversitesi');
  assert.equal(draft.degreeLevel, 'Doktora');
  assert.equal(draft.publications, 'Birinci çalışma\nİkinci çalışma');
});

test('combined score rewards relevant work and research, excludes unrelated experience and contact details', () => {
  const job = { field: 'Robotik', description: 'Python', degreeLevel: 'Lisans' };
  const academic = { degreeLevel: 'Lisans', researchInterests: 'Robotik' };
  const career = { name: 'Test', phone: 'private', skills: ['Python', 'Excel'], experiences: [{ title: 'Python developer' }, { title: 'Satış' }] };
  const result = combinedProfile(academic, [], career, job);
  assert.ok(result.match.score > combinedProfile(academic, [], {}, job).match.score);
  assert.ok(result.match.score > combinedProfile({}, [], career, job).match.score);
  assert.deepEqual(result.skills, ['Python']);
  assert.deepEqual(result.experiences.map(e => e.role), ['Python developer']);
  assert.ok(!JSON.stringify(result).includes('private'));
});

test('academic PDF preserves identity and excludes parser page markers on import', async () => {
  const { academicPdfData } = await import('../src/modules/research/academic-cv.js');
  const { renderAtsCvPdfBuffer } = await import('../src/modules/cv/cv.ats-pdf.js');
  const { extractCvTextFromBuffer } = await import('../src/modules/cv/cv.parser.js');
  const profile = { academicTitle: 'Doçent', institution: 'Ege Üniversitesi', department: 'Fizik', publications: 'Optik' };
  const buffer = await renderAtsCvPdfBuffer(academicPdfData({ ...profile, name: 'Test Kişi', works: [] }));
  const { text } = await extractCvTextFromBuffer({ originalname: 'test.pdf', buffer });
  const draft = parseAcademicText(text);
  for (const [key, value] of Object.entries(profile)) assert.equal(draft[key], value);
});
