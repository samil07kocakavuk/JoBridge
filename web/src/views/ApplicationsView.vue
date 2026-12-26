<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { listApplications, markInterviewJoined, withdrawApplication } from '../api';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import { useDateFormat } from '../composables/useDateFormat';
import StatusPill from '../components/StatusPill.vue';
import EmptyState from '../components/EmptyState.vue';
import ScoreMeter from '../components/ScoreMeter.vue';

const router = useRouter();
const { formatDate, formatDateTime } = useDateFormat();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();
const loading = ref(true);
const loadError = ref('');
const applications = ref([]);

const shortlistedCount = computed(
  () => applications.value.filter((item) => ['shortlisted', 'interview'].includes(item.status)).length
);
const interviewCount = computed(
  () => applications.value.filter((item) => item.status === 'interview').length
);
const rejectedCount = computed(
  () => applications.value.filter((item) => item.status === 'rejected').length
);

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
    <div class="jobs-toolbar">
      <div class="page-head__meta">
        <span>{{ applications.length }} başvuru</span>
        <span>{{ shortlistedCount }} olumlu</span>
      </div>
      <div v-if="applications.length" class="jobs-toolbar__sources">
        <router-link to="/jobs" class="btn btn--primary">İlanlara git <span class="arrow">→</span></router-link>
      </div>
    </div>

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
        <router-link to="/jobs" class="btn btn--primary">İlanları keşfet <span class="arrow">→</span></router-link>
      </EmptyState>
    </template>

    <template v-else>
      <div class="stats">
        <div class="stat">
          <p class="stat__label">Toplam</p>
          <p class="stat__value">{{ applications.length }}</p>
          <p class="stat__note">Başvuru</p>
        </div>
        <div class="stat">
          <p class="stat__label">Kısa liste</p>
          <p class="stat__value">{{ shortlistedCount }}</p>
          <p class="stat__note">Olumlu dönüş</p>
        </div>
        <div class="stat">
          <p class="stat__label">Mülakat</p>
          <p class="stat__value">{{ interviewCount }}</p>
          <p class="stat__note">Devam eden</p>
        </div>
        <div class="stat">
          <p class="stat__label">Red</p>
          <p class="stat__value">{{ rejectedCount }}</p>
          <p class="stat__note">Kapanan</p>
        </div>
      </div>

      <div v-sliding-menu="{ selector: '.ledger__row', radius: '12px', insetX: 6, insetY: 4 }" class="ledger">
        <article v-for="(application, index) in applications" :key="application.id" class="ledger__row">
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
            <div class="cluster" style="margin-top: 12px">
              <StatusPill :status="application.status" />
              <StatusPill
                v-if="application.technicalScore != null"
                tone="success"
                :label="`Teknik ${application.technicalScore}`"
              />
              <span v-if="application.matchedSkills?.length" class="mono small muted">
                {{ application.matchedSkills.slice(0, 3).join(' · ') }}
              </span>
            </div>

            <div
              v-if="application.status === 'rejected' && application.rejectionReason"
              style="
                margin-top: 12px;
                padding: 10px 12px;
                border-radius: var(--radius-control);
                border: 1px solid color-mix(in srgb, var(--danger, #dc2626) 28%, var(--line));
                background: color-mix(in srgb, var(--danger, #dc2626) 8%, transparent);
              "
            >
              <span class="field__label" style="margin-bottom: 4px; display: block">İşveren açıklaması</span>
              <p class="small" style="margin: 0; white-space: pre-line">{{ application.rejectionReason }}</p>
            </div>

            <!-- Mülakat Kartı: Katıldı / Kaçırıldı / Planlandı -->
            <div
              v-if="application.interview?.candidateJoinedAt"
              style="
                margin-top: 12px;
                padding: 12px 14px;
                border-radius: var(--radius-control);
                border: 1px solid var(--line);
                background: var(--surface-2);
              "
            >
              <p class="small" style="margin: 0; font-weight: 600; color: var(--ink)">
                Mülakata katıldın · {{ formatDateTime(application.interview.candidateJoinedAt) }}
              </p>
              <p class="small muted" style="margin: 4px 0 0">
                Görüşme tamamlandıysa işverenden gelecek dönüşü bu sayfadan takip edebilirsin.
              </p>
              <div
                v-if="application.interview.meetLink && !isInterviewPast(application.interview)"
                style="display: flex; flex-wrap: wrap; gap: 10px; margin-top: 8px"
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
              style="
                margin-top: 12px;
                padding: 12px 14px;
                border-radius: var(--radius-control);
                border: 1px solid var(--line-strong);
                background: var(--surface-2);
              "
            >
              <p class="small" style="margin: 0; font-weight: 600; color: var(--ink)">
                Mülakatı kaçırdın · {{ formatDateTime(application.interview.startAt) }}
              </p>
              <p class="small muted" style="margin: 4px 0 0">
                Planlanan saatte görüşmeye katılım görünmüyor. İstersen işverene mesaj gönderip yeni tarih talep edebilirsin.
              </p>
              <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px">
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
              style="
                margin-top: 12px;
                padding: 12px 14px;
                border-radius: var(--radius-control);
                border: 1px solid var(--line);
                background: var(--surface-2);
              "
            >
              <p class="small" style="margin: 0; font-weight: 600; color: var(--ink)">
                Mülakat daveti · {{ formatDateTime(application.interview.startAt) }}
                <template v-if="application.interview.joinStatus === 'pending'">
                  <span class="muted" style="font-weight: 500"> · Katılım onayı bekliyor</span>
                </template>
                <template v-else-if="application.interview.joinStatus === 'rejected'">
                  <span class="muted" style="font-weight: 500"> · Katılım reddedildi</span>
                </template>
              </p>
              <p v-if="application.interview.organizer" class="small muted" style="margin: 4px 0 0">
                Düzenleyen: {{ application.interview.organizer }}
              </p>
              <div
                v-if="!application.interview.joinStatus || application.interview.joinStatus === 'approved'"
                style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px"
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
              <p v-else-if="application.interview.joinStatus === 'pending'" class="small muted" style="margin: 8px 0 0">
                İşveren katılımını onayladığında Meet bağlantısı burada açılacak.
              </p>
              <p v-else class="small muted" style="margin: 8px 0 0">
                İşveren bu mülakat için katılımını onaylamadı. Durum değişirse tekrar kontrol et.
              </p>
            </div>

            <div
              v-else-if="application.status === 'interview'"
              style="
                margin-top: 12px;
                padding: 10px 12px;
                border-radius: var(--radius-control);
                border: 1px solid var(--line);
                background: var(--surface-2);
              "
            >
              <p class="small muted" style="margin: 0">
                Başvurun mülakat aşamasında. İşveren Google Meet davetini oluşturduğunda bağlantı ve bildirim burada görünecek.
              </p>
            </div>
          </div>

          <div class="ledger__aside">
            <ScoreMeter :score="application.matchScore" tone="olive" />
            <div class="ledger__actions">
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
                class="btn btn--sm btn--danger"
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
