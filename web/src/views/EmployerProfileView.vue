<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  deleteCompanyLogo,
  getMyCompany,
  listLocationCities,
  listLocationDistricts,
  updateMyCompany,
  uploadCompanyLogo
} from '../api';
import { useAuthStore } from '../stores/auth';
import PageHeader from '../components/PageHeader.vue';
import SlidingSelect from '../components/SlidingSelect.vue';

const auth = useAuthStore();

const companySizeSelectOptions = computed(() => [
  { label: 'Seçiniz', value: '' },
  ...COMPANY_SIZE_OPTIONS.map((opt) => ({ label: opt, value: opt }))
]);

const loading = ref(true);
const company = ref(null);
const editingCard = ref('');
const savingCard = ref('');
const resettingProfile = ref(false);
const logoUploading = ref(false);
const logoInputRef = ref(null);
const cropImgRef = ref(null);
const cropPreviewUrl = ref('');
const cropLocalObjectUrl = ref('');
const photoDragOver = ref(false);
const cropBounds = reactive({ width: 0, height: 0 });
const crop = reactive({ x: 0, y: 0, size: 160 });
let cropDragState = null;

const logoCardRef = ref(null);
const identityCardRef = ref(null);
const aboutCardRef = ref(null);
const locationCardRef = ref(null);
const contactCardRef = ref(null);
const linksCardRef = ref(null);

const sectionRefMap = {
  logo: logoCardRef,
  identity: identityCardRef,
  about: aboutCardRef,
  location: locationCardRef,
  contact: contactCardRef,
  links: linksCardRef
};

async function openAndScrollTo(card) {
  startEditing(card);
  await nextTick();
  const el = sectionRefMap[card]?.value;
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const focusable = el.querySelector('input:not([type="hidden"]):not([type="file"]), textarea');
  if (focusable?.focus) {
    window.setTimeout(() => focusable.focus({ preventScroll: true }), 260);
  }
}

function resetLogoEditorState() {
  if (cropLocalObjectUrl.value) {
    URL.revokeObjectURL(cropLocalObjectUrl.value);
    cropLocalObjectUrl.value = '';
  }
  cropPreviewUrl.value = '';
  photoDragOver.value = false;
}

function clampCrop(nextX, nextY, nextSize) {
  const maxW = cropBounds.width || 280;
  const maxH = cropBounds.height || 280;
  const minSize = 64;
  const maxSize = Math.max(minSize, Math.min(maxW, maxH));
  const size = Math.min(Math.max(nextSize, minSize), maxSize);
  const x = Math.min(Math.max(0, nextX), Math.max(0, maxW - size));
  const y = Math.min(Math.max(0, nextY), Math.max(0, maxH - size));
  crop.size = size;
  crop.x = x;
  crop.y = y;
}

function onCropImageLoad() {
  const img = cropImgRef.value;
  if (!img) return;
  const width = img.offsetWidth || img.clientWidth;
  const height = img.offsetHeight || img.clientHeight;
  if (!width || !height) return;
  cropBounds.width = width;
  cropBounds.height = height;
  const defaultSize = Math.max(64, Math.round(Math.min(width, height) * 0.72));
  clampCrop(
    Math.round((width - defaultSize) / 2),
    Math.round((height - defaultSize) / 2),
    defaultSize
  );
}

function onCropPointerMove(event) {
  if (!cropDragState) return;
  const dx = event.clientX - cropDragState.startX;
  const dy = event.clientY - cropDragState.startY;
  if (cropDragState.mode === 'move') {
    clampCrop(cropDragState.origX + dx, cropDragState.origY + dy, cropDragState.origSize);
  } else if (cropDragState.mode === 'resize') {
    const delta = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
    clampCrop(cropDragState.origX, cropDragState.origY, cropDragState.origSize + delta);
  }
}

function stopCropPointer() {
  cropDragState = null;
  window.removeEventListener('pointermove', onCropPointerMove);
  window.removeEventListener('pointerup', stopCropPointer);
}

function startCropDrag(event) {
  if (event.button !== 0) return;
  event.preventDefault();
  cropDragState = {
    mode: 'move',
    startX: event.clientX,
    startY: event.clientY,
    origX: crop.x,
    origY: crop.y,
    origSize: crop.size
  };
  window.addEventListener('pointermove', onCropPointerMove);
  window.addEventListener('pointerup', stopCropPointer);
}

function startCropResize(event) {
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  cropDragState = {
    mode: 'resize',
    startX: event.clientX,
    startY: event.clientY,
    origX: crop.x,
    origY: crop.y,
    origSize: crop.size
  };
  window.addEventListener('pointermove', onCropPointerMove);
  window.addEventListener('pointerup', stopCropPointer);
}

function onCropWheel(event) {
  if (!cropPreviewUrl.value) return;
  event.preventDefault();
  const delta = event.deltaY < 0 ? 12 : -12;
  const nextSize = crop.size + delta;
  const diff = nextSize - crop.size;
  clampCrop(crop.x - diff / 2, crop.y - diff / 2, nextSize);
}

function onCropSliderInput(event) {
  const nextSize = Number(event.target.value);
  const diff = nextSize - crop.size;
  clampCrop(crop.x - diff / 2, crop.y - diff / 2, nextSize);
}

function loadSelectedLogo(file) {
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    ElMessage.error('JPG, PNG veya WEBP yükle');
    return;
  }
  if (file.size > 3 * 1024 * 1024) {
    ElMessage.error('Logo en fazla 3 MB olabilir');
    return;
  }
  if (cropLocalObjectUrl.value) URL.revokeObjectURL(cropLocalObjectUrl.value);
  const objectUrl = URL.createObjectURL(file);
  cropLocalObjectUrl.value = objectUrl;
  cropPreviewUrl.value = objectUrl;
}

function onLogoDrop(event) {
  photoDragOver.value = false;
  const file = event.dataTransfer?.files?.[0];
  if (file) loadSelectedLogo(file);
}

const COMPANY_SIZE_OPTIONS = [
  '1-10 çalışan',
  '11-50 çalışan',
  '51-200 çalışan',
  '201-500 çalışan',
  '501-1000 çalışan',
  '1000+ çalışan'
];

const form = reactive({
  name: '',
  tagline: '',
  industry: '',
  companySize: '',
  foundedYear: '',
  about: '',
  city: '',
  district: '',
  address: '',
  email: '',
  phone: '',
  website: '',
  linkedinUrl: '',
  githubUrl: '',
  customLinks: []
});

const cityOptions = ref([]);
const districtOptions = ref([]);
const citySelectOptions = computed(() =>
  cityOptions.value.map((item) => ({ value: item, label: item }))
);
const districtSelectOptions = computed(() =>
  districtOptions.value.map((item) => ({ value: item, label: item }))
);

async function loadTurkeyCities() {
  if (cityOptions.value.length) return;
  try {
    const res = await listLocationCities('Türkiye', '');
    cityOptions.value = res?.cities || [];
  } catch {
    cityOptions.value = [];
  }
}

async function loadDistrictsForCity(cityName) {
  if (!cityName) {
    districtOptions.value = [];
    return;
  }
  try {
    const res = await listLocationDistricts('Türkiye', cityName);
    districtOptions.value = res?.districts || [];
  } catch {
    districtOptions.value = [];
  }
}

async function onCityChange(val) {
  form.district = '';
  await loadDistrictsForCity(val);
}

function fillForm(data) {
  if (!data) return;
  form.name = data.name ?? '';
  form.tagline = data.tagline ?? '';
  form.industry = data.industry ?? '';
  form.companySize = data.companySize ?? '';
  form.foundedYear = data.foundedYear ? String(data.foundedYear) : '';
  form.about = data.about ?? '';
  form.city = data.city ?? '';
  form.district = data.district ?? '';
  form.address = data.address ?? '';
  form.email = data.email ?? '';
  form.phone = data.phone ?? '';
  form.website = data.website ?? '';
  form.linkedinUrl = data.linkedinUrl ?? '';
  form.githubUrl = data.githubUrl ?? '';
  form.customLinks = (data.customLinks ?? []).map((item) => ({
    label: item.label ?? '',
    url: item.url ?? ''
  }));
}

async function load() {
  loading.value = true;
  try {
    company.value = await getMyCompany();
    fillForm(company.value);
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: company.value }));
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
}

function startEditing(card) {
  fillForm(company.value);
  if (card === 'logo') {
    resetLogoEditorState();
    if (company.value?.logoUrl) {
      cropPreviewUrl.value = company.value.logoUrl;
    }
  } else if (card === 'location') {
    loadTurkeyCities();
    loadDistrictsForCity(form.city);
  }
  editingCard.value = card;
}

function cancelEditing() {
  resetLogoEditorState();
  fillForm(company.value);
  editingCard.value = '';
}

async function saveCard(card) {
  if (savingCard.value) return;
  savingCard.value = card;
  try {
    let payload = {};
    if (card === 'identity') {
      if (!form.name.trim()) {
        ElMessage.warning('Şirket adı boş bırakılamaz');
        savingCard.value = '';
        return;
      }
      payload = {
        name: form.name.trim(),
        tagline: form.tagline.trim(),
        industry: form.industry.trim(),
        companySize: form.companySize.trim(),
        foundedYear: form.foundedYear.trim() ? Number(form.foundedYear.trim()) : null
      };
    } else if (card === 'about') {
      payload = { about: form.about };
    } else if (card === 'location') {
      payload = { city: form.city.trim(), district: form.district.trim(), address: form.address.trim() };
    } else if (card === 'contact') {
      payload = { email: form.email.trim(), phone: form.phone.trim() };
    } else if (card === 'links') {
      const cleanedCustomLinks = [];
      for (const item of form.customLinks) {
        const label = String(item.label ?? '').trim();
        const url = String(item.url ?? '').trim();
        if (!label && !url) continue;
        if (!label || !url) {
          ElMessage.warning('Eklenen her bağlantı için platform adı ve URL girin');
          savingCard.value = '';
          return;
        }
        cleanedCustomLinks.push({ label, url });
      }
      payload = {
        website: form.website.trim(),
        linkedinUrl: form.linkedinUrl.trim(),
        githubUrl: form.githubUrl.trim(),
        customLinks: cleanedCustomLinks
      };
    }

    company.value = await updateMyCompany(payload);
    fillForm(company.value);
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: company.value }));
    editingCard.value = '';
    ElMessage.success('Şirket bilgileri güncellendi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingCard.value = '';
  }
}

function onLogoChange(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  loadSelectedLogo(file);
}

async function saveCroppedLogo() {
  const img = cropImgRef.value;
  if (!img || !cropPreviewUrl.value) {
    cancelEditing();
    return;
  }
  logoUploading.value = true;
  try {
    const scaleX = img.naturalWidth / (cropBounds.width || img.clientWidth || 1);
    const scaleY = img.naturalHeight / (cropBounds.height || img.clientHeight || 1);
    const sx = Math.max(0, Math.round(crop.x * scaleX));
    const sy = Math.max(0, Math.round(crop.y * scaleY));
    const sWidth = Math.max(1, Math.round(crop.size * scaleX));
    const sHeight = Math.max(1, Math.round(crop.size * scaleY));

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, 512, 512);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Görsel kırpılamadı');
    const croppedFile = new File([blob], 'company-logo.png', { type: 'image/png' });

    company.value = await uploadCompanyLogo(croppedFile);
    fillForm(company.value);
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: company.value }));
    resetLogoEditorState();
    editingCard.value = '';
    ElMessage.success('Şirket logosu kaydedildi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    logoUploading.value = false;
  }
}

async function confirmDeleteAction(message, title = 'Silme onayı') {
  try {
    await ElMessageBox.confirm(message, title, {
      confirmButtonText: 'Sil',
      cancelButtonText: 'Vazgeç',
      type: 'warning',
      confirmButtonClass: 'el-button--danger'
    });
    return true;
  } catch {
    return false;
  }
}

async function clearCompanySection(card, label) {
  if (savingCard.value) return;
  const confirmed = await confirmDeleteAction(
    `${label} silmek istediğine emin misin?`,
    'Bilgiyi sil'
  );
  if (!confirmed) return;

  savingCard.value = card;
  try {
    let payload = {};
    if (card === 'about') {
      payload = { about: '' };
    } else if (card === 'location') {
      payload = { city: '', district: '', address: '' };
    } else if (card === 'contact') {
      payload = { email: '', phone: '' };
    } else if (card === 'links') {
      payload = { website: '', linkedinUrl: '', githubUrl: '', customLinks: [] };
    }

    company.value = await updateMyCompany(payload);
    fillForm(company.value);
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: company.value }));
    if (editingCard.value === card) editingCard.value = '';
    ElMessage.success(`${label} silindi`);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingCard.value = '';
  }
}

async function resetAllCompanyData() {
  if (resettingProfile.value) return;
  const confirmed = await confirmDeleteAction(
    'Slogan, sektör, hakkında, konum, iletişim ve bağlantı bilgileri temizlenecek. Şirket logosu, şirket adı ve hesap giriş bilgilerin korunur. Devam etmek istiyor musun?',
    'Profil verilerini sıfırla'
  );
  if (!confirmed) return;

  resettingProfile.value = true;
  try {
    company.value = await updateMyCompany({
      tagline: '',
      industry: '',
      companySize: '',
      foundedYear: null,
      about: '',
      city: '',
      district: '',
      address: '',
      email: '',
      phone: '',
      website: '',
      linkedinUrl: '',
      githubUrl: '',
      customLinks: []
    });
    fillForm(company.value);
    resetLogoEditorState();
    editingCard.value = '';
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: company.value }));
    ElMessage.success('Şirket profil verileri sıfırlandı');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    resettingProfile.value = false;
  }
}

async function removeLogo() {
  if (logoUploading.value) return;
  logoUploading.value = true;
  try {
    company.value = await deleteCompanyLogo();
    fillForm(company.value);
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: company.value }));
    resetLogoEditorState();
    editingCard.value = '';
    ElMessage.success('Şirket logosu kaldırıldı');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    logoUploading.value = false;
  }
}

const hasLocationInfo = computed(() =>
  Boolean(company.value?.city || company.value?.district || company.value?.address)
);
const hasContactInfo = computed(() => Boolean(company.value?.email || company.value?.phone));
const hasLinksInfo = computed(() =>
  Boolean(
    company.value?.website ||
      company.value?.linkedinUrl ||
      company.value?.githubUrl ||
      company.value?.customLinks?.length
  )
);

const checklist = computed(() => [
  { key: 'logo', label: 'Şirket logosu ekle', done: Boolean(company.value?.logoUrl), action: () => openAndScrollTo('logo') },
  { key: 'identity', label: 'Sektör ve sloganı tamamla', done: Boolean(company.value?.industry && company.value?.tagline), action: () => openAndScrollTo('identity') },
  { key: 'about', label: 'Şirket hakkında yaz', done: Boolean(company.value?.about), action: () => openAndScrollTo('about') },
  { key: 'location', label: 'Şehir ve adres ekle', done: Boolean(company.value?.city), action: () => openAndScrollTo('location') },
  { key: 'contact', label: 'İletişim bilgisi ekle', done: hasContactInfo.value, action: () => openAndScrollTo('contact') },
  { key: 'links', label: 'Web sitesi veya sosyal bağlantı ekle', done: hasLinksInfo.value, action: () => openAndScrollTo('links') }
]);

const completedCount = computed(() => checklist.value.filter((item) => item.done).length);
const completionPct = computed(() => Math.round((completedCount.value / checklist.value.length) * 100));

onMounted(load);
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="İşveren profili"
      title="Şirket Profili"
      subtitle="Adayların ve ilanların üzerinde görünecek kurumsal şirket bilgilerini buradan yönet."
    >
      <template #actions>
        <router-link v-if="company" :to="{ name: 'company', params: { id: company.id } }" class="btn btn--sm btn--ghost">
          Herkese Açık Sayfayı Gör →
        </router-link>
      </template>
    </PageHeader>

    <div v-if="loading" class="stack">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <div v-else-if="company" class="split split--profile">
      <div class="stack">
        <!-- Kimlik & Logo -->
        <section ref="logoCardRef" class="identity-hero" :class="{ 'identity-hero--editing': editingCard === 'identity' || editingCard === 'logo' }">
          <input
            ref="logoInputRef"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            @change="onLogoChange"
          />

          <button
            v-if="editingCard === 'identity' || editingCard === 'logo'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            aria-label="Düzenlemeyi kapat"
            title="Düzenlemeyi kapat"
            @click="cancelEditing"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <div v-if="editingCard === 'logo'" class="photo-editor">
              <div
                class="photo-editor__stage"
                :class="{ 'is-dragover': photoDragOver }"
                @dragover.prevent="photoDragOver = true"
                @dragleave="photoDragOver = false"
                @drop.prevent="onLogoDrop"
                @wheel="onCropWheel"
              >
                <div v-if="cropPreviewUrl" class="photo-editor__frame">
                  <img
                    ref="cropImgRef"
                    :src="cropPreviewUrl"
                    alt="Şirket logosu önizleme"
                    class="photo-editor__img"
                    draggable="false"
                    @load="onCropImageLoad"
                  />
                  <div
                    class="crop-circle"
                    :style="{
                      left: `${crop.x}px`,
                      top: `${crop.y}px`,
                      width: `${crop.size}px`,
                      height: `${crop.size}px`
                    }"
                    @pointerdown="startCropDrag"
                  >
                    <span class="crop-circle__resize" title="Boyutu ayarla" @pointerdown="startCropResize"></span>
                  </div>
                </div>

                <button v-else type="button" class="photo-editor__empty" @click="logoInputRef?.click()">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                  <span>Logoyu buraya sürükle veya seç</span>
                  <small>JPG, PNG, WEBP · maks 3 MB</small>
                </button>
              </div>

              <div class="photo-editor__controls">
                <div class="stack-sm">
                  <button type="button" class="btn btn--sm" :disabled="logoUploading" @click="logoInputRef?.click()">
                    Yeni logo yükle
                  </button>

                  <label v-if="cropPreviewUrl" class="field" style="margin-top: 4px">
                    <span class="field__label">Daire boyutu</span>
                    <input
                      type="range"
                      class="crop-slider"
                      :min="64"
                      :max="Math.max(64, Math.floor(Math.min(cropBounds.width || 240, cropBounds.height || 240)))"
                      :value="Math.round(crop.size)"
                      @input="onCropSliderInput"
                    />
                  </label>

                  <button
                    v-if="company?.logoUrl || cropPreviewUrl"
                    type="button"
                    class="btn btn--sm btn--danger"
                    :disabled="logoUploading"
                    @click="removeLogo"
                  >
                    Logoyu kaldır
                  </button>
                </div>

                <div class="card-edit-actions">
                  <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">Geri dön</button>
                  <button
                    v-if="cropPreviewUrl"
                    type="button"
                    class="btn btn--sm btn--accent"
                    :disabled="logoUploading"
                    @click="saveCroppedLogo"
                  >
                    {{ logoUploading ? 'Kaydediliyor…' : 'Kaydet' }}
                  </button>
                </div>
              </div>
            </div>

            <template v-else>
              <div class="identity-hero__row">
                <div class="profile-photo-row">
                  <button
                    type="button"
                    class="profile-avatar-btn"
                    title="Şirket logosunu düzenle"
                    aria-label="Şirket logosunu düzenle"
                    @click="startEditing('logo')"
                  >
                    <img v-if="company.logoUrl" :src="company.logoUrl" alt="Şirket logosu" class="profile-avatar profile-avatar--hero" />
                    <div v-else class="profile-avatar profile-avatar--hero profile-avatar--empty">
                      {{ (company.name || 'Ş').slice(0, 1).toUpperCase() }}
                    </div>
                    <span class="profile-avatar-btn__overlay" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </span>
                  </button>
                  <div class="identity-hero__meta">
                    <h1 class="identity-hero__name">{{ auth.user?.name || company.name }}</h1>
                    <p v-if="company.name" class="identity-hero__headline">{{ company.name }}</p>
                    <p v-if="company.tagline" class="muted small" style="margin: 4px 0 0">{{ company.tagline }}</p>
                    <p v-if="company.industry || company.companySize || company.foundedYear" class="muted small" style="margin: 6px 0 0">
                      {{ [company.industry, company.companySize, company.foundedYear ? `Kuruluş ${company.foundedYear}` : ''].filter(Boolean).join(' · ') }}
                    </p>
                  </div>
                </div>
              </div>
            </template>
          </div>
        </section>

        <!-- Şirket Bilgileri -->
        <section ref="identityCardRef" class="identity-hero" :class="{ 'identity-hero--editing': editingCard === 'identity' }">
          <button
            v-if="editingCard === 'identity'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            aria-label="Düzenlemeyi kapat"
            @click="cancelEditing"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
          <button
            v-else
            type="button"
            class="panel__edit-btn identity-hero__edit"
            aria-label="Şirket bilgilerini düzenle"
            @click="startEditing('identity')"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <div v-if="editingCard !== 'identity'" class="address-hero__view">
              <span class="field__label">Şirket Bilgileri</span>
              <div class="section-box">
                <dl class="profile-kv-grid">
                  <div class="profile-kv">
                    <dt>Şirket Adı</dt>
                    <dd>{{ company.name || '—' }}</dd>
                  </div>
                  <div class="profile-kv">
                    <dt>Sektör</dt>
                    <dd>{{ company.industry || '—' }}</dd>
                  </div>
                  <div class="profile-kv">
                    <dt>Şirket Büyüklüğü</dt>
                    <dd>{{ company.companySize || '—' }}</dd>
                  </div>
                  <div class="profile-kv">
                    <dt>Kuruluş Yılı</dt>
                    <dd>{{ company.foundedYear || '—' }}</dd>
                  </div>
                  <div v-if="company.tagline" class="profile-kv profile-kv--full">
                    <dt>Slogan / Kısa Başlık</dt>
                    <dd>{{ company.tagline }}</dd>
                  </div>
                </dl>
              </div>
            </div>
            <form v-else class="stack" @submit.prevent="saveCard('identity')">
              <span class="field__label">Şirket Bilgileri</span>
              <div class="field-grid">
                <label class="field">
                  <span class="field__label">Şirket Adı</span>
                  <input v-model="form.name" class="input" maxlength="200" placeholder="Örn. Acme Teknoloji A.Ş." required />
                </label>
                <label class="field">
                  <span class="field__label">Slogan / Kısa Başlık</span>
                  <input v-model="form.tagline" class="input" maxlength="200" placeholder="Geleceğin bulut çözümleri" />
                </label>
                <label class="field">
                  <span class="field__label">Sektör</span>
                  <input v-model="form.industry" class="input" maxlength="120" placeholder="Yazılım, Fintech, E-ticaret..." />
                </label>
                <div class="field">
                  <span class="field__label">Şirket Büyüklüğü</span>
                  <SlidingSelect v-model="form.companySize" :options="companySizeSelectOptions" aria-label="Şirket Büyüklüğü" />
                </div>
                <label class="field">
                  <span class="field__label">Kuruluş Yılı</span>
                  <input v-model="form.foundedYear" class="input" type="number" min="1800" max="2100" placeholder="2018" />
                </label>
              </div>
              <div class="card-edit-actions">
                <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">Vazgeç</button>
                <button type="submit" class="btn btn--sm btn--accent" :disabled="savingCard === 'identity'">
                  {{ savingCard === 'identity' ? 'Kaydediliyor…' : 'Kaydet' }}
                </button>
              </div>
            </form>
          </div>
        </section>

        <!-- Şirket Hakkında -->
        <section ref="aboutCardRef" class="identity-hero summary-hero" :class="{ 'identity-hero--editing': editingCard === 'about' }">
          <button
            v-if="editingCard === 'about'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            aria-label="Düzenlemeyi kapat"
            @click="cancelEditing"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
          <div v-else-if="company.about" class="identity-hero__actions">
            <button
              type="button"
              class="panel__edit-btn"
              aria-label="Şirket hakkında düzenle"
              title="Şirket hakkında düzenle"
              @click="startEditing('about')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
            <button
              type="button"
              class="panel__edit-btn panel__edit-btn--danger"
              aria-label="Şirket hakkında bilgisini sil"
              title="Şirket hakkında bilgisini sil"
              :disabled="savingCard === 'about'"
              @click="clearCompanySection('about', 'Şirket hakkında bilgisini')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 6h18" />
                <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                <line x1="10" y1="11" x2="10" y2="17" />
                <line x1="14" y1="11" x2="14" y2="17" />
              </svg>
            </button>
          </div>
          <button
            v-else
            type="button"
            class="panel__edit-btn identity-hero__edit"
            aria-label="Şirket hakkında ekle"
            title="Şirket hakkında ekle"
            @click="startEditing('about')"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <div v-if="editingCard !== 'about'" class="summary-hero__view">
              <span class="field__label">Şirket Hakkında</span>
              <div
                class="section-box"
                :class="{ 'section-box--clickable': !company.about }"
                :role="!company.about ? 'button' : undefined"
                :tabindex="!company.about ? 0 : undefined"
                @click="!company.about && startEditing('about')"
                @keydown.enter.prevent="!company.about && startEditing('about')"
                @keydown.space.prevent="!company.about && startEditing('about')"
              >
                <p v-if="company.about" style="margin: 0; white-space: pre-line">{{ company.about }}</p>
                <p v-else class="muted small" style="margin: 0">Henüz şirket hakkında bilgi eklenmedi.</p>
              </div>
            </div>
            <form v-else class="stack" @submit.prevent="saveCard('about')">
              <label class="field">
                <span class="field__label">Şirket Hakkında</span>
                <textarea v-model="form.about" class="textarea" rows="5" maxlength="4000" placeholder="Şirket kültürü, ekip, ürünler ve çalışma ortamı..."></textarea>
              </label>
              <div class="card-edit-actions">
                <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">Vazgeç</button>
                <button type="submit" class="btn btn--sm btn--accent" :disabled="savingCard === 'about'">
                  {{ savingCard === 'about' ? 'Kaydediliyor…' : 'Kaydet' }}
                </button>
              </div>
            </form>
          </div>
        </section>

        <!-- Konum -->
        <section ref="locationCardRef" class="identity-hero address-hero" :class="{ 'identity-hero--editing': editingCard === 'location' }">
          <button
            v-if="editingCard === 'location'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            aria-label="Düzenlemeyi kapat"
            @click="cancelEditing"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
          <div v-else-if="hasLocationInfo" class="identity-hero__actions">
            <button
              type="button"
              class="panel__edit-btn"
              aria-label="Konumu düzenle"
              title="Konumu düzenle"
              @click="startEditing('location')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
            <button
              type="button"
              class="panel__edit-btn panel__edit-btn--danger"
              aria-label="Konum bilgilerini sil"
              title="Konum bilgilerini sil"
              :disabled="savingCard === 'location'"
              @click="clearCompanySection('location', 'Konum ve adres bilgilerini')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 6h18" />
                <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                <line x1="10" y1="11" x2="10" y2="17" />
                <line x1="14" y1="11" x2="14" y2="17" />
              </svg>
            </button>
          </div>
          <button
            v-else
            type="button"
            class="panel__edit-btn identity-hero__edit"
            aria-label="Konum ekle"
            title="Konum ekle"
            @click="startEditing('location')"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <div v-if="editingCard !== 'location'" class="address-hero__view">
              <span class="field__label">Konum &amp; İş Yeri Adresi</span>
              <div
                class="section-box"
                :class="{ 'section-box--clickable': !hasLocationInfo }"
                :role="!hasLocationInfo ? 'button' : undefined"
                :tabindex="!hasLocationInfo ? 0 : undefined"
                @click="!hasLocationInfo && startEditing('location')"
                @keydown.enter.prevent="!hasLocationInfo && startEditing('location')"
                @keydown.space.prevent="!hasLocationInfo && startEditing('location')"
              >
                <dl v-if="hasLocationInfo" class="profile-kv-grid">
                  <div v-if="company.city" class="profile-kv">
                    <dt>Şehir</dt>
                    <dd>{{ company.city }}</dd>
                  </div>
                  <div v-if="company.district" class="profile-kv">
                    <dt>İlçe</dt>
                    <dd>{{ company.district }}</dd>
                  </div>
                  <div v-if="company.address" class="profile-kv profile-kv--full">
                    <dt>Adres</dt>
                    <dd>{{ company.address }}</dd>
                  </div>
                </dl>
                <p v-else class="muted small" style="margin: 0">Henüz konum bilgisi eklenmedi.</p>
              </div>
            </div>
            <form v-else class="stack" @submit.prevent="saveCard('location')">
              <span class="field__label">Konum &amp; İş Yeri Adresi</span>
              <div class="field-grid">
                <div class="field">
                  <span class="field__label">Şehir</span>
                  <el-select-v2
                    v-model="form.city"
                    :options="citySelectOptions"
                    filterable
                    clearable
                    placeholder="Şehir seçin"
                    no-match-text="Sonuç bulunamadı"
                    style="width: 100%"
                    @change="onCityChange"
                  />
                </div>
                <div class="field">
                  <span class="field__label">İlçe</span>
                  <el-select-v2
                    v-model="form.district"
                    :options="districtSelectOptions"
                    filterable
                    clearable
                    :disabled="!form.city"
                    :placeholder="form.city ? 'İlçe seçin' : 'Önce şehir seçin'"
                    no-match-text="Sonuç bulunamadı"
                    style="width: 100%"
                  />
                </div>
                <label class="field profile-kv--full">
                  <span class="field__label">Açık Adres</span>
                  <input v-model="form.address" class="input" maxlength="300" placeholder="Maslak Mah. ..." />
                </label>
              </div>
              <div class="card-edit-actions">
                <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">Vazgeç</button>
                <button type="submit" class="btn btn--sm btn--accent" :disabled="savingCard === 'location'">
                  {{ savingCard === 'location' ? 'Kaydediliyor…' : 'Kaydet' }}
                </button>
              </div>
            </form>
          </div>
        </section>

        <!-- İletişim -->
        <section ref="contactCardRef" class="identity-hero contact-hero" :class="{ 'identity-hero--editing': editingCard === 'contact' }">
          <button
            v-if="editingCard === 'contact'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            aria-label="Düzenlemeyi kapat"
            @click="cancelEditing"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
          <div v-else-if="hasContactInfo" class="identity-hero__actions">
            <button
              type="button"
              class="panel__edit-btn"
              aria-label="İletişimi düzenle"
              title="İletişimi düzenle"
              @click="startEditing('contact')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
            <button
              type="button"
              class="panel__edit-btn panel__edit-btn--danger"
              aria-label="İletişim bilgilerini sil"
              title="İletişim bilgilerini sil"
              :disabled="savingCard === 'contact'"
              @click="clearCompanySection('contact', 'Kurumsal iletişim bilgilerini')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 6h18" />
                <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                <line x1="10" y1="11" x2="10" y2="17" />
                <line x1="14" y1="11" x2="14" y2="17" />
              </svg>
            </button>
          </div>
          <button
            v-else
            type="button"
            class="panel__edit-btn identity-hero__edit"
            aria-label="İletişim bilgisi ekle"
            title="İletişim bilgisi ekle"
            @click="startEditing('contact')"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <div v-if="editingCard !== 'contact'" class="contact-hero__view">
              <span class="field__label">Kurumsal İletişim</span>
              <div
                class="section-box"
                :class="{ 'section-box--clickable': !hasContactInfo }"
                :role="!hasContactInfo ? 'button' : undefined"
                :tabindex="!hasContactInfo ? 0 : undefined"
                @click="!hasContactInfo && startEditing('contact')"
                @keydown.enter.prevent="!hasContactInfo && startEditing('contact')"
                @keydown.space.prevent="!hasContactInfo && startEditing('contact')"
              >
                <dl v-if="hasContactInfo" class="profile-kv-grid">
                  <div v-if="company.email" class="profile-kv">
                    <dt>E-posta</dt>
                    <dd>{{ company.email }}</dd>
                  </div>
                  <div v-if="company.phone" class="profile-kv">
                    <dt>Telefon</dt>
                    <dd>{{ company.phone }}</dd>
                  </div>
                </dl>
                <p v-else class="muted small" style="margin: 0">Henüz kurumsal iletişim bilgisi eklenmedi.</p>
              </div>
            </div>
            <form v-else class="stack" @submit.prevent="saveCard('contact')">
              <span class="field__label">Kurumsal İletişim</span>
              <div class="field-grid">
                <label class="field">
                  <span class="field__label">Kurumsal E-posta</span>
                  <input v-model="form.email" class="input" type="email" maxlength="255" placeholder="ik@sirket.com" />
                </label>
                <label class="field">
                  <span class="field__label">Telefon</span>
                  <input v-model="form.phone" class="input" maxlength="40" placeholder="+90 212 ..." />
                </label>
              </div>
              <div class="card-edit-actions">
                <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">Vazgeç</button>
                <button type="submit" class="btn btn--sm btn--accent" :disabled="savingCard === 'contact'">
                  {{ savingCard === 'contact' ? 'Kaydediliyor…' : 'Kaydet' }}
                </button>
              </div>
            </form>
          </div>
        </section>

        <!-- Bağlantılar -->
        <section ref="linksCardRef" class="identity-hero links-hero" :class="{ 'identity-hero--editing': editingCard === 'links' }">
          <button
            v-if="editingCard === 'links'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            aria-label="Düzenlemeyi kapat"
            @click="cancelEditing"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
          <div v-else-if="hasLinksInfo" class="identity-hero__actions">
            <button
              type="button"
              class="panel__edit-btn"
              aria-label="Bağlantıları düzenle"
              title="Bağlantıları düzenle"
              @click="startEditing('links')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
            <button
              type="button"
              class="panel__edit-btn panel__edit-btn--danger"
              aria-label="Bağlantıları sil"
              title="Bağlantıları sil"
              :disabled="savingCard === 'links'"
              @click="clearCompanySection('links', 'Bağlantı bilgilerini')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 6h18" />
                <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                <line x1="10" y1="11" x2="10" y2="17" />
                <line x1="14" y1="11" x2="14" y2="17" />
              </svg>
            </button>
          </div>
          <button
            v-else
            type="button"
            class="panel__edit-btn identity-hero__edit"
            aria-label="Bağlantı ekle"
            title="Bağlantı ekle"
            @click="startEditing('links')"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <div v-if="editingCard !== 'links'" class="links-hero__view">
              <span class="field__label">Bağlantılar</span>
              <div
                class="section-box"
                :class="{ 'section-box--clickable': !hasLinksInfo }"
                :role="!hasLinksInfo ? 'button' : undefined"
                :tabindex="!hasLinksInfo ? 0 : undefined"
                @click="!hasLinksInfo && startEditing('links')"
                @keydown.enter.prevent="!hasLinksInfo && startEditing('links')"
                @keydown.space.prevent="!hasLinksInfo && startEditing('links')"
              >
                <dl v-if="hasLinksInfo" class="profile-kv-grid">
                  <div v-if="company.website" class="profile-kv">
                    <dt>Web Sitesi</dt>
                    <dd>
                      <a :href="company.website" target="_blank" rel="noopener noreferrer" class="text-link">{{ company.website }}</a>
                    </dd>
                  </div>
                  <div v-if="company.linkedinUrl" class="profile-kv">
                    <dt>LinkedIn</dt>
                    <dd>
                      <a :href="company.linkedinUrl" target="_blank" rel="noopener noreferrer" class="text-link">{{ company.linkedinUrl }}</a>
                    </dd>
                  </div>
                  <div v-if="company.githubUrl" class="profile-kv">
                    <dt>GitHub</dt>
                    <dd>
                      <a :href="company.githubUrl" target="_blank" rel="noopener noreferrer" class="text-link">{{ company.githubUrl }}</a>
                    </dd>
                  </div>
                  <div v-for="(item, idx) in (company.customLinks ?? [])" :key="`${item.label}-${idx}`" class="profile-kv">
                    <dt>{{ item.label }}</dt>
                    <dd>
                      <a :href="item.url" target="_blank" rel="noopener noreferrer" class="text-link">{{ item.url }}</a>
                    </dd>
                  </div>
                </dl>
                <p v-else class="muted small" style="margin: 0">Henüz bağlantı eklenmedi.</p>
              </div>
            </div>
            <form v-else class="stack" @submit.prevent="saveCard('links')">
              <span class="field__label">Bağlantılar</span>
              <label class="field">
                <span class="field__label">Web Sitesi</span>
                <input v-model="form.website" class="input" type="url" maxlength="500" placeholder="https://sirket.com" />
              </label>
              <label class="field">
                <span class="field__label">LinkedIn</span>
                <input v-model="form.linkedinUrl" class="input" type="url" maxlength="500" placeholder="https://linkedin.com/company/..." />
              </label>
              <label class="field">
                <span class="field__label">GitHub</span>
                <input v-model="form.githubUrl" class="input" type="url" maxlength="500" placeholder="https://github.com/..." />
              </label>
              <div v-for="(item, idx) in form.customLinks" :key="idx" class="custom-link-row">
                <label class="field">
                  <span class="field__label">Platform adı</span>
                  <input v-model="item.label" class="input" maxlength="60" placeholder="X, Instagram, YouTube..." />
                </label>
                <label class="field">
                  <span class="field__label">Bağlantı URL</span>
                  <input v-model="item.url" class="input" type="url" maxlength="500" placeholder="https://..." />
                </label>
                <button
                  type="button"
                  class="btn btn--sm btn--danger custom-link-row__remove"
                  aria-label="Bağlantıyı kaldır"
                  @click="form.customLinks.splice(idx, 1)"
                >
                  ×
                </button>
              </div>
              <div>
                <button
                  type="button"
                  class="btn btn--sm btn--ghost"
                  @click="form.customLinks.push({ label: '', url: '' })"
                >
                  + Bağlantı ekle
                </button>
              </div>
              <div class="card-edit-actions">
                <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">Vazgeç</button>
                <button type="submit" class="btn btn--sm btn--accent" :disabled="savingCard === 'links'">
                  {{ savingCard === 'links' ? 'Kaydediliyor…' : 'Kaydet' }}
                </button>
              </div>
            </form>
          </div>
        </section>

        <!-- Profil Verilerini Sıfırla -->
        <section class="identity-hero">
          <div class="identity-hero__body">
            <div class="experience-hero__view">
              <div class="section-box profile-cv-bar">
                <div class="profile-cv-bar__info">
                  <span class="field__label" style="margin: 0">Profil Verilerini Sıfırla</span>
                  <span class="profile-cv-bar__hint">
                    İsteğe bağlı şirket profil alanlarını temizler; şirket logosu ve adı korunur.
                  </span>
                </div>
                <div class="profile-cv-bar__actions">
                  <button
                    type="button"
                    class="btn btn--sm btn--danger"
                    :disabled="resettingProfile"
                    @click="resetAllCompanyData"
                  >
                    {{ resettingProfile ? 'Sıfırlanıyor…' : 'Profil Verilerini Sıfırla' }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <!-- Sağ Tamamlama Listesi -->
      <aside class="rail profile-todo-rail">
        <div class="rail-card">
          <div class="profile-todo-head">
            <p class="rail-card__label">Şirket profili</p>
            <span class="mono small">{{ completedCount }}/{{ checklist.length }}</span>
          </div>
          <div class="profile-todo-bar" aria-hidden="true">
            <span :style="{ width: `${completionPct}%` }"></span>
          </div>
          <div v-sliding-menu="{ selector: '.profile-todo-item', radius: '10px' }" class="profile-todo-list">
            <button
              v-for="item in checklist"
              :key="item.key"
              type="button"
              class="profile-todo-item"
              :class="{ 'is-done': item.done }"
              @click="item.action()"
            >
              <span class="profile-todo-box" aria-hidden="true">
                <svg v-if="item.done" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </span>
              <span class="profile-todo-label">{{ item.label }}</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.profile-cards-stack {
  gap: 6px;
}

.identity-hero {
  position: relative;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-surface);
  box-shadow: none;
  padding: 10px 20px;
  transition: background 180ms ease, border-color 180ms ease, box-shadow 180ms ease;
}

.identity-hero--editing {
  background: var(--surface);
  border-color: var(--line);
  box-shadow: var(--shadow-xs);
}

.identity-hero__close {
  position: absolute;
  top: 10px;
  right: 20px;
  z-index: 2;
}

.identity-hero__body {
  padding: 0;
}

.identity-hero__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-right: 42px;
}

.identity-hero__row .profile-photo-row {
  flex: 1;
  min-width: 0;
}

.profile-avatar--hero {
  width: 68px;
  height: 68px;
  min-width: 68px;
  min-height: 68px;
  display: block;
  font-size: 1.35rem;
}

.identity-hero__meta {
  flex: 1;
  min-width: 0;
}

.identity-hero__name {
  margin: 0;
  font-size: 1.35rem;
  font-weight: 700;
  color: var(--ink);
  line-height: 1.25;
}

.identity-hero__headline {
  margin: 4px 0 0;
  font-size: 0.92rem;
  line-height: 1.4;
  color: var(--muted);
}

.identity-hero__name-inputs {
  display: flex;
  align-items: center;
  gap: 8px;
  width: calc(100% + 9px);
  margin: -3px 0 -3px -9px;
}

.identity-inline-input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 2px 8px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-control);
  background: var(--surface);
  color: var(--ink);
  font-family: inherit;
  transition: border-color 140ms ease, box-shadow 140ms ease;
}

.identity-inline-input::placeholder {
  color: var(--muted);
  opacity: 0.55;
}

.identity-inline-input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.identity-inline-input--name {
  flex: 1;
  font-size: 1.35rem;
  font-weight: 700;
  line-height: 1.25;
}

.identity-inline-input--headline {
  display: block;
  width: calc(100% + 9px);
  margin: 6px 0 -3px -9px;
  font-size: 0.92rem;
  font-weight: 400;
  line-height: 1.4;
  color: var(--ink);
}

.identity-hero__edit,
.identity-hero__actions {
  position: absolute;
  top: 16px;
  right: 20px;
  opacity: 0;
  transform: translateX(4px) scale(0.9);
  pointer-events: none;
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1), background 140ms ease, color 140ms ease, border-color 140ms ease;
}

.identity-hero__actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.identity-hero:hover .identity-hero__edit,
.identity-hero:focus-within .identity-hero__edit,
.identity-hero:hover .identity-hero__actions,
.identity-hero:focus-within .identity-hero__actions {
  opacity: 1;
  transform: translateX(0) scale(1);
  pointer-events: auto;
}

@media (hover: none) {
  .identity-hero__edit,
  .identity-hero__actions {
    opacity: 1;
    transform: none;
    pointer-events: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .identity-hero__edit,
  .identity-hero__actions {
    transition: none;
  }
}

.panel__edit-btn {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: var(--radius-control-sm);
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease, border-color 140ms ease;
}

.panel__edit-btn:hover,
.panel__edit-btn.is-active {
  background: transparent;
  border-color: transparent;
  color: var(--ink);
}

.panel__edit-btn--danger:hover {
  color: var(--danger, #dc2626);
}

.panel__edit-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.panel__edit-btn.is-active:hover {
  background: transparent;
  border-color: transparent;
  color: var(--muted);
}

.profile-kv-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 20px;
  margin: 0;
}

@media (max-width: 640px) {
  .profile-kv-grid {
    grid-template-columns: 1fr;
  }
}

.profile-kv {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.profile-kv--full {
  grid-column: 1 / -1;
}

.profile-kv dt {
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--muted);
}

.profile-kv dd {
  margin: 0;
  font-size: 0.92rem;
  color: var(--ink);
  word-break: break-word;
}

.contact-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.contact-list__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line);
}

.contact-list__row:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.contact-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.contact-row__info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.contact-row__label-wrap,
.contact-row__value-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.contact-row__value {
  font-size: 0.92rem;
  font-weight: 500;
  color: var(--ink);
  word-break: break-word;
}

.visibility-chip {
  display: inline-grid;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border-radius: 999px;
}

.pill--icon {
  display: inline-grid;
  place-items: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--success);
}

.pill--icon svg {
  display: block;
}

.type-chip {
  font-size: 0.72rem;
  font-weight: 500;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  color: var(--muted);
}

.address-hero__view,
.summary-hero__view,
.contact-hero__view,
.experience-hero__wrap,
.experience-hero__view,
.education-hero__wrap,
.links-hero__view {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 42px;
}

.address-hero__text {
  margin: 0;
  font-size: 0.94rem;
  line-height: 1.5;
  color: var(--ink);
  word-break: break-word;
}

.summary-hero__box,
.section-box {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-surface);
  box-shadow: var(--shadow-xs);
  padding: 14px 16px;
  transition: border-color 160ms var(--ease), box-shadow 160ms var(--ease);
}

.section-box--clickable {
  cursor: pointer;
}

.section-box--clickable:hover,
.section-box--clickable:focus-visible {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
  outline: none;
}

.address-hero__preview {
  margin: 0;
  font-size: 0.86rem;
  line-height: 1.45;
  color: var(--muted);
  word-break: break-word;
}

.sensitive-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.textarea-counter-wrap {
  position: relative;
}

.textarea--autogrow {
  display: block;
  min-height: 58px;
  max-height: 144px;
  padding-bottom: 24px;
  line-height: 1.45;
  resize: none;
  overflow-y: auto;
}

.textarea-counter {
  position: absolute;
  right: 10px;
  bottom: 6px;
  font-size: 0.72rem;
  line-height: 1;
  color: var(--muted);
  opacity: 0.65;
  pointer-events: none;
  font-variant-numeric: tabular-nums;
}

.sensitive-field__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.select--compact {
  width: auto;
  min-width: 0;
  min-height: 26px;
  height: 26px;
  padding: 2px 8px;
  font-size: 0.74rem;
  line-height: 1.2;
  border-radius: var(--radius-sm);
}

.slug-input-wrap {
  display: flex;
  align-items: center;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-control);
  background: var(--surface);
  overflow: hidden;
}

.phone-input-group {
  display: grid;
  grid-template-columns: 108px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
}

.phone-code-chip {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  width: 100%;
  font-variant-numeric: tabular-nums;
}

.phone-flag {
  width: 18px !important;
  height: 13px !important;
  border-radius: 3px;
  border: 1px solid var(--line);
  background-size: cover;
  flex-shrink: 0;
}

@media (max-width: 520px) {
  .phone-input-group {
    grid-template-columns: 1fr;
  }
}

.birthday-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.month-year-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

@media (max-width: 520px) {
  .birthday-grid {
    grid-template-columns: 1fr;
  }
}

.slug-input-prefix {
  padding: 0 10px;
  font-size: 0.84rem;
  color: var(--muted);
  background: var(--surface-2);
  border-right: 1px solid var(--line);
  align-self: stretch;
  display: flex;
  align-items: center;
  white-space: nowrap;
}

.slug-input-wrap .input {
  border: 0;
  border-radius: 0;
  box-shadow: none;
}

.card-edit-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
}

.card-empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 2px 0;
}

.card-empty-state p {
  margin: 0;
  font-size: 0.8rem;
}

.btn--verify-warn {
  background: #f59e0b;
  border-color: #f59e0b;
  color: #111827;
  font-weight: 600;
}

.btn--verify-warn:hover {
  background: #d97706;
  border-color: #d97706;
  color: #ffffff;
}

.verify-dialog-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.split--profile {
  transition:
    grid-template-columns 360ms cubic-bezier(0.22, 1, 0.36, 1),
    gap 360ms cubic-bezier(0.22, 1, 0.36, 1);
}

.split--profile.is-complete {
  grid-template-columns: minmax(0, 1fr) 0px;
  gap: 0;
}

.split--profile.has-cv-preview {
  grid-template-columns: minmax(0, 1fr) 460px;
}

.cv-pdf-frame {
  width: 100%;
  height: 520px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: #ffffff;
}

.profile-todo-rail {
  overflow: hidden;
  transition:
    opacity 240ms ease,
    transform 360ms cubic-bezier(0.22, 1, 0.36, 1),
    max-height 360ms cubic-bezier(0.22, 1, 0.36, 1);
}

.profile-todo-rail .rail-card {
  width: 340px;
}

.profile-todo-rail.is-complete {
  opacity: 0;
  transform: translateX(18px) scale(0.96);
  pointer-events: none;
}

@media (max-width: 960px) {
  .split--profile.is-complete {
    grid-template-columns: 1fr;
  }

  .profile-todo-rail {
    max-height: 800px;
  }

  .profile-todo-rail .rail-card {
    width: 100%;
  }

  .profile-todo-rail.is-complete {
    max-height: 0;
    transform: translateY(-10px) scale(0.98);
  }
}

.todo-sub-collapse {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transform: translateY(-4px);
  pointer-events: none;
  transition:
    grid-template-rows 240ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 200ms ease,
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.todo-sub-collapse.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
  transform: translateY(0);
  pointer-events: auto;
}

.todo-sub-collapse__inner {
  min-height: 0;
  overflow: hidden;
}

.profile-todo-sublist {
  list-style: none;
  margin: 2px 0 4px 16px;
  padding: 0 0 0 10px;
  border-left: 1.5px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.profile-todo-item--sub {
  font-size: 0.8rem;
  padding: 6px 8px;
}

.profile-todo-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.profile-todo-head .rail-card__label {
  margin: 0;
}

.profile-todo-bar {
  margin-top: 10px;
  height: 5px;
  border-radius: 999px;
  background: var(--surface-2);
  overflow: hidden;
}

.profile-todo-bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
  transition: width 260ms cubic-bezier(0.22, 1, 0.36, 1);
}

.profile-todo-list {
  list-style: none;
  margin: 14px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.profile-todo-item {
  position: relative;
  z-index: 1;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 8px;
  border: 0;
  border-radius: var(--radius-control-sm);
  background: transparent;
  color: var(--ink-2);
  font-size: 0.84rem;
  text-align: left;
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease;
}

.profile-todo-list:not(.sliding-menu-host) .profile-todo-item:hover {
  background: var(--surface-2);
  color: var(--ink);
}

.profile-todo-list.sliding-menu-host .profile-todo-item:hover {
  color: var(--ink);
}

.profile-todo-box {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  border-radius: 4px;
  border: 1.5px solid var(--line-strong);
  display: grid;
  place-items: center;
  line-height: 1;
  overflow: hidden;
  transition: background 150ms ease, border-color 150ms ease;
}

.profile-todo-box svg {
  display: block;
}

.profile-todo-item.is-done .profile-todo-box {
  background: #22c55e;
  border-color: #22c55e;
  color: #ffffff;
}

.profile-todo-label {
  flex: 1;
  min-width: 0;
}

.profile-todo-item.is-done .profile-todo-label {
  color: var(--muted);
  text-decoration: line-through;
}

.profile-todo-arrow {
  font-size: 0.82rem;
  color: var(--muted);
  transition: transform 150ms ease, color 150ms ease;
}

.profile-todo-item:hover .profile-todo-arrow {
  color: var(--ink);
}

.profile-avatar-btn {
  position: relative;
  display: block;
  padding: 0;
  border: 0;
  background: transparent;
  border-radius: 50%;
  overflow: hidden;
  cursor: pointer;
  flex-shrink: 0;
}

.profile-avatar-btn .profile-avatar {
  transition: filter 180ms ease;
}

.profile-avatar-btn:hover .profile-avatar {
  filter: brightness(0.5);
}

.profile-avatar-btn__overlay {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: rgba(9, 13, 22, 0.38);
  color: #ffffff;
  display: grid;
  place-items: center;
  opacity: 0;
  transform: scale(0.75);
  pointer-events: none;
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.profile-avatar-btn:hover .profile-avatar-btn__overlay,
.profile-avatar-btn:focus-visible .profile-avatar-btn__overlay {
  opacity: 1;
  transform: scale(1);
}

@media (prefers-reduced-motion: reduce) {
  .profile-avatar-btn .profile-avatar,
  .profile-avatar-btn__overlay {
    transition: none;
  }
}

.photo-editor {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  gap: 18px;
  align-items: start;
  padding-right: 42px;
}

@media (max-width: 680px) {
  .photo-editor {
    grid-template-columns: 1fr;
  }
}

.photo-editor__stage {
  position: relative;
  min-height: 240px;
  border-radius: var(--radius-surface);
  border: 1.5px dashed var(--line-strong);
  background: var(--surface-2);
  display: grid;
  place-items: center;
  overflow: hidden;
  transition: border-color 150ms ease, background 150ms ease;
}

.photo-editor__stage.is-drag-over {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.photo-editor__canvas-wrap {
  position: relative;
  display: inline-block;
  max-width: 100%;
  max-height: 300px;
  overflow: hidden;
  user-select: none;
  touch-action: none;
}

.photo-editor__img {
  display: block;
  max-width: 100%;
  max-height: 300px;
  width: auto;
  height: auto;
  object-fit: contain;
}

.crop-circle {
  position: absolute;
  border-radius: 50%;
  border: 2px solid #ffffff;
  box-shadow: 0 0 0 9999px rgba(9, 13, 22, 0.64);
  cursor: grab;
  touch-action: none;
}

.crop-circle:active {
  cursor: grabbing;
}

.crop-circle__resize {
  position: absolute;
  right: 8%;
  bottom: 8%;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--accent);
  border: 2px solid #ffffff;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.35);
  cursor: nwse-resize;
}

.photo-editor__empty {
  width: 100%;
  height: 100%;
  min-height: 240px;
  border: 0;
  background: transparent;
  color: var(--ink-2);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 20px;
  cursor: pointer;
  text-align: center;
}

.photo-editor__empty small {
  color: var(--muted);
}

.photo-editor__controls {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 16px;
  min-height: 100%;
}

.drive-import-box {
  display: flex;
  gap: 6px;
  align-items: center;
}

.crop-slider {
  width: 100%;
  accent-color: var(--accent);
}

.end-date-slot {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.end-date-collapse {
  width: 100%;
  display: grid;
  grid-template-rows: 1fr;
  opacity: 1;
  transform: translateY(0);
  transition:
    grid-template-rows 240ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 180ms ease,
    transform 240ms cubic-bezier(0.22, 1, 0.36, 1),
    margin-bottom 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.end-date-collapse.is-collapsed {
  grid-template-rows: 0fr;
  opacity: 0;
  transform: translateY(-6px);
  margin-bottom: -8px;
  pointer-events: none;
}

.end-date-collapse__inner {
  min-height: 0;
  overflow: hidden;
}

.exp-current-check {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 40px;
  font-size: 0.86rem;
  color: var(--ink-2);
  cursor: pointer;
  transition: margin-top 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.end-date-collapse:not(.is-collapsed) + .exp-current-check {
  min-height: 0;
}

.end-date-collapse.is-collapsed + .exp-current-check {
  margin-top: 25px;
}

@media (max-width: 680px) {
  .end-date-collapse.is-collapsed + .exp-current-check {
    margin-top: 0;
    min-height: 0;
  }
}

.exp-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.exp-item:not(.section-box) {
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line);
}

.exp-item--row {
  position: relative;
  display: flex;
  align-items: center;
}

.exp-item__body {
  flex: 1;
  min-width: 0;
  padding-right: 36px;
}

.exp-item__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.exp-item__dates {
  margin-left: auto;
  font-size: 0.78rem;
  color: var(--muted);
  white-space: nowrap;
}

.exp-item__edit {
  position: absolute;
  right: 0;
  top: 50%;
  flex-shrink: 0;
  opacity: 0;
  transform: translateY(-50%) translateX(4px) scale(0.9);
  pointer-events: none;
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms ease;
}

.exp-item:hover .exp-item__edit,
.exp-item:focus-within .exp-item__edit {
  opacity: 1;
  transform: translateY(-50%) translateX(0) scale(1);
  pointer-events: auto;
}

@media (hover: none) {
  .exp-item__body {
    padding-right: 36px;
  }

  .exp-item__edit {
    opacity: 1;
    transform: translateY(-50%);
    pointer-events: auto;
  }
}

.exp-item:not(.section-box):last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.exp-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.exp-item__title {
  margin: 0;
  font-size: 0.96rem;
  font-weight: 600;
  color: var(--ink);
}

.exp-item__meta {
  margin: 2px 0 0;
  font-size: 0.86rem;
  color: var(--ink-2);
}

.exp-item__sub {
  margin: 2px 0 0;
  font-size: 0.78rem;
  color: var(--muted);
}

.exp-item__desc {
  margin: 8px 0 0;
  font-size: 0.86rem;
  color: var(--ink-2);
  white-space: pre-line;
}

.card-swap-enter-active,
.card-swap-leave-active {
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.card-swap-enter-from {
  opacity: 0;
  transform: translateY(6px) scale(0.985);
}

.card-swap-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.985);
}

@media (prefers-reduced-motion: reduce) {
  .card-swap-enter-active,
  .card-swap-leave-active {
    transition: none;
  }
}

.identity-hero__cv-actions {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  margin-left: auto;
  margin-right: 28px;
  flex-shrink: 0;
}

@media (max-width: 680px) {
  .identity-hero__cv-actions {
    margin-left: 0;
    margin-right: 0;
    width: 100%;
  }
}

.profile-cv-hero {
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
}

.custom-link-row {
  display: grid;
  grid-template-columns: minmax(140px, 1fr) minmax(200px, 2fr) auto;
  gap: 10px;
  align-items: end;
}

.custom-link-row__remove {
  height: 38px;
  min-width: 38px;
  padding: 0 10px;
}

@media (max-width: 680px) {
  .custom-link-row {
    grid-template-columns: 1fr;
  }
}

.cert-item__title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.cert-badge {
  display: inline-flex;
  align-items: center;
  font-size: 0.72rem;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  line-height: 1.3;
}

.cert-badge--unverified {
  background: var(--warning-soft);
  color: var(--warning);
  border: 1px solid color-mix(in srgb, var(--warning) 30%, transparent);
}

.profile-cv-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  width: 100%;
  min-width: 0;
}

.profile-cv-bar__info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1 1 220px;
}

.profile-cv-bar__filename {
  font-size: 0.84rem;
  font-weight: 500;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile-cv-bar__hint {
  font-size: 0.82rem;
  color: var(--muted);
}

.profile-cv-bar__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.skill-remove {
  margin-left: 4px;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: 0.9rem;
  line-height: 1;
  padding: 0 2px;
  opacity: 0.7;
}

.skill-remove:hover {
  opacity: 1;
}
</style>
