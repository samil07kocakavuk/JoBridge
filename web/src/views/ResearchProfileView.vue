<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { getResearchProfile, updateResearchProfile } from '../api';
import PageHeader from '../components/PageHeader.vue';

const loading = ref(true);
const saving = ref(false);
const form = reactive({
  field: '',
  degreeLevel: '',
  researchInterests: '',
  methods: '',
  publications: '',
  languages: '',
  orcid: '',
  scholarUrl: ''
});

onMounted(async () => {
  try {
    Object.assign(form, await getResearchProfile());
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
});

async function save() {
  saving.value = true;
  try {
    Object.assign(form, await updateResearchProfile(form));
    ElMessage.success('Araştırma profili kaydedildi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="page page--form">
    <PageHeader title="Araştırma Profilim" lead="Akademik fırsat eşleşmelerinde kullanılacak araştırma bilgilerin.">
      <template #actions><router-link to="/research" class="btn btn--ghost">Fırsatlara dön</router-link></template>
    </PageHeader>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <form v-else class="stack" @submit.prevent="save">
      <section class="panel">
        <div class="panel__body stack">
          <div class="field-grid">
            <label class="field">
              <span class="field__label">Araştırma alanı</span>
              <input v-model="form.field" class="input" placeholder="Yapay zeka, robotik, biyoinformatik..." />
            </label>
            <label class="field">
              <span class="field__label">Derece</span>
              <select v-model="form.degreeLevel" class="select">
                <option value="">Seç</option>
                <option>Lisans</option>
                <option>Yüksek Lisans</option>
                <option>Doktora</option>
              </select>
            </label>
          </div>
          <label class="field">
            <span class="field__label">Araştırma ilgi alanları</span>
            <textarea v-model="form.researchInterests" class="textarea" rows="4" placeholder="İlgilendiğin problemler, projeler, alt alanlar..."></textarea>
          </label>
          <label class="field">
            <span class="field__label">Yöntemler / araçlar</span>
            <textarea v-model="form.methods" class="textarea" rows="3" placeholder="Python, ROS, istatistiksel modelleme, saha çalışması..."></textarea>
          </label>
          <label class="field">
            <span class="field__label">Yayınlar / araştırma çıktıları</span>
            <textarea v-model="form.publications" class="textarea" rows="4" placeholder="Makale, bildiri, tez, proje..."></textarea>
          </label>
          <div class="field-grid">
            <label class="field"><span class="field__label">Diller</span><input v-model="form.languages" class="input" placeholder="İngilizce C1, Almanca A1" /></label>
            <label class="field"><span class="field__label">ORCID</span><input v-model="form.orcid" class="input" placeholder="0000-0000-0000-0000" /></label>
          </div>
          <label class="field"><span class="field__label">Google Scholar / akademik profil</span><input v-model="form.scholarUrl" class="input" placeholder="https://scholar.google.com/..." /></label>
        </div>
      </section>
      <div class="form-actions" style="justify-content: flex-end">
        <button type="submit" class="btn btn--accent" :disabled="saving">{{ saving ? 'Kaydediliyor…' : 'Profili kaydet' }}</button>
      </div>
    </form>
  </div>
</template>
