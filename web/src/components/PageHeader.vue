<script setup>
defineProps({
  eyebrow: { type: String, default: '' },
  title: { type: String, default: '' },
  lead: { type: String, default: '' }
});
</script>

<template>
  <header class="page-head">
    <div class="page-head__copy">
      <p v-if="eyebrow" class="eyebrow">{{ eyebrow }}</p>
      <slot name="title">
        <h1>{{ title }}</h1>
      </slot>
      <p v-if="lead" class="lede">{{ lead }}</p>
      <slot name="meta"></slot>
    </div>
    <div v-if="$slots.actions" class="page-head__actions">
      <slot name="actions"></slot>
    </div>
  </header>
</template>
