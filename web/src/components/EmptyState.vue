<script setup>
defineProps({
  index: { type: String, default: '00' },
  title: { type: String, required: true },
  text: { type: String, default: '' }
});
</script>

<template>
  <div class="empty">
    <p class="empty__index">BOŞLUK {{ index }}</p>
    <h2>{{ title }}</h2>
    <p v-if="text">{{ text }}</p>
    <div v-if="$slots.default" class="empty__actions">
      <slot></slot>
    </div>
  </div>
</template>
