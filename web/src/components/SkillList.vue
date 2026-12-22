<script setup>
import { computed } from 'vue';

const props = defineProps({
  skills: { type: Array, default: () => [] },
  missingSkills: { type: Array, default: () => [] },
  variant: { type: String, default: '' },
  label: { type: String, default: '' }
});

const missingSet = computed(
  () => new Set((props.missingSkills ?? []).map((s) => String(s).trim().toLocaleLowerCase('tr-TR')))
);

function skillClass(skill) {
  if (props.variant === 'match') return 'skill--match';
  if (props.variant === 'missing') return 'skill--missing';
  if (missingSet.value.has(String(skill ?? '').trim().toLocaleLowerCase('tr-TR'))) {
    return 'skill--missing';
  }
  return '';
}
</script>

<template>
  <div v-if="skills.length">
    <p v-if="label" class="skill-list-label">{{ label }}</p>
    <TransitionGroup name="skill-morph" tag="div" class="skills">
      <span
        v-for="skill in skills"
        :key="skill"
        class="skill"
        :class="skillClass(skill)"
      >
        {{ skill }}
      </span>
    </TransitionGroup>
  </div>
</template>
