<script setup>
import { useLocale } from '../composables/useLocale';
import AcademicApplications from '../components/AcademicApplications.vue';
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  deleteResearchOpportunity,
  getMyCompany,
  listEmployerResearch,
  listJobs,
  updateResearchOpportunity
} from '../api';
import { useAuthStore } from '../stores/auth';
import { useDateFormat } from '../composables/useDateFormat';
import PageHeader from '../components/PageHeader.vue';
import EmptyState from '../components/EmptyState.vue';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { formatDate, formatSmartDayLabel } = useDateFormat();
const { t } = useLocale();

const jobs = ref([]);
const researchItems = ref([]);
const companyInfo = ref(null);
const loading = ref(true);
const loadError = ref('');
const researchError = ref('');
const busyResearchId = ref('');

const isAcademyScope = computed(() => route.query.scope === 'academy');
const ownJobs = computed(() => jobs.value.filter((job) => job.employerId === auth.user?.id));
const openJobs = computed(() => ownJobs.value.filter((job) => job.status === 'open'));
const openResearchCount = computed(
  () => researchItems.value.filter((item) => (item.status || 'open') === 'open').length
);
const savedAddresses = computed(() => companyInfo.value?.addresses ?? []);

function setScope(scope) {
  if (scope === 'academy') {
    if (!isAcademyScope.value) {
      router.replace({ name: 'employer-jobs', query: { scope: 'academy' } });
    }
    return;
  }
  if (isAcademyScope.value) {
    router.replace({ name: 'employer-jobs' });
  }
}

function addressLabelForJob(job) {
  if (savedAddresses.value.length <= 1) return '';
  if (!job?.city || String(job.city).trim().toLowerCase() === 'uzaktan') return '';
  const cityKey = String(job.city).trim().toLocaleLowerCase('tr');
  const match = savedAddresses.value.find(
    (addr) => String(addr?.city || '').trim().toLocaleLowerCase('tr') === cityKey
  );
  return match?.label?.trim() || job.city;
}

function formatResearchLocation(item) {
  const loc = [item?.city, item?.country].filter(Boolean).join(', ');
  if (item?.remote && loc) return `${loc} · Uzaktan`;
  if (item?.remote) return 'Uzaktan';
  return loc || '';
}

async function toggleResearchStatus(item) {
  if (!item?.id || busyResearchId.value) return;
  const nextStatus = (item.status || 'open') === 'open' ? 'closed' : 'open';
  busyResearchId.value = item.id;
  try {
    const updated = await updateResearchOpportunity(item.id, { status: nextStatus });
    researchItems.value = researchItems.value.map((entry) =>
      entry.id === item.id ? { ...entry, ...(updated || {}), status: nextStatus } : entry
    );
    ElMessage.success(nextStatus === 'closed' ? 'Akademik ilan kapatıldı' : 'Akademik ilan yeniden açıldı');
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error?.message || 'İlan durumu güncellenemedi.');
    }
  } finally {
    busyResearchId.value = '';
  }
}

async function handleDeleteResearch(item) {
  if (!item?.id || busyResearchId.value) return;
  try {
    await ElMessageBox.confirm(
      `"${item.title}" akademik ilanı kalıcı olarak silinecek. Devam edilsin mi?`,
      'Akademik ilanı sil',
      {
        confirmButtonText: 'Sil',
        cancelButtonText: 'Vazgeç',
        type: 'warning',
        confirmButtonClass: 'el-button--danger'
      }
    );
  } catch {
    return;
  }
  busyResearchId.value = item.id;
  try {
    await deleteResearchOpportunity(item.id);
    researchItems.value = researchItems.value.filter((entry) => entry.id !== item.id);
    ElMessage.success('Akademik ilan silindi');
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error?.message || 'Akademik ilan silinemedi.');
    }
  } finally {
    busyResearchId.value = '';
  }
}

async function load() {
  loading.value = true;
  loadError.value = '';
  researchError.value = '';
  const [jobsRes, researchRes, companyRes] = await Promise.allSettled([
    listJobs({ includeClosed: '1' }),
    listEmployerResearch(),
    getMyCompany()
  ]);

  if (jobsRes.status === 'fulfilled') {
    jobs.value = Array.isArray(jobsRes.value) ? jobsRes.value : [];
  } else {
    jobs.value = [];
    loadError.value = jobsRes.reason?.message || 'İlanlar yüklenemedi.';
  }

  if (researchRes.status === 'fulfilled') {
    researchItems.value = Array.isArray(researchRes.value) ? researchRes.value : [];
  } else {
    researchItems.value = [];
    researchError.value = researchRes.reason?.message || 'Akademik ilanlar yüklenemedi.';
  }

  companyInfo.value = companyRes.status === 'fulfilled' ? companyRes.value : null;

  if ((isAcademyScope.value && researchError.value) || (!isAcademyScope.value && loadError.value)) {
    ElMessage.error(isAcademyScope.value ? researchError.value : loadError.value);
  }
  loading.value = false;
}

onMounted(load);
</script>

<template>
  <div class="page employer-jobs-page">
    <PageHeader>
      <template #meta>
        <div class="page-head__meta">
          <template v-if="isAcademyScope">
            <span>{{ researchItems.length }} akademik ilan</span>
            <span>{{ openResearchCount }} açık</span>
          </template>
          <template v-else>
            <span>{{ ownJobs.length }} ilan</span>
            <span>{{ openJobs.length }} açık</span>
          </template>
        </div>
      </template>
      <template #actions>
        <div class="mode" role="tablist" aria-label="İlan kategorisi">
          <button
            type="button"
            role="tab"
            :aria-selected="!isAcademyScope"
            :class="{ 'is-active': !isAcademyScope }"
            @click="setScope('jobs')"
          >
            İş İlanları ({{ ownJobs.length }})
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="isAcademyScope"
            :class="{ 'is-active': isAcademyScope }"
            @click="setScope('academy')"
          >
            Akademik İlanlar ({{ researchItems.length }})
          </button>
        </div>

        <router-link
          v-if="isAcademyScope"
          to="/employer/research/new"
          class="btn btn--primary"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 5v14" />
            <path d="M5 12h14" />
          </svg>
          <span>Akademik ilan aç</span>
        </router-link>

        <router-link
          v-else
          to="/jobs/new"
          class="btn btn--primary"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 5v14" />
            <path d="M5 12h14" />
          </svg>
          <span>{{ t('ui.yeni_ilan_1wq2') }}</span>
        </router-link>
      </template>
    </PageHeader>

    <Transition name="page-fade" mode="out-in">
    <div v-if="loading" key="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <div v-else-if="isAcademyScope" key="academy">
      <AcademicApplications v-if="auth.user?.role === 'employer'" />

      <EmptyState
        v-if="researchError"
        title="Akademik ilanlar yüklenemedi."
        :text="researchError"
      >
        <button type="button" class="btn btn--primary" @click="load">Tekrar dene</button>
      </EmptyState>

      <EmptyState
        v-else-if="!researchItems.length"
        title="Henüz akademik ilanın yok."
        text="Araştırma asistanlığı, laboratuvar, burs veya doktora fırsatları açarak aday başvurularını toplayabilirsin."
      >
        <template #icon>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
            <path d="M6 12v5c3 3 9 3 12 0v-5" />
          </svg>
        </template>
        <router-link to="/employer/research/new" class="btn btn--primary">İlk akademik ilanı aç</router-link>
      </EmptyState>

      <div v-else v-sliding-menu="{ selector: '.ledger__row', radius: '12px', insetX: 6, insetY: 4 }" class="ledger ledger--employer-jobs">
        <div
          v-for="item in researchItems"
          :key="item.id"
          class="ledger__row ledger__row--academy"
        >
          <div class="ledger__body">
            <router-link
              :to="{ name: 'research-detail', params: { id: item.id } }"
              class="ledger__title"
            >
              {{ item.title }}
            </router-link>
            <div class="ledger__meta">
              <span v-if="item.institution?.name">{{ item.institution.name }}</span>
              <span v-if="item.type">{{ item.type }}</span>
              <span v-if="item.field">{{ item.field }}</span>
              <span v-if="formatResearchLocation(item)">{{ formatResearchLocation(item) }}</span>
              <span v-if="item.deadline">Son: {{ formatDate(item.deadline) }}</span>
            </div>
          </div>

          <div class="ledger__aside employer-research-aside">
            <span class="job-status-inline" :class="(item.status || 'open') === 'open' ? 'is-open' : 'is-closed'">
              <span class="job-status-inline__dot" aria-hidden="true"></span>
              {{ (item.status || 'open') === 'open' ? 'Açık' : 'Kapalı' }}
            </span>
            <div class="employer-research-actions">
              <router-link
                :to="{ name: 'research-edit', params: { id: item.id } }"
                class="btn btn--sm btn--ghost"
              >
                Düzenle
              </router-link>
              <button
                type="button"
                class="btn btn--sm btn--ghost"
                :disabled="busyResearchId === item.id"
                @click="toggleResearchStatus(item)"
              >
                {{ (item.status || 'open') === 'open' ? 'Kapat' : 'Aç' }}
              </button>
              <button
                type="button"
                class="btn btn--sm btn--danger"
                :disabled="busyResearchId === item.id"
                @click="handleDeleteResearch(item)"
              >
                Sil
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-else key="jobs">
      <EmptyState
        v-if="loadError"
        title="İlanlar yüklenemedi."
        :text="loadError"
      >
        <button type="button" class="btn btn--primary" @click="load">Tekrar dene</button>
      </EmptyState>

      <EmptyState
        v-else-if="!ownJobs.length"
        title="Henüz ilanın yok."
        text="Yeni ilan oluşturma sayfasından bilgilerini doldurarak ya da metin/döküman aktararak hemen ilan yayınlayabilirsin."
      >
        <template #icon>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="12" y1="18" x2="12" y2="12" />
            <line x1="9" y1="15" x2="15" y2="15" />
          </svg>
        </template>
        <router-link to="/jobs/new" class="btn btn--primary">İlk ilanını aç</router-link>
      </EmptyState>

      <div v-else v-sliding-menu="{ selector: '.ledger__row', radius: '12px', insetX: 6, insetY: 4 }" class="ledger ledger--employer-jobs">
        <router-link
          v-for="job in ownJobs"
          :key="job.id"
          :to="{ name: 'employer-job-detail', params: { id: job.id } }"
          class="ledger__row"
        >
          <span class="ledger__body">
            <span class="ledger__title">{{ job.title }}</span>
            <span v-if="job.employmentType || addressLabelForJob(job)" class="ledger__meta">
              <span v-if="job.employmentType">{{ job.employmentType }}</span>
              <span v-if="addressLabelForJob(job)">{{ addressLabelForJob(job) }}</span>
            </span>
          </span>
          <span class="ledger__aside">
            <span class="small muted">{{ formatSmartDayLabel(job.postedAt) }}</span>
            <span class="job-status-inline" :class="job.status === 'open' ? 'is-open' : 'is-closed'">
              <span class="job-status-inline__dot" aria-hidden="true"></span>
              {{ job.status === 'open' ? 'Açık' : 'Kapalı' }}
            </span>
          </span>
        </router-link>
      </div>
    </div>
    </Transition>
  </div>
</template>

<style scoped>
.employer-jobs-page {
  padding-bottom: 108px;
}

.ledger--employer-jobs .ledger__row {
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 12px 18px;
}

.ledger--employer-jobs .ledger__body {
  min-width: 0;
  flex: 1;
}

.ledger--employer-jobs .ledger__title {
  display: block;
  overflow-wrap: anywhere;
}

.ledger--employer-jobs .ledger__aside {
  flex-shrink: 0;
}

.employer-research-aside {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.employer-research-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

@media (max-width: 640px) {
  .ledger--employer-jobs .ledger__row {
    grid-template-columns: 1fr;
  }
}
</style>
