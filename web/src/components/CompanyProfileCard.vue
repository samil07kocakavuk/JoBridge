<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { getMyCompany, updateMyCompany } from '../api';

const loading = ref(true);
const saving = ref(false);
const company = ref(null);
const form = reactive({ about: '', industry: '', website: '' });

async function load() {
  loading.value = true;
  try {
    company.value = await getMyCompany();
    if (company.value) {
      form.about = company.value.about ?? '';
      form.industry = company.value.industry ?? '';
      form.website = company.value.website ?? '';
    }
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
}

async function save() {
  saving.value = true;
  try {
    company.value = await updateMyCompany({
      about: form.about,
      industry: form.industry,
      website: form.website
    });
    ElMessage.success('Şirket profili kaydedildi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section class="panel">
    <div class="panel__head">
      <div>
        <h2 class="panel__title">Şirket profili</h2>
        <p class="form-note" style="margin: 4px 0 0">Adayların ilan detayından göreceği işyeri bilgisi.</p>
      </div>
      <router-link v-if="company" :to="{ name: 'company', params: { id: company.id } }" class="text-link small">
        Sayfayı gör →
      </router-link>
    </div>
    <div class="panel__body stack">
      <div v-if="loading" class="stack-sm">
        <div class="skeleton skeleton--line"></div>
        <div class="skeleton skeleton--row"></div>
      </div>
      <p v-else-if="!company" class="muted small">
        Şirket profili için önce kurum içi bir ilan oluşturun. İlan oluşturulunca şirket burada görünür.
      </p>
      <template v-else>
        <div class="field-grid">
          <label class="field">
            <span class="field__label">Sektör</span>
            <input v-model="form.industry" class="input" maxlength="120" placeholder="Yazılım, fintech, e-ticaret..." />
          </label>
          <label class="field">
            <span class="field__label">Web sitesi</span>
            <input v-model="form.website" class="input" maxlength="300" placeholder="https://sirket.com" />
          </label>
        </div>
        <label class="field">
          <span class="field__label">İşyeri hakkında</span>
          <textarea v-model="form.about" class="textarea" rows="5" maxlength="4000" placeholder="Şirket kültürü, ekip, ürünler ve çalışma ortamı..."></textarea>
        </label>
        <div class="form-actions" style="justify-content: flex-end">
          <button type="button" class="btn btn--accent" :disabled="saving" @click="save">
            {{ saving ? 'Kaydediliyor…' : 'Şirket profilini kaydet' }}
          </button>
        </div>
      </template>
    </div>
  </section>
</template>
