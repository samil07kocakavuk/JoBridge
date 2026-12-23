import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findMatchingCertificate,
  findMatchingEducation,
  findMatchingExperience,
  findMatchingLanguage,
  findMatchingProject,
  mergeCertificateData,
  mergeEducationData,
  mergeExperienceData,
  mergeProjectData,
  mergeText,
  mergeUniqueList,
  normalizeMergeKey,
  pickHigherProficiency
} from '../src/modules/profile/profile.merge.js';

test('normalizeMergeKey handles Turkish characters, extra spaces, and punctuation', () => {
  assert.equal(normalizeMergeKey('  İstanbul  Teknik Üniversitesi '), 'istanbul teknik universitesi');
  assert.equal(normalizeMergeKey('JoBridge - Web App!'), 'jobridge web app');
});

test('mergeText keeps richer text and appends unique lines without duplicating', () => {
  assert.equal(mergeText('REST API geliştirdim', 'REST API geliştirdim'), 'REST API geliştirdim');
  assert.equal(
    mergeText('Node.js servisleri', 'Node.js servisleri\nDocker ile dağıtım'),
    'Node.js servisleri\nDocker ile dağıtım'
  );
  assert.equal(
    mergeText('Backend API geliştirdim', 'Unit testler yazdım'),
    'Backend API geliştirdim\nUnit testler yazdım'
  );
});

test('findMatchingExperience and mergeExperienceData merge same role with company variation', () => {
  const existing = [
    {
      id: 'exp-1',
      title: 'Backend Developer',
      company: 'Trendyol',
      startMonth: '2023-06',
      endMonth: null,
      isCurrent: true,
      description: 'Mikroservis geliştirdim'
    }
  ];
  const incoming = {
    title: 'backend developer',
    company: 'Trendyol Tech',
    location: 'İstanbul',
    startDate: '2023-01',
    endDate: '2024-05',
    description: 'Kafka entegrasyonu yaptım'
  };

  const match = findMatchingExperience(existing, incoming);
  assert.equal(match?.id, 'exp-1');

  const merged = mergeExperienceData(match, incoming, '2026-12');
  assert.equal(merged.company, 'Trendyol Tech');
  assert.equal(merged.startMonth, '2023-01');
  assert.equal(merged.endMonth, '2024-05');
  assert.equal(merged.isCurrent, false);
  assert.equal(merged.location, 'İstanbul');
  assert.equal(merged.description, 'Mikroservis geliştirdim\nKafka entegrasyonu yaptım');
});

test('findMatchingEducation and mergeEducationData merge matching school with missing degree', () => {
  const existing = [
    {
      id: 'edu-1',
      school: 'İstanbul Teknik Üniversitesi',
      degree: '',
      fieldOfStudy: 'Bilgisayar Mühendisliği',
      startMonth: '2020-09',
      endMonth: null,
      isCurrent: true,
      grade: '',
      description: ''
    }
  ];
  const incoming = {
    school: 'Istanbul Teknik Universitesi',
    degree: 'Lisans',
    fieldOfStudy: 'Bilgisayar Mühendisliği',
    startDate: '2020-09',
    endDate: '2024-06',
    grade: '3.40',
    description: 'Bitirme projesi ödülü'
  };

  const match = findMatchingEducation(existing, incoming);
  assert.equal(match?.id, 'edu-1');

  const merged = mergeEducationData(match, incoming, '2026-12');
  assert.equal(merged.degree, 'Lisans');
  assert.equal(merged.endMonth, '2024-06');
  assert.equal(merged.isCurrent, false);
  assert.equal(merged.grade, '3.40');
  assert.equal(merged.description, 'Bitirme projesi ödülü');
});

test('findMatchingProject and mergeProjectData merge technologies and URL', () => {
  const existing = [
    {
      id: 'proj-1',
      name: 'JoBridge',
      description: 'İş eşleştirme platformu',
      technologies: ['Vue.js', 'Node.js'],
      url: '',
      startMonth: null,
      endMonth: null,
      isCurrent: false
    }
  ];
  const incoming = {
    name: 'jobridge',
    description: 'AI CV analizi eklendi',
    technologies: ['nodejs', 'MySQL', 'Docker'],
    url: 'https://github.com/example/jobridge'
  };

  const match = findMatchingProject(existing, incoming);
  assert.equal(match?.id, 'proj-1');

  const merged = mergeProjectData(match, incoming);
  assert.deepEqual(merged.technologies, ['Vue.js', 'Node.js', 'MySQL', 'Docker']);
  assert.equal(merged.url, 'https://github.com/example/jobridge');
  assert.equal(merged.description, 'İş eşleştirme platformu\nAI CV analizi eklendi');
});

test('certificates, languages, and unique list helpers merge cleanly', () => {
  const certMatch = findMatchingCertificate(
    [{ id: 'c1', name: 'AWS Cloud Practitioner', issuer: 'Amazon' }],
    { name: 'aws cloud practitioner', issuer: 'Amazon Web Services', credentialId: 'AWS-1' }
  );
  assert.equal(certMatch?.id, 'c1');
  const mergedCert = mergeCertificateData(certMatch, {
    name: 'AWS Cloud Practitioner',
    issuer: 'Amazon Web Services',
    credentialId: 'AWS-1',
    credentialUrl: 'https://example.com/cert'
  });
  assert.equal(mergedCert.credentialId, 'AWS-1');
  assert.equal(mergedCert.credentialUrl, 'https://example.com/cert');

  const langMatch = findMatchingLanguage(
    [{ id: 'l1', language: 'İngilizce', proficiency: 'intermediate' }],
    { language: 'ingilizce' }
  );
  assert.equal(langMatch?.id, 'l1');
  assert.equal(pickHigherProficiency('intermediate', 'C1'), 'advanced');
  assert.deepEqual(mergeUniqueList(['React', 'Node.js'], ['reactjs', 'TypeScript']), [
    'React',
    'Node.js',
    'TypeScript'
  ]);
});
