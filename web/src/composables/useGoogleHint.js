import { ref } from 'vue';
import { getGoogleAuthConfig } from '../api';

const STORAGE_KEY = 'jobridge_google_hint';

function readStoredHint() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

const googleHint = ref(readStoredHint());

let gisPromise = null;
let gisConfigPromise = null;

function normalizeHint(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const email = String(raw.email ?? '').trim().toLowerCase();
  if (!email) return null;
  const name = String(raw.name ?? '').trim() || email.split('@')[0];
  const firstName = String(raw.firstName ?? '').trim() || name.split(/\s+/)[0] || email.split('@')[0];
  const picture = String(raw.picture ?? '').trim();
  return {
    email,
    name,
    firstName,
    picture,
    updatedAt: Date.now()
  };
}

export function setGoogleHint(raw) {
  const normalized = normalizeHint(raw);
  if (!normalized) return null;
  if (!normalized.picture && googleHint.value?.email === normalized.email && googleHint.value?.picture) {
    normalized.picture = googleHint.value.picture;
  }
  googleHint.value = normalized;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota errors.
    }
  }
  return normalized;
}

export function clearGoogleHint() {
  googleHint.value = null;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }
}

export function syncGoogleHintFromSession(user, photoUrl = '') {
  if (!user || user.authProvider !== 'google' || !user.email) return null;
  return setGoogleHint({
    email: user.email,
    name: user.name,
    firstName: String(user.name ?? '').trim().split(/\s+/)[0],
    picture: photoUrl || (googleHint.value?.email === user.email.toLowerCase() ? googleHint.value.picture : '')
  });
}

function loadGisScript() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.google?.accounts?.id) return Promise.resolve(true);
  if (gisPromise) return gisPromise;

  gisPromise = new Promise((resolve) => {
    const existing = document.querySelector('script[data-google-gsi="1"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.google?.accounts?.id)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.googleGsi = '1';
    script.onload = () => resolve(Boolean(window.google?.accounts?.id));
    script.onerror = () => {
      gisPromise = null;
      script.remove();
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return gisPromise;
}

async function fetchGoogleClientId() {
  if (!gisConfigPromise) {
    gisConfigPromise = getGoogleAuthConfig().catch(() => {
      gisConfigPromise = null;
      return { enabled: false, clientId: null };
    });
  }
  const cfg = await gisConfigPromise;
  return cfg?.enabled && cfg?.clientId ? cfg.clientId : null;
}

export async function initGoogleOneTap({ onCredential, prompt = false } = {}) {
  try {
    const [clientId, ready] = await Promise.all([fetchGoogleClientId(), loadGisScript()]);
    if (!clientId || !ready || !window.google?.accounts?.id) return false;

    window.google.accounts.id.initialize({
      client_id: clientId,
      auto_select: false,
      cancel_on_tap_outside: true,
      use_fedcm_for_prompt: true,
      callback: (response) => {
        if (response?.credential && typeof onCredential === 'function') {
          onCredential(response.credential);
        }
      }
    });

    if (prompt) {
      window.google.accounts.id.prompt();
    }
    return true;
  } catch {
    return false;
  }
}

export function storeHintFromCredential(credential) {
  try {
    const parts = String(credential ?? '').split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = JSON.parse(decodeURIComponent(escape(window.atob(padded))));
    if (!json?.email) return null;
    return setGoogleHint({
      email: json.email,
      name: json.name,
      firstName: json.given_name,
      picture: json.picture
    });
  } catch {
    return null;
  }
}

export function useGoogleHint() {
  return {
    googleHint,
    setGoogleHint,
    clearGoogleHint,
    syncGoogleHintFromSession,
    storeHintFromCredential
  };
}
