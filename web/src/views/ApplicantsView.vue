<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  getJob,
  getMeetOauthUrl,
  getMeetStatus,
  listApplicants,
  scheduleApplicationInterview,
  updateApplicationStatus,
  updateInterviewJoinStatus
} from '../api';
import { useDateFormat } from '../composables/useDateFormat';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import { useTimezone } from '../composables/useTimezone';
import PageHeader from '../components/PageHeader.vue';
import StatusPill from '../components/StatusPill.vue';
import ScoreMeter from '../components/ScoreMeter.vue';
import EmptyState from '../components/EmptyState.vue';
import SkillList from '../components/SkillList.vue';

const route = useRoute();
const router = useRouter();
const { formatDate, formatDateTime } = useDateFormat();
const { timezone } = useTimezone();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();

const job = ref(null);
const applicants = ref([]);
const meetStatus = ref({ configured: false, connected: false, organizer: null });
const loading = ref(true);
const updatingId = ref('');
const updatingJoinId = ref('');
const connectingGoogle = ref(false);
const scheduleTarget = ref(null);
const scheduling = ref(false);

const activeTimezone = computed(() => timezone.value || 'Europe/Istanbul');

function getTimeZoneOffsetMinutesAt(utcMs, tz) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date(utcMs));
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const tzAsUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour),
    Number(map.minute),
    Number(map.second)
  );
  return Math.round((tzAsUtc - utcMs) / 60000);
}

function toDateTimeInputInTimezone(date, tz) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(date);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.year}-${map.month}-${map.day}T${map.hour}:${map.minute}`;
  } catch {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
      date.getHours()
    )}:${pad(date.getMinutes())}`;
  }
}

function defaultInterviewSlot() {
  const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  return {
    startLocal: toDateTimeInputInTimezone(start, activeTimezone.value),
    endLocal: toDateTimeInputInTimezone(end, activeTimezone.value)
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

function toIsoInTimezone(localValue, tz = activeTimezone.value) {
  if (!localValue) return '';
  const match = String(localValue).trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return localValue;
  const [, yyyy, mm, dd, hh, min, sec = '00'] = match;
  const targetWall = Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(sec));
  let offsetMin;
  try {
    offsetMin = getTimeZoneOffsetMinutesAt(targetWall, tz);
    const utcMs = targetWall - offsetMin * 60000;
    const refinedOffsetMin = getTimeZoneOffsetMinutesAt(utcMs, tz);
    if (refinedOffsetMin !== offsetMin) offsetMin = refinedOffsetMin;
  } catch {
    const localDt = new Date(Number(yyyy), Number(mm) - 1, Number(dd), Number(hh), Number(min), Number(sec));
    offsetMin = -localDt.getTimezoneOffset();
  }
  const pad = (n) => String(n).padStart(2, '0');
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  return `${yyyy}-${mm}-${dd}T${hh}:${min}:${sec}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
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
  if (!applicant?.id || updatingId.value || verifyPromptOpen.value) return;
  const actionText =
    status === 'shortlisted'
      ? 'Adayı kısa listeye almak'
      : status === 'rejected'
        ? 'Başvuruyu reddetmek'
        : 'Mülakat durumunu güncellemek';
  if (!(await ensureVerifiedEmail(actionText))) return;

  let rejectionReason;
  if (status === 'rejected') {
    try {
      const promptRes = await ElMessageBox.prompt(
        'İsterseniz adaya gösterilecek kısa bir reddetme açıklaması yazabilirsiniz (isteğe bağlı).',
        'Başvuruyu reddet',
        {
          confirmButtonText: 'Reddet',
          cancelButtonText: 'Vazgeç',
          inputType: 'textarea',
          inputPlaceholder: 'Örn. Bu pozisyon için daha fazla üretim deneyimi arıyoruz.',
          inputValue: applicant?.rejectionReason || ''
        }
      );
      rejectionReason = String(promptRes?.value ?? '').trim() || null;
    } catch {
      return;
    }
  }

  updatingId.value = applicant.id;
  try {
    await updateApplicationStatus(applicant.id, status, undefined, rejectionReason);
    ElMessage.success('Başvuru durumu güncellendi');
    if (status === 'interview') {
      router.push({ name: 'meet', query: { applicationId: applicant.id } });
      return;
    }
    await load();
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    updatingId.value = '';
  }
}

async function setJoinStatus(applicant, joinStatus) {
  if (!applicant.interview?.id || updatingJoinId.value || verifyPromptOpen.value) return;
  const actionText =
    joinStatus === 'approved' ? 'Meet katılımını onaylamak' : 'Meet katılımını reddetmek';
  if (!(await ensureVerifiedEmail(actionText))) return;
  updatingJoinId.value = applicant.id;
  try {
    await updateInterviewJoinStatus(applicant.interview.id, joinStatus);
    ElMessage.success(joinStatus === 'approved' ? 'Meet katılımı onaylandı' : 'Meet katılımı reddedildi');
    await load();
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    updatingJoinId.value = '';
  }
}

async function openMessages(applicant) {
  if (!applicant?.id || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('Mesaj göndermek'))) return;
  router.push({ name: 'messages', query: { applicationId: applicant.id } });
}

async function openInterviewScheduler(applicant) {
  if (!applicant?.id || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('Mülakat planlamak'))) return;
  const slot = defaultInterviewSlot();
  scheduleTarget.value = applicant;
  interviewForm.title = `Mülakat: ${job.value?.title ?? 'Pozisyon'} — ${displayName(applicant)}`;
  interviewForm.description = `${job.value?.company ?? ''} · ${
    job.value?.title ?? ''
  } başvurusu için teknik ve tanışma mülakatı.`;
  interviewForm.startLocal = applicant.interview?.startAt
    ? toDateTimeInputInTimezone(new Date(applicant.interview.startAt), activeTimezone.value)
    : slot.startLocal;
  interviewForm.endLocal = applicant.interview?.endAt
    ? toDateTimeInputInTimezone(new Date(applicant.interview.endAt), activeTimezone.value)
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
  if (!scheduleTarget.value || scheduling.value || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('Mülakat planlamak'))) return;
  const extra = interviewForm.extraAttendees
    .split(/[,;\n]+/)
    .map((e) => e.trim())
    .filter(Boolean);

  scheduling.value = true;
  try {
    await scheduleApplicationInterview(scheduleTarget.value.id, {
      title: interviewForm.title,
      description: interviewForm.description,
      startAt: toIsoInTimezone(interviewForm.startLocal),
      endAt: toIsoInTimezone(interviewForm.endLocal),
      attendees: extra
    });
    ElMessage.success('Mülakat planlandı ve Google Meet linki oluşturuldu');
    scheduleTarget.value = null;
    await load();
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    scheduling.value = false;
  }
}

async function markInterviewWithoutMeet(applicant) {
  if (!(await ensureVerifiedEmail('Mülakat durumunu güncellemek'))) return;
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

const { t } = useLocale();
</script>

<template>
  <div class="page">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 50%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else-if="job">
      <PageHeader>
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

      <section v-if="scheduleTarget" class="panel" style="margin-bottom: 24px">
        <div class="panel__head">
          <h2 class="panel__title">
            Google Meet mülakat planla · {{ displayName(scheduleTarget) }}
          </h2>
          <button type="button" class="btn btn--ghost btn--sm" @click="closeInterviewScheduler">
            {{ t('common.close') }}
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
                <span class="field__label">{{ t('ui.baslangic_1ow7') }}</span>
                <input v-model="interviewForm.startLocal" type="datetime-local" class="input" required />
              </label>
              <label class="field">
                <span class="field__label">{{ t('ui.bitis_127x') }}</span>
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
        text="Bu ilana henüz başvuru yok. İlanı paylaş veya adayları doğrudan davet et."
      >
        <button type="button" class="btn btn--ghost" @click="router.push({ name: 'job-detail', params: { id: job.id } })">
          İlana dön
        </button>
      </EmptyState>

      <template v-else>
        <div class="stats">
          <div class="stat">
            <p class="stat__label">{{ t('role.candidate') }}</p>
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
              <div class="rank-row__identity">
                <img
                  v-if="applicant.candidatePhotoUrl"
                  :src="applicant.candidatePhotoUrl"
                  alt="Aday fotoğrafı"
                  class="person-avatar person-avatar--sm"
                />
                <div style="min-width: 0">
                  <router-link
                    :to="{ name: 'applicant-detail', params: { jobId: job.id, applicationId: applicant.id } }"
                    class="rank-row__name rank-row__name--link"
                  >
                    {{ displayName(applicant) }}
                  </router-link>
                  <div class="rank-row__meta">
                    {{ applicant.candidateEmail || 'E-posta yok' }} · {{ applicant.cv?.title || 'CV' }}
                    <span v-if="applicant.cv?.headline"> · {{ applicant.cv.headline }}</span>
                  </div>
                </div>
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
                  border-radius: var(--radius-control);
                  border: 1px solid color-mix(in srgb, var(--success) 32%, var(--line));
                  background: var(--success-soft);
                "
              >
                <p class="mono small" style="color: var(--success)">
                  GOOGLE MEET PLANLANDI · {{ formatDateTime(applicant.interview.startAt) }}
                  <template v-if="applicant.interview.joinStatus === 'pending'"> · KATILIM ONAYI BEKLİYOR</template>
                  <template v-else-if="applicant.interview.joinStatus === 'rejected'"> · KATILIM REDDEDİLDİ</template>
                  <template v-else> · KATILIM ONAYLANDI</template>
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
                  <button
                    v-if="applicant.interview.joinStatus !== 'approved'"
                    type="button"
                    class="btn btn--sm btn--primary"
                    :disabled="updatingJoinId === applicant.id"
                    @click="setJoinStatus(applicant, 'approved')"
                  >
                    {{ updatingJoinId === applicant.id ? 'Onaylanıyor…' : 'Katılımı onayla' }}
                  </button>
                  <button
                    v-if="applicant.interview.joinStatus !== 'rejected'"
                    type="button"
                    class="btn btn--sm btn--danger"
                    :disabled="updatingJoinId === applicant.id"
                    @click="setJoinStatus(applicant, 'rejected')"
                  >
                    Katılımı reddet
                  </button>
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
                  @click="openMessages(applicant)"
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
