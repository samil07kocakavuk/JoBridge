import { z } from 'zod';
import * as academic from '../research/academic.service.js';
import * as research from '../research/research.service.js';
import { researchOpportunitySchema, researchProfileSchema, researchApplicationSchema } from '../research/research.schemas.js';
import { profileUpdateSchema } from '../profile/profile.schemas.js';
import { profileService } from '../profile/profile.service.js';
import { jobListQuerySchema, jobUpdateSchema } from '../jobs/jobs.schemas.js';
import * as jobs from '../jobs/jobs.service.js';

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
  research_applications: read(candidate, 'Akademik başvurularımı listele.', empty, ({ user }) => research.listApplications(user.sub)),
  research_applicants: read(employer, 'Akademik ilanlarıma başvuranların paylaştığı geçmişi göster.', empty, ({ user }) => research.employerApplications(user.sub)),
  my_research_posts: read(employer, 'Akademik ilanlarımı listele.', empty, ({ user }) => research.listEmployerOpportunities(user.sub)),
  create_research: action(employer, 'Akademik ilan yayınla. description en az 20 karakter, remote boolean, deadline YYYY-MM-DD.', researchOpportunitySchema,
    ({ user, args }) => research.createOpportunity(user.sub, args)),
  update_job: action(employer, 'İlanımı düzenle. status open veya closed, skills dizi.', jobUpdateSchema.extend({ jobId }),
    ({ user, args: { jobId, ...patch } }) => jobs.updateJob(user.sub, jobId, patch)),
  delete_job: action(employer, 'İlanımı sil.', z.object({ jobId }), ({ user, args }) => jobs.deleteJob(user.sub, args.jobId))
};
