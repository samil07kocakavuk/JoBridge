<script setup>
import { useLocale } from '../composables/useLocale';
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { getCompany } from '../api';
import { useDateFormat } from '../composables/useDateFormat';
import PageHeader from '../components/PageHeader.vue';
import EmptyState from '../components/EmptyState.vue';

const route = useRoute();
const router = useRouter();
const { formatDate } = useDateFormat();
const company = ref(null);
const loading = ref(true);

async function load() {
  loading.value = true;
  try {
    company.value = await getCompany(route.params.id);
  } catch (error) {
    ElMessage.error(error.message);
    company.value = null;
  } finally {
    loading.value = false;
  }
}

onMounted(load);

const { t } = useLocale();
</script>

<template>
  <div class="page page--form">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 55%"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else-if="company">
      <PageHeader>
        <template #title>
          <h1>{{ company.name }}</h1>
        </template>
        <template #meta>
          <div class="detail-sub">
            <span>{{ company.city || 'Şehir belirtilmedi' }}</span>
            <span v-if="company.industry">{{ company.industry }}</span>
            <a v-if="company.website" :href="company.website" target="_blank" rel="noopener noreferrer" class="text-link">
              {{ company.website }}
            </a>
          </div>
        </template>
        <template #actions>
          <button type="button" class="btn btn--ghost" @click="router.back()">{{ t('ui.geri_1bhr') }}</button>
        </template>
      </PageHeader>

      <div class="stack-lg">
        <section class="panel">
          <div class="panel__head">
            <h2 class="panel__title">{{ t('ui.isyeri_hakkinda_cgpv') }}</h2>
          </div>
          <div class="panel__body">
            <p v-if="company.about" class="detail-body">{{ company.about }}</p>
            <p v-else class="muted">İşveren henüz işyeri hakkında bir açıklama eklemedi.</p>
          </div>
        </section>

        <section class="panel">
          <div class="panel__head">
            <h2 class="panel__title">Açık ilanlar</h2>
            <span class="mono small muted">{{ company.jobs.length }} ilan</span>
          </div>
          <div class="panel__body">
            <div v-if="company.jobs.length" v-sliding-menu="{ selector: '.recent-row', radius: '12px' }" class="stack-sm">
              <router-link
                v-for="job in company.jobs"
                :key="job.id"
                :to="{ name: 'job-detail', params: { id: job.id } }"
                class="recent-row"
              >
                <div>
                  <div class="recent-row__title">{{ job.title }}</div>
                  <div class="recent-row__meta">{{ job.city || 'Uzaktan' }} · {{ job.employmentType || '—' }} · {{ formatDate(job.postedAt) }}</div>
                </div>
                <span class="mono small muted">{{ job.salary || 'Maaş belirtilmedi' }}</span>
              </router-link>
            </div>
            <EmptyState
              v-else
              title="Açık ilan yok."
              text="Bu işyerinin şu anda açık bir ilanı bulunmuyor."
            />
          </div>
        </section>
      </div>
    </template>

    <EmptyState
      v-else
      title="İşyeri bulunamadı."
      text="Bu işyeri kaydı mevcut değil."
    />
  </div>
</template>
