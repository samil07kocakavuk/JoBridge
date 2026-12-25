<script setup>
import AcademicApplications from '../components/AcademicApplications.vue';
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { listJobs } from '../api';
import { useAuthStore } from '../stores/auth';
import { useDateFormat } from '../composables/useDateFormat';
import PageHeader from '../components/PageHeader.vue';
import StatusPill from '../components/StatusPill.vue';
import EmptyState from '../components/EmptyState.vue';

const auth = useAuthStore();
const { formatDate } = useDateFormat();
const jobs = ref([]);
const loading = ref(true);

const ownJobs = computed(() => jobs.value.filter((job) => job.employerId === auth.user?.id));
const openJobs = computed(() => ownJobs.value.filter((job) => job.status === 'open'));

async function load() {
  loading.value = true;
  try {
    jobs.value = await listJobs();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
}

onMounted(load);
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
          <span>Yeni ilan</span>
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
        v-if="!ownJobs.length"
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
          v-for="(job, index) in ownJobs"
          :key="job.id"
          :to="{ name: 'employer-job-detail', params: { id: job.id } }"
          class="ledger__row"
        >
          <span class="ledger__index">{{ String(index + 1).padStart(2, '0') }}</span>
          <span class="ledger__body">
            <span class="ledger__title">{{ job.title }}</span>
            <span class="ledger__meta">
              <span>{{ job.company }}</span>
              <span>{{ job.city || 'Uzaktan' }}</span>
              <span>{{ formatDate(job.postedAt) }}</span>
              <span>{{ job.skills?.length ?? 0 }} yetkinlik</span>
            </span>
          </span>
          <span class="ledger__aside">
            <StatusPill :status="job.status" />
            <span class="mono small muted">{{ job.employmentType || '—' }}</span>
          </span>
        </router-link>
      </div>
    </template>
  </div>
</template>
