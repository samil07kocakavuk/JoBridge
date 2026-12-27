<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  createJob,
  getJob,
  getMyCompany,
  importJobFromDocument,
  parseJobFromText,
  updateJob
} from '../api';
import { extractJobSuggestions } from '../utils/jobDescriptionParser';
import { formatAddressByCountry } from '../utils/addressFormat';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import SlidingSelect from '../components/SlidingSelect.vue';
import AddressFields from '../components/AddressFields.vue';

const statusSelectOptions = [
  { label: 'Açık', value: 'open' },
  { label: 'Kapalı', value: 'closed' }
];

const WORK_TYPE_OPTIONS = [
  { label: 'Tam zamanlı', value: 'Tam zamanlı' },
  { label: 'Yarı zamanlı', value: 'Yarı zamanlı' },
  { label: 'Staj', value: 'Staj' },
  { label: 'Sözleşmeli', value: 'Sözleşmeli' },
  { label: 'Freelance', value: 'Freelance' }
];

const WORK_MODEL_OPTIONS = [
  { label: 'İş yerinde', value: 'İş yerinde' },
  { label: 'Hibrit', value: 'Hibrit' },
  { label: 'Uzaktan', value: 'Uzaktan' }
];

const route = useRoute();
const router = useRouter();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();

const id = computed(() => route.params.id);
const isEdit = computed(() => Boolean(id.value));
const loading = ref(false);
const saving = ref(false);
const importingDoc = ref(false);
const parsingImportText = ref(false);
const analyzingDescription = ref(false);
const analyzeDoneBadge = ref(false);
const docDragOver = ref(false);
const docInputRef = ref(null);
const importedMeta = ref(null);
const importDrawerOpen = ref(false);
const importDrawerRef = ref(null);
const importMode = ref('file');
const importRawText = ref('');
const skillDraft = ref('');
const companyInfo = ref(null);
const selectedCompanyAddressId = ref('primary');
const lastAnalyzeSummary = ref('');

let analyzeBadgeTimer = null;
const pendingSkillEntries = [];

function clearPendingSkillTimers({ flush = false } = {}) {
  while (pendingSkillEntries.length) {
    const entry = pendingSkillEntries.shift();
    window.clearTimeout(entry.timerId);
    if (flush) addSkillValue(entry.skill);
  }
}

const workType = ref('Tam zamanlı');
const workModel = ref('Hibrit');
const isRemoteModel = computed(() => workModel.value === 'Uzaktan');

const form = reactive({
  title: '',
  company: '',
  salary: '',
  openings: 1,
  description: '',
  skills: [],
  status: 'open',
  workplace: {
    id: '',
    label: '',
    country: 'Türkiye',
    region: '',
    city: '',
    district: '',
    postalCode: '',
    address: ''
  }
});

const savedCompanyAddresses = computed(() => companyInfo.value?.addresses ?? []);

const combinedEmploymentType = computed(() =>
  [workType.value, workModel.value].filter(Boolean).join(' · ')
);

function parseEmploymentTypeParts(raw) {
  const value = String(raw ?? '');
  const lower = value.toLocaleLowerCase('tr-TR');
  let nextType = 'Tam zamanlı';
  if (/yarı\s*zamanlı|part[\s-]?time/.test(lower)) nextType = 'Yarı zamanlı';
  else if (/staj/.test(lower)) nextType = 'Staj';
  else if (/sözleşmeli|contract/.test(lower)) nextType = 'Sözleşmeli';
  else if (/freelance/.test(lower)) nextType = 'Freelance';

  let nextModel = 'Hibrit';
  if (/uzaktan|remote/.test(lower)) nextModel = 'Uzaktan';
  else if (/iş\s*yerinde|yerinde|on[\s-]?site|ofis/.test(lower)) nextModel = 'İş yerinde';
  else if (/hibrit|hybrid/.test(lower)) nextModel = 'Hibrit';

  return { workType: nextType, workModel: nextModel };
}

function applyCompanyAddress(addr) {
  if (!addr) return;
  selectedCompanyAddressId.value = addr.id || 'custom';
  Object.assign(form.workplace, {
    id: addr.id || '',
    label: addr.label || '',
    country: addr.country || 'Türkiye',
    region: addr.region || '',
    city: addr.city || '',
    district: addr.district || '',
    postalCode: addr.postalCode || '',
    address: addr.address || ''
  });
}

function chooseCustomAddress() {
  selectedCompanyAddressId.value = 'custom';
  Object.assign(form.workplace, {
    id: '',
    label: '',
    country: form.workplace.country || 'Türkiye',
    region: '',
    city: '',
    district: '',
    postalCode: '',
    address: ''
  });
}

function addSkillValue(raw) {
  const value = String(raw ?? '').trim().replace(/,$/, '').trim();
  if (!value) return false;
  if (value.length > 100) return false;
  const exists = form.skills.some(
    (skill) => skill.toLocaleLowerCase('tr-TR') === value.toLocaleLowerCase('tr-TR')
  );
  if (exists) return false;
  form.skills.push(value);
  return true;
}

function addSkill() {
  const value = skillDraft.value.trim().replace(/,$/, '').trim();
  if (!value) return;
  if (value.length > 100) {
    ElMessage.warning('Yetkinlik en fazla 100 karakter olabilir');
    return;
  }
  addSkillValue(value);
  skillDraft.value = '';
}

function removeSkill(index) {
  form.skills.splice(index, 1);
}

function applyParsedJobFields(parsed, { overwriteDescription = false } = {}) {
  if (!parsed) return { addedSkills: 0 };

  if (parsed.title && (!form.title.trim() || overwriteDescription)) {
    form.title = parsed.title;
  }
  if (parsed.salary && (!form.salary.trim() || overwriteDescription)) {
    form.salary = parsed.salary;
  }
  if (parsed.employmentType) {
    const parts = parseEmploymentTypeParts(parsed.employmentType);
    workType.value = parts.workType;
    workModel.value = parts.workModel;
  }
  if (parsed.city) {
    if (String(parsed.city).toLocaleLowerCase('tr-TR') === 'uzaktan') {
      workModel.value = 'Uzaktan';
    } else if (!isRemoteModel.value) {
      if (form.workplace.city !== parsed.city) {
        Object.assign(form.workplace, {
          id: '',
          label: '',
          region: '',
          city: parsed.city,
          district: '',
          postalCode: '',
          address: ''
        });
      }
      selectedCompanyAddressId.value = 'custom';
    }
  }
  if (overwriteDescription && parsed.description) {
    form.description = parsed.description;
  }

  clearPendingSkillTimers({ flush: true });
  let addedSkills = 0;
  if (Array.isArray(parsed.skills)) {
    const seen = new Set(form.skills.map((existing) => existing.toLocaleLowerCase('tr-TR')));
    parsed.skills.forEach((skill, idx) => {
      const normalized = String(skill ?? '').trim().replace(/,$/, '').trim();
      if (!normalized || normalized.length > 100) return;
      const lower = normalized.toLocaleLowerCase('tr-TR');
      if (!seen.has(lower)) {
        seen.add(lower);
        addedSkills += 1;
      }
      const entry = { skill: normalized, timerId: 0 };
      entry.timerId = window.setTimeout(() => {
        const entryIdx = pendingSkillEntries.indexOf(entry);
        if (entryIdx >= 0) pendingSkillEntries.splice(entryIdx, 1);
        addSkillValue(entry.skill);
      }, Math.min(idx * 45, 360));
      pendingSkillEntries.push(entry);
    });
  }
  return { addedSkills };
}

async function analyzeDescription() {
  if (analyzingDescription.value) return;
  const text = form.description.trim();
  if (!text) {
    ElMessage.info('Analiz etmek için önce ilan açıklaması yazın');
    return;
  }

  analyzingDescription.value = true;
  analyzeDoneBadge.value = false;
  lastAnalyzeSummary.value = '';
  try {
    let parsed = null;
    if (text.length >= 15) {
      parsed = await parseJobFromText(`${form.title ? `${form.title}\n` : ''}${text}`).catch(() => null);
    }
    if (!parsed) {
      parsed = extractJobSuggestions(form.title, text);
    }
    const { addedSkills } = applyParsedJobFields(parsed, { overwriteDescription: false });
    lastAnalyzeSummary.value = addedSkills
      ? `${addedSkills} yeni yetkinlik ve ilan detayları eklendi`
      : 'Mevcut açıklama ile alanlar güncellendi';
    analyzeDoneBadge.value = true;
    if (analyzeBadgeTimer) window.clearTimeout(analyzeBadgeTimer);
    analyzeBadgeTimer = window.setTimeout(() => {
      analyzeDoneBadge.value = false;
    }, 2400);
  } finally {
    analyzingDescription.value = false;
  }
}

function onDescriptionKeydown(event) {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    void analyzeDescription();
  }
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
    applyParsedJobFields(parsed, { overwriteDescription: true });
    importedMeta.value = {
      filename: file.name,
      source: parsed?.meta?.source || 'heuristic'
    };
    ElMessage.success('İlan bilgileri dökümandan dolduruldu');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    importingDoc.value = false;
  }
}

async function handleTextImport() {
  const text = importRawText.value.trim();
  if (text.length < 10) {
    ElMessage.warning('Metinden doldurmak için en az 10 karakter yazın');
    return;
  }
  parsingImportText.value = true;
  try {
    const parsed = await parseJobFromText(text).catch(() => extractJobSuggestions('', text));
    applyParsedJobFields(parsed, { overwriteDescription: true });
    importedMeta.value = {
      filename: 'Yapıştırılan metin',
      source: parsed?.meta?.source || 'heuristic'
    };
    ElMessage.success('İlan alanları metinden dolduruldu');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    parsingImportText.value = false;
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

function goBack() {
  router.push({ name: 'employer-jobs' });
}

watch(
  () => form.workplace,
  () => {
    if (selectedCompanyAddressId.value !== 'custom') {
      const matched = savedCompanyAddresses.value.find((a) => a.id === selectedCompanyAddressId.value);
      if (
        matched &&
        (matched.country !== form.workplace.country ||
          matched.region !== form.workplace.region ||
          matched.city !== form.workplace.city ||
          matched.district !== form.workplace.district ||
          matched.postalCode !== form.workplace.postalCode ||
          matched.address !== form.workplace.address)
      ) {
        selectedCompanyAddressId.value = 'custom';
      }
    }
  },
  { deep: true }
);

watch(importDrawerOpen, async (open) => {
  if (!open || typeof window === 'undefined' || window.innerWidth > 960) return;
  await nextTick();
  importDrawerRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

async function load() {
  try {
    companyInfo.value = await getMyCompany();
    if (companyInfo.value?.name) {
      form.company = companyInfo.value.name;
    }
  } catch {
    companyInfo.value = null;
  }

  if (!isEdit.value) {
    const primary =
      companyInfo.value?.addresses?.find((item) => item.isPrimary) ||
      companyInfo.value?.addresses?.[0] ||
      null;
    if (primary) {
      applyCompanyAddress(primary);
    } else if (companyInfo.value?.city) {
      form.workplace.city = companyInfo.value.city;
      form.workplace.district = companyInfo.value.district || '';
      form.workplace.address = companyInfo.value.address || '';
      form.workplace.country = companyInfo.value.country || 'Türkiye';
    }
    if (route.query.import === '1') {
      importDrawerOpen.value = true;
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
    form.company = companyInfo.value?.name || job.company || '';
    form.salary = job.salary ?? '';
    form.openings = Math.max(1, Number(job.openings ?? 1));
    form.description = job.description ?? '';
    form.skills = job.skills ?? [];
    form.status = job.status ?? 'open';

    const parts = parseEmploymentTypeParts(job.employmentType);
    workType.value = parts.workType;
    workModel.value = parts.workModel;

    if (job.workplaceAddress?.isRemote || String(job.city ?? '').toLocaleLowerCase('tr-TR') === 'uzaktan') {
      workModel.value = 'Uzaktan';
    } else if (job.workplaceAddress) {
      applyCompanyAddress(job.workplaceAddress);
      if (!savedCompanyAddresses.value.some((a) => a.id === job.workplaceAddress.id)) {
        selectedCompanyAddressId.value = 'custom';
      }
    } else if (job.city) {
      Object.assign(form.workplace, {
        id: '',
        label: '',
        region: '',
        city: job.city,
        district: '',
        postalCode: '',
        address: ''
      });
      selectedCompanyAddressId.value = 'custom';
    }
  } catch (error) {
    ElMessage.error(error.message);
    router.push({ name: 'employer-jobs' });
  } finally {
    loading.value = false;
  }
}

async function submit() {
  if (saving.value || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail(isEdit.value ? 'İlanı güncellemek' : 'İlanı yayınlamak'))) return;

  if (!isRemoteModel.value && !form.workplace.city.trim()) {
    ElMessage.warning('Lütfen iş yeri şehri ve adres bilgisi girin ya da çalışma modelini Uzaktan seçin');
    return;
  }

  saving.value = true;
  try {
    if (skillDraft.value.trim()) addSkill();
    clearPendingSkillTimers({ flush: true });

    const workplaceAddress = isRemoteModel.value
      ? { isRemote: true, city: 'Uzaktan' }
      : {
          id: form.workplace.id || undefined,
          label: form.workplace.label || '',
          isRemote: false,
          country: form.workplace.country || '',
          region: form.workplace.region || '',
          city: form.workplace.city || '',
          district: form.workplace.district || '',
          postalCode: form.workplace.postalCode || '',
          address: form.workplace.address || ''
        };

    const payload = {
      title: form.title.trim(),
      company: form.company.trim() || companyInfo.value?.name || undefined,
      city: isRemoteModel.value ? 'Uzaktan' : form.workplace.city.trim() || undefined,
      workplaceAddress,
      salary: form.salary === '' ? undefined : String(form.salary),
      employmentType: combinedEmploymentType.value || undefined,
      openings: Math.max(1, Math.min(999, Number(form.openings) || 1)),
      description: form.description || undefined,
      skills: [...new Set(form.skills.map((skill) => skill.trim()).filter(Boolean))],
      ...(isEdit.value ? { status: form.status } : {})
    };

    const job = isEdit.value
      ? await updateJob(id.value, payload)
      : await createJob(payload);

    ElMessage.success(isEdit.value ? 'İlan güncellendi' : 'İlan oluşturuldu');
    router.push({ name: 'job-detail', params: { id: job.id } });
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    saving.value = false;
  }
}

onMounted(load);

onBeforeUnmount(() => {
  clearPendingSkillTimers({ flush: false });
  if (analyzeBadgeTimer) {
    window.clearTimeout(analyzeBadgeTimer);
    analyzeBadgeTimer = null;
  }
});

const { t } = useLocale();
</script>

<template>
  <div class="page page--job-form">
    <div class="job-form-bar">
      <button
        type="button"
        class="btn--icon-plain job-form-back"
        :aria-label="t('ui.geri_don_wx9k')"
        :title="t('ui.geri_don_wx9k')"
        @click="goBack"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m15 18-6-6 6-6" />
        </svg>
      </button>

      <div v-if="!isEdit" class="job-form-bar__actions">
        <button
          type="button"
          class="btn btn--sm"
          :class="importDrawerOpen ? 'btn--primary' : 'btn--ghost'"
          @click="importDrawerOpen = !importDrawerOpen"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <path d="M12 18v-6" />
            <path d="m9 15 3-3 3 3" />
          </svg>
          <span>{{ importDrawerOpen ? 'Paneli kapat' : 'Döküman / Metinden Doldur' }}</span>
        </button>
      </div>
    </div>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 100%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <div v-else class="job-form-shell" :class="{ 'has-drawer': !isEdit && importDrawerOpen }">
      <form class="job-form-main" @submit.prevent="submit">
        <section class="panel" style="margin-bottom: 18px">
          <div class="panel__head">
            <h2 class="panel__title">İlan Bilgileri</h2>
          </div>
          <div class="panel__body stack">
            <div class="field-grid">
              <label class="field">
                <span class="field__label">İlan başlığı</span>
                <input v-model="form.title" class="input" placeholder="Örn. Senior Backend Developer" required />
              </label>

              <div class="field">
                <span class="field__label">{{ t('ui.sirket_pbd2') }}</span>
                <div class="locked-company-field" title="İlanlar yalnızca kayıtlı şirketiniz adına yayınlanabilir">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="3" y="11" width="18" height="11" rx="2" />
                    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                  </svg>
                  <span>{{ form.company || 'Şirket Profilim' }}</span>
                </div>
              </div>
            </div>

            <div class="field-grid">
              <div class="field">
                <span class="field__label">Çalışma tipi</span>
                <SlidingSelect v-model="workType" :options="WORK_TYPE_OPTIONS" aria-label="Çalışma tipi" />
              </div>

              <div class="field">
                <span class="field__label">Çalışma modeli</span>
                <SlidingSelect v-model="workModel" :options="WORK_MODEL_OPTIONS" aria-label="Çalışma modeli" />
              </div>
            </div>

            <div class="field-grid">
              <label class="field">
                <span class="field__label">Aylık maaş <span class="muted small">{{ t('ui.opsiyonel_hg79') }}</span></span>
                <input
                  v-model="form.salary"
                  class="input"
                  type="text"
                  maxlength="100"
                  placeholder="Örn. 90.000 - 125.000 TL"
                />
              </label>

              <label class="field">
                <span class="field__label">Alınacak kişi sayısı</span>
                <input
                  v-model.number="form.openings"
                  class="input"
                  type="number"
                  min="1"
                  max="999"
                  step="1"
                  placeholder="1"
                />
              </label>

              <div v-if="isEdit" class="field">
                <span class="field__label">Durum</span>
                <SlidingSelect v-model="form.status" :options="statusSelectOptions" aria-label="Durum" />
              </div>
            </div>

            <div v-if="!isRemoteModel" class="workplace-collapse">
              <div class="workplace-collapse__inner">
                <div class="workplace-card">
                  <div class="workplace-card__head">
                    <span class="field__label" style="margin: 0">İş Yeri Adresi</span>
                    <span class="small muted">Adayların çalışma konumunu görmesi için gerekli</span>
                  </div>

                  <div v-if="savedCompanyAddresses.length" class="workplace-presets">
                    <button
                      v-for="addr in savedCompanyAddresses"
                      :key="addr.id"
                      type="button"
                      class="workplace-preset-btn"
                      :class="{ 'is-active': selectedCompanyAddressId === addr.id }"
                      @click="applyCompanyAddress(addr)"
                    >
                      <span v-if="addr.isPrimary" class="workplace-preset-btn__tag">Ana adres</span>
                      <span>{{ addr.label || addr.city || formatAddressByCountry(addr) }}</span>
                    </button>
                    <button
                      type="button"
                      class="workplace-preset-btn"
                      :class="{ 'is-active': selectedCompanyAddressId === 'custom' }"
                      @click="chooseCustomAddress"
                    >
                      <span>Farklı adres gir</span>
                    </button>
                  </div>

                  <AddressFields
                    v-model="form.workplace"
                    address-placeholder="İş yeri açık adresi (bina, cadde, sokak)…"
                  />
                </div>
              </div>
            </div>

            <p v-if="isRemoteModel" class="form-note" style="margin: 0">
              Uzaktan çalışma modeli seçildiği için iş yeri adres bilgisi istenmez.
            </p>
          </div>
        </section>

        <section class="panel" style="margin-bottom: 18px">
          <div class="panel__head">
            <h2 class="panel__title">İçerik ve Yetkinlikler</h2>
          </div>
          <div class="panel__body stack">
            <div class="field">
              <label for="job-form-description" class="field__label">{{ t('ui.aciklama_bs7z') }}</label>
              <div class="desc-composer" :class="{ 'is-analyzing': analyzingDescription }">
                <textarea
                  id="job-form-description"
                  v-model="form.description"
                  class="desc-composer__input"
                  rows="5"
                  placeholder="Rol, sorumluluklar ve aranan yetkinlikleri yazın… Ctrl+Enter (veya sağ alttaki buton) ile alanları ve yetkinlikleri otomatik analiz edebilirsiniz."
                  @keydown="onDescriptionKeydown"
                ></textarea>
                <div class="desc-composer__foot">
                  <span class="desc-composer__hint">
                    <template v-if="lastAnalyzeSummary && analyzeDoneBadge">
                      {{ lastAnalyzeSummary }}
                    </template>
                    <template v-else>
                      Enter · Analiz et · Shift+Enter · Yeni satır
                    </template>
                  </span>
                  <button
                    type="button"
                    class="desc-analyze-btn"
                    :class="{ 'is-loading': analyzingDescription, 'is-done': analyzeDoneBadge }"
                    :disabled="analyzingDescription || !form.description.trim()"
                    @click="analyzeDescription"
                  >
                    <span v-if="analyzingDescription" class="desc-analyze-btn__spinner" aria-hidden="true"></span>
                    <svg
                      v-else-if="analyzeDoneBadge"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.4"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                    <svg
                      v-else
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 3v3" />
                      <path d="M18.364 5.636 16.24 7.76" />
                      <path d="M21 12h-3" />
                      <path d="M5.636 5.636 7.76 7.76" />
                      <path d="M6 12H3" />
                      <path d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                      <path d="M12 18v3" />
                    </svg>
                    <span>
                      {{ analyzingDescription ? 'Analiz ediliyor…' : analyzeDoneBadge ? 'Analiz edildi' : 'Analiz et' }}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            <div class="field">
              <label for="job-form-skill-draft" class="field__label">Yetkinlikler</label>
              <div class="skill-picker__input">
                <input
                  id="job-form-skill-draft"
                  v-model="skillDraft"
                  class="input"
                  maxlength="100"
                  placeholder="Yetkinlik yaz (örn. React, C#, AWS)"
                  @keydown.enter.prevent="addSkill"
                />
                <button
                  type="button"
                  class="skill-add-btn"
                  aria-label="Yetkinlik ekle"
                  title="Yetkinlik ekle"
                  :disabled="!skillDraft.trim()"
                  @click="addSkill"
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M12 5v14" />
                    <path d="M5 12h14" />
                  </svg>
                </button>
              </div>

              <TransitionGroup v-if="form.skills.length" name="skill-pop" tag="div" class="skill-picker__chips">
                <span v-for="(skill, index) in form.skills" :key="skill" class="job-skill-chip">
                  <span>{{ skill }}</span>
                  <button
                    type="button"
                    class="job-skill-chip__del"
                    aria-label="Yetkinliği kaldır"
                    @click="removeSkill(index)"
                  >
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M18 6 6 18" />
                      <path d="m6 6 12 12" />
                    </svg>
                  </button>
                </span>
              </TransitionGroup>

              <p class="form-note">Açıklamayı analiz ederek veya yazarak aranan yetkinlikleri ekleyebilirsin.</p>
            </div>
          </div>
        </section>

        <div class="form-actions">
          <button type="button" class="btn btn--ghost" @click="goBack">İptal</button>
          <button type="submit" class="btn btn--accent" :disabled="saving">
            {{ saving ? 'Kaydediliyor…' : isEdit ? 'Güncelle' : 'İlanı Yayınla' }}
          </button>
        </div>
      </form>

      <Transition name="drawer-slide">
        <aside v-if="!isEdit && importDrawerOpen" ref="importDrawerRef" class="job-import-drawer" aria-label="Döküman veya metinden ilan doldur">
          <div class="panel">
            <div class="panel__head">
              <h3 class="panel__title">Otomatik İlan Doldur</h3>
              <button
                type="button"
                class="btn--icon-plain"
                aria-label="Paneli kapat"
                @click="importDrawerOpen = false"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>

            <div class="panel__body stack">
              <div class="mode" role="tablist" aria-label="İçe aktarma yöntemi">
                <button
                  type="button"
                  role="tab"
                  :aria-selected="importMode === 'file'"
                  :class="{ 'is-active': importMode === 'file' }"
                  @click="importMode = 'file'"
                >
                  Döküman Yükle
                </button>
                <button
                  type="button"
                  role="tab"
                  :aria-selected="importMode === 'text'"
                  :class="{ 'is-active': importMode === 'text' }"
                  @click="importMode = 'text'"
                >
                  Metin Yapıştır
                </button>
              </div>

              <div v-if="importMode === 'file'" class="stack-sm">
                <label for="job-form-doc-file" class="sr-only">İlan belgesi seç</label>
                <input
                  id="job-form-doc-file"
                  ref="docInputRef"
                  type="file"
                  accept=".pdf,.md,.txt,.docx,application/pdf,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  hidden
                  @change="onDocFileChange"
                />
                <button
                  type="button"
                  class="doc-dropzone"
                  :class="{ 'is-dragover': docDragOver }"
                  :disabled="importingDoc"
                  @dragover.prevent="docDragOver = true"
                  @dragleave="docDragOver = false"
                  @drop.prevent="onDocDrop"
                  @click="docInputRef?.click()"
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                  <strong v-if="importingDoc">Döküman analiz ediliyor…</strong>
                  <strong v-else-if="importedMeta">{{ importedMeta.filename }} yüklendi</strong>
                  <strong v-else>Dosyayı sürükle veya seç</strong>
                  <span class="small muted">PDF, MD, TXT veya DOCX · başlık, konum, maaş ve yetkinlikler otomatik aktarılır</span>
                  <span class="btn btn--sm btn--primary" aria-hidden="true">
                    {{ importingDoc ? 'Analiz ediliyor…' : 'Dosya seç' }}
                  </span>
                </button>
              </div>

              <div v-else class="stack-sm">
                <label class="field">
                  <span class="field__label">İlan metni</span>
                  <textarea
                    v-model="importRawText"
                    class="textarea"
                    rows="6"
                    placeholder="Var olan ilan metnini, iş tanımını veya notlarını buraya yapıştır…"
                  ></textarea>
                </label>
                <button
                  type="button"
                  class="btn btn--primary btn--block"
                  :disabled="parsingImportText || !importRawText.trim()"
                  @click="handleTextImport"
                >
                  {{ parsingImportText ? 'Alanlar çıkarılıyor…' : 'Metinden Formu Doldur' }}
                </button>
              </div>
            </div>
          </div>
        </aside>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.page--job-form {
  max-width: 1120px;
}

.job-form-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.btn--icon-plain {
  width: 34px;
  height: 34px;
  display: inline-grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--ink-2);
  cursor: pointer;
  transition: background-color 150ms var(--ease), color 150ms var(--ease), transform 150ms var(--ease);
}

.btn--icon-plain:hover {
  background: var(--surface-2);
  color: var(--ink);
}

.job-form-bar__actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.job-form-shell {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
  align-items: start;
  transition: grid-template-columns 280ms cubic-bezier(0.22, 1, 0.36, 1);
}

.job-form-shell.has-drawer {
  grid-template-columns: minmax(0, 1fr) 360px;
}

@media (max-width: 960px) {
  .job-form-shell.has-drawer {
    grid-template-columns: minmax(0, 1fr);
  }
}

.job-form-main {
  min-width: 0;
}

.job-import-drawer {
  position: sticky;
  top: 20px;
}

.drawer-slide-enter-active,
.drawer-slide-leave-active {
  transition: opacity 220ms var(--ease), transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.drawer-slide-enter-from,
.drawer-slide-leave-to {
  opacity: 0;
  transform: translateX(18px);
}

.locked-company-field {
  min-height: 40px;
  padding: 0 12px;
  border-radius: var(--radius-control);
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--ink-2);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 0.9rem;
  font-weight: 500;
}

.workplace-collapse {
  display: grid;
  grid-template-rows: 1fr;
  opacity: 1;
  transition:
    grid-template-rows 240ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 180ms ease;
}

.workplace-collapse.is-collapsed {
  grid-template-rows: 0fr;
  opacity: 0;
  pointer-events: none;
}

.workplace-collapse__inner {
  min-height: 0;
  overflow: hidden;
}

.workplace-card {
  padding: 14px;
  border-radius: var(--radius-control);
  background: var(--surface-2);
  border: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.workplace-card__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.workplace-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.workplace-preset-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--line-strong);
  background: var(--surface);
  color: var(--ink-2);
  font-size: 0.8rem;
  font-weight: 500;
  cursor: pointer;
  transition: border-color 140ms var(--ease), color 140ms var(--ease), background-color 140ms var(--ease);
}

.workplace-preset-btn:hover {
  border-color: var(--accent);
  color: var(--ink);
}

.workplace-preset-btn.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

.workplace-preset-btn__tag {
  font-size: 0.68rem;
  font-weight: 700;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--accent);
  color: #ffffff;
}

.desc-composer {
  border: 1px solid var(--line-strong);
  border-radius: 14px;
  background: var(--surface);
  padding: 10px 12px 10px;
  transition: border-color 160ms var(--ease), box-shadow 160ms var(--ease);
}

.desc-composer:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.desc-composer__input {
  width: 100%;
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 0.92rem;
  line-height: 1.5;
  resize: none;
  outline: none;
  transition: height 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.desc-composer__foot {
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--line);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.desc-composer__hint {
  font-size: 0.74rem;
  color: var(--muted);
}

.desc-analyze-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 10px;
  border: 1px solid var(--accent);
  background: var(--accent);
  color: #ffffff;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 160ms var(--ease), border-color 160ms var(--ease), transform 140ms var(--ease), opacity 140ms var(--ease);
}

.desc-analyze-btn:hover:not(:disabled) {
  background: var(--accent-hover);
}

.desc-analyze-btn:active:not(:disabled) {
  transform: scale(0.97);
}

.desc-analyze-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.desc-analyze-btn.is-done {
  background: var(--success);
  border-color: var(--success);
}

.desc-analyze-btn__spinner {
  width: 13px;
  height: 13px;
  border: 2px solid rgba(255, 255, 255, 0.35);
  border-top-color: #ffffff;
  border-radius: 50%;
  animation: analyze-spin 0.7s linear infinite;
}

@keyframes analyze-spin {
  to {
    transform: rotate(360deg);
  }
}

.skill-add-btn {
  width: 38px;
  height: 38px;
  display: inline-grid;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--ink-2);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 150ms var(--ease), color 150ms var(--ease);
}

.skill-add-btn:hover:not(:disabled) {
  background: var(--surface-2);
  color: var(--accent);
}

.skill-add-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.skill-picker__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 10px;
  margin-bottom: 0;
}

.job-skill-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 6px 5px 11px;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink);
  font-size: 0.8rem;
  font-weight: 500;
}

.job-skill-chip__del {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 150ms var(--ease), color 150ms var(--ease);
}

.job-skill-chip__del:hover {
  background: var(--danger-soft);
  color: var(--danger);
}

.skill-pop-enter-active,
.skill-pop-leave-active {
  transition: opacity 220ms var(--ease), transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.skill-pop-enter-from,
.skill-pop-leave-to {
  opacity: 0;
  transform: translateY(4px) scale(0.9);
}

.doc-dropzone {
  width: 100%;
  padding: 20px 16px;
  border-radius: var(--radius-control);
  border: 1.5px dashed var(--line-strong);
  background: var(--surface-2);
  color: inherit;
  font: inherit;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
  cursor: pointer;
  transition: border-color 150ms ease, background 150ms ease;
}

.doc-dropzone:disabled {
  opacity: 0.65;
  cursor: wait;
}

.doc-dropzone:hover,
.doc-dropzone:focus-visible,
.doc-dropzone.is-dragover {
  border-color: var(--accent);
  background: var(--accent-soft);
  outline: none;
}
</style>
