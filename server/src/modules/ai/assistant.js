import { AppError } from '../../lib/errors.js';
import * as applicationsService from '../applications/applications.service.js';
import * as jobsService from '../jobs/jobs.service.js';
import { profileService } from '../profile/profile.service.js';
import { buildAtsCvFromProfile } from '../cv/cv.profile-sync.js';
import * as messagesService from '../messages/messages.service.js';
import { planAssistant } from './planner.js';
import { runTool, validateToolStep } from './tools.js';
import { claimPlan, completePlan, createPlan, failPlan, getPlan, updatePlanSteps, cancelPlan } from './ai.plan.repository.js';

function compactApplicant(item) {
  return {
    applicationId: item.id,
    candidateName: item.candidateName,
    candidateEmail: item.candidateEmail,
    status: item.status,
    matchScore: item.matchScore,
    technicalScore: item.technicalScore
  };
}

async function enrichContext(user, context = {}) {
  const enriched = {
    route: context.route ?? null,
    jobId: context.jobId ?? null,
    cvId: context.cvId ?? null,
    applicationId: context.applicationId ?? null,
    conversationId: context.conversationId ?? null
  };

  if (user.role === 'employer' && enriched.jobId) {
    try {
      const job = await jobsService.getJob(enriched.jobId);
      enriched.job = {
        id: job.id,
        title: job.title,
        company: job.company,
        city: job.city,
        status: job.status
      };
      const applicants = await applicationsService.listApplicantsForJob(user.sub, enriched.jobId);
      enriched.applicants = applicants.slice(0, 50).map(compactApplicant);
    } catch (error) {
      if (error.code === 'JOB_FORBIDDEN' || error.code === 'JOB_NOT_FOUND') throw error;
      enriched.applicants = [];
    }
  }

  if (user.role === 'candidate') {
    try {
      const profile = await profileService.getProfile(user.sub);
      if (profile) {
        const summary = buildAtsCvFromProfile(profile);
        enriched.profile = {
          headline: summary.headline ?? '',
          skills: (summary.skills ?? []).slice(0, 20),
          experienceCount: summary.experiences?.length ?? 0,
          educationCount: summary.education?.length ?? 0
        };
      } else {
        enriched.profile = null;
      }
      const applications = await applicationsService.listApplicationsByCandidate(user.sub);
      enriched.applications = applications.slice(0, 20).map((item) => ({
        applicationId: item.id,
        jobId: item.jobId,
        jobTitle: item.job?.title ?? null,
        company: item.job?.company ?? null,
        status: item.status,
        appliedAt: item.appliedAt
      }));
    } catch {
      enriched.profile = null;
      enriched.applications = [];
    }
  }

  if (enriched.conversationId) {
    try {
      const messages = await messagesService.listMessages(user.sub, enriched.conversationId);
      enriched.conversation = messages.slice(-10).map((item) => ({
        sender: item.senderId === user.sub ? 'self' : 'other',
        body: String(item.body ?? '').slice(0, 1000)
      }));
    } catch {
      // Conversation context is optional; the page context remains authoritative.
    }
  }

  return enriched;
}

function toAssistantData(tool, result, args) {
  if (!result) return null;
  if (tool === 'rank_applicants') return { type: 'applicants', jobId: args.jobId, ...result };
  if (tool === 'list_job_applicants') {
    return { type: 'applicants', jobId: args.jobId, summary: '', candidates: result.candidates };
  }
  if (tool === 'recommend_jobs') return { type: 'jobs', ...result };
  if (tool === 'list_my_applications') return { type: 'applications', ...result };
  if (tool === 'navigate') return { type: 'navigation', path: result.path };
  if (tool === 'list_my_interviews') return { type: 'interviews', ...result };
  if (tool === 'get_job_detail') return { type: 'job_detail', ...result };
  if (tool === 'list_my_conversations') return { type: 'conversations', ...result };
  if (tool === 'search_research_opportunities') return { type: 'research', ...result };
  if (tool === 'assist_profile' || tool === 'tailor_profile') return { type: 'cv', ...result };
  if (tool === 'draft_job') return { type: 'job_draft', ...result };
  if (tool === 'rewrite_message') return { type: 'message', ...result };
  return { type: 'records', items: Array.isArray(result) ? result : [result] };
}

function publicStep(step) {
  return {
    tool: step.tool,
    args: step.args,
    label: step.label,
    sideEffect: step.sideEffect
  };
}

function publicError(error) {
  return {
    code: error.code ?? 'AI_TOOL_FAILED',
    message: error.message ?? 'Araç çalıştırılamadı'
  };
}

export async function assistantReply(user, { message, context = {}, history = [] } = {}) {
  const enriched = await enrichContext(user, context);
  const planned = await planAssistant({ user, message, context: enriched, history });

  // Validate the complete plan before executing any read, so an invalid later
  // side-effect cannot leave a half-read or half-applied turn.
  const steps = planned.steps.map((step) => validateToolStep(user, step));

  const readSteps = steps.filter((step) => !step.sideEffect);
  const writeSteps = steps.filter((step) => step.sideEffect);
  let data = null;
  const readResults = [];

  for (const step of readSteps) {
    const { result } = await runTool(user, step, enriched);
    readResults.push({ step: publicStep(step), result });
    const mapped = toAssistantData(step.tool, result, step.args);
    if (mapped) data = mapped;
  }

  if (!writeSteps.length) {
    return {
      reply: planned.reply,
      data,
      ...(readResults.length > 1 ? { results: readResults } : {})
    };
  }

  const saved = await createPlan(user.sub, writeSteps.map(publicStep));
  return {
    reply: planned.reply,
    data,
    plan: {
      id: saved.id,
      expiresAt: saved.expiresAt,
      requiresConfirmation: true,
      steps: saved.steps
    },
    ...(readResults.length ? { results: readResults } : {})
  };
}

export async function updateAssistantPlan(user, planId, steps) {
  const current = await getPlan(user.sub, planId);
  if (current.status !== 'pending') {
    throw new AppError('AI_PLAN_NOT_EDITABLE', 'Yalnızca bekleyen plan düzenlenebilir', 409);
  }
  if (
    steps.length !== current.steps.length ||
    steps.some((step, index) => step.tool !== current.steps[index]?.tool)
  ) {
    throw new AppError('AI_PLAN_SHAPE_INVALID', 'Plan araçları ve adım sayısı değiştirilemez', 422);
  }
  const validated = steps.map((step) => validateToolStep(user, step));
  if (validated.some((step) => !step.sideEffect)) {
    throw new AppError('AI_TOOL_NOT_EXECUTABLE', 'Plan yalnızca yan etkili adımlar içerebilir', 422);
  }
  const publicSteps = validated.map(publicStep);
  await updatePlanSteps(user.sub, planId, publicSteps);
  return { plan: { ...current, steps: publicSteps } };
}

export async function cancelAssistantPlan(user, planId) {
  return cancelPlan(user.sub, planId);
}

export async function executeAssistantPlan(user, { planId, stepIndexes = [] } = {}) {
  const claimed = await claimPlan(user.sub, planId);
  if (claimed.replay) {
    return claimed.plan.result ?? {
      reply: 'Bu plan daha önce uygulandı.',
      data: { type: 'plan_result', results: [] }
    };
  }

  const allSteps = claimed.plan.steps ?? [];
  const indexes = stepIndexes.length
    ? [...new Set(stepIndexes)].sort((a, b) => a - b)
    : allSteps.map((_, index) => index);
  const selected = indexes.map((index) => allSteps[index]).filter(Boolean);
  if (!selected.length) {
    await failPlan(user.sub, planId, { code: 'AI_PLAN_EMPTY', message: 'Plan adımı seçilmedi' });
    throw new AppError('AI_PLAN_EMPTY', 'Plan adımı seçilmedi', 422);
  }

  let validated;
  try {
    validated = selected.map((step) => validateToolStep(user, step));
    for (const step of validated) {
      if (!step.sideEffect) {
        throw new AppError('AI_TOOL_NOT_EXECUTABLE', `${step.tool} onaylı plan adımı değil`, 422);
      }
    }
  } catch (error) {
    await failPlan(user.sub, planId, publicError(error));
    throw error;
  }

  const results = [];
  try {
    for (const step of validated) {
      try {
        const { result } = await runTool(user, step, {});
        results.push({ ok: true, step: publicStep(step), result });
      } catch (error) {
        results.push({ ok: false, step: publicStep(step), error: publicError(error) });
        break;
      }
    }

    const failed = results.find((item) => !item.ok);
    const completed = results.filter((item) => item.ok).length;
    const warnings = results
      .filter((item) => item.ok && item.result?.warning)
      .map((item) => item.result.warning);
    const baseReply = failed
      ? `${completed} adım tamamlandı; "${failed.step.label}" adımı uygulanamadı: ${failed.error.message}`
      : 'Plan tamamlandı.';
    const payload = {
      reply: warnings.length ? `${baseReply} ${warnings.join(' ')}` : baseReply,
      data: { type: 'plan_result', results }
    };
    await completePlan(user.sub, planId, payload);
    return payload;
  } catch (error) {
    await failPlan(user.sub, planId, publicError(error));
    throw error;
  }
}
