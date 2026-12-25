<script setup>
import { computed, ref } from 'vue';
import { useAuthStore } from '../stores/auth';
import { useLocale } from '../composables/useLocale';
import PageHeader from '../components/PageHeader.vue';

const auth = useAuthStore();
const { t } = useLocale();
const openIndex = ref(0);

const guides = computed(() => [
  { title: t('help.q1.title'), body: t('help.q1.body') },
  { title: t('help.q2.title'), body: t('help.q2.body') },
  { title: t('help.q3.title'), body: t('help.q3.body') },
  { title: t('help.q4.title'), body: t('help.q4.body') }
]);

function toggle(index) {
  openIndex.value = openIndex.value === index ? -1 : index;
}
</script>

<template>
  <div class="page page--form">
    <PageHeader
      :title="t('help.title')"
      :lead="t('help.lead')"
    >
      <template #actions>
        <router-link :to="auth.isEmployer ? '/employer/jobs' : '/jobs'" class="btn btn--primary">
          {{ auth.isEmployer ? t('help.toMyJobs') : t('help.exploreJobs') }}
        </router-link>
      </template>
    </PageHeader>

    <div class="stack">
      <div class="landing__faq-list">
        <div
          v-for="(item, index) in guides"
          :key="index"
          class="landing__faq-item"
          :class="{ 'is-open': openIndex === index }"
        >
          <button
            type="button"
            class="landing__faq-q"
            :aria-expanded="openIndex === index"
            @click="toggle(index)"
          >
            <span>{{ item.title }}</span>
            <span class="landing__faq-icon" aria-hidden="true">{{ openIndex === index ? '−' : '+' }}</span>
          </button>
          <div class="landing__faq-answer-wrap">
            <div class="landing__faq-answer-inner">
              <div class="landing__faq-a">
                <p>{{ item.body }}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <section class="panel">
        <div class="panel__head">
          <h2 class="panel__title">{{ t('help.tipsTitle') }}</h2>
        </div>
        <div class="panel__body stack-sm">
          <p class="small muted">
            {{ t('help.tipsBody') }}
          </p>
        </div>
      </section>
    </div>
  </div>
</template>
