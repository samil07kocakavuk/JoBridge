import { apiFetch, clearToken, getToken } from './client';

export function login(email, password, rememberMe = true) {
  return apiFetch('/auth/login', { method: 'POST', body: { email, password, rememberMe } });
}

export function register(data) {
  return apiFetch('/auth/register', { method: 'POST', body: data });
}

export function getGoogleAuthConfig() {
  return apiFetch('/auth/google/config');
}

export function getGoogleAuthUrl({ role = 'candidate', redirect = '', loginHint = '' } = {}) {
  const params = new URLSearchParams();
  if (role) params.set('role', role);
  if (typeof window !== 'undefined') params.set('origin', window.location.origin);
  if (redirect) params.set('redirect', redirect);
  if (loginHint) params.set('loginHint', loginHint);
  return apiFetch(`/auth/google/url?${params.toString()}`);
}

export function loginWithGoogleToken({ credential, role = 'candidate' }) {
  return apiFetch('/auth/google/token', {
    method: 'POST',
    body: { credential, role }
  });
}

export function me() {
  return apiFetch('/auth/me');
}

export function updateMe(data) {
  return apiFetch('/auth/me', { method: 'PATCH', body: data });
}

export function requestAccountDeleteCode() {
  return apiFetch('/auth/account/delete-code', { method: 'POST' });
}

export function deleteAccount(payload) {
  return apiFetch('/auth/account', { method: 'DELETE', body: payload });
}

export function changePassword(payload) {
  return apiFetch('/auth/change-password', { method: 'POST', body: payload });
}

export function downloadAccountDataPdf() {
  return fetchPdfBlob('/auth/export-data/pdf', {}, 'Veriler PDF olarak indirilemedi');
}

export function requestAccountDataEmail() {
  return apiFetch('/auth/export-data/email', { method: 'POST' });
}

export function verifyEmail(code) {
  return apiFetch('/auth/verify-email/confirm', { method: 'POST', body: { code } });
}

export function resendVerificationEmail() {
  return apiFetch('/auth/verify-email/resend', { method: 'POST' });
}

export function requestPasswordReset(email) {
  return apiFetch('/auth/forgot-password', { method: 'POST', body: { email } });
}

export function confirmPasswordReset({ email, code, newPassword }) {
  return apiFetch('/auth/reset-password', {
    method: 'POST',
    body: { email, code, newPassword }
  });
}

export function getProfile() {
  return apiFetch('/profile');
}

export function updateProfile(data) {
  return apiFetch('/profile', { method: 'PATCH', body: data });
}

export function resetProfile() {
  return apiFetch('/profile/reset', { method: 'POST' });
}

export function listLocationCountries() {
  return apiFetch('/locations/countries');
}

export function listLocationRegions(country = '', q = '') {
  const params = new URLSearchParams();
  if (country) params.set('country', country);
  if (q) params.set('q', q);
  const qs = params.toString();
  return apiFetch(`/locations/regions${qs ? `?${qs}` : ''}`);
}

export function listLocationCities(country = '', region = '', q = '') {
  const params = new URLSearchParams();
  if (country) params.set('country', country);
  if (region) params.set('region', region);
  if (q) params.set('q', q);
  const qs = params.toString();
  return apiFetch(`/locations/cities${qs ? `?${qs}` : ''}`);
}

export function listLocationDistricts(country = '', city = '', q = '') {
  const params = new URLSearchParams();
  if (country) params.set('country', country);
  if (city) params.set('city', city);
  if (q) params.set('q', q);
  const qs = params.toString();
  return apiFetch(`/locations/districts${qs ? `?${qs}` : ''}`);
}

export function resolveLocation({ country = '', region = '', city = '', district = '' } = {}) {
  const params = new URLSearchParams();
  if (country) params.set('country', country);
  if (region) params.set('region', region);
  if (city) params.set('city', city);
  if (district) params.set('district', district);
  const qs = params.toString();
  return apiFetch(`/locations/resolve${qs ? `?${qs}` : ''}`);
}

export function searchLocationCities(q = '') {
  return apiFetch(`/locations/search-cities?q=${encodeURIComponent(q)}`);
}

export function uploadProfilePhoto(file, originalFile = null) {
  const form = new FormData();
  form.append('photo', file);
  if (originalFile) form.append('original', originalFile);
  return apiFetch('/profile/photo', { method: 'POST', body: form });
}

export function importProfilePhotoFromDrive(url) {
  return apiFetch('/profile/photo/drive', { method: 'POST', body: { url } });
}

export function deleteProfilePhoto() {
  return apiFetch('/profile/photo', { method: 'DELETE' });
}

export function createProfileExperience(data) {
  return apiFetch('/profile/experiences', { method: 'POST', body: data });
}

export function updateProfileExperience(expId, data) {
  return apiFetch(`/profile/experiences/${expId}`, { method: 'PATCH', body: data });
}

export function deleteProfileExperience(expId) {
  return apiFetch(`/profile/experiences/${expId}`, { method: 'DELETE' });
}

export function createProfileEducation(data) {
  return apiFetch('/profile/educations', { method: 'POST', body: data });
}

export function updateProfileEducation(eduId, data) {
  return apiFetch(`/profile/educations/${eduId}`, { method: 'PATCH', body: data });
}

export function deleteProfileEducation(eduId) {
  return apiFetch(`/profile/educations/${eduId}`, { method: 'DELETE' });
}

export function updateProfileSkills(skills) {
  return apiFetch('/profile/skills', { method: 'PUT', body: { skills } });
}

export function createProfileProject(data) {
  return apiFetch('/profile/projects', { method: 'POST', body: data });
}

export function updateProfileProject(projectId, data) {
  return apiFetch(`/profile/projects/${projectId}`, { method: 'PATCH', body: data });
}

export function deleteProfileProject(projectId) {
  return apiFetch(`/profile/projects/${projectId}`, { method: 'DELETE' });
}

export function createProfileCertificate(data) {
  return apiFetch('/profile/certificates', { method: 'POST', body: data });
}

export function updateProfileCertificate(certId, data) {
  return apiFetch(`/profile/certificates/${certId}`, { method: 'PATCH', body: data });
}

export function deleteProfileCertificate(certId) {
  return apiFetch(`/profile/certificates/${certId}`, { method: 'DELETE' });
}

export function createProfileLanguage(data) {
  return apiFetch('/profile/languages', { method: 'POST', body: data });
}

export function updateProfileLanguage(langId, data) {
  return apiFetch(`/profile/languages/${langId}`, { method: 'PATCH', body: data });
}

export function deleteProfileLanguage(langId) {
  return apiFetch(`/profile/languages/${langId}`, { method: 'DELETE' });
}

export function getProfileCv() {
  return apiFetch('/profile/cv');
}

async function fetchPdfBlob(url, options = {}, fallbackMessage = 'PDF oluşturulamadı') {
  const headers = { ...(options.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let body = options.body;
  if (body && !(body instanceof FormData) && typeof body === 'object') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }

  const normalizedPath = url.startsWith('/api') ? url.slice(4) : url;
  const targetUrl = `/api${normalizedPath}`;
  const response = await fetch(targetUrl, { ...options, headers, body });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const error = new Error(payload?.error?.message || fallbackMessage || `HTTP ${response.status}`);
    error.status = response.status;
    error.payload = payload;
    error.code = payload?.error?.code || '';
    if (response.status === 401 && token && getToken() === token) {
      clearToken();
      window.dispatchEvent(new CustomEvent('auth:unauthorized'));
    } else if (
      response.status === 403 &&
      payload?.error?.code === 'EMAIL_VERIFICATION_REQUIRED'
    ) {
      window.dispatchEvent(
        new CustomEvent('auth:email-verification-required', {
          detail: {
            path: normalizedPath,
            message: payload?.error?.message || '',
            code: payload?.error?.code
          }
        })
      );
    }
    throw error;
  }

  return response.blob();
}

export function downloadProfileCvPdf({ title, headline } = {}) {
  const params = new URLSearchParams();
  if (title) params.set('title', title);
  if (headline !== undefined && headline !== null) params.set('headline', headline);
  const qs = params.toString();
  return fetchPdfBlob(`/api/profile/cv/pdf${qs ? `?${qs}` : ''}`);
}

export function importProfileFromCv(file) {
  const body = new FormData();
  body.append('file', file);
  return apiFetch('/profile/cv/import', { method: 'POST', body });
}

export function importProfileFromText(text) {
  return apiFetch('/profile/cv/import-text', { method: 'POST', body: { text } });
}

export function importProfileFromUploadedCvs() {
  return apiFetch('/profile/cv/import-uploaded', { method: 'POST' });
}

export function uploadProfileCvFile(file) {
  const body = new FormData();
  body.append('file', file);
  return apiFetch('/profile/cv/file', { method: 'POST', body });
}

export function deleteProfileCvFile(cvId) {
  return apiFetch(`/profile/cv/file/${encodeURIComponent(cvId)}`, { method: 'DELETE' });
}

export function getProfileCvFileBlob(cvId) {
  const path = cvId ? `/api/profile/cv/file/${encodeURIComponent(cvId)}` : '/api/profile/cv/file';
  return fetchPdfBlob(path);
}

export function getSoapSummary(cvId) {
  return apiFetch(`/cvs/${encodeURIComponent(cvId)}/soap-summary`);
}

export function getSoapValidation(cvId) {
  return apiFetch(`/cvs/${encodeURIComponent(cvId)}/soap-validation`);
}

export function getGrpcAnalysis(cvId) {
  return apiFetch(`/cvs/${encodeURIComponent(cvId)}/grpc-analysis`);
}

export function getCompany(id) {
  return apiFetch(`/companies/${id}`);
}

export function getMyCompany() {
  return apiFetch('/companies/mine');
}

export function updateMyCompany(data) {
  return apiFetch('/companies/mine', { method: 'PATCH', body: data });
}

export function uploadCompanyLogo(file) {
  const body = new FormData();
  body.append('logo', file);
  return apiFetch('/companies/mine/logo', { method: 'POST', body });
}

export function deleteCompanyLogo() {
  return apiFetch('/companies/mine/logo', { method: 'DELETE' });
}

export function listCvs() {
  return apiFetch('/cvs');
}

export function listJobs(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
  }
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return apiFetch(`/jobs${suffix}`);
}

export function getRecommendedJobs(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  }
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return apiFetch(`/jobs/recommended${suffix}`);
}

export function getJob(id) {
  return apiFetch(`/jobs/${id}`);
}

export function createJob(data) {
  return apiFetch('/jobs', { method: 'POST', body: data });
}

export function importJobFromDocument(file) {
  const body = new FormData();
  body.append('file', file);
  return apiFetch('/jobs/import-document', { method: 'POST', body });
}

export function parseJobFromText(text) {
  return apiFetch('/jobs/parse-text', { method: 'POST', body: { text } });
}

export function updateJob(id, data) {
  return apiFetch(`/jobs/${id}`, { method: 'PATCH', body: data });
}

export function deleteJob(id) {
  return apiFetch(`/jobs/${id}`, { method: 'DELETE' });
}

export function getJoobleStatus() {
  return apiFetch('/jobs/jooble/status');
}

export function searchLeverLive(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  }
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return apiFetch(`/jobs/lever/search${suffix}`);
}

export function importLeverJobs(data) {
  return apiFetch('/jobs/lever/import', { method: 'POST', body: data });
}

export function searchJoobleLive(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  }
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return apiFetch(`/jobs/jooble/search${suffix}`);
}

export function importJoobleJobs(data) {
  return apiFetch('/jobs/jooble/import', { method: 'POST', body: data });
}

export function getJobMatch(id, cvId) {
  const query = cvId ? `?cvId=${encodeURIComponent(cvId)}` : '';
  return apiFetch(`/jobs/${id}/match${query}`);
}

export function listJobActivities() {
  return apiFetch('/jobs/activities');
}

export function recordJobView(id) {
  return apiFetch(`/jobs/${id}/view`, { method: 'POST' });
}

export function saveJob(id) {
  return apiFetch(`/jobs/${id}/save`, { method: 'POST' });
}

export function unsaveJob(id) {
  return apiFetch(`/jobs/${id}/save`, { method: 'DELETE' });
}

export function previewJobAtsCv(id, overrides = {}) {
  return apiFetch(`/jobs/${id}/ats-cv/preview`, { method: 'POST', body: overrides });
}

export function downloadJobAtsCvPdf(id, overrides = {}) {
  return fetchPdfBlob(`/api/jobs/${id}/ats-cv/pdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(overrides)
  });
}

export function applyToJob(id, cvId) {
  return apiFetch(`/jobs/${id}/apply`, {
    method: 'POST',
    body: cvId ? { cvId } : {}
  });
}

export function getApplicantDetail(id) {
  return apiFetch(`/applications/${id}/detail`);
}

export function downloadApplicantCvPdf(id) {
  return fetchPdfBlob(`/api/applications/${id}/cv/pdf`);
}

export function updateApplicationMeta(id, data) {
  return apiFetch(`/applications/${id}/meta`, { method: 'PATCH', body: data });
}

export function getApplication(id) {
  return apiFetch(`/applications/${id}`);
}

export function getTechnicalTest(applicationId) {
  return apiFetch(`/applications/${applicationId}/test`);
}

export function startTechnicalTest(applicationId) {
  return apiFetch(`/applications/${applicationId}/test/start`, { method: 'POST', body: {} });
}

export function submitTechnicalTest(applicationId, answers) {
  return apiFetch(`/applications/${applicationId}/test/submit`, {
    method: 'POST',
    body: { answers }
  });
}

export function getApplicationTestResult(applicationId) {
  return apiFetch(`/applications/${applicationId}/test-result`);
}

export function getApplicationHistory(id) {
  return apiFetch(`/applications/${id}/history`);
}

export function listConversations() {
  return apiFetch('/conversations');
}

export function startConversation(target) {
  const body = typeof target === 'string' ? { applicationId: target } : target;
  return apiFetch('/conversations', { method: 'POST', body });
}

export function previewConversationTarget(target) {
  const body = typeof target === 'string' ? { applicationId: target } : target;
  return apiFetch('/conversations/preview', { method: 'POST', body });
}

export function listMessages(conversationId) {
  return apiFetch(`/conversations/${conversationId}/messages`);
}

export function getConversationCandidateProfile(conversationId) {
  return apiFetch(`/conversations/${conversationId}/candidate-profile`);
}

export function blockConversationCandidate(conversationId) {
  return apiFetch(`/conversations/${encodeURIComponent(conversationId)}/block`, { method: 'POST' });
}

export function unblockConversationCandidate(conversationId) {
  return apiFetch(`/conversations/${encodeURIComponent(conversationId)}/block`, { method: 'DELETE' });
}

export function sendMessage(conversationId, body) {
  return apiFetch(`/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: { body }
  });
}

export function deleteMessage(conversationId, messageId) {
  return apiFetch(`/conversations/${conversationId}/messages/${messageId}`, {
    method: 'DELETE'
  });
}

export function deleteConversation(conversationId) {
  return apiFetch(`/conversations/${conversationId}`, {
    method: 'DELETE'
  });
}

export function markConversationRead(conversationId) {
  return apiFetch(`/conversations/${conversationId}/read`, { method: 'POST' });
}

export function listNotifications() {
  return apiFetch('/notifications');
}

export function getUnreadNotificationCount() {
  return apiFetch('/notifications/unread-count');
}

export function markNotificationRead(id) {
  return apiFetch(`/notifications/${id}/read`, { method: 'PATCH' });
}

export function markAllNotificationsRead() {
  return apiFetch('/notifications/read-all', { method: 'POST' });
}

export function clearNotifications() {
  return apiFetch('/notifications', { method: 'DELETE' });
}

export function getAdminOverview() {
  return apiFetch('/admin/overview');
}

function adminQuery(params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
  }
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return suffix;
}

export function listAdminUsers(params = {}) {
  return apiFetch(`/admin/users${adminQuery(params)}`);
}

export function updateAdminUser(id, data) {
  return apiFetch(`/admin/users/${id}`, { method: 'PATCH', body: data });
}

export function listAdminJobs(params = {}) {
  return apiFetch(`/admin/jobs${adminQuery(params)}`);
}

export function updateAdminJob(id, data) {
  return apiFetch(`/admin/jobs/${id}`, { method: 'PATCH', body: data });
}

export function deleteAdminJob(id) {
  return apiFetch(`/admin/jobs/${id}`, { method: 'DELETE' });
}

export function listAdminApplications(params = {}) {
  return apiFetch(`/admin/applications${adminQuery(params)}`);
}

export function deleteAdminApplication(id) {
  return apiFetch(`/admin/applications/${id}`, { method: 'DELETE' });
}

export function listAdminAudit(params = {}) {
  return apiFetch(`/admin/audit${adminQuery(params)}`);
}

export function aiAssistant(message, context = {}, history = []) {
  return apiFetch('/ai/assistant', { method: 'POST', body: { message, context, history } });
}

export function aiExecutePlan(planId, stepIndexes = []) {
  return apiFetch('/ai/assistant/execute', { method: 'POST', body: { planId, stepIndexes } });
}

export function aiUpdatePlan(planId, steps) {
  return apiFetch(`/ai/assistant/plans/${planId}`, { method: 'PATCH', body: { steps } });
}

export function aiCancelPlan(planId) {
  return apiFetch(`/ai/assistant/plans/${planId}/cancel`, { method: 'POST' });
}

export function aiDraftJob(prompt) {
  return apiFetch('/ai/jobs/draft', { method: 'POST', body: { prompt } });
}

export function aiCreateJob(prompt) {
  return apiFetch('/ai/jobs', { method: 'POST', body: { prompt } });
}

export function aiRankApplicants(jobId, prompt = '') {
  return apiFetch('/ai/applicants/rank', { method: 'POST', body: { jobId, prompt } });
}

export function aiRecommendJobs(prompt) {
  return apiFetch('/ai/jobs/recommend', { method: 'POST', body: { prompt } });
}

export function aiAssistCv(cvId, prompt) {
  return apiFetch('/ai/cv/assist', { method: 'POST', body: { cvId, prompt } });
}

export function aiRewriteMessage(text, tone = 'profesyonel') {
  return apiFetch('/ai/message/rewrite', { method: 'POST', body: { text, tone } });
}

export function listEmployerApplications() {
  return apiFetch('/applications/employer');
}

export function listEmployerApplicationTrash() {
  return apiFetch('/applications/employer/trash');
}

export function moveApplicationToTrash(id) {
  return apiFetch(`/applications/${encodeURIComponent(id)}/trash`, { method: 'POST' });
}

export function restoreApplicationFromTrash(id) {
  return apiFetch(`/applications/${encodeURIComponent(id)}/restore`, { method: 'POST' });
}

export function permanentlyDeleteApplication(id) {
  return apiFetch(`/applications/${encodeURIComponent(id)}/permanent`, { method: 'DELETE' });
}

export function listApplications() {
  return apiFetch('/applications');
}

export function listApplicants(jobId) {
  return apiFetch(`/jobs/${jobId}/applicants`);
}

export function updateApplicationStatus(id, status, interview, rejectionReason) {
  const body = { status };
  if (interview) body.interview = interview;
  if (rejectionReason !== undefined) body.rejectionReason = rejectionReason;
  return apiFetch(`/applications/${id}/status`, { method: 'PATCH', body });
}

export function scheduleApplicationInterview(id, interview) {
  return apiFetch(`/applications/${id}/interview`, { method: 'POST', body: interview });
}

export function withdrawApplication(id) {
  return apiFetch(`/applications/${id}`, { method: 'DELETE' });
}

export function getMeetStatus() {
  return apiFetch('/meet/status');
}

export function getMeetOauthUrl(origin, returnPath, loginHint = '') {
  const params = new URLSearchParams();
  if (origin) params.set('origin', origin);
  if (returnPath) params.set('returnPath', returnPath);
  if (loginHint) params.set('loginHint', loginHint);
  const query = params.toString() ? `?${params.toString()}` : '';
  return apiFetch(`/meet/oauth-url${query}`);
}

export function disconnectMeet() {
  return apiFetch('/meet/disconnect', { method: 'POST' });
}

export function listMeetInterviews() {
  return apiFetch('/meet/interviews');
}

export function deleteMeetInterview(interviewId) {
  return apiFetch(`/meet/interviews/${interviewId}`, {
    method: 'DELETE'
  });
}

export function markInterviewJoined(interviewId) {
  return apiFetch(`/meet/interviews/${interviewId}/join`, {
    method: 'POST'
  });
}

export function createMeet(data) {
  return apiFetch('/meet/create', { method: 'POST', body: data });
}

export function updateInterviewJoinStatus(interviewId, joinStatus) {
  return apiFetch(`/meet/interviews/${interviewId}/join-status`, {
    method: 'PATCH',
    body: { joinStatus }
  });
}

export function listResearchOpportunities(params = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return apiFetch(`/research/opportunities${suffix}`);
}

export function getResearchOpportunity(id) {
  return apiFetch(`/research/opportunities/${id}`);
}

export function getResearchMeta() {
  return apiFetch('/research/meta');
}

export function saveResearchOpportunity(id) {
  return apiFetch(`/research/opportunities/${id}/save`, { method: 'POST' });
}

export function unsaveResearchOpportunity(id) {
  return apiFetch(`/research/opportunities/${id}/save`, { method: 'DELETE' });
}

export function listSavedResearch() {
  return apiFetch('/research/saved');
}

export function applyResearchOpportunity(id, note, revision) {
  return apiFetch(`/research/opportunities/${id}/apply`, { method: 'POST', body: { note, revision } });
}

export function listResearchApplications() {
  return apiFetch('/research/applications');
}

export function getResearchProfile() {
  return apiFetch('/research/profile');
}

export function updateResearchProfile(data) {
  return apiFetch('/research/profile', { method: 'PATCH', body: data });
}

export function listEmployerResearch() {
  return apiFetch('/research/employer/opportunities');
}

export function createResearchOpportunity(data) {
  return apiFetch('/research/employer/opportunities', { method: 'POST', body: data });
}

export function updateResearchOpportunity(id, data) {
  return apiFetch(`/research/employer/opportunities/${id}`, { method: 'PATCH', body: data });
}

export function listWorkspaces() {
  return apiFetch('/companies/workspaces');
}

export function createCompanyWorkspace(name) {
  return apiFetch('/companies/workspaces', { method: 'POST', body: { name } });
}

export function acceptCompanyInvite(token) {
  return apiFetch('/companies/invites/accept', { method: 'POST', body: { token } });
}

export function switchUserWorkspace(role, companyId = null) {
  return apiFetch('/auth/workspace', { method: 'POST', body: { role, ...(companyId ? { companyId } : {}) } });
}

export function listCompanyMembers(companyId) {
  return apiFetch(`/companies/${companyId}/members`);
}

export function createCompanyInvite(companyId, data) {
  return apiFetch(`/companies/${companyId}/invites`, { method: 'POST', body: data });
}

export function revokeCompanyMember(companyId, userId) {
  return apiFetch(`/companies/${companyId}/members/${userId}`, { method: 'DELETE' });
}

export function deleteResearchOpportunity(id) {
  return apiFetch(`/research/employer/opportunities/${id}`, { method: 'DELETE' });
}

export function searchAcademicAuthors(name, orcid = '') {
  const query = new URLSearchParams({ name, orcid });
  return apiFetch(`/research/academic/search?${query.toString()}`);
}

export function previewAcademicWorks(authorId) {
  const query = new URLSearchParams({ authorId });
  return apiFetch(`/research/academic/works?${query.toString()}`);
}

export function listAcademicWorks() {
  return apiFetch('/research/academic/works');
}

export function importAcademicWorks(authorId, workIds) {
  return apiFetch('/research/academic/import', {
    method: 'POST',
    body: { authorId, workIds }
  });
}
