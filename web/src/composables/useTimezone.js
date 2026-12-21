import { ref } from 'vue';

const STORAGE_KEY = 'jobridge-timezone';
const FALLBACK_TIMEZONE = 'Europe/Istanbul';
const timezone = ref(FALLBACK_TIMEZONE);
let initialized = false;

function getBrowserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || FALLBACK_TIMEZONE;
  } catch {
    return FALLBACK_TIMEZONE;
  }
}

function getOffsetMinutes(tz) {
  try {
    const now = new Date();
    const utcDate = new Date(now.toLocaleString('en-US', { timeZone: 'UTC' }));
    const tzDate = new Date(now.toLocaleString('en-US', { timeZone: tz }));
    return Math.round((tzDate.getTime() - utcDate.getTime()) / 60000);
  } catch {
    return 0;
  }
}

function formatOffsetLabel(minutes) {
  const sign = minutes >= 0 ? '+' : '-';
  const abs = Math.abs(minutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `UTC${sign}${hh}:${mm}`;
}

function buildTimezoneOptions() {
  let zones = [FALLBACK_TIMEZONE, 'UTC', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo'];
  try {
    if (typeof Intl.supportedValuesOf === 'function') {
      zones = Intl.supportedValuesOf('timeZone');
    }
  } catch {
    // keep fallback list
  }
  return zones
    .map((tz) => {
      const offsetMinutes = getOffsetMinutes(tz);
      const offsetLabel = formatOffsetLabel(offsetMinutes);
      return {
        value: tz,
        offsetMinutes,
        label: `(${offsetLabel}) ${tz.replace(/_/g, ' ')}`
      };
    })
    .sort((a, b) => a.offsetMinutes - b.offsetMinutes || a.value.localeCompare(b.value));
}

export const TIMEZONE_OPTIONS = buildTimezoneOptions();

export function initTimezone() {
  if (initialized) return;
  initialized = true;
  let saved = null;
  try {
    saved = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    saved = null;
  }
  if (saved && TIMEZONE_OPTIONS.some((item) => item.value === saved)) {
    timezone.value = saved;
    return;
  }
  timezone.value = getBrowserTimezone();
}

export function useTimezone() {
  initTimezone();

  function setTimezone(next) {
    if (!next) return;
    timezone.value = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures in private browsing.
    }
  }

  return {
    timezone,
    setTimezone,
    timezoneOptions: TIMEZONE_OPTIONS
  };
}
