<script setup>
import { useLocale } from '../composables/useLocale';
import AcademicApplications from '../components/AcademicApplications.vue';
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { getMyCompany, listJobs } from '../api';
import { useAuthStore } from '../stores/auth';
import { useDateFormat } from '../composables/useDateFormat';
import PageHeader from '../components/PageHeader.vue';
import EmptyState from '../components/EmptyState.vue';

const auth = useAuthStore();
const { formatSmartDayLabel } = useDateFormat();
const jobs = ref([]);
const companyInfo = ref(null);
const loading = ref(true);
const loadError = ref('');

const ownJobs = computed(() => jobs.value.filter((job) => job.employerId === auth.user?.id));
const openJobs = computed(() => ownJobs.value.filter((job) => job.status === 'open'));
const savedAddresses = computed(() => companyInfo.value?.addresses ?? []);

function addressLabelForJob(job) {
  if (savedAddresses.value.length <= 1) return '';
  if (!job?.city || String(job.city).trim().toLowerCase() === 'uzaktan') return '';
  const cityKey = String(job.city).trim().toLocaleLowerCase('tr');
  const match = savedAddresses.value.find(
    (addr) => String(addr?.city || '').trim().toLocaleLowerCase('tr') === cityKey
  );
  return match?.label?.trim() || job.city;
}

async function load() {
  loading.value = true;
  loadError.value = '';
  try {
    const [jobsList, company] = await Promise.all([
      listJobs({ includeClosed: '1' }),
      getMyCompany().catch(() => null)
    ]);
    jobs.value = jobsList;
    companyInfo.value = company;
  } catch (error) {
    loadError.value = error?.message || 'İlanlar yüklenemedi.';
    ElMessage.error(loadError.value);
  } finally {
    loading.value = false;
  }
}

onMounted(load);

const { t } = useLocale();
</script>

<template>
  <div class="page">
    <PageHeader>
      <template #meta>
        <div class="page-head__meta">
          <span>{{ ownJobs.length }} ilan</span>
          <span>{{ openJobs.length }} açık</span>
        </div>
      </template>
      <template #actions>
        <router-link to="/employer/research/new" class="btn btn--ghost">Akademik ilan aç</router-link>
        <router-link to="/jobs/new" class="btn btn--primary">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 5v14" />
            <path d="M5 12h14" />
          </svg>
          <span>{{ t('ui.yeni_ilan_1wq2') }}</span>
        </router-link>
      </template>
    </PageHeader>
    <AcademicApplications v-if="auth.user?.role === 'employer'" />

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else>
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

      <div v-else v-sliding-menu="{ selector: '.ledger__row', radius: '12px', insetX: 6, insetY: 4 }" class="ledger">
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
    </template>
  </div>
</template>
