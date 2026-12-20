<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  applyToJob,
  getRecommendedJobs,
  importJoobleJobs,
  listApplications,
  listJobs
} from '../api';
import { useAuthStore } from '../stores/auth';
import { useLocale } from '../composables/useLocale';
import { coordsForCity, distanceKm } from '../utils/geo';
import StatusPill from '../components/StatusPill.vue';
import EmptyState from '../components/EmptyState.vue';
import ScoreMeter from '../components/ScoreMeter.vue';
import SkillList from '../components/SkillList.vue';
import PublicHeader from '../components/PublicHeader.vue';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { t } = useLocale();

const jobs = ref([]);
const applications = ref([]);
const loading = ref(false);
const applyingId = ref('');
const visibleCount = ref(15);
const quickFilter = ref('all');
const selectedJobId = ref('');
const recommendedCv = ref(null);
const sortKey = ref('newest');
const sortMenuOpen = ref(false);
const sortMenuRef = ref(null);
const userLocation = ref(null);
const locating = ref(false);

const filters = reactive({
  q: typeof route.query.q === 'string' ? route.query.q : '',
  city: typeof route.query.city === 'string' ? route.query.city : ''
});

function isRemoteJob(job) {
  const city = String(job.city ?? '').toLowerCase();
  return !city || city.includes('uzaktan') || city.includes('remote');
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

const filteredJobs = computed(() => {
  if (quickFilter.value === 'remote') return jobs.value.filter(isRemoteJob);
  return jobs.value;
});

const filterCounts = computed(() => ({
  all: jobs.value.length,
  remote: jobs.value.filter(isRemoteJob).length
}));

const quickFilterOptions = computed(() => [
  { key: 'all', label: 'Tümü', count: filterCounts.value.all },
  { key: 'remote', label: 'Uzaktan', count: filterCounts.value.remote }
]);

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

const applicationsByJob = computed(
  () => new Map(applications.value.map((item) => [item.jobId, item]))
);

const hasActiveFilters = computed(
  () => Boolean(filters.q.trim() || filters.city.trim()) || quickFilter.value !== 'all'
);

watch(
  sortedJobs,
  (list) => {
    if (!list.length) {
      selectedJobId.value = '';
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
  router.replace({ query: nextQuery }).catch(() => {});
}

function applicationFor(jobId) {
  return applicationsByJob.value.get(jobId) ?? null;
}

function isOwner(job) {
  return auth.isEmployer && job.source === 'internal' && job.employerId === auth.user?.id;
}

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('tr-TR');
}

function distanceLabel(job) {
  if (sortKey.value !== 'nearest') return '';
  const distance = jobDistance(job);
  if (!Number.isFinite(distance)) return '';
  return `${Math.round(distance)} km`;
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
  recommendedCv.value = null;
  try {
    await syncSearchJobs();
    jobs.value = await listJobs({
      q: filters.q.trim() || undefined,
      city: filters.city.trim() || undefined
    });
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
    const result = await getRecommendedJobs({
      q: filters.q.trim() || undefined,
      city: filters.city.trim() || undefined
    });
    jobs.value = result.jobs;
    recommendedCv.value = result.cv;
    return true;
  } catch (error) {
    if (!silent) {
      if (error.payload?.error?.code === 'CV_REQUIRED') {
        ElMessage.warning('Uyum sıralaması için önce bir CV oluşturun');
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
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });
}

async function selectSort(key) {
  sortMenuOpen.value = false;
  if (key === sortKey.value && key !== 'nearest') return;

  if (key === 'nearest') {
    locating.value = true;
    try {
      await requestLocation();
      if (sortKey.value === 'match') recommendedCv.value = null;
      sortKey.value = 'nearest';
    } catch (error) {
      if (error?.code === 1) ElMessage.warning(t('jobs.geoDenied'));
      else if (error?.code === 'unsupported') ElMessage.warning(t('jobs.geoUnsupported'));
      else ElMessage.warning(t('jobs.geoUnavailable'));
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

  if (sortKey.value === 'match') recommendedCv.value = null;
  sortKey.value = key;
}

function handleSortOutside(event) {
  if (!sortMenuOpen.value) return;
  if (sortMenuRef.value && !sortMenuRef.value.contains(event.target)) {
    sortMenuOpen.value = false;
  }
}

function handleSortKeydown(event) {
  if (event.key === 'Escape' && sortMenuOpen.value) {
    sortMenuOpen.value = false;
  }
}

async function apply(job) {
  applyingId.value = job.id;
  try {
    const application = await applyToJob(job.id);
    applications.value = [...applications.value, application];
    ElMessage.success('Başvurunuz iletildi');
  } catch (error) {
    if (error.payload?.error?.code === 'CV_REQUIRED') {
      ElMessage.warning('Başvuru yapmak için önce aktif bir CV oluşturun');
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
  filters.city = '';
  quickFilter.value = 'all';
  sortMenuOpen.value = false;
  loadDefaultJobs();
}

onMounted(async () => {
  document.addEventListener('mousedown', handleSortOutside);
  window.addEventListener('keydown', handleSortKeydown);
  loadApplications();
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
    <div class="page" :class="{ 'public-shell__main': !auth.isAuthenticated }">
    <form class="search-capsule" role="search" @submit.prevent="runSearch">
      <label class="search-capsule__field">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          v-model="filters.q"
          class="search-capsule__input"
          type="search"
          aria-label="Pozisyon, şirket veya yetkinlik"
          placeholder="Pozisyon, yetkinlik veya şirket"
        />
      </label>

      <span class="search-capsule__sep" aria-hidden="true"></span>

      <label class="search-capsule__field search-capsule__field--city">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="3" />
        </svg>
        <input
          v-model="filters.city"
          class="search-capsule__input"
          type="text"
          aria-label="Şehir veya çalışma şekli"
          placeholder="Şehir veya Uzaktan"
        />
      </label>

      <button type="submit" class="btn btn--primary search-capsule__submit" :disabled="loading">
        İlan Ara
      </button>
    </form>

    <div class="jobs-toolbar">
      <div class="jobs-chips" role="tablist" aria-label="Hızlı filtreler">
        <button
          v-for="chip in quickFilterOptions"
          :key="chip.key"
          type="button"
          class="jobs-chip"
          :class="{ 'is-active': quickFilter === chip.key }"
          @click="quickFilter = chip.key"
        >
          <span>{{ chip.label }}</span>
          <span class="jobs-chip__count">{{ chip.count }}</span>
        </button>
      </div>

      <div v-if="auth.isEmployer || hasActiveFilters" class="jobs-toolbar__sources">
        <router-link v-if="auth.isEmployer" to="/jobs/new" class="btn btn--sm btn--primary">
          Yeni ilan yayınla
        </router-link>
        <button v-if="hasActiveFilters" type="button" class="btn btn--sm btn--ghost" @click="clearFilters">
          Sıfırla
        </button>
      </div>
    </div>

    <div v-if="sortKey === 'match' && recommendedCv" class="recommend-banner" style="margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px">
      <span>
        <strong>{{ recommendedCv?.title || 'Aktif CV' }}</strong> baz alınarak uyum skoruna göre sıralandı
        ({{ recommendedCv?.skills?.length ?? 0 }} yetkinlik)
      </span>
      <router-link to="/cvs" class="text-link small">Aktif CV değiştir</router-link>
    </div>

    <div class="results-bar">
      <p class="small muted">
        <strong style="color: var(--ink)" class="mono">{{ sortedJobs.length }}</strong> {{ t('jobs.results') }}
        <template v-if="filters.q || filters.city">
          · “{{ [filters.q, filters.city].filter(Boolean).join(' / ') }}”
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
          @click="selectedJobId = job.id"
          @keydown.enter="selectedJobId = job.id"
        >
          <div class="job-card__top">
            <div class="job-card__heading">
              <router-link
                :to="{ name: 'job-detail', params: { id: job.id } }"
                class="job-card__title"
                @click.stop
              >
                {{ job.title }}
              </router-link>
              <p class="job-card__company">{{ job.company }} · {{ job.city || 'Uzaktan' }}</p>
            </div>

            <div class="job-card__badges">
              <span v-if="job.match" class="pill mono" :class="job.match.score >= 75 ? 'pill--success' : 'pill--info'">
                %{{ job.match.score }} uyum
              </span>
              <StatusPill v-if="applicationFor(job.id)" :status="applicationFor(job.id).status" />
              <StatusPill v-else :status="job.status" />
            </div>
          </div>

          <div v-if="(job.skills ?? []).length" class="skills" style="margin-top: 10px">
            <span v-for="skill in (job.skills ?? []).slice(0, 4)" :key="skill" class="skill">{{ skill }}</span>
            <span v-if="(job.skills ?? []).length > 4" class="skill mono">+{{ job.skills.length - 4 }}</span>
          </div>

          <div class="job-card__foot">
            <span class="small muted mono">
              {{ formatDate(job.postedAt) }}
              <template v-if="job.salary"> · {{ job.salary }}</template>
              <template v-if="distanceLabel(job)"> · {{ distanceLabel(job) }}</template>
            </span>
            <router-link :to="{ name: 'job-detail', params: { id: job.id } }" class="job-card__mobile-link text-link small" @click.stop>
              İlanı aç
            </router-link>
          </div>
        </article>

        <div v-if="visibleCount < sortedJobs.length" class="jobs-more">
          <button type="button" class="btn jobs-more__btn" @click="showMore">
            Daha fazla
          </button>
        </div>
      </div>

      <aside v-if="selectedJob" class="jobs-split__detail" aria-label="Seçili ilan önizlemesi">
        <div class="jobs-detail-card">
          <div class="jobs-detail-card__head">
            <div class="cluster" style="margin-bottom: 8px">
              <StatusPill :status="selectedJob.status" />
              <StatusPill v-if="applicationFor(selectedJob.id)" :status="applicationFor(selectedJob.id).status" />
              <span v-if="distanceLabel(selectedJob)" class="pill pill--muted">{{ distanceLabel(selectedJob) }}</span>
            </div>
            <h2>{{ selectedJob.title }}</h2>
            <p class="jobs-detail-card__sub">
              {{ selectedJob.company }} · {{ selectedJob.city || 'Uzaktan' }} · {{ formatDate(selectedJob.postedAt) }}
              <template v-if="selectedJob.salary"> · {{ selectedJob.salary }}</template>
            </p>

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
              <router-link
                v-else-if="!auth.isAuthenticated && selectedJob.status === 'open'"
                :to="{ name: 'login', query: { redirect: route.fullPath } }"
                class="btn btn--primary"
              >
                Başvurmak için giriş yap
              </router-link>
              <router-link
                :to="{ name: 'job-detail', params: { id: selectedJob.id } }"
                class="btn"
              >
                {{ auth.isCandidate ? 'Detay & CV Uyarla' : 'Tam Sayfa Aç' }}
              </router-link>
              <router-link
                v-if="selectedJob.match"
                :to="{ name: 'job-gap', params: { id: selectedJob.id } }"
                class="btn btn--ghost"
              >
                Gap Raporu
              </router-link>
              <router-link
                v-if="isOwner(selectedJob)"
                :to="{ name: 'job-applicants', params: { id: selectedJob.id } }"
                class="btn btn--ghost"
              >
                Başvuranlar
              </router-link>
            </div>
          </div>

          <div v-if="selectedJob.match" class="jobs-detail-card__score">
            <ScoreMeter
              :score="selectedJob.match.score"
              :components="selectedJob.match.components"
              tone="olive"
            />
          </div>

          <div class="jobs-detail-card__body stack">
            <SkillList
              v-if="(selectedJob.skills ?? []).length"
              :skills="selectedJob.skills"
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
      </aside>
    </div>
    </div>
  </div>
</template>
