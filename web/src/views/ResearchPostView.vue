<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  createResearchOpportunity,
  getMyCompany,
  getResearchOpportunity,
  listLocationCountries,
  updateResearchOpportunity
} from '../api';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import PageHeader from '../components/PageHeader.vue';
import SlidingSelect from '../components/SlidingSelect.vue';
import EmptyState from '../components/EmptyState.vue';

const researchTypeOptions = [
  'Research Assistant',
  'Lab Assistant',
  'Summer Research',
  'PhD Position',
  'Visiting Researcher'
];

const degreeLevelOptions = ['Lisans', 'Yüksek Lisans', 'Doktora'];
const statusOptions = [
  { value: 'open', label: 'Açık' },
  { value: 'closed', label: 'Kapalı' }
];

const route = useRoute();
const router = useRouter();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();
const { t } = useLocale();

const opportunityId = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''));
const isEdit = computed(() => Boolean(opportunityId.value));

const loading = ref(false);
const loadError = ref('');
const saving = ref(false);
const countries = ref([]);

const form = reactive({
  institutionName: '',
  institutionCountry: '',
  institutionCity: '',
  institutionWebsite: '',
  institutionAbout: '',
  labName: '',
  labField: '',
  labPiName: '',
  labWebsite: '',
  labAbout: '',
  title: '',
  type: 'Research Assistant',
  field: '',
  remote: false,
  description: '',
  degreeLevel: 'Lisans',
  language: 'İngilizce',
  funding: '',
  deadline: '',
  officialUrl: '',
  status: 'open'
});

const countrySelectOptions = computed(() => {
  const list = [...countries.value];
  const current = form.institutionCountry.trim();
  if (current && !list.includes(current)) {
    list.unshift(current);
  }
  return list.map((name) => ({ value: name, label: name }));
});

function resetForm() {
  form.institutionName = '';
  form.institutionCountry = '';
  form.institutionCity = '';
  form.institutionWebsite = '';
  form.institutionAbout = '';
  form.labName = '';
  form.labField = '';
  form.labPiName = '';
  form.labWebsite = '';
  form.labAbout = '';
  form.title = '';
  form.type = 'Research Assistant';
  form.field = '';
  form.remote = false;
  form.description = '';
  form.degreeLevel = 'Lisans';
  form.language = 'İngilizce';
  form.funding = '';
  form.deadline = '';
  form.officialUrl = '';
  form.status = 'open';
}

function populateFromOpportunity(item) {
  form.institutionName = item?.institution?.name ?? '';
  form.institutionCountry = item?.institution?.country ?? item?.country ?? '';
  form.institutionCity = item?.institution?.city ?? item?.city ?? '';
  form.institutionWebsite = item?.institution?.website ?? '';
  form.institutionAbout = item?.institution?.about ?? '';
  form.labName = item?.lab?.name ?? '';
  form.labField = item?.lab?.field ?? '';
  form.labPiName = item?.lab?.piName ?? '';
  form.labWebsite = item?.lab?.website ?? '';
  form.labAbout = item?.lab?.about ?? '';
  form.title = item?.title ?? '';
  form.type = item?.type || 'Research Assistant';
  form.field = item?.field ?? '';
  form.remote = Boolean(item?.remote);
  form.description = item?.description ?? '';
  form.degreeLevel = item?.degreeLevel || 'Lisans';
  form.language = item?.language ?? 'İngilizce';
  form.funding = item?.funding ?? '';
  form.deadline = item?.deadline ? String(item.deadline).slice(0, 10) : '';
  form.officialUrl = item?.officialUrl ?? '';
  form.status = item?.status === 'closed' ? 'closed' : 'open';
}

let prefillDone = false;

async function loadInitial() {
  loading.value = isEdit.value;
  loadError.value = '';

  if (!countries.value.length) {
    listLocationCountries()
      .then((res) => {
        countries.value = Array.isArray(res?.countries) ? res.countries : [];
      })
      .catch(() => {});
  }

  if (isEdit.value) {
    try {
      const item = await getResearchOpportunity(opportunityId.value);
      populateFromOpportunity(item);
    } catch (error) {
      loadError.value = error?.message || 'Akademik ilan yüklenemedi.';
    } finally {
      loading.value = false;
    }
    return;
  }

  if (prefillDone) return;
  prefillDone = true;
  try {
    const company = await getMyCompany();
    if (!company) return;
    if (!form.institutionName && company.name) form.institutionName = company.name;
    if (!form.institutionCity && company.city) form.institutionCity = company.city;
    if (!form.institutionCountry && (company.country || company.city)) {
      form.institutionCountry = company.country || 'Türkiye';
    }
    if (!form.institutionWebsite && company.website) form.institutionWebsite = company.website;
    if (!form.institutionAbout && company.about) form.institutionAbout = company.about;
  } catch {
    // Prefill is best-effort.
  }
}

watch(opportunityId, (nextId, prevId) => {
  if (nextId !== prevId) {
    if (!nextId) {
      prefillDone = false;
      resetForm();
    }
    loadInitial();
  }
});

async function submit() {
  if (saving.value || verifyPromptOpen.value) return;
  if (!form.institutionCountry.trim()) {
    ElMessage.warning('Lütfen kurum ülkesini seçin.');
    return;
  }
  const actionLabel = isEdit.value ? 'Akademik ilanı güncellemek' : 'Akademik ilan yayınlamak';
  if (!(await ensureVerifiedEmail(actionLabel))) return;

  saving.value = true;
  try {
    if (isEdit.value) {
      await updateResearchOpportunity(opportunityId.value, {
        ...form,
        deadline: form.deadline || null,
        officialUrl: form.officialUrl || ''
      });
      ElMessage.success('Akademik fırsat güncellendi');
      router.push({ name: 'employer-jobs', query: { scope: 'academy' } });
    } else {
      const item = await createResearchOpportunity({
        ...form,
        deadline: form.deadline || undefined,
        officialUrl: form.officialUrl || undefined
      });
      ElMessage.success('Akademik fırsat oluşturuldu; doğrulama bekliyor');
      router.push({ name: 'research-detail', params: { id: item.id } });
    }
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error?.message || 'İşlem başarısız oldu.');
    }
  } finally {
    saving.value = false;
  }
}

onMounted(loadInitial);
</script>

<template>
  <div class="page page--form page--research-form">
    <PageHeader :title="isEdit ? 'Akademik İlanı Düzenle' : undefined">
      <template #actions>
        <router-link
          :to="{ name: 'employer-jobs', query: { scope: 'academy' } }"
          class="btn btn--ghost"
        >
          {{ t('ui.firsatlara_don_18u5') }}
        </router-link>
      </template>
    </PageHeader>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="loadError"
      title="Akademik ilan yüklenemedi."
      :text="loadError"
    >
      <router-link :to="{ name: 'employer-jobs', query: { scope: 'academy' } }" class="btn btn--primary">
        Akademik ilanlara dön
      </router-link>
    </EmptyState>

    <form v-else class="stack" @submit.prevent="submit">
      <section class="panel">
        <div class="panel__head"><h2 class="panel__title">Kurum ve laboratuvar</h2></div>
        <div class="panel__body stack">
          <div class="field-grid">
            <label class="field"><span class="field__label">Kurum adı *</span><input v-model="form.institutionName" class="input" required /></label>
            <div class="field">
              <span class="field__label">Ülke *</span>
              <SlidingSelect
                v-model="form.institutionCountry"
                :options="countrySelectOptions"
                searchable
                search-placeholder="Ülke ara…"
                placeholder="Ülke seçin"
                aria-label="Ülke"
              />
            </div>
            <label class="field"><span class="field__label">Şehir</span><input v-model="form.institutionCity" class="input" /></label>
            <label class="field"><span class="field__label">Kurum web sitesi</span><input v-model="form.institutionWebsite" class="input" placeholder="https://..." /></label>
          </div>
          <label class="field"><span class="field__label">Kurum hakkında</span><textarea v-model="form.institutionAbout" class="textarea" rows="3"></textarea></label>
          <div class="field-grid">
            <label class="field"><span class="field__label">Laboratuvar adı</span><input v-model="form.labName" class="input" /></label>
            <label class="field"><span class="field__label">Laboratuvar alanı</span><input v-model="form.labField" class="input" /></label>
            <label class="field"><span class="field__label">PI / yönetici</span><input v-model="form.labPiName" class="input" /></label>
            <label class="field"><span class="field__label">Laboratuvar web sitesi</span><input v-model="form.labWebsite" class="input" placeholder="https://..." /></label>
          </div>
          <label class="field"><span class="field__label">Laboratuvar hakkında</span><textarea v-model="form.labAbout" class="textarea" rows="3"></textarea></label>
        </div>
      </section>

      <section class="panel">
        <div class="panel__head"><h2 class="panel__title">Fırsat</h2></div>
        <div class="panel__body stack">
          <div class="field-grid">
            <label class="field"><span class="field__label">Başlık *</span><input v-model="form.title" class="input" required /></label>
            <div class="field"><span class="field__label">Tür *</span>
              <SlidingSelect v-model="form.type" :options="researchTypeOptions" :aria-label="t('ui.tur_1wei')" />
            </div>
            <label class="field"><span class="field__label">Alan *</span><input v-model="form.field" class="input" required /></label>
            <label class="field"><span class="field__label">Son başvuru</span><input v-model="form.deadline" class="input" type="date" /></label>
            <div class="field"><span class="field__label">{{ t('ui.derece_xsog') }}</span>
              <SlidingSelect v-model="form.degreeLevel" :options="degreeLevelOptions" :aria-label="t('ui.derece_xsog')" />
            </div>
            <label class="field"><span class="field__label">Dil</span><input v-model="form.language" class="input" /></label>
            <label class="field"><span class="field__label">Fon / burs</span><input v-model="form.funding" class="input" /></label>
            <label class="field"><span class="field__label">Resmi ilan URL</span><input v-model="form.officialUrl" class="input" placeholder="https://..." /></label>
            <div v-if="isEdit" class="field">
              <span class="field__label">Durum</span>
              <SlidingSelect v-model="form.status" :options="statusOptions" aria-label="İlan durumu" />
            </div>
          </div>
          <label class="field"><span class="field__label">Açıklama *</span><textarea v-model="form.description" class="textarea" rows="6" required></textarea></label>
          <label class="cluster"><input v-model="form.remote" type="checkbox" /> Uzaktan yapılabilir</label>
        </div>
      </section>

      <div class="form-actions" style="justify-content: flex-end">
        <button type="submit" class="btn btn--accent" :disabled="saving">
          {{ saving ? (isEdit ? 'Kaydediliyor…' : 'Oluşturuluyor…') : (isEdit ? 'Değişiklikleri kaydet' : 'Fırsatı oluştur') }}
        </button>
      </div>
    </form>
  </div>
</template>

<style scoped>
.page--research-form {
  padding-bottom: 112px;
}
</style>
