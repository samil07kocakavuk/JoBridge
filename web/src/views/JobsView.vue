<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  applyToJob,
  getJobMatch,
  getProfile,
  getRecommendedJobs,
  importJoobleJobs,
  listApplications,
  listJobActivities,
  listJobs,
  recordJobView,
  saveJob,
  unsaveJob
} from '../api';
import { useAuthStore } from '../stores/auth';
import { useLocale } from '../composables/useLocale';
import { useUnitSystem } from '../composables/useUnitSystem';
import { useViewedJobs } from '../composables/useViewedJobs';
import { formatRelativeDate } from '../composables/useDateFormat';
import { coordsForCity, distanceKm } from '../utils/geo';
import EmptyState from '../components/EmptyState.vue';
import ScoreMeter from '../components/ScoreMeter.vue';
import SkillList from '../components/SkillList.vue';
import PublicHeader from '../components/PublicHeader.vue';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { t, locale } = useLocale();
const { formatDistanceKm } = useUnitSystem();
const { markJobViewed, isJobViewed } = useViewedJobs();

const activityFilters = ref([]);
const savedJobIds = ref(new Set());
const dbViewedJobIds = ref(new Set());
const cvGeneratedJobIds = ref(new Set());
const savingJobId = ref('');

const SEARCH_HISTORY_KEY = 'jobridge-job-search-history';
function loadSearchHistory() {
  try {
    const raw = window.localStorage.getItem(SEARCH_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x.trim()) : [];
  } catch {
    return [];
  }
}
const searchHistory = ref(loadSearchHistory());
const searchFocus = ref(false);
const searchCapsuleRef = ref(null);
const committedQuery = ref(String(route.query.q ?? '').trim());

function saveSearchHistory(query) {
  const clean = String(query ?? '').trim();
  if (!clean) return;
  const next = [clean, ...searchHistory.value.filter((q) => q.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
  searchHistory.value = next;
  try {
    window.localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors.
  }
}

function removeSearchHistoryItem(query) {
  const next = searchHistory.value.filter((q) => q !== query);
  searchHistory.value = next;
  try {
    window.localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors.
  }
}

const filteredSearchHistory = computed(() => {
  const q = filters.q.trim().toLocaleLowerCase('tr-TR');
  if (!q) return searchHistory.value;
  return searchHistory.value.filter((item) => item.toLocaleLowerCase('tr-TR').includes(q));
});

function applySearchSuggestion(query) {
  filters.q = query;
  searchFocus.value = false;
  runSearch();
}

const selectedMatch = ref(null);
const matchLoading = ref(false);
const detailPanelRef = ref(null);

function isViewed(jobId) {
  return dbViewedJobIds.value.has(jobId) || isJobViewed(jobId);
}

function isSaved(jobId) {
  return savedJobIds.value.has(jobId);
}

function applyActivitySnapshot(snapshot) {
  if (!snapshot) return;
  savedJobIds.value = new Set(snapshot.savedJobIds ?? []);
  dbViewedJobIds.value = new Set(snapshot.viewedJobIds ?? []);
  cvGeneratedJobIds.value = new Set(snapshot.cvGeneratedJobIds ?? []);
}

async function loadActivities() {
  if (!auth.isCandidate) return;
  try {
    applyActivitySnapshot(await listJobActivities());
  } catch {
    // Ignore activity fetch errors silently.
  }
}

async function selectJobCard(job) {
  if (!job?.id) return;
  selectedJobId.value = job.id;
  syncUrlQuery();
  markJobViewed(job.id);
  if (auth.isCandidate) {
    dbViewedJobIds.value = new Set([...dbViewedJobIds.value, job.id]);
    recordJobView(job.id).then(applyActivitySnapshot).catch(() => {});
  }
  if (typeof window !== 'undefined' && window.innerWidth <= 1024) {
    await nextTick();
    detailPanelRef.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

async function toggleSaveJob(job) {
  if (!job?.id || !auth.isCandidate || savingJobId.value) return;
  savingJobId.value = job.id;
  try {
    const res = isSaved(job.id) ? await unsaveJob(job.id) : await saveJob(job.id);
    applyActivitySnapshot(res);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingJobId.value = '';
  }
}

const jobs = ref([]);
const applications = ref([]);
const loading = ref(false);
const applyingId = ref('');
const visibleCount = ref(15);
const quickFilter = ref('all');
const selectedJobId = ref(typeof route.query.job === 'string' ? route.query.job : '');
const sortKey = ref('newest');
const sortMenuOpen = ref(false);
const sortMenuRef = ref(null);
const filterBarRef = ref(null);
const filtersModalOpen = ref(false);
const activeFilterCategory = ref('');
const menuPill = reactive({
  visible: false,
  top: 0,
  height: 0
});

function onMenuRowHover(event) {
  const row = event.currentTarget;
  if (!row) return;
  menuPill.top = row.offsetTop;
  menuPill.height = row.offsetHeight;
  menuPill.visible = true;
}

function resetMenuPill() {
  menuPill.visible = false;
}

watch(activeFilterCategory, resetMenuPill);
const citySearchOpen = ref(false);
const cityInputRef = ref(null);
const companySearchOpen = ref(false);
const companyInputRef = ref(null);
const userLocation = ref(null);
const locating = ref(false);

const filters = reactive({
  q: typeof route.query.q === 'string' ? route.query.q : '',
  city: typeof route.query.city === 'string' ? route.query.city : '',
  company: '',
  cities: [],
  companies: [],
  workplaceTypes: [],
  experienceLevels: [],
  employmentTypes: [],
  dateRange: 'all'
});

function isRemoteJob(job) {
  const city = String(job.city ?? '').toLowerCase();
  const type = String(job.employmentType ?? '').toLowerCase();
  return !city || city.includes('uzaktan') || city.includes('remote') || type.includes('remote');
}

function isHybridJob(job) {
  const hay = `${job.city ?? ''} ${job.title ?? ''} ${job.description ?? ''}`.toLowerCase();
  return hay.includes('hibrit') || hay.includes('hybrid');
}

function isOnsiteJob(job) {
  return !isRemoteJob(job) && !isHybridJob(job);
}

function isInternshipJob(job) {
  const hay = `${job.employmentType ?? ''} ${job.title ?? ''}`.toLowerCase();
  return hay.includes('internship') || hay.includes('staj') || hay.includes('intern');
}

function isFullTimeJob(job) {
  const hay = `${job.employmentType ?? ''} ${job.title ?? ''}`.toLowerCase();
  return hay.includes('full_time') || hay.includes('tam zamanlı') || hay.includes('full-time');
}

function parseSalaryToken(token) {
  const match = token.match(/^(\d+(?:[.,]\d+)?)\s*(k|bin)?$/i);
  if (!match) return null;
  const num = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(num)) return null;
  return match[2] ? num * 1000 : num;
}

function jobSearchBlob(job) {
  const parts = [
    job.title,
    job.company,
    job.city,
    job.employmentType,
    job.salary,
    job.description,
    job.source,
    ...(Array.isArray(job.skills) ? job.skills : [])
  ];
  if (isRemoteJob(job)) parts.push('uzaktan remote evden');
  if (isHybridJob(job)) parts.push('hibrit hybrid');
  if (isOnsiteJob(job)) parts.push('yerinde ofis on-site onsite');
  if (isInternshipJob(job)) parts.push('staj stajyer internship intern');
  if (isFullTimeJob(job)) parts.push('tam zamanlı full time full-time');
  return parts.filter(Boolean).join(' ').toLocaleLowerCase('tr-TR');
}

function matchesSmartQuery(job, query) {
  const tokens = query
    .trim()
    .toLocaleLowerCase('tr-TR')
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length) return true;
  const blob = jobSearchBlob(job);
  const jobSalary = salaryValue(job);
  return tokens.every((token) => {
    if (blob.includes(token)) return true;
    const minSal = parseSalaryToken(token);
    if (minSal !== null && minSal >= 1000 && jobSalary >= minSal) return true;
    return false;
  });
}

function jobTimestamp(job) {
  const value = job?.postedAt || job?.createdAt || '';
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

function salaryValue(job) {
  const numbers = String(job?.salary ?? '').match(/\d[\d.,]*/g);
  if (!numbers?.length) return -1;
  const parsed = numbers
    .map((raw) => Number(raw.replace(/[.,]/g, '')))
    .filter((value) => Number.isFinite(value));
  if (!parsed.length) return -1;
  return parsed.reduce((sum, value) => sum + value, 0) / parsed.length;
}

function jobDistance(job) {
  if (!userLocation.value || isRemoteJob(job)) return Infinity;
  return distanceKm(userLocation.value, coordsForCity(job.city));
}

const cityOptions = computed(() => {
  const set = new Set();
  for (const job of jobs.value) {
    const c = String(job.city ?? '').trim();
    if (c) set.add(c);
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'tr'));
});

const companyOptions = computed(() => {
  const counts = new Map();
  for (const job of jobs.value) {
    const c = String(job.company ?? '').trim();
    if (!c || c.toLowerCase().includes('gizli')) continue;
    counts.set(c, (counts.get(c) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'tr'))
    .slice(0, 8)
    .map(([name]) => name);
});

const suggestedSkillTags = computed(() => {
  const counts = new Map();
  for (const job of jobs.value) {
    for (const skill of job.skills ?? []) {
      const s = String(skill || '').trim();
      if (!s) continue;
      counts.set(s, (counts.get(s) || 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([skill]) => skill);
});

function matchesExperienceLevel(job, level) {
  const hay = `${job.title ?? ''} ${job.description ?? ''}`.toLowerCase();
  if (level === 'entry') {
    return /junior|jr\.?|entry|staj|intern|yeni mezun|başlangıç/.test(hay);
  }
  if (level === 'mid') {
    return /mid|orta|uzman|specialist|developer|engineer/.test(hay);
  }
  if (level === 'senior') {
    return /senior|sr\.?|kıdemli|principal|staff/.test(hay);
  }
  if (level === 'manager') {
    return /lead|manager|director|müdür|yönetici|head of|takım lideri/.test(hay);
  }
  return true;
}

function matchesEmploymentType(job, type) {
  const emp = String(job.employmentType ?? '').toLowerCase();
  const hay = `${emp} ${job.title ?? ''}`.toLowerCase();
  if (type === 'full_time') return emp.includes('full') || hay.includes('tam zamanlı');
  if (type === 'part_time') return emp.includes('part') || hay.includes('yarı zamanlı');
  if (type === 'contract') return emp.includes('contract') || hay.includes('sözleşmeli');
  if (type === 'internship') return isInternshipJob(job);
  if (type === 'freelance') return emp.includes('freelance') || hay.includes('freelance');
  return true;
}

function matchesWorkplaceType(job, type) {
  if (type === 'remote') return isRemoteJob(job);
  if (type === 'hybrid') return isHybridJob(job);
  if (type === 'on_site') return isOnsiteJob(job);
  return true;
}

function toggleArrayFilter(arr, value) {
  const idx = arr.indexOf(value);
  if (idx >= 0) arr.splice(idx, 1);
  else arr.push(value);
}

function toggleSuggestedSkill(skill) {
  const current = filters.q.trim();
  const lower = current.toLocaleLowerCase('tr-TR');
  const skillLower = skill.toLocaleLowerCase('tr-TR');
  if (lower === skillLower) {
    filters.q = '';
  } else if (lower.includes(skillLower)) {
    filters.q = current.replace(new RegExp(skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '').replace(/\s+/g, ' ').trim();
  } else {
    filters.q = current ? `${current} ${skill}` : skill;
  }
}

const filteredJobs = computed(() => {
  const now = Date.now();
  const maxAgeMs =
    filters.dateRange === '24h'
      ? 24 * 60 * 60 * 1000
      : filters.dateRange === '7d'
        ? 7 * 24 * 60 * 60 * 1000
        : filters.dateRange === '30d'
          ? 30 * 24 * 60 * 60 * 1000
          : 0;

  return jobs.value.filter((job) => {
    if (activityFilters.value.length) {
      const matchesActivity = activityFilters.value.some((key) => {
        if (key === 'saved') return isSaved(job.id);
        if (key === 'viewed') return isViewed(job.id);
        if (key === 'cv') return cvGeneratedJobIds.value.has(job.id);
        return false;
      });
      if (!matchesActivity) return false;
    }

    if (quickFilter.value === 'remote' && !isRemoteJob(job)) return false;
    if (quickFilter.value === 'hybrid' && !isHybridJob(job)) return false;
    if (quickFilter.value === 'onsite' && !isOnsiteJob(job)) return false;
    if (quickFilter.value === 'internship' && !isInternshipJob(job)) return false;
    if (quickFilter.value === 'full_time' && !isFullTimeJob(job)) return false;

    if (filters.workplaceTypes.length && !filters.workplaceTypes.some((t) => matchesWorkplaceType(job, t))) {
      return false;
    }
    if (filters.experienceLevels.length && !filters.experienceLevels.some((l) => matchesExperienceLevel(job, l))) {
      return false;
    }
    if (filters.employmentTypes.length && !filters.employmentTypes.some((t) => matchesEmploymentType(job, t))) {
      return false;
    }
    if (filters.cities.length && !filters.cities.includes(String(job.city ?? '').trim())) {
      return false;
    }
    if (filters.companies.length && !filters.companies.includes(String(job.company ?? '').trim())) {
      return false;
    }
    if (filters.city.trim()) {
      const cityVal = String(job.city ?? '').toLocaleLowerCase('tr-TR');
      if (!cityVal.includes(filters.city.trim().toLocaleLowerCase('tr-TR'))) return false;
    }
    if (filters.company.trim()) {
      const compVal = String(job.company ?? '').toLocaleLowerCase('tr-TR');
      if (!compVal.includes(filters.company.trim().toLocaleLowerCase('tr-TR'))) return false;
    }
    if (maxAgeMs > 0) {
      const ts = jobTimestamp(job);
      if (!ts || now - ts > maxAgeMs) return false;
    }
    if (!matchesSmartQuery(job, filters.q)) return false;
    return true;
  });
});

const activeModalFilterCount = computed(() => {
  let count = 0;
  if (filters.dateRange !== 'all') count += 1;
  count += filters.workplaceTypes.length;
  count += filters.experienceLevels.length;
  count += filters.employmentTypes.length;
  count += filters.cities.length;
  count += filters.companies.length;
  count += activityFilters.value.length;
  return count;
});

const filterCategoryHeadings = computed(() => [
  { key: 'date', label: 'Yayın Tarihi', count: filters.dateRange !== 'all' ? 1 : 0 },
  { key: 'workplace', label: 'Çalışma Modeli', count: filters.workplaceTypes.length },
  { key: 'experience', label: 'Deneyim Seviyesi', count: filters.experienceLevels.length },
  { key: 'employment', label: 'Çalışma Şekli', count: filters.employmentTypes.length },
  { key: 'city', label: 'Şehir', count: filters.cities.length + (filters.city.trim() ? 1 : 0) },
  { key: 'company', label: 'Şirket', count: filters.companies.length + (filters.company.trim() ? 1 : 0) }
]);

const filterButtonWidths = reactive({});
const FILTER_OPEN_WIDTHS = {
  date: 158,
  workplace: 162,
  experience: 176,
  employment: 172,
  city: 170,
  company: 170
};

function measureFilterButtonWidths() {
  const buttons = filterBarRef.value?.querySelectorAll('[data-filter-key]') ?? [];
  for (const btn of buttons) {
    const key = btn.getAttribute('data-filter-key');
    if (key && !filterButtonWidths[key]) {
      filterButtonWidths[key] = Math.ceil(btn.getBoundingClientRect().width) + 2;
    }
  }
}

function toggleFilterCategory(key, event) {
  if (key === 'city' || key === 'company') {
    activeFilterCategory.value = '';
    const isCity = key === 'city';
    if (isCity) {
      citySearchOpen.value = !citySearchOpen.value;
      if (!filters.company.trim()) companySearchOpen.value = false;
    } else {
      companySearchOpen.value = !companySearchOpen.value;
      if (!filters.city.trim()) citySearchOpen.value = false;
    }
    if ((isCity && citySearchOpen.value) || (!isCity && companySearchOpen.value)) {
      nextTick(() => focusInlineSearch(key));
    }
    return;
  }
  const btn = event?.currentTarget;
  if (btn && !filterButtonWidths[key]) {
    filterButtonWidths[key] = Math.ceil(btn.getBoundingClientRect().width) + 2;
  }
  if (!filters.city.trim()) citySearchOpen.value = false;
  if (!filters.company.trim()) companySearchOpen.value = false;
  activeFilterCategory.value = activeFilterCategory.value === key ? '' : key;
}

function focusInlineSearch(key) {
  if (key === 'city' && citySearchOpen.value) {
    const el = Array.isArray(cityInputRef.value) ? cityInputRef.value[0] : cityInputRef.value;
    el?.focus();
  } else if (key === 'company' && companySearchOpen.value) {
    const el = Array.isArray(companyInputRef.value) ? companyInputRef.value[0] : companyInputRef.value;
    el?.focus();
  }
}

function closeInlineSearch(key) {
  if (key === 'city') {
    filters.city = '';
    citySearchOpen.value = false;
  } else if (key === 'company') {
    filters.company = '';
    companySearchOpen.value = false;
  }
}

const sortOptions = computed(() => {
  const options = [
    { key: 'newest', label: t('sort.newest') },
    { key: 'oldest', label: t('sort.oldest') },
    { key: 'nearest', label: t('sort.nearest') }
  ];
  if (auth.isCandidate) {
    options.push({ key: 'match', label: t('sort.match') });
  }
  options.push({ key: 'salary', label: t('sort.salary') });
  return options;
});

const activeSortLabel = computed(
  () => sortOptions.value.find((option) => option.key === sortKey.value)?.label ?? t('sort.newest')
);

const sortedJobs = computed(() => {
  const list = [...filteredJobs.value];
  if (sortKey.value === 'oldest') {
    list.sort((a, b) => jobTimestamp(a) - jobTimestamp(b));
  } else if (sortKey.value === 'nearest' && userLocation.value) {
    const distances = new Map(list.map((job) => [job.id, jobDistance(job)]));
    list.sort((a, b) => {
      const diff = distances.get(a.id) - distances.get(b.id);
      return diff !== 0 ? diff : jobTimestamp(b) - jobTimestamp(a);
    });
  } else if (sortKey.value === 'salary') {
    list.sort((a, b) => {
      const diff = salaryValue(b) - salaryValue(a);
      return diff !== 0 ? diff : jobTimestamp(b) - jobTimestamp(a);
    });
  } else if (sortKey.value === 'match') {
    list.sort((a, b) => {
      const diff = (b.match?.score ?? -1) - (a.match?.score ?? -1);
      return diff !== 0 ? diff : jobTimestamp(b) - jobTimestamp(a);
    });
  } else {
    list.sort((a, b) => jobTimestamp(b) - jobTimestamp(a));
  }
  return list;
});

const displayJobs = computed(() => sortedJobs.value.slice(0, visibleCount.value));

const selectedJob = computed(
  () => sortedJobs.value.find((job) => job.id === selectedJobId.value) ?? displayJobs.value[0] ?? null
);

let matchSeq = 0;
watch(
  () => selectedJob.value?.id,
  async (jobId) => {
    selectedMatch.value = null;
    if (!jobId || !auth.isCandidate) return;
    const seq = ++matchSeq;
    matchLoading.value = true;
    try {
      const res = await getJobMatch(jobId);
      if (seq === matchSeq) selectedMatch.value = res;
    } catch {
      if (seq === matchSeq) selectedMatch.value = null;
    } finally {
      if (seq === matchSeq) matchLoading.value = false;
    }
  },
  { immediate: true }
);

const applicationsByJob = computed(
  () => new Map(applications.value.map((item) => [item.jobId, item]))
);

const hasActiveFilters = computed(
  () =>
    Boolean(filters.q.trim() || filters.city.trim() || filters.company.trim()) ||
    activeModalFilterCount.value > 0 ||
    activityFilters.value.length > 0 ||
    quickFilter.value !== 'all'
);

watch(
  () => route.query.job,
  (jobId) => {
    if (typeof jobId === 'string' && jobId) {
      selectedJobId.value = jobId;
    }
  }
);

watch(
  sortedJobs,
  (list) => {
    if (!list.length) {
      if (!loading.value && !jobs.value.length) {
        selectedJobId.value = '';
      }
      return;
    }
    if (!list.some((item) => item.id === selectedJobId.value)) {
      selectedJobId.value = list[0].id;
    }
  },
  { immediate: true }
);

function syncUrlQuery() {
  const nextQuery = {};
  if (filters.q.trim()) nextQuery.q = filters.q.trim();
  if (filters.city.trim()) nextQuery.city = filters.city.trim();
  if (selectedJobId.value) nextQuery.job = selectedJobId.value;
  router.replace({ query: nextQuery }).catch(() => {});
}

function applicationFor(jobId) {
  return applicationsByJob.value.get(jobId) ?? null;
}

function isOwner(job) {
  return auth.isEmployer && job.source === 'internal' && job.employerId === auth.user?.id;
}

function relativeDate(value) {
  return formatRelativeDate(value, locale.value || 'tr');
}

function formatScoreOutOfTen(score) {
  const num = Math.max(0, Math.min(100, Number(score) || 0)) / 10;
  return num.toFixed(1).replace(/\.0$/, '');
}

function scoreNumberStyle(score) {
  const ratio = Math.max(0, Math.min(100, Number(score) || 0)) / 100;
  return { '--score-hue': String(Math.round(ratio * 138)) };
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

function employmentTypeLabel(job) {
  const raw = String(job?.employmentType ?? '').trim();
  if (!raw) return '';
  const upper = raw.toUpperCase().replace(/[\s-]+/g, '_');
  if (EMPLOYMENT_LABELS[upper]) return EMPLOYMENT_LABELS[upper];
  return raw;
}

function experienceLevelLabel(job) {
  const raw = String(job?.experienceLevel ?? '').trim();
  if (raw) return raw;
  const hay = `${job?.title ?? ''} ${job?.description ?? ''}`.toLowerCase();
  if (hay.includes('staff') || hay.includes('principal') || hay.includes('lead') || hay.includes('müdür') || hay.includes('manager')) {
    return 'Lider / Yönetici';
  }
  if (hay.includes('senior') || hay.includes('kıdemli') || hay.includes('sr.')) return 'Senior';
  if (hay.includes('junior') || hay.includes('jr.') || hay.includes('yeni mezun') || isInternshipJob(job)) return 'Başlangıç / Junior';
  return '';
}

function applicantCountValue(job, matchObj) {
  if (matchObj && typeof matchObj.totalApplicants === 'number') return matchObj.totalApplicants;
  return Number(job?.applicantCount ?? 0);
}

function applicantCountText(job, matchObj) {
  const count = applicantCountValue(job, matchObj);
  return count === 0 ? 'Henüz başvuru yok' : `${count} başvuru`;
}

async function copyJobLink(job) {
  if (!job?.id) return;
  const resolved = router.resolve({ name: 'jobs', query: { job: job.id } });
  const url = `${window.location.origin}${resolved.href}`;
  try {
    await navigator.clipboard.writeText(url);
    ElMessage.success('İlan bağlantısı kopyalandı');
  } catch {
    const input = document.createElement('input');
    input.value = url;
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    input.remove();
    ElMessage.success('İlan bağlantısı kopyalandı');
  }
}

function messageEmployer(job) {
  if (!job?.id) return;
  if (!auth.isAuthenticated) {
    router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }
  const existing = applicationFor(job.id);
  router.push({
    name: 'messages',
    query: existing ? { applicationId: existing.id } : { jobId: job.id }
  });
}

function workModeLabel(job) {
  if (isRemoteJob(job)) return 'Uzaktan';
  if (isHybridJob(job)) return 'Hibrit';
  return 'Ofis';
}

function locationAndWorkMode(job) {
  const city = String(job.city ?? '').trim();
  const mode = workModeLabel(job);
  if (!city) return 'Uzaktan';
  const lowerCity = city.toLowerCase();
  if (isRemoteJob(job) && (lowerCity.includes('uzaktan') || lowerCity.includes('remote'))) {
    return 'Uzaktan';
  }
  return `${city} · ${mode}`;
}

function distanceLabel(job) {
  if (sortKey.value !== 'nearest') return '';
  const distance = jobDistance(job);
  return formatDistanceKm(distance);
}

async function loadApplications() {
  if (!auth.isCandidate) return;
  try {
    applications.value = await listApplications();
  } catch {
    applications.value = [];
  }
}

async function syncSearchJobs() {
  if (!auth.isAuthenticated) return;
  const keywords = filters.q.trim();
  const city = filters.city.trim();
  if (!keywords && !city) return;
  try {
    await importJoobleJobs({ keywords, location: city, resultOnPage: 20 });
  } catch {
    // Best-effort sync: never block local results when the external source is unavailable.
  }
}

async function loadJobs() {
  syncUrlQuery();
  loading.value = true;
  visibleCount.value = 15;
  try {
    await syncSearchJobs();
    jobs.value = await listJobs({});
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
}

async function loadRecommended({ silent = false } = {}) {
  if (!auth.isCandidate) return false;
  syncUrlQuery();
  loading.value = true;
  visibleCount.value = 15;
  try {
    await syncSearchJobs();
    const result = await getRecommendedJobs({});
    jobs.value = result.jobs;
    return true;
  } catch (error) {
    if (!silent) {
      if (error.payload?.error?.code === 'CV_REQUIRED') {
        ElMessage.warning('Uyum sıralaması için önce profilinizi tamamlayın');
      } else {
        ElMessage.error(error.message);
      }
    }
    return false;
  } finally {
    loading.value = false;
  }
}

function runSearch() {
  searchFocus.value = false;
  committedQuery.value = filters.q.trim();
  if (committedQuery.value) saveSearchHistory(committedQuery.value);
  if (sortKey.value === 'match' && auth.isCandidate) return loadRecommended();
  return loadJobs();
}

function requestLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject({ code: 'unsupported' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const location = [position.coords.latitude, position.coords.longitude];
        userLocation.value = location;
        resolve(location);
      },
      (error) => reject(error),
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 }
    );
  });
}

async function resolveFallbackLocation() {
  const candidates = [];
  if (filters.city.trim()) candidates.push(filters.city.trim());
  if (auth.isCandidate) {
    try {
      const profile = await getProfile();
      if (profile?.city) candidates.push(profile.city);
    } catch {
      // Ignore profile fetch errors.
    }
  }
  for (const city of candidates) {
    const coords = coordsForCity(city);
    if (coords) return { coords, city };
  }
  return null;
}

async function selectSort(key) {
  sortMenuOpen.value = false;
  if (key === sortKey.value && key !== 'nearest') return;

  if (key === 'nearest') {
    locating.value = true;
    try {
      await requestLocation();
      sortKey.value = 'nearest';
    } catch (error) {
      if (error?.code === 1) {
        ElMessage.warning(t('jobs.geoDenied'));
      } else {
        const fallback = await resolveFallbackLocation();
        if (fallback) {
          userLocation.value = fallback.coords;
          sortKey.value = 'nearest';
          ElMessage.info(`Tarayıcı konumu alınamadı; ${fallback.city} baz alındı`);
        } else if (error?.code === 'unsupported') {
          ElMessage.warning(t('jobs.geoUnsupported'));
        } else {
          ElMessage.warning(t('jobs.geoUnavailable'));
        }
      }
    } finally {
      locating.value = false;
    }
    return;
  }

  if (key === 'match') {
    const previous = sortKey.value;
    const ok = await loadRecommended();
    if (ok) sortKey.value = 'match';
    else sortKey.value = previous;
    return;
  }

  sortKey.value = key;
}

function handleSortOutside(event) {
  if (searchFocus.value && searchCapsuleRef.value && !searchCapsuleRef.value.contains(event.target)) {
    searchFocus.value = false;
  }
  if (sortMenuOpen.value && sortMenuRef.value && !sortMenuRef.value.contains(event.target)) {
    sortMenuOpen.value = false;
  }
  if (activeFilterCategory.value && filterBarRef.value && !filterBarRef.value.contains(event.target)) {
    activeFilterCategory.value = '';
  }
  if (citySearchOpen.value && !filters.city.trim() && filterBarRef.value && !filterBarRef.value.contains(event.target)) {
    citySearchOpen.value = false;
  }
  if (companySearchOpen.value && !filters.company.trim() && filterBarRef.value && !filterBarRef.value.contains(event.target)) {
    companySearchOpen.value = false;
  }
}

function handleSortKeydown(event) {
  if (event.key === 'Escape') {
    if (sortMenuOpen.value) sortMenuOpen.value = false;
    if (activeFilterCategory.value) activeFilterCategory.value = '';
    if (citySearchOpen.value && !filters.city.trim()) citySearchOpen.value = false;
    if (companySearchOpen.value && !filters.company.trim()) companySearchOpen.value = false;
  }
}

async function apply(job) {
  applyingId.value = job.id;
  try {
    const application = await applyToJob(job.id);
    applications.value = [...applications.value, application];
    cvGeneratedJobIds.value = new Set([...cvGeneratedJobIds.value, job.id]);
    if (selectedJob.value?.id === job.id) {
      getJobMatch(job.id)
        .then((res) => {
          selectedMatch.value = res;
        })
        .catch(() => {});
    }
    ElMessage.success('Başvurunuz alındı ve bu ilana özel CV’niz otomatik oluşturuldu');
  } catch (error) {
    if (error.payload?.error?.code === 'CV_REQUIRED') {
      ElMessage.warning('Başvuru yapabilmek için önce profilinizde CV bilgilerinizi oluşturun');
    } else {
      ElMessage.error(error.message);
    }
  } finally {
    applyingId.value = '';
  }
}

function showMore() {
  visibleCount.value += 15;
}

async function loadDefaultJobs() {
  if (auth.isCandidate) {
    sortKey.value = 'match';
    const recommended = await loadRecommended({ silent: true });
    if (!recommended) {
      sortKey.value = 'newest';
      await loadJobs();
    }
    return;
  }
  sortKey.value = 'newest';
  await loadJobs();
}

function clearFilters() {
  filters.q = '';
  committedQuery.value = '';
  filters.city = '';
  filters.company = '';
  filters.cities = [];
  filters.companies = [];
  filters.workplaceTypes = [];
  filters.experienceLevels = [];
  filters.employmentTypes = [];
  filters.dateRange = 'all';
  activityFilters.value = [];
  citySearchOpen.value = false;
  companySearchOpen.value = false;
  quickFilter.value = 'all';
  sortMenuOpen.value = false;
  loadDefaultJobs();
}

onMounted(async () => {
  document.addEventListener('mousedown', handleSortOutside);
  window.addEventListener('keydown', handleSortKeydown);
  nextTick(measureFilterButtonWidths);
  loadApplications();
  loadActivities();
  await loadDefaultJobs();
});

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', handleSortOutside);
  window.removeEventListener('keydown', handleSortKeydown);
});
</script>

<template>
  <div :class="{ 'public-shell': !auth.isAuthenticated }">
    <PublicHeader v-if="!auth.isAuthenticated" :redirect="route.fullPath" />
    <div class="page page--jobs" :class="{ 'public-shell__main': !auth.isAuthenticated }">
    <div ref="searchCapsuleRef" class="search-capsule-wrap">
      <form class="search-capsule search-capsule--single" role="search" @submit.prevent="runSearch">
        <label class="search-capsule__field">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            v-model="filters.q"
            class="search-capsule__input"
            type="search"
            aria-label="Pozisyon, şirket, şehir, yetkinlik, maaş veya çalışma şekli ara"
            placeholder="Pozisyon, şirket, şehir, yetkinlik, maaş veya çalışma şekli ara…"
            @focus="searchFocus = true"
          />
        </label>

        <button type="submit" class="btn btn--primary search-capsule__submit" :disabled="loading">
          İlan Ara
        </button>
      </form>

      <Transition name="jf-pop">
        <div
          v-if="searchFocus && filteredSearchHistory.length"
          class="search-history-popover"
          @mousedown.prevent
        >
          <div class="search-history-popover__head">
            <span class="small muted">Son aramalar</span>
          </div>
          <div
            v-for="item in filteredSearchHistory"
            :key="item"
            class="search-history-row"
            @click="applySearchSuggestion(item)"
          >
            <span class="search-history-row__text">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <polyline points="12 7 12 12 15 14" />
              </svg>
              <span>{{ item }}</span>
            </span>
            <button
              type="button"
              class="search-history-row__del"
              aria-label="Arama geçmişinden kaldır"
              @click.stop="removeSearchHistoryItem(item)"
            >
              ×
            </button>
          </div>
        </div>
      </Transition>
    </div>

    <div class="jobs-toolbar">
      <div ref="filterBarRef" class="jobs-chips" role="tablist" aria-label="Filtre başlıkları">
        <div
          v-for="cat in filterCategoryHeadings"
          :key="cat.key"
          class="jf-dropdown"
          :class="{
            'is-open':
              activeFilterCategory === cat.key ||
              (cat.key === 'city' && citySearchOpen) ||
              (cat.key === 'company' && companySearchOpen)
          }"
          :style="
            filterButtonWidths[cat.key]
              ? {
                  width:
                    activeFilterCategory === cat.key ||
                    (cat.key === 'city' && citySearchOpen) ||
                    (cat.key === 'company' && companySearchOpen)
                      ? `${FILTER_OPEN_WIDTHS[cat.key] ?? 180}px`
                      : `${filterButtonWidths[cat.key]}px`
                }
              : undefined
          "
        >
          <div
            v-if="cat.key === 'city' && citySearchOpen"
            class="jf-city-inline"
            @mousedown.stop
            @click.stop
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              ref="cityInputRef"
              v-model="filters.city"
              type="text"
              class="jf-city-inline__input"
              placeholder="Şehir ara…"
              aria-label="Şehir ara"
              @keydown.esc="closeInlineSearch('city')"
            />
            <button
              type="button"
              class="jf-city-inline__clear"
              aria-label="Kapat"
              title="Kapat"
              @click="closeInlineSearch('city')"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
          <div
            v-else-if="cat.key === 'company' && companySearchOpen"
            class="jf-city-inline"
            @mousedown.stop
            @click.stop
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              ref="companyInputRef"
              v-model="filters.company"
              type="text"
              class="jf-city-inline__input"
              placeholder="Şirket ara…"
              aria-label="Şirket ara"
              @keydown.esc="closeInlineSearch('company')"
            />
            <button
              type="button"
              class="jf-city-inline__clear"
              aria-label="Kapat"
              title="Kapat"
              @click="closeInlineSearch('company')"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
          <button
            v-else
            type="button"
            :data-filter-key="cat.key"
            class="jobs-chip jobs-chip--heading"
            :class="{
              'is-open': activeFilterCategory === cat.key,
              'is-active': cat.count > 0
            }"
            :aria-expanded="activeFilterCategory === cat.key"
            @click="toggleFilterCategory(cat.key, $event)"
          >
            <span>{{ cat.label }}</span>
            <span v-if="cat.count > 0" class="jobs-chip__count">{{ cat.count }}</span>
            <svg
              v-if="cat.key !== 'city' && cat.key !== 'company'"
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="jobs-chip__chevron"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          <Transition name="jf-morph">
            <div v-if="activeFilterCategory === cat.key" class="jf-popover jf-popover--morph" @mousedown.stop @click.stop @mouseleave="resetMenuPill">
              <div class="jf-popover__divider"></div>

              <div v-if="cat.key === 'date'" class="jf-popover__list sliding-menu">
                <div v-if="menuPill.visible" class="sliding-menu__pill" :style="{ transform: `translateY(${menuPill.top}px)`, height: `${menuPill.height}px` }"></div>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input v-model="filters.dateRange" type="radio" value="all" />
                  <span>Tüm tarihler</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input v-model="filters.dateRange" type="radio" value="24h" />
                  <span>Son 24 saat</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input v-model="filters.dateRange" type="radio" value="7d" />
                  <span>Son 7 gün</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input v-model="filters.dateRange" type="radio" value="30d" />
                  <span>Son 30 gün</span>
                </label>
              </div>

              <div v-else-if="cat.key === 'workplace'" class="jf-popover__list sliding-menu">
                <div v-if="menuPill.visible" class="sliding-menu__pill" :style="{ transform: `translateY(${menuPill.top}px)`, height: `${menuPill.height}px` }"></div>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.workplaceTypes.includes('on_site')"
                    @change="toggleArrayFilter(filters.workplaceTypes, 'on_site')"
                  />
                  <span>Ofis</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.workplaceTypes.includes('hybrid')"
                    @change="toggleArrayFilter(filters.workplaceTypes, 'hybrid')"
                  />
                  <span>Hibrit</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.workplaceTypes.includes('remote')"
                    @change="toggleArrayFilter(filters.workplaceTypes, 'remote')"
                  />
                  <span>Uzaktan</span>
                </label>
              </div>

              <div v-else-if="cat.key === 'experience'" class="jf-popover__list sliding-menu">
                <div v-if="menuPill.visible" class="sliding-menu__pill" :style="{ transform: `translateY(${menuPill.top}px)`, height: `${menuPill.height}px` }"></div>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.experienceLevels.includes('entry')"
                    @change="toggleArrayFilter(filters.experienceLevels, 'entry')"
                  />
                  <span>Giriş / Junior</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.experienceLevels.includes('mid')"
                    @change="toggleArrayFilter(filters.experienceLevels, 'mid')"
                  />
                  <span>Orta / Uzman</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.experienceLevels.includes('senior')"
                    @change="toggleArrayFilter(filters.experienceLevels, 'senior')"
                  />
                  <span>Kıdemli / Senior</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.experienceLevels.includes('manager')"
                    @change="toggleArrayFilter(filters.experienceLevels, 'manager')"
                  />
                  <span>Yönetici / Lead</span>
                </label>
              </div>

              <div v-else-if="cat.key === 'employment'" class="jf-popover__list sliding-menu">
                <div v-if="menuPill.visible" class="sliding-menu__pill" :style="{ transform: `translateY(${menuPill.top}px)`, height: `${menuPill.height}px` }"></div>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.employmentTypes.includes('full_time')"
                    @change="toggleArrayFilter(filters.employmentTypes, 'full_time')"
                  />
                  <span>Tam zamanlı</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.employmentTypes.includes('part_time')"
                    @change="toggleArrayFilter(filters.employmentTypes, 'part_time')"
                  />
                  <span>Yarı zamanlı</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.employmentTypes.includes('contract')"
                    @change="toggleArrayFilter(filters.employmentTypes, 'contract')"
                  />
                  <span>Sözleşmeli</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.employmentTypes.includes('internship')"
                    @change="toggleArrayFilter(filters.employmentTypes, 'internship')"
                  />
                  <span>Staj</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.employmentTypes.includes('freelance')"
                    @change="toggleArrayFilter(filters.employmentTypes, 'freelance')"
                  />
                  <span>Freelance</span>
                </label>
              </div>

              <div v-else-if="cat.key === 'city'" class="jf-popover__list jf-popover__list--scroll sliding-menu">
                <div v-if="menuPill.visible" class="sliding-menu__pill" :style="{ transform: `translateY(${menuPill.top}px)`, height: `${menuPill.height}px` }"></div>
                <span v-if="!cityOptions.length" class="muted small">Şehir bulunamadı.</span>
                <label v-for="city in cityOptions" :key="city" class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.cities.includes(city)"
                    @change="toggleArrayFilter(filters.cities, city)"
                  />
                  <span>{{ city }}</span>
                </label>
              </div>

              <div v-else-if="cat.key === 'company'" class="jf-popover__list jf-popover__list--scroll sliding-menu">
                <div v-if="menuPill.visible" class="sliding-menu__pill" :style="{ transform: `translateY(${menuPill.top}px)`, height: `${menuPill.height}px` }"></div>
                <span v-if="!companyOptions.length" class="muted small">Şirket bulunamadı.</span>
                <label v-for="company in companyOptions" :key="company" class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.companies.includes(company)"
                    @change="toggleArrayFilter(filters.companies, company)"
                  />
                  <span>{{ company }}</span>
                </label>
              </div>
            </div>
          </Transition>
        </div>

        <template v-if="auth.isCandidate">
          <button
            type="button"
            class="jobs-chip jobs-chip--icon"
            :class="{ 'is-active': activityFilters.includes('saved') }"
            title="Kaydedilenler"
            aria-label="Kaydedilenler"
            @click="toggleArrayFilter(activityFilters, 'saved')"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" :fill="activityFilters.includes('saved') ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
            </svg>
            <span class="jobs-chip__count">{{ savedJobIds.size }}</span>
          </button>
          <button
            type="button"
            class="jobs-chip jobs-chip--icon"
            :class="{ 'is-active': activityFilters.includes('viewed') }"
            title="Görüntülenenler"
            aria-label="Görüntülenenler"
            @click="toggleArrayFilter(activityFilters, 'viewed')"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            <span class="jobs-chip__count">{{ dbViewedJobIds.size }}</span>
          </button>
          <button
            type="button"
            class="jobs-chip jobs-chip--icon"
            :class="{ 'is-active': activityFilters.includes('cv') }"
            title="CV Oluşturulanlar"
            aria-label="CV Oluşturulanlar"
            @click="toggleArrayFilter(activityFilters, 'cv')"
          >
            <span class="mono" style="font-weight: 700; font-size: 0.76rem">CV</span>
            <span class="jobs-chip__count">{{ cvGeneratedJobIds.size }}</span>
          </button>
        </template>
      </div>

      <div class="jobs-toolbar__sources">
        <Transition name="clear-chip">
          <button
            v-if="hasActiveFilters"
            type="button"
            class="jobs-chip jobs-chip--clear"
            @click="clearFilters"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
            <span>Tümünü temizle</span>
          </button>
        </Transition>
        <button
          type="button"
          class="jobs-chip"
          :class="{ 'is-active': activeModalFilterCount > 0 }"
          @click="filtersModalOpen = true"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="4" x2="20" y1="6" y2="6" />
            <line x1="7" x2="17" y1="12" y2="12" />
            <line x1="10" x2="14" y1="18" y2="18" />
          </svg>
          <span>Tüm Filtreler</span>
          <span v-if="activeModalFilterCount > 0" class="jobs-chip__count">{{ activeModalFilterCount }}</span>
        </button>
        <router-link v-if="auth.isEmployer" to="/jobs/new" class="btn btn--sm btn--primary">
          Yeni ilan yayınla
        </router-link>
      </div>
    </div>

    <div class="results-bar">
      <p class="small muted">
        <strong style="color: var(--ink)" class="mono">{{ sortedJobs.length }}</strong> {{ t('jobs.results') }}
        <template v-if="committedQuery || filters.city || filters.company">
          · “{{ [committedQuery, filters.city, filters.company].filter(Boolean).join(' / ') }}”
        </template>
      </p>

      <div ref="sortMenuRef" class="sort-menu">
        <button
          type="button"
          class="sort-menu__trigger"
          :aria-expanded="sortMenuOpen"
          aria-haspopup="menu"
          :disabled="loading || locating"
          @click="sortMenuOpen = !sortMenuOpen"
        >
          <span class="muted">{{ t('sort.label') }}</span>
          <strong>{{ locating ? '…' : activeSortLabel }}</strong>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        <Transition name="sort-menu">
          <div v-if="sortMenuOpen" class="sort-menu__popover" role="menu">
            <button
              v-for="option in sortOptions"
              :key="option.key"
              type="button"
              class="sort-menu__item"
              :class="{ 'is-active': sortKey === option.key }"
              role="menuitemradio"
              :aria-checked="sortKey === option.key"
              @click="selectSort(option.key)"
            >
              <span>{{ option.label }}</span>
              <svg v-if="sortKey === option.key" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m5 12 4 4 10-10" />
              </svg>
            </button>
          </div>
        </Transition>
      </div>
    </div>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="!sortedJobs.length"
      title="Aramanızla eşleşen ilan bulunamadı"
      text="Filtreleri sıfırlayabilir veya arama kriterlerini değiştirebilirsiniz."
    >
      <button type="button" class="btn btn--ghost" @click="clearFilters">Filtreleri sıfırla</button>
    </EmptyState>

    <div v-else class="jobs-split">
      <div class="jobs-split__list">
        <article
          v-for="job in displayJobs"
          :key="job.id"
          class="job-card"
          :class="{ 'is-selected': selectedJob?.id === job.id }"
          tabindex="0"
          @click="selectJobCard(job)"
          @keydown.enter="selectJobCard(job)"
        >
          <div class="job-card__top">
            <div class="job-card__lead">
              <img
                v-if="job.companyLogoUrl"
                :src="job.companyLogoUrl"
                :alt="job.company"
                class="job-card__logo"
                loading="lazy"
              />
              <div class="job-card__heading">
                <h3 class="job-card__title">{{ job.title }}</h3>
                <p class="job-card__company">{{ job.company }}</p>
                <p class="job-card__meta">{{ locationAndWorkMode(job) }}</p>
              </div>
            </div>

            <span v-if="job.match" class="job-card__score">
              <span class="job-card__score-num" :style="scoreNumberStyle(job.match.score)">{{ formatScoreOutOfTen(job.match.score) }}</span><span class="job-card__score-suffix">/10 uyum</span>
            </span>
          </div>

          <div v-if="(job.skills ?? []).length" class="skills" style="margin-top: 10px">
            <span v-for="skill in (job.skills ?? []).slice(0, 4)" :key="skill" class="skill">{{ skill }}</span>
            <span v-if="(job.skills ?? []).length > 4" class="skill mono">+{{ job.skills.length - 4 }}</span>
          </div>

          <div class="job-card__foot">
            <span class="small muted">
              {{ relativeDate(job.postedAt) }}
              <template v-if="job.salary"> · {{ job.salary }}</template>
              <template v-if="distanceLabel(job)"> · {{ distanceLabel(job) }}</template>
            </span>
            <Transition name="viewed-eye">
              <span
                v-if="isViewed(job.id)"
                class="job-card__viewed"
                title="Görüntülendi"
                aria-label="Görüntülendi"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              </span>
            </Transition>
          </div>
        </article>

        <div v-if="visibleCount < sortedJobs.length" class="jobs-more">
          <button type="button" class="btn jobs-more__btn" @click="showMore">
            Daha fazla
          </button>
        </div>
      </div>

      <aside
        v-if="selectedJob"
        ref="detailPanelRef"
        class="jobs-split__detail"
        aria-label="Seçili ilan önizlemesi"
      >
        <Transition name="detail-swap" mode="out-in">
          <div :key="selectedJob.id" class="jobs-detail-card">
            <div class="jobs-detail-card__head">
              <div class="jobs-detail-card__top-meta">
                <h2>{{ selectedJob.title }}</h2>
                <div class="jobs-detail-card__date-block">
                  <span class="jobs-detail-card__date">
                    {{ relativeDate(selectedJob.postedAt) }}
                    <template v-if="distanceLabel(selectedJob)"> · {{ distanceLabel(selectedJob) }}</template>
                  </span>
                  <span
                    class="jobs-detail-card__applicants"
                    :class="applicantCountValue(selectedJob, selectedMatch) === 0 ? 'is-empty' : 'has-applicants'"
                  >
                    {{ applicantCountText(selectedJob, selectedMatch) }}
                  </span>
                </div>
              </div>

              <div class="jobs-detail-card__brand">
                <img
                  v-if="selectedJob.companyLogoUrl"
                  :src="selectedJob.companyLogoUrl"
                  :alt="selectedJob.company"
                  class="jobs-detail-card__logo"
                />
                <div class="jobs-detail-card__brand-copy">
                  <p class="jobs-detail-card__company">{{ selectedJob.company }}</p>
                  <p class="jobs-detail-card__location">{{ locationAndWorkMode(selectedJob) }}</p>
                </div>
              </div>

              <div
                v-if="employmentTypeLabel(selectedJob) || experienceLevelLabel(selectedJob) || selectedJob.salary"
                class="jobs-detail-card__highlights"
              >
                <span v-if="employmentTypeLabel(selectedJob)" class="jobs-meta-tag">
                  {{ employmentTypeLabel(selectedJob) }}
                </span>
                <span v-if="experienceLevelLabel(selectedJob)" class="jobs-meta-tag">
                  {{ experienceLevelLabel(selectedJob) }}
                </span>
                <span v-if="selectedJob.salary" class="jobs-meta-tag">
                  {{ selectedJob.salary }}
                </span>
              </div>

              <div class="jobs-detail-card__actions">
                <button
                  v-if="auth.isCandidate && !applicationFor(selectedJob.id) && selectedJob.status === 'open'"
                  type="button"
                  class="btn btn--primary"
                  :disabled="applyingId === selectedJob.id"
                  @click="apply(selectedJob)"
                >
                  {{ applyingId === selectedJob.id ? 'Gönderiliyor…' : 'Hemen Başvur' }}
                </button>
                <span
                  v-else-if="auth.isCandidate && applicationFor(selectedJob.id)"
                  class="pill pill--success"
                >
                  Başvuruldu
                </span>
                <router-link
                  v-else-if="!auth.isAuthenticated && selectedJob.status === 'open'"
                  :to="{ name: 'login', query: { redirect: route.fullPath } }"
                  class="btn btn--primary"
                >
                  Başvurmak için giriş yap
                </router-link>
                <button
                  v-if="auth.isCandidate || !auth.isAuthenticated"
                  type="button"
                  class="btn btn--ghost"
                  @click="messageEmployer(selectedJob)"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                  Mesaj Gönder
                </button>
                <button
                  v-if="auth.isCandidate"
                  type="button"
                  class="btn btn--ghost btn--icon-only"
                  :class="{ 'is-saved': isSaved(selectedJob.id) }"
                  :disabled="savingJobId === selectedJob.id"
                  :title="isSaved(selectedJob.id) ? 'Kaydedildi' : 'Kaydet'"
                  :aria-label="isSaved(selectedJob.id) ? 'Kaydedildi' : 'Kaydet'"
                  @click="toggleSaveJob(selectedJob)"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" :fill="isSaved(selectedJob.id) ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
                  </svg>
                </button>
                <button
                  type="button"
                  class="btn btn--ghost btn--icon-only"
                  title="Bağlantıyı kopyala"
                  aria-label="Bağlantıyı kopyala"
                  @click="copyJobLink(selectedJob)"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                  </svg>
                </button>
                <router-link
                  v-if="isOwner(selectedJob)"
                  :to="{ name: 'job-applicants', params: { id: selectedJob.id } }"
                  class="btn btn--ghost"
                >
                  Başvuranlar
                </router-link>
              </div>
            </div>

            <div v-if="auth.isCandidate && (selectedMatch || selectedJob.match)" class="jobs-detail-card__score stack-sm">
              <ScoreMeter
                :score="(selectedMatch || selectedJob.match).score"
                :components="(selectedMatch || selectedJob.match).components"
                tone="olive"
              />
            </div>
            <div v-else-if="auth.isCandidate && matchLoading" class="jobs-detail-card__score">
              <div class="skeleton skeleton--line" style="width: 60%"></div>
            </div>

            <div class="jobs-detail-card__body stack">
              <SkillList
                v-if="(selectedJob.skills ?? []).length"
                :skills="selectedJob.skills"
                :missing-skills="auth.isCandidate ? (selectedMatch || selectedJob.match)?.missingSkills ?? [] : []"
                label="Aranan Yetkinlikler"
              />

              <div>
                <p class="skill-list-label">İlan Açıklaması</p>
                <p v-if="selectedJob.description" class="detail-body" style="white-space: pre-line">
                  {{ selectedJob.description }}
                </p>
                <p v-else class="muted small">Bu ilan için detaylı metin girilmemiş.</p>
              </div>
            </div>
          </div>
        </Transition>
      </aside>
    </div>
    </div>

    <el-dialog
      v-model="filtersModalOpen"
      title="İlan filtreleri"
      width="min(520px, 94vw)"
      align-center
    >
      <div class="jobs-filter-modal">
        <div v-if="auth.isCandidate" class="jf-section">
          <h4 class="jf-section__title">Aktivite</h4>
          <div class="jf-grid">
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="activityFilters.includes('saved')"
                @change="toggleArrayFilter(activityFilters, 'saved')"
              />
              <span>Kaydedilenler</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="activityFilters.includes('viewed')"
                @change="toggleArrayFilter(activityFilters, 'viewed')"
              />
              <span>Görüntülenenler</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="activityFilters.includes('cv')"
                @change="toggleArrayFilter(activityFilters, 'cv')"
              />
              <span>CV Oluşturulanlar</span>
            </label>
          </div>
        </div>

        <div v-if="searchHistory.length || suggestedSkillTags.length" class="jf-section">
          <h4 class="jf-section__title">{{ searchHistory.length ? 'Son aramalarına göre önerilenler' : 'Aramana göre önerilenler' }}</h4>
          <div class="jf-pills">
            <button
              v-for="item in (searchHistory.length ? searchHistory : suggestedSkillTags)"
              :key="item"
              type="button"
              class="jobs-chip"
              :class="{ 'is-active': filters.q.toLocaleLowerCase('tr-TR').includes(item.toLocaleLowerCase('tr-TR')) }"
              @click="toggleSuggestedSkill(item)"
            >
              {{ item }}
            </button>
          </div>
        </div>

        <div class="jf-section">
          <h4 class="jf-section__title">Yayınlanma tarihi</h4>
          <div class="jf-grid">
            <label class="jf-choice">
              <input v-model="filters.dateRange" type="radio" value="all" />
              <span>Tüm tarihler</span>
            </label>
            <label class="jf-choice">
              <input v-model="filters.dateRange" type="radio" value="30d" />
              <span>Son 30 gün</span>
            </label>
            <label class="jf-choice">
              <input v-model="filters.dateRange" type="radio" value="7d" />
              <span>Son 7 gün</span>
            </label>
            <label class="jf-choice">
              <input v-model="filters.dateRange" type="radio" value="24h" />
              <span>Son 24 saat</span>
            </label>
          </div>
        </div>

        <div class="jf-section">
          <h4 class="jf-section__title">Çalışma modeli</h4>
          <div class="jf-grid">
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.workplaceTypes.includes('hybrid')"
                @change="toggleArrayFilter(filters.workplaceTypes, 'hybrid')"
              />
              <span>Hibrit</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.workplaceTypes.includes('on_site')"
                @change="toggleArrayFilter(filters.workplaceTypes, 'on_site')"
              />
              <span>Ofis</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.workplaceTypes.includes('remote')"
                @change="toggleArrayFilter(filters.workplaceTypes, 'remote')"
              />
              <span>Uzaktan</span>
            </label>
          </div>
        </div>

        <div class="jf-section">
          <h4 class="jf-section__title">Deneyim seviyesi</h4>
          <div class="jf-grid">
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.experienceLevels.includes('entry')"
                @change="toggleArrayFilter(filters.experienceLevels, 'entry')"
              />
              <span>Giriş / Junior</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.experienceLevels.includes('mid')"
                @change="toggleArrayFilter(filters.experienceLevels, 'mid')"
              />
              <span>Orta / Uzman</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.experienceLevels.includes('senior')"
                @change="toggleArrayFilter(filters.experienceLevels, 'senior')"
              />
              <span>Kıdemli / Senior</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.experienceLevels.includes('manager')"
                @change="toggleArrayFilter(filters.experienceLevels, 'manager')"
              />
              <span>Yönetici / Lead</span>
            </label>
          </div>
        </div>

        <div class="jf-section">
          <h4 class="jf-section__title">Çalışma şekli</h4>
          <div class="jf-grid">
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.employmentTypes.includes('full_time')"
                @change="toggleArrayFilter(filters.employmentTypes, 'full_time')"
              />
              <span>Tam zamanlı</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.employmentTypes.includes('part_time')"
                @change="toggleArrayFilter(filters.employmentTypes, 'part_time')"
              />
              <span>Yarı zamanlı</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.employmentTypes.includes('contract')"
                @change="toggleArrayFilter(filters.employmentTypes, 'contract')"
              />
              <span>Sözleşmeli</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.employmentTypes.includes('internship')"
                @change="toggleArrayFilter(filters.employmentTypes, 'internship')"
              />
              <span>Staj</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.employmentTypes.includes('freelance')"
                @change="toggleArrayFilter(filters.employmentTypes, 'freelance')"
              />
              <span>Freelance</span>
            </label>
          </div>
        </div>

        <div v-if="cityOptions.length" class="jf-section">
          <h4 class="jf-section__title">Şehir</h4>
          <div class="jf-grid">
            <label v-for="city in cityOptions.slice(0, 8)" :key="city" class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.cities.includes(city)"
                @change="toggleArrayFilter(filters.cities, city)"
              />
              <span>{{ city }}</span>
            </label>
          </div>
        </div>

        <div v-if="companyOptions.length" class="jf-section">
          <h4 class="jf-section__title">Şirket</h4>
          <div class="jf-grid">
            <label v-for="company in companyOptions" :key="company" class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.companies.includes(company)"
                @change="toggleArrayFilter(filters.companies, company)"
              />
              <span>{{ company }}</span>
            </label>
          </div>
        </div>
      </div>

      <template #footer>
        <div class="jf-footer">
          <button type="button" class="btn btn--ghost" @click="clearFilters">Sıfırla</button>
          <button type="button" class="btn btn--primary" @click="filtersModalOpen = false">
            Sonuçları göster ({{ sortedJobs.length }})
          </button>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.jobs-chip--heading {
  height: 33px;
  white-space: nowrap;
  position: relative;
  z-index: 85;
  width: 100%;
  justify-content: space-between;
}

.jobs-chip--heading.is-open {
  border-color: transparent;
  background: transparent;
  color: var(--ink);
  box-shadow: none;
}

.jobs-chip__chevron {
  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.jobs-chip--heading.is-open .jobs-chip__chevron {
  transform: rotate(180deg);
}

.jf-dropdown {
  position: relative;
  z-index: 1;
  height: 33px;
  flex-shrink: 0;
  transition: width 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.jf-dropdown.is-open {
  z-index: 70;
}

.jf-city-inline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 33px;
  width: 100%;
  padding: 0 6px 0 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--accent);
  background: var(--surface);
  color: var(--muted);
  box-shadow: 0 0 0 2px var(--accent-soft);
}

.jf-city-inline__input {
  width: 100%;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 0.82rem;
  outline: none;
}

.jf-city-inline__input::placeholder {
  color: var(--muted);
}

.jf-city-inline__clear {
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  padding: 0;
  flex-shrink: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition: color 140ms ease, background 140ms ease;
}

.jf-city-inline__clear:hover {
  color: var(--ink);
  background: var(--surface-2);
}

.jf-popover {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 80;
  width: 100%;
  min-width: 0;
  padding: 33px 0 0;
  border-radius: var(--radius-sm);
  border: 1px solid var(--accent);
  background: var(--surface);
  box-shadow: var(--shadow-md);
  transform-origin: top left;
  overflow: hidden;
  pointer-events: auto;
  cursor: default;
  user-select: none;
}

.jf-popover__divider {
  height: 1px;
  background: var(--line);
}

.jf-popover__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px;
}

.jf-morph-enter-active,
.jf-morph-leave-active {
  transition:
    max-height 240ms cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 240ms ease;
  max-height: 220px;
}

.jf-morph-enter-active .jf-popover__list,
.jf-morph-leave-active .jf-popover__list {
  transition: opacity 160ms ease;
}

.jf-morph-enter-from,
.jf-morph-leave-to {
  max-height: 33px;
}

.jf-morph-enter-from .jf-popover__list,
.jf-morph-leave-to .jf-popover__list {
  opacity: 0;
}

.sliding-menu {
  position: relative;
}

.sliding-menu__pill {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  border-radius: 8px;
  background: var(--surface-2);
  pointer-events: none;
  z-index: 0;
  transition:
    transform 190ms cubic-bezier(0.22, 1, 0.36, 1),
    height 190ms cubic-bezier(0.22, 1, 0.36, 1);
}

.sliding-menu > .jf-choice {
  position: relative;
  z-index: 1;
}

.sliding-menu > .jf-choice:hover {
  background: transparent;
}

.jf-popover__list--scroll {
  max-height: 240px;
  overflow-y: auto;
  padding: 6px 8px 6px 6px;
}

.jf-pop-enter-active,
.jf-pop-leave-active {
  transition:
    opacity 180ms ease,
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.jf-pop-leave-active {
  pointer-events: none;
}

.jf-pop-enter-from,
.jf-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px) scaleY(0.82);
}

.job-card__viewed {
  margin-left: auto;
  display: inline-grid;
  place-items: center;
  color: var(--muted);
  opacity: 0.78;
  flex-shrink: 0;
}

.jobs-filter-modal {
  display: flex;
  flex-direction: column;
  gap: 18px;
  max-height: 62vh;
  overflow-y: auto;
  padding-right: 4px;
}

.jf-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line);
}

.jf-section:last-child {
  border-bottom: 0;
  padding-bottom: 0;
}

.jf-section__title {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--ink);
}

.jf-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.jf-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
}

@media (max-width: 520px) {
  .jf-grid {
    grid-template-columns: 1fr;
  }
}

.jf-choice {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border-radius: 6px;
  font-size: 0.86rem;
  color: var(--ink-2);
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}

.jf-choice:hover {
  background: var(--surface-2);
  color: var(--ink);
}

.jf-choice input {
  cursor: pointer;
  flex-shrink: 0;
}

.jf-switches {
  gap: 12px;
}

.jf-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ink);
  cursor: pointer;
}

.jf-toggle {
  appearance: none;
  position: relative;
  width: 42px;
  height: 24px;
  border-radius: 999px;
  background: var(--line-strong);
  cursor: pointer;
  transition: background 180ms ease;
  flex-shrink: 0;
}

.jf-toggle::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: var(--shadow-xs);
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.jf-toggle:checked {
  background: var(--accent);
}

.jf-toggle:checked::after {
  transform: translateX(18px);
}

.jf-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
}

.jobs-activity-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0 6px;
}

.jobs-activity-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink-2);
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
  box-shadow: var(--shadow-xs);
  transition: border-color 140ms ease, background 140ms ease, color 140ms ease, box-shadow 140ms ease;
}

.jobs-activity-tab:hover {
  border-color: var(--line-strong);
  color: var(--ink);
}

.jobs-activity-tab.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

.clear-chip-enter-active,
.clear-chip-leave-active {
  transition:
    opacity 180ms ease,
    transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
  transform-origin: right center;
}

.clear-chip-enter-from,
.clear-chip-leave-to {
  opacity: 0;
  transform: translateX(8px) scale(0.88);
}

.jobs-chip--clear {
  border-color: rgba(239, 68, 68, 0.35);
  color: var(--danger, #dc2626);
  background: rgba(239, 68, 68, 0.08);
}

.jobs-chip--icon {
  gap: 5px;
  padding-inline: 10px;
}

.btn--icon-only {
  width: 36px;
  height: 36px;
  padding: 0;
  display: inline-grid;
  place-items: center;
}

.btn--icon-only.is-saved {
  color: var(--accent);
}

.search-capsule-wrap {
  position: relative;
}

.search-history-popover {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 75;
  padding: 6px;
  border-radius: var(--radius-md);
  border: 1px solid var(--line-strong);
  background: var(--surface);
  box-shadow: var(--shadow-md);
}

.search-history-popover__head {
  padding: 4px 10px 6px;
}

.search-history-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 8px;
  cursor: pointer;
  transition: background 140ms ease;
}

.search-history-row:hover {
  background: var(--surface-2);
}

.search-history-row__text {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 0.86rem;
  color: var(--ink);
}

.search-history-row__del {
  border: 0;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  font-size: 1rem;
  line-height: 1;
  padding: 0 4px;
}

.search-history-row__del:hover {
  color: var(--ink);
}
</style>
