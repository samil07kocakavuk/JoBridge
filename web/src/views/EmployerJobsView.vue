<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { listJobs } from '../api';
import { useAuthStore } from '../stores/auth';
import PageHeader from '../components/PageHeader.vue';
import StatusPill from '../components/StatusPill.vue';
import EmptyState from '../components/EmptyState.vue';

const auth = useAuthStore();
const router = useRouter();
const jobs = ref([]);
const loading = ref(true);

const ownJobs = computed(() => jobs.value.filter((job) => job.employerId === auth.user?.id));
const openJobs = computed(() => ownJobs.value.filter((job) => job.status === 'open'));

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('tr-TR');
}

async function load() {
  loading.value = true;
  try {
    const all = await listJobs();
    jobs.value = all;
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
    <PageHeader
      eyebrow="İşveren masası / İlanlarım"
      title="İlanlarım"
      lead="Yalnızca kendi ilanların. Sağ alttaki İşveren Asistanı ile doğal dilden ilan açabilirsin."
    >
      <template #meta>
        <div class="page-head__meta">
          <span>{{ ownJobs.length }} ilan</span>
          <span>{{ openJobs.length }} açık</span>
        </div>
      </template>
      <template #actions>
        <router-link to="/employer/applications" class="btn btn--ghost">Başvurular</router-link>
        <router-link to="/jobs/new" class="btn btn--primary">Yeni ilan</router-link>
      </template>
    </PageHeader>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="!ownJobs.length"
      index="01"
      title="Henüz ilanın yok."
      text="Sağ alttaki asistanla doğal dilden ilan oluştur veya formu kullan."
    >
      <router-link to="/jobs/new" class="btn btn--primary">Formla ilan aç</router-link>
    </EmptyState>

    <div v-else class="ledger">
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
  </div>
</template>
