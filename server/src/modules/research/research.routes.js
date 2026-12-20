import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import {
  researchApplicationSchema,
  researchOpportunitySchema,
  researchProfileSchema
} from './research.schemas.js';
import * as researchService from './research.service.js';
import * as academicService from './academic.service.js';

const router = Router();
router.use(requireAuth);

router.get('/academic/search', requireRole('candidate'), asyncHandler(async (req, res) => {
  res.json({ data: await academicService.searchAuthors(req.query.name, req.query.orcid) });
}));

router.get('/academic/works', requireRole('candidate'), asyncHandler(async (req, res) => {
  if (req.query.authorId) {
    res.json({ data: await academicService.previewWorks(String(req.query.authorId)) });
    return;
  }
  res.json({ data: await academicService.listWorks(req.user.sub) });
}));

router.post('/academic/import', requireRole('candidate'), asyncHandler(async (req, res) => {
  const authorId = String(req.body?.authorId ?? '');
  const workIds = Array.isArray(req.body?.workIds) ? req.body.workIds : [];
  res.status(201).json({ data: await academicService.importWorks(req.user.sub, { authorId, workIds }) });
}));

router.get('/meta', asyncHandler(async (req, res) => {
  res.json({ data: await researchService.getMeta() });
}));

router.get('/opportunities', asyncHandler(async (req, res) => {
  const candidateId = req.user.role === 'candidate' ? req.user.sub : null;
  res.json({ data: await researchService.listOpportunities(req.query, candidateId) });
}));

router.get('/opportunities/:id', asyncHandler(async (req, res) => {
  const candidateId = req.user.role === 'candidate' ? req.user.sub : null;
  res.json({ data: await researchService.getOpportunity(req.params.id, candidateId) });
}));

router.post('/opportunities/:id/save', requireRole('candidate'), asyncHandler(async (req, res) => {
  res.status(201).json({ data: await researchService.saveOpportunity(req.user.sub, req.params.id) });
}));

router.delete('/opportunities/:id/save', requireRole('candidate'), asyncHandler(async (req, res) => {
  res.json({ data: await researchService.unsaveOpportunity(req.user.sub, req.params.id) });
}));

router.get('/saved', requireRole('candidate'), asyncHandler(async (req, res) => {
  res.json({ data: await researchService.listSaved(req.user.sub) });
}));

router.post('/opportunities/:id/apply', requireRole('candidate'), asyncHandler(async (req, res) => {
  const input = researchApplicationSchema.parse(req.body ?? {});
  res.status(201).json({ data: await researchService.applyToOpportunity(req.user.sub, req.params.id, input.note) });
}));

router.get('/applications', requireRole('candidate'), asyncHandler(async (req, res) => {
  res.json({ data: await researchService.listApplications(req.user.sub) });
}));

router.get('/profile', requireRole('candidate'), asyncHandler(async (req, res) => {
  res.json({ data: await researchService.getProfile(req.user.sub) });
}));

router.patch('/profile', requireRole('candidate'), asyncHandler(async (req, res) => {
  const input = researchProfileSchema.parse(req.body ?? {});
  res.json({ data: await researchService.updateProfile(req.user.sub, input) });
}));

router.get('/employer/opportunities', requireRole('employer', 'admin'), asyncHandler(async (req, res) => {
  res.json({ data: await researchService.listEmployerOpportunities(req.user.sub) });
}));

router.post('/employer/opportunities', requireRole('employer', 'admin'), asyncHandler(async (req, res) => {
  const input = researchOpportunitySchema.parse(req.body ?? {});
  res.status(201).json({ data: await researchService.createOpportunity(req.user.sub, input) });
}));

export default router;
