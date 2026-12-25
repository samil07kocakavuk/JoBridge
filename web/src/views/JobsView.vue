<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  applyResearchOpportunity,
  applyToJob,
  getJobMatch,
  getProfile,
  getRecommendedJobs,
  getResearchMeta,
  importJoobleJobs,
  listApplications,
  listJobActivities,
  listJobs,
  listResearchOpportunities,
  recordJobView,
  saveJob,
  saveResearchOpportunity,
  unsaveJob,
  unsaveResearchOpportunity
} from '../api';
import { useAuthStore } from '../stores/auth';
import { useLocale } from '../composables/useLocale';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import { confirmApplyPrivacyDisclosure } from '../composables/useApplyPrivacyPrompt';
import { useUnitSystem } from '../composables/useUnitSystem';
import { useViewedJobs } from '../composables/useViewedJobs';
import { useJobSearchHistory } from '../composables/useJobSearchHistory';
import { formatRelativeDate, useDateFormat } from '../composables/useDateFormat';
import { coordsForCity, distanceKm } from '../utils/geo';
import EmptyState from '../components/EmptyState.vue';
import MatchGauge from '../components/MatchGauge.vue';
import SkillList from '../components/SkillList.vue';
import PublicHeader from '../components/PublicHeader.vue';
import SmartJobSearchBar from '../components/SmartJobSearchBar.vue';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { t, locale } = useLocale();
const { formatDate: formatPrefDate } = useDateFormat();
const { formatDistanceKm } = useUnitSystem();
const { markJobViewed, isJobViewed } = useViewedJobs();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();

const listingScope = ref(route.query.scope === 'academy' ? 'academy' : 'jobs');
const isAcademyScope = computed(() => listingScope.value === 'academy');
const researchItems = ref([]);
const researchMeta = ref({ fields: [], countries: [], types: [] });
const researchLoading = ref(false);
const researchLoaded = ref(false);
const hasLoadedJobsOnce = ref(false);
const hasLoadedAcademyOnce = ref(false);
const selectedResearchId = ref(typeof route.query.research === 'string' ? route.query.research : '');
const savingResearchId = ref('');
const applyingResearchId = ref('');
const researchNoteOpen = ref(false);
const researchNote = ref('');
const researchSortKey = ref('deadline');
const researchFilters = reactive({
  fields: [],
  countries: [],
  types: [],
  workplaceTypes: [],
  savedOnly: false
});

const activityFilters = ref([]);
const savedJobIds = ref(new Set());
const dbViewedJobIds = ref(new Set());
const cvGeneratedJobIds = ref(new Set());
const savingJobId = ref('');

const { searchHistory, saveSearchHistory } = useJobSearchHistory();
const committedQuery = ref(String(route.query.q ?? '').trim());

const selectedMatch = ref(null);
const matchLoading = ref(false);
const detailPanelRef = ref(null);
const detailCardRef = ref(null);
const detailHeadRef = ref(null);
const detailBodyRef = ref(null);
const detailBodyInnerRef = ref(null);
const detailCardHeight = ref(0);
const detailHeightReady = ref(false);
let detailResizeObserver = null;
let detailHeightRaf = null;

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
  if (isOnsiteJob(job)) parts.push('iş yerinde yerinde ofis on-site onsite');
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

const VIRTUAL_CITY_LABELS = new Set(['evden çalışmak', 'uzaktan', 'remote', 'hibrit', 'hybrid']);

function isVirtualCityLabel(value) {
  return VIRTUAL_CITY_LABELS.has(String(value ?? '').trim().toLocaleLowerCase('tr'));
}

const cityOptions = computed(() => {
  const set = new Set();
  for (const job of jobs.value) {
    const c = String(job.city ?? '').trim();
    if (c && !isVirtualCityLabel(c)) set.add(c);
  }
  return [...set].sort((a, b) => a.localeCompare(b, locale.value || 'tr'));
});

const companyOptions = computed(() => {
  const counts = new Map();
  for (const job of jobs.value) {
    const c = String(job.company ?? '').trim();
    if (!c || c.toLowerCase().includes('gizli')) continue;
    counts.set(c, (counts.get(c) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], locale.value || 'tr'))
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

function academyInitials(item) {
  const words = String(item?.institution?.name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return String(words[0] ?? 'AK').slice(0, 2).toUpperCase();
}

function academyLocationText(item) {
  const loc = [item?.city, item?.country].filter(Boolean).join(', ');
  const mode = item?.remote ? 'Uzaktan' : 'İş yerinde';
  return loc ? `${loc} · ${mode}` : mode;
}

function formatAcademyDeadline(value) {
  if (!value) return 'Tarih belirtilmedi';
  return formatPrefDate(value);
}

function academyHighlights(item) {
  if (!item) return [];
  const list = [];
  if (item.type) list.push({ key: `type:${item.type}`, label: item.type });
  if (item.field) list.push({ key: `field:${item.field}`, label: item.field });
  if (item.degreeLevel) list.push({ key: `deg:${item.degreeLevel}`, label: item.degreeLevel });
  if (item.language) list.push({ key: `lang:${item.language}`, label: item.language });
  if (item.funding) list.push({ key: `fund:${item.funding}`, label: item.funding });
  return list;
}

function academySearchBlob(item) {
  return [
    item.title,
    item.type,
    item.field,
    item.country,
    item.city,
    item.degreeLevel,
    item.language,
    item.funding,
    item.description,
    item.institution?.name,
    item.lab?.name,
    item.lab?.piName,
    item.remote ? 'uzaktan remote' : 'iş yerinde yerinde on-site onsite'
  ]
    .filter(Boolean)
    .join(' ')
    .toLocaleLowerCase('tr-TR');
}

const filteredAcademyItems = computed(() => {
  const tokens = filters.q
    .trim()
    .toLocaleLowerCase('tr-TR')
    .split(/\s+/)
    .filter(Boolean);

  return researchItems.value.filter((item) => {
    if (researchFilters.savedOnly && !item.saved) return false;
    if (researchFilters.fields.length && !researchFilters.fields.includes(item.field)) return false;
    if (researchFilters.countries.length && !researchFilters.countries.includes(item.country)) return false;
    if (researchFilters.types.length && !researchFilters.types.includes(item.type)) return false;
    if (researchFilters.workplaceTypes.length) {
      const wantRemote = researchFilters.workplaceTypes.includes('remote');
      const wantOnsite = researchFilters.workplaceTypes.includes('on_site');
      if (item.remote && !wantRemote) return false;
      if (!item.remote && !wantOnsite) return false;
    }
    if (tokens.length) {
      const blob = academySearchBlob(item);
      if (!tokens.every((token) => blob.includes(token))) return false;
    }
    return true;
  });
});

const sortedAcademyItems = computed(() => {
  const list = [...filteredAcademyItems.value];
  if (researchSortKey.value === 'match') {
    list.sort((a, b) => {
      const diff = (b.match?.score ?? -1) - (a.match?.score ?? -1);
      if (diff !== 0) return diff;
      const da = a.deadline ? new Date(a.deadline).getTime() : Infinity;
      const db = b.deadline ? new Date(b.deadline).getTime() : Infinity;
      return da - db;
    });
  } else if (researchSortKey.value === 'institution') {
    list.sort((a, b) =>
      String(a.institution?.name ?? '').localeCompare(String(b.institution?.name ?? ''), locale.value || 'tr') ||
      String(a.title ?? '').localeCompare(String(b.title ?? ''), locale.value || 'tr')
    );
  } else if (researchSortKey.value === 'newest') {
    list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  } else {
    list.sort((a, b) => {
      const da = a.deadline ? new Date(a.deadline).getTime() : Infinity;
      const db = b.deadline ? new Date(b.deadline).getTime() : Infinity;
      if (da !== db) return da - db;
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
  }
  return list;
});

const selectedAcademyItem = computed(
  () => sortedAcademyItems.value.find((item) => item.id === selectedResearchId.value) ?? sortedAcademyItems.value[0] ?? null
);

const savedAcademyCount = computed(() => researchItems.value.filter((item) => item.saved).length);

const activeModalFilterCount = computed(() => {
  if (isAcademyScope.value) {
    let count = 0;
    count += researchFilters.fields.length;
    count += researchFilters.countries.length;
    count += researchFilters.types.length;
    count += researchFilters.workplaceTypes.length;
    if (researchFilters.savedOnly) count += 1;
    return count;
  }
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

const filterCategoryHeadings = computed(() => {
  const scopeHeading = {
    key: 'scope',
    measureKey: `scope:${listingScope.value}`,
    label: isAcademyScope.value ? 'Akademi' : 'İş İlanları',
    count: 0,
    isScope: true
  };

  if (isAcademyScope.value) {
    return [
      scopeHeading,
      { key: 'field', label: 'Alan', count: researchFilters.fields.length },
      { key: 'country', label: 'Ülke', count: researchFilters.countries.length },
      { key: 'researchType', label: 'Tür', count: researchFilters.types.length },
      { key: 'researchWorkplace', label: 'Çalışma Modeli', count: researchFilters.workplaceTypes.length }
    ];
  }

  return [
    scopeHeading,
    { key: 'date', label: 'Yayın Tarihi', count: filters.dateRange !== 'all' ? 1 : 0 },
    { key: 'workplace', label: 'Çalışma Modeli', count: filters.workplaceTypes.length },
    { key: 'experience', label: 'Deneyim Seviyesi', count: filters.experienceLevels.length },
    { key: 'employment', label: 'Çalışma Şekli', count: filters.employmentTypes.length },
    { key: 'city', label: 'Şehir', count: filters.cities.length + (filters.city.trim() ? 1 : 0) },
    { key: 'company', label: 'Şirket', count: filters.companies.length + (filters.company.trim() ? 1 : 0) }
  ];
});

const filterButtonWidths = reactive({});
const FILTER_OPEN_WIDTHS = {
  scope: 146,
  date: 158,
  workplace: 162,
  experience: 176,
  employment: 172,
  city: 170,
  company: 170,
  field: 188,
  country: 168,
  researchType: 188,
  researchWorkplace: 162
};

let filterMeasureTimer = null;

function measureFilterButtonWidths(forceReset = false) {
  if (forceReset) {
    for (const key of Object.keys(filterButtonWidths)) {
      delete filterButtonWidths[key];
    }
  }
  const buttons = filterBarRef.value?.querySelectorAll('[data-measure-key]') ?? [];
  for (const btn of buttons) {
    const key = btn.getAttribute('data-measure-key');
    if (key && (forceReset || !filterButtonWidths[key])) {
      filterButtonWidths[key] = Math.ceil(btn.getBoundingClientRect().width) + 2;
    }
  }
}

watch(locale, () => {
  if (filterMeasureTimer) window.clearTimeout(filterMeasureTimer);
  filterMeasureTimer = window.setTimeout(() => {
    filterMeasureTimer = null;
    nextTick(() => measureFilterButtonWidths(true));
  }, 60);
});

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
  const measureKey = btn?.getAttribute('data-measure-key');
  if (btn && measureKey && !filterButtonWidths[measureKey]) {
    filterButtonWidths[measureKey] = Math.ceil(btn.getBoundingClientRect().width) + 2;
  }
  if (!filters.city.trim()) citySearchOpen.value = false;
  if (!filters.company.trim()) companySearchOpen.value = false;
  activeFilterCategory.value = activeFilterCategory.value === key ? '' : key;
}

function selectListingScope(nextScope) {
  const normalized = nextScope === 'academy' ? 'academy' : 'jobs';
  activeFilterCategory.value = '';
  if (listingScope.value === normalized) return;
  listingScope.value = normalized;
  researchNoteOpen.value = false;
  researchNote.value = '';
  if (normalized === 'academy') {
    ensureResearchLoaded();
  }
  syncUrlQuery();
  nextTick(measureFilterButtonWidths);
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
  if (isAcademyScope.value) {
    const options = [
      { key: 'deadline', label: 'Son başvuru en yakın' },
      { key: 'newest', label: 'En yeni' },
      { key: 'institution', label: 'Kurum (A-Z)' }
    ];
    if (auth.isCandidate) {
      options.unshift({ key: 'match', label: t('sort.match') });
    }
    return options;
  }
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

const currentSortKey = computed(() => (isAcademyScope.value ? researchSortKey.value : sortKey.value));

const activeSortLabel = computed(() => {
  if (isAcademyScope.value) {
    return sortOptions.value.find((option) => option.key === researchSortKey.value)?.label ?? 'Son başvuru en yakın';
  }
  return sortOptions.value.find((option) => option.key === sortKey.value)?.label ?? t('sort.newest');
});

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

const activeMatch = computed(() => selectedMatch.value || selectedJob.value?.match || null);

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

const hasActiveFilters = computed(() => {
  if (isAcademyScope.value) {
    return (
      Boolean(filters.q.trim()) ||
      researchFilters.fields.length > 0 ||
      researchFilters.countries.length > 0 ||
      researchFilters.types.length > 0 ||
      researchFilters.workplaceTypes.length > 0 ||
      researchFilters.savedOnly
    );
  }
  return (
    Boolean(filters.q.trim() || filters.city.trim() || filters.company.trim()) ||
    activeModalFilterCount.value > 0 ||
    activityFilters.value.length > 0 ||
    quickFilter.value !== 'all'
  );
});

watch(
  () => route.query.scope,
  (nextScope) => {
    const normalized = nextScope === 'academy' ? 'academy' : 'jobs';
    if (normalized !== listingScope.value) {
      listingScope.value = normalized;
      if (normalized === 'academy') ensureResearchLoaded();
      nextTick(measureFilterButtonWidths);
    }
  }
);

watch(
  () => route.query.research,
  (id) => {
    if (typeof id === 'string' && id) {
      selectedResearchId.value = id;
    }
  }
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
  sortedAcademyItems,
  (list) => {
    if (!hasLoadedAcademyOnce.value || researchLoading.value) return;
    if (!list.length) {
      if (!researchItems.value.length) {
        selectedResearchId.value = '';
      }
      return;
    }
    if (!list.some((item) => item.id === selectedResearchId.value)) {
      selectedResearchId.value = list[0].id;
    }
  }
);

watch(
  sortedJobs,
  (list) => {
    if (!hasLoadedJobsOnce.value || loading.value) return;
    if (!list.length) {
      if (!jobs.value.length) {
        selectedJobId.value = '';
      }
      return;
    }
    if (!list.some((item) => item.id === selectedJobId.value)) {
      selectedJobId.value = list[0].id;
    }
  }
);

function syncUrlQuery() {
  if (route.name !== 'jobs' && route.name !== 'job-detail') return;
  const nextQuery = {};
  if (filters.q.trim()) nextQuery.q = filters.q.trim();
  if (isAcademyScope.value) {
    nextQuery.scope = 'academy';
    if (selectedResearchId.value) nextQuery.research = selectedResearchId.value;
  } else {
    if (filters.city.trim()) nextQuery.city = filters.city.trim();
    if (selectedJobId.value) nextQuery.job = selectedJobId.value;
  }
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
  return raw.replace(/\bOfis\b/g, 'İş yerinde').replace(/\bofis\b/g, 'iş yerinde');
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

const detailHighlightItems = computed(() => {
  const job = selectedJob.value;
  if (!job) return [];
  const items = [];
  const emp = employmentTypeLabel(job);
  if (emp) items.push({ key: `emp:${emp}`, label: emp });
  const exp = experienceLevelLabel(job);
  if (exp) items.push({ key: `exp:${exp}`, label: exp });
  if (job.salary) items.push({ key: `sal:${job.salary}`, label: job.salary });
  return items;
});

const appliedRankInfo = computed(() => {
  const job = selectedJob.value;
  if (!job || !auth.isCandidate) return null;
  const app = applicationFor(job.id);
  const matchObj = selectedMatch.value?.jobId === job.id ? selectedMatch.value : null;
  if (!app && !matchObj?.isApplied) return null;
  if (!matchObj || !matchObj.totalApplicants || !matchObj.rank) return null;
  return {
    rank: matchObj.rank,
    total: matchObj.totalApplicants
  };
});

function updateDetailCardHeight() {
  if (typeof window === 'undefined') return;
  if (window.innerWidth <= 1024) {
    detailCardHeight.value = 0;
    return;
  }
  const headEl = detailHeadRef.value;
  const bodyEl = detailBodyRef.value;
  const innerEl = detailBodyInnerRef.value;
  if (!headEl || !bodyEl || !innerEl) return;

  const headH = headEl.offsetHeight;
  const bodyStyles = window.getComputedStyle(bodyEl);
  const bodyPadY = (parseFloat(bodyStyles.paddingTop) || 0) + (parseFloat(bodyStyles.paddingBottom) || 0);
  const bodyH = innerEl.offsetHeight + bodyPadY;
  const maxH = Math.max(260, window.innerHeight - 54 - 52);
  const nextH = Math.min(maxH, Math.ceil(headH + bodyH + 2));
  if (nextH > 0) detailCardHeight.value = nextH;
}

function scheduleDetailCardHeight() {
  if (typeof requestAnimationFrame !== 'function') {
    updateDetailCardHeight();
    return;
  }
  if (detailHeightRaf) cancelAnimationFrame(detailHeightRaf);
  detailHeightRaf = requestAnimationFrame(() => {
    detailHeightRaf = null;
    updateDetailCardHeight();
  });
}

function bindDetailResizeObserver() {
  if (detailResizeObserver) {
    detailResizeObserver.disconnect();
  }
  if (typeof ResizeObserver !== 'function') {
    updateDetailCardHeight();
    return;
  }
  detailResizeObserver = new ResizeObserver(() => {
    scheduleDetailCardHeight();
  });
  [detailHeadRef.value, detailBodyInnerRef.value]
    .filter(Boolean)
    .forEach((node) => detailResizeObserver.observe(node));
  updateDetailCardHeight();
}

watch(
  [
    listingScope,
    () => selectedJob.value?.id,
    () => selectedAcademyItem.value?.id,
    selectedMatch,
    researchNoteOpen,
    () => auth.isCandidate && activeMatch.value
  ],
  async () => {
    await nextTick();
    bindDetailResizeObserver();
    if (!detailHeightReady.value && detailCardHeight.value > 0) {
      requestAnimationFrame(() => {
        detailHeightReady.value = true;
      });
    }
  },
  { flush: 'post', immediate: true }
);

function applicantCountValue(job, matchObj) {
  if (matchObj && typeof matchObj.totalApplicants === 'number') return matchObj.totalApplicants;
  return Number(job?.applicantCount ?? 0);
}

function applicantCountText(job, matchObj) {
  const count = applicantCountValue(job, matchObj);
  return count === 0 ? 'Henüz başvuru yok' : `${count} başvuru`;
}

async function copyTextWithFallback(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback.
    }
  }
  const input = document.createElement('input');
  input.value = text;
  input.setAttribute('readonly', '');
  input.style.position = 'fixed';
  input.style.opacity = '0';
  document.body.appendChild(input);
  input.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } finally {
    input.remove();
  }
  return ok;
}

async function copyJobLink(job) {
  if (!job?.id) return;
  const resolved = router.resolve({ name: 'jobs', query: { job: job.id } });
  const url = `${window.location.origin}${resolved.href}`;
  if (await copyTextWithFallback(url)) {
    ElMessage.success('İlan bağlantısı kopyalandı');
  } else {
    ElMessage.error('Bağlantı kopyalanamadı');
  }
}

async function messageEmployer(job) {
  if (!job?.id) return;
  if (job.source !== 'internal') {
    ElMessage.info('Harici kaynaklı ilanlarda platform içi mesajlaşma kullanılamaz.');
    return;
  }
  const existing = applicationFor(job.id);
  if (!auth.isAuthenticated) {
    router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }
  if (verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('Mesaj göndermek'))) return;
  router.push({
    name: 'messages',
    query: existing ? { applicationId: existing.id } : { jobId: job.id }
  });
}

function workModeLabel(job) {
  if (isRemoteJob(job)) return 'Uzaktan';
  if (isHybridJob(job)) return 'Hibrit';
  return 'İş yerinde';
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

async function ensureResearchLoaded(force = false) {
  if (researchLoaded.value && !force) return;
  researchLoading.value = true;
  let loaded = false;
  try {
    const [items, metaData] = await Promise.all([
      listResearchOpportunities({ limit: 100 }),
      getResearchMeta()
    ]);
    researchItems.value = Array.isArray(items) ? items : [];
    researchMeta.value = metaData || { fields: [], countries: [], types: [] };
    researchLoaded.value = true;
    hasLoadedAcademyOnce.value = true;
    loaded = true;
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    researchLoading.value = false;
  }
  if (loaded) {
    await nextTick();
    if (isAcademyScope.value) syncUrlQuery();
  }
}

async function selectAcademyCard(item) {
  if (!item?.id) return;
  selectedResearchId.value = item.id;
  researchNoteOpen.value = false;
  researchNote.value = '';
  syncUrlQuery();
  if (typeof window !== 'undefined' && window.innerWidth <= 1024) {
    await nextTick();
    detailPanelRef.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

async function toggleSaveAcademyItem(item) {
  if (!item?.id) return;
  savingResearchId.value = item.id;
  try {
    if (item.saved) {
      await unsaveResearchOpportunity(item.id);
      item.saved = false;
    } else {
      await saveResearchOpportunity(item.id);
      item.saved = true;
    }
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingResearchId.value = '';
  }
}

async function copyAcademyLink(item) {
  if (!item?.id) return;
  const resolved = router.resolve({ name: 'jobs', query: { scope: 'academy', research: item.id } });
  const url = `${window.location.origin}${resolved.href}`;
  if (await copyTextWithFallback(url)) {
    ElMessage.success('Fırsat bağlantısı kopyalandı');
  } else {
    ElMessage.error('Bağlantı kopyalanamadı');
  }
}

async function applyAcademyItem(item) {
  if (!item?.id || item.applicationStatus || applyingResearchId.value || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('Akademik ilana başvurmak'))) return;
  applyingResearchId.value = item.id;
  try {
    await applyResearchOpportunity(item.id, researchNote.value.trim());
    item.applicationStatus = 'applied';
    researchNoteOpen.value = false;
    researchNote.value = '';
    ElMessage.success('Akademik fırsata başvurun alındı');
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    applyingResearchId.value = '';
  }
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
  loading.value = true;
  visibleCount.value = 15;
  let loaded = false;
  try {
    await syncSearchJobs();
    jobs.value = await listJobs({});
    hasLoadedJobsOnce.value = true;
    loaded = true;
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
  if (loaded) {
    await nextTick();
    if (!isAcademyScope.value) syncUrlQuery();
  }
}

async function loadRecommended({ silent = false } = {}) {
  if (!auth.isCandidate) return false;
  loading.value = true;
  visibleCount.value = 15;
  let loaded = false;
  try {
    await syncSearchJobs();
    const result = await getRecommendedJobs({});
    jobs.value = result.jobs;
    hasLoadedJobsOnce.value = true;
    loaded = true;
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
    if (loaded) {
      await nextTick();
      if (!isAcademyScope.value) syncUrlQuery();
    }
  }
}

function runSearch() {
  committedQuery.value = filters.q.trim();
  if (committedQuery.value) saveSearchHistory(committedQuery.value);
  if (isAcademyScope.value) {
    syncUrlQuery();
    return ensureResearchLoaded(true);
  }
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
  if (isAcademyScope.value) {
    researchSortKey.value = key;
    return;
  }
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
  if (!job?.id || applyingId.value || applicationFor(job.id) || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('İlana başvurmak'))) return;
  if (!(await confirmApplyPrivacyDisclosure(job))) return;
  applyingId.value = job.id;
  try {
    const application = await applyToJob(job.id);
    applications.value = [...applications.value, application];
    cvGeneratedJobIds.value = new Set([...cvGeneratedJobIds.value, job.id]);
    job.applicantCount = Number(job.applicantCount ?? 0) + 1;
    if (selectedJob.value?.id === job.id) {
      getJobMatch(job.id)
        .then((res) => {
          selectedMatch.value = res;
          if (typeof res?.totalApplicants === 'number') {
            job.applicantCount = res.totalApplicants;
          }
        })
        .catch(() => {});
    }
    ElMessage.success('Başvurunuz alındı ve bu ilana özel CV’niz otomatik oluşturuldu');
  } catch (error) {
    if (error?.code === 'EMAIL_VERIFICATION_REQUIRED') {
      // Verification modal is triggered automatically by client.js
    } else if (error.payload?.error?.code === 'CV_REQUIRED') {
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
  if (isAcademyScope.value) {
    researchFilters.fields = [];
    researchFilters.countries = [];
    researchFilters.types = [];
    researchFilters.workplaceTypes = [];
    researchFilters.savedOnly = false;
    syncUrlQuery();
    return;
  }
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
  window.addEventListener('resize', scheduleDetailCardHeight);
  nextTick(measureFilterButtonWidths);
  if (isAcademyScope.value) {
    ensureResearchLoaded();
  }
  loadApplications();
  loadActivities();
  await loadDefaultJobs();
});

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', handleSortOutside);
  window.removeEventListener('keydown', handleSortKeydown);
  window.removeEventListener('resize', scheduleDetailCardHeight);
  if (filterMeasureTimer) window.clearTimeout(filterMeasureTimer);
  if (detailResizeObserver) detailResizeObserver.disconnect();
  if (detailHeightRaf) cancelAnimationFrame(detailHeightRaf);
});
</script>

<template>
  <div :class="{ 'public-shell': !auth.isAuthenticated }">
    <PublicHeader v-if="!auth.isAuthenticated" :redirect="route.fullPath" />
    <div class="page page--jobs" :class="{ 'public-shell__main': !auth.isAuthenticated }">
      <SmartJobSearchBar
        v-model="filters.q"
        :disabled="loading"
        :aria-label="
          isAcademyScope
            ? 'Başlık, alan, kurum, laboratuvar, ülke veya burs ara'
            : 'Pozisyon, şirket, şehir, yetkinlik, maaş veya çalışma şekli ara'
        "
        :placeholder="
          isAcademyScope
            ? 'Başlık, alan, kurum, laboratuvar, ülke veya burs ara…'
            : 'Pozisyon, şirket, şehir, yetkinlik, maaş veya çalışma şekli ara…'
        "
        @search="runSearch"
      />

    <div class="jobs-toolbar">
      <div ref="filterBarRef" class="jobs-chips" role="toolbar" aria-label="Filtre başlıkları">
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
          :style="{
            minWidth:
              activeFilterCategory === cat.key ||
              (cat.key === 'city' && citySearchOpen) ||
              (cat.key === 'company' && companySearchOpen)
                ? `${Math.max(FILTER_OPEN_WIDTHS[cat.key] ?? 180, filterButtonWidths[cat.measureKey || cat.key] ?? 0)}px`
                : filterButtonWidths[cat.measureKey || cat.key]
                  ? `${filterButtonWidths[cat.measureKey || cat.key]}px`
                  : undefined
          }"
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
              :aria-label="t('common.close')"
              :title="t('common.close')"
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
              :aria-label="t('common.close')"
              :title="t('common.close')"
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
            :data-measure-key="cat.measureKey || cat.key"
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

              <div v-if="cat.key === 'scope'" class="jf-popover__list sliding-menu" role="radiogroup" :aria-label="t('ui.ilan_turu_1c1c')">
                <div v-if="menuPill.visible" class="sliding-menu__pill" :style="{ transform: `translateY(${menuPill.top}px)`, height: `${menuPill.height}px` }"></div>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input type="radio" name="jobs-scope-popover" :checked="!isAcademyScope" @change="selectListingScope('jobs')" />
                  <span>{{ t('ui.is_ilanlari_18ph') }}</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input type="radio" name="jobs-scope-popover" :checked="isAcademyScope" @change="selectListingScope('academy')" />
                  <span>{{ t('ui.akademi_bt7a') }}</span>
                </label>
              </div>

              <div v-else-if="cat.key === 'field'" class="jf-popover__list jf-popover__list--scroll sliding-menu">
                <div v-if="menuPill.visible" class="sliding-menu__pill" :style="{ transform: `translateY(${menuPill.top}px)`, height: `${menuPill.height}px` }"></div>
                <span v-if="!researchMeta.fields?.length" class="muted small">Alan bulunamadı.</span>
                <label v-for="field in researchMeta.fields" :key="field" class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="researchFilters.fields.includes(field)"
                    @change="toggleArrayFilter(researchFilters.fields, field)"
                  />
                  <span>{{ field }}</span>
                </label>
              </div>

              <div v-else-if="cat.key === 'country'" class="jf-popover__list jf-popover__list--scroll sliding-menu">
                <div v-if="menuPill.visible" class="sliding-menu__pill" :style="{ transform: `translateY(${menuPill.top}px)`, height: `${menuPill.height}px` }"></div>
                <span v-if="!researchMeta.countries?.length" class="muted small">Ülke bulunamadı.</span>
                <label v-for="country in researchMeta.countries" :key="country" class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="researchFilters.countries.includes(country)"
                    @change="toggleArrayFilter(researchFilters.countries, country)"
                  />
                  <span>{{ country }}</span>
                </label>
              </div>

              <div v-else-if="cat.key === 'researchType'" class="jf-popover__list jf-popover__list--scroll sliding-menu">
                <div v-if="menuPill.visible" class="sliding-menu__pill" :style="{ transform: `translateY(${menuPill.top}px)`, height: `${menuPill.height}px` }"></div>
                <span v-if="!researchMeta.types?.length" class="muted small">Tür bulunamadı.</span>
                <label v-for="rtype in researchMeta.types" :key="rtype" class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="researchFilters.types.includes(rtype)"
                    @change="toggleArrayFilter(researchFilters.types, rtype)"
                  />
                  <span>{{ rtype }}</span>
                </label>
              </div>

              <div v-else-if="cat.key === 'researchWorkplace'" class="jf-popover__list sliding-menu">
                <div v-if="menuPill.visible" class="sliding-menu__pill" :style="{ transform: `translateY(${menuPill.top}px)`, height: `${menuPill.height}px` }"></div>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="researchFilters.workplaceTypes.includes('on_site')"
                    @change="toggleArrayFilter(researchFilters.workplaceTypes, 'on_site')"
                  />
                  <span>{{ t('ui.is_yerinde_4o2j') }}</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="researchFilters.workplaceTypes.includes('remote')"
                    @change="toggleArrayFilter(researchFilters.workplaceTypes, 'remote')"
                  />
                  <span>{{ t('ui.uzaktan_schv') }}</span>
                </label>
              </div>

              <div v-else-if="cat.key === 'date'" class="jf-popover__list sliding-menu" role="radiogroup" aria-label="Yayın Tarihi">
                <div v-if="menuPill.visible" class="sliding-menu__pill" :style="{ transform: `translateY(${menuPill.top}px)`, height: `${menuPill.height}px` }"></div>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input v-model="filters.dateRange" type="radio" name="jobs-date-popover" value="all" />
                  <span>Tüm tarihler</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input v-model="filters.dateRange" type="radio" name="jobs-date-popover" value="24h" />
                  <span>Son 24 saat</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input v-model="filters.dateRange" type="radio" name="jobs-date-popover" value="7d" />
                  <span>Son 7 gün</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input v-model="filters.dateRange" type="radio" name="jobs-date-popover" value="30d" />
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
                  <span>{{ t('ui.is_yerinde_4o2j') }}</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.workplaceTypes.includes('hybrid')"
                    @change="toggleArrayFilter(filters.workplaceTypes, 'hybrid')"
                  />
                  <span>{{ t('ui.hibrit_zqs6') }}</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.workplaceTypes.includes('remote')"
                    @change="toggleArrayFilter(filters.workplaceTypes, 'remote')"
                  />
                  <span>{{ t('ui.uzaktan_schv') }}</span>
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
                  <span>{{ t('ui.tam_zamanli_taki') }}</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.employmentTypes.includes('part_time')"
                    @change="toggleArrayFilter(filters.employmentTypes, 'part_time')"
                  />
                  <span>{{ t('ui.yari_zamanli_rj38') }}</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.employmentTypes.includes('contract')"
                    @change="toggleArrayFilter(filters.employmentTypes, 'contract')"
                  />
                  <span>{{ t('ui.sozlesmeli_hq36') }}</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.employmentTypes.includes('internship')"
                    @change="toggleArrayFilter(filters.employmentTypes, 'internship')"
                  />
                  <span>{{ t('ui.staj_1jgb') }}</span>
                </label>
                <label class="jf-choice" @pointerenter="onMenuRowHover">
                  <input
                    type="checkbox"
                    :checked="filters.employmentTypes.includes('freelance')"
                    @change="toggleArrayFilter(filters.employmentTypes, 'freelance')"
                  />
                  <span>{{ t('ui.freelance_q5uy') }}</span>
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

        <template v-if="auth.isCandidate && isAcademyScope">
          <button
            type="button"
            class="jobs-chip jobs-chip--icon"
            :class="{ 'is-active': researchFilters.savedOnly }"
            :aria-pressed="researchFilters.savedOnly"
            title="Kaydedilenler"
            aria-label="Kaydedilenler"
            @click="researchFilters.savedOnly = !researchFilters.savedOnly"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" :fill="researchFilters.savedOnly ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
            </svg>
            <span class="jobs-chip__count">{{ savedAcademyCount }}</span>
          </button>
        </template>

        <template v-else-if="auth.isCandidate">
          <button
            type="button"
            class="jobs-chip jobs-chip--icon"
            :class="{ 'is-active': activityFilters.includes('saved') }"
            :aria-pressed="activityFilters.includes('saved')"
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
            :aria-pressed="activityFilters.includes('viewed')"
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
            :aria-pressed="activityFilters.includes('cv')"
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
        <template v-if="isAcademyScope && auth.isCandidate">
          <router-link to="/research/applications" class="jobs-chip">{{ t('ui.basvurularim_10vk') }}</router-link>
          <router-link to="/research/profile" class="jobs-chip">{{ t('ui.arastirma_profilim_1elo') }}</router-link>
        </template>
        <router-link v-if="auth.isEmployer" :to="isAcademyScope ? '/employer/research/new' : '/jobs/new'" class="btn btn--sm btn--primary">
          {{ isAcademyScope ? 'Akademik ilan ver' : 'Yeni ilan yayınla' }}
        </router-link>
      </div>
    </div>

    <div class="results-bar">
      <p class="small muted">
        <strong style="color: var(--ink)" class="mono">{{ isAcademyScope ? sortedAcademyItems.length : sortedJobs.length }}</strong>
        {{ isAcademyScope ? 'akademik fırsat listeleniyor' : t('jobs.results') }}
        <template v-if="committedQuery || (!isAcademyScope && (filters.city || filters.company))">
          · “{{ isAcademyScope ? committedQuery : [committedQuery, filters.city, filters.company].filter(Boolean).join(' / ') }}”
        </template>
      </p>

      <div ref="sortMenuRef" class="sort-menu">
        <button
          type="button"
          class="sort-menu__trigger"
          :aria-expanded="sortMenuOpen"
          aria-haspopup="menu"
          :disabled="(isAcademyScope ? researchLoading : loading) || locating"
          @click="sortMenuOpen = !sortMenuOpen"
        >
          <span class="muted">{{ t('sort.label') }}</span>
          <strong>{{ locating ? '…' : activeSortLabel }}</strong>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        <Transition name="sort-menu">
          <div
            v-if="sortMenuOpen"
            v-sliding-menu="{ selector: '.sort-menu__item', radius: '10px' }"
            class="sort-menu__popover"
            role="menu"
          >
            <button
              v-for="option in sortOptions"
              :key="option.key"
              type="button"
              class="sort-menu__item"
              :class="{ 'is-active': currentSortKey === option.key }"
              role="menuitemradio"
              :aria-checked="currentSortKey === option.key"
              @click="selectSort(option.key)"
            >
              <span>{{ option.label }}</span>
              <svg v-if="currentSortKey === option.key" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m5 12 4 4 10-10" />
              </svg>
            </button>
          </div>
        </Transition>
      </div>
    </div>

    <div v-if="isAcademyScope ? researchLoading : loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="isAcademyScope ? !sortedAcademyItems.length : !sortedJobs.length"
      :title="isAcademyScope ? 'Aramanızla eşleşen akademik fırsat bulunamadı' : 'Aramanızla eşleşen ilan bulunamadı'"
      text="Filtreleri sıfırlayabilir veya arama kriterlerini değiştirebilirsiniz."
    >
      <button type="button" class="btn btn--ghost" @click="clearFilters">Filtreleri sıfırla</button>
    </EmptyState>

    <div v-else-if="isAcademyScope" class="jobs-split">
      <div class="jobs-split__list">
        <article
          v-for="item in sortedAcademyItems"
          :key="item.id"
          class="job-card"
          :class="{ 'is-selected': selectedAcademyItem?.id === item.id }"
          tabindex="0"
          @click="selectAcademyCard(item)"
          @keydown.enter="selectAcademyCard(item)"
        >
          <div class="job-card__top">
            <div class="job-card__lead">
              <span class="job-card__logo job-card__logo--mono" aria-hidden="true">{{ academyInitials(item) }}</span>
              <div class="job-card__heading">
                <h3 class="job-card__title">{{ item.title }}</h3>
                <p class="job-card__company">
                  {{ item.institution?.name }}<template v-if="item.lab"> · {{ item.lab.name }}</template>
                </p>
                <p class="job-card__meta">{{ academyLocationText(item) }}</p>
              </div>
            </div>

            <span v-if="auth.isCandidate && item.match" class="job-card__score">
              <span class="job-card__score-num" :style="scoreNumberStyle(item.match.score)">{{ formatScoreOutOfTen(item.match.score) }}</span><span class="job-card__score-suffix">/10 uyum</span>
            </span>
          </div>

          <div class="skills" style="margin-top: 10px">
            <span v-if="item.type" class="skill">{{ item.type }}</span>
            <span v-if="item.field" class="skill">{{ item.field }}</span>
            <span v-if="item.degreeLevel" class="skill">{{ item.degreeLevel }}</span>
          </div>

          <div class="job-card__foot">
            <span class="small muted">
              Son başvuru: {{ formatAcademyDeadline(item.deadline) }}
              <template v-if="item.funding"> · {{ item.funding }}</template>
            </span>
          </div>
        </article>
      </div>

      <aside
        v-if="selectedAcademyItem"
        ref="detailPanelRef"
        class="jobs-split__detail"
        aria-label="Seçili akademik fırsat önizlemesi"
      >
        <div
          ref="detailCardRef"
          class="jobs-detail-card"
          :class="{ 'is-height-animated': detailHeightReady }"
          :style="detailCardHeight ? { height: `${detailCardHeight}px` } : undefined"
        >
          <div ref="detailHeadRef" class="jobs-detail-card__head">
            <div class="jobs-detail-card__top-meta">
              <div class="slot-stage" style="flex: 1">
                <Transition name="slot-crossfade">
                  <h2 :key="selectedAcademyItem.id">{{ selectedAcademyItem.title }}</h2>
                </Transition>
              </div>
              <div class="jobs-detail-card__date-block">
                <div class="slot-stage slot-stage--right">
                  <Transition name="slot-crossfade">
                    <span :key="selectedAcademyItem.deadline || 'none'" class="jobs-detail-card__date">
                      Son başvuru: {{ formatAcademyDeadline(selectedAcademyItem.deadline) }}
                    </span>
                  </Transition>
                </div>
                <div class="slot-stage slot-stage--right">
                  <Transition name="slot-crossfade">
                    <span
                      :key="selectedAcademyItem.verified ? 'verified' : 'pending'"
                      class="jobs-detail-card__applicants"
                      :class="selectedAcademyItem.verified ? 'is-empty' : 'has-applicants'"
                    >
                      {{ selectedAcademyItem.verified ? 'Doğrulanmış' : 'Doğrulama bekliyor' }}
                    </span>
                  </Transition>
                </div>
              </div>
            </div>

            <div class="jobs-detail-card__brand">
              <div class="slot-stage" style="flex-shrink: 0">
                <Transition name="slot-crossfade">
                  <span :key="selectedAcademyItem.institution?.name || 'inst'" class="jobs-detail-card__logo jobs-detail-card__logo--mono" aria-hidden="true">
                    {{ academyInitials(selectedAcademyItem) }}
                  </span>
                </Transition>
              </div>
              <div class="jobs-detail-card__brand-copy">
                <div class="slot-stage">
                  <Transition name="slot-crossfade">
                    <p :key="selectedAcademyItem.institution?.name || 'inst-name'" class="jobs-detail-card__company">
                      {{ selectedAcademyItem.institution?.name }}<template v-if="selectedAcademyItem.lab"> · {{ selectedAcademyItem.lab.name }}</template>
                    </p>
                  </Transition>
                </div>
                <div class="slot-stage">
                  <Transition name="slot-crossfade">
                    <p :key="academyLocationText(selectedAcademyItem)" class="jobs-detail-card__location">
                      {{ academyLocationText(selectedAcademyItem) }}
                    </p>
                  </Transition>
                </div>
              </div>
            </div>

            <div class="jobs-detail-card__meta-row">
              <div class="jobs-detail-card__meta-main">
                <TransitionGroup
                  name="skill-morph"
                  tag="div"
                  class="jobs-detail-card__highlights"
                  :class="{ 'is-empty': !academyHighlights(selectedAcademyItem).length }"
                >
                  <span
                    v-for="tag in academyHighlights(selectedAcademyItem)"
                    :key="tag.key"
                    class="jobs-meta-tag"
                  >
                    {{ tag.label }}
                  </span>
                </TransitionGroup>

                <TransitionGroup name="skill-morph" tag="div" class="jobs-detail-card__actions">
                  <button
                    v-if="auth.isCandidate && (selectedAcademyItem.status === 'open' || selectedAcademyItem.applicationStatus)"
                    key="academy-apply"
                    type="button"
                    class="btn apply-action-btn"
                    :class="selectedAcademyItem.applicationStatus ? 'is-applied' : 'btn--primary'"
                    :disabled="applyingResearchId === selectedAcademyItem.id || Boolean(selectedAcademyItem.applicationStatus)"
                    @click="applyAcademyItem(selectedAcademyItem)"
                  >
                    <span class="apply-action-btn__inner">
                      <svg
                        v-if="selectedAcademyItem.applicationStatus"
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.4"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        class="apply-action-btn__check"
                        aria-hidden="true"
                      >
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                      <span>
                        {{
                          selectedAcademyItem.applicationStatus
                            ? 'Başvuruldu'
                            : applyingResearchId === selectedAcademyItem.id
                              ? 'Gönderiliyor…'
                              : 'Hemen Başvur'
                        }}
                      </span>
                    </span>
                  </button>
                  <router-link
                    v-else-if="!auth.isAuthenticated && selectedAcademyItem.status === 'open'"
                    key="academy-login"
                    :to="{ name: 'login', query: { redirect: route.fullPath } }"
                    class="btn btn--primary"
                  >
                    Başvurmak için giriş yap
                  </router-link>
                  <button
                    v-if="auth.isCandidate && !selectedAcademyItem.applicationStatus && selectedAcademyItem.status === 'open'"
                    key="academy-note-toggle"
                    type="button"
                    class="btn btn--ghost"
                    @click="researchNoteOpen = !researchNoteOpen"
                  >
                    {{ researchNoteOpen ? 'Notu gizle' : 'Motivasyon notu ekle' }}
                  </button>
                  <button
                    v-if="auth.isCandidate"
                    key="academy-save"
                    type="button"
                    class="btn btn--ghost btn--icon-only"
                    :class="{ 'is-saved': selectedAcademyItem.saved }"
                    :disabled="savingResearchId === selectedAcademyItem.id"
                    :title="selectedAcademyItem.saved ? 'Kaydedildi' : 'Kaydet'"
                    :aria-label="selectedAcademyItem.saved ? 'Kaydedildi' : 'Kaydet'"
                    @click="toggleSaveAcademyItem(selectedAcademyItem)"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" :fill="selectedAcademyItem.saved ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
                    </svg>
                  </button>
                  <button
                    key="academy-copy"
                    type="button"
                    class="btn btn--ghost btn--icon-only"
                    title="Bağlantıyı kopyala"
                    aria-label="Bağlantıyı kopyala"
                    @click="copyAcademyLink(selectedAcademyItem)"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                    </svg>
                  </button>
                  <a
                    v-if="selectedAcademyItem.officialUrl"
                    key="academy-official"
                    :href="selectedAcademyItem.officialUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn--ghost"
                  >
                    {{ t('ui.resmi_ilani_ac_18g6') }}
                  </a>
                </TransitionGroup>

                <div v-if="researchNoteOpen && auth.isCandidate && !selectedAcademyItem.applicationStatus" class="academy-note-box">
                  <label class="field">
                    <span class="field__label">Kısa motivasyon notu (isteğe bağlı)</span>
                    <textarea
                      v-model="researchNote"
                      class="textarea"
                      rows="3"
                      maxlength="2000"
                      placeholder="Araştırma geçmişin veya bu gruba neden başvurmak istediğin hakkında kısa bir not…"
                    ></textarea>
                  </label>
                </div>
              </div>

              <MatchGauge
                v-if="auth.isCandidate && selectedAcademyItem.match"
                :score="selectedAcademyItem.match.score"
                :job-id="selectedAcademyItem.id"
                :components="{
                  academic: selectedAcademyItem.match.academic,
                  professional: selectedAcademyItem.match.professional
                }"
              />
            </div>
          </div>

          <div ref="detailBodyRef" class="jobs-detail-card__body">
            <div ref="detailBodyInnerRef" class="stack">
              <div>
                <p class="skill-list-label">{{ t('ui.firsat_aciklamasi_crvi') }}</p>
                <div class="slot-stage">
                  <Transition name="slot-crossfade">
                    <p :key="selectedAcademyItem.id" class="detail-body" style="white-space: pre-line">
                      {{ selectedAcademyItem.description }}
                    </p>
                  </Transition>
                </div>
              </div>

              <div v-if="selectedAcademyItem.institution" class="academy-info-card stack-sm">
                <p class="skill-list-label" style="margin-bottom: 0">{{ t('ui.kurum_hakkinda_e4ht') }}</p>
                <p class="academy-info-card__title">{{ selectedAcademyItem.institution.name }}</p>
                <p v-if="selectedAcademyItem.institution.about" class="small muted" style="margin: 0">
                  {{ selectedAcademyItem.institution.about }}
                </p>
                <a
                  v-if="selectedAcademyItem.institution.website"
                  :href="selectedAcademyItem.institution.website"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-link small"
                >
                  Kurum sitesi →
                </a>
              </div>

              <div v-if="selectedAcademyItem.lab" class="academy-info-card stack-sm">
                <p class="skill-list-label" style="margin-bottom: 0">{{ t('ui.laboratuvar_1kdq') }}</p>
                <p class="academy-info-card__title">
                  {{ selectedAcademyItem.lab.name }}
                  <template v-if="selectedAcademyItem.lab.piName"> · {{ selectedAcademyItem.lab.piName }}</template>
                </p>
                <p v-if="selectedAcademyItem.lab.about" class="small muted" style="margin: 0">
                  {{ selectedAcademyItem.lab.about }}
                </p>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>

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
        <div
          ref="detailCardRef"
          class="jobs-detail-card"
          :class="{ 'is-height-animated': detailHeightReady }"
          :style="detailCardHeight ? { height: `${detailCardHeight}px` } : undefined"
        >
          <div ref="detailHeadRef" class="jobs-detail-card__head">
            <div class="jobs-detail-card__top-meta">
              <div class="slot-stage" style="flex: 1">
                <Transition name="slot-crossfade">
                  <h2 :key="selectedJob.id">{{ selectedJob.title }}</h2>
                </Transition>
              </div>
              <div class="jobs-detail-card__date-block">
                <div class="slot-stage slot-stage--right">
                  <Transition name="slot-crossfade">
                    <span
                      :key="`${relativeDate(selectedJob.postedAt)}-${distanceLabel(selectedJob)}`"
                      class="jobs-detail-card__date"
                    >
                      {{ relativeDate(selectedJob.postedAt) }}
                      <template v-if="distanceLabel(selectedJob)"> · {{ distanceLabel(selectedJob) }}</template>
                    </span>
                  </Transition>
                </div>
                <div class="slot-stage slot-stage--right">
                  <Transition name="slot-crossfade">
                    <span
                      :key="applicantCountText(selectedJob, selectedMatch)"
                      class="jobs-detail-card__applicants"
                      :class="applicantCountValue(selectedJob, selectedMatch) === 0 ? 'is-empty' : 'has-applicants'"
                    >
                      {{ applicantCountText(selectedJob, selectedMatch) }}
                    </span>
                  </Transition>
                </div>
              </div>
            </div>

            <div class="jobs-detail-card__brand">
              <div v-if="selectedJob.companyLogoUrl" class="slot-stage" style="flex-shrink: 0">
                <Transition name="slot-crossfade">
                  <img
                    :key="selectedJob.companyLogoUrl"
                    :src="selectedJob.companyLogoUrl"
                    :alt="selectedJob.company"
                    class="jobs-detail-card__logo"
                  />
                </Transition>
              </div>
              <div class="jobs-detail-card__brand-copy">
                <div class="slot-stage">
                  <Transition name="slot-crossfade">
                    <p :key="selectedJob.company" class="jobs-detail-card__company">{{ selectedJob.company }}</p>
                  </Transition>
                </div>
                <div class="slot-stage">
                  <Transition name="slot-crossfade">
                    <p :key="locationAndWorkMode(selectedJob)" class="jobs-detail-card__location">
                      {{ locationAndWorkMode(selectedJob) }}
                    </p>
                  </Transition>
                </div>
              </div>
            </div>

            <div class="jobs-detail-card__meta-row">
              <div class="jobs-detail-card__meta-main">
                <TransitionGroup
                  name="skill-morph"
                  tag="div"
                  class="jobs-detail-card__highlights"
                  :class="{ 'is-empty': !detailHighlightItems.length }"
                >
                  <span
                    v-for="item in detailHighlightItems"
                    :key="item.key"
                    class="jobs-meta-tag"
                  >
                    {{ item.label }}
                  </span>
                </TransitionGroup>

                <TransitionGroup name="skill-morph" tag="div" class="jobs-detail-card__actions">
                  <a
                    v-if="selectedJob.source !== 'internal' && selectedJob.url"
                    key="external-apply"
                    :href="selectedJob.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn--primary"
                  >
                    Resmi İlanda Başvur ↗
                  </a>
                  <button
                    v-else-if="auth.isCandidate && (selectedJob.status === 'open' || applicationFor(selectedJob.id))"
                    key="apply-action"
                    type="button"
                    class="btn apply-action-btn"
                    :class="applicationFor(selectedJob.id) ? 'is-applied' : 'btn--primary'"
                    :disabled="applyingId === selectedJob.id || Boolean(applicationFor(selectedJob.id))"
                    @click="apply(selectedJob)"
                  >
                    <span class="apply-action-btn__inner">
                      <svg
                        v-if="applicationFor(selectedJob.id)"
                        width="15"
                        height="15"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.4"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        class="apply-action-btn__check"
                        aria-hidden="true"
                      >
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                      <span>
                        {{
                          applicationFor(selectedJob.id)
                            ? 'Başvuruldu'
                            : applyingId === selectedJob.id
                              ? 'Gönderiliyor…'
                              : 'Hemen Başvur'
                        }}
                      </span>
                    </span>
                  </button>
                  <router-link
                    v-else-if="!auth.isAuthenticated && selectedJob.status === 'open'"
                    key="login-apply"
                    :to="{ name: 'login', query: { redirect: route.fullPath } }"
                    class="btn btn--primary"
                  >
                    Başvurmak için giriş yap
                  </router-link>
                  <button
                    v-if="selectedJob.source === 'internal' && (auth.isCandidate || !auth.isAuthenticated)"
                    key="message"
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
                    key="save"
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
                    key="copy"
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
                    key="applicants"
                    :to="{ name: 'employer-job-detail', params: { id: selectedJob.id } }"
                    class="btn btn--ghost"
                  >
                    İlan &amp; Başvuranlar
                  </router-link>
                </TransitionGroup>
              </div>

              <MatchGauge
                v-if="auth.isCandidate && (activeMatch || matchLoading)"
                :score="activeMatch?.score ?? 0"
                :job-id="selectedJob.id"
                :loading="matchLoading && !activeMatch"
                :components="activeMatch?.components ?? null"
              />
            </div>

            <Transition name="rank-reveal">
              <div v-if="appliedRankInfo" class="jobs-applied-rank">
                <span class="jobs-applied-rank__badge">#{{ appliedRankInfo.rank }}</span>
                <span class="jobs-applied-rank__text">
                  {{ appliedRankInfo.total }} başvuru arasında <strong>{{ appliedRankInfo.rank }}. sıradasın</strong>
                </span>
              </div>
            </Transition>
          </div>

          <div ref="detailBodyRef" class="jobs-detail-card__body">
            <div ref="detailBodyInnerRef" class="stack">
              <SkillList
                v-if="(selectedJob.skills ?? []).length"
                :skills="selectedJob.skills"
                :missing-skills="auth.isCandidate ? activeMatch?.missingSkills ?? [] : []"
                label="Aranan Yetkinlikler"
              />

              <div>
                <p class="skill-list-label">İlan Açıklaması</p>
                <div class="slot-stage">
                  <Transition name="slot-crossfade">
                    <p v-if="selectedJob.description" :key="selectedJob.id" class="detail-body" style="white-space: pre-line">
                      {{ selectedJob.description }}
                    </p>
                    <p v-else key="empty-desc" class="muted small">Bu ilan için detaylı metin girilmemiş.</p>
                  </Transition>
                </div>
              </div>
            </div>
          </div>
        </div>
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
        <div class="jf-section">
          <h4 class="jf-section__title">{{ t('ui.ilan_turu_1c1c') }}</h4>
          <div v-sliding-menu="{ selector: '.jf-choice', radius: '10px' }" class="jf-grid" role="radiogroup" :aria-label="t('ui.ilan_turu_1c1c')">
            <label class="jf-choice">
              <input type="radio" name="jobs-scope-modal" :checked="!isAcademyScope" @change="selectListingScope('jobs')" />
              <span>{{ t('ui.is_ilanlari_18ph') }}</span>
            </label>
            <label class="jf-choice">
              <input type="radio" name="jobs-scope-modal" :checked="isAcademyScope" @change="selectListingScope('academy')" />
              <span>{{ t('ui.akademi_bt7a') }}</span>
            </label>
          </div>
        </div>

        <template v-if="isAcademyScope">
          <div v-if="auth.isCandidate" class="jf-section">
            <h4 class="jf-section__title">Aktivite</h4>
            <div v-sliding-menu="{ selector: '.jf-choice', radius: '10px' }" class="jf-grid">
              <label class="jf-choice">
                <input
                  type="checkbox"
                  :checked="researchFilters.savedOnly"
                  @change="researchFilters.savedOnly = !researchFilters.savedOnly"
                />
                <span>Kaydedilenler</span>
              </label>
            </div>
          </div>

          <div v-if="researchMeta.fields?.length" class="jf-section">
            <h4 class="jf-section__title">{{ t('ui.alan_17sm') }}</h4>
            <div v-sliding-menu="{ selector: '.jf-choice', radius: '10px' }" class="jf-grid">
              <label v-for="field in researchMeta.fields" :key="field" class="jf-choice">
                <input
                  type="checkbox"
                  :checked="researchFilters.fields.includes(field)"
                  @change="toggleArrayFilter(researchFilters.fields, field)"
                />
                <span>{{ field }}</span>
              </label>
            </div>
          </div>

          <div v-if="researchMeta.countries?.length" class="jf-section">
            <h4 class="jf-section__title">{{ t('ui.ulke_3yru') }}</h4>
            <div v-sliding-menu="{ selector: '.jf-choice', radius: '10px' }" class="jf-grid">
              <label v-for="country in researchMeta.countries" :key="country" class="jf-choice">
                <input
                  type="checkbox"
                  :checked="researchFilters.countries.includes(country)"
                  @change="toggleArrayFilter(researchFilters.countries, country)"
                />
                <span>{{ country }}</span>
              </label>
            </div>
          </div>

          <div v-if="researchMeta.types?.length" class="jf-section">
            <h4 class="jf-section__title">{{ t('ui.tur_1wei') }}</h4>
            <div v-sliding-menu="{ selector: '.jf-choice', radius: '10px' }" class="jf-grid">
              <label v-for="rtype in researchMeta.types" :key="rtype" class="jf-choice">
                <input
                  type="checkbox"
                  :checked="researchFilters.types.includes(rtype)"
                  @change="toggleArrayFilter(researchFilters.types, rtype)"
                />
                <span>{{ rtype }}</span>
              </label>
            </div>
          </div>

          <div class="jf-section">
            <h4 class="jf-section__title">Çalışma modeli</h4>
            <div v-sliding-menu="{ selector: '.jf-choice', radius: '10px' }" class="jf-grid">
              <label class="jf-choice">
                <input
                  type="checkbox"
                  :checked="researchFilters.workplaceTypes.includes('on_site')"
                  @change="toggleArrayFilter(researchFilters.workplaceTypes, 'on_site')"
                />
                <span>{{ t('ui.is_yerinde_4o2j') }}</span>
              </label>
              <label class="jf-choice">
                <input
                  type="checkbox"
                  :checked="researchFilters.workplaceTypes.includes('remote')"
                  @change="toggleArrayFilter(researchFilters.workplaceTypes, 'remote')"
                />
                <span>{{ t('ui.uzaktan_schv') }}</span>
              </label>
            </div>
          </div>
        </template>

        <template v-else>
        <div v-if="auth.isCandidate" class="jf-section">
          <h4 class="jf-section__title">Aktivite</h4>
          <div v-sliding-menu="{ selector: '.jf-choice', radius: '10px' }" class="jf-grid">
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
          <div v-sliding-menu="{ selector: '.jf-choice', radius: '10px' }" class="jf-grid" role="radiogroup" aria-label="Yayınlanma tarihi">
            <label class="jf-choice">
              <input v-model="filters.dateRange" type="radio" name="jobs-date-modal" value="all" />
              <span>Tüm tarihler</span>
            </label>
            <label class="jf-choice">
              <input v-model="filters.dateRange" type="radio" name="jobs-date-modal" value="30d" />
              <span>Son 30 gün</span>
            </label>
            <label class="jf-choice">
              <input v-model="filters.dateRange" type="radio" name="jobs-date-modal" value="7d" />
              <span>Son 7 gün</span>
            </label>
            <label class="jf-choice">
              <input v-model="filters.dateRange" type="radio" name="jobs-date-modal" value="24h" />
              <span>Son 24 saat</span>
            </label>
          </div>
        </div>

        <div class="jf-section">
          <h4 class="jf-section__title">Çalışma modeli</h4>
          <div v-sliding-menu="{ selector: '.jf-choice', radius: '10px' }" class="jf-grid">
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.workplaceTypes.includes('hybrid')"
                @change="toggleArrayFilter(filters.workplaceTypes, 'hybrid')"
              />
              <span>{{ t('ui.hibrit_zqs6') }}</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.workplaceTypes.includes('on_site')"
                @change="toggleArrayFilter(filters.workplaceTypes, 'on_site')"
              />
              <span>{{ t('ui.is_yerinde_4o2j') }}</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.workplaceTypes.includes('remote')"
                @change="toggleArrayFilter(filters.workplaceTypes, 'remote')"
              />
              <span>{{ t('ui.uzaktan_schv') }}</span>
            </label>
          </div>
        </div>

        <div class="jf-section">
          <h4 class="jf-section__title">Deneyim seviyesi</h4>
          <div v-sliding-menu="{ selector: '.jf-choice', radius: '10px' }" class="jf-grid">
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
          <div v-sliding-menu="{ selector: '.jf-choice', radius: '10px' }" class="jf-grid">
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.employmentTypes.includes('full_time')"
                @change="toggleArrayFilter(filters.employmentTypes, 'full_time')"
              />
              <span>{{ t('ui.tam_zamanli_taki') }}</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.employmentTypes.includes('part_time')"
                @change="toggleArrayFilter(filters.employmentTypes, 'part_time')"
              />
              <span>{{ t('ui.yari_zamanli_rj38') }}</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.employmentTypes.includes('contract')"
                @change="toggleArrayFilter(filters.employmentTypes, 'contract')"
              />
              <span>{{ t('ui.sozlesmeli_hq36') }}</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.employmentTypes.includes('internship')"
                @change="toggleArrayFilter(filters.employmentTypes, 'internship')"
              />
              <span>{{ t('ui.staj_1jgb') }}</span>
            </label>
            <label class="jf-choice">
              <input
                type="checkbox"
                :checked="filters.employmentTypes.includes('freelance')"
                @change="toggleArrayFilter(filters.employmentTypes, 'freelance')"
              />
              <span>{{ t('ui.freelance_q5uy') }}</span>
            </label>
          </div>
        </div>

        <div v-if="cityOptions.length" class="jf-section">
          <h4 class="jf-section__title">Şehir</h4>
          <div v-sliding-menu="{ selector: '.jf-choice', radius: '10px' }" class="jf-grid">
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
          <h4 class="jf-section__title">{{ t('ui.sirket_pbd2') }}</h4>
          <div v-sliding-menu="{ selector: '.jf-choice', radius: '10px' }" class="jf-grid">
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
        </template>
      </div>

      <template #footer>
        <div class="jf-footer">
          <button type="button" class="btn btn--ghost" @click="clearFilters">Sıfırla</button>
          <button type="button" class="btn btn--primary" @click="filtersModalOpen = false">
            Sonuçları göster ({{ isAcademyScope ? sortedAcademyItems.length : sortedJobs.length }})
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
  min-width: 100%;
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
  transition: min-width 240ms cubic-bezier(0.22, 1, 0.36, 1);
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
  border-radius: var(--radius-control);
  border: 1px solid var(--line-strong);
  background: var(--surface);
  color: var(--muted);
  box-shadow: var(--shadow-sm);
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
  border-radius: var(--radius-xs);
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
  min-width: 100%;
  width: max-content;
  max-width: min(320px, calc(100vw - 32px));
  padding: 33px 0 0;
  border-radius: var(--radius-control);
  border: 1px solid var(--line-strong);
  background: var(--surface);
  box-shadow: var(--shadow-lg);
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
  border-radius: var(--radius-sm);
  font-size: 0.86rem;
  color: var(--ink-2);
  cursor: pointer;
  transition: background 120ms ease, color 120ms ease;
}

.jf-grid .jf-choice {
  border-radius: var(--radius-control-sm);
}

.jf-choice:hover {
  background: var(--surface-2);
  color: var(--ink);
}

.jf-grid.sliding-menu-host > .jf-choice:hover {
  background: transparent;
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
  border-radius: var(--radius-control);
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
  border-color: color-mix(in srgb, var(--danger) 35%, transparent);
  color: var(--danger);
  background: var(--danger-soft);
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

.jobs-detail-card__actions {
  flex-wrap: nowrap;
  gap: 6px;
}

.jobs-detail-card__actions .btn {
  flex-shrink: 0;
  white-space: nowrap;
}

.jobs-detail-card__actions .btn:not(.btn--icon-only) {
  height: 36px;
  padding-inline: 12px;
  font-size: 0.84rem;
}

@media (max-width: 520px) {
  .jobs-detail-card__actions {
    flex-wrap: wrap;
  }
}
</style>
