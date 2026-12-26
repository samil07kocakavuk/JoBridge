import { createRouter, createWebHistory } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '../stores/auth';
import { shouldAllowAuthenticatedLoginRoute } from './loginGuard';
const HomeView = () => import('../views/HomeView.vue');
const LoginView = () => import('../views/LoginView.vue');
const VerifyEmailView = () => import('../views/VerifyEmailView.vue');
const AccountView = () => import('../views/AccountView.vue');
const JobsView = () => import('../views/JobsView.vue');
const EmployerJobsView = () => import('../views/EmployerJobsView.vue');
const EmployerApplicationsView = () => import('../views/EmployerApplicationsView.vue');
const EmployerJobDetailView = () => import('../views/EmployerJobDetailView.vue');
const JobFormView = () => import('../views/JobFormView.vue');
const ApplicationsView = () => import('../views/ApplicationsView.vue');
const ProfileView = () => import('../views/ProfileView.vue');
const GapReportView = () => import('../views/GapReportView.vue');
const ApplicantDetailView = () => import('../views/ApplicantDetailView.vue');
const TechnicalTestView = () => import('../views/TechnicalTestView.vue');
const MessagesView = () => import('../views/MessagesView.vue');
const AdminView = () => import('../views/AdminView.vue');
const MeetView = () => import('../views/MeetView.vue');
const EmployerStartView = () => import('../views/EmployerStartView.vue');
const EmployerProfileView = () => import('../views/EmployerProfileView.vue');
const CompanyView = () => import('../views/CompanyView.vue');
const ResearchDetailView = () => import('../views/ResearchDetailView.vue');
const ResearchApplicationsView = () => import('../views/ResearchApplicationsView.vue');
const ResearchPostView = () => import('../views/ResearchPostView.vue');
const HelpCenterView = () => import('../views/HelpCenterView.vue');
const NotFoundView = () => import('../views/NotFoundView.vue');

const routes = [
  { path: '/', name: 'home', component: HomeView },
  { path: '/candidate', name: 'candidate-home', component: HomeView, meta: { requiresAuth: true, candidate: true } },
  { path: '/employer', name: 'employer-home', component: HomeView, meta: { requiresAuth: true, employer: true } },
  { path: '/login', name: 'login', component: LoginView },
  { path: '/employer-start', name: 'employer-start', alias: '/employer/start', component: EmployerStartView },
  { path: '/verify-email', name: 'verify-email', component: VerifyEmailView, meta: { requiresAuth: true } },
  { path: '/account', name: 'account', component: AccountView, meta: { requiresAuth: true } },
  { path: '/help', name: 'help', component: HelpCenterView, meta: { requiresAuth: true } },
  { path: '/cvs', redirect: '/profile' },
  { path: '/cvs/new', redirect: '/profile' },
  { path: '/cvs/:id', redirect: '/profile' },
  { path: '/cvs/:id/edit', redirect: '/profile' },
  { path: '/jobs', name: 'jobs', component: JobsView },
  { path: '/employer/jobs', name: 'employer-jobs', component: EmployerJobsView, meta: { requiresAuth: true, employer: true } },
  { path: '/employer/applications', name: 'employer-applications', component: EmployerApplicationsView, meta: { requiresAuth: true, employer: true } },
  { path: '/employer/jobs/:id', name: 'employer-job-detail', component: EmployerJobDetailView, meta: { requiresAuth: true, employer: true } },
  { path: '/jobs/new', name: 'job-new', component: JobFormView, meta: { requiresAuth: true, employer: true } },
  { path: '/jobs/:id', name: 'job-detail', component: JobsView },
  { path: '/jobs/:id/applicants', name: 'job-applicants', redirect: (to) => ({ name: 'employer-job-detail', params: { id: to.params.id } }) },
  { path: '/jobs/:id/gap', name: 'job-gap', component: GapReportView, meta: { requiresAuth: true, candidate: true } },
  { path: '/jobs/:jobId/applicants/:applicationId', name: 'applicant-detail', alias: ['/applicants/:applicationId', '/employer/applicants/:applicationId'], component: ApplicantDetailView, meta: { requiresAuth: true, employer: true } },
  { path: '/jobs/:id/edit', name: 'job-edit', component: JobFormView, meta: { requiresAuth: true, employer: true } },
  { path: '/applications', name: 'applications', component: ApplicationsView, meta: { requiresAuth: true, candidate: true } },
  { path: '/applications/:id/test', name: 'technical-test', component: TechnicalTestView, meta: { requiresAuth: true, candidate: true } },
  { path: '/messages', name: 'messages', component: MessagesView, meta: { requiresAuth: true } },
  { path: '/admin', name: 'admin', component: AdminView, meta: { requiresAuth: true, admin: true } },
  { path: '/companies/:id', name: 'company', component: CompanyView, meta: { requiresAuth: true } },
  {
    path: '/research',
    name: 'research',
    redirect: (to) => ({
      name: 'jobs',
      query: { ...to.query, scope: 'academy' }
    })
  },
  { path: '/research/applications', name: 'research-applications', component: ResearchApplicationsView, meta: { requiresAuth: true, candidate: true } },
  { path: '/research/profile', name: 'research-profile', redirect: { name: 'profile', query: { panel: 'academic' } } },
  { path: '/research/:id', name: 'research-detail', component: ResearchDetailView },
  { path: '/research/new', name: 'research-new', alias: '/employer/research/new', component: ResearchPostView, meta: { requiresAuth: true, academicPublisher: true } },
  { path: '/research/:id/edit', name: 'research-edit', alias: '/employer/research/:id/edit', component: ResearchPostView, meta: { requiresAuth: true, academicPublisher: true } },
  { path: '/profile', name: 'profile', component: ProfileView, meta: { requiresAuth: true, candidate: true } },
  { path: '/employer/profile', name: 'employer-profile', component: EmployerProfileView, meta: { requiresAuth: true, employer: true } },
  { path: '/meet', name: 'meet', component: MeetView, meta: { requiresAuth: true, employerOrAdmin: true } },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundView }
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    const container =
      typeof document !== 'undefined'
        ? document.querySelector('.workspace-island__scroll')
        : null;

    if (savedPosition) {
      if (container && typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          container.scrollTo({ left: savedPosition.left ?? 0, top: savedPosition.top ?? 0 });
        });
      }
      return savedPosition;
    }
    if (to.hash) {
      return { el: to.hash, behavior: 'smooth' };
    }
    if (to.path === from.path) return false;
    if (container) {
      container.scrollTo({ top: 0, left: 0 });
    }
    return { top: 0 };
  }
});

router.beforeEach((to) => {
  const auth = useAuthStore();

  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } };
  }


  if (to.meta.candidate && !auth.isCandidate) {
    ElMessage.warning('Bu sayfa yalnızca aday hesapları içindir.');
    return { name: auth.isAdmin ? 'admin' : 'employer-home' };
  }

  if (to.meta.academicPublisher && !(auth.isAdmin || (auth.isCandidate && auth.isAcademic))) {
    ElMessage.warning('Akademik ilan açmak için Ayarlar üzerinden Akademik Hesaba geçmelisin.');
    return { name: auth.isEmployer ? 'employer-home' : 'account' };
  }

  if (to.meta.employer && !auth.isEmployer) {
    ElMessage.warning('İşveren alanına erişimin yok.');
    return { name: auth.isAdmin ? 'admin' : 'candidate-home' };
  }

  if (to.name === 'jobs' && auth.isEmployer) {
    return { name: 'employer-jobs', query: to.query };
  }

  if (to.name === 'job-detail') {
    if (auth.isEmployer) {
      return { name: 'employer-job-detail', params: { id: to.params.id } };
    }
    return { name: 'jobs', query: { job: to.params.id }, replace: true };
  }

  if (to.name === 'home' && auth.isAuthenticated) {
    if (auth.isAdmin) return { name: 'admin' };
    return auth.isCandidate ? { name: 'candidate-home' } : { name: 'employer-home' };
  }

  if (to.meta.employerOrAdmin && !(auth.isEmployer || auth.isAdmin)) {
    return { name: 'jobs' };
  }

  if (to.meta.admin && !auth.isAdmin) {
    return { name: 'home' };
  }

  if (((to.name === 'login' && !shouldAllowAuthenticatedLoginRoute(to)) || to.name === 'employer-start') && auth.isAuthenticated) {
    if (auth.isAdmin) return { name: 'admin' };
    return auth.isCandidate ? { name: 'candidate-home' } : { name: 'employer-home' };
  }

  return true;
});

export default router;
