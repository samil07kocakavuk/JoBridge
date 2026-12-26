import { Router } from 'express';
import { optionalAuth, requireAuth, requireRole } from '../../middleware/auth.js';
import { requireVerifiedEmail } from '../../middleware/requireVerifiedEmail.js';
import { asyncHandler } from '../../lib/async-handler.js';
import {
  academicImportSchema,
  academicSearchQuerySchema,
  academicWorksQuerySchema,
  researchApplicationSchema,
  researchOpportunityQuerySchema,
  researchOpportunitySchema,
  researchOpportunityUpdateSchema,
  researchProfileSchema
} from './research.schemas.js';
import * as researchService from './research.service.js';
import * as academicService from './academic.service.js';
import multer from 'multer';
import { extractCvTextFromBuffer } from '../cv/cv.parser.js';
import { renderAtsCvPdfBuffer } from '../cv/cv.ats-pdf.js';
import { academicPdfData, authorDraft, parseAcademicText } from './academic-cv.js';
import { generateAcademicProfileDraft } from './academic-ai.service.js';

const router = Router();
const upload = multer({ limits: { fileSize: 8 * 1024 * 1024, files: 1 } });

router.post('/academic/parse', requireAuth, requireRole('candidate'), upload.single('file'), asyncHandler(async (req, res) => {
  const { text } = await extractCvTextFromBuffer(req.file);
  res.json({ data: parseAcademicText(text) });
}));

router.post('/academic/ai-fill', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  const author = req.body?.author && typeof req.body.author === 'object' ? req.body.author : null;
  const result = await generateAcademicProfileDraft({ userId: req.user.sub, author });
  res.json({ data: result });
}));

router.delete('/profile', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  await academicService.resetAcademicProfile(req.user.sub);
  res.sendStatus(204);
}));

router.get('/academic/pdf', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  const opportunity = req.query.opportunityId ? await researchService.getOpportunity(String(req.query.opportunityId)) : null;
  const { snapshot } = await researchService.academicCv(req.user.sub, opportunity);
  res.type('application/pdf').send(await renderAtsCvPdfBuffer(academicPdfData(snapshot)));
}));

router.get('/opportunities/:id/preview', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  const opportunity = await researchService.getOpportunity(req.params.id);
  res.json({ data: await researchService.academicCv(req.user.sub, opportunity) });
}));

router.get('/academic/search', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  const query = academicSearchQuerySchema.parse(req.query ?? {});
  const authors = await academicService.searchAuthors(query.name, query.orcid);
  res.json({ data: authors.map(author => ({ ...author, draft: authorDraft(author) })) });
}));

router.get('/academic/works', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  const query = academicWorksQuerySchema.parse(req.query ?? {});
  if (query.authorId) {
    res.json({ data: await academicService.previewWorks(query.authorId) });
    return;
  }
  res.json({ data: await academicService.listWorks(req.user.sub) });
}));

router.delete('/academic/works/:id', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  await academicService.removeWork(req.user.sub, req.params.id);
  res.sendStatus(204);
}));

router.get('/employer/applications', requireAuth, requireRole('employer'), asyncHandler(async (req, res) => {
  res.json({ data: await researchService.employerApplications(req.user.sub) });
}));

router.post('/academic/import', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  const input = academicImportSchema.parse(req.body ?? {});
  res.status(201).json({ data: await academicService.importWorks(req.user.sub, input) });
}));

router.get('/meta', optionalAuth, asyncHandler(async (_req, res) => {
  res.json({ data: await researchService.getMeta() });
}));

router.get('/opportunities', optionalAuth, asyncHandler(async (req, res) => {
  const query = researchOpportunityQuerySchema.parse(req.query ?? {});
  const candidateId = req.user?.role === 'candidate' ? req.user.sub : null;
  res.json({ data: await researchService.listOpportunities(query, candidateId) });
}));

router.get('/opportunities/:id', optionalAuth, asyncHandler(async (req, res) => {
  const candidateId = req.user?.role === 'candidate' ? req.user.sub : null;
  res.json({ data: await researchService.getOpportunity(req.params.id, candidateId) });
}));

router.post('/opportunities/:id/save', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  res.status(201).json({ data: await researchService.saveOpportunity(req.user.sub, req.params.id) });
}));

router.delete('/opportunities/:id/save', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  res.json({ data: await researchService.unsaveOpportunity(req.user.sub, req.params.id) });
}));

router.get('/saved', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  res.json({ data: await researchService.listSaved(req.user.sub) });
}));

router.post('/opportunities/:id/apply', requireAuth, requireRole('candidate'), requireVerifiedEmail, asyncHandler(async (req, res) => {
  const input = researchApplicationSchema.parse(req.body ?? {});
  res.status(201).json({ data: await researchService.applyToOpportunity(req.user.sub, req.params.id, input.note, req.body.revision) });
}));

router.get('/applications', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  res.json({ data: await researchService.listApplications(req.user.sub) });
}));

router.get('/profile', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  res.json({ data: await researchService.getProfile(req.user.sub) });
}));

router.patch('/profile', requireAuth, requireRole('candidate'), asyncHandler(async (req, res) => {
  const input = researchProfileSchema.parse(req.body ?? {});
  res.json({ data: await researchService.updateProfile(req.user.sub, input) });
}));

router.get('/employer/opportunities', requireAuth, requireRole('employer', 'admin'), asyncHandler(async (req, res) => {
  res.json({ data: await researchService.listEmployerOpportunities(req.user.sub) });
}));

router.post('/employer/opportunities', requireAuth, requireRole('employer', 'admin'), requireVerifiedEmail, asyncHandler(async (req, res) => {
  const input = researchOpportunitySchema.parse(req.body ?? {});
  res.status(201).json({ data: await researchService.createOpportunity(req.user.sub, input) });
}));

router.patch('/employer/opportunities/:id', requireAuth, requireRole('employer', 'admin'), requireVerifiedEmail, asyncHandler(async (req, res) => {
  const input = researchOpportunityUpdateSchema.parse(req.body ?? {});
  res.json({
    data: await researchService.updateOpportunity(req.user.sub, req.params.id, input, {
      isAdmin: req.user.role === 'admin'
    })
  });
}));

router.delete('/employer/opportunities/:id', requireAuth, requireRole('employer', 'admin'), requireVerifiedEmail, asyncHandler(async (req, res) => {
  await researchService.deleteOpportunity(req.user.sub, req.params.id, {
    isAdmin: req.user.role === 'admin'
  });
  res.sendStatus(204);
}));

export default router;
