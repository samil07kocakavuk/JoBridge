<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { resendVerificationEmail, verifyEmail } from '../api';
import { useAuthStore } from '../stores/auth';
import { useLocale } from '../composables/useLocale';
import OtpCodeInput from './OtpCodeInput.vue';

const { t } = useLocale();

const props = defineProps({
  variant: { type: String, default: 'modal' },
  active: { type: Boolean, default: true },
  actionLabel: { type: String, default: '' },
  autoSend: { type: Boolean, default: false }
});

const emit = defineEmits(['verified', 'busy-change']);

const auth = useAuthStore();

const code = ref('');
const codeSent = ref(false);
const sending = ref(false);
const verifying = ref(false);
const verifiedSuccess = ref(false);
const cooldown = ref(0);
const errorMessage = ref('');
const infoMessage = ref('');

const otpRef = ref(null);
const primaryBtnRef = ref(null);

let cooldownTimer = null;
let lastAutoSubmittedCode = '';

const DEFAULT_INFO_TEXT = computed(() => t('verify.sentInfo'));

const isModal = computed(() => props.variant === 'modal');
const userEmail = computed(() => auth.user?.email || '');
const visibleActionLabel = computed(() => (props.autoSend ? '' : String(props.actionLabel || '').trim()));
const isCodeComplete = computed(() => /^\d{6}$/.test(code.value));

function extractCooldownSeconds(error, fallback = 60) {
  const detailsRetry = Number(error?.payload?.error?.details?.retryAfterSeconds);
  if (Number.isFinite(detailsRetry) && detailsRetry > 0) {
    return Math.ceil(detailsRetry);
  }
  const message = String(error?.message || '');
  const match = message.match(/(\d+)\s*saniye/i);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallback;
}

function clearTimers() {
  if (cooldownTimer) {
    window.clearInterval(cooldownTimer);
    cooldownTimer = null;
  }
}

function startCooldown(seconds = 60) {
  cooldown.value = Math.max(0, Math.ceil(Number(seconds) || 0));
  if (cooldownTimer) window.clearInterval(cooldownTimer);
  if (!cooldown.value) return;
  cooldownTimer = window.setInterval(() => {
    cooldown.value = Math.max(0, cooldown.value - 1);
    if (!cooldown.value && cooldownTimer) {
      window.clearInterval(cooldownTimer);
      cooldownTimer = null;
    }
  }, 1000);
}

function reset() {
  clearTimers();
  code.value = '';
  codeSent.value = false;
  sending.value = false;
  verifying.value = false;
  verifiedSuccess.value = false;
  cooldown.value = 0;
  errorMessage.value = '';
  infoMessage.value = '';
  lastAutoSubmittedCode = '';
  otpRef.value?.reset?.();
}

function focusInitial() {
  nextTick(() => {
    if (props.autoSend || codeSent.value) {
      otpRef.value?.focusFirstEmpty?.();
      return;
    }
    primaryBtnRef.value?.focus?.();
  });
}

async function finishAsVerified(fallbackUser = null) {
  verifiedSuccess.value = true;
  errorMessage.value = '';
  try {
    await auth.refreshMe();
  } catch {
    if (fallbackUser && auth.user) {
      auth.user = { ...auth.user, ...fallbackUser, emailVerified: true };
    }
  }
  ElMessage.success(t('verify.verifiedSuccess'));
  emit('verified');
}

async function handleSendCode(options = {}) {
  const isAuto = Boolean(options?.auto);
  if (sending.value || verifying.value || verifiedSuccess.value) return;
  if (codeSent.value && cooldown.value > 0) return;

  errorMessage.value = '';
  if (isAuto) {
    infoMessage.value = 'Doğrulama kodu e-postana gönderiliyor…';
  }
  sending.value = true;
  try {
    const result = await resendVerificationEmail();
    if (result?.alreadyVerified) {
      await finishAsVerified();
      return;
    }
    const wasManualSent = !isAuto && codeSent.value;
    codeSent.value = true;
    infoMessage.value = DEFAULT_INFO_TEXT;
    startCooldown(Number(result?.cooldownSeconds) || 60);

    if (wasManualSent) {
      ElMessage.success('Yeni doğrulama kodu gönderildi');
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    window.setTimeout(() => {
      if (props.active && !verifiedSuccess.value && !code.value) {
        otpRef.value?.focus?.(0);
      }
    }, prefersReduced ? 0 : 150);
  } catch (error) {
    if (error?.code === 'MAIL_RESEND_COOLDOWN' || error?.status === 429) {
      const remaining = extractCooldownSeconds(error, 60);
      codeSent.value = true;
      infoMessage.value =
        'Az önce doğrulama kodu gönderildi · Gelen kutunda göremiyorsan spam/gereksiz klasörünü kontrol et.';
      startCooldown(remaining);
      if (!code.value) otpRef.value?.focus?.(0);
    } else {
      if (isAuto) infoMessage.value = '';
      errorMessage.value = error?.message || 'Doğrulama kodu gönderilemedi';
    }
  } finally {
    sending.value = false;
  }
}

async function submitVerification(overrideCode = null) {
  if (verifying.value || verifiedSuccess.value) return;
  const targetCode = typeof overrideCode === 'string' ? overrideCode : code.value;
  if (!/^\d{6}$/.test(targetCode)) {
    errorMessage.value = '6 haneli doğrulama kodunu eksiksiz gir';
    otpRef.value?.triggerShake?.();
    otpRef.value?.focusFirstEmpty?.();
    return;
  }

  verifying.value = true;
  errorMessage.value = '';
  try {
    const result = await verifyEmail(targetCode);
    await finishAsVerified(result?.user || null);
  } catch (error) {
    errorMessage.value = error?.message || 'Doğrulama kodu hatalı';
    otpRef.value?.triggerShake?.();
    otpRef.value?.focus?.(5);
  } finally {
    verifying.value = false;
  }
}

function handleCodeComplete(fullCode) {
  if (verifying.value || verifiedSuccess.value) return;
  if (fullCode === lastAutoSubmittedCode) return;
  lastAutoSubmittedCode = fullCode;
  void submitVerification(fullCode);
}

watch(code, () => {
  if (errorMessage.value) errorMessage.value = '';
  lastAutoSubmittedCode = '';
});

watch(verifying, (busy) => {
  emit('busy-change', busy);
});

watch(
  () => props.active,
  (isActive) => {
    if (isActive) {
      reset();
      if (props.autoSend) {
        codeSent.value = true;
        void handleSendCode({ auto: true });
        nextTick(() => otpRef.value?.focus?.(0));
      } else if (isModal.value) {
        focusInitial();
      }
    } else {
      clearTimers();
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  clearTimers();
});

defineExpose({
  focusInitial,
  reset
});
</script>

<template>
  <div class="verify-flow" :class="isModal ? 'verify-flow--modal' : 'verify-flow--card'">
    <template v-if="isModal">
      <div class="verify-flow__badge" :class="{ 'is-verified': verifiedSuccess }" aria-hidden="true">
        <Transition name="verify-icon" mode="out-in">
          <svg
            v-if="verifiedSuccess"
            key="check"
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M20 6 9 17l-5-5" />
          </svg>
          <svg
            v-else
            key="mail"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <rect x="2" y="4" width="20" height="16" rx="3" />
            <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
          </svg>
        </Transition>
      </div>

      <h2 id="verify-modal-title" class="verify-flow__title">{{ t('verify.modalTitle') }}</h2>

      <p id="verify-modal-desc" class="verify-flow__desc">
        <template v-if="props.autoSend">
          {{ sending ? t('verify.sendingDesc') : (errorMessage && !infoMessage ? t('verify.sendFailed') : t('verify.enterSentCode')) }}
        </template>
        <template v-else>
          {{ t('verify.actionRequired') }}
        </template>
      </p>

      <div v-if="userEmail || visibleActionLabel" class="verify-flow__meta">
        <span v-if="visibleActionLabel" class="verify-flow__context">{{ visibleActionLabel }}</span>
        <span v-if="userEmail" class="verify-flow__email">{{ userEmail }}</span>
      </div>
    </template>

    <p v-else class="muted small verify-flow__card-lead">
      {{ t('verify.cardLead') }}
    </p>

    <div
      class="verify-flow__otp-collapse"
      :class="{ 'is-open': codeSent }"
      :aria-hidden="!codeSent"
    >
      <div class="verify-flow__otp-inner">
        <OtpCodeInput
          ref="otpRef"
          v-model="code"
          :disabled="!codeSent || verifying || verifiedSuccess"
          :has-error="Boolean(errorMessage)"
          :is-success="verifiedSuccess"
          :stagger-reveal="codeSent"
          :tab-index="codeSent ? 0 : -1"
          :align="isModal ? 'center' : 'start'"
          @complete="handleCodeComplete"
        />

        <Transition name="verify-note">
          <p v-if="codeSent && infoMessage" class="verify-flow__info">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4" />
              <path d="M12 8h.01" />
            </svg>
            <span>{{ infoMessage }}</span>
          </p>
        </Transition>

        <Transition name="verify-note">
          <p v-if="errorMessage && codeSent" class="verify-flow__error" role="alert">
            {{ errorMessage }}
          </p>
        </Transition>

        <button
          type="button"
          class="verify-flow__verify-btn"
          :class="{ 'is-ready': isCodeComplete, 'is-success': verifiedSuccess }"
          :tabindex="codeSent ? 0 : -1"
          :disabled="!codeSent || !isCodeComplete || verifying || verifiedSuccess"
          @click="submitVerification()"
        >
          <span v-if="verifying" class="verify-spinner" aria-hidden="true"></span>
          <span>
            {{
              verifiedSuccess
                ? t('verify.verifiedBadge')
                : verifying
                  ? t('verify.verifyingBtn')
                  : t('verify.verifyBtn')
            }}
          </span>
        </button>
      </div>
    </div>

    <Transition name="verify-note">
      <p v-if="errorMessage && !codeSent" class="verify-flow__error verify-flow__error--top" role="alert">
        {{ errorMessage }}
      </p>
    </Transition>

    <button
      ref="primaryBtnRef"
      type="button"
      class="verify-flow__send-btn"
      :class="{
        'is-resend': codeSent,
        'is-cooling': codeSent && cooldown > 0
      }"
      :disabled="sending || verifying || verifiedSuccess || (codeSent && cooldown > 0)"
      @click="handleSendCode"
    >
      <Transition name="verify-label" mode="out-in">
        <span v-if="!codeSent" key="send" class="verify-flow__send-content">
          <span v-if="sending" class="verify-spinner verify-spinner--light" aria-hidden="true"></span>
          <span>{{ sending ? t('verify.sendingBtn') : t('verify.sendBtn') }}</span>
        </span>
        <span v-else key="resend" class="verify-flow__send-content">
          <span v-if="sending" class="verify-spinner" aria-hidden="true"></span>
          <span v-if="sending">{{ t('verify.sendingBtn') }}</span>
          <span v-else-if="cooldown > 0">{{ t('verify.resendCooldown', { s: cooldown }) }}</span>
          <span v-else>{{ t('verify.resendBtn') }}</span>
        </span>
      </Transition>
    </button>
  </div>
</template>

<style scoped>
.verify-flow {
  width: 100%;
  display: flex;
  flex-direction: column;
}

.verify-flow--modal {
  align-items: center;
  text-align: center;
}

.verify-flow--card {
  max-width: 340px;
  align-items: flex-start;
  text-align: left;
}

.verify-flow__card-lead {
  margin: 0;
}

.verify-flow__badge {
  width: 54px;
  height: 54px;
  border-radius: 16px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  color: var(--accent);
  display: grid;
  place-items: center;
  margin-bottom: 16px;
  transition:
    background-color 260ms var(--ease),
    border-color 260ms var(--ease),
    color 260ms var(--ease),
    transform 300ms cubic-bezier(0.34, 1.56, 0.64, 1);
}

.verify-flow__badge.is-verified {
  background: var(--success-soft);
  border-color: color-mix(in srgb, var(--success) 35%, transparent);
  color: var(--success);
  transform: scale(1.06);
}

.verify-flow__title {
  margin: 0;
  font-family: var(--display);
  font-size: 1.32rem;
  font-weight: 700;
  letter-spacing: -0.025em;
  color: var(--ink);
}

.verify-flow__desc {
  margin: 8px 0 0;
  max-width: 40ch;
  font-size: 0.92rem;
  line-height: 1.55;
  color: var(--muted);
}

.verify-flow__meta {
  margin-top: 12px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.verify-flow__context {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  color: var(--accent);
  font-size: 0.76rem;
  font-weight: 600;
}

.verify-flow__email {
  display: inline-flex;
  align-items: center;
  padding: 4px 11px;
  border-radius: var(--radius-pill);
  background: var(--surface-2);
  border: 1px solid var(--line);
  color: var(--ink-2);
  font-size: 0.8rem;
  font-weight: 600;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Smooth top-to-bottom reveal for OTP block */
.verify-flow__otp-collapse {
  width: 100%;
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transform: translateY(-8px);
  pointer-events: none;
  margin-top: 0;
  transition:
    grid-template-rows 420ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 320ms cubic-bezier(0.22, 1, 0.36, 1) 50ms,
    transform 420ms cubic-bezier(0.22, 1, 0.36, 1),
    margin-top 420ms cubic-bezier(0.22, 1, 0.36, 1);
}

.verify-flow__otp-collapse.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
  transform: translateY(0);
  pointer-events: auto;
  margin-top: 20px;
}

.verify-flow__otp-inner {
  overflow: hidden;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 2px 0;
}

.verify-flow--modal .verify-flow__otp-inner {
  align-items: center;
}

.verify-flow--card .verify-flow__otp-inner {
  align-items: flex-start;
}

.verify-flow__info {
  margin: 12px 0 0;
  display: inline-flex;
  align-items: flex-start;
  gap: 6px;
  max-width: 36ch;
  font-size: 0.78rem;
  line-height: 1.45;
  color: var(--muted);
}

.verify-flow--modal .verify-flow__info {
  justify-content: center;
}

.verify-flow__info svg {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--accent);
}

.verify-flow__error {
  margin: 10px 0 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--danger);
}

.verify-flow__error--top {
  margin-top: 14px;
}

.verify-flow__verify-btn {
  margin-top: 16px;
  width: 100%;
  height: 44px;
  border-radius: var(--radius-control);
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--muted);
  font-size: 0.92rem;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  cursor: not-allowed;
  transition:
    background-color 200ms var(--ease),
    border-color 200ms var(--ease),
    color 200ms var(--ease),
    box-shadow 200ms var(--ease),
    transform 120ms var(--ease);
}

.verify-flow__verify-btn.is-ready {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--accent-ink);
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(37, 99, 235, 0.28);
}

@media (hover: hover) {
  .verify-flow__verify-btn.is-ready:hover:not(:disabled) {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
    box-shadow: 0 6px 18px rgba(37, 99, 235, 0.34);
  }
}

.verify-flow__verify-btn.is-ready:active:not(:disabled) {
  transform: scale(0.985);
}

.verify-flow__verify-btn.is-success {
  background: var(--success);
  border-color: var(--success);
  color: #ffffff;
  box-shadow: 0 4px 14px rgba(5, 150, 105, 0.28);
}

/* Primary Send button that slides down & morphs into Resend */
.verify-flow__send-btn {
  margin-top: 20px;
  width: 100%;
  height: 44px;
  padding: 0 16px;
  border-radius: var(--radius-control);
  border: 1px solid var(--accent);
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 0.92rem;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(37, 99, 235, 0.28);
  transition:
    margin-top 380ms cubic-bezier(0.22, 1, 0.36, 1),
    height 320ms cubic-bezier(0.22, 1, 0.36, 1),
    background-color 280ms var(--ease),
    border-color 280ms var(--ease),
    color 240ms var(--ease),
    box-shadow 280ms var(--ease),
    transform 120ms var(--ease);
}

@media (hover: hover) {
  .verify-flow__send-btn:not(.is-resend):hover:not(:disabled) {
    background: var(--accent-hover);
    border-color: var(--accent-hover);
    box-shadow: 0 6px 18px rgba(37, 99, 235, 0.34);
  }
}

.verify-flow__send-btn.is-resend {
  margin-top: 10px;
  height: 36px;
  border-color: transparent;
  background: transparent;
  color: var(--accent);
  font-size: 0.84rem;
  box-shadow: none;
}

.verify-flow--card .verify-flow__send-btn.is-resend {
  width: auto;
  padding: 0 10px;
  margin-left: -10px;
}

@media (hover: hover) {
  .verify-flow__send-btn.is-resend:hover:not(:disabled) {
    background: var(--accent-soft);
  }
}

.verify-flow__send-btn.is-resend.is-cooling {
  color: var(--muted);
  cursor: default;
}

.verify-flow__send-btn:disabled:not(.is-resend) {
  opacity: 0.72;
  cursor: wait;
}

.verify-flow__send-btn:active:not(:disabled) {
  transform: scale(0.985);
}

.verify-flow__send-content {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.verify-spinner {
  width: 15px;
  height: 15px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--accent) 25%, transparent);
  border-top-color: var(--accent);
  animation: verifySpin 650ms linear infinite;
}

.verify-spinner--light,
.verify-flow__verify-btn.is-ready .verify-spinner {
  border-color: rgba(255, 255, 255, 0.32);
  border-top-color: #ffffff;
}

.verify-label-enter-active,
.verify-label-leave-active {
  transition: opacity 160ms var(--ease), transform 180ms var(--ease);
}

.verify-label-enter-from {
  opacity: 0;
  transform: translateY(5px);
}

.verify-label-leave-to {
  opacity: 0;
  transform: translateY(-5px);
}

.verify-note-enter-active,
.verify-note-leave-active {
  transition: opacity 240ms var(--ease), transform 240ms var(--ease);
}

.verify-note-enter-from,
.verify-note-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.verify-icon-enter-active,
.verify-icon-leave-active {
  transition: opacity 160ms var(--ease), transform 200ms cubic-bezier(0.34, 1.56, 0.64, 1);
}

.verify-icon-enter-from,
.verify-icon-leave-to {
  opacity: 0;
  transform: scale(0.75);
}

@keyframes verifySpin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .verify-flow__otp-collapse,
  .verify-flow__send-btn,
  .verify-flow__verify-btn {
    transition-duration: 0.01ms !important;
  }
}
</style>
