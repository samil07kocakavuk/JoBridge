import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMatch } from '../src/modules/matching/matching.service.js';

test('C programlama in CV matches C in job requirements', () => {
  const cv = {
    title: 'Gömülü Sistemler CV',
    headline: 'C Geliştirici',
    summary: 'C programlama ve mikrodenetleyiciler üzerine projeler geliştirdim.',
    skills: ['C Programlama', 'Linux'],
    experiences: [{ role: 'Stajyer', company: 'X', description: 'C ile firmware' }]
  };
  const job = {
    title: 'Embedded Software Engineer',
    company: 'Y',
    description: 'C programlama ve Linux bilgisi gereklidir.',
    skills: ['C', 'Linux']
  };

  const result = computeMatch(cv, job);
  assert.deepEqual(result.missingSkills, []);
  assert.equal(result.components.skills, 100);
});

test('custom job skill appearing in CV summary/experience is not marked missing', () => {
  const cv = {
    title: 'Backend CV',
    headline: 'Developer',
    summary: 'Yüksek trafikli sistemlerde Mikroservis Mimarisi tasarladım.',
    skills: ['Node.js'],
    experiences: []
  };
  const job = {
    title: 'Backend Engineer',
    company: 'Z',
    description: 'Node.js ve Mikroservis Mimarisi tecrübesi.',
    skills: ['Node.js', 'Mikroservis Mimarisi']
  };

  const result = computeMatch(cv, job);
  assert.deepEqual(result.missingSkills, []);
});

test('tailoring headline and summary to job terminology increases match score', () => {
  const job = {
    title: 'Kıdemli Backend Geliştirici',
    company: 'Tech Co',
    description: 'Node.js ile ölçeklenebilir REST servisleri, performans optimizasyonu ve MySQL sorgu iyileştirme.',
    skills: ['Node.js', 'MySQL', 'REST']
  };

  const before = computeMatch(
    {
      title: 'CV',
      headline: 'Yazılım Mühendisi',
      summary: 'Çeşitli web projelerinde görev aldım ve veritabanı çalışmaları yaptım.',
      skills: ['Node.js', 'MySQL', 'REST'],
      experiences: [
        { role: 'Dev', company: 'A', description: 'Backend işleri' },
        { role: 'Dev', company: 'B', description: 'API bakımı' }
      ]
    },
    job
  );

  const after = computeMatch(
    {
      title: 'CV',
      headline: 'Kıdemli Backend Geliştirici · Node.js & MySQL',
      summary: 'Node.js ile ölçeklenebilir REST servisleri, performans optimizasyonu ve MySQL sorgu iyileştirme süreçlerini yönettim.',
      skills: ['Node.js', 'MySQL', 'REST'],
      experiences: [
        { role: 'Dev', company: 'A', description: 'Backend işleri' },
        { role: 'Dev', company: 'B', description: 'API bakımı' }
      ]
    },
    job
  );

  assert.ok(after.score > before.score, `Expected ${after.score} > ${before.score}`);
});
