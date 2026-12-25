<script setup>
import { useLocale } from '../composables/useLocale';
import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { createResearchOpportunity, getMyCompany } from '../api';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import PageHeader from '../components/PageHeader.vue';
import SlidingSelect from '../components/SlidingSelect.vue';

const researchTypeOptions = [
  'Research Assistant',
  'Lab Assistant',
  'Summer Research',
  'PhD Position',
  'Visiting Researcher'
];

const degreeLevelOptions = ['Lisans', 'Yüksek Lisans', 'Doktora'];

const router = useRouter();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();
const saving = ref(false);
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
  officialUrl: ''
});

async function submit() {
  if (saving.value || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('Akademik ilan yayınlamak'))) return;
  saving.value = true;
  try {
    const item = await createResearchOpportunity({
      ...form,
      deadline: form.deadline || undefined,
      officialUrl: form.officialUrl || undefined
    });
    ElMessage.success('Akademik fırsat oluşturuldu; doğrulama bekliyor');
    router.push({ name: 'research-detail', params: { id: item.id } });
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    saving.value = false;
  }
}
onMounted(async () => {
  try {
    const company = await getMyCompany();
    if (!company) return;
    if (!form.institutionName && company.name) form.institutionName = company.name;
    if (!form.institutionCity && company.city) form.institutionCity = company.city;
    if (!form.institutionCountry && company.city) form.institutionCountry = 'Türkiye';
    if (!form.institutionWebsite && company.website) form.institutionWebsite = company.website;
    if (!form.institutionAbout && company.about) form.institutionAbout = company.about;
  } catch {
    // Prefill is best-effort.
  }
});

const { t } = useLocale();
</script>

<template>
  <div class="page page--form">
    <PageHeader>
      <template #actions><router-link :to="{ name: 'jobs', query: { scope: 'academy' } }" class="btn btn--ghost">{{ t('ui.firsatlara_don_18u5') }}</router-link></template>
    </PageHeader>

    <form class="stack" @submit.prevent="submit">
      <section class="panel">
        <div class="panel__head"><h2 class="panel__title">Kurum ve laboratuvar</h2></div>
        <div class="panel__body stack">
          <div class="field-grid">
            <label class="field"><span class="field__label">Kurum adı *</span><input v-model="form.institutionName" class="input" required /></label>
            <label class="field"><span class="field__label">Ülke *</span><input v-model="form.institutionCountry" class="input" required /></label>
            <label class="field"><span class="field__label">Şehir</span><input v-model="form.institutionCity" class="input" /></label>
            <label class="field"><span class="field__label">Kurum web sitesi</span><input v-model="form.institutionWebsite" class="input" placeholder="https://..." /></label>
          </div>
          <label class="field"><span class="field__label">Kurum hakkında</span><textarea v-model="form.institutionAbout" class="textarea" rows="3"></textarea></label>
          <div class="field-grid">
            <label class="field"><span class="field__label">Laboratuvar adı</span><input v-model="form.labName" class="input" /></label>
            <label class="field"><span class="field__label">Laboratuvar alanı</span><input v-model="form.labField" class="input" /></label>
            <label class="field"><span class="field__label">PI / yönetici</span><input v-model="form.labPiName" class="input" /></label>
            <label class="field"><span class="field__label">Laboratuvar web sitesi</span><input v-model="form.labWebsite" class="input" /></label>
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
          </div>
          <label class="field"><span class="field__label">Açıklama *</span><textarea v-model="form.description" class="textarea" rows="6" required></textarea></label>
          <label class="cluster"><input v-model="form.remote" type="checkbox" /> Uzaktan yapılabilir</label>
        </div>
      </section>

      <div class="form-actions" style="justify-content: flex-end">
        <button type="submit" class="btn btn--accent" :disabled="saving">{{ saving ? 'Oluşturuluyor…' : 'Fırsatı oluştur' }}</button>
      </div>
    </form>
  </div>
</template>
