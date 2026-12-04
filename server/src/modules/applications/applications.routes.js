import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import { applicationStatusSchema } from './applications.schemas.js';
import * as applicationsService from './applications.service.js';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const applications = await applicationsService.listApplicationsByCandidate(req.user.sub);
    res.json({ data: applications });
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
  asyncHandler(async (req, res) => {
    const { status } = applicationStatusSchema.parse(req.body);
    const application = await applicationsService.updateApplicationStatus(
      req.user.sub,
      req.params.id,
      status
    );
    res.json({ data: application });
  })
);

router.delete(
  '/:id',
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    await applicationsService.withdrawApplication(req.user.sub, req.params.id);
    res.status(204).end();
  })
);

export default router;
