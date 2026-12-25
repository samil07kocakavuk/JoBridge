<script setup>
import { computed } from 'vue';
import { useLocale } from '../composables/useLocale';
import BrandLogo from './BrandLogo.vue';
import ThemeToggle from './ThemeToggle.vue';

const { t } = useLocale();

const props = defineProps({
  redirect: { type: String, default: '' },
  showRegister: { type: Boolean, default: true }
});

const loginLocation = computed(() =>
  props.redirect ? { name: 'login', query: { redirect: props.redirect } } : { name: 'login' }
);
const registerLocation = computed(() => ({
  name: 'login',
  query: props.redirect ? { mode: 'register', redirect: props.redirect } : { mode: 'register' }
}));
</script>

<template>
  <header class="landing__header">
    <div class="landing__nav">
      <div class="landing__nav-spacer" aria-hidden="true"></div>

      <BrandLogo subtitle="" bare />

      <div class="landing__nav-actions">
        <ThemeToggle />
        <router-link :to="loginLocation" class="btn btn--ghost">{{ t('header.login') }}</router-link>
        <router-link v-if="showRegister" :to="registerLocation" class="btn btn--primary">{{ t('header.getStarted') }}</router-link>
      </div>
    </div>
  </header>
</template>
