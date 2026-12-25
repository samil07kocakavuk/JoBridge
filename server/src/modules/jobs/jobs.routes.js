import { Router } from 'express';
import { optionalAuth, requireAuth, requireRole } from '../../middleware/auth.js';
import { requireVerifiedEmail } from '../../middleware/requireVerifiedEmail.js';
import { asyncHandler } from '../../lib/async-handler.js';
import {
  atsCvOverrideSchema,
  jobCreateSchema,
  jobListQuerySchema,
  jobTextParseSchema,
  jobUpdateSchema,
  joobleImportSchema,
  joobleSearchSchema,
  leverSearchSchema,
  recommendedQuerySchema
} from './jobs.schemas.js';
import * as jobsService from './jobs.service.js';
import { applySchema, matchQuerySchema } from '../applications/applications.schemas.js';
import * as applicationsService from '../applications/applications.service.js';
import * as jobActivitiesService from './job-activities.service.js';
import { renderAtsCvPdfBuffer } from '../cv/cv.ats-pdf.js';
import { cvImportUpload } from '../cv/cv.storage.js';
import { parseJobFromDocument, parseJobFromText } from './job-document-import.service.js';

const router = Router();

router.get(
  '/',
  optionalAuth,
  asyncHandler(async (req, res) => {
    const query = jobListQuerySchema.parse(req.query);
    const wantsClosed = query.includeClosed === '1' || query.includeClosed === 'true';
    const canSeeClosed = Boolean(req.user && ['employer', 'admin'].includes(req.user.role));
    const jobs = await jobsService.listJobs({
      ...query,
      includeClosed: wantsClosed && canSeeClosed
    });
    res.json({ data: jobs });
  })
);

router.get('/jooble/status', requireAuth, (req, res) => {
  res.json({ data: jobsService.joobleStatus() });
});

router.get('/lever/status', requireAuth, (req, res) => {
  res.json({ data: jobsService.leverStatus() });
});

router.get(
  '/lever/search',
  requireAuth,
  asyncHandler(async (req, res) => {
    const query = leverSearchSchema.parse(req.query);
    const result = await jobsService.searchLeverJobs(query);
    res.json({ data: result });
  })
);

router.post(
  '/lever/import',
  requireAuth,
  requireRole('employer', 'admin'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const input = leverSearchSchema.parse(req.body);
    const result = await jobsService.importLeverJobs(input);
    res.status(201).json({ data: result });
  })
);

router.get(
  '/jooble/search',
  requireAuth,
  asyncHandler(async (req, res) => {
    const query = joobleSearchSchema.parse(req.query);
    const result = await jobsService.searchJoobleJobs(query);
    res.json({ data: result });
  })
);

router.post(
  '/jooble/import',
  requireAuth,
  requireRole('employer', 'admin'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const input = joobleImportSchema.parse(req.body);
    const result = await jobsService.importJoobleJobs(input);
    res.status(201).json({ data: result });
  })
);

router.get(
  '/recommended',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const query = recommendedQuerySchema.parse(req.query);
    const result = await jobsService.listRecommendedJobs(req.user.sub, query);
    res.json({ data: result });
  })
);

router.get(
  '/activities',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const data = await jobActivitiesService.listActivities(req.user.sub);
    res.json({ data });
  })
);

router.post(
  '/:id/view',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const data = await jobActivitiesService.recordView(req.user.sub, req.params.id);
    res.json({ data });
  })
);

router.post(
  '/:id/save',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const data = await jobActivitiesService.setSaved(req.user.sub, req.params.id, true);
    res.json({ data });
  })
);

router.delete(
  '/:id/save',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const data = await jobActivitiesService.setSaved(req.user.sub, req.params.id, false);
    res.json({ data });
  })
);

router.post(
  '/:id/ats-cv/preview',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const overrides = atsCvOverrideSchema.parse(req.body ?? {});
    const data = await jobActivitiesService.buildTailoredAtsCv(req.user.sub, req.params.id, overrides);
    res.json({ data });
  })
);

router.post(
  '/:id/ats-cv/pdf',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const overrides = atsCvOverrideSchema.parse(req.body ?? {});
    const { atsCv, job } = await jobActivitiesService.buildTailoredAtsCv(req.user.sub, req.params.id, overrides);
    const pdf = await renderAtsCvPdfBuffer(atsCv);
    const safeTitle = String(job.title || 'ilan').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="ats-cv-${safeTitle}.pdf"`);
    res.send(pdf);
  })
);

router.get(
  '/:id/match',
  requireAuth,
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const query = matchQuerySchema.parse(req.query);
    const result = await applicationsService.previewMatch(req.user.sub, req.params.id, query.cvId);
    res.json({ data: result });
  })
);

router.post(
  '/:id/apply',
  requireAuth,
  requireRole('candidate'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const input = applySchema.parse(req.body ?? {});
    const application = await applicationsService.applyToJob(
      req.user,
      req.params.id,
      input.cvId
    );
    res.status(201).json({ data: application });
  })
);

router.get(
  '/:id/applicants',
  requireAuth,
  requireRole('employer'),
  asyncHandler(async (req, res) => {
    const applicants = await applicationsService.listApplicantsForJob(
      req.user.sub,
      req.params.id
    );
    res.json({ data: applicants });
  })
);

router.post(
  '/parse-text',
  requireAuth,
  requireRole('employer'),
  asyncHandler(async (req, res) => {
    const input = jobTextParseSchema.parse(req.body ?? {});
    const parsed = await parseJobFromText(input.text, { mode: 'text' });
    res.json({ data: parsed });
  })
);

router.post(
  '/import-document',
  requireAuth,
  requireRole('employer'),
  cvImportUpload.single('file'),
  asyncHandler(async (req, res) => {
    const parsed = await parseJobFromDocument(req.file);
    res.json({ data: parsed });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const job = await jobsService.getJob(req.params.id);
    res.json({ data: job });
  })
);

router.post(
  '/',
  requireAuth,
  requireRole('employer'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const input = jobCreateSchema.parse(req.body);
    const job = await jobsService.createJob(req.user.sub, input);
    res.status(201).json({ data: job });
  })
);

router.patch(
  '/:id',
  requireAuth,
  requireRole('employer'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const patch = jobUpdateSchema.parse(req.body);
    const job = await jobsService.updateJob(req.user.sub, req.params.id, patch);
    res.json({ data: job });
  })
);

router.delete(
  '/:id',
  requireAuth,
  requireRole('employer'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    await jobsService.deleteJob(req.user.sub, req.params.id);
    res.status(204).end();
  })
);

export default router;
