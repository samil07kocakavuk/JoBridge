<script setup>
import { useLocale } from '../composables/useLocale';
import { onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { listResearchApplications } from '../api';
import { useDateFormat } from '../composables/useDateFormat';
import PageHeader from '../components/PageHeader.vue';
import EmptyState from '../components/EmptyState.vue';

const { formatDate } = useDateFormat();
const loading = ref(true);
const applications = ref([]);

onMounted(async () => {
  try {
    applications.value = await listResearchApplications();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
});

const { t } = useLocale();
</script>

<template>
  <div class="page">
    <PageHeader :title="t('ui.arastirma_basvurularim_mixv')" lead="Akademik fırsatlara yaptığın başvuruları takip et.">
      <template #actions><router-link :to="{ name: 'jobs', query: { scope: 'academy' } }" class="btn btn--primary">{{ t('ui.firsatlara_don_18u5') }}</router-link></template>
    </PageHeader>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState v-else-if="!applications.length" title="Henüz araştırma başvurun yok." text="Akademik fırsatları incele ve ilk başvurunu yap.">
      <router-link :to="{ name: 'jobs', query: { scope: 'academy' } }" class="btn btn--primary">Fırsatları incele</router-link>
    </EmptyState>

    <div v-else class="stack">
      <article v-for="item in applications" :key="item.id" class="panel">
        <div class="panel__body">
          <div class="cluster" style="justify-content: space-between; flex-wrap: wrap">
            <div>
              <router-link :to="{ name: 'research-detail', params: { id: item.opportunityId } }" class="ledger__title">{{ item.title }}</router-link>
              <p class="muted small" style="margin-top: 5px">{{ item.institutionName }} · {{ item.field }} · {{ item.country }}</p>
            </div>
            <span class="pill">{{ item.status }}</span>
          </div>
          <div class="cluster" style="margin-top: 12px; flex-wrap: wrap">
            <span class="mono small muted">Başvuru: {{ formatDate(item.createdAt) }}</span>
            <span class="mono small muted">Son tarih: {{ formatDate(item.deadline) }}</span>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>
