import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import * as cvService from './cv.service.js';
import { getSoapClient } from '../../soap/cv-soap-client.js';
import { analyzeCvGrpc } from '../../grpc/cv-grpc-client.js';

const router = Router();

router.use(requireAuth, requireRole('candidate'));

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const cvs = await cvService.listCvs(req.user.sub);
    res.json({ data: cvs });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const cv = await cvService.getCv(req.user.sub, req.params.id);
    res.json({ data: cv });
  })
);

router.get(
  '/:id/soap-summary',
  asyncHandler(async (req, res) => {
    await cvService.getCv(req.user.sub, req.params.id);
    const client = await getSoapClient();
    const [result] = await client.GetCvSummaryAsync({ cvId: req.params.id });
    res.json({ data: result });
  })
);

router.get(
  '/:id/soap-validation',
  asyncHandler(async (req, res) => {
    await cvService.getCv(req.user.sub, req.params.id);
    const client = await getSoapClient();
    const [result] = await client.ValidateCvAsync({ cvId: req.params.id });
    res.json({ data: result });
  })
);

router.get(
  '/:id/grpc-analysis',
  asyncHandler(async (req, res) => {
    await cvService.getCv(req.user.sub, req.params.id);
    const result = await analyzeCvGrpc(req.params.id);
    res.json({ data: result });
  })
);

export default router;
