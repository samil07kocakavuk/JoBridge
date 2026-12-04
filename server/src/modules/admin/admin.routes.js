import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import { adminJobUpdateSchema, adminUserUpdateSchema } from './admin.schemas.js';
import * as adminService from './admin.service.js';

const router = Router();
router.use(requireAuth, requireRole('admin'));

router.get(
  '/overview',
  asyncHandler(async (req, res) => {
    res.json({ data: await adminService.overview() });
  })
);

router.get(
  '/users',
  asyncHandler(async (req, res) => {
    const data = await adminService.listUsers({
      q: req.query.q ?? '',
      role: req.query.role ?? '',
      limit: req.query.limit
    });
    res.json({ data });
  })
);

router.patch(
  '/users/:id',
  asyncHandler(async (req, res) => {
    const input = adminUserUpdateSchema.parse(req.body ?? {});
    res.json({ data: await adminService.updateUser(req.user.sub, req.params.id, input) });
  })
);

router.get(
  '/jobs',
  asyncHandler(async (req, res) => {
    const data = await adminService.listJobs({
      q: req.query.q ?? '',
      source: req.query.source ?? '',
      status: req.query.status ?? '',
      limit: req.query.limit
    });
    res.json({ data });
  })
);

router.patch(
  '/jobs/:id',
  asyncHandler(async (req, res) => {
    const input = adminJobUpdateSchema.parse(req.body ?? {});
    res.json({ data: await adminService.setJobStatus(req.user.sub, req.params.id, input.status) });
  })
);

router.delete(
  '/jobs/:id',
  asyncHandler(async (req, res) => {
    res.json({ data: await adminService.deleteJob(req.user.sub, req.params.id) });
  })
);

router.get(
  '/applications',
  asyncHandler(async (req, res) => {
    const data = await adminService.listApplications({
      q: req.query.q ?? '',
      status: req.query.status ?? '',
      limit: req.query.limit
    });
    res.json({ data });
  })
);

router.delete(
  '/applications/:id',
  asyncHandler(async (req, res) => {
    res.json({ data: await adminService.deleteApplication(req.user.sub, req.params.id) });
  })
);

router.get(
  '/audit',
  asyncHandler(async (req, res) => {
    res.json({ data: await adminService.listAudit(req.query.limit) });
  })
);

export default router;
