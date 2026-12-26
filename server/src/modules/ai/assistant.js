import { AppError } from '../../lib/errors.js';
import * as applicationsService from '../applications/applications.service.js';
import * as jobsService from '../jobs/jobs.service.js';
import { profileService } from '../profile/profile.service.js';
import { buildAtsCvFromProfile } from '../cv/cv.profile-sync.js';
import * as messagesService from '../messages/messages.service.js';
import { planAssistant } from './planner.js';
import { buildFallbackSuggestions, isYesNoQuestion, normalizeSuggestions } from './suggestions.js';
import { academicCv, getOpportunity } from '../research/research.service.js';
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
      enriched.applicants = [];
      if (error.code === 'JOB_FORBIDDEN' || error.code === 'JOB_NOT_FOUND') {
        enriched.contextWarning = error.message || 'İlan bağlamına erişilemedi';
      }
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
    } catch (error) {
      console.warn('[assistant] candidate context enrichment failed:', error?.code || error?.message || error);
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
    } catch (error) {
      // Conversation context is optional; the page context remains authoritative.
      console.warn('[assistant] conversation context load failed:', error?.code || error?.message || error);
    }
  }

  return enriched;
}

function toAssistantData(tool, result, args) {
  if (!result) return null;
  if (tool === 'list_my_jobs') return { type: 'employer_jobs', ...result };
  if (tool === 'search_jobs') return { type: 'jobs_search', jobs: Array.isArray(result) ? result : [] };
  if (tool === 'get_my_profile') return { type: 'profile', ...result };
  if (tool === 'rank_applicants') return { type: 'applicants', jobId: args.jobId, ...result };
  if (tool === 'list_job_applicants') {
    return { type: 'applicants', jobId: args.jobId, summary: '', candidates: result.candidates };
  }
  if (tool === 'recommend_jobs') return { type: 'jobs', ...result };
  if (tool === 'list_my_applications') return { type: 'applications', ...result };
  if (tool === 'list_application_trash') return { type: 'applications', ...result };
  if (tool === 'list_saved_jobs') return { type: 'jobs', ...result };
  if (tool === 'list_saved_research') return { type: 'research', ...result };
  if (tool === 'get_company_profile') return { type: 'company_profile', ...result };
  if (tool === 'list_notifications') return { type: 'notifications', ...result };
  if (tool === 'get_meet_status') return { type: 'meet_status', ...result };
  if (tool === 'get_test_summary') return { type: 'test_summary', ...result };
  if (tool === 'admin_platform_overview') return { type: 'admin_overview', ...result };
  if (tool === 'admin_list_users') return { type: 'records', items: result.users ?? [] };
  if (tool === 'admin_list_jobs') return { type: 'jobs', jobs: result.jobs ?? [] };
  if (tool === 'admin_list_applications') return { type: 'applications', applications: result.applications ?? [] };
  if (tool === 'navigate') return { type: 'navigation', path: result.path };
  if (tool === 'list_my_interviews') return { type: 'interviews', ...result };
  if (tool === 'get_job_detail') return { type: 'job_detail', ...result };
  if (tool === 'get_gap_report') return { type: 'gap_report', ...result };
  if (tool === 'list_my_conversations') return { type: 'conversations', ...result };
  if (tool === 'search_research_opportunities') return { type: 'research', ...result };
  if (tool === 'list_employer_research') return { type: 'employer_research', ...result };
  if (tool === 'list_employer_research_applications') return { type: 'employer_research_applications', ...result };
  if (tool === 'search_authors') return { type: 'academic_authors', authors: Array.isArray(result) ? result : [] };
  if (tool === 'preview_works') return { type: 'academic_works', works: Array.isArray(result) ? result : [] };
  if (tool === 'get_academic_profile') return { type: 'academic_profile', profile: result };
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

function summarizeCompletedRead(data) {
  if (!data?.type) return 'İstediğiniz bilgileri aşağıda listeledim.';
  if (data.type === 'employer_jobs') {
    const count = data.jobs?.length ?? 0;
    return count ? `Toplam ${count} ilanınızı aşağıda özetledim.` : 'Henüz yayınladığınız bir ilan bulunmuyor.';
  }
  if (data.type === 'jobs_search' || data.type === 'jobs') {
    const count = data.jobs?.length ?? 0;
    return count ? `Toplam ${count} uygun ilanı aşağıda listeledim.` : 'Aramanıza uyan açık ilan bulunamadı.';
  }
  if (data.type === 'applicants') {
    const count = data.candidates?.length ?? 0;
    return count ? `Toplam ${count} adayı aşağıda sıraladım.` : 'Bu ilanda henüz başvuran aday bulunmuyor.';
  }
  if (data.type === 'applications') {
    const count = data.applications?.length ?? 0;
    return count ? `Toplam ${count} başvurunuzu aşağıda özetledim.` : 'Henüz aktif başvurunuz bulunmuyor.';
  }
  if (data.type === 'interviews') {
    const count = data.interviews?.length ?? 0;
    return count ? `Toplam ${count} mülakatınızı aşağıda listeledim.` : 'Planlanmış mülakat bulunmuyor.';
  }
  if (data.type === 'conversations') {
    const count = data.conversations?.length ?? 0;
    return count ? `Toplam ${count} mesaj konuşmanızı aşağıda listeledim.` : 'Henüz mesaj konuşmanız bulunmuyor.';
  }
  if (data.type === 'employer_research') {
    const count = data.opportunities?.length ?? 0;
    return count ? `Toplam ${count} akademik ilanınızı aşağıda listeledim.` : 'Henüz açtığınız bir akademik ilan bulunmuyor.';
  }
  if (data.type === 'employer_research_applications') {
    const count = data.applications?.length ?? 0;
    return count ? `Toplam ${count} akademik başvuruyu aşağıda listeledim.` : 'Akademik ilanlarınıza henüz başvuru gelmemiş.';
  }
  if (data.type === 'profile') {
    return 'Profil özetinizi aşağıda paylaştım.';
  }
  if (data.type === 'company_profile') {
    const name = data.company?.name || 'Şirketiniz';
    const pct = typeof data.company?.completeness === 'number' ? ` (doluluk %${data.company.completeness})` : '';
    return `${name} şirket profili özetini${pct} aşağıda paylaştım.`;
  }
  if (data.type === 'notifications') {
    const count = data.notifications?.length ?? 0;
    const unread = Number(data.unreadCount || 0);
    return count
      ? `Toplam ${count} bildirim listelendi (${unread} okunmamış).`
      : 'Şu an gösterilecek bildiriminiz bulunmuyor.';
  }
  if (data.type === 'meet_status') {
    if (data.connected) {
      return `Google Meet bağlı${data.organizer ? ` (${data.organizer})` : ''}. Doğrudan mülakat planlayabilirsiniz.`;
    }
    return data.configured
      ? 'Google Meet yapılandırılmış ancak hesabınız henüz bağlı değil.'
      : 'Google Meet entegrasyonu henüz yapılandırılmamış.';
  }
  if (data.type === 'test_summary') {
    const score = data.test?.score;
    if (score !== null && score !== undefined) {
      return `Teknik test özeti: skor %${Math.round(Number(score))}.`;
    }
    return data.test ? 'Teknik test kaydı bulundu; detayları aşağıda paylaştım.' : 'Bu başvuru için teknik test kaydı bulunmuyor.';
  }
  if (data.type === 'admin_overview') {
    return 'Platform genel özet istatistiklerini aşağıda paylaştım.';
  }
  if (data.type === 'gap_report') {
    const score = Number.isFinite(Number(data.score)) ? `%${Math.round(Number(data.score))}` : '-';
    const missingCount = Array.isArray(data.missingSkills) ? data.missingSkills.length : 0;
    return missingCount
      ? `Bu ilanla uyum skorunuz ${score}. ${missingCount} eksik yetkinlik tespit ettim; detayları aşağıda paylaştım.`
      : `Bu ilanla uyum skorunuz ${score}. Belirgin bir eksik yetkinlik görünmüyor.`;
  }
  return 'İstediğiniz bilgileri aşağıda listeledim.';
}

export async function assistantReply(user, { message, context = {}, history = [] } = {}) {
  const enriched = await enrichContext(user, context);
  const planned = await planAssistant({ user, message, context: enriched, history });

  // Validate the complete plan before executing any read, so an invalid later
  // side-effect cannot leave a half-read or half-applied turn.
  let steps;
  try {
    steps = planned.steps.map((step) => validateToolStep(user, step));
  } catch (error) {
    if (['AI_TOOL_UNKNOWN', 'AI_TOOL_FORBIDDEN', 'AI_TOOL_ARGS_INVALID'].includes(error.code)) {
      const reply = error.code === 'AI_TOOL_FORBIDDEN'
        ? 'Bu işlem mevcut hesabının rolü için kullanılamıyor. Başka bir konuda yardımcı olabilir miyim?'
        : error.code === 'AI_TOOL_ARGS_INVALID'
          ? 'Bu işlem için bazı bilgiler eksik veya geçersiz görünüyor. Detayları (ör. ilgili ilan, başvuru veya tarih/saat) yazar mısın?'
          : 'Bu isteği şu an otomatik olarak uygulayamıyorum. Desteklenen bir işlemle devam etmemi ister misin?';
      return {
        reply,
        data: null,
        suggestions: buildFallbackSuggestions({ reply, role: user.role })
      };
    }
    throw error;
  }

  const readSteps = steps.filter((step) => !step.sideEffect);
  const writeSteps = steps.filter((step) => step.sideEffect);
  let data = planned.extraData ?? null;
  const readResults = [];
  let overrideReply = null;
  let overrideSuggestions = null;

  for (const step of readSteps) {
    try {
      const { result } = await runTool(user, step, enriched);
      readResults.push({ step: publicStep(step), result });
      const mapped = toAssistantData(step.tool, result, step.args);
      if (mapped) data = mapped;
      if (step.tool === 'search_authors' && mapped) {
        const authors = mapped.authors ?? [];
        if (!authors.length) {
          overrideReply = 'Bu isimle OpenAlex üzerinde eşleşen bir yazar profili bulamadım. ORCID numaranı veya farklı bir yazımı paylaşabilir misin?';
          overrideSuggestions = normalizeSuggestions([
            { label: 'ORCID ile ara', text: 'ORCID numaramla profilimi bulmak istiyorum', tone: 'neutral' },
            { label: 'Vazgeç', tone: 'negative' }
          ]);
        } else if (authors.length === 1) {
          const single = authors[0];
          overrideReply = `${single.name} için 1 eşleşen profil buldum. Bu senin profilin mi? Seçtiğinde bilgilerini ve yayınlarını hazırlayayım.`;
          overrideSuggestions = normalizeSuggestions([
            {
              label: 'Evet, bu benim profilim',
              text: `Bu benim profilim: ${single.name} (${single.id})`,
              tone: 'positive'
            },
            { label: 'Hayır, bu ben değilim', tone: 'negative' }
          ]);
        } else {
          overrideReply = `${authors.length} eşleşen profil buldum. Hangi profil senin profilin? Seçtiğinde bilgilerini ve yayınlarını hazırlayayım.`;
          const pickChips = authors.slice(0, 3).map((author, index) => {
            const inst = author.institutions?.[0] ? ` · ${author.institutions[0]}` : '';
            return {
              label: `${index + 1}. ${author.name}${inst} (${author.worksCount} yayın)`.slice(0, 76),
              text: `Bu benim profilim: ${author.name} (${author.id})`,
              tone: 'neutral'
            };
          });
          overrideSuggestions = normalizeSuggestions([
            ...pickChips,
            { label: 'Hiçbiri benim değil', tone: 'negative' }
          ]);
        }
      }
      if (step.tool === 'preview_works' && mapped) {
        const count = mapped.works?.length ?? 0;
        if (count > 0 && !writeSteps.length) {
          overrideReply = `Toplam ${count} yayın bulundu. Görmek için aşağıdaki "Yayınlar (${count})" başlığına tıklayabilirsin.`;
        }
      }
    } catch (error) {
      if (error instanceof AppError && error.status < 500) {
        const reply = error.message || 'İstediğin bilgi şu an getirilemedi.';
        const suggestions = error.code === 'CV_REQUIRED'
          ? normalizeSuggestions([{ label: 'Profilimi aç', text: 'Profil sayfasına git', tone: 'positive' }, { label: 'Vazgeç', tone: 'negative' }])
          : error.code === 'NO_APPLICANTS'
            ? normalizeSuggestions(['İlanlarımı göster', 'Bana ilan metni yaz'])
            : buildFallbackSuggestions({ reply, role: user.role, data });
        return { reply, data, suggestions };
      }
      throw error;
    }
  }

  if (!writeSteps.length) {
    const hasReadData = readResults.length > 0 && Boolean(data);
    const llmAskedRedundantQuestion = hasReadData && !overrideReply && isYesNoQuestion(planned.reply);
    const finalReply = overrideReply ?? (llmAskedRedundantQuestion ? summarizeCompletedRead(data) : planned.reply);
    const suggestions = overrideSuggestions?.length
      ? overrideSuggestions
      : !llmAskedRedundantQuestion && planned.suggestions?.length
        ? normalizeSuggestions(planned.suggestions)
        : buildFallbackSuggestions({ reply: finalReply, role: user.role, data });
    return {
      reply: finalReply,
      data,
      suggestions,
      ...(readResults.length > 1 ? { results: readResults } : {})
    };
  }

  const previews = {};
  for (const step of writeSteps) {
    if (step.tool !== 'apply_research') continue;
    const opportunity = await getOpportunity(step.args.opportunityId);
    const { snapshot, revision } = await academicCv(user.sub, opportunity);
    step.args.revision = revision;
    previews[revision] = snapshot;
  }
  const saved = await createPlan(user.sub, writeSteps.map(publicStep));
  return {
    reply: overrideReply ?? planned.reply,
    data,
    suggestions: [],
    plan: {
      id: saved.id,
      previews,
      ...(planned.institutionOptions?.length ? { institutionOptions: planned.institutionOptions } : {}),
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
  const current = await getPlan(user.sub, planId);
  if (current.status === 'pending') {
    const currentSteps = current.steps ?? [];
    if (!currentSteps.length) {
      throw new AppError('AI_PLAN_EMPTY', 'Plan adımı seçilmedi', 422);
    }
    if (stepIndexes.length) {
      const hasInvalidIndex = stepIndexes.some(
        (index) => !Number.isInteger(index) || index < 0 || index >= currentSteps.length
      );
      if (hasInvalidIndex) {
        throw new AppError('AI_STEP_INDEX_INVALID', 'Seçilen plan adımı geçersiz', 422);
      }
    }
  }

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
    const finalReply = warnings.length ? `${baseReply} ${warnings.join(' ')}` : baseReply;
    const payload = {
      reply: finalReply,
      data: { type: 'plan_result', results },
      suggestions: buildFallbackSuggestions({
        reply: finalReply,
        role: user.role,
        data: { type: 'plan_result', results }
      })
    };
    await completePlan(user.sub, planId, payload);
    return payload;
  } catch (error) {
    await failPlan(user.sub, planId, publicError(error));
    throw error;
  }
}
