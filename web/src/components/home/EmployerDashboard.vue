<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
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
const brokenImages = reactive(new Set());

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

const companyAvatarLabel = computed(() =>
  initialsOf(hasCustomCompanyName.value ? company.value?.name : employerDisplayName.value, 'Ş')
);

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

  const jobsPromise = listJobs({ includeClosed: '1' });
  const companyPromise = getMyCompany();
  const applicationsPromise = listEmployerApplications();
  const researchPromise = listEmployerResearch();
  const academicAppsPromise = apiFetch('/research/employer/applications');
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

onMounted(loadCockpit);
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
        <div class="cmd-header__identity">
          <router-link to="/employer/profile" class="cmd-avatar" aria-label="Şirket profili">
            <img
              v-if="isImageUsable(company?.logoUrl)"
              :src="company.logoUrl"
              :alt="headerTitle"
              @error="markImageBroken(company?.logoUrl)"
            />
            <span v-else>{{ companyAvatarLabel }}</span>
          </router-link>

          <div class="cmd-header__copy">
            <div class="cmd-header__title-row">
              <h1 class="cmd-header__title">{{ headerTitle }}</h1>
              <div class="cmd-header__badges">
                <span
                  v-if="isEmailVerified"
                  class="cockpit-badge cockpit-badge--success"
                >
                  <i class="cockpit-badge__dot" aria-hidden="true"></i>
                  Doğrulanmış Hesap
                </span>
                <router-link
                  v-else
                  to="/verify-email"
                  class="cockpit-badge cockpit-badge--warning"
                >
                  <i class="cockpit-badge__dot" aria-hidden="true"></i>
                  E-posta doğrulaması bekliyor
                </router-link>

                <router-link
                  to="/meet"
                  class="cockpit-badge"
                  :class="`cockpit-badge--${meetBadge.tone}`"
                  :title="meetBadge.title"
                >
                  <i class="cockpit-badge__dot" aria-hidden="true"></i>
                  {{ meetBadge.text }}
                </router-link>

                <router-link
                  v-if="company && typeof company.completeness === 'number' && company.completeness < 100"
                  to="/employer/profile"
                  class="cockpit-badge cockpit-badge--accent"
                >
                  Profil %{{ company.completeness }}
                </router-link>
              </div>
            </div>
            <p class="cmd-header__sub">{{ headerSubtitle }}</p>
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
          <router-link to="/employer/research/new" class="btn btn--sm">
            Akademik İlan
          </router-link>
          <router-link to="/employer/applications" class="btn btn--sm">
            <span>Başvurular</span>
            <span v-if="unreviewedApplications.length" class="btn-count">{{ unreviewedApplications.length }}</span>
          </router-link>
          <router-link to="/meet" class="btn btn--sm">
            Mülakatlar
          </router-link>
        </div>
      </header>

      <!-- Compact 4-Card KPI Bento Strip -->
      <section class="cockpit-kpis" aria-label="İşe alım özet metrikleri">
        <router-link to="/employer/jobs" class="kpi-card">
          <div class="kpi-card__head">
            <span class="kpi-card__label">Açık İlanlar</span>
            <span class="kpi-card__icon kpi-card__icon--accent" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="2" y="7" width="20" height="14" rx="2" />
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
            <span class="kpi-card__icon kpi-card__icon--warning" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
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
            <span class="kpi-card__icon kpi-card__icon--success" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                <polyline points="22 4 12 14.01 9 11.01" />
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
            <span class="kpi-card__icon kpi-card__icon--info" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </span>
          </div>
          <div class="kpi-card__metric">
            <strong>{{ conversations.length }}</strong>
            <span>sohbet</span>
          </div>
          <div class="kpi-card__foot">
            <span class="kpi-card__sub">
              <template v-if="unreadMessagesCount">{{ unreadMessagesCount }} okunmamış · </template>{{ upcomingInterviews.length }} yaklaşan görüşme
            </span>
            <router-link to="/meet" class="kpi-card__sublink">
              Takvim →
            </router-link>
          </div>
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
                Tüm başvurular →
              </router-link>
            </div>

            <div class="seg-tabs" role="tablist" aria-label="Aday kuyruğu filtreleri">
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
                <span class="seg-tab__count">{{ tab.count }}</span>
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
                <router-link to="/employer/applications" class="bento-link">Tümünü gör →</router-link>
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
                Tümünü yönet →
              </router-link>
            </div>

            <div class="seg-tabs" role="tablist" aria-label="İlan türü seçimi">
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
                <span class="seg-tab__count">{{ tab.count }}</span>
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
                    <span class="count-pill">
                      <strong>{{ jobApplicantStats(job).total }}</strong> başvuru
                    </span>
                    <span
                      v-if="jobApplicantStats(job).unreviewed > 0"
                      class="count-pill count-pill--accent"
                    >
                      {{ jobApplicantStats(job).unreviewed }} yeni
                    </span>
                    <StatusPill :status="job.status" />
                  </div>

                  <div class="listing-row__actions">
                    <router-link
                      :to="{ name: 'employer-job-detail', params: { id: job.id } }"
                      class="btn btn--sm"
                    >
                      Adaylar
                    </router-link>
                    <router-link
                      :to="{ name: 'job-edit', params: { id: job.id } }"
                      class="btn btn--sm btn--ghost"
                    >
                      Düzenle
                    </router-link>
                  </div>
                </div>

                <div v-if="ownJobs.length > 5" class="bento-list-foot">
                  <span>İlk 5 / {{ ownJobs.length }} gösteriliyor</span>
                  <router-link to="/employer/jobs" class="bento-link">Tümünü yönet →</router-link>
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
                    <span class="count-pill">
                      <strong>{{ academicApplicantCountMap.get(opp.id) || 0 }}</strong> başvuru
                    </span>
                    <span
                      class="cockpit-badge cockpit-badge--inline"
                      :class="opp.verified ? 'cockpit-badge--success' : 'cockpit-badge--muted'"
                    >
                      {{ opp.verified ? 'Onaylı' : 'İncelemede' }}
                    </span>
                    <StatusPill :status="opp.status || 'open'" />
                  </div>

                  <div class="listing-row__actions">
                    <router-link
                      :to="{ name: 'research-detail', params: { id: opp.id } }"
                      class="btn btn--sm"
                    >
                      İlanı gör
                    </router-link>
                    <router-link
                      to="/employer/jobs"
                      class="btn btn--sm btn--ghost"
                    >
                      Başvurular
                    </router-link>
                  </div>
                </div>

                <div v-if="researchOpportunities.length > 5" class="bento-list-foot">
                  <span>İlk 5 / {{ researchOpportunities.length }} gösteriliyor</span>
                  <router-link to="/employer/jobs" class="bento-link">Tümünü yönet →</router-link>
                </div>
              </div>

              <EmptyState
                v-else
                class="bento-empty"
                title="Henüz akademik ilanınız yok"
                text="Araştırma asistanı, laboratuvar veya burs ilanınızı yayınlayarak akademi havuzuna ulaşın."
              >
                <router-link to="/employer/research/new" class="btn btn--sm btn--primary">
                  Akademik ilan aç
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
              <router-link to="/meet" class="bento-link">Takvim →</router-link>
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

          <!-- 2) Son Mesajlar & Hızlı İşlemler -->
          <section class="bento-card bento-card--rail">
            <div class="bento-card__head">
              <div class="rail-title-brand">
                <h2 class="bento-card__title">Son Mesajlar</h2>
                <span v-if="unreadMessagesCount" class="count-pill count-pill--accent">
                  {{ unreadMessagesCount }} okunmamış
                </span>
              </div>
              <router-link to="/messages" class="bento-link">Mesajlar →</router-link>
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

            <div class="quick-actions">
              <p class="quick-actions__label">Hızlı İşlemler</p>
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
            </div>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.employer-cockpit {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.page.employer-cockpit {
  padding-bottom: 112px;
}

/* Skeletons */
.cockpit-skeleton {
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.cockpit-skeleton__header {
  height: 92px;
  border-radius: var(--radius-surface);
}

.cockpit-skeleton__kpi {
  height: 112px;
  border-radius: var(--radius-surface);
}

.cockpit-skeleton__panel {
  height: 300px;
  border-radius: var(--radius-surface);
}

.cockpit-skeleton__rail {
  height: 260px;
  border-radius: var(--radius-surface);
}

/* Partial Error Banner */
.cockpit-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 10px 14px;
  border-radius: var(--radius-control);
  border: 1px solid color-mix(in srgb, var(--warning) 35%, transparent);
  background: var(--warning-soft);
  color: var(--ink);
  font-size: 0.84rem;
}

.cockpit-banner__copy {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--ink);
}

.cockpit-banner__copy svg {
  color: var(--warning);
  flex-shrink: 0;
}

/* Compact Command Header */
.cmd-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 18px 20px;
  border-radius: var(--radius-surface);
  border: 1px solid var(--line);
  background: var(--surface);
  box-shadow: var(--shadow-xs);
}

.cmd-header__identity {
  display: flex;
  align-items: center;
  gap: 14px;
  min-width: 0;
  flex: 1 1 340px;
}

.cmd-avatar {
  width: 48px;
  height: 48px;
  border-radius: var(--radius-control);
  border: 1px solid var(--line);
  background: var(--accent-soft);
  color: var(--accent);
  font-family: var(--display);
  font-weight: 700;
  font-size: 1rem;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  overflow: hidden;
  transition: border-color 150ms var(--ease);
}

.cmd-avatar:hover {
  border-color: var(--accent-border);
}

.cmd-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.cmd-header__copy {
  min-width: 0;
  flex: 1;
}

.cmd-header__title-row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.cmd-header__title {
  font-size: clamp(1.2rem, 2vw, 1.48rem);
  line-height: 1.2;
  letter-spacing: -0.025em;
  color: var(--ink);
  margin: 0;
}

.cmd-header__badges {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.cmd-header__sub {
  margin-top: 4px;
  font-size: 0.85rem;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cmd-header__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  flex-shrink: 0;
}

.btn-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  color: var(--accent);
  font-family: var(--mono);
  font-size: 0.72rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

/* Status Badges */
.cockpit-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 9px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: 0.74rem;
  font-weight: 600;
  line-height: 1.3;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  transition: border-color 150ms var(--ease), background-color 150ms var(--ease);
}

.cockpit-badge--inline {
  padding: 2px 8px;
  font-size: 0.72rem;
}

.cockpit-badge__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}

.cockpit-badge--success {
  background: var(--success-soft);
  border-color: color-mix(in srgb, var(--success) 26%, transparent);
  color: var(--success);
}

.cockpit-badge--warning {
  background: var(--warning-soft);
  border-color: color-mix(in srgb, var(--warning) 26%, transparent);
  color: var(--warning);
}

.cockpit-badge--accent {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent);
}

.cockpit-badge--muted {
  background: var(--surface-2);
  border-color: var(--line);
  color: var(--muted);
}

/* Compact 4-Card KPI Bento Strip */
.cockpit-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}

.kpi-card {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  padding: 15px 16px;
  border-radius: var(--radius-surface);
  border: 1px solid var(--line);
  background: var(--surface);
  box-shadow: var(--shadow-xs);
  transition: border-color 160ms var(--ease), box-shadow 160ms var(--ease), transform 140ms var(--ease);
}

.kpi-card:hover {
  border-color: var(--accent-border);
  box-shadow: var(--shadow-sm);
  transform: translateY(-1px);
}

.kpi-card__stretch {
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: inherit;
}

.kpi-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.kpi-card__label {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.kpi-card__icon {
  width: 28px;
  height: 28px;
  border-radius: var(--radius-sm);
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
}

.kpi-card__icon--accent {
  background: var(--accent-soft);
  color: var(--accent);
}

.kpi-card__icon--warning {
  background: var(--warning-soft);
  color: var(--warning);
}

.kpi-card__icon--success {
  background: var(--success-soft);
  color: var(--success);
}

.kpi-card__icon--info {
  background: var(--info-soft);
  color: var(--info);
}

.kpi-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.kpi-card__foot .kpi-card__sub {
  min-width: 0;
  flex: 1;
}

.kpi-card__sublink {
  position: relative;
  z-index: 2;
  flex-shrink: 0;
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  color: var(--accent);
  font-size: 0.72rem;
  font-weight: 600;
  white-space: nowrap;
  transition: background-color 150ms var(--ease), color 150ms var(--ease);
}

.kpi-card__sublink:hover {
  background: var(--accent);
  color: var(--accent-ink);
}

.kpi-card__metric {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}

.kpi-card__metric strong {
  font-family: var(--display);
  font-size: 1.6rem;
  font-weight: 700;
  letter-spacing: -0.03em;
  color: var(--ink);
}

.kpi-card__metric span {
  font-family: var(--mono);
  font-size: 0.82rem;
  font-weight: 500;
  color: var(--muted);
}

.kpi-card__sub {
  font-size: 0.78rem;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}

/* 2-Column Bento Grid */
.cockpit-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.85fr) minmax(300px, 1fr);
  gap: 16px;
  align-items: start;
}

.cockpit-main,
.cockpit-rail {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.bento-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
  border-radius: var(--radius-surface);
  border: 1px solid var(--line);
  background: var(--surface);
  box-shadow: var(--shadow-xs);
  min-width: 0;
}

.bento-card--rail {
  padding: 16px 18px;
}

.bento-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.bento-card__title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.bento-card__title {
  font-size: 1rem;
  font-weight: 700;
  line-height: 1.3;
  color: var(--ink);
}

.bento-card__hint {
  font-size: 0.79rem;
  color: var(--muted);
}

.bento-link {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--accent);
  white-space: nowrap;
  flex-shrink: 0;
  transition: color 150ms var(--ease);
}

.bento-link:hover {
  color: var(--accent-hover);
  text-decoration: underline;
}

.rail-title-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}

/* Segmented Tabs */
.seg-tabs {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px;
  border-radius: var(--radius-control);
  background: var(--surface-2);
  border: 1px solid var(--line);
  align-self: flex-start;
  max-width: 100%;
}

.seg-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 11px;
  border-radius: var(--radius-sm);
  border: 0;
  background: transparent;
  color: var(--muted);
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 150ms var(--ease), color 150ms var(--ease), box-shadow 150ms var(--ease);
}

.seg-tab:hover {
  color: var(--ink);
}

.seg-tab.is-active {
  background: var(--surface-elevated);
  color: var(--ink);
  box-shadow: var(--shadow-xs);
}

.seg-tab__count {
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  background: var(--surface-2);
  color: var(--muted);
  font-family: var(--mono);
  font-size: 0.7rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.seg-tab.is-active .seg-tab__count {
  background: var(--accent-soft);
  color: var(--accent);
}

/* Triage Rows */
.triage-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  overflow: hidden;
}

.triage-row {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(112px, 0.7fr) auto;
  align-items: center;
  gap: 14px;
  padding: 11px 14px;
  background: var(--surface);
  transition: background-color 140ms var(--ease);
}

.triage-row + .triage-row {
  border-top: 1px solid var(--line);
}

.triage-row:hover {
  background: var(--surface-2);
}

.triage-row__person {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.avatar-chip {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 1px solid var(--line);
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.78rem;
  font-weight: 700;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  overflow: hidden;
}

.avatar-chip--sm {
  width: 32px;
  height: 32px;
  font-size: 0.74rem;
}

.avatar-chip img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.triage-row__info {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.triage-row__name {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.triage-row__meta {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 0.76rem;
  color: var(--muted);
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  font-variant-numeric: tabular-nums;
}

.triage-row__job {
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--ink-2);
  font-weight: 500;
}

.triage-row__tech {
  color: var(--accent);
  font-weight: 600;
}

.triage-row__score {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.score-inline {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}

.score-inline__value {
  font-family: var(--mono);
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.score-inline__label {
  font-size: 0.7rem;
  color: var(--muted);
}

.score-track {
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--surface-3);
  overflow: hidden;
}

.score-track__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
  transition: width 220ms var(--ease);
}

.score-track__fill.is-high {
  background: var(--success);
}

.score-track__fill.is-mid {
  background: var(--accent);
}

.score-track__fill.is-low {
  background: var(--warning);
}

.triage-row__aside {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.row-arrow {
  color: var(--muted);
  font-size: 0.9rem;
  transition: transform 140ms var(--ease), color 140ms var(--ease);
}

.triage-row:hover .row-arrow,
.quick-link:hover .row-arrow {
  transform: translateX(2px);
  color: var(--accent);
}

/* Listing Summary Rows */
.listing-rows {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  overflow: hidden;
}

.listing-row {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) auto auto;
  align-items: center;
  gap: 12px;
  padding: 11px 14px;
  background: var(--surface);
  transition: background-color 140ms var(--ease);
}

.listing-row + .listing-row {
  border-top: 1px solid var(--line);
}

.bento-list-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 14px;
  border-top: 1px solid var(--line);
  background: var(--surface-2);
  font-size: 0.76rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.listing-row:hover {
  background: var(--surface-2);
}

.listing-row__main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.listing-row__title {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.listing-row__title:hover {
  color: var(--accent);
}

.listing-row__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  font-size: 0.76rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.listing-row__stats {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.count-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: 0.75rem;
  font-weight: 500;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.count-pill strong {
  font-family: var(--mono);
  color: var(--ink);
}

.count-pill--accent {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent);
  font-weight: 600;
}

.listing-row__actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

/* Rail: Meet Section */
.meet-connect-box {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--radius-control);
  border: 1px solid var(--rail-highlight-border);
  background: var(--rail-highlight-bg);
}

.meet-connect-box__text {
  font-size: 0.8rem;
  line-height: 1.45;
  color: var(--ink-2);
}

.meet-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.meet-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border-radius: var(--radius-control);
  border: 1px solid var(--line);
  background: var(--surface-2);
}

.meet-item__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.meet-time-chip {
  font-family: var(--mono);
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}

.meet-item__detail-link {
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--muted);
}

.meet-item__detail-link:hover {
  color: var(--accent);
  text-decoration: underline;
}

.meet-item__candidate {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.meet-item__job {
  font-size: 0.78rem;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.meet-item__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}

/* Rail: Messages & Quick Actions */
.msg-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  overflow: hidden;
}

.msg-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--surface);
  border-bottom: 1px solid var(--line);
  min-width: 0;
  transition: background-color 140ms var(--ease);
}

.msg-row:last-child {
  border-bottom: 0;
}

.msg-row:hover {
  background: var(--surface-2);
}

.msg-row.is-unread {
  background: var(--accent-soft);
}

.msg-row__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  flex: 1;
}

.msg-row__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.msg-row__name {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.msg-row__time {
  font-size: 0.71rem;
  color: var(--muted);
  white-space: nowrap;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.msg-row__job {
  font-size: 0.73rem;
  font-weight: 500;
  color: var(--accent);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.msg-row__preview {
  font-size: 0.77rem;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.msg-row__unread {
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: var(--accent);
  color: var(--accent-ink);
  font-family: var(--mono);
  font-size: 0.7rem;
  font-weight: 700;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.quick-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 4px;
  border-top: 1px dashed var(--line);
}

.quick-actions__label {
  font-size: 0.73rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
}

.quick-actions__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.quick-link {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-control);
  border: 1px solid var(--line);
  background: var(--surface-2);
  transition: border-color 140ms var(--ease), background-color 140ms var(--ease);
}

.quick-link:hover {
  border-color: var(--accent-border);
  background: var(--surface);
}

.quick-link__copy {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.quick-link__copy strong {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink);
}

.quick-link__copy span {
  font-size: 0.75rem;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Compact EmptyState inside Bento Cards */
.bento-empty {
  padding: 24px 16px;
}

.bento-empty--compact {
  padding: 18px 14px;
}

.bento-empty :deep(.empty__icon) {
  margin-bottom: 6px;
}

.bento-empty :deep(h2) {
  font-size: 0.96rem;
}

.bento-empty :deep(p) {
  font-size: 0.8rem;
}

/* Responsive Breakpoints */
@media (max-width: 1024px) {
  .page.employer-cockpit {
    padding-bottom: 112px;
  }

  .cockpit-kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .cockpit-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 900px) {
  .page.employer-cockpit {
    padding-bottom: 112px;
  }
}

@media (max-width: 720px) {
  .page.employer-cockpit {
    padding-bottom: 112px;
  }

  .cmd-header {
    padding: 14px 16px;
  }

  .cmd-header__sub {
    white-space: normal;
  }

  .triage-row {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .triage-row__aside {
    justify-content: space-between;
  }

  .listing-row {
    grid-template-columns: 1fr;
    gap: 10px;
  }

  .listing-row__actions {
    justify-content: flex-start;
  }
}

@media (max-width: 540px) {
  .cockpit-kpis {
    grid-template-columns: 1fr;
  }
}
</style>
