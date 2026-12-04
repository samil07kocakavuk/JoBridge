import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import * as analyticsService from './analytics.service.js';

const router = Router();
router.use(requireAuth, requireRole('employer', 'admin'));

router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    res.json({ data: await analyticsService.analyticsOverview(req.user) });
  })
);

export default router;
