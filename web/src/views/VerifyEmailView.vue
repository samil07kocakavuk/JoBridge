<script setup>
import PageHeader from '../components/PageHeader.vue';
import EmailVerificationCard from '../components/EmailVerificationCard.vue';
import { useLocale } from '../composables/useLocale';

const { t } = useLocale();
</script>

<template>
  <div class="page page--form">
    <PageHeader
      :title="t('verify.title')"
      :lead="t('verify.lead')"
    >
      <template #actions>
        <router-link to="/" class="btn btn--ghost">{{ t('verify.backHome') }}</router-link>
      </template>
    </PageHeader>
    <EmailVerificationCard />
  </div>
</template>
