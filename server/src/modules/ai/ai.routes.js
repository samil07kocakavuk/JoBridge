import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { requireVerifiedEmail } from '../../middleware/requireVerifiedEmail.js';
import { asyncHandler } from '../../lib/async-handler.js';
import {
  assistantSchema,
  cvAssistSchema,
  cvTailorSchema,
  executePlanSchema,
  jobPromptSchema,
  messageRewriteSchema,
  rankSchema,
  recommendPromptSchema,
  updatePlanSchema
} from './ai.schemas.js';
import * as aiService from './ai.service.js';
import { assistantReply, cancelAssistantPlan, executeAssistantPlan, updateAssistantPlan } from './assistant.js';

const router = Router();
router.use(requireAuth);

router.post(
  '/assistant',
  asyncHandler(async (req, res) => {
    const input = assistantSchema.parse(req.body ?? {});
    res.json({ data: await assistantReply(req.user, input) });
  })
);

router.post(
  '/assistant/execute',
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const input = executePlanSchema.parse(req.body ?? {});
    res.json({ data: await executeAssistantPlan(req.user, input) });
  })
);

router.patch(
  '/assistant/plans/:planId',
  asyncHandler(async (req, res) => {
    const input = updatePlanSchema.parse(req.body ?? {});
    res.json({ data: await updateAssistantPlan(req.user, req.params.planId, input.steps) });
  })
);

router.post(
  '/assistant/plans/:planId/cancel',
  asyncHandler(async (req, res) => {
    res.json({ data: await cancelAssistantPlan(req.user, req.params.planId) });
  })
);

router.post(
  '/jobs/draft',
  requireRole('employer'),
  asyncHandler(async (req, res) => {
    const { prompt } = jobPromptSchema.parse(req.body ?? {});
    res.json({ data: await aiService.draftJobFromPrompt(req.user.sub, prompt) });
  })
);

router.post(
  '/jobs',
  requireRole('employer'),
  requireVerifiedEmail,
  asyncHandler(async (req, res) => {
    const { prompt } = jobPromptSchema.parse(req.body ?? {});
    const result = await aiService.createJobFromPrompt(req.user.sub, prompt);
    res.status(201).json({ data: result });
  })
);

router.post(
  '/applicants/rank',
  requireRole('employer'),
  asyncHandler(async (req, res) => {
    const input = rankSchema.parse(req.body ?? {});
    res.json({ data: await aiService.rankApplicantsForJob(req.user.sub, input.jobId, input.prompt, input.limit) });
  })
);

router.post(
  '/jobs/recommend',
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const { prompt } = recommendPromptSchema.parse(req.body ?? {});
    res.json({ data: await aiService.recommendJobsFromPrompt(req.user.sub, prompt) });
  })
);

router.post(
  '/cv/assist',
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = cvAssistSchema.parse(req.body ?? {});
    res.json({ data: await aiService.assistCv(req.user.sub, input) });
  })
);

router.post(
  '/cv/tailor',
  requireRole('candidate'),
  asyncHandler(async (req, res) => {
    const input = cvTailorSchema.parse(req.body ?? {});
    res.json({ data: await aiService.tailorCvForJob(req.user.sub, input) });
  })
);

router.post(
  '/message/rewrite',
  asyncHandler(async (req, res) => {
    const input = messageRewriteSchema.parse(req.body ?? {});
    res.json({ data: await aiService.rewriteMessage(input.text, input.tone) });
  })
);

export default router;
