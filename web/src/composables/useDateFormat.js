import { computed, ref } from 'vue';
import { useLocale } from './useLocale';
import { useTimezone } from './useTimezone';

const STORAGE_KEY = 'jobridge-date-format';
const DEFAULT_FORMAT = 'dd.mm.yyyy';
const dateFormat = ref(DEFAULT_FORMAT);
let initialized = false;

const INTL_LOCALES = {
  tr: 'tr-TR',
  en: 'en-US',
  zh: 'zh-CN',
  hi: 'hi-IN',
  es: 'es-ES',
  fr: 'fr-FR'
};

const SUPPORTED_FORMATS = new Set([
  'dd.mm.yyyy',
  'dd/mm/yyyy',
  'mm/dd/yyyy',
  'yyyy-mm-dd',
  'd_mmm_yyyy'
]);

export function initDateFormat() {
  if (initialized) return;
  initialized = true;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && SUPPORTED_FORMATS.has(saved)) {
      dateFormat.value = saved;
    }
  } catch {
    // Ignore storage restrictions.
  }
}

function extractDateParts(value, timeZone, localeCode) {
  if (!value) return null;
  const raw = String(value).trim();
  const isoDateOnly = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    const [, yyyy, mm, dd] = isoDateOnly;
    const utcDate = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), 12, 0, 0));
    const monthShort = new Intl.DateTimeFormat(localeCode, {
      month: 'short',
      timeZone: 'UTC'
    }).format(utcDate);
    return { yyyy, mm, dd, d: String(Number(dd)), monthShort };
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(parsed);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const yyyy = map.year;
  const mm = map.month;
  const dd = map.day;
  const monthShort = new Intl.DateTimeFormat(localeCode, {
    month: 'short',
    timeZone
  }).format(parsed);

  return { yyyy, mm, dd, d: String(Number(dd)), monthShort };
}

function applyFormat(parts, fmt) {
  if (!parts) return '';
  const { yyyy, mm, dd, d, monthShort } = parts;
  if (fmt === 'dd/mm/yyyy') return `${dd}/${mm}/${yyyy}`;
  if (fmt === 'mm/dd/yyyy') return `${mm}/${dd}/${yyyy}`;
  if (fmt === 'yyyy-mm-dd') return `${yyyy}-${mm}-${dd}`;
  if (fmt === 'd_mmm_yyyy') return `${d} ${monthShort} ${yyyy}`;
  return `${dd}.${mm}.${yyyy}`;
}

export function useDateFormat() {
  initDateFormat();
  const { locale } = useLocale();
  const { timezone } = useTimezone();

  function setDateFormat(next) {
    if (!SUPPORTED_FORMATS.has(next)) return;
    dateFormat.value = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage restrictions.
    }
  }

  function formatDate(value, overrideFormat = dateFormat.value) {
    if (!value) return '—';
    const intlLocale = INTL_LOCALES[locale.value] || 'tr-TR';
    const parts = extractDateParts(value, timezone.value, intlLocale);
    if (!parts) return String(value);
    return applyFormat(parts, overrideFormat);
  }

  function formatTime(value) {
    if (!value) return '';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '';
    return new Intl.DateTimeFormat(INTL_LOCALES[locale.value] || 'tr-TR', {
      timeZone: timezone.value,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).format(parsed);
  }

  function formatDateTime(value) {
    if (!value) return '—';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return String(value);
    const datePart = formatDate(parsed);
    const timePart = formatTime(parsed);
    return `${datePart} ${timePart}`;
  }

  function getMessageDayKey(value) {
    if (!value) return '';
    const intlLocale = INTL_LOCALES[locale.value] || 'tr-TR';
    const parts = extractDateParts(value, timezone.value, intlLocale);
    return parts ? `${parts.yyyy}-${parts.mm}-${parts.dd}` : '';
  }

  function formatMessageDayDivider(value) {
    if (!value) return '';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '';

    const tz = timezone.value;
    const intlLocale = INTL_LOCALES[locale.value] || 'tr-TR';
    const targetParts = extractDateParts(parsed, tz, intlLocale);
    const todayParts = extractDateParts(new Date(), tz, intlLocale);
    if (!targetParts || !todayParts) return formatDate(parsed);

    const targetKey = `${targetParts.yyyy}-${targetParts.mm}-${targetParts.dd}`;
    const todayKey = `${todayParts.yyyy}-${todayParts.mm}-${todayParts.dd}`;
    const rtf = new Intl.RelativeTimeFormat(intlLocale, { numeric: 'auto' });

    if (targetKey === todayKey) {
      const label = rtf.format(0, 'day');
      return label.charAt(0).toLocaleUpperCase(intlLocale) + label.slice(1);
    }

    const yesterdayUtc = new Date(
      Date.UTC(Number(todayParts.yyyy), Number(todayParts.mm) - 1, Number(todayParts.dd) - 1, 12, 0, 0)
    );
    const yesterdayKey = yesterdayUtc.toISOString().slice(0, 10);
    if (targetKey === yesterdayKey) {
      const label = rtf.format(-1, 'day');
      return label.charAt(0).toLocaleUpperCase(intlLocale) + label.slice(1);
    }

    const weekday = new Intl.DateTimeFormat(intlLocale, {
      timeZone: tz,
      weekday: 'long'
    }).format(parsed);
    const weekdayCap = weekday.charAt(0).toLocaleUpperCase(intlLocale) + weekday.slice(1);
    const longDate = new Intl.DateTimeFormat(intlLocale, {
      timeZone: tz,
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(parsed);
    return `${weekdayCap} ${longDate}`;
  }

  function formatConversationDate(value) {
    if (!value) return '';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '';

    const tz = timezone.value;
    const intlLocale = INTL_LOCALES[locale.value] || 'tr-TR';
    const targetParts = extractDateParts(parsed, tz, intlLocale);
    const todayParts = extractDateParts(new Date(), tz, intlLocale);
    if (!targetParts || !todayParts) return formatDate(parsed);

    const targetKey = `${targetParts.yyyy}-${targetParts.mm}-${targetParts.dd}`;
    const todayKey = `${todayParts.yyyy}-${todayParts.mm}-${todayParts.dd}`;
    if (targetKey === todayKey) {
      return formatTime(parsed);
    }

    const yesterdayUtc = new Date(
      Date.UTC(Number(todayParts.yyyy), Number(todayParts.mm) - 1, Number(todayParts.dd) - 1, 12, 0, 0)
    );
    const yesterdayKey = yesterdayUtc.toISOString().slice(0, 10);
    if (targetKey === yesterdayKey) {
      const rtf = new Intl.RelativeTimeFormat(intlLocale, { numeric: 'auto' });
      const label = rtf.format(-1, 'day');
      return label.charAt(0).toLocaleUpperCase(intlLocale) + label.slice(1);
    }

    return formatDate(parsed);
  }

  function formatSmartDayLabel(value) {
    if (!value) return '—';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '—';

    const tz = timezone.value;
    const intlLocale = INTL_LOCALES[locale.value] || 'tr-TR';
    const targetParts = extractDateParts(parsed, tz, intlLocale);
    const todayParts = extractDateParts(new Date(), tz, intlLocale);
    if (!targetParts || !todayParts) return formatDate(parsed);

    const targetUtcMs = Date.UTC(Number(targetParts.yyyy), Number(targetParts.mm) - 1, Number(targetParts.dd));
    const todayUtcMs = Date.UTC(Number(todayParts.yyyy), Number(todayParts.mm) - 1, Number(todayParts.dd));
    const diffDays = Math.round((todayUtcMs - targetUtcMs) / 86400000);
    const rtf = new Intl.RelativeTimeFormat(intlLocale, { numeric: 'auto' });

    if (diffDays === 0) {
      const label = rtf.format(0, 'day');
      return label.charAt(0).toLocaleUpperCase(intlLocale) + label.slice(1);
    }
    if (diffDays === 1) {
      const label = rtf.format(-1, 'day');
      return label.charAt(0).toLocaleUpperCase(intlLocale) + label.slice(1);
    }
    if (diffDays >= 2 && diffDays <= 6) {
      const weekday = new Intl.DateTimeFormat(intlLocale, {
        timeZone: tz,
        weekday: 'long'
      }).format(parsed);
      return weekday.charAt(0).toLocaleUpperCase(intlLocale) + weekday.slice(1);
    }
    return formatDate(parsed);
  }

  const dateFormatOptions = computed(() => {
    const isTr = locale.value === 'tr';
    return [
      { value: 'dd.mm.yyyy', label: isTr ? 'GG.AA.YYYY' : 'DD.MM.YYYY' },
      { value: 'dd/mm/yyyy', label: isTr ? 'GG/AA/YYYY' : 'DD/MM/YYYY' },
      { value: 'mm/dd/yyyy', label: isTr ? 'AA/GG/YYYY' : 'MM/DD/YYYY' },
      { value: 'yyyy-mm-dd', label: isTr ? 'YYYY-AA-GG' : 'YYYY-MM-DD' },
      { value: 'd_mmm_yyyy', label: isTr ? 'GG Aaa YYYY' : 'D MMM YYYY' }
    ];
  });

  return {
    dateFormat,
    setDateFormat,
    dateFormatOptions,
    formatDate,
    formatDateTime,
    formatTime,
    getMessageDayKey,
    formatMessageDayDivider,
    formatConversationDate,
    formatSmartDayLabel
  };
}

export function formatRelativeDate(value, localeCode = 'tr') {
  if (!value) return '—';
  const ts = new Date(value).getTime();
  if (Number.isNaN(ts)) return '—';

  const diffSeconds = Math.round((ts - Date.now()) / 1000);
  const absSeconds = Math.abs(diffSeconds);
  const rtf = new Intl.RelativeTimeFormat(localeCode || 'tr', { numeric: 'auto' });

  if (absSeconds < 60) return rtf.format(0, 'second');
  const diffMinutes = Math.round(diffSeconds / 60);
  if (Math.abs(diffMinutes) < 60) return rtf.format(diffMinutes, 'minute');
  const diffHours = Math.round(diffMinutes / 60);
  if (Math.abs(diffHours) < 24) return rtf.format(diffHours, 'hour');
  const diffDays = Math.round(diffHours / 24);
  if (Math.abs(diffDays) < 7) return rtf.format(diffDays, 'day');
  const diffWeeks = Math.round(diffDays / 7);
  if (Math.abs(diffWeeks) < 5) return rtf.format(diffWeeks, 'week');
  const diffMonths = Math.round(diffDays / 30);
  if (Math.abs(diffMonths) < 12) return rtf.format(diffMonths, 'month');
  const diffYears = Math.round(diffDays / 365);
  return rtf.format(diffYears, 'year');
}
