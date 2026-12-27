<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '../../stores/auth';
import {
  downloadProfileCvPdf,
  getProfile,
  listApplications,
  listConversations,
  listJobActivities,
  listJobs,
  listResearchApplications,
  listResearchOpportunities,
  listSavedResearch
} from '../../api';
import { formatRelativeDate, useDateFormat } from '../../composables/useDateFormat';
import { useLocale } from '../../composables/useLocale';
import { useSlidingIndicator } from '../../composables/useSlidingIndicator';
import { formatScoreOutOfTen, scoreNumberStyle } from '../../utils/matchScore';
import StatusPill from '../StatusPill.vue';
import EmptyState from '../EmptyState.vue';

const auth = useAuthStore();
const router = useRouter();
const { locale, t } = useLocale();
const { formatDate, formatDateTime, formatTime, formatConversationDate, formatSmartDayLabel } = useDateFormat();

const loading = ref(true);
const loadError = ref('');
const failedSourcesCount = ref(0);
const totalSourcesCount = 8;

const profile = ref(null);
const applications = ref([]);
const jobs = ref([]);
const activities = ref({ savedJobIds: [], viewedJobIds: [], cvGeneratedJobIds: [] });
const conversations = ref([]);
const researchOpportunities = ref([]);
const researchApplications = ref([]);
const savedResearch = ref([]);

const quickSearchQuery = ref('');
const quickSearchScope = ref('jobs'); // 'jobs' | 'academy'
const activeRadarTab = ref('matched'); // 'matched' | 'academy' | 'saved'
const scopeTabsRef = ref(null);
const radarTabsRef = ref(null);
const { indicatorStyle: scopeIndicatorStyle } = useSlidingIndicator(scopeTabsRef, quickSearchScope);
const { indicatorStyle: radarIndicatorStyle } = useSlidingIndicator(radarTabsRef, activeRadarTab);

const pdfAction = ref(''); // '' | 'download' | 'preview'
const blobTimers = [];

const SKILL_ALIASES = new Map([
  ['nodejs', 'node.js'],
  ['node js', 'node.js'],
  ['vuejs', 'vue.js'],
  ['vue 3', 'vue.js'],
  ['vue', 'vue.js'],
  ['reactjs', 'react'],
  ['react.js', 'react'],
  ['nextjs', 'next.js'],
  ['expressjs', 'express'],
  ['express.js', 'express'],
  ['nestjs', 'nestjs'],
  ['nest.js', 'nestjs'],
  ['postgres', 'postgresql'],
  ['mongo', 'mongodb'],
  ['k8s', 'kubernetes'],
  ['rest api', 'rest'],
  ['restful', 'rest'],
  ['cpp', 'c++'],
  ['c/c++', 'c++'],
  ['csharp', 'c#'],
  ['.net', 'c#'],
  ['golang', 'go'],
  ['cicd', 'ci/cd'],
  ['ts', 'typescript'],
  ['js', 'javascript'],
  ['amazon web services', 'aws'],
  ['google cloud', 'gcp'],
  ['spring boot', 'spring'],
  ['scrum', 'agile']
]);

function normalizeSkillKey(value) {
  const cleaned = String(value ?? '').trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
  if (!cleaned) return '';
  return SKILL_ALIASES.get(cleaned) || cleaned;
}

const EMPLOYMENT_LABELS = {
  FULL_TIME: 'Tam Zamanlı',
  FULLTIME: 'Tam Zamanlı',
  PART_TIME: 'Yarı Zamanlı',
  PARTTIME: 'Yarı Zamanlı',
  INTERN: 'Staj',
  INTERNSHIP: 'Staj',
  CONTRACT: 'Sözleşmeli',
  CONTRACTOR: 'Sözleşmeli',
  FREELANCE: 'Freelance',
  TEMPORARY: 'Geçici'
};

function formatEmploymentType(raw) {
  const str = String(raw ?? '').trim();
  if (!str) return '';
  const upper = str.toUpperCase().replace(/[\s-]+/g, '_');
  return EMPLOYMENT_LABELS[upper] || str;
}

function pushUniqueMetaToken(list, seen, rawToken) {
  const token = String(rawToken ?? '').trim();
  if (!token) return;
  const key = token.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
  if (seen.has(key)) return;
  seen.add(key);
  list.push(token);
}

function formatWorkLocation(job) {
  const rawCity = String(job?.city ?? '').trim();
  const address = String(job?.workplaceAddress ?? '').trim();
  const rawEmp = String(job?.employmentType ?? '').trim();
  const cityParts = rawCity
    .split('·')
    .map((part) => part.trim())
    .filter(Boolean);
  const employmentParts = rawEmp
    .split('·')
    .map((part) => formatEmploymentType(part))
    .filter(Boolean);
  const hay = `${rawCity} ${address} ${rawEmp} ${job?.title ?? ''}`.toLocaleLowerCase('tr-TR');

  let workMode = '';
  if (/\b(uzaktan|remote|evden)\b/.test(hay)) workMode = 'Uzaktan';
  else if (/\b(hibrit|hybrid)\b/.test(hay)) workMode = 'Hibrit';
  else if (/(iş yerinde|is yerinde|on-site|onsite)/.test(hay)) workMode = 'İş yerinde';

  const parts = [];
  const seen = new Set();

  if (cityParts.length) {
    for (const part of cityParts) pushUniqueMetaToken(parts, seen, part);
  } else {
    pushUniqueMetaToken(parts, seen, workMode || 'Uzaktan');
  }

  for (const part of employmentParts) {
    pushUniqueMetaToken(parts, seen, part);
  }

  if (workMode) {
    const modeLower = workMode.toLocaleLowerCase('tr-TR');
    const alreadyCovered = [...seen].some((existing) => existing.includes(modeLower));
    if (!alreadyCovered) {
      pushUniqueMetaToken(parts, seen, workMode);
    }
  }

  return parts.join(' · ') || 'Belirtilmedi';
}

function formatResearchLocation(opp) {
  const loc = [opp?.city, opp?.country].filter(Boolean).join(', ');
  if (opp?.remote && loc) {
    return loc.toLocaleLowerCase('tr-TR').includes('uzaktan') ? loc : `${loc} · Uzaktan`;
  }
  if (opp?.remote) return 'Uzaktan';
  return loc || 'Konum belirtilmedi';
}

const displayName = computed(() => {
  const first = profile.value?.firstName?.trim();
  if (first) return first;
  const raw = auth.user?.name?.trim();
  if (!raw || raw === 'candidate' || raw === 'employer') return 'Aday';
  return raw.split(' ')[0];
});

const checklistItems = computed(() => {
  const p = profile.value || {};
  const skillsCount = Array.isArray(p.skills) ? p.skills.length : 0;
  const expCount = Array.isArray(p.experiences) ? p.experiences.length : 0;
  const eduCount = Array.isArray(p.educations) ? p.educations.length : 0;

  return [
    {
      key: 'headline',
      label: 'Profil başlığı (Headline)',
      done: Boolean(String(p.headline ?? '').trim()),
      hint: 'Ekle'
    },
    {
      key: 'summary',
      label: 'Profesyonel özet',
      done: Boolean(String(p.summary ?? '').trim()),
      hint: 'Ekle'
    },
    {
      key: 'skills',
      label: skillsCount >= 3 ? `Yetkinlikler (${skillsCount})` : `En az 3 yetkinlik (${skillsCount}/3)`,
      done: skillsCount >= 3,
      hint: 'Tamamla'
    },
    {
      key: 'experiences',
      label: expCount >= 1 ? `İş deneyimi (${expCount})` : 'İş deneyimi',
      done: expCount >= 1,
      hint: 'Ekle'
    },
    {
      key: 'educations',
      label: eduCount >= 1 ? `Eğitim bilgisi (${eduCount})` : 'Eğitim bilgisi',
      done: eduCount >= 1,
      hint: 'Ekle'
    }
  ];
});

const completedChecklistCount = computed(
  () => checklistItems.value.filter((item) => item.done).length
);

const missingChecklistCount = computed(
  () => checklistItems.value.length - completedChecklistCount.value
);

const profileReadiness = computed(() => {
  if (profile.value?.soapValidation?.found) {
    return safeScore(profile.value.soapValidation.completenessScore);
  }
  if (!checklistItems.value.length) return 0;
  return Math.round((completedChecklistCount.value / checklistItems.value.length) * 100);
});

const isSeekingJob = computed(() => profile.value?.isSeeking !== false);

const profileSkillKeys = computed(() => {
  const set = new Set();
  for (const skill of profile.value?.skills ?? []) {
    const key = normalizeSkillKey(skill);
    if (key) set.add(key);
  }
  return set;
});

function computeTransparentSkillMatch(jobSkills) {
  const rawSkills = Array.isArray(jobSkills) ? jobSkills.filter((s) => String(s ?? '').trim()) : [];
  const uniqueJobSkills = [];
  const seen = new Set();
  for (const s of rawSkills) {
    const key = normalizeSkillKey(s);
    if (key && !seen.has(key)) {
      seen.add(key);
      uniqueJobSkills.push({ label: String(s).trim(), key });
    }
  }

  const matched = [];
  const missing = [];
  for (const item of uniqueJobSkills) {
    if (profileSkillKeys.value.has(item.key)) matched.push(item.label);
    else missing.push(item.label);
  }

  const total = uniqueJobSkills.length;
  const percent = total > 0 && profileSkillKeys.value.size > 0
    ? Math.round((matched.length / total) * 100)
    : null;

  return { matched, missing, total, percent };
}

const appliedJobIds = computed(
  () => new Set(applications.value.map((app) => app.jobId).filter(Boolean))
);

const savedJobIdSet = computed(
  () => new Set(activities.value?.savedJobIds ?? [])
);

const activeApplicationsCount = computed(
  () => applications.value.filter((app) => !['rejected', 'withdrawn'].includes(app.status)).length
);

const shortlistedOrInterviewCount = computed(
  () => applications.value.filter((app) => ['shortlisted', 'interview'].includes(app.status)).length
);

const interviewStageCount = computed(
  () => applications.value.filter((app) => app.status === 'interview').length
);

function isMeetApproved(interview) {
  return Boolean(
    interview?.meetLink &&
    (!interview.joinStatus || interview.joinStatus === 'approved')
  );
}

function isInterviewUpcoming(interview) {
  if (!interview?.startAt) return false;
  if (interview.status === 'cancelled') return false;
  const ts = new Date(interview.startAt).getTime();
  if (Number.isNaN(ts)) return false;
  // Keep interviews from up to 2 hours ago so an ongoing session stays visible
  return ts >= Date.now() - 2 * 60 * 60 * 1000;
}

const upcomingInterviews = computed(() => {
  return applications.value
    .filter((app) => isInterviewUpcoming(app.interview))
    .map((app) => ({
      applicationId: app.id,
      jobId: app.jobId,
      jobTitle: app.job?.title || app.interview?.title || 'Mülakat',
      company: app.job?.company || 'İşveren',
      interview: app.interview
    }))
    .sort((a, b) => new Date(a.interview.startAt).getTime() - new Date(b.interview.startAt).getTime());
});

const nextInterview = computed(() => upcomingInterviews.value[0] || null);

const headerStatusBadge = computed(() => {
  if (upcomingInterviews.value.length > 0) {
    return {
      tone: 'warning',
      label: `${upcomingInterviews.value.length} yaklaşan mülakat`
    };
  }
  if (interviewStageCount.value > 0) {
    return {
      tone: 'info',
      label: 'Mülakat sürecinde'
    };
  }
  return null;
});

const isEmailVerified = computed(() => auth.user?.emailVerified !== false);

const statusLineItems = computed(() => {
  const items = [];
  if (!isEmailVerified.value) {
    items.push({
      key: 'verify',
      label: 'E-posta doğrulaması bekliyor',
      tone: 'warning',
      to: '/verify-email'
    });
  }
  items.push({
    key: 'seeking',
    label: isSeekingJob.value ? 'İş arıyor' : 'Pasif mod',
    tone: isSeekingJob.value ? 'success' : 'muted',
    to: ''
  });
  if (headerStatusBadge.value) {
    items.push({
      key: 'interview',
      label: headerStatusBadge.value.label,
      tone: headerStatusBadge.value.tone === 'warning' ? 'warning' : 'accent',
      to: '/applications'
    });
  }
  if (profileReadiness.value < 100) {
    items.push({
      key: 'profile',
      label: `Profil %${profileReadiness.value}`,
      tone: 'muted',
      to: '/profile'
    });
  }
  return items;
});

const openRadarJobsTotal = computed(
  () => jobs.value.filter((job) => job.status !== 'closed').length
);

const matchedRadarJobs = computed(() => {
  const openJobs = jobs.value.filter((job) => job.status !== 'closed');
  return openJobs
    .map((job) => ({
      ...job,
      skillMatch: computeTransparentSkillMatch(job.skills)
    }))
    .sort((a, b) => {
      const pctA = a.skillMatch.percent ?? -1;
      const pctB = b.skillMatch.percent ?? -1;
      if (pctB !== pctA) return pctB - pctA;
      const matchA = a.skillMatch.matched.length;
      const matchB = b.skillMatch.matched.length;
      if (matchB !== matchA) return matchB - matchA;
      return String(b.postedAt ?? '').localeCompare(String(a.postedAt ?? ''));
    })
    .slice(0, 5);
});

const openAcademyTotal = computed(
  () => researchOpportunities.value.filter((opp) => !opp.status || opp.status === 'open').length
);

const academyRadarItems = computed(() => {
  return [...researchOpportunities.value]
    .filter((opp) => !opp.status || opp.status === 'open')
    .sort((a, b) => {
      const scoreA = Number(a.match?.score ?? -1);
      const scoreB = Number(b.match?.score ?? -1);
      if (scoreB !== scoreA) return scoreB - scoreA;
      return String(a.deadline ?? '9999').localeCompare(String(b.deadline ?? '9999'));
    })
    .slice(0, 5);
});

const savedJobsList = computed(() => {
  return jobs.value
    .filter((job) => savedJobIdSet.value.has(job.id))
    .map((job) => ({
      kind: 'job',
      id: job.id,
      job,
      skillMatch: computeTransparentSkillMatch(job.skills)
    }));
});

const savedResearchList = computed(() => {
  const byId = new Map();
  for (const item of savedResearch.value) {
    if (item?.id) byId.set(item.id, item);
  }
  for (const opp of researchOpportunities.value) {
    if (opp?.saved && opp?.id && !byId.has(opp.id)) {
      byId.set(opp.id, opp);
    }
  }
  return [...byId.values()].map((opp) => ({
    kind: 'research',
    id: opp.id,
    opp
  }));
});

const savedRadarItems = computed(() =>
  [...savedJobsList.value, ...savedResearchList.value].slice(0, 5)
);

const savedTotalCount = computed(
  () => savedJobsList.value.length + savedResearchList.value.length
);

const activeRadarTotal = computed(() => {
  if (activeRadarTab.value === 'academy') return openAcademyTotal.value;
  if (activeRadarTab.value === 'saved') return savedTotalCount.value;
  return openRadarJobsTotal.value;
});

const hasSavedTab = computed(() => savedTotalCount.value > 0);

const pipelineApplications = computed(() => {
  const priority = (app) => {
    if (isInterviewUpcoming(app.interview) && isMeetApproved(app.interview)) return 0;
    if (app.status === 'interview') return 1;
    if (app.status === 'shortlisted') return 2;
    if (app.status === 'reviewing') return 3;
    if (app.status === 'applied') return 4;
    return 5;
  };
  return [...applications.value]
    .sort((a, b) => {
      const diff = priority(a) - priority(b);
      if (diff !== 0) return diff;
      return String(b.updatedAt ?? b.appliedAt ?? '').localeCompare(String(a.updatedAt ?? a.appliedAt ?? ''));
    })
    .slice(0, 5);
});

const recentConversations = computed(() => {
  return [...conversations.value]
    .sort((a, b) =>
      String(b.lastMessageAt ?? b.updatedAt ?? '').localeCompare(
        String(a.lastMessageAt ?? a.updatedAt ?? '')
      )
    )
    .slice(0, 4);
});

const unreadMessagesCount = computed(() =>
  conversations.value.reduce((sum, conv) => sum + Math.max(0, Number(conv.unread) || 0), 0)
);

const jobotHintPrompt = computed(() => {
  if (missingChecklistCount.value > 0) {
    return 'Profilimdeki eksikleri ve yetkinliklerime uygun ilanları özetle';
  }
  if (upcomingInterviews.value.length > 0) {
    return 'Yaklaşan mülakatlarım ve başvurularım hakkında özet ver';
  }
  return 'Profilime en uygun açık iş ve akademi fırsatlarını bul';
});

function safeScore(raw) {
  return Math.max(0, Math.min(100, Math.round(Number(raw) || 0)));
}

const PIPELINE_STATUS_TONES = {
  applied: 'info',
  reviewing: 'info',
  shortlisted: 'success',
  interview: 'success',
  rejected: 'danger',
  withdrawn: 'withdrawn',
  offer: 'success'
};

function pipelineStatusLabel(status) {
  if (!status) return '';
  if (status === 'offer') return 'Teklif';
  return t(`status.${status}`);
}

function pipelineStatusTone(status) {
  return PIPELINE_STATUS_TONES[status] || 'muted';
}

function isTechnicalTestPending(app) {
  return (
    ['applied', 'reviewing', 'shortlisted', 'interview'].includes(app?.status) &&
    app?.technicalScore == null
  );
}

function applicationJobTarget(app) {
  if (app?.jobId) return { name: 'job-detail', params: { id: app.jobId } };
  return { name: 'applications' };
}

function conversationTitle(conv) {
  return conv?.companyName || conv?.jobCompany || conv?.employerName || 'İşveren';
}

function submitQuickSearch() {
  const q = quickSearchQuery.value.trim();
  if (quickSearchScope.value === 'academy') {
    router.push({
      name: 'jobs',
      query: q ? { scope: 'academy', q } : { scope: 'academy' }
    });
    return;
  }
  router.push(q ? { name: 'jobs', query: { q } } : { name: 'jobs' });
}

function radarSeeAllRoute() {
  if (activeRadarTab.value === 'academy') {
    return { name: 'jobs', query: { scope: 'academy' } };
  }
  return { name: 'jobs' };
}

async function handleAtsPdf(mode) {
  if (pdfAction.value) return;
  pdfAction.value = mode;
  try {
    const blob = await downloadProfileCvPdf({
      headline: String(profile.value?.headline ?? '').trim()
    });
    const url = URL.createObjectURL(blob);
    if (mode === 'preview') {
      const opened = window.open(url, '_blank', 'noopener,noreferrer');
      if (!opened) {
        const link = document.createElement('a');
        link.href = url;
        link.download = 'jobridge-ats-cv.pdf';
        document.body.appendChild(link);
        link.click();
        link.remove();
        ElMessage.info('Açılır pencere engellendiği için PDF indirildi.');
      }
      const timer = window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      blobTimers.push(timer);
    } else {
      const link = document.createElement('a');
      link.href = url;
      link.download = 'jobridge-ats-cv.pdf';
      document.body.appendChild(link);
      link.click();
      link.remove();
      const timer = window.setTimeout(() => URL.revokeObjectURL(url), 5_000);
      blobTimers.push(timer);
      ElMessage.success('ATS CV indirildi.');
    }
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error?.message || 'ATS CV hazırlanamadı.');
    }
  } finally {
    pdfAction.value = '';
  }
}

async function openJobotWithHint() {
  const hint = jobotHintPrompt.value;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(hint);
      ElMessage.info('Örnek istem panoya kopyalandı, JoBot’a yapıştırabilirsiniz.');
    }
  } catch {
    // Clipboard access may be restricted; opening JoBot still works.
  }
  const fab = typeof document !== 'undefined' ? document.querySelector('.assistant__fab') : null;
  if (fab && typeof fab.click === 'function') {
    fab.click();
  }
}

function goToApplications() {
  router.push({ name: 'applications' });
}

async function loadDashboard() {
  loading.value = true;
  loadError.value = '';
  failedSourcesCount.value = 0;

  const results = await Promise.allSettled([
    getProfile(),
    listApplications(),
    listJobs(),
    listJobActivities(),
    listConversations(),
    listResearchOpportunities(),
    listResearchApplications(),
    listSavedResearch()
  ]);

  const [
    profileRes,
    applicationsRes,
    jobsRes,
    activitiesRes,
    conversationsRes,
    researchOppsRes,
    researchAppsRes,
    savedResearchRes
  ] = results;

  const errors = [];

  if (profileRes.status === 'fulfilled') profile.value = profileRes.value;
  else errors.push(profileRes.reason);

  if (applicationsRes.status === 'fulfilled') {
    applications.value = Array.isArray(applicationsRes.value) ? applicationsRes.value : [];
  } else errors.push(applicationsRes.reason);

  if (jobsRes.status === 'fulfilled') {
    jobs.value = Array.isArray(jobsRes.value) ? jobsRes.value : [];
  } else errors.push(jobsRes.reason);

  if (activitiesRes.status === 'fulfilled' && activitiesRes.value) {
    activities.value = activitiesRes.value;
  } else if (activitiesRes.status === 'rejected') {
    errors.push(activitiesRes.reason);
  }

  if (conversationsRes.status === 'fulfilled') {
    conversations.value = Array.isArray(conversationsRes.value) ? conversationsRes.value : [];
  } else errors.push(conversationsRes.reason);

  if (researchOppsRes.status === 'fulfilled') {
    researchOpportunities.value = Array.isArray(researchOppsRes.value) ? researchOppsRes.value : [];
  } else errors.push(researchOppsRes.reason);

  if (researchAppsRes.status === 'fulfilled') {
    researchApplications.value = Array.isArray(researchAppsRes.value) ? researchAppsRes.value : [];
  } else errors.push(researchAppsRes.reason);

  if (savedResearchRes.status === 'fulfilled') {
    savedResearch.value = Array.isArray(savedResearchRes.value) ? savedResearchRes.value : [];
  } else errors.push(savedResearchRes.reason);

  if (!hasSavedTab.value && activeRadarTab.value === 'saved') {
    activeRadarTab.value = 'matched';
  }

  failedSourcesCount.value = errors.length;
  if (errors.length === totalSourcesCount) {
    loadError.value = errors[0]?.message || 'Panel verileri yüklenemedi.';
  } else if (errors.length > 0) {
    loadError.value = `Bazı veriler (${errors.length}/${totalSourcesCount}) yüklenemedi; mevcut özet gösteriliyor.`;
  }

  loading.value = false;
}

onMounted(loadDashboard);

onBeforeUnmount(() => {
  for (const timer of blobTimers) {
    window.clearTimeout(timer);
  }
});
</script>

<template>
  <div class="page cand-cc">
    <!-- Compact Command Header -->
    <header class="cc-header">
      <div class="cc-header__top">
        <div class="cc-header__identity">
          <div class="cc-header__title-row">
            <h1 class="cc-header__title">Hoş geldin, {{ displayName }}</h1>
          </div>
          <p class="cc-header__sub">
            {{
              profile?.headline?.trim() ||
              'Yetenek eşleşmelerini, aktif başvurularını ve görüşmelerini tek komuta merkezinden yönet.'
            }}
          </p>
          <div v-if="statusLineItems.length" class="cc-status-line" aria-label="Hesap durumu">
            <template v-for="(item, idx) in statusLineItems" :key="item.key">
              <span v-if="idx > 0" class="cc-status-sep" aria-hidden="true">·</span>
              <router-link
                v-if="item.to"
                :to="item.to"
                class="cc-status-item cc-status-item--link"
                :class="`is-${item.tone}`"
              >
                <i class="cc-status-dot" aria-hidden="true"></i>
                <span>{{ item.label }}</span>
              </router-link>
              <span
                v-else
                class="cc-status-item"
                :class="`is-${item.tone}`"
              >
                <i class="cc-status-dot" aria-hidden="true"></i>
                <span>{{ item.label }}</span>
              </span>
            </template>
          </div>
        </div>

        <div class="cc-header__actions">
          <router-link to="/jobs" class="btn btn--primary">İlanları Keşfet</router-link>
          <router-link to="/profile" class="btn">Profilim</router-link>
        </div>
      </div>

      <form class="cc-search" role="search" @submit.prevent="submitQuickSearch">
        <div ref="scopeTabsRef" class="cc-search__scope" role="group" aria-label="Arama kapsamı">
          <span class="cc-tabs__indicator" :style="scopeIndicatorStyle" aria-hidden="true"></span>
          <button
            type="button"
            class="cc-scope-btn"
            :class="{ 'is-active': quickSearchScope === 'jobs' }"
            :aria-pressed="quickSearchScope === 'jobs'"
            @click="quickSearchScope = 'jobs'"
          >
            İş İlanları
          </button>
          <button
            type="button"
            class="cc-scope-btn"
            :class="{ 'is-active': quickSearchScope === 'academy' }"
            :aria-pressed="quickSearchScope === 'academy'"
            @click="quickSearchScope = 'academy'"
          >
            Akademi
          </button>
        </div>

        <label class="cc-search__input-wrap">
          <svg
            class="cc-search__icon"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            v-model="quickSearchQuery"
            type="search"
            class="cc-search__input"
            :placeholder="
              quickSearchScope === 'academy'
                ? 'Araştırma alanı, burs, laboratuvar veya kurum ara…'
                : 'Pozisyon, şirket, şehir veya yetkinlik ara…'
            "
            :aria-label="quickSearchScope === 'academy' ? 'Akademik fırsat ara' : 'İş ilanı ara'"
          />
        </label>

        <button type="submit" class="btn btn--primary btn--sm cc-search__submit">
          {{ quickSearchScope === 'academy' ? 'Akademide Ara' : 'İlan Ara' }}
        </button>
      </form>
    </header>

    <!-- Loading Skeleton State -->
    <div v-if="loading" class="cc-skeletons" aria-busy="true" aria-label="Panel yükleniyor">
      <div class="cc-kpi-grid">
        <div v-for="n in 4" :key="n" class="skeleton cc-skel-kpi"></div>
      </div>
      <div class="cc-bento">
        <div class="cc-bento__main">
          <div class="skeleton cc-skel-panel"></div>
          <div class="skeleton cc-skel-panel"></div>
        </div>
        <div class="cc-bento__rail">
          <div class="skeleton cc-skel-rail"></div>
          <div class="skeleton cc-skel-rail"></div>
        </div>
      </div>
    </div>

    <!-- Total Failure State -->
    <EmptyState
      v-else-if="failedSourcesCount === totalSourcesCount"
      title="Komuta merkezi verileri yüklenemedi"
      :text="loadError || 'Bağlantıyı kontrol edip tekrar deneyin.'"
    >
      <button type="button" class="btn btn--primary" @click="loadDashboard">Tekrar dene</button>
    </EmptyState>

    <!-- Loaded Content -->
    <template v-else>
      <div v-if="loadError" class="session-banner cc-partial-banner" role="status">
        <span>{{ loadError }}</span>
        <button type="button" class="btn btn--sm btn--ghost" @click="loadDashboard">Tekrar dene</button>
      </div>

      <!-- Compact 4-Card KPI Bento Strip -->
      <section class="cc-kpi-grid" aria-label="Özet göstergeler">
        <router-link to="/profile" class="kpi-card">
          <div class="kpi-card__head">
            <span class="kpi-card__label">Profil Gücü &amp; ATS CV</span>
            <span class="kpi-card__icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <path d="m9 15 2 2 4-4" />
              </svg>
            </span>
          </div>
          <div class="kpi-card__value">%{{ profileReadiness }}</div>
          <div
            class="kpi-progress"
            role="progressbar"
            :aria-valuenow="profileReadiness"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-label="Profil hazırlık yüzdesi"
          >
            <span
              class="kpi-progress__fill"
              :class="profileReadiness >= 80 ? 'is-high' : profileReadiness >= 40 ? 'is-mid' : 'is-low'"
              :style="{ width: `${profileReadiness}%` }"
            ></span>
          </div>
          <p class="kpi-card__meta">
            {{
              missingChecklistCount === 0
                ? 'Tüm adımlar tamam · ATS CV hazır'
                : `${missingChecklistCount} eksik alan · Profili tamamla`
            }}
          </p>
        </router-link>

        <router-link to="/applications" class="kpi-card">
          <div class="kpi-card__head">
            <span class="kpi-card__label">Aktif Başvurular</span>
            <span class="kpi-card__icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <path d="m12 2 9 5-9 5-9-5 9-5Z" />
                <path d="m3 12 9 5 9-5" />
                <path d="m3 17 9 5 9-5" />
              </svg>
            </span>
          </div>
          <div class="kpi-card__value">{{ activeApplicationsCount }}</div>
          <p class="kpi-card__meta">
            {{
              applications.length === 0
                ? 'Henüz başvuru yok · İlanlara göz at'
                : `${applications.length} toplam · ${shortlistedOrInterviewCount} kısa liste / mülakat`
            }}
          </p>
        </router-link>

        <div
          class="kpi-card kpi-card--interactive"
          role="button"
          tabindex="0"
          @click="goToApplications"
          @keydown.enter.prevent="goToApplications"
          @keydown.space.prevent="goToApplications"
        >
          <div class="kpi-card__head">
            <span class="kpi-card__label">Yaklaşan Mülakatlar</span>
            <span class="kpi-card__icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
                <path d="m9 16 2 2 4-4" />
              </svg>
            </span>
          </div>
          <div class="kpi-card__value">{{ upcomingInterviews.length }}</div>
          <div class="kpi-card__foot">
            <template v-if="nextInterview">
              <span class="kpi-card__meta">
                {{ formatSmartDayLabel(nextInterview.interview.startAt) }} ·
                {{ formatTime(nextInterview.interview.startAt) }}
              </span>
              <a
                v-if="isMeetApproved(nextInterview.interview)"
                :href="nextInterview.interview.meetLink"
                target="_blank"
                rel="noopener noreferrer"
                class="kpi-meet-btn"
                @click.stop
              >
                Meet’e Katıl ↗
              </a>
              <span v-else-if="nextInterview.interview.joinStatus === 'pending'" class="kpi-card__badge">
                Onay bekleniyor
              </span>
            </template>
            <span v-else-if="interviewStageCount > 0" class="kpi-card__meta">
              {{ interviewStageCount }} mülakat daveti bekleniyor
            </span>
            <span v-else class="kpi-card__meta">Planlı görüşme bulunmuyor</span>
          </div>
        </div>

        <router-link :to="{ name: 'jobs', query: { scope: 'academy' } }" class="kpi-card">
          <div class="kpi-card__head">
            <span class="kpi-card__label">Akademi &amp; Kayıtlı</span>
            <span class="kpi-card__icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <path d="m19 21-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
              </svg>
            </span>
          </div>
          <div class="kpi-card__value">{{ savedTotalCount }}</div>
          <p class="kpi-card__meta">
            {{ savedJobsList.length }} iş · {{ savedResearchList.length }} akad. kayıtlı ·
            {{ researchApplications.length }} akad. başvuru
          </p>
        </router-link>
      </section>

      <!-- 2-Column Compact Bento Grid -->
      <div class="cc-bento">
        <!-- Main Column (~65%) -->
        <div class="cc-bento__main">
          <!-- 1) Fırsat Radar -->
          <section class="cc-panel" aria-labelledby="radar-heading">
            <div class="cc-panel__head">
              <div class="cc-panel__title-group">
                <h2 id="radar-heading" class="cc-panel__title">Fırsat Radar</h2>
                <div ref="radarTabsRef" class="cc-tabs" role="tablist" aria-label="Fırsat kategorileri">
                  <span class="cc-tabs__indicator" :style="radarIndicatorStyle" aria-hidden="true"></span>
                  <button
                    type="button"
                    role="tab"
                    class="cc-tab"
                    :class="{ 'is-active': activeRadarTab === 'matched' }"
                    :aria-selected="activeRadarTab === 'matched'"
                    @click="activeRadarTab = 'matched'"
                  >
                    Sana Uygun İlanlar
                  </button>
                  <button
                    type="button"
                    role="tab"
                    class="cc-tab"
                    :class="{ 'is-active': activeRadarTab === 'academy' }"
                    :aria-selected="activeRadarTab === 'academy'"
                    @click="activeRadarTab = 'academy'"
                  >
                    Akademik Fırsatlar
                  </button>
                  <button
                    v-if="hasSavedTab"
                    type="button"
                    role="tab"
                    class="cc-tab"
                    :class="{ 'is-active': activeRadarTab === 'saved' }"
                    :aria-selected="activeRadarTab === 'saved'"
                    @click="activeRadarTab = 'saved'"
                  >
                    Kayıtlılar ({{ savedTotalCount }})
                  </button>
                </div>
              </div>
              <router-link :to="radarSeeAllRoute()" class="cc-link">Tümünü gör</router-link>
            </div>

            <!-- Tab 1: Matched Jobs -->
            <template v-if="activeRadarTab === 'matched'">
              <div v-if="matchedRadarJobs.length" class="cc-list">
                <router-link
                  v-for="job in matchedRadarJobs"
                  :key="job.id"
                  :to="{ name: 'job-detail', params: { id: job.id } }"
                  class="radar-row"
                >
                  <div class="radar-row__main">
                    <div class="radar-row__title-line">
                      <span class="radar-row__title">{{ job.title }}</span>
                    </div>
                    <div class="radar-row__meta">
                      <span>{{ job.company || 'Şirket belirtilmedi' }}</span>
                      <span>{{ formatWorkLocation(job) }}</span>
                      <span v-if="job.postedAt">{{ formatRelativeDate(job.postedAt, locale) }}</span>
                    </div>
                    <div v-if="job.skillMatch.total > 0" class="radar-row__skills">
                      <span
                        v-for="skill in job.skillMatch.matched.slice(0, 3)"
                        :key="`m-${skill}`"
                        class="skill-chip skill-chip--match"
                      >
                        <span class="skill-mark" aria-hidden="true">
                          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2.2 6.2 2.5 2.5 5.1-5.4" /></svg>
                        </span>{{ skill }}
                      </span>
                      <span
                        v-for="skill in job.skillMatch.missing.slice(0, 2)"
                        :key="`x-${skill}`"
                        class="skill-chip skill-chip--missing"
                      >
                        <span class="skill-mark skill-mark--missing" aria-hidden="true">
                          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 2.5 9.5 9.5" /><path d="M9.5 2.5 2.5 9.5" /></svg>
                        </span>{{ skill }}
                      </span>
                      <span
                        v-if="job.skillMatch.matched.length > 3 || job.skillMatch.missing.length > 2"
                        class="skill-more"
                        :title="
                          [
                            ...job.skillMatch.matched.slice(3),
                            ...job.skillMatch.missing.slice(2)
                          ].join(', ')
                        "
                      >{{ `+${Math.max(0, job.skillMatch.matched.length - 3) + Math.max(0, job.skillMatch.missing.length - 2)}` }}</span>
                    </div>
                  </div>

                  <div class="radar-row__aside radar-row__aside--stack" title="Bileşik uyum: yetkinlik, metin ve deneyim eşleşmesine dayalı 10 üzerinden skor">
                    <span v-if="(job.match?.score ?? job.skillMatch?.percent) != null" class="job-card__score">
                      <span class="job-card__score-num" :style="scoreNumberStyle(job.match?.score ?? job.skillMatch?.percent)">{{ formatScoreOutOfTen(job.match?.score ?? job.skillMatch?.percent) }}</span><span class="job-card__score-suffix">/10 uyum</span>
                    </span>
                    <span v-else class="small muted">Yetkinlik yok</span>
                    <span v-if="appliedJobIds.has(job.id)" class="radar-applied-inline">
                      <i class="radar-applied-dot" aria-hidden="true"></i>
                      Başvuruldu
                    </span>
                  </div>
                </router-link>
              </div>
              <div v-else class="cc-panel__empty">
                <EmptyState
                  title="Henüz açık iş ilanı bulunamadı"
                  text="Tüm açık ilanları görmek ve arama filtrelerini kullanmak için İlanlar sayfasına geçebilirsin."
                >
                  <router-link to="/jobs" class="btn btn--primary btn--sm">İlanları incele</router-link>
                </EmptyState>
              </div>
            </template>

            <!-- Tab 2: Academic Opportunities -->
            <template v-else-if="activeRadarTab === 'academy'">
              <div v-if="academyRadarItems.length" class="cc-list">
                <router-link
                  v-for="opp in academyRadarItems"
                  :key="opp.id"
                  :to="{ name: 'research-detail', params: { id: opp.id } }"
                  class="radar-row"
                >
                  <div class="radar-row__main">
                    <div class="radar-row__title-line">
                      <span class="radar-row__title">{{ opp.title }}</span>
                      <span v-if="opp.degreeLevel || opp.type" class="radar-tag">
                        {{ opp.degreeLevel || opp.type }}
                      </span>
                    </div>
                    <div class="radar-row__meta">
                      <span>{{ opp.institution?.name || opp.lab?.name || 'Akademik Kurum' }}</span>
                      <span>{{ formatResearchLocation(opp) }}</span>
                      <span v-if="opp.deadline">Son: {{ formatDate(opp.deadline) }}</span>
                    </div>
                    <div
                      v-if="opp.match?.matchedSkills?.length || opp.match?.missingSkills?.length"
                      class="radar-row__skills"
                    >
                      <span
                        v-for="skill in (opp.match.matchedSkills || []).slice(0, 3)"
                        :key="`am-${skill}`"
                        class="skill-chip skill-chip--match"
                      >
                        <span class="skill-mark" aria-hidden="true">
                          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2.2 6.2 2.5 2.5 5.1-5.4" /></svg>
                        </span>{{ skill }}
                      </span>
                      <span
                        v-for="skill in (opp.match.missingSkills || []).slice(0, 2)"
                        :key="`ax-${skill}`"
                        class="skill-chip skill-chip--missing"
                      >
                        <span class="skill-mark skill-mark--missing" aria-hidden="true">
                          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 2.5 9.5 9.5" /><path d="M9.5 2.5 2.5 9.5" /></svg>
                        </span>{{ skill }}
                      </span>
                    </div>
                  </div>

                  <div class="radar-row__aside">
                    <span v-if="opp.match?.score != null" class="job-card__score">
                      <span class="job-card__score-num" :style="scoreNumberStyle(opp.match.score)">{{ formatScoreOutOfTen(opp.match.score) }}</span><span class="job-card__score-suffix">/10 uyum</span>
                    </span>
                    <span v-else class="small muted">{{ opp.field || 'Akademi' }}</span>
                  </div>
                </router-link>
              </div>
              <div v-else class="cc-panel__empty">
                <EmptyState
                  title="Akademik fırsat bulunamadı"
                  text="Burs, laboratuvar ve araştırma kadrolarını Akademi kapsamından keşfedebilirsin."
                >
                  <router-link :to="{ name: 'jobs', query: { scope: 'academy' } }" class="btn btn--primary btn--sm">
                    Akademiyi aç
                  </router-link>
                </EmptyState>
              </div>
            </template>

            <!-- Tab 3: Saved Items -->
            <template v-else>
              <div v-if="savedRadarItems.length" class="cc-list">
                <router-link
                  v-for="item in savedRadarItems"
                  :key="`${item.kind}-${item.id}`"
                  :to="
                    item.kind === 'job'
                      ? { name: 'job-detail', params: { id: item.id } }
                      : { name: 'research-detail', params: { id: item.id } }
                  "
                  class="radar-row"
                >
                  <div class="radar-row__main">
                    <div class="radar-row__title-line">
                      <span class="radar-row__title">
                        {{ item.kind === 'job' ? item.job.title : item.opp.title }}
                      </span>
                      <span class="radar-tag">
                        {{ item.kind === 'job' ? 'İş İlanı' : 'Akademi' }}
                      </span>
                    </div>
                    <div class="radar-row__meta">
                      <template v-if="item.kind === 'job'">
                        <span>{{ item.job.company || 'Şirket' }}</span>
                        <span>{{ formatWorkLocation(item.job) }}</span>
                      </template>
                      <template v-else>
                        <span>{{ item.opp.institution?.name || 'Akademik Kurum' }}</span>
                        <span>{{ formatResearchLocation(item.opp) }}</span>
                      </template>
                    </div>
                    <div
                      v-if="item.kind === 'job' && item.skillMatch.total > 0"
                      class="radar-row__skills"
                    >
                      <span
                        v-for="skill in item.skillMatch.matched.slice(0, 3)"
                        :key="`sm-${skill}`"
                        class="skill-chip skill-chip--match"
                      >
                        <span class="skill-mark" aria-hidden="true">
                          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2.2 6.2 2.5 2.5 5.1-5.4" /></svg>
                        </span>{{ skill }}
                      </span>
                      <span
                        v-for="skill in item.skillMatch.missing.slice(0, 2)"
                        :key="`sx-${skill}`"
                        class="skill-chip skill-chip--missing"
                      >
                        <span class="skill-mark skill-mark--missing" aria-hidden="true">
                          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 2.5 9.5 9.5" /><path d="M9.5 2.5 2.5 9.5" /></svg>
                        </span>{{ skill }}
                      </span>
                    </div>
                  </div>

                  <div class="radar-row__aside">
                    <span v-if="item.kind === 'job' && (item.match?.score ?? item.skillMatch?.percent) != null" class="job-card__score">
                      <span class="job-card__score-num" :style="scoreNumberStyle(item.match?.score ?? item.skillMatch?.percent)">{{ formatScoreOutOfTen(item.match?.score ?? item.skillMatch?.percent) }}</span><span class="job-card__score-suffix">/10 uyum</span>
                    </span>
                    <span v-else-if="item.kind === 'job'" class="small muted">Yetkinlik yok</span>
                    <StatusPill
                      v-else
                      :tone="item.opp.match?.score != null ? 'info' : 'muted'"
                      :label="
                        item.opp.match?.score != null
                          ? `%${Math.round(item.opp.match.score)} uyum`
                          : item.opp.field || 'Kayıtlı'
                      "
                    />
                  </div>
                </router-link>
              </div>
              <div v-else class="cc-panel__empty">
                <EmptyState
                  title="Kayıtlı fırsat bulunmuyor"
                  text="İlgini çeken ilanları veya araştırma fırsatlarını kaydettiğinde burada hızlıca erişebilirsin."
                />
              </div>
            </template>

            <div v-if="activeRadarTotal > 5" class="cc-list-foot">
              <span>İlk 5 / {{ activeRadarTotal }} gösteriliyor</span>
              <router-link :to="radarSeeAllRoute()" class="cc-link">Tümünü gör</router-link>
            </div>
          </section>

          <!-- 2) Aktif Başvuru Hattı -->
          <section class="cc-panel" aria-labelledby="pipeline-heading">
            <div class="cc-panel__head">
              <div class="cc-panel__title-group">
                <h2 id="pipeline-heading" class="cc-panel__title">
                  Aktif Başvuru Hattı
                  <span class="cc-panel__count">({{ applications.length }})</span>
                </h2>
              </div>
              <router-link to="/applications" class="cc-link">Tüm başvurular</router-link>
            </div>

            <div v-if="pipelineApplications.length" class="cc-list">
              <article v-for="app in pipelineApplications" :key="app.id" class="pipeline-row">
                <div class="pipeline-row__info">
                  <router-link :to="applicationJobTarget(app)" class="pipeline-row__title">
                    {{ app.job?.title || 'İlan bulunamadı' }}
                  </router-link>
                  <div class="pipeline-row__meta">
                    <span>{{ app.job?.company || '—' }}</span>
                    <span>{{ app.job?.city || 'Uzaktan' }}</span>
                    <span v-if="app.appliedAt">{{ formatDate(app.appliedAt) }}</span>
                  </div>
                  <p v-if="app.interview?.startAt" class="pipeline-row__note">
                    Mülakat: {{ formatDateTime(app.interview.startAt) }}
                    <template v-if="app.interview.joinStatus === 'pending'"> · Katılım onayı bekleniyor</template>
                    <template v-else-if="app.interview.joinStatus === 'rejected'"> · Katılım onaylanmadı</template>
                  </p>
                  <p v-else-if="app.technicalScore != null" class="pipeline-row__note">
                    Teknik test puanı: <strong>{{ app.technicalScore }}/100</strong>
                  </p>
                </div>

                <div class="pipeline-row__metrics">
                  <span class="pipeline-status" :class="`is-${pipelineStatusTone(app.status)}`">
                    <i class="pipeline-status__dot" aria-hidden="true"></i>
                    <span>{{ pipelineStatusLabel(app.status) }}</span>
                  </span>
                  <div
                    class="match-mini"
                    :style="scoreNumberStyle(app.matchScore)"
                    :title="`Uyum skoru: ${formatScoreOutOfTen(app.matchScore)}/10`"
                  >
                    <div class="match-mini__head">
                      <span>Uyum</span>
                      <strong>
                        <span class="match-mini__num">{{ formatScoreOutOfTen(app.matchScore) }}</span><span class="match-mini__denom">/10</span>
                      </strong>
                    </div>
                    <div class="match-mini__bar" aria-hidden="true">
                      <span
                        class="match-mini__fill"
                        :style="{ width: `${safeScore(app.matchScore)}%` }"
                      ></span>
                    </div>
                  </div>
                </div>

                <div class="pipeline-row__cta">
                  <a
                    v-if="isMeetApproved(app.interview)"
                    :href="app.interview.meetLink"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn--sm btn--success"
                  >
                    Meet mülakatına katıl
                  </a>
                  <router-link
                    v-else-if="isTechnicalTestPending(app)"
                    :to="{ name: 'technical-test', params: { id: app.id } }"
                    class="btn btn--sm btn--primary"
                  >
                    Teknik Test
                  </router-link>
                  <router-link v-else :to="applicationJobTarget(app)" class="btn btn--sm">
                    İlan detayı
                  </router-link>
                </div>
              </article>
            </div>

            <div v-if="applications.length > 5" class="cc-list-foot">
              <span>İlk 5 / {{ applications.length }} gösteriliyor</span>
              <router-link to="/applications" class="cc-link">Tümünü gör</router-link>
            </div>

            <div v-if="!pipelineApplications.length" class="cc-panel__empty">
              <EmptyState
                title="Henüz başvurunuz bulunmuyor"
                text="Yetkinliklerinize uyan açık ilanları inceleyip ilk başvurunuzu saniyeler içinde gönderin."
              >
                <router-link to="/jobs" class="btn btn--primary btn--sm">İlanlara göz at</router-link>
              </EmptyState>
            </div>
          </section>
        </div>

        <!-- Rail Column (~35%) -->
        <aside class="cc-bento__rail" aria-label="Görüşmeler ve profil araçları">
          <!-- 1) Görüşmeler & Son Mesajlar -->
          <section class="cc-panel">
            <div class="cc-panel__head">
              <div class="cc-panel__title-group">
                <h2 class="cc-panel__title">Görüşmeler &amp; Son Mesajlar</h2>
                <StatusPill
                  v-if="unreadMessagesCount > 0"
                  tone="accent"
                  :label="`${unreadMessagesCount} yeni`"
                />
              </div>
              <router-link to="/messages" class="cc-link">Mesajlar</router-link>
            </div>

            <div v-if="upcomingInterviews.length || recentConversations.length" class="cc-rail-body">
              <!-- Upcoming Interviews Sub-block -->
              <div v-if="upcomingInterviews.length" class="cc-interview-stack">
                <div
                  v-for="item in upcomingInterviews.slice(0, 2)"
                  :key="item.applicationId"
                  class="cc-interview-card"
                >
                  <div class="cc-interview-card__head">
                    <span class="cc-interview-card__kicker">Yaklaşan Görüşme</span>
                    <span class="cc-interview-card__time">{{ formatDateTime(item.interview.startAt) }}</span>
                  </div>
                  <strong class="cc-interview-card__title">{{ item.jobTitle }}</strong>
                  <p class="cc-interview-card__sub">{{ item.company }}</p>
                  <div class="cc-interview-card__actions">
                    <a
                      v-if="isMeetApproved(item.interview)"
                      :href="item.interview.meetLink"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn--sm btn--success"
                    >
                      Meet mülakatına katıl
                    </a>
                    <span v-else class="cc-interview-card__pending">
                      {{
                        item.interview.joinStatus === 'rejected'
                          ? 'Katılım onaylanmadı'
                          : 'İşveren onayı bekleniyor'
                      }}
                    </span>
                    <router-link
                      :to="{ name: 'messages', query: { applicationId: item.applicationId } }"
                      class="btn btn--sm btn--ghost"
                    >
                      Mesaj yaz
                    </router-link>
                  </div>
                </div>
              </div>

              <!-- Recent Conversations Sub-block -->
              <div v-if="recentConversations.length" class="cc-conv-list">
                <router-link
                  v-for="conv in recentConversations"
                  :key="conv.id"
                  :to="{ name: 'messages', query: { conversationId: conv.id } }"
                  class="cc-conv-row"
                  :class="{ 'is-unread': conv.unread > 0 }"
                >
                  <div class="cc-conv-row__top">
                    <span class="cc-conv-row__name">
                      <span v-if="conv.unread > 0" class="cc-unread-dot" aria-label="Okunmamış"></span>
                      {{ conversationTitle(conv) }}
                    </span>
                    <span class="cc-conv-row__date">
                      {{ formatConversationDate(conv.lastMessageAt || conv.updatedAt) }}
                    </span>
                  </div>
                  <span v-if="conv.jobTitle" class="cc-conv-row__job">{{ conv.jobTitle }}</span>
                  <p class="cc-conv-row__msg">
                    {{ conv.lastMessage || 'Mesaj geçmişini görüntüle' }}
                  </p>
                </router-link>
              </div>
            </div>

            <div v-else class="cc-panel__empty">
              <EmptyState
                title="Görüşme veya mesaj yok"
                text="Başvurularınız ilerledikçe işveren mesajları ve Meet davetleri burada görünür."
              >
                <router-link to="/messages" class="btn btn--sm">Mesajları aç</router-link>
              </EmptyState>
            </div>
          </section>

          <!-- 2) Profil Hazırlığı & Hızlı Araçlar -->
          <section class="cc-panel">
            <div class="cc-panel__head">
              <div class="cc-panel__title-group">
                <h2 class="cc-panel__title">Profil Hazırlığı &amp; Araçlar</h2>
              </div>
              <span class="cc-count-badge">{{ completedChecklistCount }}/{{ checklistItems.length }}</span>
            </div>

            <div class="cc-rail-body">
              <ul class="cc-checklist" aria-label="Profil kontrol listesi">
                <li v-for="item in checklistItems" :key="item.key">
                  <router-link to="/profile" class="cc-check-item" :class="{ 'is-done': item.done }">
                    <span class="cc-check-item__icon" aria-hidden="true">
                      <svg
                        v-if="item.done"
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.6"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      <span v-else class="cc-check-item__circle"></span>
                    </span>
                    <span class="cc-check-item__label">{{ item.label }}</span>
                    <span v-if="!item.done" class="cc-check-item__hint">{{ item.hint }}</span>
                  </router-link>
                </li>
              </ul>

              <div class="cc-tools-block">
                <span class="cc-tools-label">ATS CV</span>
                <div class="cc-cv-actions">
                  <button
                    type="button"
                    class="btn btn--primary btn--sm"
                    :disabled="Boolean(pdfAction)"
                    @click="handleAtsPdf('download')"
                  >
                    {{ pdfAction === 'download' ? 'Hazırlanıyor…' : 'ATS CV İndir' }}
                  </button>
                  <button
                    type="button"
                    class="btn btn--sm"
                    :disabled="Boolean(pdfAction)"
                    @click="handleAtsPdf('preview')"
                  >
                    {{ pdfAction === 'preview' ? 'Açılıyor…' : 'PDF Önizle' }}
                  </button>
                  <router-link to="/profile" class="btn btn--sm btn--ghost">Düzenle</router-link>
                </div>
              </div>

              <div class="cc-quick-links">
                <router-link :to="{ name: 'profile', query: { panel: 'academic' } }" class="cc-quick-link">
                  <span>Akademik Profili Yönet</span>
                </router-link>
                <router-link :to="{ name: 'research-applications' }" class="cc-quick-link">
                  <span>Akademik Başvurularım ({{ researchApplications.length }})</span>
                </router-link>
              </div>
            </div>

            <div class="cc-jobot-foot">
              <div class="cc-jobot-foot__body">
                <span class="cc-jobot-foot__title">JoBot’a sor</span>
                <span class="cc-jobot-foot__text">{{ jobotHintPrompt }}</span>
              </div>
              <button type="button" class="cc-link" @click="openJobotWithHint">
                JoBot’u aç
              </button>
            </div>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped src="../../styles/candidate-dashboard.css"></style>
