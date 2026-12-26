import { z } from 'zod';
import { AppError } from '../../lib/errors.js';
import * as academic from '../research/academic.service.js';
import * as research from '../research/research.service.js';
import {
  researchOpportunitySchema,
  researchOpportunityUpdateSchema,
  researchProfileSchema,
  researchApplicationSchema
} from '../research/research.schemas.js';
import { profileUpdateSchema } from '../profile/profile.schemas.js';
import { profileService } from '../profile/profile.service.js';
import { jobListQuerySchema, jobUpdateSchema } from '../jobs/jobs.schemas.js';
import * as jobs from '../jobs/jobs.service.js';
import { usersRepository } from '../users/users.repository.js';

function assertAcademicPublisher(user) {
  if (user.role !== 'admin' && !(user.role === 'candidate' && user.isAcademic)) {
    throw new AppError('FORBIDDEN', 'Akademik ilan işlemleri için Ayarlar veya JoBot üzerinden Akademik Hesaba geçmelisin.', 403);
  }
}

const candidate = ['candidate'];
const employer = ['employer'];
const both = [...candidate, ...employer];
const authorId = z.string().regex(/^https:\/\/openalex\.org\/A\d+$/);
const jobId = z.string().uuid();
const empty = z.object({});
function read(roles, description, schema, run) {
  const parameters = Object.fromEntries(Object.entries(schema.shape).map(([key, field]) =>
    [key, field.isOptional() ? 'optional' : 'required']));
  return { roles, description, schema, parameters, sideEffect: false, run };
}
function action(roles, description, schema, run) {
  return { ...read(roles, description, schema, run), sideEffect: true };
}

export const workspaceTools = {
  search_jobs: read(both, 'İlanları metin ve şehirle ara, sonuçları karşılaştır.', jobListQuerySchema,
    async ({ args }) => {
      const items = await jobs.listJobs(args);
      return items.slice(0, 15).map(({ id, title, company, city, salary, employmentType }) => ({ id, title, company, city, salary, employmentType }));
    }),
  update_profile: action(candidate, 'Sadece istenen mesleki profil alanlarını kaydet.', profileUpdateSchema,
    async ({ user, args }) => {
      await profileService.updateProfile(user.sub, args);
      return { saved: true };
    }),
  get_academic_profile: read(candidate, 'Akademik profilimi ve yayınlarımı göster.', empty,
    async ({ user }) => ({ ...await research.getProfile(user.sub), works: await academic.listWorks(user.sub) })),
  update_academic_profile: action(candidate, 'Akademik bilgilerimi güncelle.', researchProfileSchema,
    ({ user, args }) => research.updateProfile(user.sub, args)),
  search_authors: read(candidate, 'Ad veya ORCID ile OpenAlex yazarlarını ara.', z.object({ name: z.string().optional(), orcid: z.string().optional() }),
    ({ args }) => academic.searchAuthors(args.name, args.orcid)),
  preview_works: read(candidate, 'OpenAlex yazarının çalışmalarını göster.', z.object({ authorId }),
    async ({ args }) => (await academic.previewWorks(args.authorId)).works),
  import_works: action(candidate, 'Seçilen OpenAlex yayınlarını ekle. workIds bir URL dizisidir.', z.object({ authorId, workIds: z.array(z.string().min(1)).min(1) }),
    ({ user, args }) => academic.importWorks(user.sub, args)),
  remove_work: action(candidate, 'Profilimden bir yayını kaldır.', z.object({ id: z.string().uuid() }),
    async ({ user, args }) => { await academic.removeWork(user.sub, args.id); return { removed: true }; }),
  apply_research: action(candidate, 'Akademik profil, yayınlar ve ilgili mesleki deneyimi paylaşarak başvur.', researchApplicationSchema.extend({ opportunityId: z.string().uuid(), revision: z.string().optional() }),
    ({ user, args }) => research.applyToOpportunity(user.sub, args.opportunityId, args.note, args.revision)),
  toggle_academic_account: action(candidate, 'Akademik hesabı etkinleştir (true) veya standart aday hesabına dön (false).', z.object({ enabled: z.boolean() }),
    async ({ user, args }) => {
      const updated = await usersRepository.updateAcademicMode(user.sub, args.enabled);
      return { isAcademic: Boolean(updated?.isAcademic) };
    }),
  research_applications: read(candidate, 'Akademik başvurularımı listele.', empty, async ({ user }) => {
    const applications = await research.listApplications(user.sub);
    return { applications: (Array.isArray(applications) ? applications : []).slice(0, 30) };
  }),
  research_applicants: read(candidate, 'Akademik ilanlarıma başvuranların paylaştığı geçmişi göster (Akademik Hesap).', empty, async ({ user }) => {
    assertAcademicPublisher(user);
    const rows = await research.employerApplications(user.sub);
    return {
      applications: (Array.isArray(rows) ? rows : []).slice(0, 30).map((row) => ({
        id: row.id,
        opportunityId: row.opportunityId,
        title: row.title,
        applicantName: row.applicantName ?? row.name ?? 'Aday',
        note: row.note ?? ''
      }))
    };
  }),
  my_research_posts: read(candidate, 'Açtığım akademik ilanları listele (Akademik Hesap).', empty, async ({ user }) => {
    assertAcademicPublisher(user);
    const opportunities = await research.listEmployerOpportunities(user.sub);
    return {
      opportunities: (Array.isArray(opportunities) ? opportunities : []).slice(0, 30).map((item) => ({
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
  }),
  create_research: action(candidate, 'Akademik ilan yayınla (Akademik Hesap). description en az 20 karakter, remote boolean, deadline YYYY-MM-DD.', researchOpportunitySchema, ({ user, args }) => {
    assertAcademicPublisher(user);
    return research.createOpportunity(user.sub, args);
  }),
  update_research: action(candidate, 'Akademik ilanımı güncelle veya kapat/aç (Akademik Hesap). status open veya closed.', researchOpportunityUpdateSchema.extend({ opportunityId: z.string().uuid() }), ({ user, args: { opportunityId, ...patch } }) => {
    assertAcademicPublisher(user);
    return research.updateOpportunity(user.sub, opportunityId, patch);
  }),
  delete_research: action(candidate, 'Akademik ilanımı sil (Akademik Hesap).', z.object({ opportunityId: z.string().uuid() }), ({ user, args }) => {
    assertAcademicPublisher(user);
    return research.deleteOpportunity(user.sub, args.opportunityId);
  }),
  update_job: action(employer, 'İlanımı düzenle. status open veya closed, skills dizi.', jobUpdateSchema.extend({ jobId }),
    ({ user, args: { jobId, ...patch } }) => jobs.updateJob(user.sub, jobId, patch)),
  delete_job: action(employer, 'İlanımı sil.', z.object({ jobId }), ({ user, args }) => jobs.deleteJob(user.sub, args.jobId))
};
