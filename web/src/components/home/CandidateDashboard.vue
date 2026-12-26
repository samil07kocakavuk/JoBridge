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
import StatusPill from '../StatusPill.vue';
import EmptyState from '../EmptyState.vue';

const auth = useAuthStore();
const router = useRouter();
const { locale } = useLocale();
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

function skillMatchTone(skillMatch) {
  if (!skillMatch || skillMatch.percent === null) return 'muted';
  if (skillMatch.percent >= 70) return 'success';
  if (skillMatch.percent >= 40) return 'info';
  return 'muted';
}

function skillMatchLabel(skillMatch) {
  if (!skillMatch || !skillMatch.total) return 'Yetkinlik yok';
  if (skillMatch.percent === null) return `${skillMatch.total} yetkinlik`;
  return `${skillMatch.matched.length}/${skillMatch.total} (%${skillMatch.percent})`;
}

function safeScore(raw) {
  return Math.max(0, Math.min(100, Math.round(Number(raw) || 0)));
}

function scoreBarTone(raw) {
  const score = safeScore(raw);
  if (score >= 75) return 'is-high';
  if (score >= 45) return 'is-mid';
  return 'is-low';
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
            <div class="cc-header__pills">
              <StatusPill
                :status="isSeekingJob ? 'active' : 'passive'"
                :label="isSeekingJob ? 'İş arıyor' : 'Pasif mod'"
              />
              <StatusPill
                v-if="headerStatusBadge"
                :tone="headerStatusBadge.tone"
                :label="headerStatusBadge.label"
              />
              <StatusPill
                :tone="profileReadiness >= 80 ? 'success' : profileReadiness >= 40 ? 'info' : 'warning'"
                :label="`Profil %${profileReadiness}`"
              />
            </div>
          </div>
          <p class="cc-header__sub">
            {{
              profile?.headline?.trim() ||
              'Yetenek eşleşmelerini, aktif başvurularını ve görüşmelerini tek komuta merkezinden yönet.'
            }}
          </p>
        </div>

        <div class="cc-header__actions">
          <router-link to="/jobs" class="btn btn--primary">İlanları Keşfet</router-link>
          <router-link to="/profile" class="btn">Profilim</router-link>
        </div>
      </div>

      <form class="cc-search" role="search" @submit.prevent="submitQuickSearch">
        <div class="cc-search__scope" role="group" aria-label="Arama kapsamı">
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
            <span class="kpi-card__arrow" aria-hidden="true">→</span>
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
            <span class="kpi-card__arrow" aria-hidden="true">→</span>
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
            <span class="kpi-card__arrow" aria-hidden="true">→</span>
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
            <span class="kpi-card__arrow" aria-hidden="true">→</span>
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
                <div class="cc-tabs" role="tablist" aria-label="Fırsat kategorileri">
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
              <router-link :to="radarSeeAllRoute()" class="cc-link">Tümünü gör →</router-link>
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
                      <span v-if="appliedJobIds.has(job.id)" class="radar-tag radar-tag--applied">
                        Başvuruldu
                      </span>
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
                        ✓ {{ skill }}
                      </span>
                      <span
                        v-for="skill in job.skillMatch.missing.slice(0, 2)"
                        :key="`x-${skill}`"
                        class="skill-chip skill-chip--missing"
                      >
                        + {{ skill }}
                      </span>
                      <span
                        v-if="job.skillMatch.matched.length > 3 || job.skillMatch.missing.length > 2"
                        class="skill-chip skill-chip--more"
                      >
                        +{{
                          Math.max(0, job.skillMatch.matched.length - 3) +
                          Math.max(0, job.skillMatch.missing.length - 2)
                        }}
                      </span>
                    </div>
                  </div>

                  <div class="radar-row__aside">
                    <StatusPill
                      :tone="skillMatchTone(job.skillMatch)"
                      :label="skillMatchLabel(job.skillMatch)"
                    />
                    <span class="radar-row__go" aria-hidden="true">→</span>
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
                        ✓ {{ skill }}
                      </span>
                      <span
                        v-for="skill in (opp.match.missingSkills || []).slice(0, 2)"
                        :key="`ax-${skill}`"
                        class="skill-chip skill-chip--missing"
                      >
                        + {{ skill }}
                      </span>
                    </div>
                  </div>

                  <div class="radar-row__aside">
                    <StatusPill
                      :tone="opp.match?.score != null ? (opp.match.score >= 70 ? 'success' : 'info') : 'muted'"
                      :label="
                        opp.match?.score != null
                          ? `%${Math.round(opp.match.score)} uyum`
                          : opp.field || 'Akademi'
                      "
                    />
                    <span class="radar-row__go" aria-hidden="true">→</span>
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
                        ✓ {{ skill }}
                      </span>
                      <span
                        v-for="skill in item.skillMatch.missing.slice(0, 2)"
                        :key="`sx-${skill}`"
                        class="skill-chip skill-chip--missing"
                      >
                        + {{ skill }}
                      </span>
                    </div>
                  </div>

                  <div class="radar-row__aside">
                    <StatusPill
                      v-if="item.kind === 'job'"
                      :tone="skillMatchTone(item.skillMatch)"
                      :label="skillMatchLabel(item.skillMatch)"
                    />
                    <StatusPill
                      v-else
                      :tone="item.opp.match?.score != null ? 'info' : 'muted'"
                      :label="
                        item.opp.match?.score != null
                          ? `%${Math.round(item.opp.match.score)} uyum`
                          : item.opp.field || 'Kayıtlı'
                      "
                    />
                    <span class="radar-row__go" aria-hidden="true">→</span>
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
              <router-link :to="radarSeeAllRoute()" class="cc-link">Tümünü gör →</router-link>
            </div>
          </section>

          <!-- 2) Aktif Başvuru Hattı -->
          <section class="cc-panel" aria-labelledby="pipeline-heading">
            <div class="cc-panel__head">
              <div class="cc-panel__title-group">
                <h2 id="pipeline-heading" class="cc-panel__title">Aktif Başvuru Hattı</h2>
                <span class="cc-count-badge">{{ applications.length }}</span>
              </div>
              <router-link to="/applications" class="cc-link">Tüm başvurular →</router-link>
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
                  <StatusPill :status="app.status" />
                  <div class="match-mini" :title="`Uyum skoru: %${safeScore(app.matchScore)}`">
                    <div class="match-mini__head">
                      <span>Uyum</span>
                      <strong>%{{ safeScore(app.matchScore) }}</strong>
                    </div>
                    <div class="match-mini__bar" aria-hidden="true">
                      <span
                        class="match-mini__fill"
                        :class="scoreBarTone(app.matchScore)"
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
              <router-link to="/applications" class="cc-link">Tümünü gör →</router-link>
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
              <router-link to="/messages" class="cc-link">Mesajlar →</router-link>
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
                  <span aria-hidden="true">→</span>
                </router-link>
                <router-link :to="{ name: 'research-applications' }" class="cc-quick-link">
                  <span>Akademik Başvurularım ({{ researchApplications.length }})</span>
                  <span aria-hidden="true">→</span>
                </router-link>
              </div>

              <div class="cc-jobot-hint">
                <div class="cc-jobot-hint__head">
                  <span class="cc-jobot-hint__badge">JoBot İpucu</span>
                  <button type="button" class="cc-jobot-hint__btn" @click="openJobotWithHint">
                    JoBot’u Aç ↗
                  </button>
                </div>
                <p class="cc-jobot-hint__text">“{{ jobotHintPrompt }}”</p>
              </div>
            </div>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.cand-cc {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
  color: var(--ink);
  font-family: var(--sans);
}

.page.cand-cc {
  padding-bottom: 112px;
}

/* Command Header */
.cc-header {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
  border-radius: var(--radius-surface);
  border: 1px solid var(--line);
  background: var(--hero-panel-bg);
  box-shadow: var(--shadow-xs);
}

.cc-header__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.cc-header__identity {
  min-width: 0;
  flex: 1;
}

.cc-header__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 12px;
}

.cc-header__title {
  margin: 0;
  font-family: var(--display);
  font-size: clamp(1.35rem, 2.2vw, 1.75rem);
  font-weight: 800;
  letter-spacing: -0.025em;
  line-height: 1.15;
  color: var(--ink);
}

.cc-header__pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-variant-numeric: tabular-nums;
}

.cc-header__sub {
  margin: 6px 0 0;
  font-size: 0.88rem;
  color: var(--ink-2);
  max-width: 68ch;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cc-header__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

/* Quick Search Bar */
.cc-search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px;
  border-radius: var(--radius-control);
  border: 1px solid var(--line-strong);
  background: var(--surface);
  box-shadow: var(--shadow-xs);
  transition: border-color 160ms var(--ease), box-shadow 160ms var(--ease);
}

.cc-search:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.cc-search__scope {
  display: inline-flex;
  padding: 2px;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  border: 1px solid var(--line);
  flex-shrink: 0;
}

.cc-scope-btn {
  padding: 5px 10px;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--muted);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background 140ms var(--ease), color 140ms var(--ease);
}

.cc-scope-btn.is-active {
  background: var(--surface);
  color: var(--ink);
  box-shadow: var(--shadow-xs);
}

.cc-search__input-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 8px;
}

.cc-search__icon {
  color: var(--muted);
  flex-shrink: 0;
}

.cc-search__input {
  width: 100%;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font-size: 0.88rem;
  padding: 6px 0;
}

.cc-search__input:focus {
  outline: none;
}

.cc-search__input::placeholder {
  color: var(--muted);
}

.cc-search__submit {
  flex-shrink: 0;
}

.cc-partial-banner {
  margin: 0;
}

/* KPI Strip */
.cc-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.kpi-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border-radius: var(--radius-surface);
  border: 1px solid var(--line);
  background: var(--surface);
  box-shadow: var(--shadow-xs);
  color: inherit;
  text-decoration: none;
  min-width: 0;
  transition: border-color 160ms var(--ease), box-shadow 160ms var(--ease), transform 160ms var(--ease);
}

.kpi-card--interactive {
  cursor: pointer;
}

@media (hover: hover) {
  .kpi-card:hover {
    border-color: var(--accent-border);
    box-shadow: var(--shadow-sm);
    transform: translateY(-1px);
  }
}

.kpi-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.kpi-card__label {
  font-size: 0.76rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted);
}

.kpi-card__arrow {
  color: var(--subtle);
  font-size: 0.82rem;
  transition: transform 150ms var(--ease), color 150ms var(--ease);
}

.kpi-card:hover .kpi-card__arrow {
  color: var(--accent);
  transform: translateX(2px);
}

.kpi-card__value {
  font-family: var(--display);
  font-size: 1.65rem;
  font-weight: 800;
  line-height: 1.1;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.kpi-progress {
  width: 100%;
  height: 5px;
  border-radius: var(--radius-pill);
  background: var(--surface-2);
  overflow: hidden;
}

.kpi-progress__fill {
  display: block;
  height: 100%;
  border-radius: var(--radius-pill);
  transition: width 260ms var(--ease);
}

.kpi-progress__fill.is-high {
  background: var(--success);
}

.kpi-progress__fill.is-mid {
  background: var(--accent);
}

.kpi-progress__fill.is-low {
  background: var(--warning);
}

.kpi-card__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.kpi-card__meta {
  margin: 0;
  font-size: 0.78rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
}

.kpi-card__badge {
  padding: 2px 7px;
  border-radius: var(--radius-xs);
  background: var(--warning-soft);
  color: var(--warning);
  font-size: 0.72rem;
  font-weight: 600;
}

.kpi-meet-btn {
  display: inline-flex;
  align-items: center;
  padding: 3px 8px;
  border-radius: var(--radius-xs);
  background: var(--success-soft);
  border: 1px solid color-mix(in srgb, var(--success) 28%, transparent);
  color: var(--success);
  font-size: 0.74rem;
  font-weight: 700;
  text-decoration: none;
  white-space: nowrap;
  transition: background 150ms var(--ease), color 150ms var(--ease);
}

@media (hover: hover) {
  .kpi-meet-btn:hover {
    background: var(--success);
    color: var(--accent-ink);
  }
}

/* 2-Column Compact Bento Grid */
.cc-bento {
  display: grid;
  grid-template-columns: minmax(0, 1.85fr) minmax(300px, 1fr);
  gap: 18px;
  align-items: start;
}

.cc-bento__main,
.cc-bento__rail {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}

/* Panels */
.cc-panel {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-surface);
  box-shadow: var(--shadow-xs);
  overflow: hidden;
  min-width: 0;
}

.cc-panel__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
  padding: 13px 16px;
  border-bottom: 1px solid var(--line);
}

.cc-panel__title-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.cc-panel__title {
  margin: 0;
  font-family: var(--display);
  font-size: 0.98rem;
  font-weight: 700;
  color: var(--ink);
}

.cc-count-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--surface-2);
  border: 1px solid var(--line);
  font-family: var(--mono);
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--ink-2);
  font-variant-numeric: tabular-nums;
}

.cc-link {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--accent);
  white-space: nowrap;
  text-decoration: none;
}

@media (hover: hover) {
  .cc-link:hover {
    color: var(--accent-hover);
    text-decoration: underline;
  }
}

.cc-panel__empty {
  padding: 14px 16px;
}

.cc-panel__empty :deep(.empty) {
  padding: 24px 16px;
  box-shadow: none;
  border-style: dashed;
}

.cc-list-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 16px;
  border-top: 1px solid var(--line);
  background: var(--surface-2);
  font-size: 0.76rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

/* Segmented Tabs */
.cc-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 2px;
  padding: 3px;
  border-radius: var(--radius-control-sm);
  background: var(--surface-2);
  border: 1px solid var(--line);
}

.cc-tab {
  padding: 4px 10px;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--muted);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  transition: background 140ms var(--ease), color 140ms var(--ease);
}

.cc-tab.is-active {
  background: var(--surface);
  color: var(--ink);
  box-shadow: var(--shadow-xs);
}

/* Fırsat Radar Rows */
.cc-list {
  display: flex;
  flex-direction: column;
}

.radar-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line);
  text-decoration: none;
  color: inherit;
  min-width: 0;
  transition: background 140ms var(--ease);
}

.radar-row:last-child {
  border-bottom: 0;
}

@media (hover: hover) {
  .radar-row:hover {
    background: var(--surface-2);
  }
}

.radar-row__main {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.radar-row__title-line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.radar-row__title {
  font-size: 0.92rem;
  font-weight: 700;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

.radar-tag {
  padding: 1px 7px;
  border-radius: var(--radius-xs);
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: 0.7rem;
  font-weight: 600;
  white-space: nowrap;
}

.radar-tag--applied {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent);
}

.radar-row__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  font-size: 0.78rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.radar-row__meta span:not(:last-child)::after {
  content: '·';
  margin-left: 10px;
  color: var(--subtle);
}

.radar-row__skills {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 2px;
}

.skill-chip {
  display: inline-flex;
  align-items: center;
  padding: 2px 7px;
  border-radius: var(--radius-xs);
  font-size: 0.72rem;
  font-weight: 600;
  line-height: 1.3;
}

.skill-chip--match {
  background: var(--success-soft);
  color: var(--success);
  border: 1px solid color-mix(in srgb, var(--success) 24%, transparent);
}

.skill-chip--missing {
  background: var(--warning-soft);
  color: var(--warning);
  border: 1px solid color-mix(in srgb, var(--warning) 24%, transparent);
}

.skill-chip--more {
  background: var(--surface-2);
  color: var(--muted);
  border: 1px solid var(--line);
  font-variant-numeric: tabular-nums;
}

.radar-row__aside {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.radar-row__go {
  color: var(--subtle);
  font-size: 0.88rem;
  transition: transform 150ms var(--ease), color 150ms var(--ease);
}

.radar-row:hover .radar-row__go {
  color: var(--accent);
  transform: translateX(2px);
}

/* Aktif Başvuru Hattı */
.pipeline-row {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(150px, 0.9fr) auto;
  gap: 14px;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line);
  transition: background 140ms var(--ease);
}

.pipeline-row:last-child {
  border-bottom: 0;
}

@media (hover: hover) {
  .pipeline-row:hover {
    background: color-mix(in srgb, var(--surface-2) 60%, transparent);
  }
}

.pipeline-row__info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.pipeline-row__title {
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--ink);
  text-decoration: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (hover: hover) {
  .pipeline-row__title:hover {
    color: var(--accent);
  }
}

.pipeline-row__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  font-size: 0.78rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.pipeline-row__meta span:not(:last-child)::after {
  content: '·';
  margin-left: 10px;
  color: var(--subtle);
}

.pipeline-row__note {
  margin: 2px 0 0;
  font-size: 0.75rem;
  color: var(--ink-2);
  font-variant-numeric: tabular-nums;
}

.pipeline-row__metrics {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.match-mini {
  flex: 1;
  min-width: 78px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-variant-numeric: tabular-nums;
}

.match-mini__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 0.72rem;
  color: var(--muted);
}

.match-mini__head strong {
  color: var(--ink);
  font-family: var(--mono);
  font-weight: 700;
}

.match-mini__bar {
  height: 5px;
  border-radius: var(--radius-pill);
  background: var(--surface-2);
  overflow: hidden;
}

.match-mini__fill {
  display: block;
  height: 100%;
  border-radius: var(--radius-pill);
}

.match-mini__fill.is-high {
  background: var(--success);
}

.match-mini__fill.is-mid {
  background: var(--accent);
}

.match-mini__fill.is-low {
  background: var(--warning);
}

.pipeline-row__cta {
  display: flex;
  justify-content: flex-end;
  flex-shrink: 0;
}

/* Rail Body & Cards */
.cc-rail-body {
  padding: 12px 14px 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cc-interview-stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cc-interview-card {
  padding: 11px 12px;
  border-radius: var(--radius-control);
  border: 1px solid color-mix(in srgb, var(--success) 26%, var(--line));
  background: var(--success-soft);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.cc-interview-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 0.72rem;
  font-variant-numeric: tabular-nums;
}

.cc-interview-card__kicker {
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--success);
}

.cc-interview-card__time {
  font-family: var(--mono);
  font-weight: 600;
  color: var(--ink-2);
}

.cc-interview-card__title {
  font-size: 0.88rem;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cc-interview-card__sub {
  margin: 0;
  font-size: 0.76rem;
  color: var(--ink-2);
}

.cc-interview-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
}

.cc-interview-card__pending {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--warning);
}

.cc-conv-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cc-conv-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 10px;
  border-radius: var(--radius-control-sm);
  border: 1px solid var(--line);
  background: var(--surface);
  text-decoration: none;
  color: inherit;
  min-width: 0;
  transition: background 140ms var(--ease), border-color 140ms var(--ease);
}

.cc-conv-row.is-unread {
  background: var(--accent-soft);
  border-color: var(--accent-border);
}

@media (hover: hover) {
  .cc-conv-row:hover {
    background: var(--surface-2);
    border-color: var(--line-strong);
  }
}

.cc-conv-row__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.cc-conv-row__name {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--ink);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cc-unread-dot {
  width: 7px;
  height: 7px;
  border-radius: var(--radius-pill);
  background: var(--accent);
  flex-shrink: 0;
}

.cc-conv-row__date {
  font-size: 0.72rem;
  color: var(--muted);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.cc-conv-row__job {
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--ink-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cc-conv-row__msg {
  margin: 0;
  font-size: 0.78rem;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Checklist & Quick Tools */
.cc-checklist {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.cc-check-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 9px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink);
  text-decoration: none;
  font-size: 0.82rem;
  font-variant-numeric: tabular-nums;
  transition: background 140ms var(--ease), border-color 140ms var(--ease);
}

.cc-check-item.is-done {
  background: var(--surface-2);
  color: var(--ink-2);
}

@media (hover: hover) {
  .cc-check-item:hover {
    border-color: var(--accent-border);
    background: var(--surface-2);
  }
}

.cc-check-item__icon {
  width: 18px;
  height: 18px;
  border-radius: var(--radius-pill);
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  color: var(--success);
}

.cc-check-item__circle {
  width: 12px;
  height: 12px;
  border-radius: var(--radius-pill);
  border: 1.5px solid var(--subtle);
}

.cc-check-item__label {
  flex: 1;
  min-width: 0;
  font-weight: 500;
}

.cc-check-item__hint {
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--accent);
}

.cc-tools-block {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding-top: 8px;
  border-top: 1px solid var(--line);
}

.cc-tools-label {
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--muted);
}

.cc-cv-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.cc-quick-links {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cc-quick-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--ink);
  font-size: 0.8rem;
  font-weight: 600;
  text-decoration: none;
  font-variant-numeric: tabular-nums;
  transition: border-color 140ms var(--ease), color 140ms var(--ease);
}

@media (hover: hover) {
  .cc-quick-link:hover {
    border-color: var(--accent-border);
    color: var(--accent);
  }
}

.cc-jobot-hint {
  padding: 10px 12px;
  border-radius: var(--radius-control);
  border: 1px solid var(--rail-highlight-border);
  background: var(--rail-highlight-bg);
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.cc-jobot-hint__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.cc-jobot-hint__badge {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--accent);
}

.cc-jobot-hint__btn {
  border: 0;
  padding: 2px 7px;
  border-radius: var(--radius-xs);
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 140ms var(--ease), color 140ms var(--ease);
}

@media (hover: hover) {
  .cc-jobot-hint__btn:hover {
    background: var(--accent);
    color: var(--accent-ink);
  }
}

.cc-jobot-hint__text {
  margin: 0;
  font-size: 0.79rem;
  color: var(--ink-2);
  line-height: 1.45;
}

/* Skeletons */
.cc-skeletons {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.cc-skel-kpi {
  height: 112px;
  border-radius: var(--radius-surface);
}

.cc-skel-panel {
  height: 280px;
  border-radius: var(--radius-surface);
}

.cc-skel-rail {
  height: 240px;
  border-radius: var(--radius-surface);
}

/* Responsive Breakpoints */
@media (max-width: 1024px) {
  .page.cand-cc {
    padding-bottom: 112px;
  }

  .cc-kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .cc-bento {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 900px) {
  .page.cand-cc {
    padding-bottom: 112px;
  }
}

@media (max-width: 720px) {
  .page.cand-cc {
    padding-bottom: 112px;
  }

  .cc-header {
    padding: 14px;
  }

  .cc-header__top {
    flex-direction: column;
  }

  .cc-header__sub {
    white-space: normal;
  }

  .cc-search {
    flex-wrap: wrap;
  }

  .cc-search__input-wrap {
    flex: 1 1 200px;
  }

  .cc-search__submit {
    width: 100%;
  }

  .pipeline-row {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .pipeline-row__cta {
    justify-content: flex-start;
  }

  .radar-row {
    flex-direction: column;
    align-items: flex-start;
  }

  .radar-row__aside {
    width: 100%;
    justify-content: space-between;
  }
}

@media (max-width: 520px) {
  .cc-kpi-grid {
    grid-template-columns: 1fr;
  }
}
</style>
