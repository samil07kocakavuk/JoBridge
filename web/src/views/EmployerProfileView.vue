<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  deleteCompanyLogo,
  getMyCompany,
  updateMe,
  updateMyCompany,
  uploadCompanyLogo
} from '../api';
import { useAuthStore } from '../stores/auth';
import { formatAddressByCountry } from '../utils/addressFormat';
import { hasFirstAndLastName, normalizeFullName } from '../utils/nameRules';
import SlidingSelect from '../components/SlidingSelect.vue';
import AddressFields from '../components/AddressFields.vue';

const auth = useAuthStore();

const COMPANY_SIZE_OPTIONS = [
  '1-10 çalışan',
  '11-50 çalışan',
  '51-200 çalışan',
  '201-500 çalışan',
  '501-1000 çalışan',
  '1000+ çalışan'
];

const companySizeSelectOptions = computed(() => [
  { label: 'Seçiniz', value: '' },
  ...COMPANY_SIZE_OPTIONS.map((opt) => ({ label: opt, value: opt }))
]);

const currentYear = new Date().getFullYear();
const foundedYearOptions = Array.from({ length: currentYear - 1849 }, (_, i) => {
  const yr = String(currentYear - i);
  return { label: yr, value: yr };
});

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

const heroNameError = ref('');
const companyNameError = ref('');

const editingAddressId = ref('');
const addressForm = reactive({
  id: '',
  label: '',
  country: '',
  region: '',
  city: '',
  district: '',
  postalCode: '',
  address: '',
  isPrimary: false
});

const logoCardRef = ref(null);
const identityCardRef = ref(null);
const aboutCardRef = ref(null);
const locationCardRef = ref(null);
const contactCardRef = ref(null);
const linksCardRef = ref(null);

const sectionRefMap = {
  logo: logoCardRef,
  heroName: logoCardRef,
  identity: identityCardRef,
  about: aboutCardRef,
  location: locationCardRef,
  contact: contactCardRef,
  links: linksCardRef
};

const form = reactive({
  userName: '',
  name: '',
  tagline: '',
  industry: '',
  companySize: '',
  foundedYear: '',
  about: '',
  email: '',
  phone: '',
  website: '',
  linkedinUrl: '',
  githubUrl: '',
  customLinks: []
});

const savedAddresses = computed(() => company.value?.addresses ?? []);
const hasLocationInfo = computed(() => savedAddresses.value.length > 0);
const hasContactInfo = computed(() => Boolean(company.value?.email || company.value?.phone));
const hasLinksInfo = computed(() =>
  Boolean(
    company.value?.website ||
      company.value?.linkedinUrl ||
      company.value?.githubUrl ||
      company.value?.customLinks?.length
  )
);

function formatCompanyAddressLine(addr) {
  const country = String(addr?.country ?? '').toLocaleLowerCase('tr-TR');
  const format =
    country === 'türkiye' || country === 'turkey'
      ? 'tr'
      : ['united states', 'abd', 'canada', 'australia'].some((k) => country.includes(k))
        ? 'us'
        : 'default';
  return formatAddressByCountry(addr, format);
}

async function openAndScrollTo(card) {
  if (card === 'location') {
    startEditingAddress(savedAddresses.value[0] || null);
  } else {
    startEditing(card);
  }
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

function fillForm(data) {
  form.userName = auth.user?.name || '';
  if (!data) return;
  form.name = data.name ?? '';
  form.tagline = data.tagline ?? '';
  form.industry = data.industry ?? '';
  form.companySize = data.companySize ?? '';
  form.foundedYear = data.foundedYear ? String(data.foundedYear) : '';
  form.about = data.about ?? '';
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
  heroNameError.value = '';
  companyNameError.value = '';
  if (card === 'logo') {
    resetLogoEditorState();
    if (company.value?.logoUrl) {
      cropPreviewUrl.value = company.value.logoUrl;
    }
  }
  editingAddressId.value = '';
  editingCard.value = card;
}

function startEditingAddress(item = null) {
  fillForm(company.value);
  if (item) {
    editingAddressId.value = item.id;
    Object.assign(addressForm, {
      id: item.id,
      label: item.label || '',
      country: item.country || '',
      region: item.region || '',
      city: item.city || '',
      district: item.district || '',
      postalCode: item.postalCode || '',
      address: item.address || '',
      isPrimary: Boolean(item.isPrimary)
    });
  } else {
    editingAddressId.value = '__new__';
    Object.assign(addressForm, {
      id: '',
      label: '',
      country: 'Türkiye',
      region: '',
      city: '',
      district: '',
      postalCode: '',
      address: '',
      isPrimary: savedAddresses.value.length === 0
    });
  }
  editingCard.value = 'location';
}

function cancelEditing() {
  resetLogoEditorState();
  fillForm(company.value);
  heroNameError.value = '';
  companyNameError.value = '';
  editingAddressId.value = '';
  editingCard.value = '';
}

async function saveHeroName() {
  if (savingCard.value) return;
  const normalized = normalizeFullName(form.userName);
  if (!hasFirstAndLastName(normalized)) {
    heroNameError.value = 'Lütfen adınızı ve soyadınızı doğru yazdığınızdan emin olun.';
    return;
  }
  heroNameError.value = '';
  savingCard.value = 'heroName';
  try {
    const updatedUser = await updateMe({ name: normalized });
    auth.setUser(updatedUser);
    form.userName = updatedUser.name;
    editingCard.value = '';
    ElMessage.success('Ad soyad güncellendi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingCard.value = '';
  }
}

async function saveAddressForm() {
  if (savingCard.value) return;
  if (!addressForm.country && !addressForm.city && !addressForm.address.trim()) {
    ElMessage.warning('Ülke, şehir veya adres bilgisi girin');
    return;
  }

  savingCard.value = 'location';
  try {
    const currentList = savedAddresses.value.map((item) => ({ ...item }));
    const nextItem = {
      id: editingAddressId.value === '__new__' ? `addr-${Date.now()}` : addressForm.id,
      label: addressForm.label.trim(),
      country: addressForm.country.trim(),
      region: addressForm.region.trim(),
      city: addressForm.city.trim(),
      district: addressForm.district.trim(),
      postalCode: addressForm.postalCode.trim(),
      address: addressForm.address.trim(),
      isPrimary: currentList.length === 0 ? true : Boolean(addressForm.isPrimary)
    };

    let nextList;
    if (editingAddressId.value === '__new__') {
      nextList = [...currentList, nextItem];
    } else {
      nextList = currentList.map((item) => (item.id === nextItem.id ? nextItem : item));
    }

    if (nextItem.isPrimary) {
      nextList = nextList.map((item) => ({
        ...item,
        isPrimary: item.id === nextItem.id
      }));
    } else if (!nextList.some((item) => item.isPrimary) && nextList.length) {
      nextList[0].isPrimary = true;
    }

    company.value = await updateMyCompany({ addresses: nextList });
    fillForm(company.value);
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: company.value }));
    editingCard.value = '';
    editingAddressId.value = '';
    ElMessage.success('Adres kaydedildi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingCard.value = '';
  }
}

async function setPrimaryAddress(addressId) {
  if (savingCard.value) return;
  savingCard.value = 'location';
  try {
    const nextList = savedAddresses.value.map((item) => ({
      ...item,
      isPrimary: item.id === addressId
    }));
    company.value = await updateMyCompany({ addresses: nextList });
    fillForm(company.value);
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: company.value }));
    ElMessage.success('Ana adres güncellendi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingCard.value = '';
  }
}

async function removeAddress(item) {
  if (savingCard.value) return;
  const confirmed = await confirmDeleteAction('Bu iş yeri adresini silmek istediğine emin misin?', 'Adresi sil');
  if (!confirmed) return;

  savingCard.value = 'location';
  try {
    const nextList = savedAddresses.value.filter((entry) => entry.id !== item.id).map((entry) => ({ ...entry }));
    if (nextList.length && !nextList.some((entry) => entry.isPrimary)) {
      nextList[0].isPrimary = true;
    }
    company.value = await updateMyCompany({ addresses: nextList });
    fillForm(company.value);
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: company.value }));
    ElMessage.success('Adres silindi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingCard.value = '';
  }
}

async function saveCard(card) {
  if (savingCard.value) return;
  savingCard.value = card;
  try {
    let payload = {};
    if (card === 'identity') {
      if (!form.name.trim()) {
        companyNameError.value = 'Şirket adı boş bırakılamaz';
        savingCard.value = '';
        return;
      }
      companyNameError.value = '';
      payload = {
        name: form.name.trim(),
        tagline: form.tagline.trim(),
        industry: form.industry.trim(),
        companySize: form.companySize.trim(),
        foundedYear: form.foundedYear ? Number(form.foundedYear) : null
      };
    } else if (card === 'about') {
      payload = { about: form.about };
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
  const confirmed = await confirmDeleteAction(`${label} silmek istediğine emin misin?`, 'Bilgiyi sil');
  if (!confirmed) return;

  savingCard.value = card;
  try {
    let payload = {};
    if (card === 'about') {
      payload = { about: '' };
    } else if (card === 'location') {
      payload = { addresses: [] };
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
      addresses: [],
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

const checklist = computed(() => [
  { key: 'logo', label: 'Şirket logosu ekle', done: Boolean(company.value?.logoUrl), action: () => openAndScrollTo('logo') },
  { key: 'identity', label: 'Sektör ve sloganı tamamla', done: Boolean(company.value?.industry && company.value?.tagline), action: () => openAndScrollTo('identity') },
  { key: 'about', label: 'Şirket hakkında yaz', done: Boolean(company.value?.about), action: () => openAndScrollTo('about') },
  { key: 'location', label: 'İş yeri adresi ekle', done: hasLocationInfo.value, action: () => openAndScrollTo('location') },
  { key: 'contact', label: 'İletişim bilgisi ekle', done: hasContactInfo.value, action: () => openAndScrollTo('contact') },
  { key: 'links', label: 'Web sitesi veya sosyal bağlantı ekle', done: hasLinksInfo.value, action: () => openAndScrollTo('links') }
]);

const completedCount = computed(() => checklist.value.filter((item) => item.done).length);
const completionPct = computed(() => Math.round((completedCount.value / checklist.value.length) * 100));

onMounted(load);
</script>

<template>
  <div class="page">
    <div v-if="loading" class="stack">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <div v-else-if="company" class="split split--profile" :class="{ 'is-complete': completionPct === 100 }">
      <div class="stack profile-cards-stack">
        <!-- Kimlik & Logo -->
        <section
          ref="logoCardRef"
          class="identity-hero"
          :class="{ 'identity-hero--editing': editingCard === 'heroName' || editingCard === 'logo' }"
        >
          <input
            ref="logoInputRef"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            @change="onLogoChange"
          />

          <button
            v-if="editingCard === 'heroName' || editingCard === 'logo'"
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
                :class="{ 'is-drag-over': photoDragOver }"
                @dragover.prevent="photoDragOver = true"
                @dragleave="photoDragOver = false"
                @drop.prevent="onLogoDrop"
                @wheel="onCropWheel"
              >
                <div v-if="cropPreviewUrl" class="photo-editor__canvas-wrap">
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
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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
                  <p class="small muted" style="margin: 0">
                    Kare veya dairesel şirket logosu yükleyerek ilan ve mesajlarda markanı öne çıkar.
                  </p>

                  <label v-if="cropPreviewUrl" class="field">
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
                </div>

                <div class="photo-editor__actions">
                  <button type="button" class="btn btn--sm" :disabled="logoUploading" @click="logoInputRef?.click()">
                    {{ cropPreviewUrl ? 'Farklı logo seç' : 'Logo seç' }}
                  </button>
                  <button
                    v-if="company?.logoUrl || cropPreviewUrl"
                    type="button"
                    class="btn btn--sm btn--danger"
                    :disabled="logoUploading"
                    @click="removeLogo"
                  >
                    Logoyu kaldır
                  </button>
                  <div class="card-edit-actions">
                    <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">Vazgeç</button>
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
            </div>

            <component
              :is="editingCard === 'heroName' ? 'form' : 'div'"
              v-else
              class="stack"
              @submit.prevent="editingCard === 'heroName' && saveHeroName()"
            >
              <div class="identity-hero__row">
                <div class="profile-photo-row">
                  <button
                    type="button"
                    class="profile-avatar-btn"
                    :class="{ 'is-empty': !company.logoUrl }"
                    title="Şirket logosunu düzenle"
                    aria-label="Şirket logosunu düzenle"
                    @click="startEditing('logo')"
                  >
                    <img v-if="company.logoUrl" :src="company.logoUrl" alt="Şirket logosu" class="profile-avatar profile-avatar--hero" />
                    <div v-else class="profile-avatar profile-avatar--hero profile-avatar--empty">
                      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <rect x="4" y="2" width="16" height="20" rx="2" />
                        <path d="M9 22v-4h6v4" />
                        <path d="M8 6h.01" />
                        <path d="M16 6h.01" />
                        <path d="M8 10h.01" />
                        <path d="M16 10h.01" />
                        <path d="M8 14h.01" />
                        <path d="M16 14h.01" />
                      </svg>
                    </div>
                    <span class="profile-avatar-btn__overlay" aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </span>
                  </button>

                  <div class="identity-hero__meta">
                    <template v-if="editingCard === 'heroName'">
                      <input
                        v-model="form.userName"
                        class="identity-inline-input identity-inline-input--name"
                        maxlength="100"
                        placeholder="Ad soyad"
                        aria-label="Ad soyad"
                        @input="heroNameError = ''"
                      />
                      <p v-if="heroNameError" class="field-error">{{ heroNameError }}</p>
                      <p v-if="company.name" class="identity-hero__headline">{{ company.name }}</p>
                    </template>
                    <template v-else>
                      <h1 class="identity-hero__name">{{ auth.user?.name || company.name }}</h1>
                      <p v-if="company.name" class="identity-hero__headline">{{ company.name }}</p>
                      <p v-if="company.tagline" class="muted small" style="margin: 4px 0 0">{{ company.tagline }}</p>
                      <p v-if="company.industry || company.companySize || company.foundedYear" class="muted small" style="margin: 6px 0 0">
                        {{ [company.industry, company.companySize, company.foundedYear ? `Kuruluş ${company.foundedYear}` : ''].filter(Boolean).join(' · ') }}
                      </p>
                    </template>
                  </div>
                </div>

                <button
                  v-if="editingCard !== 'heroName'"
                  type="button"
                  class="panel__edit-btn identity-hero__edit"
                  aria-label="Ad soyadı düzenle"
                  title="Ad soyadı düzenle"
                  @click="startEditing('heroName')"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                </button>
              </div>

              <div v-if="editingCard === 'heroName'" class="card-edit-actions">
                <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">Vazgeç</button>
                <button type="submit" class="btn btn--sm btn--accent" :disabled="savingCard === 'heroName'">
                  {{ savingCard === 'heroName' ? 'Kaydediliyor…' : 'Kaydet' }}
                </button>
              </div>
            </component>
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
                  <div v-if="company.name" class="profile-kv">
                    <dt>Şirket Adı</dt>
                    <dd>{{ company.name }}</dd>
                  </div>
                  <div v-if="company.industry" class="profile-kv">
                    <dt>Sektör</dt>
                    <dd>{{ company.industry }}</dd>
                  </div>
                  <div v-if="company.companySize" class="profile-kv">
                    <dt>Çalışan Sayısı</dt>
                    <dd>{{ company.companySize }}</dd>
                  </div>
                  <div v-if="company.foundedYear" class="profile-kv">
                    <dt>Kuruluş Yılı</dt>
                    <dd>{{ company.foundedYear }}</dd>
                  </div>
                  <div v-if="company.tagline" class="profile-kv profile-kv--full">
                    <dt>Slogan / Kısa Başlık</dt>
                    <dd>{{ company.tagline }}</dd>
                  </div>
                </dl>
              </div>
            </div>
            <form v-else class="stack editing-form" novalidate @submit.prevent="saveCard('identity')">
              <span class="field__label">Şirket Bilgileri</span>
              <div class="field-grid">
                <label class="field">
                  <span class="field__label">Şirket Adı <span class="required-mark">*</span></span>
                  <input
                    v-model="form.name"
                    class="input"
                    :class="{ 'is-invalid': Boolean(companyNameError) }"
                    maxlength="200"
                    placeholder="Örn. Acme Teknoloji A.Ş."
                    required
                    @input="companyNameError = ''"
                  />
                  <span v-if="companyNameError" class="field-error">{{ companyNameError }}</span>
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
                  <span class="field__label">Çalışan Sayısı</span>
                  <SlidingSelect v-model="form.companySize" :options="companySizeSelectOptions" aria-label="Çalışan Sayısı" />
                </div>
                <div class="field">
                  <span class="field__label">Kuruluş Yılı</span>
                  <el-select-v2
                    v-model="form.foundedYear"
                    :options="foundedYearOptions"
                    filterable
                    clearable
                    placeholder="Yıl seçin"
                    no-match-text="Bulunamadı"
                    style="width: 100%"
                  />
                </div>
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
            <form v-else class="stack editing-form" @submit.prevent="saveCard('about')">
              <label class="field">
                <span class="field__label">Şirket Hakkında</span>
                <textarea v-model="form.about" class="textarea" rows="4" maxlength="4000" placeholder="Şirket kültürü, ekip, ürünler ve çalışma ortamı..."></textarea>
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

        <!-- Konum & İş Yeri Adresleri -->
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
          <button
            v-else
            type="button"
            class="panel__edit-btn identity-hero__edit"
            aria-label="Yeni adres ekle"
            title="Yeni adres ekle"
            @click="startEditingAddress(null)"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <div v-if="editingCard !== 'location'" class="address-hero__view">
              <span class="field__label">Konum &amp; İş Yeri Adresleri</span>

              <div v-if="savedAddresses.length" class="stack-sm">
                <div v-for="addr in savedAddresses" :key="addr.id" class="section-box address-item-card">
                  <div class="address-item-card__main">
                    <div class="address-item-card__head">
                      <strong v-if="addr.label" class="address-item-card__label">{{ addr.label }}</strong>
                      <span v-if="addr.isPrimary" class="pill pill--accent">Ana adres</span>
                    </div>
                    <p class="address-hero__text">{{ formatCompanyAddressLine(addr) }}</p>
                  </div>
                  <div class="address-item-card__actions">
                    <button
                      v-if="!addr.isPrimary"
                      type="button"
                      class="btn btn--sm btn--ghost"
                      :disabled="savingCard === 'location'"
                      @click="setPrimaryAddress(addr.id)"
                    >
                      Ana adres yap
                    </button>
                    <button
                      type="button"
                      class="panel__edit-btn"
                      aria-label="Adresi düzenle"
                      title="Adresi düzenle"
                      @click="startEditingAddress(addr)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="panel__edit-btn panel__edit-btn--danger"
                      aria-label="Adresi sil"
                      title="Adresi sil"
                      :disabled="savingCard === 'location'"
                      @click="removeAddress(addr)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M3 6h18" />
                        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                      </svg>
                    </button>
                  </div>
                </div>
              </div>

              <div
                v-else
                class="section-box section-box--clickable"
                role="button"
                tabindex="0"
                @click="startEditingAddress(null)"
                @keydown.enter.prevent="startEditingAddress(null)"
                @keydown.space.prevent="startEditingAddress(null)"
              >
                <p class="muted small" style="margin: 0">Henüz konum bilgisi eklenmedi. Eklenen ilk adres varsayılan ana adres olur.</p>
              </div>
            </div>

            <form v-else class="stack editing-form" @submit.prevent="saveAddressForm">
              <span class="field__label">{{ editingAddressId === '__new__' ? 'Yeni İş Yeri Adresi' : 'Adresi Düzenle' }}</span>
              <label class="field">
                <span class="field__label">Konum adı (opsiyonel)</span>
                <input v-model="addressForm.label" class="input" maxlength="80" placeholder="Örn. Merkez Yerleşke, Teknopark Şubesi" />
              </label>

              <AddressFields
                v-model="addressForm"
                :disabled="savingCard === 'location'"
                address-placeholder="Mahalle, cadde, bina ve daire bilgisi…"
              />

              <label v-if="savedAddresses.length > 0" class="check-row">
                <input v-model="addressForm.isPrimary" type="checkbox" />
                <span>Ana şirket adresi olarak işaretle</span>
              </label>
              <p v-else class="form-note" style="margin: 0">İlk eklenen adres varsayılan olarak ana adres kabul edilir.</p>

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
            <form v-else class="stack editing-form" @submit.prevent="saveCard('contact')">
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
            <form v-else class="stack editing-form" @submit.prevent="saveCard('links')">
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
      <aside class="rail profile-todo-rail" :class="{ 'is-complete': completionPct === 100 }">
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
  min-width: 0;
}

.identity-hero {
  position: relative;
  min-width: 0;
  max-width: 100%;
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
  right: 16px;
  z-index: 2;
}

.identity-hero__body {
  padding: 0;
  min-width: 0;
}

.editing-form {
  padding-right: 42px;
  min-width: 0;
}

.editing-form .field,
.editing-form .textarea,
.editing-form .input {
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.required-mark {
  color: var(--danger, #dc2626);
}

.input.is-invalid {
  border-color: var(--danger, #dc2626);
}

.field-error {
  margin-top: 4px;
  font-size: 0.78rem;
  color: var(--danger, #dc2626);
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
  display: flex;
  align-items: center;
  gap: 16px;
}

.profile-avatar--hero {
  width: 68px;
  height: 68px;
  min-width: 68px;
  min-height: 68px;
  display: block;
  font-size: 1.35rem;
}

.profile-avatar--hero.profile-avatar--empty {
  display: grid;
  place-items: center;
  background: var(--surface-2);
  color: var(--muted);
  border: 1.5px solid var(--line-strong);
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

.identity-inline-input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 4px 10px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-control);
  background: var(--surface);
  color: var(--ink);
  font-family: inherit;
  transition: border-color 140ms ease, box-shadow 140ms ease;
}

.identity-inline-input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.identity-inline-input--name {
  font-size: 1.25rem;
  font-weight: 700;
  line-height: 1.25;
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
  color: var(--ink);
}

.panel__edit-btn--danger:hover {
  color: var(--danger, #dc2626);
}

.panel__edit-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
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

.address-hero__view,
.summary-hero__view,
.contact-hero__view,
.experience-hero__view,
.links-hero__view {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 42px;
  min-width: 0;
}

.address-hero__text {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.5;
  color: var(--ink);
  word-break: break-word;
}

.section-box {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-surface);
  box-shadow: var(--shadow-xs);
  padding: 14px 16px;
  transition: border-color 160ms var(--ease), box-shadow 160ms var(--ease);
}

.address-item-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.address-item-card__main {
  flex: 1;
  min-width: 0;
}

.address-item-card__head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 3px;
}

.address-item-card__label {
  font-size: 0.86rem;
  color: var(--ink);
}

.address-item-card__actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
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

.card-edit-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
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

  .profile-todo-rail .rail-card {
    width: 100%;
  }

  .profile-todo-rail.is-complete {
    max-height: 0;
  }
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
}

.profile-todo-box {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  border-radius: 4px;
  border: 1.5px solid var(--line-strong);
  display: grid;
  place-items: center;
}

.profile-todo-item.is-done .profile-todo-box {
  background: #22c55e;
  border-color: #22c55e;
  color: #ffffff;
}

.profile-todo-item.is-done .profile-todo-label {
  color: var(--muted);
  text-decoration: line-through;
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
  transition: filter 180ms ease, opacity 180ms ease;
}

.profile-avatar-btn:not(.is-empty):hover .profile-avatar {
  filter: brightness(0.58);
}

.profile-avatar-btn.is-empty:hover .profile-avatar {
  opacity: 0.25;
}

.profile-avatar-btn__overlay {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  background: rgba(15, 23, 42, 0.56);
  color: #ffffff;
  display: grid;
  place-items: center;
  opacity: 0;
  transform: scale(0.84);
  pointer-events: none;
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.profile-avatar-btn:hover .profile-avatar-btn__overlay,
.profile-avatar-btn:focus-visible .profile-avatar-btn__overlay {
  opacity: 1;
  transform: scale(1);
}

.photo-editor {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  gap: 18px;
  align-items: center;
  padding-right: 42px;
}

@media (max-width: 680px) {
  .photo-editor {
    grid-template-columns: 1fr;
    padding-right: 0;
  }

  .editing-form {
    padding-right: 0;
  }
}

.photo-editor__stage {
  position: relative;
  min-height: 184px;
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

.photo-editor__frame {
  position: relative;
  display: inline-block;
  max-width: 100%;
  max-height: 260px;
  overflow: hidden;
  user-select: none;
  touch-action: none;
}

.photo-editor__img {
  display: block;
  max-width: 100%;
  max-height: 260px;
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
  min-height: 184px;
  border: 0;
  background: transparent;
  color: var(--ink-2);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 18px;
  cursor: pointer;
  text-align: center;
}

.photo-editor__empty small {
  color: var(--muted);
}

.photo-editor__controls {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 14px;
}

.photo-editor__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.photo-editor__actions .card-edit-actions {
  margin-left: auto;
  padding-top: 0;
}

.crop-slider {
  width: 100%;
  accent-color: var(--accent);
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

.profile-cv-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 14px;
  width: 100%;
}

.profile-cv-bar__info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1 1 220px;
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
</style>
