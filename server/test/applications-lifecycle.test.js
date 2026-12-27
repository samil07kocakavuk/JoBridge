import test from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/db.js';
import { applicationsRepository } from '../src/modules/applications/applications.repository.js';
import { applicationsRepository as memoryApplicationsRepository } from '../src/modules/applications/applications.repository.memory.js';
import { jobsRepository } from '../src/modules/jobs/jobs.repository.js';
import { cvRepository } from '../src/modules/cv/cv.repository.js';
import { profileService } from '../src/modules/profile/profile.service.js';
import { applicationStatusSchema } from '../src/modules/applications/applications.schemas.js';
import * as applicationsService from '../src/modules/applications/applications.service.js';

function stubObject(target, replacements) {
  const originals = {};
  for (const [key, fn] of Object.entries(replacements)) {
    originals[key] = target[key];
    target[key] = fn;
  }
  return () => {
    for (const [key, fn] of Object.entries(originals)) {
      target[key] = fn;
    }
  };
}

test('application lifecycle: trash keeps candidate view, rejected blocks withdraw, withdrawn is terminal, rejected->reviewing allowed', async (t) => {
  const employerId = 'emp-lifecycle-1';
  const candidateId = 'cand-lifecycle-1';
  const jobId = 'job-lifecycle-1';

  const mockJob = {
    id: jobId,
    title: 'Backend Developer',
    company: 'TestCo',
    companyId: 'comp-1',
    city: 'İstanbul',
    source: 'internal',
    status: 'open',
    employerId,
    url: '',
    description: 'Node.js MySQL',
    skills: ['Node.js', 'MySQL'],
    workModel: 'hybrid',
    employmentType: 'full_time'
  };

  const mockCv = {
    id: '11111111-1111-4111-8111-111111111111',
    candidateId,
    title: 'Test CV',
    headline: 'Backend Developer',
    summary: 'Node.js developer',
    skills: ['Node.js'],
    experiences: [],
    education: [],
    projects: [],
    isActive: true
  };

  const restoreAppRepo = stubObject(applicationsRepository, {
    create: (...args) => memoryApplicationsRepository.create(...args),
    findById: (...args) => memoryApplicationsRepository.findById(...args),
    findByCandidateJob: (...args) => memoryApplicationsRepository.findByCandidateJob(...args),
    listByCandidate: (...args) => memoryApplicationsRepository.listByCandidate(...args),
    listByEmployer: (...args) => memoryApplicationsRepository.listByEmployer(...args),
    listTrashByEmployer: (...args) => memoryApplicationsRepository.listTrashByEmployer(...args),
    listByJob: (...args) => memoryApplicationsRepository.listByJob(...args),
    update: (...args) => memoryApplicationsRepository.update(...args),
    softDelete: (...args) => memoryApplicationsRepository.softDelete(...args),
    restore: (...args) => memoryApplicationsRepository.restore(...args),
    permanentDelete: (...args) => memoryApplicationsRepository.permanentDelete(...args),
    listHistory: (...args) => memoryApplicationsRepository.listHistory(...args)
  });
  const restoreJobsRepo = stubObject(jobsRepository, {
    findById: async (id) => (id === jobId ? mockJob : null)
  });
  const restoreCvRepo = stubObject(cvRepository, {
    findById: async (id) => (id === mockCv.id ? mockCv : null),
    listByCandidate: async () => [mockCv]
  });
  const restoreProfile = stubObject(profileService, {
    getProfile: async () => ({
      userId: candidateId,
      name: 'Test Candidate',
      email: 'cand@example.com',
      headline: 'Backend Developer',
      summary: 'Experienced in Node.js',
      skills: ['Node.js'],
      experiences: [],
      educations: [],
      projects: [],
      certificates: [],
      languages: []
    })
  });
  const restorePool = stubObject(pool, {
    execute: async () => [[], []]
  });

  t.after(() => {
    restorePool();
    restoreProfile();
    restoreCvRepo();
    restoreJobsRepo();
    restoreAppRepo();
  });

  // 1. Schema allows reviewing, shortlisted, rejected, interview
  assert.equal(applicationStatusSchema.safeParse({ status: 'reviewing' }).success, true);

  // 2. Candidate applies
  const created = await applicationsService.applyToJob(
    { sub: candidateId, name: 'Test Candidate', email: 'cand@example.com' },
    jobId
  );
  assert.equal(created.status, 'applied');

  // 3. Employer rejects with reason
  const rejected = await applicationsService.updateApplicationStatus(
    employerId,
    created.id,
    'rejected',
    undefined,
    'Deneyim düzeyi yetersiz'
  );
  assert.equal(rejected.status, 'rejected');
  assert.equal(rejected.rejectionReason, 'Deneyim düzeyi yetersiz');

  // 4. Candidate cannot withdraw a rejected application
  await assert.rejects(
    () => applicationsService.withdrawApplication(candidateId, created.id),
    (err) => err?.code === 'APPLICATION_REJECTED' && err?.status === 400
  );

  // 4b. A rejected application cannot jump straight to shortlisted/interview
  await assert.rejects(
    () => applicationsService.updateApplicationStatus(employerId, created.id, 'shortlisted'),
    (err) => err?.code === 'APPLICATION_REJECTED' && err?.status === 409
  );

  // 5. Employer can undo rejection: rejected -> reviewing
  const reverted = await applicationsService.updateApplicationStatus(
    employerId,
    created.id,
    'reviewing'
  );
  assert.equal(reverted.status, 'reviewing');
  assert.equal(reverted.rejectionReason, '');

  // 6. Reject again and move to trash (soft delete)
  await applicationsService.updateApplicationStatus(
    employerId,
    created.id,
    'rejected',
    undefined,
    'Pozisyon kapatıldı'
  );
  await applicationsService.moveApplicationToTrash(employerId, created.id);

  // Employer main list hides trashed item, trash list shows it
  const empActive = await applicationsService.listApplicationsForEmployer(employerId);
  assert.equal(empActive.some((a) => a.id === created.id), false);
  const empTrash = await applicationsService.listTrashForEmployer(employerId);
  assert.equal(empTrash.some((a) => a.id === created.id), true);

  // Candidate still sees trashed rejected application + rejectionReason, and cannot re-apply
  const candApps = await applicationsService.listApplicationsByCandidate(candidateId);
  assert.equal(candApps.length, 1);
  assert.equal(candApps[0].status, 'rejected');
  assert.equal(candApps[0].rejectionReason, 'Pozisyon kapatıldı');
  const candSingle = await applicationsService.getApplication(candidateId, created.id);
  assert.equal(candSingle.status, 'rejected');

  await assert.rejects(
    () => applicationsService.applyToJob({ sub: candidateId, email: 'cand@example.com' }, jobId),
    (err) => err?.code === 'ALREADY_APPLIED' && err?.status === 409
  );

  // 7. Permanent delete removes record completely so candidate list is empty
  await applicationsService.permanentlyDeleteApplication(employerId, created.id);
  const candAppsAfterPerm = await applicationsService.listApplicationsByCandidate(candidateId);
  assert.equal(candAppsAfterPerm.length, 0);

  // 8. Withdrawn is terminal for employer
  const created2 = await applicationsService.applyToJob(
    { sub: candidateId, name: 'Test Candidate', email: 'cand@example.com' },
    jobId
  );
  const withdrawn = await applicationsService.withdrawApplication(candidateId, created2.id);
  assert.equal(withdrawn.status, 'withdrawn');

  await assert.rejects(
    () => applicationsService.updateApplicationStatus(employerId, created2.id, 'shortlisted'),
    (err) => err?.code === 'APPLICATION_WITHDRAWN' && err?.status === 409
  );
});
