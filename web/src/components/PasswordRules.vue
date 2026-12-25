<template>
  <div class="password-rules" aria-live="polite">
    <span
      v-for="rule in checks"
      :key="rule.key"
      class="password-rule"
      :class="{ 'is-ok': rule.ok, 'is-invalid': showInvalid && !rule.ok }"
    >
      <svg
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.6"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path v-if="rule.ok" d="M20 6 9 17l-5-5" />
        <circle v-else cx="12" cy="12" r="5" />
      </svg>
      <span>{{ rule.label }}</span>
    </span>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { getPasswordChecks } from '../utils/passwordRules';

const props = defineProps({
  password: {
    type: String,
    default: ''
  },
  locale: {
    type: String,
    default: 'tr'
  },
  showInvalid: {
    type: Boolean,
    default: false
  }
});

const checks = computed(() => getPasswordChecks(props.password, props.locale));
</script>

<style scoped>
.password-rules {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 8px 18px;
  padding-top: 4px;
}

@media (max-width: 520px) {
  .password-rules {
    grid-template-columns: 1fr;
  }
}

.password-rule {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 0.78rem;
  line-height: 1.35;
  color: var(--muted);
  transition: color 140ms ease;
}

.password-rule svg {
  flex-shrink: 0;
  margin-top: 2px;
}

.password-rule.is-ok {
  color: var(--success);
}

.password-rule.is-invalid {
  color: var(--danger);
}
</style>
