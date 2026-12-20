<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { createJob, getJob, updateJob } from '../api';
import { CITY_OPTIONS } from '../data/cities';
import PageHeader from '../components/PageHeader.vue';

const route = useRoute();
const router = useRouter();

const id = computed(() => route.params.id);
const isEdit = computed(() => Boolean(id.value));
const loading = ref(false);
const saving = ref(false);
const skillDraft = ref('');

const form = reactive({
  title: '',
  company: '',
  city: '',
  salary: '',
  employmentType: 'Tam zamanlı',
  description: '',
  skills: [],
  status: 'open'
});

function addSkill() {
  const value = skillDraft.value.trim().replace(/,$/, '').trim();
  if (!value) return;
  if (value.length > 100) {
    ElMessage.warning('Yetkinlik en fazla 100 karakter olabilir');
    return;
  }
  const exists = form.skills.some(
    (skill) => skill.toLocaleLowerCase('tr-TR') === value.toLocaleLowerCase('tr-TR')
  );
  if (!exists) form.skills.push(value);
  skillDraft.value = '';
}

function removeSkill(index) {
  form.skills.splice(index, 1);
}

async function load() {
  if (!isEdit.value) return;

  loading.value = true;
  try {
    const job = await getJob(id.value);
    if (job.source !== 'internal') {
      ElMessage.warning('Bu ilan düzenlenemez');
      router.push({ name: 'job-detail', params: { id: job.id } });
      return;
    }

    form.title = job.title ?? '';
    form.company = job.company ?? '';
    form.city = job.city ?? '';
    form.salary = job.salary ?? '';
    form.employmentType = job.employmentType ?? '';
    form.description = job.description ?? '';
    form.skills = job.skills ?? [];
    form.status = job.status ?? 'open';
  } catch (error) {
    ElMessage.error(error.message);
    router.push({ name: 'jobs' });
  } finally {
    loading.value = false;
  }
}

async function submit() {
  saving.value = true;
  try {
    if (skillDraft.value.trim()) addSkill();
    const payload = {
      title: form.title.trim(),
      company: form.company.trim(),
      city: form.city || undefined,
      salary: form.salary === '' ? undefined : String(form.salary),
      employmentType: form.employmentType || undefined,
      description: form.description || undefined,
      skills: [...new Set(form.skills.map((skill) => skill.trim()).filter(Boolean))],
      status: form.status
    };

    const job = isEdit.value
      ? await updateJob(id.value, payload)
      : await createJob(payload);

    ElMessage.success(isEdit.value ? 'İlan güncellendi' : 'İlan oluşturuldu');
    router.push({ name: 'job-detail', params: { id: job.id } });
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="page page--form">
    <PageHeader
      :title="isEdit ? 'İlan düzenle' : 'Yeni ilan'"
      lead="İlan bilgilerini gir ve yayınla; başvuruları uyum skoruna göre değerlendirebilirsin."
    >
      <template #actions>
        <button type="button" class="btn btn--ghost" @click="router.push({ name: 'jobs' })">Geri</button>
      </template>
    </PageHeader>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 100%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <form v-else @submit.prevent="submit">
      <section class="panel" style="margin-bottom: 18px">
        <div class="panel__head">
          <h2 class="panel__title">Künye</h2>
          <span class="mono small muted">01 / temel</span>
        </div>
        <div class="panel__body stack">
          <div class="field-grid">
            <label class="field">
              <span class="field__label">İlan başlığı</span>
              <input v-model="form.title" class="input" placeholder="Örn. Senior Backend Developer" required />
            </label>
            <label class="field">
              <span class="field__label">Şirket</span>
              <input v-model="form.company" class="input" placeholder="Şirket adı" required />
            </label>
          </div>

          <div class="field-grid">
            <label class="field">
              <span class="field__label">Şehir</span>
              <select v-model="form.city" class="select">
                <option value="">Şehir seç</option>
                <option v-for="city in CITY_OPTIONS" :key="city" :value="city">{{ city }}</option>
              </select>
            </label>
            <label class="field">
              <span class="field__label">Aylık maaş (TRY)</span>
              <input
                v-model="form.salary"
                class="input"
                type="number"
                inputmode="numeric"
                min="0"
                step="1000"
                placeholder="90000"
              />
            </label>
          </div>

          <div class="field-grid">
            <label class="field">
              <span class="field__label">Çalışma tipi</span>
              <input v-model="form.employmentType" class="input" placeholder="Tam zamanlı" />
            </label>
            <label class="field">
              <span class="field__label">Durum</span>
              <select v-model="form.status" class="select">
                <option value="open">Açık</option>
                <option value="closed">Kapalı</option>
              </select>
            </label>
          </div>
        </div>
      </section>

      <section class="panel" style="margin-bottom: 18px">
        <div class="panel__head">
          <h2 class="panel__title">Metin ve yetkinlik</h2>
          <span class="mono small muted">02 / içerik</span>
        </div>
        <div class="panel__body stack">
          <label class="field">
            <span class="field__label">Açıklama</span>
            <textarea
              v-model="form.description"
              class="textarea"
              rows="7"
              placeholder="Rol, sorumluluklar ve aranan yetkinlikler"
            ></textarea>
          </label>

          <div class="field">
            <span class="field__label">Yetkinlikler</span>
            <div v-if="form.skills.length" class="skill-picker__chips">
              <span v-for="(skill, index) in form.skills" :key="`${skill}-${index}`" class="skill-picker__chip">
                {{ skill }}
                <button type="button" aria-label="Yetkinliği kaldır" @click="removeSkill(index)">×</button>
              </span>
            </div>
            <div class="skill-picker__input">
              <input
                v-model="skillDraft"
                class="input"
                maxlength="100"
                placeholder="Yetkinlik yaz (örn. React, C#, AWS)"
                @keydown.enter.prevent="addSkill"
              />
              <button type="button" class="btn btn--sm" @click="addSkill">Ekle</button>
            </div>
            <p class="form-note">İlan gereksinimleri bu yetkinliklerden üretilir; eşleşme skorunu besler.</p>
          </div>
        </div>
      </section>

      <div class="form-actions">
        <button type="button" class="btn btn--ghost" @click="router.push({ name: 'jobs' })">İptal</button>
        <button type="submit" class="btn btn--accent" :disabled="saving">
          {{ saving ? 'Kaydediliyor…' : isEdit ? 'Güncelle' : 'Kaydet' }}
        </button>
      </div>
    </form>
  </div>
</template>
