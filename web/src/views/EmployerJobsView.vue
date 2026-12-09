<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { aiCreateJob, listJobs } from '../api';
import { useAuthStore } from '../stores/auth';
import PageHeader from '../components/PageHeader.vue';
import StatusPill from '../components/StatusPill.vue';
import EmptyState from '../components/EmptyState.vue';

const auth = useAuthStore();
const router = useRouter();
const jobs = ref([]);
const loading = ref(true);
const prompt = ref('');
const creating = ref(false);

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

async function createWithAi() {
  const text = prompt.value.trim();
  if (text.length < 5) {
    ElMessage.warning('İlan isteğini biraz daha açık yaz');
    return;
  }
  creating.value = true;
  try {
    const result = await aiCreateJob(text);
    ElMessage.success('İlan AI ile oluşturuldu');
    prompt.value = '';
    router.push({ name: 'job-detail', params: { id: result.job.id } });
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    creating.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="İşveren masası / İlanlarım"
      title="İlanlarım"
      lead="Yalnızca kendi ilanların. Doğal dille anlat, AI ilan taslağını oluşturup yayınlasın."
    >
      <template #meta>
        <div class="page-head__meta">
          <span>{{ ownJobs.length }} ilan</span>
          <span>{{ openJobs.length }} açık</span>
        </div>
      </template>
      <template #actions>
        <router-link to="/jobs/new" class="btn btn--ghost">Formla aç</router-link>
      </template>
    </PageHeader>

    <section class="panel" style="margin-bottom: 24px">
      <div class="panel__head">
        <div>
          <h2 class="panel__title">AI ile ilan aç</h2>
          <p class="form-note">Örn: “İstanbul’da Node.js ve MySQL bilen 2 yıl deneyimli backend developer ilanı aç, hibrit, 90-120 bin TL.”</p>
        </div>
        <span class="pill pill--success">Gemini</span>
      </div>
      <div class="panel__body stack">
        <textarea
          v-model="prompt"
          class="textarea"
          rows="3"
          placeholder="İlanını doğal dille anlat…"
          @keydown.ctrl.enter.prevent="createWithAi"
        ></textarea>
        <div class="form-actions" style="margin: 0">
          <button type="button" class="btn btn--accent" :disabled="creating" @click="createWithAi">
            {{ creating ? 'İlan oluşturuluyor…' : 'AI ile ilan oluştur' }}
          </button>
        </div>
      </div>
    </section>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="!ownJobs.length"
      index="01"
      title="Henüz ilanın yok."
      text="AI ile doğal dilden ilan oluştur veya formu kullan."
    >
      <router-link to="/jobs/new" class="btn btn--primary">Formla ilan aç</router-link>
    </EmptyState>

    <div v-else class="ledger">
      <router-link
        v-for="(job, index) in ownJobs"
        :key="job.id"
        :to="{ name: 'job-detail', params: { id: job.id } }"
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
