<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  listEmployerApplications,
  listEmployerApplicationTrash,
  moveApplicationToTrash,
  permanentlyDeleteApplication,
  restoreApplicationFromTrash
} from '../api';
import { useDateFormat } from '../composables/useDateFormat';
import { useLocale } from '../composables/useLocale';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import EmptyState from '../components/EmptyState.vue';
import StatusPill from '../components/StatusPill.vue';
import SlidingSelect from '../components/SlidingSelect.vue';

const router = useRouter();
const { formatDate } = useDateFormat();
const { locale , t } = useLocale();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();
const applications = ref([]);
const trashItems = ref([]);
const viewMode = ref('active');
const loading = ref(true);
const loadError = ref('');
const trashError = ref('');
const busyId = ref('');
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
  const compareLocale = locale.value === 'tr' ? 'tr' : locale.value;
  return [...map.values()].sort((a, b) => a.label.localeCompare(b.label, compareLocale));
});

const jobFilterSelectOptions = computed(() => [
  { label: 'Tüm ilanlar', value: '' },
  ...jobOptions.value.map((item) => ({ label: item.label, value: item.id }))
]);

const filtered = computed(() => {
  const loc = locale.value === 'tr' ? 'tr-TR' : undefined;
  const needle = search.value.trim().toLocaleLowerCase(loc);
  return applications.value.filter((item) => {
    const statusOk = !status.value || item.status === status.value;
    const jobOk = !jobFilter.value || item.jobId === jobFilter.value;
    const text = `${item.candidateName ?? ''} ${item.candidateEmail ?? ''} ${item.jobTitle ?? ''} ${item.jobCompany ?? ''}`.toLocaleLowerCase(loc);
    return statusOk && jobOk && (!needle || text.includes(needle));
  });
});

const hasActiveFilter = computed(() => Boolean(search.value.trim() || status.value || jobFilter.value));

const shortlisted = computed(
  () => applications.value.filter((item) => ['shortlisted', 'interview'].includes(item.status)).length
);
const interviews = computed(
  () => applications.value.filter((item) => item.status === 'interview').length
);

async function openMessages(application) {
  if (!application?.id || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('Mesaj göndermek'))) return;
  router.push({ name: 'messages', query: { applicationId: application.id } });
}

async function load() {
  loading.value = true;
  loadError.value = '';
  trashError.value = '';
  try {
    const [activeRes, trashRes] = await Promise.allSettled([
      listEmployerApplications(),
      listEmployerApplicationTrash()
    ]);
    if (activeRes.status === 'rejected') {
      throw activeRes.reason;
    }
    applications.value = activeRes.value;
    if (trashRes.status === 'fulfilled') {
      trashItems.value = trashRes.value;
    } else {
      trashItems.value = [];
      trashError.value = trashRes.reason?.message || 'Reddedilen başvurular arşivi yüklenemedi.';
    }
  } catch (error) {
    loadError.value = error?.message || 'Başvurular yüklenemedi.';
    ElMessage.error(loadError.value);
  } finally {
    loading.value = false;
  }
}

async function handleMoveToTrash(application) {
  if (busyId.value) return;
  try {
    await ElMessageBox.confirm(
      `"${application.candidateName || 'Aday'}" başvurusu reddedilen başvurular arşivine taşınacak ve 30 gün boyunca burada saklanacak. Devam edilsin mi?`,
      'Arşive taşı',
      {
        confirmButtonText: 'Arşive taşı',
        cancelButtonText: 'Vazgeç',
        type: 'warning',
        confirmButtonClass: 'el-button--danger'
      }
    );
  } catch {
    return;
  }
  busyId.value = application.id;
  try {
    await moveApplicationToTrash(application.id);
    ElMessage.success('Başvuru reddedilen başvurulara taşındı');
    await load();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    busyId.value = '';
  }
}

async function handleRestore(application) {
  if (busyId.value) return;
  busyId.value = application.id;
  try {
    await restoreApplicationFromTrash(application.id);
    ElMessage.success('Başvuru geri yüklendi');
    await load();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    busyId.value = '';
  }
}

async function handlePermanentDelete(application) {
  if (busyId.value) return;
  try {
    await ElMessageBox.confirm(
      `"${application.candidateName || 'Aday'}" başvurusu kalıcı olarak silinecek. Bu işlem geri alınamaz. Devam edilsin mi?`,
      'Kalıcı olarak sil',
      {
        confirmButtonText: 'Kalıcı sil',
        cancelButtonText: 'Vazgeç',
        type: 'warning',
        confirmButtonClass: 'el-button--danger'
      }
    );
  } catch {
    return;
  }
  busyId.value = application.id;
  try {
    await permanentlyDeleteApplication(application.id);
    ElMessage.success('Başvuru kalıcı olarak silindi');
    await load();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    busyId.value = '';
  }
}

onMounted(load);
</script>

<template>
  <div class="page">
    <template v-if="loading">
      <div class="stack-sm">
        <div class="skeleton skeleton--row"></div>
        <div class="skeleton skeleton--row"></div>
      </div>
    </template>

    <EmptyState
      v-else-if="loadError"
      title="Başvurular yüklenemedi."
      :text="loadError"
    >
      <button type="button" class="btn btn--primary" @click="load">Tekrar dene</button>
    </EmptyState>

    <template v-else>
      <div class="employer-apps-top">
        <div class="employer-apps-summary">
          <div class="employer-apps-chip">
            <span class="employer-apps-chip__label">{{ t('ui.toplam_basvuru_pjxk') }}</span>
            <strong class="employer-apps-chip__val">{{ applications.length }}</strong>
          </div>
          <div class="employer-apps-chip">
            <span class="employer-apps-chip__label">Kısa liste</span>
            <strong class="employer-apps-chip__val">{{ shortlisted }}</strong>
          </div>
          <div class="employer-apps-chip">
            <span class="employer-apps-chip__label">Mülakat</span>
            <strong class="employer-apps-chip__val">{{ interviews }}</strong>
          </div>
        </div>
      </div>

      <Transition name="page-fade" mode="out-in">
      <div v-if="viewMode === 'trash'" key="trash">
        <div class="employer-apps-subbar">
          <p class="muted small" style="margin: 0">
            Reddedilen başvurular 30 gün boyunca burada saklanır; süre dolunca otomatik olarak kalıcı silinir.
          </p>
          <button type="button" class="btn btn--sm btn--primary" @click="viewMode = 'active'">
            Başvurulara dön
          </button>
        </div>

        <EmptyState
          v-if="trashError"
          title="Reddedilen başvurular yüklenemedi."
          :text="trashError"
        >
          <button type="button" class="btn btn--primary" @click="load">Tekrar dene</button>
        </EmptyState>

        <EmptyState
          v-else-if="!trashItems.length"
          title="Reddedilen başvurular boş."
          text="Reddettikten sonra kaldırdığın başvurular 30 gün boyunca burada tutulur."
        >
          <button type="button" class="btn btn--ghost" @click="viewMode = 'active'">Başvurulara dön</button>
        </EmptyState>

        <div v-else class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>{{ t('role.candidate') }}</th>
                <th>İlan</th>
                <th>Arşiv Tarihi</th>
                <th>Kalan Süre</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in trashItems" :key="item.id">
                <td>
                  <div class="application-person">
                    <img
                      v-if="item.candidatePhotoUrl"
                      :src="item.candidatePhotoUrl"
                      alt="Aday fotoğrafı"
                      class="person-avatar person-avatar--xs"
                    />
                    <div>
                      <span class="application-person__name">{{ item.candidateName || 'Aday' }}</span>
                      <span class="table-sub">{{ item.candidateEmail }}</span>
                    </div>
                  </div>
                </td>
                <td>
                  <span>{{ item.jobTitle }}</span>
                  <span class="table-sub">{{ item.jobCompany }} · {{ item.jobCity || 'Uzaktan' }}</span>
                </td>
                <td>{{ formatDate(item.deletedAt) }}</td>
                <td>
                  <span class="pill pill--muted">{{ item.remainingDays }} gün kaldı</span>
                </td>
                <td class="employer-app-actions-cell">
                  <div class="employer-app-actions">
                    <button
                      type="button"
                      class="btn btn--sm btn--ghost"
                      :disabled="busyId === item.id"
                      @click="handleRestore(item)"
                    >
                      Geri yükle
                    </button>
                    <button
                      type="button"
                      class="btn btn--sm btn--danger"
                      :disabled="busyId === item.id"
                      @click="handlePermanentDelete(item)"
                    >
                      Kalıcı sil
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div v-else key="active">
        <div class="filter-row filter-row--employer-apps">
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
          <div class="employer-apps-trash-action">
            <button
              type="button"
              class="btn btn--sm btn--ghost"
              @click="viewMode = 'trash'"
            >
              {{ `Reddedilen Başvurular${trashItems.length ? ` (${trashItems.length})` : ''}` }}
            </button>
          </div>
        </div>

        <EmptyState
          v-if="!filtered.length"
          :title="hasActiveFilter ? 'Başvuru bulunamadı.' : 'Henüz başvuru yok.'"
          :text="hasActiveFilter ? 'Filtreyi temizleyerek tüm başvuruları tekrar görebilirsin.' : 'İlanlarınıza başvuru geldiğinde burada listelenecektir.'"
        >
          <button
            v-if="hasActiveFilter"
            type="button"
            class="btn btn--ghost"
            @click="search = ''; status = ''; jobFilter = ''"
          >
            Filtreyi temizle
          </button>
        </EmptyState>

        <div v-else class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>{{ t('role.candidate') }}</th>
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
                      @click="openMessages(application)"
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
                    <button
                      v-if="application.status === 'rejected'"
                      type="button"
                      class="btn btn--sm btn--danger"
                      title="Reddedilen başvurulara taşı"
                      aria-label="Reddedilen başvurulara taşı"
                      :disabled="busyId === application.id"
                      @click="handleMoveToTrash(application)"
                    >
                      {{ t('ui.sil_1s52') }}
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      </Transition>
    </template>
  </div>
</template>

<style scoped>
.employer-apps-top {
  margin-bottom: 10px;
}

.employer-apps-summary {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 18px;
}

.employer-apps-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
}

.employer-apps-chip__label {
  font-size: 0.82rem;
  font-weight: 500;
  color: var(--muted);
}

.employer-apps-chip__val {
  font-family: var(--mono);
  font-size: 0.94rem;
  font-weight: 700;
  color: var(--ink);
  line-height: 1;
}

.filter-row--employer-apps {
  align-items: flex-end;
  gap: 8px;
  margin: 10px 0 16px;
}

.filter-row--employer-apps .field {
  min-width: 140px;
  flex: 0 1 180px;
}

.filter-row--employer-apps .field__label {
  font-size: 0.72rem;
}

.filter-row--employer-apps .input,
.filter-row--employer-apps :deep(.ss-trigger) {
  height: 34px;
  min-height: 34px;
  padding: 5px 10px;
  font-size: 0.82rem;
}

.employer-apps-trash-action {
  margin-left: auto;
  display: flex;
  align-items: center;
}

.employer-apps-subbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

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

@media (max-width: 780px) {
  .employer-apps-trash-action {
    margin-left: 0;
  }
}
</style>
