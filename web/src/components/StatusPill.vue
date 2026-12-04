<script setup>
import { computed } from 'vue';

const props = defineProps({
  status: { type: String, default: '' },
  label: { type: String, default: '' },
  tone: { type: String, default: '' }
});

const labels = {
  applied: 'Başvuruldu',
  shortlisted: 'Kısa liste',
  interview: 'Mülakat',
  rejected: 'Reddedildi',
  withdrawn: 'Geri çekildi',
  open: 'Açık',
  closed: 'Kapalı',
  jooble: 'Jooble',
  lever: 'Şirket kariyeri',
  internal: 'Kurum içi',
  active: 'Aktif',
  passive: 'Pasif'
};

const tones = {
  applied: 'muted',
  shortlisted: 'success',
  interview: 'warning',
  rejected: 'danger',
  withdrawn: 'muted',
  open: 'success',
  closed: 'muted',
  jooble: 'info',
  lever: 'success',
  internal: 'muted',
  active: 'success',
  passive: 'muted'
};

const text = computed(() => props.label || labels[props.status] || props.status);
const tone = computed(() => props.tone || tones[props.status] || 'muted');
</script>

<template>
  <span class="pill" :class="`pill--${tone}`">{{ text }}</span>
</template>
