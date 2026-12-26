import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import * as applicationsService from '../applications/applications.service.js';
import * as messagesService from '../messages/messages.service.js';
import { profileService } from '../profile/profile.service.js';
import { buildAtsCvFromProfile } from '../cv/cv.profile-sync.js';
import * as jobsService from '../jobs/jobs.service.js';
import * as jobActivitiesService from '../jobs/job-activities.service.js';
import * as companiesService from '../companies/companies.service.js';
import { companyUpdateSchema } from '../companies/companies.schemas.js';
import * as notificationsService from '../notifications/notifications.service.js';
import * as technicalTestService from '../tests/technical-test.service.js';
import * as adminService from '../admin/admin.service.js';
import * as meetService from '../meet/meet.service.js';
import * as researchService from '../research/research.service.js';
import * as aiService from './ai.service.js';
import { workspaceTools } from './workspace-tools.js';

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

const tailorArgs = z.object({
  jobId: uuid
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
  status: z.enum(['shortlisted', 'rejected', 'interview']),
  rejectionReason: z.string().trim().max(1000).optional()
}).strict();

const applyArgs = z.object({
  jobId: uuid,
  cvId: uuid.optional()
}).strict();

const gapReportArgs = z.object({
  jobId: uuid,
  cvId: uuid.optional()
}).strict();

const applicationIdArgs = z.object({
  applicationId: uuid
}).strict();

const opportunityIdArgs = z.object({
  opportunityId: uuid
}).strict();

const conversationIdArgs = z.object({
  conversationId: uuid
}).strict();

const notificationIdArgs = z.object({
  notificationId: uuid
}).strict();

const listNotificationsArgs = z.object({
  unreadOnly: z.boolean().optional().default(false)
}).strict();

const adminListUsersArgs = z.object({
  q: z.string().trim().max(120).optional().default(''),
  role: z.enum(['', 'candidate', 'employer', 'admin']).optional().default(''),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20)
}).strict();

const adminListJobsArgs = z.object({
  q: z.string().trim().max(120).optional().default(''),
  status: z.enum(['', 'open', 'closed']).optional().default(''),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20)
}).strict();

const adminListApplicationsArgs = z.object({
  q: z.string().trim().max(120).optional().default(''),
  status: z.string().trim().max(40).optional().default(''),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20)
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
  ...workspaceTools,
  navigate: {
    roles: ['candidate', 'employer'],
    sideEffect: false,
    description: 'İlgili sayfaya gitmek için bağlantı göster.',
    parameters: { page: 'profile | jobs | job_new | academic | academic_new | messages | applications | settings' },
    schema: z.object({ page: z.enum(['profile', 'jobs', 'job_new', 'academic', 'academic_new', 'messages', 'applications', 'settings']) }),
    run: async ({ user, args }) => {
      const employer = user.role === 'employer';
      if (args.page === 'academic_new' && user.role !== 'admin' && !(user.role === 'candidate' && user.isAcademic)) {
        throw new AppError(
          'FORBIDDEN',
          employer
            ? 'Akademik ilan işlemleri yalnızca Akademik Hesaplar için kullanılabilir. İş ilanı açmak için Yeni İlan (/jobs/new) sayfasını kullanabilirsin.'
            : 'Akademik ilan açmak için önce Ayarlar sayfasından Akademik Hesabı etkinleştirmelisin.',
          403
        );
      }
      const links = {
        profile: employer ? '/employer/profile' : '/profile',
        jobs: employer ? '/employer/jobs' : '/jobs',
        job_new: employer ? '/jobs/new' : '/jobs',
        academic: employer ? '/jobs?scope=academy' : '/profile?panel=academic',
        academic_new: employer ? '/employer/research/new' : '/research/new',
        messages: '/messages',
        applications: employer ? '/employer/applications' : '/applications',
        settings: '/account'
      };
      return { path: links[args.page] };
    }
  },
  list_my_jobs: {
    roles: ['employer'],
    sideEffect: false,
    description: 'İşverenin kendi yayınladığı ilanları kimlik, başlık, şehir, durum ve yetkinlikleriyle listeler.',
    parameters: {},
    schema: emptyArgs,
    run: async ({ user }) => {
      const jobs = await jobsService.listJobs({});
      return {
        jobs: jobs
          .filter((item) => item.employerId === user.sub)
          .slice(0, 30)
          .map((item) => ({
            id: item.id,
            title: item.title,
            company: item.company,
            city: item.city,
            salary: item.salary,
            employmentType: item.employmentType,
            status: item.status,
            skills: (item.skills ?? []).slice(0, 8)
          }))
      };
    }
  },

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

  get_my_profile: {
    roles: ['candidate'],
    sideEffect: false,
    description: 'Adayın profil özetini (başlık, özet, yetkinlikler, deneyim/eğitim sayıları) getirir.',
    parameters: {},
    schema: emptyArgs,
    run: async ({ user }) => {
      const profile = await profileService.getProfile(user.sub);
      if (!profile) throw new AppError('CV_REQUIRED', 'Profil bilgisi bulunamadı', 400);
      const summary = buildAtsCvFromProfile(profile);
      return {
        profile: {
          headline: summary.headline ?? '',
          summary: summary.summary ?? '',
          skills: (summary.skills ?? []).slice(0, 30),
          experienceCount: summary.experiences?.length ?? 0,
          educationCount: summary.education?.length ?? 0,
          projectCount: summary.projects?.length ?? 0
        }
      };
    }
  },

  get_gap_report: {
    roles: ['candidate'],
    sideEffect: false,
    description: 'Adayın profili ile belirli bir ilan arasındaki uyum skorunu, sıralamasını, eşleşen ve eksik yetkinlikleri (gap raporu) analiz eder.',
    parameters: { jobId: 'uuid', cvId: 'uuid?' },
    schema: gapReportArgs,
    run: async ({ user, args }) => applicationsService.previewMatch(user.sub, args.jobId, args.cvId)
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
            jobId: item.jobId ?? null,
            jobTitle: item.jobTitle ?? null,
            company: item.company ?? null,
            candidateName: item.candidateName ?? null,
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
        conversations: conversations.filter(item => item[`${user.role}Id`] === user.sub).slice(0, 20).map((item) => ({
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

  list_employer_research: {
    roles: ['employer'],
    requiresAcademic: true,
    sideEffect: false,
    description: 'Akademik hesap sahibinin kendi açtığı akademik araştırma ilanlarını listeler (yalnızca Akademik Hesap).',
    parameters: {},
    schema: emptyArgs,
    run: async ({ user }) => {
      if (user.role !== 'admin' && !user.isAcademic) {
        throw new AppError('FORBIDDEN', 'Akademik ilan işlemleri yalnızca Akademik Hesaplar için kullanılabilir.', 403);
      }
      const opportunities = await researchService.listEmployerOpportunities(user.sub);
      return {
        opportunities: opportunities.slice(0, 30).map((item) => ({
          id: item.id,
          title: item.title,
          type: item.type,
          field: item.field,
          country: item.country,
          city: item.city,
          remote: item.remote,
          status: item.status || 'open',
          deadline: item.deadline
        }))
      };
    }
  },

  list_employer_research_applications: {
    roles: ['employer'],
    requiresAcademic: true,
    sideEffect: false,
    description: 'Akademik hesap sahibinin akademik ilanlarına gelen başvuruları listeler (yalnızca Akademik Hesap).',
    parameters: {},
    schema: emptyArgs,
    run: async ({ user }) => {
      if (user.role !== 'admin' && !user.isAcademic) {
        throw new AppError('FORBIDDEN', 'Akademik başvuru işlemleri yalnızca Akademik Hesaplar için kullanılabilir.', 403);
      }
      const rows = await researchService.employerApplications(user.sub);
      return {
        applications: rows.slice(0, 30).map((row) => ({
          id: row.id,
          opportunityId: row.opportunityId,
          title: row.title,
          applicantName: row.name,
          note: row.note ?? ''
        }))
      };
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
    description: 'Adayın profili ve isteğine göre ilan önerir.',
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

  assist_profile: {
    roles: ['candidate'],
    sideEffect: false,
    description: 'Profil başlığı, özeti ve yetkinlikleri için öneri üretir; profili kaydetmez.',
    parameters: { prompt: 'string' },
    schema: recommendArgs,
    run: async ({ user, args }) => aiService.assistCv(user.sub, args)
  },

  tailor_profile: {
    roles: ['candidate'],
    sideEffect: false,
    description: 'Profili belirli bir ilana göre uyarlar; yeni yetkinlik uydurmaz.',
    parameters: { jobId: 'uuid' },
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
    description: 'Bir başvurunun durumunu kısa liste, red (opsiyonel rejectionReason açıklamasıyla) veya mülakat olarak günceller.',
    parameters: { applicationId: 'uuid', status: 'shortlisted|rejected|interview', rejectionReason: 'string? (yalnızca rejected durumunda)' },
    schema: statusArgs,
    run: async ({ user, args }) => ({
      application: await applicationsService.updateApplicationStatus(
        user.sub,
        args.applicationId,
        args.status,
        undefined,
        args.status === 'rejected' ? (args.rejectionReason ?? null) : null
      )
    })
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

  list_application_trash: {
    roles: ['employer'],
    sideEffect: false,
    description: 'İşverenin çöp kutusundaki reddedilmiş başvurularını listeler.',
    parameters: {},
    schema: emptyArgs,
    run: async ({ user }) => {
      const items = await applicationsService.listTrashForEmployer(user.sub);
      return {
        applications: (Array.isArray(items) ? items : []).slice(0, 30).map((item) => ({
          applicationId: item.id,
          jobId: item.jobId,
          jobTitle: item.jobTitle ?? null,
          candidateName: item.candidateName ?? null,
          candidateEmail: item.candidateEmail ?? null,
          status: item.status,
          deletedAt: item.deletedAt ?? null,
          purgeAt: item.purgeAt ?? null
        }))
      };
    }
  },

  trash_application: {
    roles: ['employer'],
    sideEffect: true,
    description: 'Reddedilmiş bir başvuruyu çöp kutusuna taşır. Kullanıcı onayı gerekir.',
    parameters: { applicationId: 'uuid' },
    schema: applicationIdArgs,
    run: async ({ user, args }) => ({
      application: await applicationsService.moveApplicationToTrash(user.sub, args.applicationId)
    })
  },

  restore_application: {
    roles: ['employer'],
    sideEffect: true,
    description: 'Çöp kutusundaki bir başvuruyu geri yükler. Kullanıcı onayı gerekir.',
    parameters: { applicationId: 'uuid' },
    schema: applicationIdArgs,
    run: async ({ user, args }) => ({
      application: await applicationsService.restoreApplicationFromTrash(user.sub, args.applicationId)
    })
  },

  list_saved_jobs: {
    roles: ['candidate'],
    sideEffect: false,
    description: 'Adayın kaydettiği iş ilanlarını listeler.',
    parameters: {},
    schema: emptyArgs,
    run: async ({ user }) => {
      const [activities, jobs] = await Promise.all([
        jobActivitiesService.listActivities(user.sub),
        jobsService.listJobs({})
      ]);
      const savedSet = new Set(activities.savedJobIds ?? []);
      const savedJobs = (Array.isArray(jobs) ? jobs : [])
        .filter((job) => savedSet.has(job.id))
        .slice(0, 30)
        .map((item) => ({
          id: item.id,
          title: item.title,
          company: item.company,
          city: item.city,
          salary: item.salary,
          employmentType: item.employmentType
        }));
      return { jobs: savedJobs };
    }
  },

  save_job: {
    roles: ['candidate'],
    sideEffect: true,
    description: 'Bir iş ilanını adayın kayıtlılarına ekler. Kullanıcı onayı gerekir.',
    parameters: { jobId: 'uuid' },
    schema: jobDetailArgs,
    run: async ({ user, args }) => {
      await jobActivitiesService.setSaved(user.sub, args.jobId, true);
      return { saved: true, jobId: args.jobId };
    }
  },

  unsave_job: {
    roles: ['candidate'],
    sideEffect: true,
    description: 'Bir iş ilanını adayın kayıtlılarından çıkarır. Kullanıcı onayı gerekir.',
    parameters: { jobId: 'uuid' },
    schema: jobDetailArgs,
    run: async ({ user, args }) => {
      await jobActivitiesService.setSaved(user.sub, args.jobId, false);
      return { saved: false, jobId: args.jobId };
    }
  },

  list_saved_research: {
    roles: ['candidate'],
    sideEffect: false,
    description: 'Adayın kaydettiği akademik araştırma fırsatlarını listeler.',
    parameters: {},
    schema: emptyArgs,
    run: async ({ user }) => {
      const items = await researchService.listSaved(user.sub);
      return { opportunities: (Array.isArray(items) ? items : []).slice(0, 30) };
    }
  },

  save_research: {
    roles: ['candidate'],
    sideEffect: true,
    description: 'Bir akademik araştırma fırsatını adayın kayıtlılarına ekler. Kullanıcı onayı gerekir.',
    parameters: { opportunityId: 'uuid' },
    schema: opportunityIdArgs,
    run: async ({ user, args }) => {
      await researchService.saveOpportunity(user.sub, args.opportunityId);
      return { saved: true, opportunityId: args.opportunityId };
    }
  },

  unsave_research: {
    roles: ['candidate'],
    sideEffect: true,
    description: 'Bir akademik araştırma fırsatını adayın kayıtlılarından çıkarır. Kullanıcı onayı gerekir.',
    parameters: { opportunityId: 'uuid' },
    schema: opportunityIdArgs,
    run: async ({ user, args }) => {
      await researchService.unsaveOpportunity(user.sub, args.opportunityId);
      return { saved: false, opportunityId: args.opportunityId };
    }
  },

  get_company_profile: {
    roles: ['employer'],
    sideEffect: false,
    description: 'İşverenin şirket profilini, adreslerini ve doluluk durumunu getirir.',
    parameters: {},
    schema: emptyArgs,
    run: async ({ user }) => ({
      company: await companiesService.getMyCompany(user.sub)
    })
  },

  update_company_profile: {
    roles: ['employer'],
    sideEffect: true,
    description: 'İşverenin şirket profili bilgilerini günceller. Kullanıcı onayı gerekir.',
    parameters: {
      name: 'string?',
      tagline: 'string?',
      about: 'string?',
      industry: 'string?',
      companySize: 'string?',
      foundedYear: 'number?',
      country: 'string?',
      city: 'string?',
      district: 'string?',
      address: 'string?',
      email: 'email?',
      phone: 'string?',
      website: 'url?'
    },
    schema: companyUpdateSchema,
    run: async ({ user, args }) => ({
      company: await companiesService.updateMyCompany(user.sub, args)
    })
  },

  list_notifications: {
    roles: ['candidate', 'employer'],
    sideEffect: false,
    description: 'Kullanıcının bildirimlerini ve okunmamış bildirim sayısını listeler.',
    parameters: { unreadOnly: 'boolean?' },
    schema: listNotificationsArgs,
    run: async ({ user, args }) => {
      const [notifications, unreadCount] = await Promise.all([
        notificationsService.listNotifications(user.sub, { unreadOnly: args.unreadOnly }),
        notificationsService.unreadNotificationCount(user.sub)
      ]);
      return {
        unreadCount: Number(unreadCount || 0),
        notifications: (Array.isArray(notifications) ? notifications : []).slice(0, 20).map((item) => ({
          id: item.id,
          type: item.type,
          title: item.title,
          body: item.body ?? '',
          link: item.link ?? null,
          readAt: item.readAt ?? item.read_at ?? null,
          createdAt: item.createdAt ?? item.created_at ?? null
        }))
      };
    }
  },

  mark_notification_read: {
    roles: ['candidate', 'employer'],
    sideEffect: true,
    description: 'Bir bildirimi okundu olarak işaretler. Kullanıcı onayı gerekir.',
    parameters: { notificationId: 'uuid' },
    schema: notificationIdArgs,
    run: async ({ user, args }) => ({
      notification: await notificationsService.markNotificationRead(user.sub, args.notificationId)
    })
  },

  mark_all_notifications_read: {
    roles: ['candidate', 'employer'],
    sideEffect: true,
    description: 'Tüm okunmamış bildirimleri okundu olarak işaretler. Kullanıcı onayı gerekir.',
    parameters: {},
    schema: emptyArgs,
    run: async ({ user }) => notificationsService.markAllNotificationsRead(user.sub)
  },

  block_candidate: {
    roles: ['employer'],
    sideEffect: true,
    description: 'Reddedilmiş bir adayı mesajlaşma konuşması üzerinden engeller. Kullanıcı onayı gerekir.',
    parameters: { conversationId: 'uuid' },
    schema: conversationIdArgs,
    run: async ({ user, args }) => messagesService.blockConversationCandidate(user, args.conversationId)
  },

  unblock_candidate: {
    roles: ['employer'],
    sideEffect: true,
    description: 'Mesajlaşma konuşması üzerinden engellenmiş adayın engelini kaldırır. Kullanıcı onayı gerekir.',
    parameters: { conversationId: 'uuid' },
    schema: conversationIdArgs,
    run: async ({ user, args }) => messagesService.unblockConversationCandidate(user, args.conversationId)
  },

  get_meet_status: {
    roles: ['employer'],
    sideEffect: false,
    description: 'İşverenin Google Meet entegrasyon durumunu (yapılandırma, bağlantı ve bağlı hesap) getirir.',
    parameters: {},
    schema: emptyArgs,
    run: async ({ user }) => {
      const status = await meetService.getMeetStatusForUser(user.sub);
      return {
        configured: Boolean(status?.configured),
        connected: Boolean(status?.connected),
        organizer: status?.organizer ?? null
      };
    }
  },

  get_test_summary: {
    roles: ['candidate', 'employer'],
    sideEffect: false,
    description: 'Bir başvuruya ait teknik test durumunu ve skor özetini getirir.',
    parameters: { applicationId: 'uuid' },
    schema: applicationIdArgs,
    run: async ({ user, args }) => {
      if (user.role === 'employer') {
        const result = await technicalTestService.getTestResultForEmployer(user.sub, args.applicationId);
        return { applicationId: args.applicationId, test: result };
      }
      const test = await technicalTestService.getTestForCandidate(user.sub, args.applicationId);
      return {
        applicationId: args.applicationId,
        test: test
          ? {
              id: test.id,
              status: test.status,
              score: test.score ?? null,
              questionCount: Array.isArray(test.questions) ? test.questions.length : 0,
              startedAt: test.startedAt ?? null,
              submittedAt: test.submittedAt ?? null,
              expiresAt: test.expiresAt ?? null
            }
          : null
      };
    }
  },

  admin_platform_overview: {
    roles: ['admin'],
    sideEffect: false,
    description: 'Platform genel özet istatistiklerini getirir (yalnızca admin).',
    parameters: {},
    schema: emptyArgs,
    run: async () => ({ overview: await adminService.overview() })
  },

  admin_list_users: {
    roles: ['admin'],
    sideEffect: false,
    description: 'Platform kullanıcılarını arama/rol filtresiyle listeler (yalnızca admin).',
    parameters: { q: 'string?', role: 'candidate|employer|admin?', limit: 'number 1-50?' },
    schema: adminListUsersArgs,
    run: async ({ args }) => ({ users: await adminService.listUsers(args) })
  },

  admin_list_jobs: {
    roles: ['admin'],
    sideEffect: false,
    description: 'Platform ilanlarını arama/durum filtresiyle listeler (yalnızca admin).',
    parameters: { q: 'string?', status: 'open|closed?', limit: 'number 1-50?' },
    schema: adminListJobsArgs,
    run: async ({ args }) => ({ jobs: await adminService.listJobs(args) })
  },

  admin_list_applications: {
    roles: ['admin'],
    sideEffect: false,
    description: 'Platform başvurularını arama/durum filtresiyle listeler (yalnızca admin).',
    parameters: { q: 'string?', status: 'string?', limit: 'number 1-50?' },
    schema: adminListApplicationsArgs,
    run: async ({ args }) => ({ applications: await adminService.listApplications(args) })
  },

  apply_to_job: {
    roles: ['candidate'],
    sideEffect: true,
    description: 'Adayın profiliyle bir ilana başvurmasını sağlar.',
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

export function getToolCatalog(role, user = null) {
  const isAcademicPublisher = role === 'admin' || Boolean(user?.isAcademic);
  return Object.entries(TOOLS)
    .filter(([, tool]) => {
      if (!tool.roles.includes(role)) return false;
      if (tool.requiresAcademic && user && !isAcademicPublisher) return false;
      return true;
    })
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
