<script setup>
import { computed } from 'vue';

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
</script>

<template>
  <div class="score" :class="tone === 'olive' ? 'score--olive' : ''">
    <div
      class="score__line"
      role="progressbar"
      :aria-valuenow="safeScore"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-label="Uyum skoru"
    >
      <span class="score__value">{{ safeScore }}</span>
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
