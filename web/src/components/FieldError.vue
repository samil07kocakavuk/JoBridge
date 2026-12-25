<template>
  <Transition name="field-error-fade">
    <p v-if="message" :id="id || undefined" class="field__error" role="alert">
      <svg
        width="13"
        height="13"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="8" x2="12" y2="12" />
        <line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
      <span>{{ message }}</span>
    </p>
  </Transition>
</template>

<script setup>
defineProps({
  message: { type: String, default: '' },
  id: { type: String, default: '' }
});
</script>
