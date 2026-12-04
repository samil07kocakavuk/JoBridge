<script setup>
defineProps({
  skills: { type: Array, default: () => [] },
  variant: { type: String, default: '' },
  label: { type: String, default: '' }
});
</script>

<template>
  <div v-if="skills.length">
    <p v-if="label" class="skill-list-label">{{ label }}</p>
    <div class="skills">
      <span
        v-for="skill in skills"
        :key="skill"
        class="skill"
        :class="variant === 'match' ? 'skill--match' : variant === 'missing' ? 'skill--missing' : ''"
      >
        {{ skill }}
      </span>
    </div>
  </div>
</template>
