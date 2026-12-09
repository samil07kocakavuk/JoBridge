<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  aiPlanInterview,
  aiRankApplicants,
  getJob,
  getMeetOauthUrl,
  getMeetStatus,
  listApplicants,
  scheduleApplicationInterview,
  updateApplicationStatus
} from '../api';
import PageHeader from '../components/PageHeader.vue';
import StatusPill from '../components/StatusPill.vue';
import ScoreMeter from '../components/ScoreMeter.vue';
import EmptyState from '../components/EmptyState.vue';
import SkillList from '../components/SkillList.vue';

const route = useRoute();
const router = useRouter();

const job = ref(null);
const applicants = ref([]);
const meetStatus = ref({ configured: false, connected: false, organizer: null });
const loading = ref(true);
const updatingId = ref('');
const connectingGoogle = ref(false);
const scheduleTarget = ref(null);
const scheduling = ref(false);
const aiPrompt = ref('');
const aiRanking = ref(null);
const aiRankingLoading = ref(false);
const aiInterviewPrompt = ref('');
const aiInterviewLoading = ref(false);

function toLocalDateTimeInputValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function defaultInterviewSlot() {
  const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  return {
    startLocal: toLocalDateTimeInputValue(start),
    endLocal: toLocalDateTimeInputValue(end)
  };
}

const interviewForm = reactive({
  title: '',
  description: '',
  startLocal: '',
  endLocal: '',
  extraAttendees: ''
});

const shortlistedCount = computed(
  () => applicants.value.filter((item) => ['shortlisted', 'interview'].includes(item.status)).length
);
const averageScore = computed(() => {
  if (!applicants.value.length) return 0;
  const total = applicants.value.reduce((sum, item) => sum + (Number(item.matchScore) || 0), 0);
  return Math.round(total / applicants.value.length);
});

function displayName(applicant) {
  const name = applicant.candidateName?.trim();
  if (!name || name === 'candidate') return 'Aday';
  if (name === 'employer') return 'İşveren';
  return name;
}

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('tr-TR');
}

function formatDateTime(value) {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleString('tr-TR', {
      dateStyle: 'medium',
      timeStyle: 'short'
    });
  } catch {
    return value;
  }
}

function toIstanbulIso(localValue) {
  if (!localValue) return '';
  const withSeconds = localValue.length === 16 ? `${localValue}:00` : localValue;
  return `${withSeconds}+03:00`;
}

async function load() {
  loading.value = true;
  try {
    const [jobRes, applicantsRes, meetRes] = await Promise.all([
      getJob(route.params.id),
      listApplicants(route.params.id),
      getMeetStatus().catch(() => ({ configured: false, connected: false, organizer: null }))
    ]);
    job.value = jobRes;
    applicants.value = applicantsRes;
    meetStatus.value = meetRes;
  } catch (error) {
    ElMessage.error(error.message);
    router.push({ name: 'jobs' });
  } finally {
    loading.value = false;
  }
}

async function setStatus(applicant, status) {
  updatingId.value = applicant.id;
  try {
    await updateApplicationStatus(applicant.id, status);
    ElMessage.success('Başvuru durumu güncellendi');
    await load();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    updatingId.value = '';
  }
}

function openInterviewScheduler(applicant) {
  const slot = defaultInterviewSlot();
  scheduleTarget.value = applicant;
  interviewForm.title = `Mülakat: ${job.value?.title ?? 'Pozisyon'} — ${displayName(applicant)}`;
  interviewForm.description = `${job.value?.company ?? ''} · ${
    job.value?.title ?? ''
  } başvurusu için teknik ve tanışma mülakatı.`;
  interviewForm.startLocal = applicant.interview?.startAt
    ? toLocalDateTimeInputValue(new Date(applicant.interview.startAt))
    : slot.startLocal;
  interviewForm.endLocal = applicant.interview?.endAt
    ? toLocalDateTimeInputValue(new Date(applicant.interview.endAt))
    : slot.endLocal;
  interviewForm.extraAttendees = '';
}

function closeInterviewScheduler() {
  scheduleTarget.value = null;
}

async function connectGoogleFromApplicants() {
  connectingGoogle.value = true;
  try {
    const { url } = await getMeetOauthUrl(window.location.origin, route.path);
    window.location.href = url;
  } catch (error) {
    ElMessage.error(error.message);
    connectingGoogle.value = false;
  }
}

async function submitInterviewSchedule() {
  if (!scheduleTarget.value) return;
  const extra = interviewForm.extraAttendees
    .split(/[,;\n]+/)
    .map((e) => e.trim())
    .filter(Boolean);

  scheduling.value = true;
  try {
    await scheduleApplicationInterview(scheduleTarget.value.id, {
      title: interviewForm.title,
      description: interviewForm.description,
      startAt: toIstanbulIso(interviewForm.startLocal),
      endAt: toIstanbulIso(interviewForm.endLocal),
      attendees: extra
    });
    ElMessage.success('Mülakat planlandı ve Google Meet linki oluşturuldu');
    scheduleTarget.value = null;
    await load();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    scheduling.value = false;
  }
}

async function rankWithAi() {
  aiRankingLoading.value = true;
  try {
    aiRanking.value = await aiRankApplicants(job.value.id, aiPrompt.value);
    ElMessage.success('AI aday sıralaması hazır');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    aiRankingLoading.value = false;
  }
}

async function planWithAi() {
  const prompt = aiInterviewPrompt.value.trim();
  if (!prompt) {
    ElMessage.warning('Kimi, hangi gün ve saatte planlayacağını yaz');
    return;
  }
  aiInterviewLoading.value = true;
  try {
    await aiPlanInterview(job.value.id, prompt);
    ElMessage.success('AI mülakatı planladı ve Meet bağlantısını oluşturdu');
    aiInterviewPrompt.value = '';
    await load();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    aiInterviewLoading.value = false;
  }
}

async function markInterviewWithoutMeet(applicant) {
  closeInterviewScheduler();
  await setStatus(applicant, 'interview');
}

onMounted(async () => {
  await load();
  if (route.query.connected === '1') {
    ElMessage.success('Kendi Google hesabınız bağlandı; artık Meet mülakatı planlayabilirsiniz');
    router.replace({ path: route.path });
  }
});
</script>

<template>
  <div class="page">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 50%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else-if="job">
      <PageHeader
        eyebrow="İşveren masası / Aday havuzu"
        title="Başvuranlar"
        :lead="`${job.title} · ${job.company} — Adaylar uyum skoruna göre sıralanır.`"
      >
        <template #meta>
          <div class="page-head__meta">
            <span>{{ applicants.length }} aday</span>
            <span>{{ shortlistedCount }} kısa liste</span>
            <span>
              Google Meet:
              {{
                meetStatus.connected
                  ? `Bağlı (${meetStatus.organizer || 'aktif'})`
                  : meetStatus.configured
                    ? 'Kendi hesabınız bağlı değil'
                    : 'Yapılandırılmadı'
              }}
            </span>
          </div>
        </template>
        <template #actions>
          <router-link to="/meet" class="btn btn--ghost">Google Meet hesabı</router-link>
          <button type="button" class="btn btn--ghost" @click="router.push({ name: 'job-detail', params: { id: job.id } })">
            İlana dön
          </button>
        </template>
      </PageHeader>

      <section class="panel" style="margin-bottom: 24px">
        <div class="panel__head">
          <div>
            <h2 class="panel__title">AI aday asistanı</h2>
            <p class="form-note">“Teknik skoru yüksek, Node.js bilen en uygun 5 adayı göster” gibi yaz.</p>
          </div>
          <span class="pill pill--success">Gemini</span>
        </div>
        <div class="panel__body stack">
          <div class="field-grid">
            <label class="field">
              <span class="field__label">Aday seçim isteği (opsiyonel)</span>
              <input v-model="aiPrompt" class="input" placeholder="En uygun 5 adayı seç" />
            </label>
            <div class="field" style="justify-content: flex-end">
              <span class="field__label">&nbsp;</span>
              <button type="button" class="btn btn--primary" :disabled="aiRankingLoading" @click="rankWithAi">
                {{ aiRankingLoading ? 'Seçiliyor…' : 'En uygun 5 adayı seç' }}
              </button>
            </div>
          </div>

          <div v-if="aiRanking" class="prefill-box" style="margin-top: 4px">
            <p class="small" style="margin: 0">{{ aiRanking.summary || 'AI sıralaması' }}</p>
            <div class="stack-xs" style="margin-top: 10px">
              <router-link
                v-for="(candidate, index) in aiRanking.candidates"
                :key="candidate.applicationId"
                :to="{ name: 'applicant-detail', params: { jobId: job.id, applicationId: candidate.applicationId } }"
                class="ledger__row"
                style="padding: 10px 0"
              >
                <span class="ledger__index">{{ String(index + 1).padStart(2, '0') }}</span>
                <span class="ledger__body">
                  <span class="ledger__title">{{ candidate.candidateName || candidate.candidateEmail }}</span>
                  <span class="ledger__meta">{{ candidate.reason }}</span>
                </span>
                <span class="ledger__aside mono small">{{ candidate.matchScore }}/100</span>
              </router-link>
            </div>
          </div>

          <div class="field-grid" style="margin-top: 8px">
            <label class="field">
              <span class="field__label">AI ile Meet planla</span>
              <input v-model="aiInterviewPrompt" class="input" placeholder="Ayşe ile yarın 14:00’te 30 dakikalık Meet planla" />
            </label>
            <div class="field" style="justify-content: flex-end">
              <span class="field__label">&nbsp;</span>
              <button type="button" class="btn btn--accent" :disabled="aiInterviewLoading" @click="planWithAi">
                {{ aiInterviewLoading ? 'Planlanıyor…' : 'AI ile Meet planla' }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section v-if="scheduleTarget" class="panel" style="margin-bottom: 24px">
        <div class="panel__head">
          <h2 class="panel__title">
            Google Meet mülakat planla · {{ displayName(scheduleTarget) }}
          </h2>
          <button type="button" class="btn btn--ghost btn--sm" @click="closeInterviewScheduler">
            Kapat
          </button>
        </div>

        <div class="panel__body stack">
          <template v-if="!meetStatus.configured">
            <p class="muted">
              Google OAuth <code>.env</code> içinde henüz yapılandırılmamış.
            </p>
            <div style="display: flex; gap: 10px; flex-wrap: wrap">
              <router-link to="/meet" class="btn btn--primary btn--sm">Meet kurulumunu gör</router-link>
              <button type="button" class="btn btn--warning btn--sm" @click="markInterviewWithoutMeet(scheduleTarget)">
                Meet olmadan mülakata al
              </button>
            </div>
          </template>

          <template v-else-if="!meetStatus.connected">
            <p>
              Toplantı sahibi (organizer) olarak kendi Google Meet odanızı açmak ve adaya
              (<code>{{ scheduleTarget.candidateEmail || 'e-posta yok' }}</code>) davet göndermek
              için önce kendi Google hesabınızı bağlayın.
            </p>
            <div style="display: flex; gap: 10px; flex-wrap: wrap">
              <button
                type="button"
                class="btn btn--primary btn--sm"
                :disabled="connectingGoogle"
                @click="connectGoogleFromApplicants"
              >
                {{ connectingGoogle ? 'Yönlendiriliyor…' : 'Kendi Google hesabımı bağla →' }}
              </button>
              <button type="button" class="btn btn--ghost btn--sm" @click="markInterviewWithoutMeet(scheduleTarget)">
                Meet olmadan mülakata al
              </button>
            </div>
          </template>

          <form v-else class="stack" @submit.prevent="submitInterviewSchedule">
            <p class="small muted">
              İşveren (Meet sahibi): <strong class="mono">{{ meetStatus.organizer }}</strong> · Katılacak aday:
              <strong class="mono">{{ scheduleTarget.candidateEmail || '—' }}</strong>
            </p>

            <div class="field-grid">
              <label class="field">
                <span class="field__label">Toplantı başlığı</span>
                <input v-model="interviewForm.title" class="input" required />
              </label>
              <label class="field">
                <span class="field__label">Ek katılımcılar (opsiyonel, virgülle)</span>
                <input v-model="interviewForm.extraAttendees" class="input" placeholder="ik@sirket.com" />
              </label>
            </div>

            <div class="field-grid">
              <label class="field">
                <span class="field__label">Başlangıç</span>
                <input v-model="interviewForm.startLocal" type="datetime-local" class="input" required />
              </label>
              <label class="field">
                <span class="field__label">Bitiş</span>
                <input v-model="interviewForm.endLocal" type="datetime-local" class="input" required />
              </label>
            </div>

            <label class="field">
              <span class="field__label">Not / Açıklama</span>
              <textarea v-model="interviewForm.description" class="textarea" rows="2"></textarea>
            </label>

            <div style="display: flex; gap: 10px; justify-content: flex-end">
              <button type="button" class="btn btn--ghost btn--sm" @click="closeInterviewScheduler">İptal</button>
              <button type="submit" class="btn btn--accent btn--sm" :disabled="scheduling">
                {{ scheduling ? 'Google Meet oluşturuluyor…' : 'Mülakatı ve Meet linkini oluştur →' }}
              </button>
            </div>
          </form>
        </div>
      </section>

      <EmptyState
        v-if="!applicants.length"
        index="04"
        title="Havuz henüz boş."
        text="Bu ilana henüz başvuru yok. İlanı paylaş veya Jooble hattından aday çek."
      >
        <button type="button" class="btn btn--ghost" @click="router.push({ name: 'job-detail', params: { id: job.id } })">
          İlana dön
        </button>
      </EmptyState>

      <template v-else>
        <div class="stats">
          <div class="stat">
            <p class="stat__label">Aday</p>
            <p class="stat__value">{{ applicants.length }}</p>
            <p class="stat__note">Başvuru</p>
          </div>
          <div class="stat">
            <p class="stat__label">Ortalama skor</p>
            <p class="stat__value">{{ averageScore }}</p>
            <p class="stat__note">/ 100</p>
          </div>
          <div class="stat">
            <p class="stat__label">Kısa liste</p>
            <p class="stat__value">{{ shortlistedCount }}</p>
            <p class="stat__note">Olumlu</p>
          </div>
          <div class="stat">
            <p class="stat__label">İlan</p>
            <p class="stat__value" style="font-size: 24px">{{ job.status === 'open' ? 'Açık' : 'Kapalı' }}</p>
            <p class="stat__note">{{ formatDate(job.postedAt) }}</p>
          </div>
        </div>

        <div class="rank-list">
          <article v-for="(applicant, index) in applicants" :key="applicant.id" class="rank-row">
            <span class="rank-row__num">{{ String(index + 1).padStart(2, '0') }}</span>

            <div>
              <img
                v-if="applicant.candidatePhotoUrl"
                :src="applicant.candidatePhotoUrl"
                alt="Aday fotoğrafı"
                class="person-avatar person-avatar--sm"
              />
              <div class="rank-row__name">
                {{ displayName(applicant) }}
              </div>
              <div class="rank-row__meta">
                {{ applicant.candidateEmail || 'E-posta yok' }} · {{ applicant.cv?.title || 'CV' }}
                <span v-if="applicant.cv?.headline"> · {{ applicant.cv.headline }}</span>
              </div>

              <div class="stack-xs" style="margin-top: 12px">
                <SkillList :skills="applicant.matchedSkills ?? []" variant="match" label="Eşleşen" />
                <SkillList :skills="applicant.missingSkills ?? []" variant="missing" label="Eksik" />
              </div>

              <div
                v-if="applicant.interview?.meetLink"
                style="
                  margin-top: 14px;
                  padding: 10px 12px;
                  border: 1px solid var(--olive);
                  background: rgba(86, 102, 65, 0.06);
                "
              >
                <p class="mono small" style="color: var(--olive)">
                  GOOGLE MEET PLANLANDI · {{ formatDateTime(applicant.interview.startAt) }}
                </p>
                <div style="display: flex; flex-wrap: wrap; gap: 10px; margin-top: 8px">
                  <a
                    :href="applicant.interview.meetLink"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn--sm btn--success"
                  >
                    Mülakata katıl (Meet) →
                  </a>
                  <a
                    v-if="applicant.interview.htmlLink"
                    :href="applicant.interview.htmlLink"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="btn btn--sm btn--ghost"
                  >
                    Takvimde gör
                  </a>
                </div>
              </div>

              <div class="rank-row__actions">
                <router-link
                  :to="{ name: 'applicant-detail', params: { jobId: job.id, applicationId: applicant.id } }"
                  class="btn btn--sm"
                >
                  Karne
                </router-link>
                <button
                  type="button"
                  class="btn btn--sm btn--primary"
                  @click="router.push({ name: 'messages', query: { applicationId: applicant.id } })"
                >
                  Mesaj
                </button>
                <button
                  type="button"
                  class="btn btn--sm btn--success"
                  :disabled="updatingId === applicant.id || applicant.status === 'shortlisted'"
                  @click="setStatus(applicant, 'shortlisted')"
                >
                  Kısa liste
                </button>
                <button
                  type="button"
                  class="btn btn--sm btn--warning"
                  :disabled="updatingId === applicant.id"
                  @click="openInterviewScheduler(applicant)"
                >
                  {{ applicant.interview?.meetLink ? 'Mülakatı güncelle' : 'Mülakat planla (Meet)' }}
                </button>
                <button
                  type="button"
                  class="btn btn--sm btn--danger"
                  :disabled="updatingId === applicant.id || applicant.status === 'rejected'"
                  @click="setStatus(applicant, 'rejected')"
                >
                  Reddet
                </button>
              </div>
            </div>

            <div class="rank-row__side">
              <ScoreMeter :score="applicant.matchScore" :components="applicant.matchComponents" />
            </div>

            <div class="rank-row__side">
              <StatusPill :status="applicant.status" />
              <StatusPill
                v-if="applicant.technicalScore != null"
                tone="success"
                :label="`Teknik ${applicant.technicalScore}`"
              />
              <span class="rank-row__date">{{ formatDate(applicant.appliedAt) }}</span>
            </div>
          </article>
        </div>
      </template>
    </template>
  </div>
</template>
