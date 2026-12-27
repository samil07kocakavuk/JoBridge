<script setup>
import { computed, onBeforeUnmount, watch } from 'vue';
import { useLocale } from '../composables/useLocale';
import {
  acceptApplyPrivacyDisclosure,
  dismissApplyPrivacyDisclosure,
  useApplyPrivacyPrompt
} from '../composables/useApplyPrivacyPrompt';

const { t } = useLocale();
const { isOpen, hiddenFields, companyName } = useApplyPrivacyPrompt();

const formattedFields = computed(() => {
  const list = hiddenFields.value.map((key) => t(`privacyModal.field.${key}`));
  if (!list.length) return '';
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]} / ${list[1]}`;
  return `${list.slice(0, -1).join(', ')}, ${list[list.length - 1]}`;
});

function handleKeydown(event) {
  if (!isOpen.value) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    dismissApplyPrivacyDisclosure();
  }
}

watch(isOpen, (open) => {
  if (open) {
    window.addEventListener('keydown', handleKeydown);
  } else {
    window.removeEventListener('keydown', handleKeydown);
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <Teleport to="body">
    <Transition name="privacy-modal">
      <div
        v-if="isOpen"
        class="privacy-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-modal-title"
        aria-describedby="privacy-modal-desc"
      >
        <div class="privacy-modal__backdrop" @click="dismissApplyPrivacyDisclosure" @keydown.esc="dismissApplyPrivacyDisclosure"></div>

        <div class="privacy-modal__card">
          <button
            type="button"
            class="privacy-modal__close"
            :aria-label="t('common.close')"
            @click="dismissApplyPrivacyDisclosure"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>

          <div class="privacy-modal__icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10" />
              <path d="M12 8v4" />
              <path d="M12 16h.01" />
            </svg>
          </div>

          <h2 id="privacy-modal-title" class="privacy-modal__title">
            {{ t('privacyModal.title') }}
          </h2>

          <p id="privacy-modal-desc" class="privacy-modal__desc">
            {{ t('privacyModal.lead') }}
            <strong class="privacy-modal__fields">{{ formattedFields }}</strong>
            {{ t('privacyModal.middle') }}
            <strong>{{ companyName ? t('privacyModal.companySuffix', { company: companyName }) : t('privacyModal.appliedCompany') }}</strong>
            {{ t('privacyModal.tail') }}
          </p>

          <p class="privacy-modal__note">
            {{ t('privacyModal.note') }}
          </p>

          <div class="privacy-modal__actions">
            <button
              type="button"
              class="btn btn--ghost"
              @click="dismissApplyPrivacyDisclosure"
            >
              {{ t('common.cancel') }}
            </button>
            <button
              type="button"
              class="btn btn--primary"
              @click="acceptApplyPrivacyDisclosure"
            >
              {{ t('privacyModal.confirm') }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.privacy-modal {
  position: fixed;
  inset: 0;
  z-index: 2100;
  display: grid;
  place-items: center;
  padding: 20px;
  overscroll-behavior: contain;
}

.privacy-modal__backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.48);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

:global(html.dark) .privacy-modal__backdrop {
  background: rgba(2, 6, 23, 0.72);
}

.privacy-modal__card {
  position: relative;
  width: min(440px, 100%);
  padding: 30px 26px 24px;
  border-radius: var(--radius-xl);
  background: var(--surface-elevated);
  border: 1px solid var(--line-strong);
  box-shadow: var(--shadow-lg), 0 0 0 1px rgba(37, 99, 235, 0.06);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  will-change: transform, opacity;
}

:global(html.dark) .privacy-modal__card {
  box-shadow: var(--shadow-lg), inset 0 1px 0 rgba(255, 255, 255, 0.06);
}

.privacy-modal__close {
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
  .privacy-modal__close:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
}

.privacy-modal__close:active {
  transform: scale(0.94);
}

.privacy-modal__icon {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  background: var(--danger-soft);
  color: var(--danger);
  display: inline-grid;
  place-items: center;
  margin-bottom: 14px;
}

.privacy-modal__title {
  margin: 0 0 10px;
  font-size: 1.12rem;
  font-weight: 700;
  color: var(--ink);
}

.privacy-modal__desc {
  margin: 0 0 10px;
  font-size: 0.92rem;
  line-height: 1.55;
  color: var(--ink-2);
}

.privacy-modal__fields {
  color: var(--danger);
  font-weight: 700;
}

.privacy-modal__note {
  margin: 0 0 20px;
  font-size: 0.8rem;
  line-height: 1.45;
  color: var(--muted);
}

.privacy-modal__actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: 100%;
}

.privacy-modal__actions .btn {
  flex: 1;
}

.privacy-modal-enter-active,
.privacy-modal-leave-active {
  transition: opacity 240ms var(--ease);
}

.privacy-modal-enter-active .privacy-modal__backdrop,
.privacy-modal-leave-active .privacy-modal__backdrop {
  transition: opacity 240ms var(--ease);
}

.privacy-modal-enter-active .privacy-modal__card {
  transition:
    transform 320ms cubic-bezier(0.34, 1.38, 0.64, 1),
    opacity 220ms var(--ease);
}

.privacy-modal-leave-active .privacy-modal__card {
  transition:
    transform 190ms cubic-bezier(0.4, 0, 1, 1),
    opacity 170ms ease;
}

.privacy-modal-enter-from,
.privacy-modal-leave-to {
  opacity: 0;
}

.privacy-modal-enter-from .privacy-modal__backdrop,
.privacy-modal-leave-to .privacy-modal__backdrop {
  opacity: 0;
}

.privacy-modal-enter-from .privacy-modal__card {
  opacity: 0;
  transform: scale(0.9) translateY(12px);
}

.privacy-modal-leave-to .privacy-modal__card {
  opacity: 0;
  transform: scale(0.94) translateY(8px);
}

@media (max-width: 440px) {
  .privacy-modal__card {
    padding: 26px 18px 22px;
  }
}
</style>
