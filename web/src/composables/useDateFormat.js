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

  function formatDateTime(value) {
    if (!value) return '—';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return String(value);
    const datePart = formatDate(parsed);
    const timePart = new Intl.DateTimeFormat(INTL_LOCALES[locale.value] || 'tr-TR', {
      timeZone: timezone.value,
      hour: '2-digit',
      minute: '2-digit'
    }).format(parsed);
    return `${datePart} ${timePart}`;
  }

  const dateFormatOptions = computed(() => {
    const sample = new Date();
    const isTr = locale.value === 'tr';
    return [
      {
        value: 'dd.mm.yyyy',
        label: `${isTr ? 'GG.AA.YYYY' : 'DD.MM.YYYY'} (${formatDate(sample, 'dd.mm.yyyy')})`
      },
      {
        value: 'dd/mm/yyyy',
        label: `${isTr ? 'GG/AA/YYYY' : 'DD/MM/YYYY'} (${formatDate(sample, 'dd/mm/yyyy')})`
      },
      {
        value: 'mm/dd/yyyy',
        label: `${isTr ? 'AA/GG/YYYY' : 'MM/DD/YYYY'} (${formatDate(sample, 'mm/dd/yyyy')})`
      },
      {
        value: 'yyyy-mm-dd',
        label: `${isTr ? 'YYYY-AA-GG' : 'YYYY-MM-DD'} (${formatDate(sample, 'yyyy-mm-dd')})`
      },
      {
        value: 'd_mmm_yyyy',
        label: formatDate(sample, 'd_mmm_yyyy')
      }
    ];
  });

  return {
    dateFormat,
    setDateFormat,
    dateFormatOptions,
    formatDate,
    formatDateTime
  };
}
