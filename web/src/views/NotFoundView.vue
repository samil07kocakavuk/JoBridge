<script setup>
import { computed } from 'vue';
import EmptyState from '../components/EmptyState.vue';
import { useAuthStore } from '../stores/auth';
import { useLocale } from '../composables/useLocale';

const auth = useAuthStore();
const { t } = useLocale();

const homeTo = computed(() => {
  if (!auth.isAuthenticated) return '/';
  if (auth.isAdmin) return '/admin';
  return auth.isCandidate ? '/candidate' : '/employer';
});
</script>

<template>
  <div class="page not-found-page">
    <EmptyState
      :title="t('notFound.title')"
      :text="t('notFound.text')"
    >
      <template #icon>
        <svg
          width="26"
          height="26"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
          <path d="M11 8v3" />
          <path d="M11 14h.01" />
        </svg>
      </template>
      <router-link :to="homeTo" class="btn btn--primary">{{ t('notFound.home') }}</router-link>
    </EmptyState>
  </div>
</template>

<style scoped>
.not-found-page {
  padding-top: 48px;
  padding-bottom: 48px;
}
</style>
