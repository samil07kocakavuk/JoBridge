<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { listEmployerApplications } from '../api';
import PageHeader from '../components/PageHeader.vue';
import EmptyState from '../components/EmptyState.vue';
import StatusPill from '../components/StatusPill.vue';
import SlidingSelect from '../components/SlidingSelect.vue';

const router = useRouter();
const applications = ref([]);
const loading = ref(true);
const status = ref('');
const search = ref('');
const jobFilter = ref('');

const statusFilterOptions = [
  { label: 'Tümü', value: '' },
  { label: 'Başvurdu', value: 'applied' },
  { label: 'Kısa liste', value: 'shortlisted' },
  { label: 'Mülakat', value: 'interview' },
  { label: 'Reddedildi', value: 'rejected' },
  { label: 'Geri çekildi', value: 'withdrawn' }
];

const jobFilterSelectOptions = computed(() => [
  { label: 'Tüm ilanlar', value: '' },
  ...jobOptions.value.map((item) => ({ label: item.label, value: item.id }))
]);

const jobOptions = computed(() => {
  const map = new Map();
  for (const item of applications.value) {
    if (item.jobId && !map.has(item.jobId)) {
      map.set(item.jobId, {
        id: item.jobId,
        label: [item.jobTitle, item.jobCompany].filter(Boolean).join(' · ')
      });
    }
  }
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label, 'tr'));
});

const filtered = computed(() => {
  const needle = search.value.trim().toLocaleLowerCase('tr-TR');
  return applications.value.filter((item) => {
    const statusOk = !status.value || item.status === status.value;
    const jobOk = !jobFilter.value || item.jobId === jobFilter.value;
    const text = `${item.candidateName ?? ''} ${item.candidateEmail ?? ''} ${item.jobTitle ?? ''} ${item.jobCompany ?? ''}`.toLocaleLowerCase('tr-TR');
    return statusOk && jobOk && (!needle || text.includes(needle));
  });
});

const shortlisted = computed(
  () => applications.value.filter((item) => ['shortlisted', 'interview'].includes(item.status)).length
);
const interviews = computed(
  () => applications.value.filter((item) => item.status === 'interview').length
);

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('tr-TR');
}

async function load() {
  loading.value = true;
  try {
    applications.value = await listEmployerApplications();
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
      title="Başvurular"
      lead="Tüm ilanlarındaki adayları tek yerde incele. Karnesini aç, mesaj gönder veya mülakata al."
    >
      <template #actions>
        <router-link to="/employer/jobs" class="btn btn--ghost">İlanlarım</router-link>
        <router-link to="/jobs/new" class="btn btn--primary">Yeni ilan</router-link>
      </template>
    </PageHeader>

    <template v-if="loading">
      <div class="stack-sm">
        <div class="skeleton skeleton--row"></div>
        <div class="skeleton skeleton--row"></div>
      </div>
    </template>

    <template v-else>
      <div class="stats stats--three">
        <div class="stat">
          <p class="stat__label">Toplam başvuru</p>
          <p class="stat__value">{{ applications.length }}</p>
          <p class="stat__note">İlanlarınızdaki adaylar</p>
        </div>
        <div class="stat">
          <p class="stat__label">Kısa liste</p>
          <p class="stat__value">{{ shortlisted }}</p>
          <p class="stat__note">Olumlu ilerleyen</p>
        </div>
        <div class="stat">
          <p class="stat__label">Mülakat</p>
          <p class="stat__value">{{ interviews }}</p>
          <p class="stat__note">Planlanan görüşme</p>
        </div>
      </div>

      <div class="filter-row">
        <label class="field">
          <span class="field__label">Ara</span>
          <input v-model="search" class="input" placeholder="Aday, e-posta veya ilan" />
        </label>
        <div class="field">
          <span class="field__label">İlan</span>
          <SlidingSelect v-model="jobFilter" :options="jobFilterSelectOptions" aria-label="İlan" />
        </div>
        <div class="field">
          <span class="field__label">Durum</span>
          <SlidingSelect v-model="status" :options="statusFilterOptions" aria-label="Durum" />
        </div>
      </div>

      <EmptyState
        v-if="!filtered.length"
        index="BAŞVURU"
        title="Başvuru bulunamadı."
        text="Filtreyi temizle veya yeni bir ilan aç."
      >
        <button type="button" class="btn btn--ghost" @click="search = ''; status = ''; jobFilter = ''">Filtreyi temizle</button>
      </EmptyState>

      <div v-else class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Aday</th>
              <th>İlan</th>
              <th>Durum</th>
              <th>Uyum</th>
              <th>Teknik</th>
              <th>Tarih</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="application in filtered" :key="application.id">
              <td>
                <div class="application-person">
                  <img
                    v-if="application.candidatePhotoUrl"
                    :src="application.candidatePhotoUrl"
                    alt="Aday fotoğrafı"
                    class="person-avatar person-avatar--xs"
                  />
                  <div>
                    <router-link
                      :to="{ name: 'applicant-detail', params: { jobId: application.jobId, applicationId: application.id } }"
                      class="application-person__name"
                    >
                      {{ application.candidateName || 'Aday' }}
                    </router-link>
                    <span class="table-sub">{{ application.candidateEmail }}</span>
                  </div>
                </div>
              </td>
              <td>
                <router-link
                  :to="{ name: 'employer-job-detail', params: { id: application.jobId } }"
                  class="text-link"
                >
                  {{ application.jobTitle }}
                </router-link>
                <span class="table-sub">{{ application.jobCompany }} · {{ application.jobCity || 'Uzaktan' }}</span>
              </td>
              <td><StatusPill :status="application.status" /></td>
              <td>{{ application.matchScore }}</td>
              <td>{{ application.technicalScore ?? '—' }}</td>
              <td>{{ formatDate(application.appliedAt) }}</td>
              <td class="employer-app-actions-cell">
                <div class="employer-app-actions">
                  <router-link
                    :to="{ name: 'applicant-detail', params: { jobId: application.jobId, applicationId: application.id } }"
                    class="btn btn--sm"
                  >
                    Karne
                  </router-link>
                  <button
                    type="button"
                    class="btn btn--sm btn--ghost"
                    @click="router.push({ name: 'messages', query: { applicationId: application.id } })"
                  >
                    Mesaj
                  </button>
                  <router-link
                    v-if="application.status === 'interview'"
                    :to="{ name: 'meet', query: { applicationId: application.id } }"
                    class="btn btn--sm btn--accent"
                  >
                    Mülakat
                  </router-link>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.employer-app-actions-cell {
  text-align: right;
  vertical-align: middle;
  white-space: nowrap;
}

.employer-app-actions {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: nowrap;
  gap: 6px;
  vertical-align: middle;
  white-space: nowrap;
}
</style>
