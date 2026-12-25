<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps({
  modelValue: { type: String, default: '' },
  length: { type: Number, default: 6 },
  disabled: { type: Boolean, default: false },
  hasError: { type: Boolean, default: false },
  isSuccess: { type: Boolean, default: false },
  ariaLabel: { type: String, default: '6 haneli doğrulama kodu' },
  align: { type: String, default: 'center' },
  staggerReveal: { type: Boolean, default: false },
  tabIndex: { type: Number, default: 0 }
});

const emit = defineEmits(['update:modelValue', 'complete']);

const digits = ref(Array.from({ length: props.length }, () => ''));
const inputRefs = ref([]);
const shaking = ref(false);
let shakeTimer = null;

const code = computed(() => digits.value.join(''));
const isComplete = computed(
  () => code.value.length === props.length && new RegExp(`^\\d{${props.length}}$`).test(code.value)
);

function normalizeToArray(value) {
  const clean = String(value || '').replace(/\D/g, '').slice(0, props.length);
  return Array.from({ length: props.length }, (_, idx) => clean[idx] || '');
}

function setInputRef(index, el) {
  if (el) {
    inputRefs.value[index] = el;
  }
}

function syncDomValues() {
  for (let i = 0; i < props.length; i += 1) {
    const el = inputRefs.value[i];
    if (el && el.value !== digits.value[i]) {
      el.value = digits.value[i];
    }
  }
}

function focus(index = 0) {
  const clamped = Math.max(0, Math.min(props.length - 1, index));
  nextTick(() => {
    const el = inputRefs.value[clamped];
    if (el && !el.disabled) {
      el.focus();
      el.select?.();
    }
  });
}

function focusFirstEmpty() {
  const idx = digits.value.findIndex((d) => !d);
  focus(idx >= 0 ? idx : props.length - 1);
}

function triggerShake() {
  shaking.value = false;
  if (shakeTimer) window.clearTimeout(shakeTimer);
  window.requestAnimationFrame(() => {
    shaking.value = true;
    shakeTimer = window.setTimeout(() => {
      shaking.value = false;
    }, 440);
  });
}

function commitDigits(next) {
  digits.value = next;
  syncDomValues();
  const nextCode = next.join('');
  emit('update:modelValue', nextCode);
  if (nextCode.length === props.length && /^\d+$/.test(nextCode)) {
    emit('complete', nextCode);
  }
}

function reset() {
  digits.value = Array.from({ length: props.length }, () => '');
  nextTick(syncDomValues);
  if (props.modelValue) {
    emit('update:modelValue', '');
  }
}

function applyChunk(startIndex, rawDigits) {
  const clean = String(rawDigits || '').replace(/\D/g, '');
  if (!clean) return;

  // Full-code paste or autofill always populates from the first box.
  const start = clean.length >= props.length ? 0 : startIndex;
  const next = [...digits.value];
  let lastWritten = start;

  for (let offset = 0; offset < clean.length && start + offset < props.length; offset += 1) {
    next[start + offset] = clean[offset];
    lastWritten = start + offset;
  }

  commitDigits(next);

  const nextCode = next.join('');
  if (nextCode.length === props.length && /^\d+$/.test(nextCode)) {
    focus(props.length - 1);
  } else {
    focus(Math.min(props.length - 1, lastWritten + 1));
  }
}

function handleInput(index, event) {
  const raw = String(event?.target?.value ?? '');
  const clean = raw.replace(/\D/g, '');

  if (!clean) {
    const next = [...digits.value];
    next[index] = '';
    if (event?.target) event.target.value = '';
    commitDigits(next);
    return;
  }

  if (clean.length === 1) {
    const next = [...digits.value];
    next[index] = clean;
    if (event?.target) event.target.value = clean;
    commitDigits(next);
    if (!isComplete.value && index < props.length - 1) {
      focus(index + 1);
    }
    return;
  }

  // Detect typing a new digit into a box that already held one digit.
  const prev = digits.value[index];
  if (prev && clean.length === 2) {
    const replacement = clean.startsWith(prev)
      ? clean.slice(1)
      : clean.endsWith(prev)
        ? clean.slice(0, 1)
        : '';
    if (replacement) {
      const next = [...digits.value];
      next[index] = replacement;
      if (event?.target) event.target.value = replacement;
      commitDigits(next);
      if (!isComplete.value && index < props.length - 1) {
        focus(index + 1);
      }
      return;
    }
  }

  applyChunk(index, clean);
}

function handlePaste(index, event) {
  const text = event?.clipboardData?.getData('text') || '';
  const clean = text.replace(/\D/g, '');
  event.preventDefault();
  if (!clean) return;
  applyChunk(index, clean);
}

function handleKeydown(index, event) {
  const key = event.key;

  if (key === 'Backspace') {
    event.preventDefault();
    const next = [...digits.value];
    if (next[index]) {
      next[index] = '';
      commitDigits(next);
    } else if (index > 0) {
      next[index - 1] = '';
      commitDigits(next);
      focus(index - 1);
    }
    return;
  }

  if (key === 'Delete') {
    event.preventDefault();
    if (digits.value[index]) {
      const next = [...digits.value];
      next[index] = '';
      commitDigits(next);
    }
    return;
  }

  if (key === 'ArrowLeft') {
    event.preventDefault();
    if (index > 0) focus(index - 1);
    return;
  }

  if (key === 'ArrowRight') {
    event.preventDefault();
    if (index < props.length - 1) focus(index + 1);
    return;
  }

  if (key === 'Home') {
    event.preventDefault();
    focus(0);
    return;
  }

  if (key === 'End') {
    event.preventDefault();
    focus(props.length - 1);
    return;
  }

  if (key === 'Enter' && isComplete.value) {
    emit('complete', code.value);
    return;
  }

  if (
    key.length === 1 &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !/^\d$/.test(key)
  ) {
    event.preventDefault();
  }
}

function handleFocus(event) {
  event?.target?.select?.();
}

watch(
  () => props.modelValue,
  (nextValue) => {
    const clean = String(nextValue || '').replace(/\D/g, '').slice(0, props.length);
    if (clean === digits.value.join('')) return;
    digits.value = normalizeToArray(clean);
    nextTick(syncDomValues);
  },
  { immediate: true }
);

watch(
  () => props.length,
  (nextLength) => {
    digits.value = normalizeToArray(props.modelValue);
    inputRefs.value = inputRefs.value.slice(0, nextLength);
    nextTick(syncDomValues);
  }
);

onBeforeUnmount(() => {
  if (shakeTimer) window.clearTimeout(shakeTimer);
});

defineExpose({
  focus,
  focusFirstEmpty,
  reset,
  triggerShake
});
</script>

<template>
  <div
    class="otp-grid"
    :class="{
      'is-start': align === 'start',
      'is-shaking': shaking,
      'is-error': hasError,
      'is-success': isSuccess,
      'is-staggered': staggerReveal
    }"
    role="group"
    :aria-label="ariaLabel"
  >
    <input
      v-for="(digit, index) in digits"
      :key="index"
      :ref="(el) => setInputRef(index, el)"
      type="text"
      inputmode="numeric"
      pattern="[0-9]*"
      :autocomplete="index === 0 ? 'one-time-code' : 'off'"
      :aria-label="`Doğrulama kodu ${index + 1}. hane`"
      :tabindex="tabIndex"
      :disabled="disabled"
      :value="digit"
      class="otp-box"
      :class="{ 'is-filled': Boolean(digit) }"
      @input="handleInput(index, $event)"
      @paste="handlePaste(index, $event)"
      @keydown="handleKeydown(index, $event)"
      @focus="handleFocus($event)"
    />
  </div>
</template>

<style scoped>
.otp-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 46px));
  gap: 8px;
  justify-content: center;
  padding: 5px 4px;
  max-width: 100%;
}

.otp-grid.is-start {
  justify-content: flex-start;
}

.otp-box {
  width: 100%;
  height: 52px;
  padding: 0;
  border-radius: 12px;
  border: 1.5px solid var(--line-strong);
  background: var(--surface);
  color: var(--ink);
  font-family: var(--mono);
  font-size: 1.28rem;
  font-weight: 700;
  line-height: 1;
  text-align: center;
  caret-color: var(--accent);
  transition:
    border-color 160ms var(--ease),
    box-shadow 160ms var(--ease),
    background-color 160ms var(--ease),
    transform 160ms cubic-bezier(0.34, 1.56, 0.64, 1),
    opacity 260ms var(--ease);
}

.otp-grid.is-staggered .otp-box {
  animation: otpRevealStagger 340ms cubic-bezier(0.22, 1, 0.36, 1) backwards;
}

.otp-grid.is-staggered .otp-box:nth-child(1) { animation-delay: 40ms; }
.otp-grid.is-staggered .otp-box:nth-child(2) { animation-delay: 70ms; }
.otp-grid.is-staggered .otp-box:nth-child(3) { animation-delay: 100ms; }
.otp-grid.is-staggered .otp-box:nth-child(4) { animation-delay: 130ms; }
.otp-grid.is-staggered .otp-box:nth-child(5) { animation-delay: 160ms; }
.otp-grid.is-staggered .otp-box:nth-child(6) { animation-delay: 190ms; }

@media (hover: hover) {
  .otp-box:hover:not(:disabled) {
    border-color: var(--muted);
  }
}

.otp-box:focus {
  outline: none;
  border-color: var(--accent);
  background: var(--surface);
  box-shadow: 0 0 0 3.5px var(--accent-soft);
  transform: translateY(-1px);
}

.otp-box.is-filled {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line-strong));
  background: color-mix(in srgb, var(--accent-soft) 45%, var(--surface));
}

.otp-grid.is-error .otp-box {
  border-color: var(--danger);
  background: var(--danger-soft);
}

.otp-grid.is-error .otp-box:focus {
  box-shadow: 0 0 0 3.5px var(--danger-soft);
}

.otp-grid.is-success .otp-box {
  border-color: var(--success);
  background: var(--success-soft);
  color: var(--success);
}

.otp-grid.is-shaking {
  animation: otpShake 420ms cubic-bezier(0.36, 0.07, 0.19, 0.97);
}

@keyframes otpRevealStagger {
  from {
    opacity: 0;
    transform: translateY(-8px) scale(0.92);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes otpShake {
  0%, 100% { transform: translateX(0); }
  18% { transform: translateX(-7px); }
  36% { transform: translateX(7px); }
  54% { transform: translateX(-5px); }
  72% { transform: translateX(4px); }
  90% { transform: translateX(-2px); }
}

@media (max-width: 440px) {
  .otp-grid {
    grid-template-columns: repeat(6, minmax(0, 42px));
    gap: 6px;
  }

  .otp-box {
    height: 46px;
    font-size: 1.15rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .otp-box,
  .otp-grid.is-staggered .otp-box,
  .otp-grid.is-shaking {
    transition-duration: 0.01ms !important;
    animation: none !important;
  }
}
</style>
