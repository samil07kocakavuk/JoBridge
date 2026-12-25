<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps({
  score: { type: Number, default: 0 },
  components: { type: Object, default: null },
  tone: { type: String, default: 'accent' }
});

const partLabels = {
  skills: 'Yetkinlik',
  text: 'Metin',
  experience: 'Deneyim'
};

const safeScore = computed(() => Math.max(0, Math.min(100, Number(props.score) || 0)));
const displayScore = ref(safeScore.value);
let tweenFrame = null;

watch(safeScore, (target) => {
  if (tweenFrame) cancelAnimationFrame(tweenFrame);
  const start = displayScore.value;
  if (start === target || typeof requestAnimationFrame !== 'function') {
    displayScore.value = target;
    return;
  }
  const duration = 260;
  const startedAt = performance.now();
  const step = (now) => {
    const elapsed = Math.min(1, (now - startedAt) / duration);
    const eased = 1 - Math.pow(1 - elapsed, 3);
    displayScore.value = Math.round(start + (target - start) * eased);
    if (elapsed < 1) {
      tweenFrame = requestAnimationFrame(step);
    } else {
      displayScore.value = target;
      tweenFrame = null;
    }
  };
  tweenFrame = requestAnimationFrame(step);
});

onBeforeUnmount(() => {
  if (tweenFrame) cancelAnimationFrame(tweenFrame);
});

const filled = computed(() => Math.round(safeScore.value / 10));
const segments = computed(() => Array.from({ length: 10 }, (_, index) => index < filled.value));
const partOrder = ['skills', 'text', 'experience'];
const parts = computed(() =>
  props.components
    ? partOrder
        .filter((key) => Object.prototype.hasOwnProperty.call(props.components, key))
        .map((key) => ({
          key,
          label: partLabels[key] ?? key,
          value: props.components[key]
        }))
    : []
);

const { t } = useLocale();
</script>

<template>
  <div class="score" :class="tone === 'olive' ? 'score--olive' : ''">
    <div
      class="score__line"
      role="progressbar"
      :aria-valuenow="safeScore"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-label="t('ui.uyum_skoru_ugsp')"
    >
      <span class="score__value">{{ displayScore }}</span>
      <span class="score__denom">/ 100</span>
    </div>
    <div class="score__bar" aria-hidden="true">
      <span v-for="(on, index) in segments" :key="index" class="score__seg" :class="{ 'is-on': on }"></span>
    </div>
    <div v-if="parts.length" class="score__parts">
      <div v-for="part in parts" :key="part.key" class="score__part">
        <span>{{ part.label }}</span>
        <b>{{ part.value }}</b>
      </div>
    </div>
  </div>
</template>
