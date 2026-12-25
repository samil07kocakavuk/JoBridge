import { ref } from 'vue';
import { setStoredUser } from '../api/client';
import { useAuthStore } from '../stores/auth';

const isOpen = ref(false);
const actionLabel = ref('');
const autoSend = ref(false);
const pendingResolvers = [];
let listenerInitialized = false;

function normalizePromptOptions(input) {
  if (typeof input === 'string') {
    return { actionLabel: input.trim(), autoSend: false };
  }
  if (input && typeof input === 'object') {
    return {
      actionLabel: String(input.actionLabel || input.label || '').trim(),
      autoSend: Boolean(input.autoSend)
    };
  }
  return { actionLabel: '', autoSend: false };
}

function resolveAll(verified) {
  const result = Boolean(verified);
  while (pendingResolvers.length > 0) {
    const resolve = pendingResolvers.shift();
    resolve(result);
  }
}

export function openVerifyPrompt(input = '') {
  const opts = normalizePromptOptions(input);
  if (opts.autoSend) {
    actionLabel.value = '';
    autoSend.value = true;
  } else {
    autoSend.value = false;
    if (opts.actionLabel) {
      actionLabel.value = opts.actionLabel;
    } else if (!isOpen.value) {
      actionLabel.value = '';
    }
  }
  isOpen.value = true;
}

export function completeEmailVerification() {
  isOpen.value = false;
  actionLabel.value = '';
  autoSend.value = false;
  resolveAll(true);
}

export function dismissEmailVerifyPrompt() {
  isOpen.value = false;
  actionLabel.value = '';
  autoSend.value = false;
  resolveAll(false);
}

/**
 * Ensures the signed-in user has a verified email before performing an interactive action.
 * Opens the centered verification modal if unverified and resolves true once verified,
 * or false if dismissed.
 */
export async function ensureVerifiedEmail(input = '') {
  const auth = useAuthStore();
  if (!auth.isAuthenticated) return false;

  if (!auth.user || typeof auth.user.emailVerified !== 'boolean') {
    try {
      await auth.refreshMe();
    } catch {
      return false;
    }
  }

  if (auth.user?.emailVerified === true) {
    return true;
  }

  return new Promise((resolve) => {
    pendingResolvers.push(resolve);
    openVerifyPrompt(input);
  });
}

function handleVerificationRequiredEvent(event) {
  const auth = useAuthStore();
  if (!auth.isAuthenticated) return;

  if (auth.user && auth.user.emailVerified !== false) {
    auth.user = { ...auth.user, emailVerified: false };
    setStoredUser(auth.user);
  }

  const label = normalizePromptOptions(event?.detail?.actionLabel || '').actionLabel;
  openVerifyPrompt(label);
}

export function initEmailVerifyPromptListener() {
  if (listenerInitialized || typeof window === 'undefined') return;
  listenerInitialized = true;
  window.addEventListener('auth:email-verification-required', handleVerificationRequiredEvent);
}

if (typeof window !== 'undefined') {
  initEmailVerifyPromptListener();
}

export function useEmailVerifyPrompt() {
  return {
    isOpen,
    actionLabel,
    autoSend,
    ensureVerifiedEmail,
    openVerifyPrompt,
    completeEmailVerification,
    dismissEmailVerifyPrompt
  };
}
