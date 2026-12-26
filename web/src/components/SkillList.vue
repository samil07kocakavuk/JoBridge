<script setup>
import { computed } from 'vue';

const props = defineProps({
  skills: { type: Array, default: () => [] },
  missingSkills: { type: Array, default: () => [] },
  highlightMatch: { type: Boolean, default: false },
  variant: { type: String, default: '' },
  label: { type: String, default: '' }
});

const missingSet = computed(
  () => new Set((props.missingSkills ?? []).map((s) => String(s).trim().toLocaleLowerCase('tr-TR')))
);

const orderedSkills = computed(() => {
  const list = props.skills ?? [];
  if (!missingSet.value.size) return list;
  const matched = [];
  const missing = [];
  for (const skill of list) {
    if (missingSet.value.has(String(skill ?? '').trim().toLocaleLowerCase('tr-TR'))) {
      missing.push(skill);
    } else {
      matched.push(skill);
    }
  }
  return [...matched, ...missing];
});

function skillClass(skill) {
  if (props.variant === 'match') return 'skill--match';
  if (props.variant === 'missing') return 'skill--missing';
  if (missingSet.value.has(String(skill ?? '').trim().toLocaleLowerCase('tr-TR'))) {
    return 'skill--missing';
  }
  if (props.highlightMatch) {
    return 'skill--match';
  }
  return '';
}
</script>

<template>
  <div v-if="skills.length">
    <p v-if="label" class="skill-list-label">{{ label }}</p>
    <TransitionGroup name="skill-morph" tag="div" class="skills">
      <span
        v-for="skill in orderedSkills"
        :key="skill"
        class="skill"
        :class="skillClass(skill)"
      >
        <span v-if="skillClass(skill) === 'skill--match'" class="skill__mark" aria-hidden="true">
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2.2 6.2 2.5 2.5 5.1-5.4" /></svg>
        </span>
        <span v-else-if="skillClass(skill) === 'skill--missing'" class="skill__mark" aria-hidden="true">
          <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 2.5 9.5 9.5" /><path d="M9.5 2.5 2.5 9.5" /></svg>
        </span>
        <span>{{ skill }}</span>
      </span>
    </TransitionGroup>
  </div>
</template>
