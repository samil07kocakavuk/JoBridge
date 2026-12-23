<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { createJob, getJob, getMyCompany, importJobFromDocument, updateJob } from '../api';
import { CITY_OPTIONS } from '../data/cities';
import { extractJobSuggestions } from '../utils/jobDescriptionParser';
import PageHeader from '../components/PageHeader.vue';
import SlidingSelect from '../components/SlidingSelect.vue';

const statusSelectOptions = [
  { label: 'Açık', value: 'open' },
  { label: 'Kapalı', value: 'closed' }
];

const route = useRoute();
const router = useRouter();

const id = computed(() => route.params.id);
const isEdit = computed(() => Boolean(id.value));
const loading = ref(false);
const saving = ref(false);
const importingDoc = ref(false);
const docDragOver = ref(false);
const docInputRef = ref(null);
const importedMeta = ref(null);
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

const citySelectOptions = computed(() => {
  const base = [
    { label: 'Şehir seç', value: '' },
    { label: 'Uzaktan', value: 'Uzaktan' },
    ...CITY_OPTIONS.map((city) => ({ label: city, value: city }))
  ];
  const current = String(form.city ?? '').trim();
  if (current && !base.some((opt) => opt.value === current)) {
    base.splice(2, 0, { label: current, value: current });
  }
  return base;
});

const parsedSuggestions = computed(() => extractJobSuggestions(form.title, form.description));

const suggestedCity = computed(() => {
  const c = parsedSuggestions.value.city;
  if (!c || c === form.city) return '';
  return c;
});

const suggestedSalary = computed(() => {
  const s = parsedSuggestions.value.salary;
  if (!s || s === String(form.salary ?? '').trim()) return '';
  return s;
});

const suggestedEmploymentType = computed(() => {
  const e = parsedSuggestions.value.employmentType;
  if (!e || e === form.employmentType.trim()) return '';
  return e;
});

const suggestedSkills = computed(() => {
  const existing = new Set(form.skills.map((s) => s.toLocaleLowerCase('tr-TR')));
  return parsedSuggestions.value.skills.filter((s) => !existing.has(s.toLocaleLowerCase('tr-TR')));
});

function approveCitySuggestion() {
  if (!suggestedCity.value) return;
  form.city = suggestedCity.value;
}

function approveSalarySuggestion() {
  if (!suggestedSalary.value) return;
  form.salary = suggestedSalary.value;
}

function approveEmploymentSuggestion() {
  if (!suggestedEmploymentType.value) return;
  form.employmentType = suggestedEmploymentType.value;
}

function approveSkillSuggestion(skill) {
  const exists = form.skills.some((s) => s.toLocaleLowerCase('tr-TR') === skill.toLocaleLowerCase('tr-TR'));
  if (!exists) form.skills.push(skill);
}

function approveAllSkillSuggestions() {
  for (const skill of suggestedSkills.value) {
    approveSkillSuggestion(skill);
  }
}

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

const ALLOWED_DOC_EXT = /\.(pdf|md|txt|docx)$/i;

async function handleDocumentImport(file) {
  if (!file || importingDoc.value) return;
  if (!ALLOWED_DOC_EXT.test(file.name || '')) {
    ElMessage.error('Sadece PDF, MD, TXT veya DOCX dosyası yükleyebilirsin');
    return;
  }

  importingDoc.value = true;
  try {
    const parsed = await importJobFromDocument(file);
    if (parsed?.title) form.title = parsed.title;
    if (parsed?.company) form.company = parsed.company;
    if (parsed?.city) form.city = parsed.city;
    if (parsed?.salary) form.salary = parsed.salary;
    if (parsed?.employmentType) form.employmentType = parsed.employmentType;
    if (parsed?.description) form.description = parsed.description;
    if (Array.isArray(parsed?.skills)) {
      for (const skill of parsed.skills) {
        approveSkillSuggestion(skill);
      }
    }
    importedMeta.value = {
      filename: file.name,
      source: parsed?.meta?.source || 'heuristic'
    };
    ElMessage.success('İlan bilgileri dökümandan dolduruldu; kontrol edip kaydedebilirsin');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    importingDoc.value = false;
  }
}

async function onDocFileChange(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (file) await handleDocumentImport(file);
}

async function onDocDrop(event) {
  docDragOver.value = false;
  const file = event.dataTransfer?.files?.[0];
  if (file) await handleDocumentImport(file);
}

async function load() {
  if (!isEdit.value) {
    try {
      const company = await getMyCompany();
      if (company) {
        if (!form.company && company.name) form.company = company.name;
        if (!form.city && company.city) form.city = company.city;
      }
    } catch {
      // Prefill is best-effort.
    }
    if (route.query.import === '1') {
      window.setTimeout(() => docInputRef.value?.click(), 120);
    }
    return;
  }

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
            <div class="field">
              <span class="field__label">Şehir</span>
              <SlidingSelect
                v-model="form.city"
                searchable
                search-placeholder="Şehir ara…"
                :options="citySelectOptions"
                aria-label="Şehir"
              />
              <div v-if="suggestedCity" class="suggest-bar">
                <span class="suggest-bar__label">Açıklamadan öneri: <strong>{{ suggestedCity }}</strong></span>
                <button type="button" class="suggest-bar__btn" @click="approveCitySuggestion">Onayla</button>
              </div>
            </div>
            <div class="field">
              <span class="field__label">Aylık maaş</span>
              <input
                v-model="form.salary"
                class="input"
                type="text"
                maxlength="100"
                placeholder="Örn. 90.000 - 125.000 TL"
              />
              <div v-if="suggestedSalary" class="suggest-bar">
                <span class="suggest-bar__label">Açıklamadan öneri: <strong>{{ suggestedSalary }}</strong></span>
                <button type="button" class="suggest-bar__btn" @click="approveSalarySuggestion">Onayla</button>
              </div>
            </div>
          </div>

          <div class="field-grid">
            <div class="field">
              <span class="field__label">Çalışma tipi ve modeli</span>
              <input v-model="form.employmentType" class="input" placeholder="Örn. Tam zamanlı · Hibrit" />
              <div v-if="suggestedEmploymentType" class="suggest-bar">
                <span class="suggest-bar__label">Açıklamadan öneri: <strong>{{ suggestedEmploymentType }}</strong></span>
                <button type="button" class="suggest-bar__btn" @click="approveEmploymentSuggestion">Onayla</button>
              </div>
            </div>
            <div class="field">
              <span class="field__label">Durum</span>
              <SlidingSelect v-model="form.status" :options="statusSelectOptions" aria-label="Durum" />
            </div>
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
            <div v-if="suggestedSkills.length" class="suggest-skills-box">
              <div class="suggest-skills-box__head">
                <span class="suggest-bar__label">Açıklamadan tespit edilen yetkinlikler</span>
                <button type="button" class="suggest-bar__btn" @click="approveAllSkillSuggestions">
                  Tümünü ekle ({{ suggestedSkills.length }})
                </button>
              </div>
              <div class="suggest-skills-box__chips">
                <button
                  v-for="skill in suggestedSkills"
                  :key="skill"
                  type="button"
                  class="suggest-skill-chip"
                  @click="approveSkillSuggestion(skill)"
                >
                  + {{ skill }}
                </button>
              </div>
            </div>
            <p class="form-note">İlan gereksinimleri bu yetkinliklerden üretilir; eşleşme skorunu besler.</p>
          </div>
        </div>
      </section>

      <section v-if="!isEdit" class="panel" style="margin-bottom: 18px">
        <div class="panel__head">
          <h2 class="panel__title">Dökümandan ilan doldur</h2>
          <span class="mono small muted">PDF · MD · TXT · DOCX</span>
        </div>
        <div class="panel__body">
          <input
            ref="docInputRef"
            type="file"
            accept=".pdf,.md,.txt,.docx,application/pdf,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            hidden
            @change="onDocFileChange"
          />
          <div
            class="doc-import-box"
            :class="{ 'is-dragover': docDragOver }"
            role="button"
            tabindex="0"
            @dragover.prevent="docDragOver = true"
            @dragleave="docDragOver = false"
            @drop.prevent="onDocDrop"
            @click="docInputRef?.click()"
            @keydown.enter.prevent="docInputRef?.click()"
            @keydown.space.prevent="docInputRef?.click()"
          >
            <div class="doc-import-box__info">
              <strong v-if="importingDoc">Döküman analiz ediliyor…</strong>
              <strong v-else-if="importedMeta">
                {{ importedMeta.filename }} yüklendi
              </strong>
              <strong v-else>PDF, MD, TXT veya DOCX dosyası yükle</strong>
              <span class="muted small">
                <template v-if="importedMeta">
                  Alanlar {{ importedMeta.source === 'gemini' ? 'yapay zekâ' : 'otomatik analiz' }} ile dolduruldu. Başka dosya seçmek için tıkla.
                </template>
                <template v-else>
                  Sürükle bırak veya tıklayarak seç; başlık, şehir, maaş, açıklama ve yetkinlikler otomatik doldurulur.
                </template>
              </span>
            </div>
            <button type="button" class="btn btn--sm btn--accent" :disabled="importingDoc" @click.stop="docInputRef?.click()">
              {{ importingDoc ? 'Analiz ediliyor…' : importedMeta ? 'Dosya değiştir' : 'Dosya seç' }}
            </button>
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

<style scoped>
.doc-import-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  padding: 14px 16px;
  border: 1.5px dashed var(--line-strong);
  border-radius: var(--radius-control);
  background: var(--surface-2);
  cursor: pointer;
  transition: border-color 150ms ease, background 150ms ease;
}

.doc-import-box:hover,
.doc-import-box:focus-visible,
.doc-import-box.is-dragover {
  border-color: var(--accent);
  background: var(--accent-soft);
  outline: none;
}

.doc-import-box__info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1 1 260px;
}

.suggest-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
  padding: 5px 10px;
  border-radius: var(--radius-control-sm);
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
}

.suggest-bar__label {
  font-size: 0.78rem;
  color: var(--ink-2);
}

.suggest-bar__btn {
  padding: 3px 9px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--accent);
  background: var(--accent);
  color: #ffffff;
  font-size: 0.74rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background 140ms ease;
}

.suggest-bar__btn:hover {
  background: var(--accent-hover);
}

.suggest-skills-box {
  margin-top: 10px;
  padding: 10px 12px;
  border-radius: var(--radius-control);
  background: var(--surface-2);
  border: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.suggest-skills-box__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.suggest-skills-box__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.suggest-skill-chip {
  padding: 4px 10px;
  border-radius: var(--radius-sm);
  border: 1px dashed var(--accent-border);
  background: var(--surface);
  color: var(--accent);
  font-size: 0.78rem;
  font-weight: 600;
  cursor: pointer;
  transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
}

.suggest-skill-chip:hover {
  background: var(--accent);
  border-color: var(--accent);
  color: #ffffff;
}
</style>
