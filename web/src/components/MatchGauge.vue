<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps({
  score: { type: Number, default: 0 },
  jobId: { type: [String, Number], default: '' },
  loading: { type: Boolean, default: false },
  components: { type: Object, default: null }
});

const CX = 50;
const CY = 52.5;
const R = 44;
const START_DEG = -215;
const SWEEP_DEG = 250;
const ARC_LEN = 2 * Math.PI * R * (SWEEP_DEG / 360);

function polar(deg, radius = R) {
  const rad = (deg * Math.PI) / 180;
  return {
    x: CX + radius * Math.cos(rad),
    y: CY + radius * Math.sin(rad)
  };
}

const startPt = polar(START_DEG);
const endPt = polar(START_DEG + SWEEP_DEG);
const ARC_PATH = `M ${startPt.x.toFixed(3)} ${startPt.y.toFixed(3)} A ${R} ${R} 0 1 1 ${endPt.x.toFixed(3)} ${endPt.y.toFixed(3)}`;

const TICKS = Array.from({ length: 11 }, (_, i) => {
  const pct = i * 10;
  const deg = START_DEG + (pct / 100) * SWEEP_DEG;
  const inner = polar(deg, 34.2);
  const outer = polar(deg, i % 5 === 0 ? 37.8 : 36.6);
  return {
    pct,
    x1: inner.x.toFixed(2),
    y1: inner.y.toFixed(2),
    x2: outer.x.toFixed(2),
    y2: outer.y.toFixed(2),
    major: i % 5 === 0
  };
});

const safeTarget = computed(() => Math.max(0, Math.min(100, Number(props.score) || 0)));
const animatedValue = ref(0);
const animatedHue = ref(0);

let lastJobId = props.jobId;
let currentTarget = null;
let hueInitialized = false;
let tweenFrame = null;

function scoreToHue(rawScore) {
  const s = Math.max(0, Math.min(100, Number(rawScore) || 0));
  return 2 + (s / 100) * 140;
}

function stopTween() {
  if (tweenFrame) {
    cancelAnimationFrame(tweenFrame);
    tweenFrame = null;
  }
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
}

function animateTo(startVal, endVal, endHue, duration = 620) {
  stopTween();
  const from = Math.max(0, Math.min(100, Number(startVal) || 0));
  const to = Math.max(0, Math.min(100, Number(endVal) || 0));
  const fromHue = hueInitialized ? animatedHue.value : endHue;
  const toHue = endHue;
  hueInitialized = true;
  currentTarget = to;

  if ((from === to && Math.abs(fromHue - toHue) < 0.1) || typeof requestAnimationFrame !== 'function' || prefersReducedMotion()) {
    animatedValue.value = to;
    animatedHue.value = toHue;
    return;
  }

  let startedAt = null;
  const step = (now) => {
    if (startedAt === null) startedAt = now;
    const elapsed = Math.max(0, Math.min(1, (now - startedAt) / duration));
    const eased = 1 - Math.pow(1 - elapsed, 3);
    animatedValue.value = Math.max(0, Math.min(100, from + (to - from) * eased));
    animatedHue.value = fromHue + (toHue - fromHue) * eased;
    if (elapsed < 1) {
      tweenFrame = requestAnimationFrame(step);
    } else {
      animatedValue.value = to;
      animatedHue.value = toHue;
      tweenFrame = null;
    }
  };
  animatedValue.value = from;
  animatedHue.value = fromHue;
  tweenFrame = requestAnimationFrame(step);
}

watch(
  [() => props.jobId, safeTarget, () => props.loading],
  ([jobId, target, isLoading], prev) => {
    const isInitial = !prev;
    if (!isInitial && jobId !== lastJobId) {
      lastJobId = jobId;
      stopTween();
      animatedValue.value = 0;
      currentTarget = null;
    }
    if (isLoading) {
      stopTween();
      animatedValue.value = 0;
      currentTarget = null;
      return;
    }
    const targetHue = scoreToHue(target);
    if (currentTarget === null) {
      animateTo(0, target, targetHue, isInitial ? 640 : 600);
    } else if (currentTarget !== target) {
      animateTo(animatedValue.value, target, targetHue, 420);
    }
  },
  { immediate: true }
);

onBeforeUnmount(stopTween);

function formatOutOfTen(rawScore) {
  const val = Math.max(0, Math.min(10, (Number(rawScore) || 0) / 10));
  return val >= 9.95 ? '10' : val.toFixed(1);
}

const displayScore = computed(() => formatOutOfTen(animatedValue.value));
const targetOutOfTen = computed(() => formatOutOfTen(safeTarget.value));
const activeHue = computed(() => animatedHue.value.toFixed(1));
const arcOffset = computed(() => {
  const progress = Math.max(0, Math.min(1, animatedValue.value / 100));
  return (ARC_LEN * (1 - progress)).toFixed(3);
});
const tipPoint = computed(() => {
  const progress = Math.max(0, Math.min(1, animatedValue.value / 100));
  const deg = START_DEG + progress * SWEEP_DEG;
  const pt = polar(deg, R);
  return { x: pt.x.toFixed(2), y: pt.y.toFixed(2) };
});

const breakdownTooltip = computed(() => {
  const base = `Uyum skoru: ${targetOutOfTen.value} / 10`;
  if (!props.components) return base;
  const parts = [];
  if (props.components.academic !== undefined && props.components.academic !== null) parts.push(`Akademik ${props.components.academic}`);
  if (props.components.professional !== undefined && props.components.professional !== null) parts.push(`Mesleki ${props.components.professional}`);
  if (props.components.skills !== undefined) parts.push(`Yetkinlik ${props.components.skills}`);
  if (props.components.text !== undefined) parts.push(`Metin ${props.components.text}`);
  if (props.components.experience !== undefined) parts.push(`Deneyim ${props.components.experience}`);
  return parts.length ? `${base} (${parts.join(' · ')})` : base;
});
</script>

<template>
  <div
    class="match-gauge"
    :class="{ 'is-loading': loading }"
    :style="{ '--score-hue': String(activeHue) }"
    role="progressbar"
    :aria-valuenow="targetOutOfTen"
    aria-valuemin="0"
    aria-valuemax="10"
    :aria-label="breakdownTooltip"
    :title="breakdownTooltip"
  >
    <svg class="match-gauge__svg" viewBox="0 0 100 100" aria-hidden="true">
      <g class="match-gauge__ticks">
        <line
          v-for="tick in TICKS"
          :key="tick.pct"
          :x1="tick.x1"
          :y1="tick.y1"
          :x2="tick.x2"
          :y2="tick.y2"
          class="match-gauge__tick"
          :class="{
            'is-major': tick.major,
            'is-lit': !loading && animatedValue > 0.5 && animatedValue >= tick.pct
          }"
        />
      </g>

      <path
        :d="ARC_PATH"
        class="match-gauge__track"
        fill="none"
        stroke-linecap="round"
      />

      <path
        v-show="!loading && animatedValue > 0.25"
        :d="ARC_PATH"
        class="match-gauge__fill"
        fill="none"
        stroke-linecap="round"
        :stroke-dasharray="ARC_LEN"
        :stroke-dashoffset="arcOffset"
      />

      <circle
        v-if="!loading"
        :cx="tipPoint.x"
        :cy="tipPoint.y"
        r="4.6"
        class="match-gauge__knob"
      />

      <text x="50" y="54" text-anchor="middle" dominant-baseline="central" class="match-gauge__value">
        {{ loading ? '–' : displayScore }}
      </text>
    </svg>
  </div>
</template>
