import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import * as applicationsService from '../applications/applications.service.js';
import * as messagesService from '../messages/messages.service.js';
import * as cvService from '../cv/cv.service.js';
import * as jobsService from '../jobs/jobs.service.js';
import * as meetService from '../meet/meet.service.js';
import * as researchService from '../research/research.service.js';
import * as aiService from './ai.service.js';

const uuid = z.string().uuid();
const eventDate = z.string().trim().min(10).max(80);

const rankArgs = z.object({
  jobId: uuid,
  prompt: z.string().trim().max(2000).optional().default(''),
  limit: z.coerce.number().int().min(1).max(10).optional().default(5)
}).strict();

const jobApplicantsArgs = z.object({
  jobId: uuid
}).strict();

const emptyArgs = z.object({}).strict();

const optionalCvArgs = z.object({
  cvId: uuid.optional()
}).strict();

const jobDetailArgs = z.object({
  jobId: uuid
}).strict();

const researchSearchArgs = z.object({
  q: z.string().trim().max(200).optional().default(''),
  field: z.string().trim().max(150).optional().default(''),
  country: z.string().trim().max(100).optional().default(''),
  type: z.string().trim().max(60).optional().default(''),
  remote: z.boolean().optional().default(false)
}).strict();

const draftJobArgs = z.object({
  prompt: z.string().trim().min(3).max(3000)
}).strict();

const recommendArgs = z.object({
  prompt: z.string().trim().min(3).max(3000)
}).strict();

const cvAssistArgs = z.object({
  cvId: uuid.optional(),
  prompt: z.string().trim().min(3).max(3000)
}).strict();

const createCvArgs = z.object({
  title: z.string().trim().min(2).max(200),
  headline: z.string().trim().max(200).optional(),
  summary: z.string().trim().max(4000).optional(),
  skills: z.array(z.string().trim().min(1).max(100)).max(30).optional().default([])
}).strict();

const tailorArgs = z.object({
  jobId: uuid,
  cvId: uuid.optional()
}).strict();

const rewriteArgs = z.object({
  text: z.string().trim().min(1).max(4000),
  tone: z.enum(['profesyonel', 'samimi', 'kısa', 'resmi']).optional().default('profesyonel')
}).strict();

const scheduleArgs = z.object({
  applicationId: uuid,
  startAt: eventDate,
  endAt: eventDate,
  title: z.string().trim().max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  attendees: z.array(z.string().trim().email()).max(20).optional()
}).strict();

const messageArgs = z.object({
  applicationId: uuid,
  body: z.string().trim().min(1).max(4000)
}).strict();

const rescheduleInterviewArgs = z.object({
  applicationId: uuid,
  startAt: eventDate,
  endAt: eventDate,
  title: z.string().trim().max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  attendees: z.array(z.string().trim().email()).max(20).optional()
}).strict();

const statusArgs = z.object({
  applicationId: uuid,
  status: z.enum(['shortlisted', 'rejected', 'interview'])
}).strict();

const applyArgs = z.object({
  jobId: uuid,
  cvId: uuid.optional()
}).strict();

const cvIdArgs = z.object({
  cvId: uuid
}).strict();

const applicationIdArgs = z.object({
  applicationId: uuid
}).strict();

const toIso = (value, field) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError('AI_TOOL_ARGS_INVALID', `${field} geçerli bir tarih değil`, 422);
  }
  return date.toISOString();
};

function assertWindow(startAt, endAt) {
  if (new Date(endAt) <= new Date(startAt)) {
    throw new AppError('AI_TOOL_ARGS_INVALID', 'Bitiş zamanı başlangıçtan sonra olmalı', 422);
  }
}

const TOOLS = {
  list_job_applicants: {
    roles: ['employer'],
    sideEffect: false,
    description: 'Bir ilandaki başvuranları kimlik, durum, uyum ve teknik skorlarıyla listeler.',
    parameters: { jobId: 'uuid' },
    schema: jobApplicantsArgs,
    run: async ({ user, args }) => {
      const applicants = await applicationsService.listApplicantsForJob(user.sub, args.jobId);
      return {
        jobId: args.jobId,
        candidates: applicants.slice(0, 50).map((item) => ({
          applicationId: item.id,
          candidateName: item.candidateName,
          candidateEmail: item.candidateEmail,
          status: item.status,
          matchScore: item.matchScore,
          technicalScore: item.technicalScore
        }))
      };
    }
  },

  rank_applicants: {
    roles: ['employer'],
    sideEffect: false,
    description: 'Bir ilanın başvuranlarını doğal dil isteğine göre AI ile sıralar.',
    parameters: { jobId: 'uuid', prompt: 'string?', limit: 'number 1-10?' },
    schema: rankArgs,
    run: async ({ user, args }) => aiService.rankApplicantsForJob(user.sub, args.jobId, args.prompt, args.limit)
  },

  list_my_cvs: {
    roles: ['candidate'],
    sideEffect: false,
    description: 'Adayın CV’lerini kimlik, başlık, aktiflik ve yetkinlik bilgisiyle listeler.',
    parameters: {},
    schema: emptyArgs,
    run: async ({ user }) => {
      const cvs = await cvService.listCvs(user.sub);
      return {
        cvs: cvs.slice(0, 20).map((cv) => ({
          id: cv.id,
          title: cv.title,
          headline: cv.headline ?? '',
          isActive: Boolean(cv.isActive),
          skills: (cv.skills ?? []).slice(0, 12),
          updatedAt: cv.updatedAt
        }))
      };
    }
  },

  get_my_cv: {
    roles: ['candidate'],
    sideEffect: false,
    description: 'Adayın bir CV’sinin detayını; aktif CV verilmezse aktif CV’yi getirir.',
    parameters: { cvId: 'uuid?' },
    schema: optionalCvArgs,
    run: async ({ user, args }) => {
      let cvId = args.cvId;
      if (!cvId) {
        const cvs = await cvService.listCvs(user.sub);
        cvId = (cvs.find((cv) => cv.isActive) ?? cvs[0])?.id;
      }
      if (!cvId) throw new AppError('CV_REQUIRED', 'Önce bir CV oluştur', 400);
      const cv = await cvService.getCv(user.sub, cvId);
      return {
        cv: {
          id: cv.id,
          title: cv.title,
          headline: cv.headline ?? '',
          summary: cv.summary ?? '',
          skills: (cv.skills ?? []).slice(0, 30),
          experienceCount: cv.experiences?.length ?? 0,
          educationCount: cv.education?.length ?? 0,
          projectCount: cv.projects?.length ?? 0,
          isActive: Boolean(cv.isActive)
        }
      };
    }
  },

  list_my_interviews: {
    roles: ['candidate', 'employer'],
    sideEffect: false,
    description: 'Kullanıcının mülakatlarını tarih, ilan, aday ve Meet bağlantısıyla listeler.',
    parameters: {},
    schema: emptyArgs,
    run: async ({ user }) => {
      if (user.role === 'employer') {
        const interviews = await meetService.listEmployerInterviews(user.sub);
        return {
          interviews: interviews.slice(0, 20).map((item) => ({
            id: item.id,
            applicationId: item.applicationId,
            title: item.title,
            startAt: item.startAt,
            endAt: item.endAt,
            meetLink: item.meetLink,
            joinStatus: item.joinStatus,
            status: item.status
          }))
        };
      }

      const applications = await applicationsService.listApplicationsByCandidate(user.sub);
      return {
        interviews: applications
          .filter((item) => item.interview)
          .slice(0, 20)
          .map((item) => ({
            id: item.interview.id,
            applicationId: item.id,
            jobId: item.jobId,
            jobTitle: item.job?.title ?? null,
            company: item.job?.company ?? null,
            startAt: item.interview.startAt,
            endAt: item.interview.endAt,
            meetLink: item.interview.meetLink,
            joinStatus: item.interview.joinStatus,
            status: item.interview.status
          }))
      };
    }
  },

  get_job_detail: {
    roles: ['candidate', 'employer'],
    sideEffect: false,
    description: 'Bir ilanın başlık, şirket, şehir, maaş, açıklama ve yetkinlik detaylarını getirir.',
    parameters: { jobId: 'uuid' },
    schema: jobDetailArgs,
    run: async ({ user, args }) => {
      const job = await jobsService.getJob(args.jobId);
      if (user.role === 'employer' && job.source === 'internal' && job.employerId !== user.sub) {
        throw new AppError('JOB_FORBIDDEN', 'Bu ilan size ait değil', 403);
      }
      return {
        job: {
          id: job.id,
          title: job.title,
          company: job.company,
          city: job.city,
          salary: job.salary,
          employmentType: job.employmentType,
          status: job.status,
          url: job.url,
          skills: (job.skills ?? []).slice(0, 30),
          description: String(job.description ?? '').slice(0, 2000)
        }
      };
    }
  },

  list_my_conversations: {
    roles: ['candidate', 'employer'],
    sideEffect: false,
    description: 'Kullanıcının mesaj konuşmalarını son mesaj, unread ve ilan bilgisiyle listeler.',
    parameters: {},
    schema: emptyArgs,
    run: async ({ user }) => {
      const conversations = await messagesService.listConversations(user.sub);
      return {
        conversations: conversations.slice(0, 20).map((item) => ({
          id: item.id,
          applicationId: item.applicationId,
          jobTitle: item.jobTitle,
          person: user.role === 'employer' ? item.candidateName : item.employerName,
          lastMessage: item.lastMessage,
          lastMessageAt: item.lastMessageAt,
          unread: item.unread
        }))
      };
    }
  },

  search_research_opportunities: {
    roles: ['candidate', 'employer'],
    sideEffect: false,
    description: 'Akademik araştırma fırsatlarını alan, ülke, tür ve uzaktan çalışma filtresiyle arar.',
    parameters: { q: 'string?', field: 'string?', country: 'string?', type: 'string?', remote: 'boolean?' },
    schema: researchSearchArgs,
    run: async ({ user, args }) => {
      const opportunities = await researchService.listOpportunities(args, user.role === 'candidate' ? user.sub : null);
      return { opportunities: opportunities.slice(0, 20) };
    }
  },

  draft_job: {
    roles: ['employer'],
    sideEffect: false,
    description: 'Doğal dil isteğinden yayınlanabilir ilan taslağı üretir; ilanı yayınlamaz.',
    parameters: { prompt: 'string' },
    schema: draftJobArgs,
    run: async ({ user, args }) => aiService.draftJobFromPrompt(user.sub, args.prompt)
  },

  create_job: {
    roles: ['employer'],
    sideEffect: true,
    description: 'Doğal dil isteğinden ilan oluşturur ve yayınlar. Kullanıcı onayı gerekir.',
    parameters: { prompt: 'string' },
    schema: draftJobArgs,
    run: async ({ user, args }) => aiService.createJobFromPrompt(user.sub, args.prompt)
  },

  recommend_jobs: {
    roles: ['candidate'],
    sideEffect: false,
    description: 'Adayın CV’si ve isteğine göre ilan önerir.',
    parameters: { prompt: 'string' },
    schema: recommendArgs,
    run: async ({ user, args }) => aiService.recommendJobsFromPrompt(user.sub, args.prompt)
  },

  list_my_applications: {
    roles: ['candidate'],
    sideEffect: false,
    description: 'Adayın başvurularını ilan, durum ve mülakat bilgisiyle listeler.',
    parameters: {},
    schema: z.object({}).strict(),
    run: async ({ user }) => {
      const applications = await applicationsService.listApplicationsByCandidate(user.sub);
      return {
        applications: applications.slice(0, 30).map((item) => ({
          applicationId: item.id,
          status: item.status,
          appliedAt: item.appliedAt,
          jobId: item.job?.id ?? null,
          jobTitle: item.job?.title ?? null,
          company: item.job?.company ?? null,
          interview: item.interview ?? null
        }))
      };
    }
  },

  create_cv: {
    roles: ['candidate'],
    sideEffect: true,
    description: 'Aday için başlık, özet ve yetkinliklerle yeni bir CV oluşturur. Onay gerektirir.',
    parameters: { title: 'string', headline: 'string?', summary: 'string?', skills: 'string[]?' },
    schema: createCvArgs,
    run: async ({ user, args }) => ({
      cv: await cvService.createCv(user.sub, {
        title: args.title,
        headline: args.headline,
        summary: args.summary,
        skills: args.skills,
        isActive: true
      })
    })
  },

  assist_cv: {
    roles: ['candidate'],
    sideEffect: false,
    description: 'CV başlığı, özeti ve yetkinlikleri için öneri üretir; CV’yi kaydetmez.',
    parameters: { cvId: 'uuid?', prompt: 'string' },
    schema: cvAssistArgs,
    run: async ({ user, args }) => aiService.assistCv(user.sub, args)
  },

  tailor_cv: {
    roles: ['candidate'],
    sideEffect: false,
    description: 'CV’yi belirli bir ilana göre uyarlar; yeni yetkinlik uydurmaz.',
    parameters: { jobId: 'uuid', cvId: 'uuid?' },
    schema: tailorArgs,
    run: async ({ user, args }) => aiService.tailorCvForJob(user.sub, args)
  },

  rewrite_message: {
    roles: ['employer', 'candidate'],
    sideEffect: false,
    description: 'Bir mesaj metnini istenen tonda yeniden yazar.',
    parameters: { text: 'string', tone: 'profesyonel|samimi|kısa|resmi?' },
    schema: rewriteArgs,
    run: async ({ user, args }) => aiService.rewriteMessage(args.text, args.tone)
  },

  schedule_interview: {
    roles: ['employer'],
    sideEffect: true,
    description: 'Bir başvuru için Google Meet mülakatı planlar ve başvuruyu mülakat durumuna alır.',
    parameters: {
      applicationId: 'uuid',
      startAt: 'ISO 8601',
      endAt: 'ISO 8601',
      title: 'string?',
      description: 'string?',
      attendees: 'email[]?'
    },
    schema: scheduleArgs,
    run: async ({ user, args }) => {
      const startAt = toIso(args.startAt, 'startAt');
      const endAt = toIso(args.endAt, 'endAt');
      assertWindow(startAt, endAt);
      try {
        const result = await applicationsService.scheduleApplicationInterview(user.sub, args.applicationId, {
          startAt,
          endAt,
          title: args.title,
          description: args.description,
          attendees: args.attendees
        });
        return {
          applicationId: args.applicationId,
          interview: result.interview,
          application: result
        };
      } catch (error) {
        if (!['GOOGLE_NOT_CONNECTED', 'GOOGLE_NOT_CONFIGURED', 'MEET_NOT_CONFIGURED'].includes(error.code)) throw error;
        const application = await applicationsService.updateApplicationStatus(
          user.sub,
          args.applicationId,
          'interview'
        );
        return {
          applicationId: args.applicationId,
          interview: null,
          application,
          oauthUrl: error.details?.oauthUrl ?? null,
          warning: 'Google Meet bağlı değil; mülakat durumu kaydedildi ancak Meet bağlantısı oluşturulmadı.'
        };
      }
    }
  },

  reschedule_interview: {
    roles: ['employer'],
    sideEffect: true,
    description: 'Bir başvurunun Google Meet mülakatını yeni tarih/saatle yeniden planlar.',
    parameters: { applicationId: 'uuid', startAt: 'ISO 8601', endAt: 'ISO 8601', title: 'string?', description: 'string?', attendees: 'email[]?' },
    schema: rescheduleInterviewArgs,
    run: async ({ user, args }) => {
      const interview = await meetService.getInterviewByApplicationId(args.applicationId);
      if (!interview) {
        throw new AppError('INTERVIEW_NOT_FOUND', 'Bu başvuru için planlanmış mülakat yok', 404);
      }
      const startAt = toIso(args.startAt, 'startAt');
      const endAt = toIso(args.endAt, 'endAt');
      assertWindow(startAt, endAt);
      return meetService.rescheduleInterview({
        interviewId: interview.id,
        employerId: user.sub,
        startAt,
        endAt,
        title: args.title,
        description: args.description,
        attendees: args.attendees
      });
    }
  },

  cancel_interview: {
    roles: ['employer'],
    sideEffect: true,
    description: 'Bir başvurunun Google Meet mülakatını iptal eder.',
    parameters: { applicationId: 'uuid' },
    schema: z.object({ applicationId: uuid }).strict(),
    run: async ({ user, args }) => {
      const interview = await meetService.getInterviewByApplicationId(args.applicationId);
      if (!interview) {
        throw new AppError('INTERVIEW_NOT_FOUND', 'Bu başvuru için planlanmış mülakat yok', 404);
      }
      return meetService.cancelInterview({ interviewId: interview.id, employerId: user.sub });
    }
  },

  send_application_message: {
    roles: ['employer', 'candidate'],
    sideEffect: true,
    description: 'Bir başvuru için konuşmayı açar veya mevcut konuşmayı kullanır ve mesaj gönderir.',
    parameters: { applicationId: 'uuid', body: 'string' },
    schema: messageArgs,
    run: async ({ user, args }) => {
      const conversation = await messagesService.startConversation(user, args.applicationId);
      const message = await messagesService.sendMessage(user, conversation.id, args.body);
      return {
        applicationId: args.applicationId,
        conversationId: conversation.id,
        conversationCreated: conversation.created,
        message
      };
    }
  },

  update_application_status: {
    roles: ['employer'],
    sideEffect: true,
    description: 'Bir başvurunun durumunu kısa liste, red veya mülakat olarak günceller.',
    parameters: { applicationId: 'uuid', status: 'shortlisted|rejected|interview' },
    schema: statusArgs,
    run: async ({ user, args }) => ({
      application: await applicationsService.updateApplicationStatus(
        user.sub,
        args.applicationId,
        args.status
      )
    })
  },

  delete_cv: {
    roles: ['candidate'],
    sideEffect: true,
    description: 'Adayın kendi CV’sini kalıcı olarak siler. Onay gerektirir.',
    parameters: { cvId: 'uuid' },
    schema: cvIdArgs,
    run: async ({ user, args }) => {
      await cvService.deleteCv(user.sub, args.cvId);
      return { deletedCvId: args.cvId };
    }
  },

  withdraw_application: {
    roles: ['candidate'],
    sideEffect: true,
    description: 'Adayın bir iş başvurusunu geri çeker. Onay gerektirir.',
    parameters: { applicationId: 'uuid' },
    schema: applicationIdArgs,
    run: async ({ user, args }) => ({
      application: await applicationsService.withdrawApplication(user.sub, args.applicationId)
    })
  },

  apply_to_job: {
    roles: ['candidate'],
    sideEffect: true,
    description: 'Adayın seçili CV’siyle bir ilana başvurmasını sağlar.',
    parameters: { jobId: 'uuid', cvId: 'uuid?' },
    schema: applyArgs,
    run: async ({ user, args }) => ({
      application: await applicationsService.applyToJob(user, args.jobId, args.cvId)
    })
  }
};

function toolFor(name) {
  return Object.hasOwn(TOOLS, name) ? TOOLS[name] : null;
}

export function isSideEffectTool(name) {
  return Boolean(toolFor(name)?.sideEffect);
}

export function getToolCatalog(role) {
  return Object.entries(TOOLS)
    .filter(([, tool]) => tool.roles.includes(role))
    .map(([name, tool]) => ({
      name,
      description: tool.description,
      sideEffect: tool.sideEffect,
      parameters: tool.parameters
    }));
}

export function validateToolStep(user, step) {
  const name = String(step?.tool ?? '').trim();
  const tool = toolFor(name);
  if (!tool) {
    throw new AppError('AI_TOOL_UNKNOWN', `Bilinmeyen araç: ${name || '(boş)'}`, 422);
  }
  if (!tool.roles.includes(user.role)) {
    throw new AppError('AI_TOOL_FORBIDDEN', `${name} bu rol için kullanılamaz`, 403);
  }

  const parsed = tool.schema.safeParse(step?.args ?? {});
  if (!parsed.success) {
    throw new AppError('AI_TOOL_ARGS_INVALID', `${name} argümanları geçersiz`, 422, {
      issues: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
    });
  }

  return {
    tool: name,
    args: parsed.data,
    label: String(step?.label ?? tool.description).trim().slice(0, 300),
    sideEffect: tool.sideEffect
  };
}

export async function runTool(user, step, context = {}) {
  const validated = validateToolStep(user, step);
  const result = await TOOLS[validated.tool].run({ user, args: validated.args, context });
  return { step: validated, result };
}
