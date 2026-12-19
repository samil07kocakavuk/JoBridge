<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import {
  listResearchOpportunities,
  getResearchMeta,
  saveResearchOpportunity,
  unsaveResearchOpportunity
} from '../api';
import { useAuthStore } from '../stores/auth';
import PageHeader from '../components/PageHeader.vue';
import EmptyState from '../components/EmptyState.vue';

const auth = useAuthStore();
const loading = ref(true);
const opportunities = ref([]);
const meta = ref({ fields: [], countries: [], types: [] });
const savingId = ref('');
const filters = reactive({ q: '', field: '', country: '', type: '', remote: false });

const countLabel = computed(() => `${opportunities.value.length} fırsat`);

function formatDeadline(value) {
  if (!value) return 'Son tarih yok';
  return new Date(value).toLocaleDateString('tr-TR');
}

async function load() {
  loading.value = true;
  try {
    const [items, metaData] = await Promise.all([
      listResearchOpportunities(filters),
      getResearchMeta()
    ]);
    opportunities.value = items;
    meta.value = metaData;
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
}

async function toggleSave(item) {
  savingId.value = item.id;
  try {
    if (item.saved) {
      await unsaveResearchOpportunity(item.id);
      item.saved = false;
      ElMessage.success('Fırsat kaydedilenlerden çıkarıldı');
    } else {
      await saveResearchOpportunity(item.id);
      item.saved = true;
      ElMessage.success('Fırsat kaydedildi');
    }
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingId.value = '';
  }
}

function clearFilters() {
  filters.q = '';
  filters.field = '';
  filters.country = '';
  filters.type = '';
  filters.remote = false;
  load();
}

onMounted(load);
</script>

<template>
  <div class="page">
    <PageHeader
      title="Akademik Fırsatlar"
      lead="Yurt dışındaki üniversite ve laboratuvarlarda research assistant, lab assistant, yaz araştırması ve doktora fırsatlarını keşfet."
    >
      <template #meta>
        <div class="page-head__meta"><span>{{ countLabel }}</span><span>Doğrulanmış kaynaklar işaretli</span></div>
      </template>
      <template #actions>
        <template v-if="auth.isCandidate">
          <router-link to="/research/applications" class="btn btn--ghost">Başvurularım</router-link>
          <router-link to="/research/profile" class="btn btn--primary">Araştırma profilim</router-link>
        </template>
        <router-link v-else-if="auth.isEmployer" to="/employer/research/new" class="btn btn--primary">Akademik ilan ver</router-link>
      </template>
    </PageHeader>

    <div class="filter-row">
      <label class="field">
        <span class="field__label">Ara</span>
        <input v-model="filters.q" class="input" placeholder="Başlık, alan veya kurum" @keyup.enter="load" />
      </label>
      <label class="field">
        <span class="field__label">Alan</span>
        <select v-model="filters.field" class="select" @change="load">
          <option value="">Tüm alanlar</option>
          <option v-for="field in meta.fields" :key="field" :value="field">{{ field }}</option>
        </select>
      </label>
      <label class="field">
        <span class="field__label">Ülke</span>
        <select v-model="filters.country" class="select" @change="load">
          <option value="">Tüm ülkeler</option>
          <option v-for="country in meta.countries" :key="country" :value="country">{{ country }}</option>
        </select>
      </label>
      <label class="field">
        <span class="field__label">Tür</span>
        <select v-model="filters.type" class="select" @change="load">
          <option value="">Tüm türler</option>
          <option v-for="type in meta.types" :key="type" :value="type">{{ type }}</option>
        </select>
      </label>
      <label class="field">
        <span class="field__label">Uzaktan</span>
        <select v-model="filters.remote" class="select" @change="load">
          <option :value="false">Hepsi</option>
          <option :value="true">Sadece uzaktan</option>
        </select>
      </label>
      <button type="button" class="btn btn--ghost" @click="clearFilters">Temizle</button>
    </div>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="!opportunities.length"
      title="Fırsat bulunamadı."
      text="Filtreleri temizleyip tekrar dene."
    >
      <button type="button" class="btn btn--ghost" @click="clearFilters">Filtreleri temizle</button>
    </EmptyState>

    <div v-else class="stack">
      <article v-for="item in opportunities" :key="item.id" class="panel">
        <div class="panel__body stack">
          <div class="cluster" style="justify-content: space-between; flex-wrap: wrap">
            <div class="cluster">
              <span class="pill pill--success">{{ item.type }}</span>
              <span class="pill">{{ item.field }}</span>
              <span v-if="item.verified" class="pill pill--success">Doğrulanmış</span>
              <span v-else class="pill pill--warning">Doğrulama bekliyor</span>
            </div>
            <span class="mono small muted">{{ item.country }}<template v-if="item.city"> · {{ item.city }}</template></span>
          </div>

          <div>
            <router-link :to="{ name: 'research-detail', params: { id: item.id } }" class="ledger__title">
              {{ item.title }}
            </router-link>
            <p class="muted small" style="margin-top: 6px">
              {{ item.institution.name }}<template v-if="item.lab"> · {{ item.lab.name }}</template>
            </p>
          </div>

          <div class="cluster" style="flex-wrap: wrap">
            <span class="pill" :class="item.remote ? 'pill--success' : ''">{{ item.remote ? 'Uzaktan' : 'Yerinde' }}</span>
            <span class="pill">{{ item.degreeLevel || 'Seviye belirtilmedi' }}</span>
            <span class="pill">{{ item.language || 'Dil belirtilmedi' }}</span>
            <span class="pill">{{ item.funding || 'Fon belirtilmedi' }}</span>
          </div>

          <div class="cluster" style="justify-content: space-between; flex-wrap: wrap">
            <span class="mono small muted">Son başvuru: {{ formatDeadline(item.deadline) }}</span>
            <div class="cluster">
              <button
                type="button"
                class="btn btn--sm"
                :disabled="savingId === item.id"
                @click="toggleSave(item)"
              >
                {{ item.saved ? 'Kaydedildi' : 'Kaydet' }}
              </button>
              <router-link :to="{ name: 'research-detail', params: { id: item.id } }" class="btn btn--sm btn--primary">
                İncele <span class="arrow">→</span>
              </router-link>
            </div>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>
