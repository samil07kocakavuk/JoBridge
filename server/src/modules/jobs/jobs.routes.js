import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../lib/async-handler.js';
import {
  jobCreateSchema,
  jobListQuerySchema,
  jobUpdateSchema,
  joobleImportSchema,
  joobleSearchSchema,
  leverSearchSchema,
  recommendedQuerySchema
} from './jobs.schemas.js';
import * as jobsService from './jobs.service.js';
import { applySchema, matchQuerySchema } from '../applications/applications.schemas.js';
import * as applicationsService from '../applications/applications.service.js';

const router = Router();

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const query = jobListQuerySchema.parse(req.query);
    const jobs = await jobsService.listJobs(query);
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

router.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const job = await jobsService.getJob(req.params.id);
    res.json({ data: job });
  })
);

router.post(
  '/',
  requireAuth,
  requireRole('employer'),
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
  asyncHandler(async (req, res) => {
    await jobsService.deleteJob(req.user.sub, req.params.id);
    res.status(204).end();
  })
);

export default router;
