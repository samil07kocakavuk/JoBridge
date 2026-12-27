<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { deleteJob, getJob, listApplicants, updateApplicationStatus } from '../api';
import { useAuthStore } from '../stores/auth';
import { useDateFormat } from '../composables/useDateFormat';
import { getAvatarStyle, getInitials } from '../utils/avatar';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import PageHeader from '../components/PageHeader.vue';
import SkillList from '../components/SkillList.vue';
import EmptyState from '../components/EmptyState.vue';
import SlidingSelect from '../components/SlidingSelect.vue';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { formatDate } = useDateFormat();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();

const STATUS_OPTIONS = [
  { value: 'reviewing', label: 'İnceleniyor' },
  { value: 'shortlisted', label: 'Kısa liste' },
  { value: 'interview', label: 'Mülakat' },
  { value: 'rejected', label: 'Reddedildi' }
];

const REJECTED_STATUS_OPTIONS = [
  { value: 'reviewing', label: 'Reddi geri al' },
  { value: 'rejected', label: 'Reddedildi' }
];

function statusOptionsFor(applicant) {
  return applicant?.status === 'rejected' ? REJECTED_STATUS_OPTIONS : STATUS_OPTIONS;
}

const job = ref(null);
const applicants = ref([]);
const loading = ref(true);
const removing = ref(false);
const updatingId = ref('');

const shortlisted = computed(
  () => applicants.value.filter((item) => ['shortlisted', 'interview'].includes(item.status)).length
);
const interviews = computed(
  () => applicants.value.filter((item) => item.status === 'interview').length
);

const employmentParts = computed(() => {
  const parts = String(job.value?.employmentType || '')
    .split('·')
    .map((p) => p.trim())
    .filter(Boolean);
  return {
    type: parts[0] || 'Belirtilmedi',
    model: parts[1] || (String(job.value?.city || '').toLowerCase() === 'uzaktan' ? 'Uzaktan' : 'Belirtilmedi')
  };
});

function displayName(applicant) {
  return applicant.candidateName || applicant.cv?.name || applicant.candidateEmail || 'Aday';
}

function initialsOf(name) {
  return getInitials(name);
}

async function load() {
  loading.value = true;
  try {
    const jobResult = await getJob(route.params.id);
    if (jobResult.source !== 'internal' || jobResult.employerId !== auth.user?.id) {
      ElMessage.warning('Bu ilan size ait değil');
      router.push({ name: 'employer-jobs' });
      return;
    }
    job.value = jobResult;
    applicants.value = await listApplicants(jobResult.id);
  } catch (error) {
    ElMessage.error(error.message);
    router.push({ name: 'employer-jobs' });
  } finally {
    loading.value = false;
  }
}

async function onApplicantStatusChange(applicant, nextStatus) {
  if (!applicant?.id || applicant.status === 'withdrawn' || !nextStatus || nextStatus === applicant.status || updatingId.value) return;
  if (!(await ensureVerifiedEmail('Başvuru durumunu güncellemek'))) return;

  let rejectionReason = '';
  if (nextStatus === 'rejected') {
    try {
      const { value } = await ElMessageBox.prompt(
        'Adaya iletilecek kısa bir red nedeni yazın (opsiyonel).',
        'Başvuruyu reddet',
        {
          confirmButtonText: 'Reddet',
          cancelButtonText: 'Vazgeç',
          inputPlaceholder: 'Örn. Pozisyon için farklı deneyim profili arıyoruz'
        }
      );
      rejectionReason = String(value || '').trim();
    } catch {
      return;
    }
  }

  updatingId.value = applicant.id;
  try {
    const updated = await updateApplicationStatus(
      applicant.id,
      nextStatus,
      nextStatus === 'rejected' ? rejectionReason : undefined
    );
    applicants.value = applicants.value.map((item) =>
      item.id === applicant.id ? { ...item, ...updated } : item
    );
    ElMessage.success('Başvuru durumu güncellendi');
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    updatingId.value = '';
  }
}

async function remove() {
  if (removing.value || verifyPromptOpen.value || !job.value?.id) return;
  if (!(await ensureVerifiedEmail('İlanı silmek'))) return;
  try {
    await ElMessageBox.confirm(
      `"${job.value.title}" ilanı kalıcı olarak silinsin mi? Bu işlem geri alınamaz.`,
      'İlanı sil',
      {
        type: 'warning',
        confirmButtonText: 'Evet, sil',
        cancelButtonText: 'Vazgeç',
        confirmButtonClass: 'el-button--danger'
      }
    );
  } catch {
    return;
  }
  removing.value = true;
  try {
    await deleteJob(job.value.id);
    ElMessage.success('İlan silindi');
    router.push({ name: 'employer-jobs' });
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    removing.value = false;
  }
}

onMounted(load);

const { t } = useLocale();
</script>

<template>
  <div class="page">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 60%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else-if="job">
      <PageHeader>
        <template #title>
          <div class="job-detail-title-row">
            <button
              type="button"
              class="btn--icon-plain job-detail-back"
              aria-label="İlanlarıma dön"
              title="İlanlarıma dön"
              @click="router.push({ name: 'employer-jobs' })"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>
            <h1 class="detail-title">{{ job.title }}</h1>
          </div>
        </template>
        <template #meta>
          <div class="detail-sub job-detail-sub">
            <span>{{ job.company }}</span>
            <span>{{ job.city || 'Uzaktan' }}</span>
            <span>{{ formatDate(job.postedAt) }}</span>
            <span v-if="job.salary">{{ job.salary }}</span>
          </div>
        </template>
        <template #actions>
          <router-link
            :to="{ name: 'job-edit', params: { id: job.id } }"
            class="btn btn--ghost"
          >
            Düzenle
          </router-link>
          <button type="button" class="btn btn--danger-solid" :disabled="removing" @click="remove">
            {{ removing ? 'Siliniyor…' : 'Sil' }}
          </button>
        </template>
      </PageHeader>

      <div class="split split--job job-detail-grid">
        <div class="stack">
          <div class="job-stats-strip">
            <span class="job-stats-strip__item">
              <strong>{{ applicants.length }}</strong> Başvuru
            </span>
            <span class="job-stats-strip__dot" aria-hidden="true">·</span>
            <span class="job-stats-strip__item">
              <strong>{{ shortlisted }}</strong> Kısa liste
            </span>
            <span class="job-stats-strip__dot" aria-hidden="true">·</span>
            <span class="job-stats-strip__item">
              <strong>{{ interviews }}</strong> Mülakat
            </span>
            <span class="job-stats-strip__dot" aria-hidden="true">·</span>
            <span class="job-stats-strip__item">
              <strong>{{ job.openings ?? 1 }}</strong> Alınacak kişi
            </span>
          </div>

          <section class="stack-sm">
            <div class="job-applicants-head">
              <h2 class="section__title" style="margin: 0">Başvuranlar</h2>
              <span class="mono small muted">{{ applicants.length }} aday</span>
            </div>

            <EmptyState
              v-if="!applicants.length"
              title="Henüz başvuru yok"
              text="Bu ilana aday başvuruları geldikçe burada uyum puanı ve durumuyla alt alta listelenecek."
            />

            <div v-else class="job-applicants-list">
              <article v-for="(applicant, index) in applicants" :key="applicant.id" class="job-applicant-card">
                <div class="job-applicant-card__top">
                  <div class="job-applicant-card__person">
                    <span class="job-applicant-card__rank mono">{{ String(index + 1).padStart(2, '0') }}</span>
                    <img
                      v-if="applicant.candidatePhotoUrl"
                      :src="applicant.candidatePhotoUrl"
                      alt="Aday fotoğrafı"
                      class="person-avatar person-avatar--sm"
                    />
                    <span
                      v-else
                      class="person-avatar person-avatar--sm person-avatar--fallback profile-avatar--initials"
                      :style="getAvatarStyle(displayName(applicant))"
                    >
                      {{ initialsOf(displayName(applicant)) }}
                    </span>
                    <div class="job-applicant-card__identity">
                      <router-link
                        :to="{ name: 'applicant-detail', params: { jobId: job.id, applicationId: applicant.id } }"
                        class="job-applicant-card__name"
                      >
                        {{ displayName(applicant) }}
                      </router-link>
                      <p class="job-applicant-card__meta">
                        <span>{{ applicant.candidateEmail || 'E-posta gizli' }}</span>
                        <span v-if="applicant.cv?.headline"> · {{ applicant.cv.headline }}</span>
                        <span> · {{ formatDate(applicant.appliedAt) }}</span>
                      </p>
                    </div>
                  </div>

                  <div class="job-applicant-card__controls">
                    <span class="job-applicant-score mono" :title="`Uyum skoru: ${Math.round(applicant.matchScore ?? 0)}/100`">
                      {{ ((Number(applicant.matchScore ?? 0)) / 10).toFixed(1) }}<span>/10</span>
                    </span>
                    <div class="job-applicant-status-select">
                      <StatusPill v-if="applicant.status === 'withdrawn'" status="withdrawn" />
                      <SlidingSelect
                        v-else
                        :model-value="applicant.status"
                        :options="statusOptionsFor(applicant)"
                        :placeholder="applicant.status === 'applied' ? 'Başvuruldu' : 'Durum seç'"
                        compact
                        :disabled="updatingId === applicant.id"
                        aria-label="Başvuru durumu"
                        @change="(val) => onApplicantStatusChange(applicant, val)"
                      />
                    </div>
                    <router-link
                      :to="{ name: 'applicant-detail', params: { jobId: job.id, applicationId: applicant.id } }"
                      class="btn btn--sm btn--ghost"
                    >
                      İncele
                    </router-link>
                  </div>
                </div>

                <div v-if="(applicant.matchedSkills ?? []).length || (applicant.missingSkills ?? []).length" class="job-applicant-card__skills">
                  <SkillList v-if="(applicant.matchedSkills ?? []).length" :skills="applicant.matchedSkills" variant="match" label="Eşleşen" />
                  <SkillList v-if="(applicant.missingSkills ?? []).length" :skills="applicant.missingSkills" variant="missing" label="Eksik" />
                </div>
              </article>
            </div>
          </section>
        </div>

        <aside class="rail job-detail-rail">
          <div class="rail-card job-kunye-card">
            <div class="job-kunye-card__head">
              <p class="rail-card__label" style="margin: 0">İlan künyesi</p>
              <span class="job-status-inline" :class="job.status === 'open' ? 'is-open' : 'is-closed'">
                <span class="job-status-inline__dot" aria-hidden="true"></span>
                {{ job.status === 'open' ? 'Açık' : 'Kapalı' }}
              </span>
            </div>

            <div class="job-kunye-grid">
              <div class="job-kunye-item">
                <span class="job-kunye-item__label">Alınacak kişi</span>
                <strong class="job-kunye-item__value">{{ job.openings ?? 1 }} kişi</strong>
              </div>
              <div class="job-kunye-item">
                <span class="job-kunye-item__label">{{ t('ui.konum_179s') }}</span>
                <strong class="job-kunye-item__value">{{ job.city || 'Uzaktan' }}</strong>
              </div>
              <div class="job-kunye-item">
                <span class="job-kunye-item__label">Çalışma tipi</span>
                <strong class="job-kunye-item__value">{{ employmentParts.type }}</strong>
              </div>
              <div class="job-kunye-item">
                <span class="job-kunye-item__label">Çalışma modeli</span>
                <strong class="job-kunye-item__value">{{ employmentParts.model }}</strong>
              </div>
              <div class="job-kunye-item">
                <span class="job-kunye-item__label">Maaş</span>
                <strong class="job-kunye-item__value">{{ job.salary || 'Belirtilmedi' }}</strong>
              </div>
              <div class="job-kunye-item">
                <span class="job-kunye-item__label">Yayın tarihi</span>
                <strong class="job-kunye-item__value">{{ formatDate(job.postedAt) }}</strong>
              </div>
            </div>
          </div>

          <div class="rail-card stack">
            <p class="rail-card__label" style="margin: 0">İlan metni</p>
            <p v-if="job.description" class="job-rail-description">{{ job.description }}</p>
            <p v-else class="muted small" style="margin: 0">Açıklama girilmedi.</p>
            <div v-if="(job.skills ?? []).length" class="job-rail-skills">
              <SkillList :skills="job.skills" label="Aranan yetkinlikler" />
            </div>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.job-detail-title-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.job-detail-back {
  flex-shrink: 0;
}

.job-stats-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  padding: 10px 14px;
  border-radius: var(--radius-control);
  border: 1px solid var(--line);
  background: var(--surface);
  font-size: 0.86rem;
  color: var(--muted);
}

.job-stats-strip__item strong {
  color: var(--ink);
  font-weight: 600;
  margin-right: 4px;
}

.job-stats-strip__dot {
  opacity: 0.45;
}

.job-applicants-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.job-applicants-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.job-applicant-card {
  padding: 14px 16px;
  border-radius: var(--radius-surface);
  border: 1px solid var(--line);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
  gap: 12px;
  transition: border-color 150ms var(--ease);
}

@media (hover: hover) {
  .job-applicant-card:hover {
    border-color: var(--line-strong);
  }
}

.job-applicant-card__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.job-applicant-card__person {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1 1 240px;
}

.job-applicant-card__rank {
  font-size: 0.78rem;
  color: var(--muted);
  flex-shrink: 0;
}

.person-avatar--fallback {
  display: inline-grid;
  place-items: center;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.76rem;
  font-weight: 700;
}

.job-applicant-card__identity {
  min-width: 0;
  flex: 1;
}

.job-applicant-card__name {
  display: inline-block;
  font-weight: 600;
  color: var(--ink);
  text-decoration: none;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (hover: hover) {
  .job-applicant-card__name:hover {
    color: var(--accent);
  }
}

.job-applicant-card__meta {
  margin: 2px 0 0;
  font-size: 0.8rem;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.job-applicant-card__controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.job-applicant-score {
  font-size: 0.92rem;
  font-weight: 700;
  color: var(--ink);
  padding: 4px 8px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--line);
}

.job-applicant-score span {
  font-weight: 400;
  font-size: 0.76rem;
  color: var(--muted);
}

.job-applicant-status-select {
  width: 138px;
}

.job-applicant-card__skills {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}

.job-detail-grid {
  grid-template-columns: minmax(0, 1fr) 360px;
  align-items: start;
}

@media (max-width: 1040px) {
  .job-detail-grid {
    grid-template-columns: 1fr;
  }
}

.job-detail-rail {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.job-kunye-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.job-kunye-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.job-kunye-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 16px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}

.job-kunye-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.job-kunye-item__label {
  font-size: 0.74rem;
  color: var(--muted);
}

.job-kunye-item__value {
  font-size: 0.86rem;
  font-weight: 600;
  color: var(--ink);
  word-break: break-word;
}

.job-rail-description {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.65;
  color: var(--ink-2);
  white-space: pre-line;
  max-height: 360px;
  overflow-y: auto;
}

.job-rail-skills {
  padding-top: 12px;
  border-top: 1px solid var(--line);
}
</style>
