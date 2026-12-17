<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  applyToJob,
  getRecommendedJobs,
  listApplications,
  listJobs
} from '../api';
import { useAuthStore } from '../stores/auth';
import StatusPill from '../components/StatusPill.vue';
import EmptyState from '../components/EmptyState.vue';
import ScoreMeter from '../components/ScoreMeter.vue';
import SkillList from '../components/SkillList.vue';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();

const jobs = ref([]);
const applications = ref([]);
const loading = ref(false);
const applyingId = ref('');
const visibleCount = ref(15);
const mode = ref('all');
const quickFilter = ref('all');
const selectedJobId = ref('');
const recommendedCv = ref(null);

const filters = reactive({
  q: typeof route.query.q === 'string' ? route.query.q : '',
  city: typeof route.query.city === 'string' ? route.query.city : ''
});

function isRemoteJob(job) {
  const city = String(job.city ?? '').toLowerCase();
  return !city || city.includes('uzaktan') || city.includes('remote');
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

const displayJobs = computed(() => filteredJobs.value.slice(0, visibleCount.value));

const selectedJob = computed(
  () => filteredJobs.value.find((job) => job.id === selectedJobId.value) ?? displayJobs.value[0] ?? null
);

const applicationsByJob = computed(
  () => new Map(applications.value.map((item) => [item.jobId, item]))
);

const hasActiveFilters = computed(
  () => Boolean(filters.q.trim() || filters.city.trim() || quickFilter.value !== 'all')
);

watch(
  filteredJobs,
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

async function loadApplications() {
  if (!auth.isCandidate) return;
  try {
    applications.value = await listApplications();
  } catch {
    applications.value = [];
  }
}

async function loadJobs() {
  syncUrlQuery();
  loading.value = true;
  visibleCount.value = 15;
  mode.value = 'all';
  recommendedCv.value = null;
  try {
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

async function loadRecommended() {
  syncUrlQuery();
  loading.value = true;
  visibleCount.value = 15;
  try {
    const result = await getRecommendedJobs({
      q: filters.q.trim() || undefined,
      city: filters.city.trim() || undefined
    });
    jobs.value = result.jobs;
    recommendedCv.value = result.cv;
    mode.value = 'recommended';
  } catch (error) {
    if (error.payload?.error?.code === 'CV_REQUIRED') {
      ElMessage.warning('Uyum sıralaması için önce bir CV oluşturun');
    } else {
      ElMessage.error(error.message);
    }
  } finally {
    loading.value = false;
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

function clearFilters() {
  filters.q = '';
  filters.city = '';
  quickFilter.value = 'all';
  loadJobs();
}

onMounted(async () => {
  await Promise.all([loadJobs(), loadApplications()]);
});
</script>

<template>
  <div class="page">
    <form class="search-capsule" role="search" @submit.prevent="mode === 'recommended' ? loadRecommended() : loadJobs()">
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

      <div class="jobs-toolbar__sources">
        <button
          v-if="auth.isCandidate"
          type="button"
          class="btn btn--sm"
          :class="mode === 'recommended' ? 'btn--ghost' : 'btn--primary'"
          :disabled="loading"
          @click="mode === 'recommended' ? loadJobs() : loadRecommended()"
        >
          {{ mode === 'recommended' ? 'Tüm ilanlara dön' : 'CV uyumu en yüksek' }}
        </button>
        <router-link v-if="auth.isEmployer" to="/jobs/new" class="btn btn--sm btn--primary">
          Yeni ilan yayınla
        </router-link>
        <button v-if="hasActiveFilters" type="button" class="btn btn--sm btn--ghost" @click="clearFilters">
          Sıfırla
        </button>
      </div>
    </div>

    <div v-if="mode === 'recommended'" class="recommend-banner" style="margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px">
      <span>
        <strong>{{ recommendedCv?.title || 'Aktif CV' }}</strong> baz alınarak uyum skoruna göre sıralandı
        ({{ recommendedCv?.skills?.length ?? 0 }} yetkinlik)
      </span>
      <router-link to="/cvs" class="text-link small">Aktif CV değiştir</router-link>
    </div>

    <div class="results-bar">
      <p class="small muted">
        <strong style="color: var(--ink)" class="mono">{{ filteredJobs.length }}</strong> ilan listeleniyor
        <template v-if="filters.q || filters.city">
          · “{{ [filters.q, filters.city].filter(Boolean).join(' / ') }}”
        </template>
      </p>
      <p class="small muted mono">
        {{ mode === 'recommended' ? 'Sıralama: Uyum Skoru' : 'Sıralama: En Yeni' }}
      </p>
    </div>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="!filteredJobs.length"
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
            <span class="small muted mono">{{ formatDate(job.postedAt) }}<template v-if="job.salary"> · {{ job.salary }}</template></span>
            <router-link :to="{ name: 'job-detail', params: { id: job.id } }" class="job-card__mobile-link text-link small" @click.stop>
              İlanı aç
            </router-link>
          </div>
        </article>

        <div v-if="visibleCount < filteredJobs.length" style="text-align: center; margin-top: 8px">
          <button type="button" class="btn btn--block" @click="showMore">
            {{ Math.min(15, filteredJobs.length - visibleCount) }} ilan daha yükle
          </button>
        </div>
      </div>

      <aside v-if="selectedJob" class="jobs-split__detail" aria-label="Seçili ilan önizlemesi">
        <div class="jobs-detail-card">
          <div class="jobs-detail-card__head">
            <div class="cluster" style="margin-bottom: 8px">
              <StatusPill :status="selectedJob.status" />
              <StatusPill v-if="applicationFor(selectedJob.id)" :status="applicationFor(selectedJob.id).status" />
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
</template>
