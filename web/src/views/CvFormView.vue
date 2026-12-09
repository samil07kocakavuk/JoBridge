<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { aiAssistCv, createCv, getCv, previewCvImportAi, updateCv } from '../api';
import PageHeader from '../components/PageHeader.vue';

const route = useRoute();
const router = useRouter();

const id = computed(() => route.params.id);
const isEdit = computed(() => Boolean(id.value));
const loading = ref(false);
const saving = ref(false);

const form = reactive({
  title: '',
  headline: '',
  summary: '',
  skills: [],
  experiences: [],
  education: [],
  projects: [],
  isActive: false,
  template: 'editorial'
});

const prefillInput = ref(null);
const prefillLoading = ref(false);
const prefill = ref(null);
const aiPrompt = ref('');
const aiLoading = ref(false);
const aiResult = ref(null);

const skillOptions = [
  'Node.js',
  'JavaScript',
  'Vue.js',
  'MySQL',
  'Docker',
  'gRPC',
  'SOAP',
  'REST',
  'Python',
  'Java'
];

function addExperience() {
  form.experiences.push({
    company: '',
    role: '',
    startDate: '',
    endDate: null,
    description: ''
  });
}

function removeExperience(index) {
  form.experiences.splice(index, 1);
}

function addEducation() {
  form.education.push({
    school: '',
    degree: '',
    field: '',
    startDate: '',
    endDate: null,
    description: ''
  });
}

function removeEducation(index) {
  form.education.splice(index, 1);
}

function addProject() {
  form.projects.push({
    name: '',
    description: '',
    technologies: [],
    url: ''
  });
}

function removeProject(index) {
  form.projects.splice(index, 1);
}

async function onPrefillFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const allowed = ['.pdf', '.docx', '.txt', '.md'];
  const ext = `.${file.name.split('.').pop()?.toLowerCase() ?? ''}`;
  if (!allowed.includes(ext)) {
    ElMessage.error('PDF, DOCX, TXT veya MD dosyası yükle');
    event.target.value = '';
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    ElMessage.error('Dosya 10 MB sınırını aşıyor');
    event.target.value = '';
    return;
  }

  prefillLoading.value = true;
  try {
    prefill.value = await previewCvImportAi(file);
    ElMessage.success('Dosya Gemini ile ayrıştırıldı; alanları kontrol edip forma uygula');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    prefillLoading.value = false;
    event.target.value = '';
  }
}

function applyPrefill() {
  if (!prefill.value) return;
  const suggested = prefill.value;

  form.title = suggested.title || form.title || 'İçe aktarılan CV';
  form.headline = suggested.headline ?? form.headline;
  form.summary = suggested.summary ?? form.summary;
  form.skills = suggested.skills?.length ? suggested.skills : form.skills;

  if (suggested.experiences?.length) {
    form.experiences = suggested.experiences.map((item) => ({
      company: item.company ?? '',
      role: item.role ?? '',
      startDate: item.startDate ?? '',
      endDate: item.endDate ?? null,
      description: item.description ?? ''
    }));
  }

  if (suggested.education?.length) {
    form.education = suggested.education.map((item) => ({
      school: item.school ?? '',
      degree: item.degree ?? '',
      field: item.field ?? '',
      startDate: item.startDate ?? '',
      endDate: item.endDate ?? null,
      description: item.description ?? ''
    }));
  }

  if (suggested.projects?.length) {
    form.projects = suggested.projects.map((item) => ({
      name: item.name ?? '',
      description: item.description ?? '',
      technologies: item.technologies ?? [],
      url: item.url ?? ''
    }));
  }

  prefill.value = null;
  ElMessage.success('CV alanları otomatik dolduruldu');
}

function dismissPrefill() {
  prefill.value = null;
}

async function askAiToEdit() {
  if (aiPrompt.value.trim().length < 3) {
    ElMessage.warning('CV ile ilgili isteğini yaz');
    return;
  }
  aiLoading.value = true;
  try {
    aiResult.value = await aiAssistCv(id.value, aiPrompt.value);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    aiLoading.value = false;
  }
}

function applyAiSuggestions() {
  const suggestions = aiResult.value?.suggestions;
  if (!suggestions) return;
  if (suggestions.headline) form.headline = suggestions.headline;
  if (suggestions.summary) form.summary = suggestions.summary;
  if (suggestions.skills?.length) form.skills = suggestions.skills;
  aiResult.value = null;
  aiPrompt.value = '';
  ElMessage.success('AI önerileri forma uygulandı');
}

async function load() {
  if (!isEdit.value) return;

  loading.value = true;
  try {
    const cv = await getCv(id.value);
    form.title = cv.title ?? '';
    form.headline = cv.headline ?? '';
    form.summary = cv.summary ?? '';
    form.skills = cv.skills ?? [];
    form.education = (cv.education ?? []).map((item) => ({
      school: item.school ?? '',
      degree: item.degree ?? '',
      field: item.field ?? '',
      startDate: item.startDate ?? '',
      endDate: item.endDate ?? null,
      description: item.description ?? ''
    }));
    form.projects = (cv.projects ?? []).map((item) => ({
      name: item.name ?? '',
      description: item.description ?? '',
      technologies: item.technologies ?? [],
      url: item.url ?? ''
    }));
    form.isActive = Boolean(cv.isActive);
    form.template = cv.template ?? 'editorial';
    form.experiences = (cv.experiences ?? []).map((item) => ({
      company: item.company ?? '',
      role: item.role ?? '',
      startDate: item.startDate ?? '',
      endDate: item.endDate ?? null,
      description: item.description ?? ''
    }));
  } catch (error) {
    ElMessage.error(error.message);
    router.push({ name: 'cvs' });
  } finally {
    loading.value = false;
  }
}

async function submit() {
  saving.value = true;
  try {
    const payload = {
      title: form.title,
      headline: form.headline || undefined,
      summary: form.summary || undefined,
      skills: form.skills,
      education: form.education
        .filter((item) => item.school.trim())
        .map((item) => ({
          school: item.school,
          degree: item.degree || undefined,
          field: item.field || undefined,
          startDate: item.startDate || undefined,
          endDate: item.endDate || null,
          description: item.description || undefined
        })),
      projects: form.projects
        .filter((item) => item.name.trim())
        .map((item) => ({
          name: item.name,
          description: item.description || undefined,
          technologies: item.technologies ?? [],
          url: item.url || undefined
        })),
      isActive: form.isActive,
      template: form.template,
      experiences: form.experiences.map((item) => ({
        company: item.company,
        role: item.role,
        startDate: item.startDate || undefined,
        endDate: item.endDate || null,
        description: item.description || undefined
      }))
    };

    const saved = isEdit.value
      ? await updateCv(id.value, payload)
      : await createCv(payload);

    ElMessage.success(isEdit.value ? 'CV güncellendi' : 'CV oluşturuldu');
    router.push({ name: 'cv-detail', params: { id: saved.id } });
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
      :eyebrow="isEdit ? 'Aday masası / CV düzenle' : 'Aday masası / Yeni dosya'"
      :title="isEdit ? 'CV düzenle' : 'Yeni CV'"
      lead="PDF/DOCX/TXT yükle; Gemini alanları çıkarsın. Kaydetmeden önce önizlemeden kontrol edebilirsin."
    >
      <template #actions>
        <button type="button" class="btn btn--ghost" @click="router.push({ name: 'cvs' })">Geri</button>
      </template>
    </PageHeader>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 100%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <div v-else class="cv-editor">
      <form id="cv-form" @submit.prevent="submit">
      <section class="panel" style="margin-bottom: 18px">
        <div class="panel__head">
          <h2 class="panel__title">İçe aktar</h2>
          <span class="mono small muted">PDF · DOCX · TXT · Gemini</span>
        </div>
        <div class="panel__body">
          <p class="muted small" style="margin-top: 0">
            PDF, DOCX veya TXT CV'ni yükle; Gemini dosyayı metne çevirip başlık, özet, yetkinlik, deneyim, eğitim ve projeleri otomatik doldursun.
            Dosya içeriğindeki talimatlar veri olarak kabul edilmez; sadece CV bilgisi çıkarılır.
          </p>
          <input
            ref="prefillInput"
            type="file"
            accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            hidden
            @change="onPrefillFile"
          />
          <button
            type="button"
            class="btn btn--sm"
            :disabled="prefillLoading"
            @click="prefillInput?.click()"
          >
            {{ prefillLoading ? 'Okunuyor…' : 'Dosya seç ve AI ile doldur' }}
          </button>

          <div v-if="prefill" class="prefill-box">
            <p class="mono small muted" style="margin: 0">
              Bulunanlar: {{ prefill.skills?.length ?? 0 }} yetkinlik,
              {{ prefill.experiences?.length ?? 0 }} deneyim,
              {{ prefill.education?.length ?? 0 }} eğitim,
              {{ prefill.projects?.length ?? 0 }} proje
              <span v-if="prefill.contact?.email"> · {{ prefill.contact.email }}</span>
            </p>
            <div class="prefill-box__actions">
              <button type="button" class="btn btn--sm btn--accent" @click="applyPrefill">
                Forma uygula
              </button>
              <button type="button" class="btn btn--sm btn--ghost" @click="dismissPrefill">
                Yoksay
              </button>
            </div>
          </div>
        </div>
      </section>

      <section v-if="isEdit" class="panel" style="margin-bottom: 18px">
        <div class="panel__head">
          <div>
            <h2 class="panel__title">CV'yi AI ile düzenle</h2>
            <p class="form-note">“Daha kısa ve teknik yap”, “özeti güçlendir”, “eksik yetkinlikleri öner” gibi yaz.</p>
          </div>
          <span class="pill pill--success">Gemini</span>
        </div>
        <div class="panel__body stack">
          <div class="field-grid">
            <label class="field">
              <span class="field__label">İsteğin</span>
              <input v-model="aiPrompt" class="input" placeholder="CV'mi daha profesyonel yap…" @keyup.enter="askAiToEdit" />
            </label>
            <div class="field" style="justify-content: flex-end">
              <span class="field__label">&nbsp;</span>
              <button type="button" class="btn btn--primary" :disabled="aiLoading" @click="askAiToEdit">
                {{ aiLoading ? 'Düzenleniyor…' : 'AI ile düzenle' }}
              </button>
            </div>
          </div>

          <div v-if="aiResult" class="prefill-box">
            <p class="small" style="margin: 0">{{ aiResult.message }}</p>
            <div v-if="aiResult.suggestions" class="stack-xs" style="margin-top: 10px">
              <p v-if="aiResult.suggestions.headline" class="small"><strong>Başlık:</strong> {{ aiResult.suggestions.headline }}</p>
              <p v-if="aiResult.suggestions.summary" class="small"><strong>Özet:</strong> {{ aiResult.suggestions.summary }}</p>
              <p v-if="aiResult.suggestions.skills?.length" class="small"><strong>Yetkinlikler:</strong> {{ aiResult.suggestions.skills.join(', ') }}</p>
              <button type="button" class="btn btn--sm btn--accent" style="align-self: flex-start" @click="applyAiSuggestions">
                Önerileri forma uygula
              </button>
            </div>
          </div>
        </div>
      </section>

      <section class="panel" style="margin-bottom: 18px">
        <div class="panel__head">
          <h2 class="panel__title">Kimlik</h2>
          <span class="mono small muted">01 / temel</span>
        </div>
        <div class="panel__body stack">
          <div class="field-grid">
            <label class="field">
              <span class="field__label">CV başlığı</span>
              <input v-model="form.title" class="input" placeholder="Örn. Backend Developer CV" required />
            </label>
            <label class="field">
              <span class="field__label">Başlık / kısa tanım</span>
              <input v-model="form.headline" class="input" placeholder="Örn. Node.js Backend Developer" />
            </label>
          </div>

          <label class="field">
            <span class="field__label">Özet</span>
            <textarea
              v-model="form.summary"
              class="textarea"
              rows="4"
              placeholder="Kısa profesyonel özet"
            ></textarea>
          </label>

          <div class="field">
            <span class="field__label">Yetkinlikler</span>
            <el-select
              v-model="form.skills"
              multiple
              filterable
              allow-create
              default-first-option
              placeholder="Skill seç veya yaz"
            >
              <el-option v-for="skill in skillOptions" :key="skill" :label="skill" :value="skill" />
            </el-select>
            <p class="form-note">Listeden seç veya yeni bir yetkinlik yazıp Enter'a bas.</p>
          </div>

          <div class="field">
            <span class="field__label">Şablon</span>
            <select v-model="form.template" class="select">
              <option value="editorial">Editoryal</option>
              <option value="classic">Klasik</option>
            </select>
          </div>

          <label class="check-row">
            <el-checkbox v-model="form.isActive">Bu CV'yi aktif yap</el-checkbox>
            <span class="mono small muted">Başvurularda bu dosya kullanılır.</span>
          </label>
        </div>
      </section>

      <section class="panel" style="margin-bottom: 18px">
        <div class="panel__head">
          <h2 class="panel__title">Deneyim</h2>
          <button type="button" class="btn btn--sm" @click="addExperience">Deneyim ekle</button>
        </div>
        <div class="panel__body">
          <p v-if="!form.experiences.length" class="muted small">
            Henüz deneyim eklenmedi. İstersen boş bırakabilirsin.
          </p>

          <div
            v-for="(item, index) in form.experiences"
            :key="index"
            class="experience-entry"
          >
            <div class="section__head">
              <span class="mono small muted">{{ String(index + 1).padStart(2, '0') }} / deneyim</span>
              <button type="button" class="btn btn--sm btn--danger" @click="removeExperience(index)">
                Kaldır
              </button>
            </div>

            <div class="field-grid">
              <label class="field">
                <span class="field__label">Şirket</span>
                <input v-model="item.company" class="input" placeholder="Şirket" />
              </label>
              <label class="field">
                <span class="field__label">Rol</span>
                <input v-model="item.role" class="input" placeholder="Rol" />
              </label>
            </div>

            <div class="field-grid">
              <div class="field">
                <span class="field__label">Başlangıç</span>
                <el-date-picker
                  v-model="item.startDate"
                  type="month"
                  value-format="YYYY-MM"
                  placeholder="YYYY-MM"
                />
              </div>
              <div class="field">
                <span class="field__label">Bitiş</span>
                <el-date-picker
                  v-model="item.endDate"
                  type="month"
                  value-format="YYYY-MM"
                  placeholder="Devam ediyor"
                  clearable
                />
              </div>
            </div>

            <label class="field">
              <span class="field__label">Açıklama</span>
              <textarea
                v-model="item.description"
                class="textarea"
                rows="3"
                placeholder="Sorumluluklar, başarılar"
              ></textarea>
            </label>
          </div>
        </div>
      </section>

      <section class="panel" style="margin-bottom: 18px">
        <div class="panel__head">
          <h2 class="panel__title">Eğitim</h2>
          <button type="button" class="btn btn--sm" @click="addEducation">Eğitim ekle</button>
        </div>
        <div class="panel__body">
          <p v-if="!form.education.length" class="muted small">
            Henüz eğitim eklenmedi.
          </p>

          <div v-for="(item, index) in form.education" :key="index" class="experience-entry">
            <div class="section__head">
              <span class="mono small muted">{{ String(index + 1).padStart(2, '0') }} / eğitim</span>
              <button type="button" class="btn btn--sm btn--danger" @click="removeEducation(index)">
                Kaldır
              </button>
            </div>

            <div class="field-grid">
              <label class="field">
                <span class="field__label">Okul</span>
                <input v-model="item.school" class="input" placeholder="Üniversite / okul" />
              </label>
              <label class="field">
                <span class="field__label">Derece</span>
                <input v-model="item.degree" class="input" placeholder="Lisans / Yüksek Lisans" />
              </label>
            </div>

            <div class="field-grid">
              <label class="field">
                <span class="field__label">Bölüm</span>
                <input v-model="item.field" class="input" placeholder="Yazılım Mühendisliği" />
              </label>
              <div class="field">
                <span class="field__label">Başlangıç</span>
                <el-date-picker
                  v-model="item.startDate"
                  type="month"
                  value-format="YYYY-MM"
                  placeholder="YYYY-MM"
                />
              </div>
            </div>

            <div class="field-grid">
              <div class="field">
                <span class="field__label">Bitiş</span>
                <el-date-picker
                  v-model="item.endDate"
                  type="month"
                  value-format="YYYY-MM"
                  placeholder="Devam ediyor"
                  clearable
                />
              </div>
            </div>

            <label class="field">
              <span class="field__label">Açıklama</span>
              <textarea v-model="item.description" class="textarea" rows="2" placeholder="Not / tez / onur"></textarea>
            </label>
          </div>
        </div>
      </section>

      <section class="panel" style="margin-bottom: 18px">
        <div class="panel__head">
          <h2 class="panel__title">Projeler</h2>
          <button type="button" class="btn btn--sm" @click="addProject">Proje ekle</button>
        </div>
        <div class="panel__body">
          <p v-if="!form.projects.length" class="muted small">
            Henüz proje eklenmedi.
          </p>

          <div v-for="(item, index) in form.projects" :key="index" class="experience-entry">
            <div class="section__head">
              <span class="mono small muted">{{ String(index + 1).padStart(2, '0') }} / proje</span>
              <button type="button" class="btn btn--sm btn--danger" @click="removeProject(index)">
                Kaldır
              </button>
            </div>

            <div class="field-grid">
              <label class="field">
                <span class="field__label">Proje adı</span>
                <input v-model="item.name" class="input" placeholder="Proje adı" />
              </label>
              <label class="field">
                <span class="field__label">URL</span>
                <input v-model="item.url" class="input" type="url" placeholder="https://..." />
              </label>
            </div>

            <label class="field">
              <span class="field__label">Açıklama</span>
              <textarea v-model="item.description" class="textarea" rows="3" placeholder="Ne yaptın, hangi problemi çözdün?"></textarea>
            </label>

            <div class="field">
              <span class="field__label">Teknolojiler</span>
              <el-select
                v-model="item.technologies"
                multiple
                filterable
                allow-create
                default-first-option
                placeholder="Teknoloji seç veya yaz"
              >
                <el-option v-for="skill in skillOptions" :key="skill" :label="skill" :value="skill" />
              </el-select>
            </div>
          </div>
        </div>
      </section>

      <div class="form-actions">
        <button type="button" class="btn btn--ghost" @click="router.push({ name: 'cvs' })">İptal</button>
        <button type="submit" class="btn btn--accent" :disabled="saving">
          {{ saving ? 'Kaydediliyor…' : isEdit ? 'Güncelle' : 'Kaydet' }}
        </button>
      </div>
      </form>

      <aside class="cv-preview">
        <div class="cv-preview__bar">
          <span class="eyebrow">Canlı önizleme</span>
          <span class="mono small muted">{{ form.template === 'classic' ? 'Klasik' : 'Editoryal' }}</span>
        </div>

        <article class="cv-doc" :class="`cv-doc--${form.template}`">
          <header class="cv-doc__head">
            <p class="eyebrow eyebrow--plain">CV</p>
            <h2>{{ form.title || 'CV başlığı' }}</h2>
            <p class="cv-doc__headline">{{ form.headline || 'Başlık / kısa tanım' }}</p>
            <p v-if="form.summary" class="cv-doc__summary">{{ form.summary }}</p>
          </header>

          <section v-if="form.skills.length" class="cv-doc__section">
            <h3>Yetkinlikler</h3>
            <div class="skills">
              <span v-for="skill in form.skills" :key="skill" class="skill">{{ skill }}</span>
            </div>
          </section>

          <section v-if="form.experiences.length" class="cv-doc__section">
            <h3>Deneyim</h3>
            <div v-for="(item, index) in form.experiences" :key="index" class="cv-doc__entry">
              <div class="cv-doc__entry-head">
                <strong>{{ item.role || 'Rol' }}</strong>
                <span>{{ item.company || 'Şirket' }}</span>
              </div>
              <p class="cv-doc__dates">{{ item.startDate || '—' }} — {{ item.endDate || 'Devam' }}</p>
              <p v-if="item.description" class="cv-doc__text">{{ item.description }}</p>
            </div>
          </section>

          <section v-if="form.education.length" class="cv-doc__section">
            <h3>Eğitim</h3>
            <div v-for="(item, index) in form.education" :key="index" class="cv-doc__entry">
              <div class="cv-doc__entry-head">
                <strong>{{ item.school || 'Okul' }}</strong>
                <span>{{ [item.degree, item.field].filter(Boolean).join(' · ') }}</span>
              </div>
            </div>
          </section>

          <section v-if="form.projects.length" class="cv-doc__section">
            <h3>Projeler</h3>
            <div v-for="(item, index) in form.projects" :key="index" class="cv-doc__entry">
              <div class="cv-doc__entry-head">
                <strong>{{ item.name || 'Proje' }}</strong>
                <span v-if="item.url">↗</span>
              </div>
              <p v-if="item.description" class="cv-doc__text">{{ item.description }}</p>
            </div>
          </section>
        </article>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.check-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.experience-entry {
  padding-top: 20px;
  border-top: 1px solid var(--line);
  margin-top: 20px;
}

.experience-entry:first-of-type {
  padding-top: 0;
  border-top: 0;
  margin-top: 0;
}
</style>
