import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import HomeView from '../views/HomeView.vue';
import LoginView from '../views/LoginView.vue';
import VerifyEmailView from '../views/VerifyEmailView.vue';
import CvListView from '../views/CvListView.vue';
import CvFormView from '../views/CvFormView.vue';
import CvDetailView from '../views/CvDetailView.vue';
import JobsView from '../views/JobsView.vue';
import EmployerJobsView from '../views/EmployerJobsView.vue';
import EmployerApplicationsView from '../views/EmployerApplicationsView.vue';
import EmployerJobDetailView from '../views/EmployerJobDetailView.vue';
import JobFormView from '../views/JobFormView.vue';
import JobDetailView from '../views/JobDetailView.vue';
import ApplicationsView from '../views/ApplicationsView.vue';
import ProfileView from '../views/ProfileView.vue';
import GapReportView from '../views/GapReportView.vue';
import ApplicantDetailView from '../views/ApplicantDetailView.vue';
import TechnicalTestView from '../views/TechnicalTestView.vue';
import MessagesView from '../views/MessagesView.vue';
import NotificationsView from '../views/NotificationsView.vue';
import AnalyticsView from '../views/AnalyticsView.vue';
import AdminView from '../views/AdminView.vue';
import ApplicantsView from '../views/ApplicantsView.vue';
import MeetView from '../views/MeetView.vue';

const routes = [
  { path: '/', name: 'home', component: HomeView },
  { path: '/candidate', name: 'candidate-home', component: HomeView, meta: { requiresAuth: true, candidate: true } },
  { path: '/employer', name: 'employer-home', component: HomeView, meta: { requiresAuth: true, employer: true } },
  { path: '/login', name: 'login', component: LoginView },
  { path: '/verify-email', name: 'verify-email', component: VerifyEmailView, meta: { requiresAuth: true } },
  { path: '/cvs', name: 'cvs', component: CvListView, meta: { requiresAuth: true, candidate: true } },
  { path: '/cvs/new', name: 'cv-new', component: CvFormView, meta: { requiresAuth: true, candidate: true } },
  { path: '/cvs/:id', name: 'cv-detail', component: CvDetailView, meta: { requiresAuth: true, candidate: true } },
  { path: '/cvs/:id/edit', name: 'cv-edit', component: CvFormView, meta: { requiresAuth: true, candidate: true } },
  { path: '/jobs', name: 'jobs', component: JobsView, meta: { requiresAuth: true } },
  { path: '/employer/jobs', name: 'employer-jobs', component: EmployerJobsView, meta: { requiresAuth: true, employer: true } },
  { path: '/employer/applications', name: 'employer-applications', component: EmployerApplicationsView, meta: { requiresAuth: true, employer: true } },
  { path: '/employer/jobs/:id', name: 'employer-job-detail', component: EmployerJobDetailView, meta: { requiresAuth: true, employer: true } },
  { path: '/jobs/new', name: 'job-new', component: JobFormView, meta: { requiresAuth: true, employer: true } },
  { path: '/jobs/:id', name: 'job-detail', component: JobDetailView, meta: { requiresAuth: true } },
  { path: '/jobs/:id/applicants', name: 'job-applicants', component: ApplicantsView, meta: { requiresAuth: true, employer: true } },
  { path: '/jobs/:id/gap', name: 'job-gap', component: GapReportView, meta: { requiresAuth: true, candidate: true } },
  { path: '/jobs/:jobId/applicants/:applicationId', name: 'applicant-detail', component: ApplicantDetailView, meta: { requiresAuth: true, employer: true } },
  { path: '/jobs/:id/edit', name: 'job-edit', component: JobFormView, meta: { requiresAuth: true, employer: true } },
  { path: '/applications', name: 'applications', component: ApplicationsView, meta: { requiresAuth: true, candidate: true } },
  { path: '/applications/:id/test', name: 'technical-test', component: TechnicalTestView, meta: { requiresAuth: true, candidate: true } },
  { path: '/messages', name: 'messages', component: MessagesView, meta: { requiresAuth: true } },
  { path: '/notifications', name: 'notifications', component: NotificationsView, meta: { requiresAuth: true } },
  { path: '/analytics', name: 'analytics', component: AnalyticsView, meta: { requiresAuth: true, analytics: true } },
  { path: '/admin', name: 'admin', component: AdminView, meta: { requiresAuth: true, admin: true } },
  { path: '/profile', name: 'profile', component: ProfileView, meta: { requiresAuth: true, candidate: true } },
  { path: '/meet', name: 'meet', component: MeetView, meta: { requiresAuth: true, employerOrAdmin: true } }
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    return savedPosition ?? { top: 0 };
  }
});

router.beforeEach((to) => {
  const auth = useAuthStore();

  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    return { name: 'login', query: { redirect: to.fullPath } };
  }

  if (
    auth.isAuthenticated &&
    auth.user?.emailVerified === false &&
    to.name !== 'verify-email' &&
    to.name !== 'login'
  ) {
    return { name: 'verify-email' };
  }

  if (to.meta.candidate && !auth.isCandidate) {
    return { name: auth.isAdmin ? 'admin' : 'employer-home' };
  }

  if (to.meta.employer && !auth.isEmployer) {
    return { name: auth.isAdmin ? 'admin' : 'candidate-home' };
  }

  if (to.name === 'jobs' && auth.isEmployer) {
    return { name: 'employer-jobs' };
  }

  if (to.name === 'job-detail' && auth.isEmployer) {
    return { name: 'employer-job-detail', params: { id: to.params.id } };
  }

  if (to.name === 'home' && auth.isAuthenticated) {
    if (auth.isAdmin) return { name: 'admin' };
    return auth.isCandidate ? { name: 'candidate-home' } : { name: 'employer-home' };
  }

  if (to.meta.employerOrAdmin && !(auth.isEmployer || auth.isAdmin)) {
    return { name: 'jobs' };
  }

  if (to.meta.analytics && !(auth.isEmployer || auth.isAdmin)) {
    return { name: 'jobs' };
  }

  if (to.meta.admin && !auth.isAdmin) {
    return { name: 'home' };
  }

  if (to.name === 'home' && auth.isAdmin) {
    return { name: 'admin' };
  }

  if (to.name === 'login' && auth.isAuthenticated) {
    if (auth.isAdmin) return { name: 'admin' };
    return auth.isCandidate ? { name: 'candidate-home' } : { name: 'employer-home' };
  }

  return true;
});

export default router;
