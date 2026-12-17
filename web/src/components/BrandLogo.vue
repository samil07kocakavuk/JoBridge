<script setup>
defineProps({
  subtitle: { type: String, default: 'Yetenek ve Kariyer Köprüsü' },
  to: { type: [String, Object], default: '/' },
  bare: { type: Boolean, default: true },
  iconOnly: { type: Boolean, default: false }
});
</script>

<template>
  <router-link :to="to" class="brand" :class="{ 'brand--icon-only': iconOnly }" aria-label="JoBridge ana sayfa">
    <span class="brand__logo" aria-hidden="true">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
        <path
          d="M4 16C4 11.5817 7.58172 8 12 8C16.4183 8 20 11.5817 20 16"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
        />
        <path
          d="M7.5 16C7.5 13.5147 9.51472 11.5 12 11.5C14.4853 11.5 16.5 13.5147 16.5 16"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          opacity="0.72"
        />
        <circle cx="4" cy="17.5" r="2" fill="currentColor" />
        <circle cx="20" cy="17.5" r="2" fill="currentColor" />
      </svg>
    </span>
    <span v-if="!iconOnly" class="brand__text">
      <span class="brand__word">Jo<em>Bridge</em></span>
      <span v-if="subtitle" class="brand__sub">{{ subtitle }}</span>
    </span>
  </router-link>
</template>
