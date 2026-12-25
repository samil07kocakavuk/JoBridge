<script setup>
import { computed } from 'vue';
import { useLocale } from '../composables/useLocale';

const { t } = useLocale();

const props = defineProps({
  status: { type: String, default: '' },
  label: { type: String, default: '' },
  tone: { type: String, default: '' }
});

const KNOWN_STATUSES = new Set([
  'applied',
  'reviewing',
  'shortlisted',
  'interview',
  'rejected',
  'withdrawn',
  'open',
  'closed',
  'jooble',
  'lever',
  'internal',
  'active',
  'passive'
]);

const tones = {
  applied: 'muted',
  reviewing: 'info',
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

const text = computed(() => {
  if (props.label) return props.label;
  return KNOWN_STATUSES.has(props.status) ? t(`status.${props.status}`) : props.status;
});
const tone = computed(() => props.tone || tones[props.status] || 'muted');
</script>

<template>
  <span class="pill" :class="`pill--${tone}`">{{ text }}</span>
</template>
