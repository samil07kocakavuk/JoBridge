import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import { companyUpdateSchema } from './companies.schemas.js';
import * as companiesService from './companies.service.js';

const router = Router();
router.use(requireAuth);

router.get(
  '/mine',
  requireRole('employer', 'admin'),
  asyncHandler(async (req, res) => {
    const company = await companiesService.getMyCompany(req.user.sub);
    res.json({ data: company });
  })
);

router.patch(
  '/mine',
  requireRole('employer', 'admin'),
  asyncHandler(async (req, res) => {
    const patch = companyUpdateSchema.parse(req.body ?? {});
    const company = await companiesService.updateMyCompany(req.user.sub, patch);
    res.json({ data: company });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: { code: 'INVALID_COMPANY_ID', message: 'Geçersiz şirket kimliği' } });
      return;
    }
    res.json({ data: await companiesService.getCompany(id) });
  })
);

export default router;
