<script setup>
const shown = defineModel({ type: Boolean, default: false });
</script>

<template>
  <button
    type="button"
    class="password-toggle"
    :class="{ 'is-shown': shown }"
    :aria-label="shown ? 'Şifreyi gizle' : 'Şifreyi göster'"
    :aria-pressed="shown"
    :title="shown ? 'Şifreyi gizle' : 'Şifreyi göster'"
    @mousedown.prevent
    @click="shown = !shown"
  >
    <Transition name="password-eye-swap" mode="out-in">
      <svg
        v-if="shown"
        key="open"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      <svg
        v-else
        key="closed"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M2 10.5c2.4 4.2 6.1 6.5 10 6.5s7.6-2.3 10-6.5" />
        <path d="M12 17v3" />
        <path d="M6.8 15.6 5.2 18.2" />
        <path d="M17.2 15.6 18.8 18.2" />
      </svg>
    </Transition>
  </button>
</template>
