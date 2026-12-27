<script setup>
import { useLocale } from '../composables/useLocale';
import { nextTick, onBeforeUnmount, ref, watch } from 'vue';
import {
  completeEmailVerification,
  dismissEmailVerifyPrompt,
  useEmailVerifyPrompt
} from '../composables/useEmailVerifyPrompt';
import EmailVerificationFlow from './EmailVerificationFlow.vue';

const { isOpen, actionLabel, autoSend } = useEmailVerifyPrompt();

const verifying = ref(false);
const verified = ref(false);
const panelRef = ref(null);
const flowRef = ref(null);

let successTimer = null;
let previousActiveElement = null;

function clearSuccessTimer() {
  if (successTimer) {
    window.clearTimeout(successTimer);
    successTimer = null;
  }
}

function handleVerified() {
  verified.value = true;
  clearSuccessTimer();
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const delay = prefersReduced ? 0 : 340;
  if (delay === 0) {
    completeEmailVerification();
    return;
  }
  successTimer = window.setTimeout(() => {
    completeEmailVerification();
  }, delay);
}

function handleClose() {
  if (verifying.value) return;
  if (verified.value) {
    completeEmailVerification();
    return;
  }
  dismissEmailVerifyPrompt();
}

function handleKeydown(event) {
  if (!isOpen.value) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    handleClose();
    return;
  }
  if (event.key === 'Tab' && panelRef.value) {
    const focusables = Array.from(
      panelRef.value.querySelectorAll(
        'button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
}

watch(isOpen, async (open) => {
  if (open) {
    verified.value = false;
    verifying.value = false;
    clearSuccessTimer();
    previousActiveElement =
      typeof document !== 'undefined' ? document.activeElement : null;
    window.addEventListener('keydown', handleKeydown);
    await nextTick();
    flowRef.value?.focusInitial?.();
  } else {
    window.removeEventListener('keydown', handleKeydown);
    clearSuccessTimer();
    if (previousActiveElement && typeof previousActiveElement.focus === 'function') {
      previousActiveElement.focus();
    }
    previousActiveElement = null;
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
  clearSuccessTimer();
});

const { t } = useLocale();
</script>

<template>
  <Teleport to="body">
    <Transition name="verify-modal">
      <div
        v-if="isOpen"
        class="verify-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="verify-modal-title"
        aria-describedby="verify-modal-desc"
      >
        <div class="verify-modal__backdrop" @click="handleClose" @keydown.esc="handleClose"></div>

        <div ref="panelRef" class="verify-modal__card">
          <button
            type="button"
            class="verify-modal__close"
            :aria-label="t('common.close')"
            :disabled="verifying"
            @click="handleClose"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>

          <EmailVerificationFlow
            ref="flowRef"
            variant="modal"
            :active="isOpen"
            :action-label="actionLabel"
            :auto-send="autoSend"
            @verified="handleVerified"
            @busy-change="verifying = $event"
          />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.verify-modal {
  position: fixed;
  inset: 0;
  z-index: 2100;
  display: grid;
  place-items: center;
  padding: 20px;
  overscroll-behavior: contain;
}

.verify-modal__backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.48);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

:global(html.dark) .verify-modal__backdrop {
  background: rgba(2, 6, 23, 0.72);
}

.verify-modal__card {
  position: relative;
  width: min(440px, 100%);
  padding: 32px 28px 26px;
  border-radius: var(--radius-xl);
  background: var(--surface-elevated);
  border: 1px solid var(--line-strong);
  box-shadow: var(--shadow-lg), 0 0 0 1px rgba(37, 99, 235, 0.06);
  display: flex;
  flex-direction: column;
  align-items: center;
  will-change: transform, opacity;
}

:global(html.dark) .verify-modal__card {
  box-shadow: var(--shadow-lg), inset 0 1px 0 rgba(255, 255, 255, 0.06);
}

.verify-modal__close {
  position: absolute;
  top: 14px;
  right: 14px;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-control-sm);
  background: transparent;
  color: var(--muted);
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  transition: background 150ms var(--ease), color 150ms var(--ease), transform 120ms var(--ease);
}

@media (hover: hover) {
  .verify-modal__close:hover:not(:disabled) {
    background: var(--surface-2);
    color: var(--ink);
  }
}

.verify-modal__close:active:not(:disabled) {
  transform: scale(0.94);
}

.verify-modal__close:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.verify-modal-enter-active,
.verify-modal-leave-active {
  transition: opacity 240ms var(--ease);
}

.verify-modal-enter-active .verify-modal__backdrop,
.verify-modal-leave-active .verify-modal__backdrop {
  transition: opacity 240ms var(--ease);
}

.verify-modal-enter-active .verify-modal__card {
  transition:
    transform 320ms cubic-bezier(0.34, 1.38, 0.64, 1),
    opacity 220ms var(--ease);
}

.verify-modal-leave-active .verify-modal__card {
  transition:
    transform 190ms cubic-bezier(0.4, 0, 1, 1),
    opacity 170ms ease;
}

.verify-modal-enter-from,
.verify-modal-leave-to {
  opacity: 0;
}

.verify-modal-enter-from .verify-modal__backdrop,
.verify-modal-leave-to .verify-modal__backdrop {
  opacity: 0;
}

.verify-modal-enter-from .verify-modal__card {
  opacity: 0;
  transform: scale(0.9) translateY(12px);
}

.verify-modal-leave-to .verify-modal__card {
  opacity: 0;
  transform: scale(0.94) translateY(8px);
}

@media (max-width: 440px) {
  .verify-modal__card {
    padding: 26px 18px 22px;
  }
}
</style>
