<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import {
  getMeetStatus,
  getMyCompany,
  listConversations,
  listEmployerApplications,
  listEmployerResearch,
  listJobs,
  listMeetInterviews
} from '../../api';
import { apiFetch } from '../../api/client';
import { useAuthStore } from '../../stores/auth';
import { useDateFormat } from '../../composables/useDateFormat';
import { useSlidingIndicator } from '../../composables/useSlidingIndicator';
import EmptyState from '../EmptyState.vue';
import MeetLogo from '../MeetLogo.vue';
import StatusPill from '../StatusPill.vue';

const auth = useAuthStore();
const { formatConversationDate, formatDate, formatSmartDayLabel, formatTime } = useDateFormat();

const loading = ref(true);
const company = ref(null);
const jobs = ref([]);
const applications = ref([]);
const researchOpportunities = ref([]);
const academicApplications = ref([]);
const interviews = ref([]);
const meetStatus = ref({
  configured: false,
  connected: false,
  organizer: null
});
const conversations = ref([]);

const failedSources = ref([]);
const hasAnyData = ref(false);
const activeTriageTab = ref('pending');
const activeListingsTab = ref('jobs');
const triageTabsRef = ref(null);
const listingTabsRef = ref(null);
const { indicatorStyle: triageIndicatorStyle } = useSlidingIndicator(triageTabsRef, activeTriageTab);
const { indicatorStyle: listingIndicatorStyle } = useSlidingIndicator(listingTabsRef, activeListingsTab);
const brokenImages = reactive(new Set());
const searchQuery = ref('');
const searchFocused = ref(false);
const searchContainerRef = ref(null);

function markImageBroken(url) {
  if (url) brokenImages.add(url);
}

function isImageUsable(url) {
  return Boolean(url && !brokenImages.has(url));
}

function initialsOf(name, fallback = 'İ') {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return fallback;
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase('tr-TR');
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toLocaleUpperCase('tr-TR');
}

function clampScore(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function scoreTone(value) {
  const score = clampScore(value);
  if (score >= 75) return 'is-high';
  if (score >= 50) return 'is-mid';
  return 'is-low';
}

function parseTimeMs(value) {
  if (!value) return 0;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

const employerDisplayName = computed(() => {
  const raw = auth.user?.name?.trim();
  if (!raw || raw.toLowerCase() === 'employer' || raw.toLowerCase() === 'candidate') {
    return 'İşveren';
  }
  return raw.split(/\s+/)[0];
});

const hasCustomCompanyName = computed(() => {
  const name = company.value?.name?.trim();
  return Boolean(name && name !== 'Şirketim');
});

const headerTitle = computed(() =>
  hasCustomCompanyName.value ? company.value.name.trim() : `Hoş geldin, ${employerDisplayName.value}`
);

const headerSubtitle = computed(() => {
  if (hasCustomCompanyName.value) {
    if (company.value?.tagline?.trim()) return company.value.tagline.trim();
    const parts = [
      company.value?.industry?.trim(),
      company.value?.city?.trim(),
      `Hoş geldin, ${employerDisplayName.value}`
    ].filter(Boolean);
    return parts.join(' · ');
  }
  return 'Şirket profilinizi tamamlayarak ilanlarınızda kurumsal kimliğinizi öne çıkarın.';
});

const isEmailVerified = computed(() => auth.user?.emailVerified !== false);

const meetBadge = computed(() => {
  if (meetStatus.value?.connected) {
    return {
      text: 'Meet Bağlı',
      tone: 'success',
      title: meetStatus.value.organizer ? `Bağlı hesap: ${meetStatus.value.organizer}` : 'Google Meet bağlı'
    };
  }
  if (meetStatus.value?.configured) {
    return {
      text: 'Meet Bağlı Değil',
      tone: 'muted',
      title: 'Google Meet hesabınızı bağlayın'
    };
  }
  return {
    text: 'Meet Yapılandırılmadı',
    tone: 'warning',
    title: 'Google Meet entegrasyonu yapılandırılmadı'
  };
});

const statusLineItems = computed(() => {
  const items = [];
  if (!isEmailVerified.value) {
    items.push({
      key: 'verify',
      label: 'E-posta doğrulaması bekliyor',
      tone: 'warning',
      to: '/verify-email',
      title: 'E-posta adresinizi doğrulayın'
    });
  }
  if (!meetStatus.value?.connected) {
    items.push({
      key: 'meet',
      label: meetBadge.value.text,
      tone: 'warning',
      to: '/meet',
      title: meetBadge.value.title
    });
  }
  if (company.value && typeof company.value.completeness === 'number' && company.value.completeness < 100) {
    items.push({
      key: 'profile',
      label: `Profil %${company.value.completeness}`,
      tone: 'muted',
      to: '/employer/profile',
      title: 'Şirket profilinizi tamamlayın'
    });
  }
  return items;
});

const currentUserId = computed(() => auth.user?.id ?? auth.user?.sub ?? '');

const ownJobs = computed(() =>
  jobs.value.filter((job) => Boolean(currentUserId.value) && job.employerId === currentUserId.value)
);

const openOwnJobs = computed(() => ownJobs.value.filter((job) => job.status === 'open'));

const openResearchOpportunities = computed(() =>
  researchOpportunities.value.filter((opp) => (opp.status || 'open') === 'open')
);

const PENDING_STATUSES = new Set(['applied', 'submitted', 'reviewing']);
const SHORTLIST_STATUSES = new Set(['shortlisted', 'interview']);

const unreviewedApplications = computed(() =>
  applications.value.filter((app) => PENDING_STATUSES.has(app.status))
);

const appliedOnlyCount = computed(
  () => applications.value.filter((app) => app.status === 'applied' || app.status === 'submitted').length
);

const shortlistedAndInterview = computed(() =>
  applications.value.filter((app) => SHORTLIST_STATUSES.has(app.status))
);

const interviewStageCount = computed(
  () => applications.value.filter((app) => app.status === 'interview').length
);

const shortlistOnlyCount = computed(
  () => applications.value.filter((app) => app.status === 'shortlisted').length
);

const topMatchApplications = computed(() =>
  applications.value
    .filter((app) => app.status !== 'rejected' && app.status !== 'withdrawn')
    .slice()
    .sort((a, b) => {
      const scoreDiff = clampScore(b.matchScore) - clampScore(a.matchScore);
      if (scoreDiff !== 0) return scoreDiff;
      return parseTimeMs(b.appliedAt) - parseTimeMs(a.appliedAt);
    })
);

const pendingTriageRows = computed(() =>
  unreviewedApplications.value
    .slice()
    .sort((a, b) => {
      const scoreDiff = clampScore(b.matchScore) - clampScore(a.matchScore);
      if (scoreDiff !== 0) return scoreDiff;
      return parseTimeMs(b.appliedAt) - parseTimeMs(a.appliedAt);
    })
);

const shortlistTriageRows = computed(() =>
  shortlistedAndInterview.value
    .slice()
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'interview' ? -1 : 1;
      const scoreDiff = clampScore(b.matchScore) - clampScore(a.matchScore);
      if (scoreDiff !== 0) return scoreDiff;
      return parseTimeMs(b.appliedAt) - parseTimeMs(a.appliedAt);
    })
);

const triageTabs = computed(() => [
  { key: 'pending', label: 'Bekleyenler', count: pendingTriageRows.value.length },
  { key: 'top_match', label: 'En Yüksek Uyum', count: topMatchApplications.value.length },
  { key: 'shortlist', label: 'Kısa Liste & Mülakat', count: shortlistTriageRows.value.length }
]);

const activeTriageTotal = computed(() => {
  if (activeTriageTab.value === 'top_match') return topMatchApplications.value.length;
  if (activeTriageTab.value === 'shortlist') return shortlistTriageRows.value.length;
  return pendingTriageRows.value.length;
});

const displayedTriageRows = computed(() => {
  if (activeTriageTab.value === 'top_match') return topMatchApplications.value.slice(0, 5);
  if (activeTriageTab.value === 'shortlist') return shortlistTriageRows.value.slice(0, 5);
  return pendingTriageRows.value.slice(0, 5);
});

const triageEmptyCopy = computed(() => {
  if (activeTriageTab.value === 'shortlist') {
    return {
      title: 'Kısa liste veya mülakat adayı yok',
      text: 'Aday başvurularını inceleyip kısa listeye aldığınızda burada öncelikli olarak görünecek.'
    };
  }
  if (activeTriageTab.value === 'top_match') {
    return {
      title: 'Aktif başvuru bulunmuyor',
      text: 'İlanlarınıza yeni başvurular geldikçe uyum skoruna göre sıralanmış adaylar burada listelenecek.'
    };
  }
  return {
    title: 'İncelenmeyi bekleyen başvuru yok',
    text: applications.value.length
      ? 'Tüm yeni başvurular incelendi. Diğer sekmelerden aktif havuzu takip edebilirsiniz.'
      : 'İlanlarınıza yeni başvuru geldiğinde öncelikli aday kuyruğunda görünecek.'
  };
});

const applicationsById = computed(() => {
  const map = new Map();
  for (const app of applications.value) {
    if (app?.id) map.set(app.id, app);
  }
  return map;
});

const applicationsFailed = computed(() => failedSources.value.includes('başvurular'));

const jobApplicantStatsMap = computed(() => {
  const map = new Map();
  for (const app of applications.value) {
    if (!app?.jobId) continue;
    const current = map.get(app.jobId) || { total: 0, unreviewed: 0, shortlisted: 0 };
    current.total += 1;
    if (PENDING_STATUSES.has(app.status)) current.unreviewed += 1;
    if (SHORTLIST_STATUSES.has(app.status)) current.shortlisted += 1;
    map.set(app.jobId, current);
  }
  return map;
});

function jobApplicantStats(job) {
  const derived = jobApplicantStatsMap.value.get(job.id);
  if (derived) return derived;
  if (applicationsFailed.value) {
    return { total: Number(job.applicantCount ?? 0), unreviewed: 0, shortlisted: 0 };
  }
  return { total: 0, unreviewed: 0, shortlisted: 0 };
}

const academicApplicantCountMap = computed(() => {
  const map = new Map();
  for (const row of academicApplications.value) {
    if (!row?.opportunityId) continue;
    map.set(row.opportunityId, (map.get(row.opportunityId) || 0) + 1);
  }
  return map;
});

const sortedOwnJobs = computed(() =>
  ownJobs.value
    .slice()
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
      const countDiff = jobApplicantStats(b).unreviewed - jobApplicantStats(a).unreviewed;
      if (countDiff !== 0) return countDiff;
      return parseTimeMs(b.postedAt) - parseTimeMs(a.postedAt);
    })
    .slice(0, 5)
);

const sortedResearchOpportunities = computed(() =>
  researchOpportunities.value
    .slice()
    .sort((a, b) => {
      const aStatus = a.status || 'open';
      const bStatus = b.status || 'open';
      if (aStatus !== bStatus) return aStatus === 'open' ? -1 : 1;
      return parseTimeMs(b.createdAt) - parseTimeMs(a.createdAt);
    })
    .slice(0, 5)
);

const listingTabs = computed(() => [
  { key: 'jobs', label: 'İş İlanları', count: ownJobs.value.length },
  { key: 'academy', label: 'Akademik İlanlar', count: researchOpportunities.value.length }
]);

const upcomingInterviews = computed(() => {
  const cutoff = Date.now() - 30 * 60 * 1000;
  return interviews.value
    .filter((item) => item.status !== 'cancelled' && parseTimeMs(item.startAt) >= cutoff)
    .slice()
    .sort((a, b) => parseTimeMs(a.startAt) - parseTimeMs(b.startAt));
});

const normalizedSearchQuery = computed(() =>
  searchQuery.value.trim().toLocaleLowerCase('tr-TR')
);

const showSearchDropdown = computed(
  () => searchFocused.value && normalizedSearchQuery.value.length > 0
);

const unifiedSearchResults = computed(() => {
  const needle = normalizedSearchQuery.value;
  if (!needle) {
    return { applications: [], jobs: [], interviews: [], total: 0 };
  }

  const matchedApps = applications.value
    .filter((app) => {
      const hay = [
        app?.candidateName,
        app?.candidateEmail,
        app?.jobTitle,
        app?.status
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('tr-TR');
      return hay.includes(needle);
    })
    .slice(0, 3);

  const matchedJobs = ownJobs.value
    .filter((job) => {
      const hay = [
        job?.title,
        job?.city,
        job?.department,
        job?.employmentType,
        job?.status
      ]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('tr-TR');
      return hay.includes(needle);
    })
    .slice(0, 3);

  const matchedInterviews = upcomingInterviews.value
    .map((item) => {
      const linked = item.applicationId ? applicationsById.value.get(item.applicationId) : null;
      const candidateLabel =
        linked?.candidateName ||
        linked?.candidateEmail ||
        item.attendees?.[0] ||
        item.title ||
        'Aday Görüşmesi';
      const jobLabel = linked?.jobTitle || (linked ? '' : item.title) || 'Google Meet Mülakatı';
      return {
        ...item,
        linkedApplication: linked,
        candidateLabel,
        jobLabel
      };
    })
    .filter((item) => {
      const hay = [item.candidateLabel, item.jobLabel, item.title]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('tr-TR');
      return hay.includes(needle);
    })
    .slice(0, 2);

  return {
    applications: matchedApps,
    jobs: matchedJobs,
    interviews: matchedInterviews,
    total: matchedApps.length + matchedJobs.length + matchedInterviews.length
  };
});

function closeSearch() {
  searchFocused.value = false;
}

function clearSearch() {
  searchQuery.value = '';
}

function handleDocumentClick(event) {
  if (!searchContainerRef.value) return;
  if (!searchContainerRef.value.contains(event.target)) {
    searchFocused.value = false;
  }
}

const displayedInterviews = computed(() =>
  upcomingInterviews.value.slice(0, 4).map((item) => {
    const linked = item.applicationId ? applicationsById.value.get(item.applicationId) : null;
    const candidateLabel =
      linked?.candidateName ||
      linked?.candidateEmail ||
      item.attendees?.[0] ||
      item.title ||
      'Aday Görüşmesi';
    const jobLabel = linked?.jobTitle || (linked ? '' : item.title) || 'Google Meet Mülakatı';
    return {
      ...item,
      linkedApplication: linked,
      candidateLabel,
      jobLabel
    };
  })
);

const sortedConversations = computed(() =>
  conversations.value
    .slice()
    .sort(
      (a, b) =>
        parseTimeMs(b.lastMessageAt || b.updatedAt) - parseTimeMs(a.lastMessageAt || a.updatedAt)
    )
);

const recentConversations = computed(() => sortedConversations.value.slice(0, 3));

const unreadMessagesCount = computed(() =>
  conversations.value.reduce((sum, conv) => sum + Number(conv.unread || 0), 0)
);

const partialErrorMessage = computed(() => {
  if (!failedSources.value.length) return '';
  return `Bazı bölümler yüklenemedi (${failedSources.value.join(', ')}). Diğer veriler güncel.`;
});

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

function formatEmploymentSegment(raw) {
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

function formatJobMetaTokens(job) {
  const rawCity = String(job?.city ?? '').trim();
  const address = String(job?.workplaceAddress ?? '').trim();
  const rawEmp = String(job?.employmentType ?? '').trim();
  const cityParts = rawCity
    .split('·')
    .map((part) => part.trim())
    .filter(Boolean);
  const employmentParts = rawEmp
    .split('·')
    .map((part) => formatEmploymentSegment(part))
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

  return parts.length ? parts : ['Uzaktan'];
}

function formatResearchLocation(opp) {
  if (opp?.remote) return 'Uzaktan';
  return [opp?.city, opp?.country].filter(Boolean).join(', ') || 'Konum belirtilmedi';
}

const EXTRA_STATUS_META = {
  submitted: { label: 'Gönderildi', tone: 'muted' },
  offer: { label: 'Teklif', tone: 'success' }
};

function statusPillProps(status) {
  const extra = EXTRA_STATUS_META[status];
  if (extra) return { status, label: extra.label, tone: extra.tone };
  return { status: status || 'applied' };
}

async function loadCockpit() {
  loading.value = true;
  failedSources.value = [];
  hasAnyData.value = false;

  if (!currentUserId.value && auth.isAuthenticated) {
    await auth.refreshMe().catch(() => null);
  }

  const canAccessAcademic = Boolean(auth.user?.isAcademic);
  const jobsPromise = listJobs({ includeClosed: '1' });
  const companyPromise = getMyCompany();
  const applicationsPromise = listEmployerApplications();
  const researchPromise = canAccessAcademic ? listEmployerResearch() : Promise.resolve([]);
  const academicAppsPromise = canAccessAcademic
    ? apiFetch('/research/employer/applications')
    : Promise.resolve([]);
  const interviewsPromise = listMeetInterviews();
  const meetStatusPromise = getMeetStatus();
  const conversationsPromise = listConversations();

  const results = await Promise.allSettled([
    jobsPromise,
    companyPromise,
    applicationsPromise,
    researchPromise,
    academicAppsPromise,
    interviewsPromise,
    meetStatusPromise,
    conversationsPromise
  ]);

  const labels = [
    'ilanlar',
    'şirket profili',
    'başvurular',
    'akademik ilanlar',
    'akademik başvurular',
    'mülakatlar',
    'Meet durumu',
    'mesajlar'
  ];

  const failed = [];
  let fulfilledCount = 0;

  results.forEach((res, idx) => {
    if (res.status === 'fulfilled') {
      fulfilledCount += 1;
    } else {
      failed.push(labels[idx]);
    }
  });

  if (results[0].status === 'fulfilled') jobs.value = Array.isArray(results[0].value) ? results[0].value : [];
  else jobs.value = [];

  if (results[1].status === 'fulfilled') company.value = results[1].value || null;
  else company.value = null;

  if (results[2].status === 'fulfilled') {
    applications.value = Array.isArray(results[2].value) ? results[2].value : [];
  } else {
    applications.value = [];
  }

  if (results[3].status === 'fulfilled') {
    researchOpportunities.value = Array.isArray(results[3].value) ? results[3].value : [];
  } else {
    researchOpportunities.value = [];
  }

  if (results[4].status === 'fulfilled') {
    academicApplications.value = Array.isArray(results[4].value) ? results[4].value : [];
  } else {
    academicApplications.value = [];
  }

  if (results[5].status === 'fulfilled') {
    interviews.value = Array.isArray(results[5].value) ? results[5].value : [];
  } else {
    interviews.value = [];
  }

  if (results[6].status === 'fulfilled' && results[6].value) {
    meetStatus.value = results[6].value;
  } else {
    meetStatus.value = { configured: false, connected: false, organizer: null };
  }

  if (results[7].status === 'fulfilled') {
    conversations.value = Array.isArray(results[7].value) ? results[7].value : [];
  } else {
    conversations.value = [];
  }

  failedSources.value = failed;
  hasAnyData.value = fulfilledCount > 0;
  loading.value = false;
}

onMounted(() => {
  void loadCockpit();
  document.addEventListener('click', handleDocumentClick);
});

onBeforeUnmount(() => {
  document.removeEventListener('click', handleDocumentClick);
});
</script>

<template>
  <div class="page employer-cockpit">
    <!-- Skeleton State -->
    <template v-if="loading">
      <div class="cockpit-skeleton">
        <div class="cockpit-skeleton__header skeleton"></div>
        <div class="cockpit-kpis">
          <div v-for="idx in 4" :key="idx" class="cockpit-skeleton__kpi skeleton"></div>
        </div>
        <div class="cockpit-grid">
          <div class="cockpit-main">
            <div class="cockpit-skeleton__panel skeleton"></div>
            <div class="cockpit-skeleton__panel skeleton"></div>
          </div>
          <div class="cockpit-rail">
            <div class="cockpit-skeleton__rail skeleton"></div>
            <div class="cockpit-skeleton__rail skeleton"></div>
          </div>
        </div>
      </div>
    </template>

    <!-- Full Error Fallback -->
    <EmptyState
      v-else-if="!hasAnyData"
      title="İşveren paneli verileri yüklenemedi."
      text="Bağlantınızı kontrol edip kokpit verilerini yeniden yüklemeyi deneyin."
    >
      <button type="button" class="btn btn--primary" @click="loadCockpit">Tekrar dene</button>
    </EmptyState>

    <!-- Loaded Cockpit -->
    <template v-else>
      <!-- Partial Error Banner -->
      <div v-if="partialErrorMessage" class="cockpit-banner" role="status">
        <div class="cockpit-banner__copy">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>{{ partialErrorMessage }}</span>
        </div>
        <button type="button" class="btn btn--sm btn--ghost" @click="loadCockpit">Tekrar dene</button>
      </div>

      <!-- Compact Command Header -->
      <header class="cmd-header">
        <div class="cmd-header__top">
          <div class="cmd-header__identity">
            <router-link to="/employer/profile" class="cmd-avatar" aria-label="Şirket profili">
              <img
                v-if="isImageUsable(company?.logoUrl)"
                :src="company.logoUrl"
                :alt="headerTitle"
                @error="markImageBroken(company?.logoUrl)"
              />
              <span v-else class="cmd-avatar__icon" aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="4" y="2" width="16" height="20" rx="2" />
                  <path d="M9 22v-4h6v4" />
                  <path d="M8 6h.01" />
                  <path d="M16 6h.01" />
                  <path d="M8 10h.01" />
                  <path d="M16 10h.01" />
                  <path d="M8 14h.01" />
                  <path d="M16 14h.01" />
                </svg>
              </span>
            </router-link>

            <div class="cmd-header__copy">
              <div class="cmd-header__title-row">
                <h1 class="cmd-header__title">{{ headerTitle }}</h1>
              </div>
              <p class="cmd-header__sub">{{ headerSubtitle }}</p>
              <div v-if="statusLineItems.length" class="cmd-status-line" aria-label="Hesap durumu">
                <template v-for="(item, idx) in statusLineItems" :key="item.key">
                  <span v-if="idx > 0" class="cmd-status-sep" aria-hidden="true">·</span>
                  <router-link
                    :to="item.to"
                    class="cmd-status-item"
                    :class="`is-${item.tone}`"
                    :title="item.title"
                  >
                    <i class="cmd-status-dot" aria-hidden="true"></i>
                    <span>{{ item.label }}</span>
                  </router-link>
                </template>
              </div>
            </div>
          </div>

          <div class="cmd-header__actions">
            <router-link to="/jobs/new" class="btn btn--primary btn--sm">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 5v14" />
                <path d="M5 12h14" />
              </svg>
              <span>Yeni İlan Aç</span>
            </router-link>
            <router-link to="/employer/applications" class="btn btn--sm">
              <span>Başvurular</span>
              <span v-if="unreviewedApplications.length" class="btn-count">{{ unreviewedApplications.length }}</span>
            </router-link>
            <router-link to="/meet" class="btn btn--sm">
              Mülakatlar
            </router-link>
          </div>
        </div>

        <div ref="searchContainerRef" class="cmd-search-wrap">
          <div class="cmd-search" role="search">
            <svg
              class="cmd-search__icon"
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
              v-model="searchQuery"
              type="search"
              class="cmd-search__input"
              placeholder="Aday, ilan veya mülakat ara…"
              aria-label="Aday, ilan veya mülakat ara"
              :aria-expanded="showSearchDropdown"
              @focus="searchFocused = true"
              @keydown.esc="closeSearch"
            />
            <button
              v-if="searchQuery"
              type="button"
              class="cmd-search__clear"
              aria-label="Aramayı temizle"
              @click="clearSearch"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>

          <div
            v-if="showSearchDropdown"
            class="cmd-search-dropdown"
            role="listbox"
            aria-label="Arama sonuçları"
          >
            <template v-if="unifiedSearchResults.total > 0">
              <div v-if="unifiedSearchResults.applications.length" class="cmd-search-group">
                <div class="cmd-search-group__label">Başvurular</div>
                <router-link
                  v-for="app in unifiedSearchResults.applications"
                  :key="`sr-app-${app.id}`"
                  :to="{ name: 'applicant-detail', params: { jobId: app.jobId, applicationId: app.id } }"
                  class="cmd-search-item"
                  @click="closeSearch"
                >
                  <div class="cmd-search-item__main">
                    <strong class="cmd-search-item__title">{{ app.candidateName || app.candidateEmail || 'Aday' }}</strong>
                    <span class="cmd-search-item__meta">{{ app.jobTitle || 'İlan' }}</span>
                  </div>
                  <StatusPill v-bind="statusPillProps(app.status)" />
                </router-link>
              </div>

              <div v-if="unifiedSearchResults.jobs.length" class="cmd-search-group">
                <div class="cmd-search-group__label">İlanlarım</div>
                <router-link
                  v-for="job in unifiedSearchResults.jobs"
                  :key="`sr-job-${job.id}`"
                  :to="{ name: 'employer-job-detail', params: { id: job.id } }"
                  class="cmd-search-item"
                  @click="closeSearch"
                >
                  <div class="cmd-search-item__main">
                    <strong class="cmd-search-item__title">{{ job.title }}</strong>
                    <span class="cmd-search-item__meta">{{ formatJobMetaTokens(job).join(' · ') }}</span>
                  </div>
                  <StatusPill :status="job.status" />
                </router-link>
              </div>

              <div v-if="unifiedSearchResults.interviews.length" class="cmd-search-group">
                <div class="cmd-search-group__label">Mülakatlar</div>
                <router-link
                  v-for="item in unifiedSearchResults.interviews"
                  :key="`sr-meet-${item.id}`"
                  :to="
                    item.linkedApplication
                      ? {
                          name: 'applicant-detail',
                          params: {
                            jobId: item.linkedApplication.jobId,
                            applicationId: item.linkedApplication.id
                          }
                        }
                      : '/meet'
                  "
                  class="cmd-search-item"
                  @click="closeSearch"
                >
                  <div class="cmd-search-item__main">
                    <strong class="cmd-search-item__title">{{ item.candidateLabel }}</strong>
                    <span class="cmd-search-item__meta">{{ item.jobLabel }}</span>
                  </div>
                  <span class="cmd-search-item__time">
                    {{ formatSmartDayLabel(item.startAt) }} · {{ formatTime(item.startAt) }}
                  </span>
                </router-link>
              </div>
            </template>

            <div v-else class="cmd-search-empty">
              “{{ searchQuery.trim() }}” ile eşleşen başvuru, ilan veya mülakat bulunamadı.
            </div>
          </div>
        </div>
      </header>

      <!-- Compact 4-Card KPI Bento Strip -->
      <section class="cockpit-kpis" aria-label="İşe alım özet metrikleri">
        <router-link to="/employer/jobs" class="kpi-card">
          <div class="kpi-card__head">
            <span class="kpi-card__label">Açık İlanlar</span>
            <span class="kpi-card__icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="7" width="18" height="13" rx="2" />
                <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
              </svg>
            </span>
          </div>
          <div class="kpi-card__metric">
            <strong>{{ openOwnJobs.length }}</strong>
            <span>/ {{ ownJobs.length }}</span>
          </div>
          <p class="kpi-card__sub">
            {{ researchOpportunities.length }} akademik ilan ({{ openResearchOpportunities.length }} açık)
          </p>
        </router-link>

        <router-link to="/employer/applications" class="kpi-card">
          <div class="kpi-card__head">
            <span class="kpi-card__label">İncelenmeyi Bekleyen</span>
            <span class="kpi-card__icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
                <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
              </svg>
            </span>
          </div>
          <div class="kpi-card__metric">
            <strong>{{ unreviewedApplications.length }}</strong>
            <span>/ {{ applications.length }}</span>
          </div>
          <p class="kpi-card__sub">
            {{ appliedOnlyCount }} yeni başvuru<template v-if="academicApplications.length"> · +{{ academicApplications.length }} akademik</template>
          </p>
        </router-link>

        <router-link to="/employer/applications" class="kpi-card">
          <div class="kpi-card__head">
            <span class="kpi-card__label">Mülakat & Kısa Liste</span>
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
          <div class="kpi-card__metric">
            <strong>{{ shortlistedAndInterview.length }}</strong>
            <span>aday</span>
          </div>
          <p class="kpi-card__sub">
            {{ interviewStageCount }} mülakat · {{ shortlistOnlyCount }} kısa liste
          </p>
        </router-link>

        <div class="kpi-card kpi-card--split">
          <router-link to="/messages" class="kpi-card__stretch" aria-label="Mesajlara git"></router-link>
          <div class="kpi-card__head">
            <span class="kpi-card__label">Mesajlar / Takvim</span>
            <span class="kpi-card__icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </span>
          </div>
          <div class="kpi-card__metric">
            <strong>{{ conversations.length }}</strong>
            <span>sohbet</span>
          </div>
          <p class="kpi-card__sub">
            <template v-if="unreadMessagesCount">{{ unreadMessagesCount }} okunmamış · </template>{{ upcomingInterviews.length }} yaklaşan görüşme
          </p>
        </div>
      </section>

      <!-- 2-Column Compact Bento Grid -->
      <div class="cockpit-grid">
        <!-- Main Column (~65%) -->
        <div class="cockpit-main">
          <!-- 1) Öncelikli Aday Kuyruğu -->
          <section class="bento-card">
            <div class="bento-card__head">
              <div class="bento-card__title-group">
                <h2 class="bento-card__title">Öncelikli Aday Kuyruğu</h2>
                <span class="bento-card__hint">Uyum skoruna göre hızlı aday değerlendirme</span>
              </div>
              <router-link to="/employer/applications" class="bento-link">
                Tüm başvurular
              </router-link>
            </div>

            <div ref="triageTabsRef" class="seg-tabs" role="tablist" aria-label="Aday kuyruğu filtreleri">
              <span class="seg-tabs__indicator" :style="triageIndicatorStyle" aria-hidden="true"></span>
              <button
                v-for="tab in triageTabs"
                :key="tab.key"
                type="button"
                role="tab"
                :aria-selected="activeTriageTab === tab.key"
                class="seg-tab"
                :class="{ 'is-active': activeTriageTab === tab.key }"
                @click="activeTriageTab = tab.key"
              >
                <span>{{ tab.label }}</span>
                <span class="seg-tab__count">({{ tab.count }})</span>
              </button>
            </div>

            <div v-if="displayedTriageRows.length" class="triage-list">
              <router-link
                v-for="app in displayedTriageRows"
                :key="app.id"
                :to="{ name: 'applicant-detail', params: { jobId: app.jobId, applicationId: app.id } }"
                class="triage-row"
              >
                <div class="triage-row__person">
                  <span class="avatar-chip" aria-hidden="true">
                    <img
                      v-if="isImageUsable(app.candidatePhotoUrl)"
                      :src="app.candidatePhotoUrl"
                      alt=""
                      @error="markImageBroken(app.candidatePhotoUrl)"
                    />
                    <span v-else>{{ initialsOf(app.candidateName || app.candidateEmail, 'A') }}</span>
                  </span>
                  <div class="triage-row__info">
                    <strong class="triage-row__name">
                      {{ app.candidateName || app.candidateEmail || 'Aday' }}
                    </strong>
                    <span class="triage-row__meta">
                      <span class="triage-row__job">{{ app.jobTitle || 'İlan' }}</span>
                      <span>·</span>
                      <span>{{ formatSmartDayLabel(app.appliedAt) }}</span>
                      <template v-if="app.technicalScore !== null && app.technicalScore !== undefined">
                        <span>·</span>
                        <span class="triage-row__tech">Test %{{ clampScore(app.technicalScore) }}</span>
                      </template>
                    </span>
                  </div>
                </div>

                <div class="triage-row__score" aria-label="Uyum skoru">
                  <div class="score-inline">
                    <span class="score-inline__value">%{{ clampScore(app.matchScore) }}</span>
                    <span class="score-inline__label">uyum</span>
                  </div>
                  <div class="score-track">
                    <span
                      class="score-track__fill"
                      :class="scoreTone(app.matchScore)"
                      :style="{ width: `${clampScore(app.matchScore)}%` }"
                    ></span>
                  </div>
                </div>

                <div class="triage-row__aside">
                  <StatusPill v-bind="statusPillProps(app.status)" />
                  <span class="row-arrow" aria-hidden="true">→</span>
                </div>
              </router-link>

              <div v-if="activeTriageTotal > 5" class="bento-list-foot">
                <span>İlk 5 / {{ activeTriageTotal }} gösteriliyor</span>
                <router-link to="/employer/applications" class="bento-link">Tümünü gör</router-link>
              </div>
            </div>

            <EmptyState
              v-else
              class="bento-empty"
              :title="triageEmptyCopy.title"
              :text="triageEmptyCopy.text"
            >
              <router-link
                :to="applications.length ? '/employer/applications' : '/jobs/new'"
                class="btn btn--sm btn--primary"
              >
                {{ applications.length ? 'Başvuru havuzuna git' : 'İlk ilanı aç' }}
              </router-link>
            </EmptyState>
          </section>

          <!-- 2) Aktif İlanlar & Akademi Özeti -->
          <section class="bento-card">
            <div class="bento-card__head">
              <div class="bento-card__title-group">
                <h2 class="bento-card__title">Aktif İlanlar & Akademi Özeti</h2>
                <span class="bento-card__hint">İlan bazlı gerçek başvuru yoğunluğu ve hızlı yönetim</span>
              </div>
              <router-link to="/employer/jobs" class="bento-link">
                Tümünü yönet
              </router-link>
            </div>

            <div ref="listingTabsRef" class="seg-tabs" role="tablist" aria-label="İlan türü seçimi">
              <span class="seg-tabs__indicator" :style="listingIndicatorStyle" aria-hidden="true"></span>
              <button
                v-for="tab in listingTabs"
                :key="tab.key"
                type="button"
                role="tab"
                :aria-selected="activeListingsTab === tab.key"
                class="seg-tab"
                :class="{ 'is-active': activeListingsTab === tab.key }"
                @click="activeListingsTab = tab.key"
              >
                <span>{{ tab.label }}</span>
                <span class="seg-tab__count">({{ tab.count }})</span>
              </button>
            </div>

            <template v-if="activeListingsTab === 'jobs'">
              <div v-if="sortedOwnJobs.length" class="listing-rows">
                <div
                  v-for="job in sortedOwnJobs"
                  :key="job.id"
                  class="listing-row"
                >
                  <div class="listing-row__main">
                    <router-link
                      :to="{ name: 'employer-job-detail', params: { id: job.id } }"
                      class="listing-row__title"
                    >
                      {{ job.title }}
                    </router-link>
                    <div class="listing-row__meta">
                      <span v-for="(token, idx) in formatJobMetaTokens(job)" :key="`${job.id}-meta-${idx}`">
                        <template v-if="idx > 0">· </template>{{ token }}
                      </span>
                      <span>· {{ formatSmartDayLabel(job.postedAt) }}</span>
                    </div>
                  </div>

                  <div class="listing-row__stats">
                    <span class="listing-stat">
                      <strong>{{ jobApplicantStats(job).total }}</strong> başvuru
                    </span>
                    <template v-if="jobApplicantStats(job).unreviewed > 0">
                      <span class="listing-sep" aria-hidden="true">·</span>
                      <span class="listing-stat is-accent">
                        {{ jobApplicantStats(job).unreviewed }} yeni
                      </span>
                    </template>
                    <span class="listing-sep" aria-hidden="true">·</span>
                    <span
                      class="listing-stat listing-stat--status"
                      :class="(job.status || 'open') === 'open' ? 'is-open' : 'is-closed'"
                    >
                      <i class="listing-dot" aria-hidden="true"></i>
                      <span>{{ (job.status || 'open') === 'open' ? 'Açık' : 'Kapalı' }}</span>
                    </span>
                  </div>

                  <div class="listing-row__actions">
                    <div class="listing-action-group" role="group" aria-label="İlan işlemleri">
                      <router-link
                        :to="{ name: 'employer-job-detail', params: { id: job.id } }"
                        class="listing-action-btn"
                      >
                        Adaylar
                      </router-link>
                      <router-link
                        :to="{ name: 'job-edit', params: { id: job.id } }"
                        class="listing-action-btn"
                      >
                        Düzenle
                      </router-link>
                    </div>
                  </div>
                </div>

                <div v-if="ownJobs.length > 5" class="bento-list-foot">
                  <span>İlk 5 / {{ ownJobs.length }} gösteriliyor</span>
                  <router-link to="/employer/jobs" class="bento-link">Tümünü yönet</router-link>
                </div>
              </div>

              <EmptyState
                v-else
                class="bento-empty"
                title="Henüz iş ilanı yayınlamadınız"
                text="Pozisyon açarak adayları uyum skoruna göre otomatik sıralayın."
              >
                <router-link to="/jobs/new" class="btn btn--sm btn--primary">Yeni ilan aç</router-link>
              </EmptyState>
            </template>

            <template v-else>
              <div v-if="sortedResearchOpportunities.length" class="listing-rows">
                <div
                  v-for="opp in sortedResearchOpportunities"
                  :key="opp.id"
                  class="listing-row"
                >
                  <div class="listing-row__main">
                    <router-link
                      :to="{ name: 'research-detail', params: { id: opp.id } }"
                      class="listing-row__title"
                    >
                      {{ opp.title }}
                    </router-link>
                    <div class="listing-row__meta">
                      <span v-if="opp.type">{{ opp.type }}</span>
                      <span v-if="opp.field">· {{ opp.field }}</span>
                      <span>· {{ formatResearchLocation(opp) }}</span>
                      <span v-if="opp.deadline">· Son: {{ formatDate(opp.deadline) }}</span>
                    </div>
                  </div>

                  <div class="listing-row__stats">
                    <span class="listing-stat">
                      <strong>{{ academicApplicantCountMap.get(opp.id) || 0 }}</strong> başvuru
                    </span>
                    <span class="listing-sep" aria-hidden="true">·</span>
                    <span
                      class="listing-stat listing-stat--status"
                      :class="opp.verified ? 'is-open' : 'is-closed'"
                    >
                      <i class="listing-dot" aria-hidden="true"></i>
                      <span>{{ opp.verified ? 'Onaylı' : 'İncelemede' }}</span>
                    </span>
                    <span class="listing-sep" aria-hidden="true">·</span>
                    <span
                      class="listing-stat listing-stat--status"
                      :class="(opp.status || 'open') === 'open' ? 'is-open' : 'is-closed'"
                    >
                      <i class="listing-dot" aria-hidden="true"></i>
                      <span>{{ (opp.status || 'open') === 'open' ? 'Açık' : 'Kapalı' }}</span>
                    </span>
                  </div>

                  <div class="listing-row__actions">
                    <div class="listing-action-group" role="group" aria-label="Akademik ilan işlemleri">
                      <router-link
                        :to="{ name: 'research-detail', params: { id: opp.id } }"
                        class="listing-action-btn"
                      >
                        İlanı gör
                      </router-link>
                      <router-link
                        to="/employer/jobs"
                        class="listing-action-btn"
                      >
                        Başvurular
                      </router-link>
                    </div>
                  </div>
                </div>

                <div v-if="researchOpportunities.length > 5" class="bento-list-foot">
                  <span>İlk 5 / {{ researchOpportunities.length }} gösteriliyor</span>
                  <router-link to="/employer/jobs" class="bento-link">Tümünü yönet</router-link>
                </div>
              </div>

              <EmptyState
                v-else
                class="bento-empty"
                title="Akademik ilanlar yalnızca Akademik Hesaplar tarafından açılır"
                text="İşveren hesabınızla normal iş ilanları yayınlayabilir ve aday başvurularını yönetebilirsiniz."
              >
                <router-link to="/jobs/new" class="btn btn--sm btn--primary">
                  Yeni ilan aç
                </router-link>
              </EmptyState>
            </template>
          </section>
        </div>

        <!-- Rail Column (~35%) -->
        <aside class="cockpit-rail">
          <!-- 1) Yaklaşan Meet Mülakatları -->
          <section class="bento-card bento-card--rail">
            <div class="bento-card__head">
              <div class="rail-title-brand">
                <MeetLogo :size="18" />
                <h2 class="bento-card__title">Yaklaşan Meet Mülakatları</h2>
              </div>
              <router-link to="/meet" class="bento-link">Takvim</router-link>
            </div>

            <div v-if="!meetStatus.connected" class="meet-connect-box">
              <p class="meet-connect-box__text">
                {{
                  meetStatus.configured
                    ? 'Tek tıkla mülakat linki üretmek ve takvim eşitlemek için Google Meet hesabınızı bağlayın.'
                    : 'Google Meet entegrasyonunu tamamlamak için Mülakatlar sayfasına gidin.'
                }}
              </p>
              <router-link to="/meet" class="btn btn--primary btn--sm btn--block">
                Google Meet’i Bağla
              </router-link>
            </div>

            <div v-if="displayedInterviews.length" class="meet-list">
              <article
                v-for="item in displayedInterviews"
                :key="item.id"
                class="meet-item"
              >
                <div class="meet-item__top">
                  <span class="meet-time-chip">
                    {{ formatSmartDayLabel(item.startAt) }} · {{ formatTime(item.startAt) }}
                  </span>
                  <router-link
                    v-if="item.linkedApplication"
                    :to="{
                      name: 'applicant-detail',
                      params: {
                        jobId: item.linkedApplication.jobId,
                        applicationId: item.linkedApplication.id
                      }
                    }"
                    class="meet-item__detail-link"
                  >
                    Aday karnesi
                  </router-link>
                </div>

                <strong class="meet-item__candidate">{{ item.candidateLabel }}</strong>
                <p class="meet-item__job">{{ item.jobLabel }}</p>

                <div class="meet-item__actions">
                  <a
                    v-if="item.meetLink"
                    :href="item.meetLink"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn--sm btn--primary"
                  >
                    Meet’e Katıl
                  </a>
                  <a
                    v-else-if="item.htmlLink"
                    :href="item.htmlLink"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn--sm"
                  >
                    Takvimde Aç
                  </a>
                  <router-link to="/meet" class="btn btn--sm btn--ghost">
                    Detay
                  </router-link>
                </div>
              </article>
            </div>

            <EmptyState
              v-else-if="meetStatus.connected"
              class="bento-empty bento-empty--compact"
              title="Yaklaşan mülakat yok"
              text="Aday karnesinden veya takvimden yeni Google Meet mülakatı planlayabilirsiniz."
            >
              <router-link to="/meet" class="btn btn--sm">Mülakat Planla</router-link>
            </EmptyState>
          </section>

          <!-- 2) Son Mesajlar -->
          <section class="bento-card bento-card--rail">
            <div class="bento-card__head">
              <div class="rail-title-brand">
                <h2 class="bento-card__title">Son Mesajlar</h2>
                <span v-if="unreadMessagesCount" class="count-pill count-pill--accent">
                  {{ unreadMessagesCount }} okunmamış
                </span>
              </div>
              <router-link to="/messages" class="bento-link">Mesajlar</router-link>
            </div>

            <div v-if="recentConversations.length" class="msg-list">
              <router-link
                v-for="conv in recentConversations"
                :key="conv.id"
                :to="{ name: 'messages', query: { conversationId: conv.id } }"
                class="msg-row"
                :class="{ 'is-unread': Number(conv.unread || 0) > 0 }"
              >
                <span class="avatar-chip avatar-chip--sm" aria-hidden="true">
                  <img
                    v-if="isImageUsable(conv.candidatePhotoUrl)"
                    :src="conv.candidatePhotoUrl"
                    alt=""
                    @error="markImageBroken(conv.candidatePhotoUrl)"
                  />
                  <span v-else>{{ initialsOf(conv.candidateName || conv.candidateEmail, 'A') }}</span>
                </span>
                <div class="msg-row__body">
                  <div class="msg-row__top">
                    <strong class="msg-row__name">
                      {{ conv.candidateName || conv.candidateEmail || 'Aday' }}
                    </strong>
                    <span class="msg-row__time">
                      {{ formatConversationDate(conv.lastMessageAt || conv.updatedAt) }}
                    </span>
                  </div>
                  <span v-if="conv.jobTitle" class="msg-row__job">{{ conv.jobTitle }}</span>
                  <p class="msg-row__preview">{{ conv.lastMessage || 'Mesaj içeriği yok' }}</p>
                </div>
                <span v-if="Number(conv.unread || 0) > 0" class="msg-row__unread">
                  {{ conv.unread }}
                </span>
              </router-link>
            </div>

            <EmptyState
              v-else
              class="bento-empty bento-empty--compact"
              title="Henüz mesajlaşma yok"
              text="Başvurular üzerinden adaylarla doğrudan sohbet başlatabilirsiniz."
            >
              <router-link to="/messages" class="btn btn--sm">Mesajları aç</router-link>
            </EmptyState>
          </section>

          <!-- 3) Hızlı İşlemler -->
          <section class="bento-card bento-card--rail">
            <div class="bento-card__head">
              <h2 class="bento-card__title">Hızlı İşlemler</h2>
            </div>

            <div class="quick-actions__list">
              <router-link to="/employer/profile" class="quick-link">
                <div class="quick-link__copy">
                  <strong>Şirket Profili</strong>
                  <span>
                    {{
                      company && typeof company.completeness === 'number'
                        ? `Doluluk %${company.completeness} · Marka ve adresler`
                        : 'Logo, hakkımızda ve şube adresleri'
                    }}
                  </span>
                </div>
                <span class="row-arrow" aria-hidden="true">→</span>
              </router-link>

              <router-link to="/employer/jobs" class="quick-link">
                <div class="quick-link__copy">
                  <strong>Akademik Başvurular</strong>
                  <span>
                    {{
                      academicApplications.length
                        ? `${academicApplications.length} akademik aday başvurusu`
                        : 'Araştırma başvurularını incele'
                    }}
                  </span>
                </div>
                <span class="row-arrow" aria-hidden="true">→</span>
              </router-link>
            </div>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped src="../../styles/employer-dashboard.css"></style>
