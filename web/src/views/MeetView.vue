<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  createMeet,
  deleteMeetInterview,
  getApplicantDetail,
  getMeetOauthUrl,
  getMeetStatus,
  listEmployerApplications,
  listMeetInterviews
} from '../api';
import { useDateFormat } from '../composables/useDateFormat';
import { useLocale } from '../composables/useLocale';
import { useTimezone } from '../composables/useTimezone';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import GoogleAuthButton from '../components/GoogleAuthButton.vue';
import MeetLogo from '../components/MeetLogo.vue';
import SlidingSelect from '../components/SlidingSelect.vue';
import EmptyState from '../components/EmptyState.vue';

const route = useRoute();
const router = useRouter();
const { formatDate, formatTime, getMessageDayKey } = useDateFormat();
const { locale , t } = useLocale();
const { timezone } = useTimezone();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();

const loadingStatus = ref(false);
const connecting = ref(false);
const creating = ref(false);
const deletingInterviewId = ref('');

function isInterviewPast(item) {
  if (!item) return false;
  if (item.status === 'cancelled') return true;
  const endMs = new Date(item.endAt || item.startAt).getTime();
  return Number.isFinite(endMs) && endMs < Date.now();
}

async function removePastInterview(item) {
  if (!item?.id || !isInterviewPast(item) || deletingInterviewId.value) return;
  try {
    await ElMessageBox.confirm(
      `“${item.title || 'Mülakat'}” kaydı kalıcı olarak silinecek. Devam etmek istiyor musun?`,
      'Geçmiş mülakatı sil',
      {
        confirmButtonText: 'Sil',
        cancelButtonText: 'Vazgeç',
        type: 'warning'
      }
    );
  } catch {
    return;
  }

  deletingInterviewId.value = item.id;
  try {
    await deleteMeetInterview(item.id);
    interviews.value = interviews.value.filter((entry) => entry.id !== item.id);
    ElMessage.success('Geçmiş mülakat silindi');
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error?.message || 'Mülakat silinemedi');
    }
  } finally {
    deletingInterviewId.value = '';
  }
}
const createPanelOpen = ref(false);
const selectedDateKey = ref('');

const status = ref({
  configured: false,
  connected: false,
  organizer: null
});

const createdMeeting = ref(null);
const interviews = ref([]);
const applicantDirectory = ref([]);
const linkedApplication = ref(null);

const INTL_LOCALES = {
  tr: 'tr-TR',
  en: 'en-US',
  zh: 'zh-CN',
  hi: 'hi-IN',
  es: 'es-ES',
  fr: 'fr-FR'
};

const TR_MONTH_LABELS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık'
];

const WEEKDAYS_TR = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

const intlLocale = computed(() => INTL_LOCALES[locale.value] || 'tr-TR');

const monthOptions = computed(() => {
  if (locale.value === 'tr') {
    return TR_MONTH_LABELS.map((label, idx) => ({
      value: String(idx + 1).padStart(2, '0'),
      label
    }));
  }
  const formatter = new Intl.DateTimeFormat(intlLocale.value, { month: 'long', timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, idx) => {
    const raw = formatter.format(new Date(Date.UTC(2024, idx, 15)));
    return {
      value: String(idx + 1).padStart(2, '0'),
      label: raw.charAt(0).toLocaleUpperCase(intlLocale.value) + raw.slice(1)
    };
  });
});

const weekdayLabels = computed(() => {
  if (locale.value === 'tr') return WEEKDAYS_TR;
  const formatter = new Intl.DateTimeFormat(intlLocale.value, { weekday: 'short', timeZone: 'UTC' });
  // 2024-01-01 is a Monday
  return Array.from({ length: 7 }, (_, idx) => formatter.format(new Date(Date.UTC(2024, 0, 1 + idx))));
});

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

function wallPartsToUtcMs(year, month, day, time, tz) {
  const [h, min] = String(time || '09:00').split(':').map((n) => Number(n) || 0);
  const targetWall = Date.UTC(Number(year), Number(month) - 1, Number(day), h, min, 0);
  try {
    let offsetMin = getTimeZoneOffsetMinutesAt(targetWall, tz);
    let utcMs = targetWall - offsetMin * 60000;
    const refinedOffsetMin = getTimeZoneOffsetMinutesAt(utcMs, tz);
    if (refinedOffsetMin !== offsetMin) {
      offsetMin = refinedOffsetMin;
      utcMs = targetWall - offsetMin * 60000;
    }
    return { utcMs, offsetMin };
  } catch {
    const localDt = new Date(Number(year), Number(month) - 1, Number(day), h, min, 0, 0);
    return { utcMs: localDt.getTime(), offsetMin: -localDt.getTimezoneOffset() };
  }
}

function formatDatePartsInTimezone(utcMs, tz) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(new Date(utcMs));
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return {
      year: map.year,
      month: map.month,
      day: map.day,
      time: `${map.hour}:${map.minute}`
    };
  } catch {
    const d = new Date(utcMs);
    const pad = (n) => String(n).padStart(2, '0');
    return {
      year: String(d.getFullYear()),
      month: pad(d.getMonth() + 1),
      day: pad(d.getDate()),
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}`
    };
  }
}

const baseYear = new Date().getFullYear();
const yearOptions = Array.from({ length: 4 }, (_, idx) => {
  const y = String(baseYear + idx);
  return { label: y, value: y };
});

const timeOptions = Array.from({ length: 96 }, (_, idx) => {
  const h = String(Math.floor(idx / 4)).padStart(2, '0');
  const m = String((idx % 4) * 15).padStart(2, '0');
  const v = `${h}:${m}`;
  return { label: v, value: v };
});

function dayOptionsFor(yearStr, monthStr) {
  const y = Number(yearStr) || baseYear;
  const m = Number(monthStr) || 1;
  const count = new Date(y, m, 0).getDate();
  return Array.from({ length: count }, (_, idx) => {
    const d = String(idx + 1).padStart(2, '0');
    return { label: d, value: d };
  });
}

function defaultSlot() {
  const now = new Date();
  now.setSeconds(0, 0);
  const remainder = 15 - (now.getMinutes() % 15);
  const startMs = now.getTime() + (remainder + 15) * 60 * 1000;
  const endMs = startMs + 30 * 60 * 1000;
  const startParts = formatDatePartsInTimezone(startMs, activeTimezone.value);
  const endParts = formatDatePartsInTimezone(endMs, activeTimezone.value);
  return {
    startYear: startParts.year,
    startMonth: startParts.month,
    startDay: startParts.day,
    startTime: startParts.time,
    endYear: endParts.year,
    endMonth: endParts.month,
    endDay: endParts.day,
    endTime: endParts.time
  };
}

const slot = defaultSlot();

const form = reactive({
  title: 'JoBridge görüşmesi',
  description: '',
  startYear: slot.startYear,
  startMonth: slot.startMonth,
  startDay: slot.startDay,
  startTime: slot.startTime,
  endYear: slot.endYear,
  endMonth: slot.endMonth,
  endDay: slot.endDay,
  endTime: slot.endTime
});

const startDayOptions = computed(() => dayOptionsFor(form.startYear, form.startMonth));
const endDayOptions = computed(() => dayOptionsFor(form.endYear, form.endMonth));

const attendeeInput = ref('');
const attendeeFocused = ref(false);
const attendeesList = ref([]);
let attendeeBlurTimer = null;

watch(
  () => [form.startYear, form.startMonth, form.startDay, form.startTime],
  () => {
    const maxStart = new Date(Number(form.startYear), Number(form.startMonth), 0).getDate();
    if (Number(form.startDay) > maxStart) {
      form.startDay = String(maxStart).padStart(2, '0');
    }
    const startUtc = wallPartsToUtcMs(
      form.startYear,
      form.startMonth,
      form.startDay,
      form.startTime,
      activeTimezone.value
    ).utcMs;
    const endUtc = wallPartsToUtcMs(
      form.endYear,
      form.endMonth,
      form.endDay,
      form.endTime,
      activeTimezone.value
    ).utcMs;
    if (endUtc <= startUtc) {
      const nextEnd = formatDatePartsInTimezone(startUtc + 30 * 60 * 1000, activeTimezone.value);
      form.endYear = nextEnd.year;
      form.endMonth = nextEnd.month;
      form.endDay = nextEnd.day;
      form.endTime = nextEnd.time;
    }
  }
);

watch(
  () => [form.endYear, form.endMonth],
  () => {
    const maxEnd = new Date(Number(form.endYear), Number(form.endMonth), 0).getDate();
    if (Number(form.endDay) > maxEnd) {
      form.endDay = String(maxEnd).padStart(2, '0');
    }
  }
);

const timezoneOffsetLabel = computed(() => {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone.value || 'Europe/Istanbul',
      timeZoneName: 'shortOffset'
    }).formatToParts(new Date());
    const tzName = parts.find((p) => p.type === 'timeZoneName')?.value || '';
    const cleaned = tzName.replace('GMT', 'UTC');
    return `${timezone.value || 'Europe/Istanbul'}${cleaned ? ` (${cleaned})` : ''}`;
  } catch {
    return timezone.value || 'Europe/Istanbul';
  }
});

function toIsoInTimezone(year, month, day, time) {
  const pad = (n) => String(n).padStart(2, '0');
  const { offsetMin } = wallPartsToUtcMs(year, month, day, time, activeTimezone.value);
  const [h, min] = String(time || '09:00').split(':').map((n) => Number(n) || 0);
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const oh = pad(Math.floor(abs / 60));
  const om = pad(abs % 60);
  return `${year}-${pad(Number(month))}-${pad(Number(day))}T${pad(h)}:${pad(min)}:00${sign}${oh}:${om}`;
}

function toDayKey(dateLike) {
  return getMessageDayKey(dateLike);
}

function formatMeetingWhen(isoString) {
  if (!isoString) return '—';
  return `${formatDate(isoString)} · ${formatTime(isoString)}`;
}

// Unique applicant lookup by lowercase email for rich participant cards & autocomplete
const uniqueApplicants = computed(() => {
  const map = new Map();
  for (const app of applicantDirectory.value) {
    const email = String(app?.candidateEmail ?? '').trim().toLowerCase();
    if (!email) continue;
    if (!map.has(email)) {
      map.set(email, {
        email,
        name: app.candidateName || '',
        photoUrl: app.candidatePhotoUrl || '',
        jobTitle: app.jobTitle || ''
      });
    }
  }
  return [...map.values()];
});

const applicantMap = computed(() => {
  const map = new Map();
  for (const item of uniqueApplicants.value) {
    map.set(item.email, item);
  }
  if (linkedApplication.value?.candidateEmail) {
    const email = linkedApplication.value.candidateEmail.trim().toLowerCase();
    if (!map.has(email)) {
      map.set(email, {
        email,
        name: linkedApplication.value.candidateName || '',
        photoUrl: linkedApplication.value.candidatePhotoUrl || '',
        jobTitle: linkedApplication.value.job?.title || ''
      });
    }
  }
  return map;
});

const filteredEmailSuggestions = computed(() => {
  const added = new Set(attendeesList.value.map((item) => item.email.toLowerCase()));
  const q = attendeeInput.value.trim().toLocaleLowerCase('tr-TR');
  return uniqueApplicants.value
    .filter((item) => {
      if (added.has(item.email)) return false;
      if (!q) return true;
      return `${item.name} ${item.email} ${item.jobTitle}`.toLocaleLowerCase('tr-TR').includes(q);
    })
    .slice(0, 6);
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function addAttendeeEmail(rawEmail, overrideMeta = null) {
  const email = String(rawEmail ?? '').trim().replace(/[,;]+$/, '').toLowerCase();
  if (!email) return false;
  if (!EMAIL_RE.test(email)) {
    ElMessage.warning('Geçerli bir e-posta adresi yazın');
    return false;
  }
  if (attendeesList.value.some((item) => item.email === email)) {
    attendeeInput.value = '';
    return false;
  }
  if (attendeesList.value.length >= 20) {
    ElMessage.warning('En fazla 20 katılımcı eklenebilir');
    return false;
  }
  if (status.value.organizer && email === status.value.organizer.toLowerCase()) {
    ElMessage.info('Toplantı sahibi e-postası otomatik dahil edilir');
    attendeeInput.value = '';
    return false;
  }

  const info = overrideMeta || applicantMap.value.get(email) || null;
  attendeesList.value.push({
    email,
    name: info?.name || '',
    photoUrl: info?.photoUrl || ''
  });
  attendeeInput.value = '';
  return true;
}

function removeAttendee(email) {
  attendeesList.value = attendeesList.value.filter((item) => item.email !== email);
}

function onAttendeeKeydown(event) {
  if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
    if (attendeeInput.value.trim()) {
      event.preventDefault();
      addAttendeeEmail(attendeeInput.value);
    } else if (event.key === ' ') {
      event.preventDefault();
    }
  } else if (event.key === 'Backspace' && !attendeeInput.value && attendeesList.value.length) {
    attendeesList.value.pop();
  }
}

function onAttendeeInput(event) {
  const val = event.target.value;
  if (/\s$/.test(val) && val.trim()) {
    addAttendeeEmail(val.trim());
  }
}

function onAttendeeFocus() {
  if (attendeeBlurTimer) {
    window.clearTimeout(attendeeBlurTimer);
    attendeeBlurTimer = null;
  }
  attendeeFocused.value = true;
}

function onAttendeeBlur() {
  attendeeBlurTimer = window.setTimeout(() => {
    attendeeFocused.value = false;
  }, 150);
}

// Interactive Calendar state
const calendarCursor = ref(new Date(new Date().getFullYear(), new Date().getMonth(), 1));

const calendarMonthLabel = computed(() =>
  new Date(
    Date.UTC(calendarCursor.value.getFullYear(), calendarCursor.value.getMonth(), 15)
  ).toLocaleDateString(intlLocale.value, { month: 'long', year: 'numeric', timeZone: 'UTC' })
);

function shiftCalendarMonth(delta) {
  const cur = calendarCursor.value;
  calendarCursor.value = new Date(cur.getFullYear(), cur.getMonth() + delta, 1);
}

const meetingDayCounts = computed(() => {
  const map = new Map();
  for (const item of interviews.value) {
    const key = toDayKey(item.startAt);
    if (!key) continue;
    const prev = map.get(key) || { upcoming: 0, past: 0 };
    if (new Date(item.startAt).getTime() >= Date.now() && item.status !== 'cancelled') {
      prev.upcoming += 1;
    } else {
      prev.past += 1;
    }
    map.set(key, prev);
  }
  return map;
});

const calendarCells = computed(() => {
  const year = calendarCursor.value.getFullYear();
  const month = calendarCursor.value.getMonth();
  const firstDay = new Date(year, month, 1);
  const offset = (firstDay.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayKey = toDayKey(new Date());
  const pad = (n) => String(n).padStart(2, '0');

  const cells = [];
  for (let i = 0; i < offset; i += 1) {
    cells.push({ empty: true, key: `empty-start-${i}` });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const key = `${year}-${pad(month + 1)}-${pad(day)}`;
    const counts = meetingDayCounts.value.get(key);
    cells.push({
      empty: false,
      day,
      key,
      isToday: key === todayKey,
      isSelected: selectedDateKey.value === key,
      hasUpcoming: Boolean(counts?.upcoming),
      hasPast: Boolean(counts?.past),
      eventCount: (counts?.upcoming ?? 0) + (counts?.past ?? 0)
    });
  }
  return cells;
});

function selectCalendarDay(cell) {
  if (cell.empty) return;
  if (selectedDateKey.value === cell.key) {
    selectedDateKey.value = '';
    return;
  }
  selectedDateKey.value = cell.key;
  const [y, m, d] = cell.key.split('-');
  form.startYear = y;
  form.startMonth = m;
  form.startDay = d;
}

const upcomingMeetings = computed(() =>
  interviews.value
    .filter((item) => item.status !== 'cancelled')
    .sort((a, b) => new Date(a.startAt) - new Date(b.startAt))
);

const displayedMeetings = computed(() => {
  const base = upcomingMeetings.value;
  if (!selectedDateKey.value) return base;
  return base.filter((item) => toDayKey(item.startAt) === selectedDateKey.value);
});

const statusBadgeText = computed(() => {
  if (!status.value.configured) return 'Yapılandırılmadı';
  if (!status.value.connected) return 'Bağlı değil';
  return 'Bağlı';
});

const statusBadgeClass = computed(() => {
  if (!status.value.configured) return 'pill pill--warning';
  if (!status.value.connected) return 'pill pill--muted';
  return 'pill pill--success';
});

let statusRefreshTimer = null;
let lastStatusLoadAt = 0;
let activeStatusPromise = null;

async function loadStatus() {
  if (activeStatusPromise) return activeStatusPromise;
  loadingStatus.value = true;
  activeStatusPromise = (async () => {
    try {
      const [st, list, apps] = await Promise.all([
        getMeetStatus(),
        listMeetInterviews().catch(() => []),
        listEmployerApplications().catch(() => [])
      ]);
      status.value = st;
      interviews.value = Array.isArray(list) ? list : [];
      applicantDirectory.value = Array.isArray(apps) ? apps : [];
    } catch (error) {
      ElMessage.error(error.message || 'Google Meet durumu alınamadı');
    } finally {
      lastStatusLoadAt = Date.now();
      loadingStatus.value = false;
      activeStatusPromise = null;
    }
  })();
  return activeStatusPromise;
}

async function startMeetOauth(loginHint = '') {
  if (connecting.value) return;
  connecting.value = true;
  try {
    const { url } = await getMeetOauthUrl(window.location.origin, '/meet', loginHint);
    window.location.href = url;
  } catch (error) {
    ElMessage.error(error.message || 'OAuth bağlantısı başlatılamadı');
    connecting.value = false;
  }
}

function handleGoogleAuthButtonConnect({ useHint, email }) {
  void startMeetOauth(useHint ? email : '');
}

async function handleSubmit() {
  if (creating.value || verifyPromptOpen.value) return;
  if (!status.value.configured || !status.value.connected) {
    ElMessage.warning('Toplantı oluşturmadan önce Google hesabınızı bağlayın');
    return;
  }
  if (!(await ensureVerifiedEmail('Google Meet toplantısı oluşturmak'))) return;

  if (attendeeInput.value.trim()) {
    addAttendeeEmail(attendeeInput.value);
  }

  const startAt = toIsoInTimezone(form.startYear, form.startMonth, form.startDay, form.startTime);
  const endAt = toIsoInTimezone(form.endYear, form.endMonth, form.endDay, form.endTime);

  creating.value = true;
  try {
    const result = await createMeet({
      title: form.title,
      description: form.description,
      startAt,
      endAt,
      attendees: attendeesList.value.map((item) => item.email),
      applicationId: linkedApplication.value?.id || undefined
    });
    createdMeeting.value = result;
    interviews.value = [result, ...interviews.value.filter((i) => i.id !== result.id)];
    const createdDate = new Date(result.startAt);
    if (!Number.isNaN(createdDate.getTime())) {
      calendarCursor.value = new Date(createdDate.getFullYear(), createdDate.getMonth(), 1);
    }
    createPanelOpen.value = false;
    ElMessage.success('Google Meet toplantısı oluşturuldu');
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message || 'Toplantı oluşturulamadı');
    }
  } finally {
    creating.value = false;
  }
}

async function copyMeetLink(link) {
  const target = link || createdMeeting.value?.meetLink;
  if (!target) return;
  try {
    await navigator.clipboard.writeText(target);
    ElMessage.success('Meet bağlantısı kopyalandı');
  } catch {
    ElMessage.info(target);
  }
}

async function openCreatePanel() {
  createPanelOpen.value = true;
  await nextTick();
}

async function prefillFromApplication(applicationId) {
  if (!applicationId) return;
  try {
    const detail = await getApplicantDetail(applicationId);
    if (!detail) return;
    linkedApplication.value = detail;
    const candidateName = detail.candidateName || detail.candidateEmail || 'Aday';
    const jobTitle = detail.job?.title || 'Pozisyon';
    const company = detail.job?.company || '';
    form.title = `Mülakat: ${jobTitle} — ${candidateName}`;
    form.description = [
      [company, jobTitle].filter(Boolean).join(' · '),
      `Aday: ${candidateName}${detail.candidateEmail ? ` (${detail.candidateEmail})` : ''}`
    ]
      .filter(Boolean)
      .join('\n');
    if (detail.candidateEmail) {
      addAttendeeEmail(detail.candidateEmail, {
        email: detail.candidateEmail.toLowerCase(),
        name: candidateName,
        photoUrl: detail.candidatePhotoUrl || ''
      });
    }
    createPanelOpen.value = true;
    ElMessage.info(`${candidateName} için mülakat bilgileri aktarıldı`);
  } catch (error) {
    ElMessage.warning(error.message || 'Başvuru bilgileri aktarılamadı');
  }
}

function handleVisibilityOrFocusRefresh() {
  if (document.visibilityState !== 'visible') return;
  if (Date.now() - lastStatusLoadAt < 2000) return;
  if (statusRefreshTimer) window.clearTimeout(statusRefreshTimer);
  statusRefreshTimer = window.setTimeout(() => {
    statusRefreshTimer = null;
    if (document.visibilityState === 'visible' && !activeStatusPromise) {
      void loadStatus();
    }
  }, 180);
}

onMounted(async () => {
  window.addEventListener('focus', handleVisibilityOrFocusRefresh);
  document.addEventListener('visibilitychange', handleVisibilityOrFocusRefresh);
  await loadStatus();
  if (typeof route.query.applicationId === 'string' && route.query.applicationId) {
    await prefillFromApplication(route.query.applicationId);
  }
  if (route.query.connected === '1') {
    ElMessage.success('Google hesabı başarıyla bağlandı');
    router.replace({ name: 'meet' });
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('focus', handleVisibilityOrFocusRefresh);
  document.removeEventListener('visibilitychange', handleVisibilityOrFocusRefresh);
  if (statusRefreshTimer) window.clearTimeout(statusRefreshTimer);
  if (attendeeBlurTimer) window.clearTimeout(attendeeBlurTimer);
});
</script>

<template>
  <div class="page page--meet">
    <div v-if="loadingStatus && !interviews.length" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 100%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <div v-else class="stack-lg">
      <!-- Google Meet Hesap Bağlantısı (sadece bağlı değilken gösterilir) -->
      <section v-if="!status.connected" class="panel meet-connect-panel">
        <div class="meet-connect-row">
          <div class="meet-brand-head">
            <span class="meet-brand-head__icon" aria-hidden="true">
              <MeetLogo :size="30" />
            </span>
            <div class="meet-brand-head__copy">
              <div class="meet-brand-head__title-line">
                <h2 class="panel__title">Google Hesabı Bağlantısı</h2>
                <span :class="statusBadgeClass">{{ statusBadgeText }}</span>
              </div>
              <p class="small muted meet-brand-head__sub">
                Toplantıların kendi takvim ve Google Meet odanızda açılması için hesabınızı bağlayın.
              </p>
            </div>
          </div>

          <div v-if="status.configured" class="meet-oauth-action">
            <GoogleAuthButton
              custom-connect
              :connecting="connecting"
              default-label="Google ile bağla"
              switch-label="Farklı bir Google hesabı bağla"
              @connect="handleGoogleAuthButtonConnect"
            />
          </div>
        </div>

        <div v-if="!status.configured" class="panel__body meet-connect-extra">
          <p class="muted small" style="margin: 0">
            Google Meet bağlantısı için sunucuda OAuth ayarları henüz etkin değil.
          </p>
        </div>
      </section>

      <!-- Ana Alan: Toplantılarım + Takvim Widget + Açılır Toplantı Oluştur -->
      <section class="meet-hub">
        <div class="meet-hub__bar">
          <div class="meet-hub__title-wrap">
            <h2 class="meet-hub__title">Toplantılarım</h2>
            <button
              v-if="selectedDateKey"
              type="button"
              class="btn btn--sm btn--ghost"
              @click="selectedDateKey = ''"
            >
              Tarih filtresi: {{ formatDate(`${selectedDateKey}T12:00:00`) }} ×
            </button>
          </div>
        </div>

        <!-- Animasyonlu Toplantı Oluştur Modülü -->
        <div class="meet-create-collapse" :class="{ 'is-open': createPanelOpen }">
          <div class="meet-create-collapse__inner">
            <form class="panel" style="margin-bottom: 18px" @submit.prevent="handleSubmit">
              <div class="panel__head">
                <h3 class="panel__title">Yeni Toplantı Oluştur</h3>
                <span class="small muted">{{ timezoneOffsetLabel }}</span>
              </div>

              <div class="panel__body stack">
                <label class="field">
                  <span class="field__label">{{ t('ui.baslik_wwln') }}</span>
                  <input
                    v-model="form.title"
                    class="input"
                    maxlength="200"
                    placeholder="JoBridge görüşmesi"
                    required
                  />
                </label>

                <div class="meet-datetime-grid">
                  <div class="field">
                    <span class="field__label">{{ t('ui.baslangic_1ow7') }}</span>
                    <div class="meet-datetime-row">
                      <SlidingSelect v-model="form.startDay" :options="startDayOptions" aria-label="Başlangıç günü" />
                      <SlidingSelect v-model="form.startMonth" :options="monthOptions" aria-label="Başlangıç ayı" />
                      <SlidingSelect v-model="form.startYear" :options="yearOptions" aria-label="Başlangıç yılı" />
                      <SlidingSelect v-model="form.startTime" :options="timeOptions" aria-label="Başlangıç saati" />
                    </div>
                  </div>

                  <div class="field">
                    <span class="field__label">{{ t('ui.bitis_127x') }}</span>
                    <div class="meet-datetime-row">
                      <SlidingSelect v-model="form.endDay" :options="endDayOptions" aria-label="Bitiş günü" />
                      <SlidingSelect v-model="form.endMonth" :options="monthOptions" aria-label="Bitiş ayı" />
                      <SlidingSelect v-model="form.endYear" :options="yearOptions" aria-label="Bitiş yılı" />
                      <SlidingSelect v-model="form.endTime" :options="timeOptions" aria-label="Bitiş saati" />
                    </div>
                  </div>
                </div>

                <!-- Katılımcı E-posta Ekleme + Aday Önerileri + Kapsüller -->
                <div class="field attendee-field">
                  <label for="meet-attendee-input" class="field__label">Katılımcılar</label>
                  <div class="attendee-input-wrap">
                    <input
                      id="meet-attendee-input"
                      v-model="attendeeInput"
                      class="input"
                      type="email"
                      placeholder="E-posta yazıp Enter veya Boşluk ile ekle…"
                      @focus="onAttendeeFocus"
                      @blur="onAttendeeBlur"
                      @input="onAttendeeInput"
                      @keydown="onAttendeeKeydown"
                    />

                    <Transition name="jf-morph">
                      <div
                        v-if="attendeeFocused && filteredEmailSuggestions.length"
                        class="attendee-suggest-menu"
                        role="listbox"
                        aria-label="Başvuran aday e-postaları"
                      >
                        <div class="attendee-suggest-menu__head">Başvuran adaylar</div>
                        <div v-sliding-menu="{ selector: '.attendee-suggest-row', radius: '9px' }" class="attendee-suggest-menu__list">
                          <button
                            v-for="item in filteredEmailSuggestions"
                            :key="item.email"
                            type="button"
                            class="attendee-suggest-row"
                            @mousedown.prevent="addAttendeeEmail(item.email, item)"
                          >
                            <img
                              v-if="item.photoUrl"
                              :src="item.photoUrl"
                              alt=""
                              class="person-avatar person-avatar--xs"
                            />
                            <span v-else class="attendee-suggest-row__avatar" aria-hidden="true">
                              {{ (item.name || item.email).slice(0, 1).toUpperCase() }}
                            </span>
                            <span class="attendee-suggest-row__body">
                              <span class="attendee-suggest-row__name">{{ item.name || item.email }}</span>
                              <span class="attendee-suggest-row__email">{{ item.email }}</span>
                            </span>
                            <span v-if="item.jobTitle" class="attendee-suggest-row__job">{{ item.jobTitle }}</span>
                          </button>
                        </div>
                      </div>
                    </Transition>
                  </div>

                  <span class="form-note">
                    Enter veya boşluk tuşuyla eklenir; en fazla 20 katılımcı eklenebilir.
                  </span>

                  <div class="attendee-list-collapse" :class="{ 'is-open': attendeesList.length > 0 }">
                    <div class="attendee-list-collapse__inner">
                      <div class="attendees-selected-block">
                        <span class="attendees-selected-block__title">Eklenen Katılımcılar ({{ attendeesList.length }})</span>
                        <TransitionGroup name="pill-pop" tag="div" class="attendee-pills">
                          <div v-for="person in attendeesList" :key="person.email" class="attendee-capsule">
                            <img
                              v-if="person.photoUrl"
                              :src="person.photoUrl"
                              alt=""
                              class="attendee-capsule__avatar"
                            />
                            <span v-else class="attendee-capsule__avatar attendee-capsule__avatar--initial" aria-hidden="true">
                              {{ (person.name || person.email).slice(0, 1).toUpperCase() }}
                            </span>
                            <span class="attendee-capsule__info">
                              <strong v-if="person.name" class="attendee-capsule__name">{{ person.name }}</strong>
                              <span class="attendee-capsule__email">{{ person.email }}</span>
                            </span>
                            <button
                              type="button"
                              class="attendee-capsule__remove"
                              aria-label="Katılımcıyı kaldır"
                              @click="removeAttendee(person.email)"
                            >
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="M18 6 6 18" />
                                <path d="m6 6 12 12" />
                              </svg>
                            </button>
                          </div>
                        </TransitionGroup>
                      </div>
                    </div>
                  </div>
                </div>

                <label class="field">
                  <span class="field__label">Açıklama (opsiyonel)</span>
                  <textarea
                    v-model="form.description"
                    class="textarea"
                    rows="3"
                    maxlength="2000"
                    placeholder="Görüşme gündemi veya kısa not"
                  ></textarea>
                </label>

                <div class="form-actions" style="margin-top: 4px; padding-top: 12px">
                  <button type="button" class="btn btn--ghost" @click="createPanelOpen = false">{{ t('account.cancel') }}</button>
                  <button
                    type="submit"
                    class="btn btn--primary"
                    :disabled="creating || !status.configured || !status.connected"
                  >
                    {{ creating ? 'Oluşturuluyor…' : 'Google Meet Oluştur' }}
                  </button>
                </div>
                <p v-if="!status.configured || !status.connected" class="meet-create-hint muted small">
                  {{
                    !status.configured
                      ? 'Google Meet entegrasyonu bu ortamda yapılandırılmamış.'
                      : 'Toplantı oluşturmak için önce yukarıdan Google hesabınızı bağlayın.'
                  }}
                </p>
              </div>
            </form>
          </div>
        </div>

        <!-- Yeni Oluşturulan Toplantı Özeti -->
        <section v-if="createdMeeting" class="panel meet-created-banner" style="margin-bottom: 18px">
          <div class="panel__head">
            <div class="meet-brand-head">
              <MeetLogo :size="20" />
              <h3 class="panel__title">{{ createdMeeting.title || 'Toplantı oluşturuldu' }}</h3>
            </div>
            <span class="pill pill--success">Hazır</span>
          </div>
          <div class="panel__body meet-created-row">
            <div class="meet-created-row__info">
              <p class="small muted" style="margin: 0">{{ formatMeetingWhen(createdMeeting.startAt) }}</p>
              <a
                :href="createdMeeting.meetLink"
                target="_blank"
                rel="noopener noreferrer"
                class="text-link small"
                style="word-break: break-all"
              >
                {{ createdMeeting.meetLink }}
              </a>
            </div>
            <div class="meet-created-row__actions">
              <a :href="createdMeeting.meetLink" target="_blank" rel="noopener noreferrer" class="btn btn--sm btn--primary">
                Meet’e katıl
              </a>
              <button type="button" class="btn btn--sm btn--ghost" @click="copyMeetLink(createdMeeting.meetLink)">
                Linki kopyala
              </button>
            </div>
          </div>
        </section>

        <!-- Toplantılar Listesi + Takvim Widget -->
        <div class="meet-grid">
          <div class="meet-list-col">
            <div class="rail-card meet-list-card">
              <div class="meet-list-card__head">
                <strong class="meet-list-card__title">
                  Toplantılar ({{ displayedMeetings.length }})
                </strong>
                <button
                  v-if="upcomingMeetings.length > 0 || createPanelOpen"
                  type="button"
                  class="btn btn--sm"
                  :class="createPanelOpen ? 'btn--ghost' : 'btn--primary'"
                  :title="createPanelOpen ? 'Formu gizle' : 'Toplantı oluştur / ekle'"
                  @click="createPanelOpen ? (createPanelOpen = false) : openCreatePanel()"
                >
                  <svg
                    v-if="!createPanelOpen"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.4"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 5v14" />
                    <path d="M5 12h14" />
                  </svg>
                  <span>{{ createPanelOpen ? 'Formu gizle' : 'Toplantı ekle' }}</span>
                </button>
              </div>

              <EmptyState
                v-if="!displayedMeetings.length"
                :title="selectedDateKey ? 'Seçili günde toplantı yok.' : 'Henüz planlanan toplantı yok.'"
                text="Aşağıdaki butonu kullanarak Google Meet daveti planlayabilirsin."
              >
                <template #icon>
                  <MeetLogo :size="30" />
                </template>
                <button v-if="selectedDateKey" type="button" class="btn btn--ghost" @click="selectedDateKey = ''">
                  Tüm günleri göster
                </button>
                <button v-else type="button" class="btn btn--primary" @click="openCreatePanel">
                  İlk toplantıyı oluştur
                </button>
              </EmptyState>

              <div v-else class="stack-sm">
                <article v-for="item in displayedMeetings" :key="item.id" class="meet-item-card">
                  <div class="meet-item-card__main">
                    <div class="meet-item-card__top">
                      <h3 class="meet-item-card__title">{{ item.title }}</h3>
                      <span class="pill pill--accent">
                        {{ formatMeetingWhen(item.startAt) }}
                      </span>
                    </div>
                    <p v-if="item.description" class="small muted meet-item-card__desc">{{ item.description }}</p>
                    <p v-if="item.attendees?.length" class="small muted" style="margin: 6px 0 0">
                      Katılımcılar: {{ item.attendees.join(', ') }}
                    </p>
                  </div>

                  <div v-if="item.meetLink || item.htmlLink || isInterviewPast(item)" class="meet-item-card__actions">
                    <a
                      v-if="item.meetLink && !isInterviewPast(item)"
                      :href="item.meetLink"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn--sm btn--primary"
                    >
                      Katıl
                    </a>
                    <button
                      v-if="item.meetLink && !isInterviewPast(item)"
                      type="button"
                      class="btn btn--sm btn--ghost"
                      @click="copyMeetLink(item.meetLink)"
                    >
                      Kopyala
                    </button>
                    <a
                      v-if="item.htmlLink"
                      :href="item.htmlLink"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn--sm btn--ghost"
                    >
                      Takvim
                    </a>
                    <button
                      v-if="isInterviewPast(item)"
                      type="button"
                      class="btn btn--sm btn--danger"
                      :disabled="deletingInterviewId === item.id"
                      @click="removePastInterview(item)"
                    >
                      Sil
                    </button>
                  </div>
                </article>
              </div>
            </div>
          </div>

          <aside class="meet-calendar-col">
            <div class="rail-card meet-calendar-card">
              <div class="meet-calendar-head">
                <strong class="meet-calendar-title">{{ calendarMonthLabel }}</strong>
                <div class="meet-calendar-nav">
                  <button type="button" class="btn--icon-plain" aria-label="Önceki ay" @click="shiftCalendarMonth(-1)">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="m15 18-6-6 6-6" />
                    </svg>
                  </button>
                  <button type="button" class="btn--icon-plain" aria-label="Sonraki ay" @click="shiftCalendarMonth(1)">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                </div>
              </div>

              <div class="meet-calendar-weekdays">
                <span v-for="wd in weekdayLabels" :key="wd">{{ wd }}</span>
              </div>

              <div class="meet-calendar-days">
                <template v-for="cell in calendarCells" :key="cell.key">
                  <span v-if="cell.empty" class="meet-cal-day is-empty"></span>
                  <button
                    v-else
                    type="button"
                    class="meet-cal-day"
                    :class="{
                      'is-today': cell.isToday,
                      'is-selected': cell.isSelected,
                      'has-event': cell.hasUpcoming || cell.hasPast
                    }"
                    :title="cell.eventCount ? `${cell.eventCount} toplantı` : undefined"
                    @click="selectCalendarDay(cell)"
                  >
                    <span>{{ cell.day }}</span>
                    <span v-if="cell.hasUpcoming || cell.hasPast" class="meet-cal-dots" aria-hidden="true">
                      <i v-if="cell.hasUpcoming" class="dot-upcoming"></i>
                      <i v-if="cell.hasPast" class="dot-past"></i>
                    </span>
                  </button>
                </template>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.meet-connect-row {
  padding: 20px 22px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  flex-wrap: wrap;
}

.meet-brand-head {
  display: flex;
  align-items: center;
  gap: 14px;
  flex: 1 1 320px;
  min-width: 0;
}

.meet-brand-head__icon {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.meet-brand-head__copy {
  min-width: 0;
}

.meet-brand-head__title-line {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.meet-brand-head__title-line .panel__title {
  margin: 0;
}

.meet-brand-head__sub {
  margin: 4px 0 0;
  line-height: 1.45;
}

.meet-oauth-action {
  flex: 0 0 auto;
  min-width: 220px;
}

.meet-oauth-action :deep(.login__google) {
  background: var(--surface-2);
  border-color: var(--line-strong);
  box-shadow: var(--shadow-xs);
}

.meet-oauth-action :deep(.login__google:hover:not(:disabled)) {
  background: var(--surface-3);
}

.meet-connect-extra {
  border-top: 1px solid var(--line);
}

.meet-connected-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.meet-connected-bar__info {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 0.9rem;
}

.meet-connected-bar__label {
  color: var(--muted);
}

.meet-connected-bar__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.meet-hub__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.meet-hub__title-wrap {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}

.meet-hub__title {
  margin: 0;
  font-size: 1.25rem;
}

.meet-create-collapse {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transform: translateY(-6px);
  pointer-events: none;
  transition:
    grid-template-rows 280ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 200ms var(--ease),
    transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.meet-create-collapse.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
  transform: translateY(0);
  pointer-events: auto;
}

.meet-create-collapse__inner {
  min-height: 0;
  overflow: hidden;
}

.meet-datetime-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.meet-datetime-row {
  display: grid;
  grid-template-columns: minmax(64px, 0.8fr) minmax(88px, 1.15fr) minmax(76px, 0.95fr) minmax(82px, 1fr);
  gap: 6px;
}

@media (max-width: 900px) {
  .meet-datetime-grid {
    grid-template-columns: 1fr;
  }
}

.attendee-input-wrap {
  position: relative;
}

.attendee-suggest-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 25;
  background: var(--surface-elevated);
  border: 1px solid var(--line-strong);
  border-radius: 12px;
  box-shadow: var(--shadow-lg);
  padding: 6px;
  max-height: 240px;
  overflow-y: auto;
}

.attendee-suggest-menu__head {
  padding: 4px 8px 6px;
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--muted);
}

.attendee-suggest-menu__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.attendee-suggest-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 8px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.attendee-suggest-row__avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  background: var(--surface-2);
  border: 1px solid var(--line);
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--ink-2);
}

.attendee-suggest-row__body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.attendee-suggest-row__name {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink);
}

.attendee-suggest-row__email {
  font-size: 0.76rem;
  color: var(--accent);
}

.attendee-suggest-row__job {
  font-size: 0.72rem;
  color: var(--muted);
  white-space: nowrap;
}

.attendee-list-collapse {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition:
    grid-template-rows 220ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 180ms var(--ease);
}

.attendee-list-collapse.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
}

.attendee-list-collapse__inner {
  min-height: 0;
  overflow: hidden;
}

.attendees-selected-block {
  margin-top: 8px;
  padding: 12px;
  border-radius: var(--radius-control);
  background: var(--surface-2);
  border: 1px solid var(--line);
}

.attendees-selected-block__title {
  display: block;
  margin-bottom: 8px;
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--muted);
}

.attendee-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.meet-create-hint {
  margin: 6px 0 0;
  text-align: right;
}

.attendee-capsule {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  padding: 6px 32px 6px 7px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--line-strong);
  box-shadow: var(--shadow-xs);
  transition: border-color 150ms var(--ease);
}

.attendee-capsule:hover,
.attendee-capsule:focus-within {
  border-color: var(--accent-border);
}

.attendee-capsule__avatar {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
}

.attendee-capsule__avatar--initial {
  display: grid;
  place-items: center;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.74rem;
  font-weight: 700;
}

.attendee-capsule__info {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
  min-width: 0;
  flex: 1;
}

.attendee-capsule__name {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attendee-capsule__email {
  font-size: 0.72rem;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attendee-capsule__remove {
  position: absolute;
  right: 7px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 2;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--danger-soft);
  color: var(--danger);
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  opacity: 0.85;
  pointer-events: auto;
  transition: opacity 160ms var(--ease), transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.attendee-capsule:hover .attendee-capsule__remove,
.attendee-capsule:focus-within .attendee-capsule__remove {
  opacity: 1;
  transform: translateY(-50%) scale(1.04);
  pointer-events: auto;
}

@media (hover: none) {
  .attendee-capsule__remove {
    opacity: 1;
    transform: translateY(-50%);
    pointer-events: auto;
  }
}

.pill--accent {
  background: var(--accent-soft);
  color: var(--accent);
  border-color: var(--accent-border);
}

.pill-pop-enter-active,
.pill-pop-leave-active {
  transition: opacity 200ms var(--ease), transform 200ms cubic-bezier(0.22, 1, 0.36, 1);
}

.pill-pop-enter-from,
.pill-pop-leave-to {
  opacity: 0;
  transform: scale(0.88);
}

.meet-created-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.meet-created-row__info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.meet-created-row__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.meet-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 310px;
  gap: 18px;
  align-items: stretch;
}

.meet-list-col,
.meet-calendar-col {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.meet-list-card {
  padding: 16px;
  flex: 1;
  display: flex;
  flex-direction: column;
}

.meet-list-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.meet-list-card__title {
  font-size: 0.92rem;
}

.meet-list-card :deep(.empty) {
  border: 0;
  background: transparent;
  box-shadow: none;
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 16px 8px;
}

@media (max-width: 920px) {
  .meet-grid {
    grid-template-columns: 1fr;
  }
}

.meet-item-card {
  padding: 14px 16px;
  border-radius: var(--radius-surface);
  background: var(--surface);
  border: 1px solid var(--line);
  box-shadow: var(--shadow-xs);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
}

.meet-item-card__main {
  flex: 1;
  min-width: 220px;
}

.meet-item-card__top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.meet-item-card__title {
  margin: 0;
  font-size: 0.96rem;
}

.meet-item-card__desc {
  margin: 6px 0 0;
  white-space: pre-line;
}

.meet-item-card__actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.meet-calendar-card {
  padding: 14px;
  flex: 1;
}

.meet-calendar-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.meet-calendar-title {
  font-size: 0.92rem;
  text-transform: capitalize;
}

.meet-calendar-nav {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.btn--icon-plain {
  width: 28px;
  height: 28px;
  display: inline-grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition: background-color 140ms var(--ease), color 140ms var(--ease);
}

.btn--icon-plain:hover {
  background: var(--surface-2);
  color: var(--ink);
}

.meet-calendar-weekdays {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  text-align: center;
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--muted);
  margin-bottom: 6px;
}

.meet-calendar-days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 3px;
}

.meet-cal-day {
  position: relative;
  height: 34px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--ink);
  font-size: 0.8rem;
  font-weight: 500;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 140ms var(--ease), border-color 140ms var(--ease), color 140ms var(--ease);
}

.meet-cal-day.is-empty {
  cursor: default;
}

.meet-cal-day:not(.is-empty):hover {
  background: var(--surface-2);
}

.meet-cal-day.is-today {
  border-color: var(--accent-border);
  color: var(--accent);
  font-weight: 700;
}

.meet-cal-day.has-event:not(.is-selected) {
  background: var(--accent-soft);
  color: var(--ink);
  font-weight: 700;
}

.meet-cal-day.is-selected {
  background: var(--accent);
  border-color: var(--accent);
  color: #ffffff;
}

.meet-cal-dots {
  position: absolute;
  bottom: 2px;
  display: inline-flex;
  gap: 3px;
}

.meet-cal-dots i {
  display: block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.dot-upcoming {
  background: var(--accent);
}

.meet-cal-day.is-selected .dot-upcoming {
  background: #ffffff;
}

.dot-past {
  background: var(--muted);
}

.meet-cal-day.is-selected .dot-past {
  background: rgba(255, 255, 255, 0.78);
}
</style>
