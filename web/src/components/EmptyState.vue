<script setup>
defineProps({
  index: { type: String, default: '' },
  title: { type: String, required: true },
  text: { type: String, default: '' }
});
</script>

<template>
  <div class="empty">
    <div class="empty__icon" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="4" width="18" height="16" rx="3" />
        <path d="M3 10h18" />
      </svg>
    </div>
    <h2>{{ title }}</h2>
    <p v-if="text">{{ text }}</p>
    <div v-if="$slots.default" class="empty__actions">
      <slot></slot>
    </div>
  </div>
</template>
