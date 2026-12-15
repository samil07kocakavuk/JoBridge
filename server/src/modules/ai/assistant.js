import { AppError } from '../../lib/errors.js';
import * as applicationsService from '../applications/applications.service.js';
import * as jobsService from '../jobs/jobs.service.js';
import * as messagesService from '../messages/messages.service.js';
import { planAssistant } from './planner.js';
import { runTool, validateToolStep } from './tools.js';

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
  if (tool === 'assist_cv' || tool === 'tailor_cv') return { type: 'cv', ...result };
  if (tool === 'draft_job') return { type: 'job_draft', ...result };
  if (tool === 'rewrite_message') return { type: 'message', ...result };
  return null;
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

  return {
    reply: planned.reply,
    data,
    plan: {
      requiresConfirmation: true,
      steps: writeSteps.map(publicStep)
    },
    ...(readResults.length ? { results: readResults } : {})
  };
}

export async function executeAssistantPlan(user, steps) {
  const validated = steps.map((step) => validateToolStep(user, step));
  for (const step of validated) {
    if (!step.sideEffect) {
      throw new AppError('AI_TOOL_NOT_EXECUTABLE', `${step.tool} onaylı plan adımı değil`, 422);
    }
  }

  const results = [];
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
  return {
    reply: warnings.length ? `${baseReply} ${warnings.join(' ')}` : baseReply,
    data: { type: 'plan_result', results }
  };
}
