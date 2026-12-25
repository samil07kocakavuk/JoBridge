<script setup>
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { getAnalyticsOverview } from '../api';
import { useLocale } from '../composables/useLocale';
import EmptyState from '../components/EmptyState.vue';

const INTL_LOCALES = {
  tr: 'tr-TR',
  en: 'en-US',
  zh: 'zh-CN',
  hi: 'hi-IN',
  es: 'es-ES',
  fr: 'fr-FR'
};

const { locale } = useLocale();
const intlLocale = computed(() => INTL_LOCALES[locale.value] || 'tr-TR');

const loading = ref(true);
const loadError = ref('');
const data = ref(null);
const cityFilter = ref('');
const skillFilter = ref('');

const maxSkillDemand = computed(() => Math.max(1, ...(data.value?.topSkills ?? []).map((row) => row.demand)));
const filteredCitySkills = computed(() => {
  const rows = data.value?.citySkill ?? [];
  return rows.filter((row) => {
    const cityOk = !cityFilter.value || row.city.toLowerCase().includes(cityFilter.value.toLowerCase());
    const skillOk = !skillFilter.value || row.skill.toLowerCase().includes(skillFilter.value.toLowerCase());
    return cityOk && skillOk;
  }).slice(0, 25);
});

function percent(value) {
  return `${Number(value ?? 0).toLocaleString(intlLocale.value)}%`;
}

function barWidth(value) {
  return `${Math.max(2, Math.round((value / maxSkillDemand.value) * 100))}%`;
}

async function load() {
  loading.value = true;
  loadError.value = '';
  try {
    data.value = await getAnalyticsOverview();
  } catch (error) {
    data.value = null;
    loadError.value = error?.message || 'Analitik verileri yüklenemedi.';
    ElMessage.error(loadError.value);
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="page">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="loadError"
      index="HATA"
      title="Analitik verileri yüklenemedi."
      :text="loadError"
    >
      <button type="button" class="btn btn--primary" @click="load">Tekrar dene</button>
    </EmptyState>

    <EmptyState
      v-else-if="!data"
      index="ANALİTİK"
      title="Veri yok."
      text="Analitik görünümü için ilan ve başvuru verisi gerekir."
    />

    <template v-else>
      <section class="stats">
        <div class="stat">
          <p class="stat__label">Başvuru</p>
          <p class="stat__value">{{ data.totals.applications }}</p>
          <p class="stat__note">{{ data.scope === 'employer' ? 'İlanlarınızda' : 'Tüm platformda' }}</p>
        </div>
        <div class="stat">
          <p class="stat__label">Kısa liste + mülakat</p>
          <p class="stat__value">{{ percent(data.totals.shortlistRate) }}</p>
          <p class="stat__note">{{ data.totals.shortlisted + data.totals.interview }} başvuru</p>
        </div>
        <div class="stat">
          <p class="stat__label">Mülakat</p>
          <p class="stat__value">{{ percent(data.totals.interviewRate) }}</p>
          <p class="stat__note">{{ data.totals.interview }} başvuru</p>
        </div>
        <div class="stat">
          <p class="stat__label">Reddedilen</p>
          <p class="stat__value">{{ data.totals.rejected }}</p>
          <p class="stat__note">{{ data.funnel.length }} ilan kapsamda</p>
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <div>
            <p class="eyebrow eyebrow--plain">Pazar · Talep</p>
            <h2>En çok aranan yetkinlikler</h2>
          </div>
          <span class="small muted">Platform geneli ilan gereksinimleri</span>
        </div>
        <div class="skill-bars">
          <div v-for="row in data.topSkills" :key="row.skill" class="skill-bar">
            <span class="skill-bar__label">{{ row.skill }}</span>
            <span class="skill-bar__track"><span class="skill-bar__fill" :style="{ width: barWidth(row.demand) }"></span></span>
            <span class="skill-bar__value">{{ row.demand }}</span>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <div>
            <p class="eyebrow eyebrow--plain">{{ data.scope === 'employer' ? 'İlanlarınız · Huni' : 'Huni' }}</p>
            <h2>Başvuru dönüşümü</h2>
          </div>
          <span class="small muted">Başvuru → kısa liste → mülakat</span>
        </div>

        <div v-if="!data.funnel.length" class="muted small">Henüz başvuru verisi yok.</div>
        <div v-else class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>İlan</th>
                <th>Başvuru</th>
                <th>Kısa liste</th>
                <th>Mülakat</th>
                <th>Red</th>
                <th>Ort. skor</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in data.funnel" :key="row.jobId">
                <td>{{ row.title }}</td>
                <td>{{ row.applications }}</td>
                <td>{{ row.shortlisted }}</td>
                <td>{{ row.interview }}</td>
                <td>{{ row.rejected }}</td>
                <td>{{ row.avgMatchScore ?? '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="section">
        <div class="section-head">
          <div>
            <p class="eyebrow eyebrow--plain">Pazar · Coğrafya</p>
            <h2>Şehir × yetkinlik talebi</h2>
          </div>
          <span class="small muted">Platform geneli · Top 50 içinden ilk 25</span>
        </div>

        <div class="filter-row">
          <label class="field">
            <span class="field__label">Şehir</span>
            <input v-model="cityFilter" class="input" placeholder="İstanbul" />
          </label>
          <label class="field">
            <span class="field__label">Yetkinlik</span>
            <input v-model="skillFilter" class="input" placeholder="Node.js" />
          </label>
        </div>

        <div v-if="!filteredCitySkills.length" class="muted small">Filtreye uygun talep yok.</div>
        <div v-else class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Şehir</th><th>Yetkinlik</th><th>Talep</th></tr>
            </thead>
            <tbody>
              <tr v-for="row in filteredCitySkills" :key="`${row.city}-${row.skill}`">
                <td>{{ row.city }}</td>
                <td>{{ row.skill }}</td>
                <td>{{ row.demand }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>
