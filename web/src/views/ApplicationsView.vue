<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { listApplications, markInterviewJoined, withdrawApplication } from '../api';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import { useDateFormat } from '../composables/useDateFormat';
import { useLocale } from '../composables/useLocale';
import { useSlidingIndicator } from '../composables/useSlidingIndicator';
import { formatScoreOutOfTen, scoreNumberStyle } from '../utils/matchScore';
import EmptyState from '../components/EmptyState.vue';

const router = useRouter();
const { t } = useLocale();
const { formatDate, formatDateTime } = useDateFormat();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();
const loading = ref(true);
const loadError = ref('');
const applications = ref([]);
const activeFilter = ref('all');
const overviewGridRef = ref(null);
const { indicatorStyle: overviewIndicatorStyle } = useSlidingIndicator(overviewGridRef, activeFilter);

const APP_STATUS_TONES = {
  applied: 'info',
  reviewing: 'info',
  shortlisted: 'success',
  interview: 'success',
  rejected: 'danger',
  withdrawn: 'withdrawn',
  offer: 'success'
};

function appStatusLabel(status) {
  if (!status) return '';
  if (status === 'offer') return 'Teklif';
  return t(`status.${status}`);
}

function appStatusTone(status) {
  return APP_STATUS_TONES[status] || 'muted';
}

const shortlistedCount = computed(
  () => applications.value.filter((item) => ['shortlisted', 'interview'].includes(item.status)).length
);
const interviewCount = computed(
  () => applications.value.filter((item) => item.status === 'interview').length
);
const rejectedCount = computed(
  () => applications.value.filter((item) => item.status === 'rejected').length
);

const summaryCells = computed(() => [
  { key: 'all', label: 'Toplam', count: applications.value.length, note: 'Tüm başvurular', tone: 'neutral' },
  { key: 'shortlisted', label: 'Kısa liste', count: shortlistedCount.value, note: 'Olumlu süreç', tone: 'success' },
  { key: 'interview', label: 'Mülakat', count: interviewCount.value, note: 'Devam eden', tone: 'success' },
  { key: 'rejected', label: 'Red', count: rejectedCount.value, note: 'Kapanan', tone: 'danger' }
]);

const filteredApplications = computed(() => {
  if (activeFilter.value === 'shortlisted') {
    return applications.value.filter((item) => ['shortlisted', 'interview'].includes(item.status));
  }
  if (activeFilter.value === 'interview') {
    return applications.value.filter((item) => item.status === 'interview');
  }
  if (activeFilter.value === 'rejected') {
    return applications.value.filter((item) => item.status === 'rejected');
  }
  return applications.value;
});

function isInterviewPast(interview) {
  if (!interview?.startAt) return false;
  const endMs = new Date(interview.endAt || interview.startAt).getTime();
  return Number.isFinite(endMs) && endMs < Date.now();
}

function isInterviewMissed(interview) {
  if (!interview?.startAt) return false;
  if (interview.status === 'cancelled' || interview.joinStatus === 'rejected') return false;
  return !interview.candidateJoinedAt && isInterviewPast(interview);
}

async function handleJoinMeet(application) {
  const interview = application?.interview;
  if (!interview?.id) return;
  try {
    const updated = await markInterviewJoined(interview.id);
    if (updated?.candidateJoinedAt) {
      application.interview = { ...interview, ...updated };
    } else if (!interview.candidateJoinedAt) {
      application.interview = { ...interview, candidateJoinedAt: new Date().toISOString() };
    }
  } catch {
    // Non-blocking: candidate still proceeds to Google Meet in the new tab.
  }
}

async function load() {
  loading.value = true;
  loadError.value = '';
  try {
    applications.value = await listApplications();
  } catch (error) {
    loadError.value = error?.message || 'Başvurular yüklenemedi.';
    ElMessage.error(loadError.value);
  } finally {
    loading.value = false;
  }
}

async function openMessages(application) {
  if (!application?.id || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('Mesaj göndermek'))) return;
  router.push({ name: 'messages', query: { applicationId: application.id } });
}

async function withdraw(application) {
  if (!application?.id || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('Başvuruyu geri çekmek'))) return;
  try {
    await ElMessageBox.confirm('Başvuru geri çekilsin mi?', 'Başvuruyu geri çek', {
      type: 'warning'
    });
  } catch {
    return;
  }

  try {
    await withdrawApplication(application.id);
    ElMessage.success('Başvuru geri çekildi');
    await load();
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  }
}

onMounted(load);
</script>

<template>
  <div class="page">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="loadError"
      title="Başvurular yüklenemedi."
      :text="loadError"
    >
      <button type="button" class="btn btn--primary" @click="load">Tekrar dene</button>
    </EmptyState>

    <template v-else-if="!applications.length">
      <EmptyState
        title="Henüz başvurun yok."
        text="İlanlara göz at, profilinle eşleş ve ilk başvurunu yap."
      >
        <router-link to="/jobs" class="btn btn--primary">İlanları keşfet</router-link>
      </EmptyState>
    </template>

    <template v-else>
      <section class="app-overview-card" aria-label="Başvuru özeti ve filtre">
        <div class="app-overview-card__head">
          <div>
            <h2 class="app-overview-card__title">Başvuru Özeti</h2>
            <p class="app-overview-card__sub">Durumlarına göre dağılımı gör ve hızlıca filtrele.</p>
          </div>
          <router-link to="/jobs" class="btn btn--primary btn--sm">İlanlara git</router-link>
        </div>

        <div class="app-overview-track">
          <div
            ref="overviewGridRef"
            class="app-overview-grid"
            role="tablist"
            aria-label="Başvuru durum filtresi"
          >
            <span class="app-overview-grid__pill" :style="overviewIndicatorStyle" aria-hidden="true"></span>
            <button
              v-for="cell in summaryCells"
              :key="cell.key"
              type="button"
              role="tab"
              :aria-selected="activeFilter === cell.key"
              class="app-overview-cell"
              :class="{ 'is-active': activeFilter === cell.key }"
              @click="activeFilter = cell.key"
            >
              <span class="app-overview-cell__label">
                <span class="app-status__dot" :class="`is-${cell.tone}`" aria-hidden="true"></span>
                <span>{{ cell.label }}</span>
              </span>
              <span class="app-overview-cell__value">{{ cell.count }}</span>
              <span class="app-overview-cell__note">{{ cell.note }}</span>
            </button>
          </div>
        </div>
      </section>

      <div v-sliding-menu="{ selector: '.ledger__row', radius: '12px', insetX: 6, insetY: 4 }" class="ledger">
        <div v-if="!filteredApplications.length" class="app-overview-empty">
          Bu kategoride başvuru bulunmuyor.
        </div>

        <article v-for="(application, index) in filteredApplications" :key="application.id" class="ledger__row">
          <span class="ledger__index">{{ String(index + 1).padStart(2, '0') }}</span>

          <div class="ledger__body">
            <router-link
              :to="{ name: 'job-detail', params: { id: application.jobId } }"
              class="ledger__title"
            >
              {{ application.job?.title ?? 'İlan bulunamadı' }}
            </router-link>
            <div class="ledger__meta">
              <span>{{ application.job?.company ?? '—' }}</span>
              <span>{{ application.job?.city ?? '—' }}</span>
              <span>{{ formatDate(application.appliedAt) }}</span>
            </div>
            <div class="app-meta-row">
              <span class="app-status" :class="`is-${appStatusTone(application.status)}`">
                <span class="app-status__dot" aria-hidden="true"></span>
                <span>{{ appStatusLabel(application.status) }}</span>
              </span>
              <span v-if="application.matchScore != null" class="app-score-inline" :style="scoreNumberStyle(application.matchScore)">
                <span class="app-score-inline__num">{{ formatScoreOutOfTen(application.matchScore) }}</span><span class="app-score-inline__denom">/10 uyum</span>
              </span>
              <span v-if="application.technicalScore != null" class="app-tech-score">
                Teknik puan: <strong>{{ application.technicalScore }}</strong>
              </span>
              <span v-if="application.matchedSkills?.length" class="small muted">
                {{ application.matchedSkills.slice(0, 3).join(' · ') }}
              </span>
            </div>

            <div
              v-if="application.status === 'rejected' && application.rejectionReason"
              class="app-inline-section"
            >
              <span class="app-inline-section__label">İşveren açıklaması</span>
              <p class="small app-inline-section__text">{{ application.rejectionReason }}</p>
            </div>

            <!-- Mülakat Kartı: Katıldı / Kaçırıldı / Planlandı -->
            <div
              v-if="application.interview?.candidateJoinedAt"
              class="app-interview-card"
            >
              <p class="app-interview-card__title">
                <span class="app-status__dot is-success" aria-hidden="true"></span>
                <span>Mülakata katıldın · {{ formatDateTime(application.interview.candidateJoinedAt) }}</span>
              </p>
              <p class="small muted app-interview-card__text">
                Görüşme tamamlandıysa işverenden gelecek dönüşü bu sayfadan takip edebilirsin.
              </p>
              <div
                v-if="application.interview.meetLink && !isInterviewPast(application.interview)"
                class="app-interview-card__actions"
              >
                <a
                  :href="application.interview.meetLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn btn--sm btn--primary"
                >
                  Görüşmeye geri dön
                </a>
                <a
                  v-if="application.interview.htmlLink"
                  :href="application.interview.htmlLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn btn--sm btn--ghost"
                >
                  Takvim detayı
                </a>
              </div>
            </div>

            <div
              v-else-if="isInterviewMissed(application.interview)"
              class="app-interview-card"
            >
              <p class="app-interview-card__title">
                <span class="app-status__dot is-danger" aria-hidden="true"></span>
                <span>Mülakatı kaçırdın · {{ formatDateTime(application.interview.startAt) }}</span>
              </p>
              <p class="small muted app-interview-card__text">
                Planlanan saatte görüşmeye katılım görünmüyor. İstersen işverene mesaj gönderip yeni tarih talep edebilirsin.
              </p>
              <div class="app-interview-card__actions">
                <button
                  type="button"
                  class="btn btn--sm"
                  @click="router.push({ name: 'messages', query: { applicationId: application.id } })"
                >
                  Yeni tarih talep et
                </button>
              </div>
            </div>

            <div
              v-else-if="application.interview?.meetLink"
              class="app-interview-card"
            >
              <p class="app-interview-card__title">
                <span class="app-status__dot is-info" aria-hidden="true"></span>
                <span>
                  Mülakat daveti · {{ formatDateTime(application.interview.startAt) }}
                  <template v-if="application.interview.joinStatus === 'pending'">
                    <span class="muted app-interview-card__sub"> · Katılım onayı bekliyor</span>
                  </template>
                  <template v-else-if="application.interview.joinStatus === 'rejected'">
                    <span class="muted app-interview-card__sub"> · Katılım reddedildi</span>
                  </template>
                </span>
              </p>
              <p v-if="application.interview.organizer" class="small muted app-interview-card__text">
                Düzenleyen: {{ application.interview.organizer }}
              </p>
              <div
                v-if="!application.interview.joinStatus || application.interview.joinStatus === 'approved'"
                class="app-interview-card__actions"
              >
                <a
                  :href="application.interview.meetLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn btn--sm btn--primary"
                  @click="handleJoinMeet(application)"
                >
                  Google Meet'e katıl
                </a>
                <a
                  v-if="application.interview.htmlLink"
                  :href="application.interview.htmlLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn btn--sm btn--ghost"
                >
                  Takvim detayı
                </a>
              </div>
              <p v-else-if="application.interview.joinStatus === 'pending'" class="small muted app-interview-card__text">
                İşveren katılımını onayladığında Meet bağlantısı burada açılacak.
              </p>
              <p v-else class="small muted app-interview-card__text">
                İşveren bu mülakat için katılımını onaylamadı. Durum değişirse tekrar kontrol et.
              </p>
            </div>

            <div
              v-else-if="application.status === 'interview'"
              class="app-interview-card"
            >
              <p class="small muted app-interview-card__text" style="margin-top: 0">
                Başvurun mülakat aşamasında. İşveren Google Meet davetini oluşturduğunda bağlantı ve bildirim burada görünecek.
              </p>
            </div>
          </div>

          <div class="ledger__aside app-aside">
            <div class="ledger__actions app-actions">
              <router-link
                v-if="['applied', 'shortlisted', 'interview'].includes(application.status)"
                :to="{ name: 'technical-test', params: { id: application.id } }"
                class="btn btn--sm btn--primary"
              >
                Teknik test
              </router-link>
              <button
                v-if="application.job?.source === 'internal'"
                type="button"
                class="btn btn--sm"
                @click="openMessages(application)"
              >
                Mesaj
              </button>
              <button
                type="button"
                class="btn btn--sm"
                @click="router.push({ name: 'job-detail', params: { id: application.jobId } })"
              >
                İlanı gör
              </button>
              <button
                v-if="application.status !== 'withdrawn' && application.status !== 'rejected'"
                type="button"
                class="btn btn--sm btn--ghost app-withdraw-btn"
                @click="withdraw(application)"
              >
                Geri çek
              </button>
            </div>
          </div>
        </article>
      </div>
    </template>
  </div>
</template>

<style scoped>
.app-overview-card {
  margin-bottom: 16px;
  border-radius: var(--radius-surface);
  border: 1px solid var(--line);
  background: var(--surface);
  box-shadow: var(--shadow-xs);
  overflow: hidden;
}

.app-overview-card__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding: 14px 18px 12px;
}

.app-overview-card__title {
  margin: 0;
  font-family: var(--display);
  font-size: 0.98rem;
  font-weight: 700;
  color: var(--ink);
}

.app-overview-card__sub {
  margin: 2px 0 0;
  font-size: 0.8rem;
  color: var(--muted);
}

.app-overview-track {
  padding: 0 18px 16px;
}

.app-overview-grid {
  position: relative;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  padding: 4px;
  border-radius: 14px;
  border: 1px solid var(--line);
  background: var(--surface-2);
}

.app-overview-grid__pill {
  position: absolute;
  top: 0;
  left: 0;
  border-radius: 10px;
  background: var(--surface);
  box-shadow: var(--shadow-xs);
  pointer-events: none;
  z-index: 0;
  transition:
    transform 220ms cubic-bezier(0.22, 1, 0.36, 1),
    width 220ms cubic-bezier(0.22, 1, 0.36, 1),
    height 220ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 140ms ease;
}

.app-overview-cell {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  padding: 12px 16px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition: color 150ms var(--ease);
}

.app-overview-cell.is-active .app-overview-cell__label {
  color: var(--ink);
}

.app-overview-cell__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ink-2);
}

.app-overview-cell__value {
  font-family: var(--display);
  font-size: 1.35rem;
  font-weight: 700;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  line-height: 1.15;
}

.app-overview-cell__note {
  font-size: 0.74rem;
  color: var(--muted);
}

.app-status__dot.is-neutral {
  background: var(--muted);
}

.app-overview-empty {
  padding: 28px 20px;
  text-align: center;
  font-size: 0.88rem;
  color: var(--muted);
}

@media (max-width: 720px) {
  .app-overview-track {
    padding: 0 14px 14px;
  }

  .app-overview-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.app-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  margin-top: 10px;
}

.app-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--ink-2);
  white-space: nowrap;
}

.app-status__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex-shrink: 0;
}

.app-status.is-success,
.app-status__dot.is-success {
  color: #1f6f54;
}

.app-status.is-info,
.app-status__dot.is-info {
  color: var(--accent);
}

.app-status.is-danger,
.app-status__dot.is-danger {
  color: #a1463a;
}

.app-status.is-withdrawn {
  color: #806d54;
}

.app-status.is-muted {
  color: var(--muted);
}

:global(html.dark) .app-status.is-success,
:global(html.dark) .app-status__dot.is-success {
  color: #6db89b;
}

:global(html.dark) .app-status.is-danger,
:global(html.dark) .app-status__dot.is-danger {
  color: #d98c82;
}

:global(html.dark) .app-status.is-withdrawn {
  color: #b8a48a;
}

.app-score-inline {
  display: inline-flex;
  align-items: baseline;
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.app-score-inline__num {
  font-weight: 700;
  color: hsl(var(--score-hue, 0) 76% 40%);
}

.app-score-inline__denom {
  font-weight: 500;
  color: var(--muted);
}

:global(html.dark) .app-score-inline__num {
  color: hsl(var(--score-hue, 0) 80% 60%);
}

.app-tech-score {
  font-size: 0.8rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}

.app-tech-score strong {
  color: var(--ink-2);
  font-weight: 600;
}

.app-inline-section {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}

.app-inline-section__label {
  display: block;
  margin-bottom: 4px;
  font-size: 0.76rem;
  font-weight: 600;
  color: #a1463a;
}

:global(html.dark) .app-inline-section__label {
  color: #d98c82;
}

.app-inline-section__text {
  margin: 0;
  color: var(--ink-2);
  line-height: 1.45;
  white-space: pre-line;
}

.app-interview-card {
  margin-top: 12px;
  padding: 12px 14px;
  border-radius: var(--radius-control);
  border: 1px solid var(--line);
  background: var(--surface-2);
}

.app-interview-card__title {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink);
}

.app-interview-card__sub {
  font-weight: 500;
}

.app-interview-card__text {
  margin: 4px 0 0;
  color: var(--muted);
  line-height: 1.45;
}

.app-interview-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.app-aside {
  align-self: center;
  justify-content: flex-end;
}

.app-actions {
  justify-content: flex-end;
}

.app-withdraw-btn {
  color: var(--muted);
}

@media (hover: hover) {
  .app-withdraw-btn:hover {
    color: #a1463a;
    background: var(--surface-2);
  }

  :global(html.dark) .app-withdraw-btn:hover {
    color: #d98c82;
  }
}

@media (max-width: 720px) {
  .app-aside {
    align-self: flex-start;
    width: 100%;
  }

  .app-actions {
    justify-content: flex-start;
  }
}
</style>
