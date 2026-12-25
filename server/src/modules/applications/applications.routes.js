import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { requireVerifiedEmail } from '../../middleware/requireVerifiedEmail.js';
import { asyncHandler } from '../../lib/async-handler.js';
import {
  applicationMetaSchema,
  applicationStatusSchema,
  interviewScheduleSchema,
  testSubmitSchema
} from './applications.schemas.js';
import * as applicationsService from './applications.service.js';
import * as testService from '../tests/technical-test.service.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/employer',
  requireRole('employer'),
  asyncHandler(async (req, res) => {
    const applications = await applicationsService.listApplicationsForEmployer(req.user.sub);
    res.json({ data: applications });
  })
);

router.get(
  '/employer/trash',
  requireRole('employer'),
  asyncHandler(async (req, res) => {
    const items = await applicationsService.listTrashForEmployer(req.user.sub);
    res.json({ data: items, meta: { retentionDays: applicationsService.APPLICATION_TRASH_RETENTION_DAYS } });
  })
);

router.post(
  '/:id/trash',
  requireRole('employer'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const application = await applicationsService.moveApplicationToTrash(req.user.sub, req.params.id);
    res.json({ data: application });
  })
);

router.post(
  '/:id/restore',
  requireRole('employer'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const application = await applicationsService.restoreApplicationFromTrash(req.user.sub, req.params.id);
    res.json({ data: application });
  })
);

router.delete(
  '/:id/permanent',
  requireRole('employer'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const result = await applicationsService.permanentlyDeleteApplication(req.user.sub, req.params.id);
    res.json({ data: result });
  })
);

router.get(
  '/',
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const applications = await applicationsService.listApplicationsByCandidate(req.user.sub);
    res.json({ data: applications });
  })
);

router.get(
  '/:id/test',
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const result = await testService.getTestForCandidate(req.user.sub, req.params.id);
    res.json({ data: result });
  })
);

router.post(
  '/:id/test/start',
  requireRole('candidate'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const result = await testService.startTest(req.user.sub, req.params.id);
    res.status(201).json({ data: result });
  })
);

router.post(
  '/:id/test/submit',
  requireRole('candidate'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const input = testSubmitSchema.parse(req.body ?? {});
    const result = await testService.submitTest(req.user.sub, req.params.id, input.answers);
    res.json({ data: result });
  })
);

router.get(
  '/:id/test-result',
  requireRole('employer'),
  asyncHandler(async (req, res) => {
    const result = await testService.getTestResultForEmployer(req.user.sub, req.params.id);
    res.json({ data: result });
  })
);

router.get(
  '/:id/detail',
  requireRole('employer'),
  asyncHandler(async (req, res) => {
    const application = await applicationsService.getApplicantDetail(req.user.sub, req.params.id);
    res.json({ data: application });
  })
);

router.get(
  '/:id/cv/pdf',
  requireRole('employer'),
  asyncHandler(async (req, res) => {
    const { buffer, filename } = await applicationsService.getApplicantCvPdf(req.user.sub, req.params.id);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  })
);

router.get(
  '/:id/history',
  asyncHandler(async (req, res) => {
    const history = await applicationsService.getApplicationHistory(req.user, req.params.id);
    res.json({ data: history });
  })
);

router.patch(
  '/:id/meta',
  requireRole('employer'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const input = applicationMetaSchema.parse(req.body ?? {});
    const application = await applicationsService.updateApplicationMeta(
      req.user.sub,
      req.params.id,
      input
    );
    res.json({ data: application });
  })
);

router.get(
  '/:id',
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const application = await applicationsService.getApplication(req.user.sub, req.params.id);
    res.json({ data: application });
  })
);

router.patch(
  '/:id/status',
  requireRole('employer'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const { status, interview, rejectionReason } = applicationStatusSchema.parse(req.body);
    const application = await applicationsService.updateApplicationStatus(
      req.user.sub,
      req.params.id,
      status,
      interview,
      rejectionReason
    );
    res.json({ data: application });
  })
);

router.post(
  '/:id/interview',
  requireRole('employer'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const interviewInput = interviewScheduleSchema.parse(req.body ?? {});
    const application = await applicationsService.scheduleApplicationInterview(
      req.user.sub,
      req.params.id,
      interviewInput
    );
    res.status(201).json({ data: application });
  })
);

router.delete(
  '/:id',
  requireRole('candidate'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    await applicationsService.withdrawApplication(req.user.sub, req.params.id);
    res.status(204).end();
  })
);

export default router;
