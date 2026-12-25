import { ref } from 'vue';
import tr from '../locales/tr.json';
import en from '../locales/en.json';
import zh from '../locales/zh.json';
import hi from '../locales/hi.json';
import es from '../locales/es.json';
import fr from '../locales/fr.json';

const STORAGE_KEY = 'jobridge-locale';
const locale = ref('tr');
let initialized = false;

export const LOCALE_OPTIONS = [
  { value: 'tr', label: 'Türkçe' },
  { value: 'en', label: 'English' },
  { value: 'zh', label: '中文 (简体)' },
  { value: 'hi', label: 'हिन्दी' },
  { value: 'es', label: 'Español' },
  { value: 'fr', label: 'Français' }
];

export const LOCALE_SEARCH_NAMES = {
  tr: {
    tr: 'Türkçe Turkish',
    en: 'İngilizce English',
    zh: 'Çince Chinese Mandarin',
    hi: 'Hintçe Hindi',
    es: 'İspanyolca Spanish',
    fr: 'Fransızca French'
  },
  en: {
    tr: 'Turkish Türkçe',
    en: 'English',
    zh: 'Chinese Simplified Mandarin',
    hi: 'Hindi',
    es: 'Spanish Español',
    fr: 'French Français'
  },
  zh: {
    tr: '土耳其语 Turkish Türkçe',
    en: '英语 英文 English',
    zh: '简体中文 中文 Chinese',
    hi: '印地语 Hindi',
    es: '西班牙语 Spanish Español',
    fr: '法语 French Français'
  },
  hi: {
    tr: 'तुर्की Turkish Türkçe',
    en: 'अंग्रेज़ी इंग्लिश English',
    zh: 'चीनी Chinese',
    hi: 'हिन्दी हिंदी Hindi',
    es: 'स्पेनिश Spanish Español',
    fr: 'फ्रेंच फ़्रेंच French Français'
  },
  es: {
    tr: 'Turco Turkish Türkçe',
    en: 'Inglés English',
    zh: 'Chino simplificado Chinese',
    hi: 'Hindi हिन्दी',
    es: 'Español Spanish',
    fr: 'Francés French Français'
  },
  fr: {
    tr: 'Turc Turkish Türkçe',
    en: 'Anglais English',
    zh: 'Chinois simplifié Chinese',
    hi: 'Hindi हिन्दी',
    es: 'Espagnol Spanish Español',
    fr: 'Français French'
  }
};

const SUPPORTED_LOCALES = new Set(LOCALE_OPTIONS.map((item) => item.value));

const messages = { tr, en, zh, hi, es, fr };

function applyDocumentLanguage(next) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
  }
}

export function initLocale() {
  if (initialized) return;
  initialized = true;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && SUPPORTED_LOCALES.has(saved)) locale.value = saved;
  } catch {
    // Ignore storage restrictions.
  }
  applyDocumentLanguage(locale.value);
}

export function useLocale() {
  initLocale();

  function setLocale(next) {
    if (!SUPPORTED_LOCALES.has(next)) return;
    locale.value = next;
    applyDocumentLanguage(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore private-browsing storage restrictions.
    }
  }

  function t(key, params) {
    const template = messages[locale.value]?.[key] ?? messages.tr[key] ?? key;
    if (!params) return template;
    return String(template).replace(/\{(\w+)\}/g, (_, name) =>
      params[name] !== undefined && params[name] !== null ? String(params[name]) : `{${name}}`
    );
  }

  return { locale, setLocale, t, localeOptions: LOCALE_OPTIONS };
}
