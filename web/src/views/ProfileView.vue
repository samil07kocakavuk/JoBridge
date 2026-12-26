<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import ResearchProfileView from './ResearchProfileView.vue';
const panel = ref(new URLSearchParams(location.search).get('panel') === 'academic' ? 'academic' : 'career');
const academic = computed(() => panel.value === 'academic');
const academicView = ref(null);
import { ElMessage, ElMessageBox } from 'element-plus';
import { createDefaultLocationSchema, formatAddressByCountry } from '../utils/addressFormat';
import { useLocale } from '../composables/useLocale';
import { useImageCrop } from '../composables/useImageCrop';
import SlidingSelect from '../components/SlidingSelect.vue';
import DriveLogo from '../components/DriveLogo.vue';
import ImageCropperModal from '../components/ImageCropperModal.vue';

const privacySelectOptions = [
  { label: 'Sadece ben', value: 'only_me' },
  { label: 'İşverenler', value: 'employers' },
  { label: 'Herkes', value: 'everyone' }
];

const phoneTypeSelectOptions = [
  { label: 'Mobil', value: 'mobile' },
  { label: 'Ev', value: 'home' },
  { label: 'İş', value: 'work' }
];

const websiteTypeSelectOptions = [
  { label: 'Blog', value: 'blog' },
  { label: 'Şirket', value: 'company' },
  { label: 'Diğer', value: 'other' },
  { label: 'Kişisel', value: 'personal' },
  { label: 'Portfolyo', value: 'portfolio' }
];

const employmentTypeSelectOptions = [
  { label: 'Tam zamanlı', value: 'full_time' },
  { label: 'Yarı zamanlı', value: 'part_time' },
  { label: 'Serbest çalışan', value: 'self_employed' },
  { label: 'Freelance', value: 'freelance' },
  { label: 'Sözleşmeli', value: 'contract' },
  { label: 'Staj', value: 'internship' },
  { label: 'Çıraklık', value: 'apprenticeship' },
  { label: 'Mevsimlik', value: 'seasonal' }
];

const locationTypeSelectOptions = [
  { label: 'İş yerinde', value: 'on_site' },
  { label: 'Hibrit', value: 'hybrid' },
  { label: 'Uzaktan', value: 'remote' }
];

const proficiencySelectOptions = [
  { label: 'Ana dil', value: 'native' },
  { label: 'Akıcı', value: 'fluent' },
  { label: 'İleri', value: 'advanced' },
  { label: 'Orta', value: 'intermediate' },
  { label: 'Başlangıç', value: 'beginner' }
];
import { AsYouType, getExampleNumber, validatePhoneNumberLength } from 'libphonenumber-js';
import phoneExamples from 'libphonenumber-js/examples.mobile.json';
import {
  createProfileCertificate,
  createProfileEducation,
  createProfileExperience,
  createProfileLanguage,
  createProfileProject,
  deleteProfileCertificate,
  deleteProfileCvFile,
  deleteProfileEducation,
  deleteProfileExperience,
  deleteProfileLanguage,
  deleteProfilePhoto,
  deleteProfileProject,
  downloadProfileCvPdf,
  getGrpcAnalysis,
  getProfile,
  getProfileCv,
  getProfileCvFileBlob,
  getResearchProfile,
  getSoapSummary,
  getSoapValidation,
  importProfileFromCv,
  importProfileFromText,
  importProfileFromUploadedCvs,
  importProfilePhotoFromDrive,
  listCvs,
  listLocationCountries,
  resetProfile,
  searchLocationCities,
  updateProfile,
  updateProfileCertificate,
  updateProfileEducation,
  updateProfileExperience,
  updateProfileLanguage,
  updateProfileProject,
  updateProfileSkills,
  uploadProfileCvFile,
  uploadProfilePhoto
} from '../api';
import { useAuthStore } from '../stores/auth';
import { useDateFormat } from '../composables/useDateFormat';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import { useLocationCascade } from '../composables/useLocationCascade';
import { DEGREE_OPTIONS, FIELD_OF_STUDY_OPTIONS, SCHOOL_OPTIONS } from '../data/education';

const router = useRouter();
const auth = useAuthStore();
const { locale , t } = useLocale();
const { formatDate } = useDateFormat();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();
const loading = ref(true);
const savingCard = ref('');
const editingCard = ref('');
const profile = ref(null);
const cvs = ref([]);
const researchProfile = ref(null);
const photoUploading = ref(false);
const avatarLoadError = ref(false);
const driveBoxOpen = ref(false);
const driveUrl = ref('');
const driveImporting = ref(false);
let focusTimer = null;
const openedPdfTimers = new Map();

const photoCrop = useImageCrop({
  outputSize: 512,
  outputMimeType: 'image/jpeg',
  outputQuality: 0.92,
  outputFilename: 'profile-avatar.jpg',
  fileTooLargeMessage: 'Fotoğraf en fazla 3 MB olabilir',
  onError: (msg) => ElMessage.error(msg)
});

watch(
  () => profile.value?.photoUrl,
  () => {
    avatarLoadError.value = false;
  }
);

const identityCardRef = ref(null);
const addressCardRef = ref(null);
const contactCardRef = ref(null);
const summaryCardRef = ref(null);
const experienceCardRef = ref(null);
const educationCardRef = ref(null);
const linksCardRef = ref(null);
const skillsCardRef = ref(null);
const projectsCardRef = ref(null);
const certificatesCardRef = ref(null);
const languagesCardRef = ref(null);
const photoSectionRef = ref(null);

const headlineInput = ref(null);
const cityInput = ref(null);
const addressTextarea = ref(null);
const summaryInput = ref(null);
const linkedinInput = ref(null);

const phoneTypeLabels = {
  mobile: 'Mobil',
  home: 'Ev',
  work: 'İş'
};

const websiteTypeLabels = {
  blog: 'Blog',
  company: 'Şirket',
  other: 'Diğer',
  personal: 'Kişisel',
  portfolio: 'Portfolyo'
};

const employmentTypeLabels = {
  full_time: 'Tam zamanlı',
  part_time: 'Yarı zamanlı',
  self_employed: 'Serbest çalışan',
  freelance: 'Freelance',
  contract: 'Sözleşmeli',
  internship: 'Staj',
  apprenticeship: 'Çıraklık',
  seasonal: 'Mevsimlik'
};

const locationTypeLabels = {
  on_site: 'İş yerinde',
  hybrid: 'Hibrit',
  remote: 'Uzaktan'
};

const editingExperienceId = ref('');
const savingExperience = ref(false);
const expForm = reactive({
  title: '',
  employmentType: 'full_time',
  company: '',
  location: '',
  locationType: 'on_site',
  startMonth: '',
  startMonthNum: '',
  startYear: '',
  endMonth: '',
  endMonthNum: '',
  endYear: '',
  isCurrent: false,
  description: ''
});

const form = reactive({
  firstName: '',
  lastName: '',
  additionalName: '',
  headline: '',
  country: '',
  region: '',
  city: '',
  district: '',
  postalCode: '',
  industry: '',
  summary: '',
  profileSlug: '',
  phoneCountry: 'TR',
  phone: '',
  phoneType: 'mobile',
  address: '',
  birthday: '',
  birthDay: '',
  birthMonth: '',
  birthYear: '',
  portfolioUrl: '',
  websiteType: 'portfolio',
  linkedinUrl: '',
  githubUrl: '',
  customLinks: [],
  privacy: {
    email: 'employers',
    phone: 'employers',
    address: 'only_me',
    birthday: 'only_me'
  }
});

const isEmailVerified = computed(() => auth.user?.emailVerified === true);

const hasAddressInfo = computed(() =>
  Boolean(
    profile.value?.country ||
      profile.value?.region ||
      profile.value?.city ||
      profile.value?.district ||
      profile.value?.postalCode ||
      profile.value?.address
  )
);

const hasLinksInfo = computed(() =>
  Boolean(profile.value?.githubUrl || profile.value?.linkedinUrl || profile.value?.customLinks?.length)
);

const hasContactOptionalInfo = computed(() =>
  Boolean(profile.value?.phone || profile.value?.birthday || profile.value?.portfolioUrl)
);

const resettingProfile = ref(false);

const hasExperiences = computed(() => (profile.value?.experiences?.length ?? 0) > 0);
const hasEducations = computed(() => (profile.value?.educations?.length ?? 0) > 0);

const displayFullName = computed(() => {
  const parts = [
    profile.value?.firstName?.trim(),
    profile.value?.additionalName?.trim(),
    profile.value?.lastName?.trim()
  ].filter(Boolean);
  return parts.length ? parts.join(' ') : profile.value?.name || '—';
});

const phoneCodes = ref([]);
const {
  countryOptions,
  regionOptions,
  cityOptions,
  districtOptions,
  countrySelectOptions,
  regionSelectOptions,
  citySelectOptions,
  districtSelectOptions,
  locationSchema,
  syncCascade: syncAddressOptions,
  onCountryChange,
  onRegionChange,
  onCityChange,
  onDistrictChange,
  onRegionSearch,
  onCitySearch,
  onDistrictSearch
} = useLocationCascade({
  getLocation: () => form,
  patchLocation: (fields) => Object.assign(form, fields)
});

const formattedViewAddress = computed(() =>
  formatAddressByCountry(profile.value || {}, locationSchema.value.addressFormat)
);

const formattedEditAddress = computed(() =>
  formatAddressByCountry(form, locationSchema.value.addressFormat)
);
const INTL_LOCALES = {
  tr: 'tr-TR',
  en: 'en-US',
  zh: 'zh-CN',
  hi: 'hi-IN',
  es: 'es-ES',
  fr: 'fr-FR'
};

const TR_MONTH_LABELS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık'
];

const intlLocale = computed(() => INTL_LOCALES[locale.value] || 'tr-TR');

const monthOptions = computed(() => {
  if (locale.value === 'tr') {
    return TR_MONTH_LABELS.map((label, idx) => ({
      value: String(idx + 1).padStart(2, '0'),
      label
    }));
  }
  const formatter = new Intl.DateTimeFormat(intlLocale.value, { month: 'long', timeZone: 'UTC' });
  return Array.from({ length: 12 }, (_, idx) => {
    const raw = formatter.format(new Date(Date.UTC(2024, idx, 15)));
    return {
      value: String(idx + 1).padStart(2, '0'),
      label: raw.charAt(0).toLocaleUpperCase(intlLocale.value) + raw.slice(1)
    };
  });
});

const currentYear = new Date().getFullYear();
const birthYearOptions = Array.from({ length: 101 }, (_, i) => {
  const yr = String(currentYear - i);
  return { value: yr, label: yr };
});

const experienceYearOptions = Array.from({ length: 65 }, (_, i) => {
  const yr = String(currentYear - i);
  return { value: yr, label: yr };
});

const educationYearOptions = Array.from({ length: 67 }, (_, i) => {
  const yr = String(currentYear + 6 - i);
  return { value: yr, label: yr };
});

const expCityOptions = ref([]);
const expCityLoading = ref(false);

async function searchExperienceCities(query = '') {
  expCityLoading.value = true;
  try {
    const res = await searchLocationCities(query);
    const list = res?.cities || [];
    const current = expForm.location?.trim();
    const merged = current && !list.includes(current) ? [current, ...list] : list;
    expCityOptions.value = merged.map((city) => ({ value: city, label: city }));
  } catch {
    expCityOptions.value = [];
  } finally {
    expCityLoading.value = false;
  }
}

const birthDayOptions = computed(() => {
  const month = Number(form.birthMonth);
  const year = Number(form.birthYear) || 2000;
  const maxDays = month ? new Date(year, month, 0).getDate() : 31;
  return Array.from({ length: maxDays }, (_, i) => {
    const val = String(i + 1).padStart(2, '0');
    return { value: val, label: String(i + 1) };
  });
});

function syncBirthdayDayLimit() {
  if (!form.birthDay || !form.birthMonth) return;
  const year = Number(form.birthYear) || 2000;
  const maxDays = new Date(year, Number(form.birthMonth), 0).getDate();
  if (Number(form.birthDay) > maxDays) {
    form.birthDay = '';
  }
}
const phoneCodeQuery = ref('');

function filterPhoneCodes(query) {
  phoneCodeQuery.value = String(query || '').trim().toLocaleLowerCase('tr');
}

function dialForIso(isoCode) {
  return phoneCodes.value.find((p) => p.isoCode === isoCode)?.dial || '+90';
}

function maxDigitsForIso(isoCode) {
  const iso = isoCode || 'TR';
  try {
    const ex = getExampleNumber(iso, phoneExamples);
    if (ex) {
      const national = ex.formatNational();
      const normalized = iso === 'TR' ? national.replace(/^0/, '') : national;
      const len = normalized.replace(/\D/g, '').length;
      if (len > 0) return len;
    }
  } catch {
    // fallback to E.164 max
  }
  return 15;
}

function formatNationalPhone(raw, isoCode) {
  const iso = isoCode || 'TR';
  const maxLen = maxDigitsForIso(iso);
  let digits = String(raw || '').replace(/\D/g, '').slice(0, maxLen);
  if (!digits) return '';
  while (digits.length > 1 && validatePhoneNumberLength(digits, iso) === 'TOO_LONG') {
    digits = digits.slice(0, -1);
  }
  try {
    return new AsYouType(iso).input(digits);
  } catch {
    return digits;
  }
}

const phonePlaceholder = computed(() => {
  const iso = form.phoneCountry || 'TR';
  try {
    const ex = getExampleNumber(iso, phoneExamples);
    if (ex) {
      const national = ex.formatNational();
      return iso === 'TR' ? national.replace(/^0/, '') : national;
    }
  } catch {
    // ignore unsupported territory
  }
  return '500 000 00 00';
});

function onPhoneInput(event) {
  const formatted = formatNationalPhone(event?.target?.value ?? form.phone, form.phoneCountry);
  form.phone = formatted;
  if (event?.target && event.target.value !== formatted) {
    event.target.value = formatted;
  }
}

function onPhoneCountryChange(nextIso) {
  if (form.phone) {
    form.phone = formatNationalPhone(form.phone, nextIso);
  }
}

function sanitizePersonName(raw) {
  return String(raw || '').replace(/[^\p{L}\s.'-]/gu, '');
}

function onPersonNameInput(field, event) {
  const cleaned = sanitizePersonName(event?.target?.value ?? form[field]);
  form[field] = cleaned;
  if (event?.target && event.target.value !== cleaned) {
    event.target.value = cleaned;
  }
}

function onPostalCodeInput(event) {
  const raw = String(event?.target?.value ?? form.postalCode);
  const cleaned =
    form.country === 'Türkiye'
      ? raw.replace(/\D/g, '').slice(0, 5)
      : raw.replace(/[^A-Za-z0-9\s-]/g, '').toUpperCase().slice(0, 20);
  form.postalCode = cleaned;
  if (event?.target && event.target.value !== cleaned) {
    event.target.value = cleaned;
  }
}

function onSlugInput(event) {
  const raw = String(event?.target?.value ?? form.profileSlug);
  const cleaned = raw.replace(/[^a-zA-Z0-9-]/g, '').toLowerCase().slice(0, 80);
  form.profileSlug = cleaned;
  if (event?.target && event.target.value !== cleaned) {
    event.target.value = cleaned;
  }
}

const phoneCodeSelectOptions = computed(() => {
  const base = phoneCodes.value.length
    ? phoneCodes.value
    : [{ isoCode: 'TR', name: 'Türkiye', dial: '+90' }];
  const mapped = base.map((p) => ({
    value: p.isoCode,
    label: p.dial,
    dial: p.dial,
    isoLower: p.isoCode.toLowerCase(),
    searchText: `${p.dial} ${p.name} ${p.isoCode}`.toLocaleLowerCase('tr')
  }));
  if (!phoneCodeQuery.value) return mapped;
  return mapped.filter((item) => item.searchText.includes(phoneCodeQuery.value));
});

function parsePhoneValue(rawPhone) {
  const value = String(rawPhone || '').trim();
  if (!value) return { phoneCountry: 'TR', phone: '' };
  if (value.startsWith('+') && phoneCodes.value.length) {
    const sortedByDialLen = [...phoneCodes.value].sort((a, b) => b.dial.length - a.dial.length);
    const match =
      sortedByDialLen.find(
        (item) => value === item.dial || value.startsWith(`${item.dial} `) || value.startsWith(`${item.dial}-`)
      ) || sortedByDialLen.find((item) => value.startsWith(item.dial));
    if (match) {
      return {
        phoneCountry: match.isoCode,
        phone: value.slice(match.dial.length).trim()
      };
    }
  }
  return { phoneCountry: 'TR', phone: value };
}

async function loadCountries() {
  if (countryOptions.value.length && phoneCodes.value.length) return;
  try {
    const res = await listLocationCountries();
    countryOptions.value = res?.countries || [];
    phoneCodes.value = res?.phoneCodes || [];
  } catch {
    countryOptions.value = [];
    phoneCodes.value = [];
  }
}

const editingEducationId = ref('');
const savingEducation = ref(false);
const eduForm = reactive({
  school: '',
  degree: '',
  fieldOfStudy: '',
  startMonth: '',
  startMonthNum: '',
  startYear: '',
  endMonth: '',
  endMonthNum: '',
  endYear: '',
  isCurrent: false,
  grade: '',
  description: ''
});

function fillForm(data) {
  form.firstName = data.firstName ?? '';
  form.lastName = data.lastName ?? '';
  form.additionalName = data.additionalName ?? '';
  form.headline = data.headline ?? '';
  form.country = data.country ?? '';
  form.region = data.region ?? '';
  form.city = data.city ?? '';
  form.district = data.district ?? '';
  form.postalCode = data.postalCode ?? '';
  form.industry = data.industry ?? '';
  form.summary = data.summary ?? '';
  form.profileSlug = data.profileSlug ?? '';
  const parsedPhone = parsePhoneValue(data.phone);
  form.phoneCountry = parsedPhone.phoneCountry;
  form.phone = formatNationalPhone(parsedPhone.phone, parsedPhone.phoneCountry);
  form.phoneType = data.phoneType || 'mobile';
  form.address = data.address ?? '';
  form.birthday = data.birthday ?? '';
  if (data.birthday && /^\d{4}-\d{2}-\d{2}$/.test(data.birthday)) {
    const [y, m, d] = data.birthday.split('-');
    form.birthYear = y;
    form.birthMonth = m;
    form.birthDay = d;
  } else {
    form.birthYear = '';
    form.birthMonth = '';
    form.birthDay = '';
  }
  form.portfolioUrl = data.portfolioUrl ?? '';
  form.websiteType = data.websiteType || 'portfolio';
  form.linkedinUrl = data.linkedinUrl ?? '';
  form.githubUrl = data.githubUrl ?? '';
  form.customLinks = (data.customLinks ?? []).map((item) => ({
    label: item.label ?? '',
    url: item.url ?? ''
  }));
  form.privacy = {
    email: data.privacy?.email || 'employers',
    phone: data.privacy?.phone || 'employers',
    address: data.privacy?.address || 'only_me',
    birthday: data.privacy?.birthday || 'only_me'
  };
  if (editingCard.value !== 'address') {
    if (data.country) {
      syncAddressOptions({ country: data.country, region: data.region, city: data.city }).catch(() => {});
    } else {
      locationSchema.value = createDefaultLocationSchema();
      regionOptions.value = [];
      cityOptions.value = [];
      districtOptions.value = [];
    }
  }
}

function formatBirthday(value) {
  if (!value) return '—';
  return formatDate(value);
}

function resetPhotoEditorState() {
  photoCrop.reset(profile.value?.photoOriginalUrl || profile.value?.photoUrl || '');
  driveBoxOpen.value = false;
  driveUrl.value = '';
}

const cardRefMap = {
  identity: identityCardRef,
  photo: identityCardRef,
  address: addressCardRef,
  contact: contactCardRef,
  summary: summaryCardRef,
  experience: experienceCardRef,
  education: educationCardRef,
  skills: skillsCardRef,
  projects: projectsCardRef,
  certificates: certificatesCardRef,
  languages: languagesCardRef,
  links: linksCardRef
};

async function runCardFlip(cardKeys, mutate) {
  const keys = Array.isArray(cardKeys) ? cardKeys : [cardKeys];
  const cardEls = [...new Set(keys.map((key) => cardRefMap[key]?.value).filter(Boolean))];
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!cardEls.length || reduceMotion) {
    mutate();
    return;
  }

  const snapshots = cardEls.map((cardEl) => {
    const firstRects = new Map();
    cardEl.querySelectorAll('[data-flip-id]').forEach((el) => {
      firstRects.set(el.getAttribute('data-flip-id'), el.getBoundingClientRect());
    });
    return {
      cardEl,
      firstRects,
      firstHeight: cardEl.getBoundingClientRect().height
    };
  });

  mutate();
  await nextTick();

  for (const { cardEl, firstRects, firstHeight } of snapshots) {
    const lastHeight = cardEl.getBoundingClientRect().height;
    if (Math.abs(lastHeight - firstHeight) > 2) {
      cardEl.animate(
        [{ height: `${firstHeight}px` }, { height: `${lastHeight}px` }],
        { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    }

    cardEl.querySelectorAll('[data-flip-id]').forEach((el) => {
      const id = el.getAttribute('data-flip-id');
      const first = firstRects.get(id);
      if (!first) {
        el.animate(
          [
            { opacity: 0, transform: 'translateY(6px)' },
            { opacity: 1, transform: 'translateY(0)' }
          ],
          { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
        );
        return;
      }
      const last = el.getBoundingClientRect();
      if (!last.width || !last.height) return;
      const dx = first.left - last.left;
      const dy = first.top - last.top;
      const sx = first.width / last.width;
      const sy = first.height / last.height;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.02 && Math.abs(sy - 1) < 0.02) {
        return;
      }
      el.animate(
        [
          { transformOrigin: 'top left', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
          { transformOrigin: 'top left', transform: 'translate(0px, 0px) scale(1, 1)' }
        ],
        { duration: 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
    });
  }
}

function autoResizeAddress() {
  const el = addressTextarea.value;
  if (!el) return;
  el.style.height = 'auto';
  const nextHeight = Math.min(Math.max(el.scrollHeight, 58), 144);
  el.style.height = `${nextHeight}px`;
}

function startEditing(card) {
  if (profile.value) fillForm(profile.value);
  if (card === 'photo') resetPhotoEditorState();
  const prev = editingCard.value;
  const next = prev === card ? '' : card;
  runCardFlip([prev, card], () => {
    editingCard.value = next;
  });
  if (next === 'experience') {
    searchExperienceCities('');
  }
  if (next === 'address') {
    syncAddressOptions({ country: form.country, region: form.region, city: form.city });
    nextTick(autoResizeAddress);
  } else if (next === 'contact') {
    loadCountries().then(() => {
      if (profile.value?.phone) {
        const parsedPhone = parsePhoneValue(profile.value.phone);
        form.phoneCountry = parsedPhone.phoneCountry;
        form.phone = formatNationalPhone(parsedPhone.phone, parsedPhone.phoneCountry);
      }
    });
  }
}

function cancelEditing() {
  const prev = editingCard.value;
  if (profile.value) fillForm(profile.value);
  resetPhotoEditorState();
  runCardFlip(prev, () => {
    editingCard.value = '';
  });
}

async function openCardAndFocus(card, cardRef, inputRef) {
  if (profile.value) fillForm(profile.value);
  if (card === 'photo') resetPhotoEditorState();
  const prev = editingCard.value;
  await runCardFlip([prev, card], () => {
    editingCard.value = card;
  });
  if (card === 'address') {
    syncAddressOptions({ country: form.country, region: form.region, city: form.city });
    autoResizeAddress();
  } else if (card === 'contact') {
    await loadCountries();
    if (profile.value?.phone) {
      const parsedPhone = parsePhoneValue(profile.value.phone);
      form.phoneCountry = parsedPhone.phoneCountry;
      form.phone = formatNationalPhone(parsedPhone.phone, parsedPhone.phoneCountry);
    }
  }
  const target = inputRef?.value || cardRef?.value;
  if (!target) return;
  target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (inputRef?.value?.focus) {
    if (focusTimer) window.clearTimeout(focusTimer);
    focusTimer = window.setTimeout(() => {
      focusTimer = null;
      inputRef.value?.focus({ preventScroll: true });
    }, 260);
  }
}

const todoItems = computed(() => {
  if (academic.value) return academicView.value?.checklist ?? [];
  const hasEducation = Boolean(
    (profile.value?.educations?.length ?? 0) > 0 ||
      researchProfile.value?.field ||
      researchProfile.value?.degreeLevel ||
      cvs.value.some((cv) => Array.isArray(cv.education) && cv.education.length > 0)
  );
  const hasLinks = Boolean(
    profile.value?.linkedinUrl || profile.value?.githubUrl || profile.value?.portfolioUrl
  );

  const items = [
    {
      key: 'photo',
      label: 'Profil fotoğrafı ekle',
      done: Boolean(profile.value?.photoUrl),
      action: () => openCardAndFocus('photo', identityCardRef, null)
    },
    {
      key: 'headline',
      label: 'Başlık ekle',
      done: Boolean(profile.value?.headline),
      action: () => openCardAndFocus('identity', identityCardRef, headlineInput)
    },
    {
      key: 'city',
      label: 'Ülke ve şehir bilgisi ekle',
      done: Boolean(profile.value?.city && profile.value?.country),
      action: () => openCardAndFocus('address', addressCardRef, cityInput)
    },
    {
      key: 'email',
      label: 'E-posta adresi ekle',
      done: Boolean(profile.value?.email || auth.user?.email),
      action: () => openCardAndFocus('contact', contactCardRef, null),
      subItems: [
        {
          key: 'email-verify',
          label: 'E-posta adresini doğrula',
          done: isEmailVerified.value,
          action: () => {
            contactCardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            if (!isEmailVerified.value) openProfileEmailVerification();
          }
        }
      ]
    },
    {
      key: 'contact',
      label: 'Telefon ve profil URL ekle',
      done: Boolean(profile.value?.phone && profile.value?.profileSlug),
      action: () => openCardAndFocus('contact', contactCardRef, null)
    },
    {
      key: 'summary',
      label: 'Kısa profesyonel özet yaz',
      done: Boolean(profile.value?.summary),
      action: () => openCardAndFocus('summary', summaryCardRef, summaryInput)
    },
    {
      key: 'experience',
      label: 'Deneyim ekle',
      done: (profile.value?.experiences?.length ?? 0) > 0,
      action: () => startAddExperience()
    },
    {
      key: 'education',
      label: 'Eğitim bilgisi ekle',
      done: hasEducation,
      action: () => startAddEducation()
    },
    {
      key: 'skills',
      label: 'Yetkinlik ekle',
      done: (profile.value?.skills?.length ?? 0) > 0,
      action: async () => {
        await startEditingSkills();
        skillsCardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    },
    {
      key: 'projects',
      label: 'Proje ekle',
      done: (profile.value?.projects?.length ?? 0) > 0,
      action: async () => {
        await startAddProject();
        projectsCardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    },
    {
      key: 'certificates',
      label: 'Sertifika ekle',
      done: (profile.value?.certificates?.length ?? 0) > 0,
      action: async () => {
        await startAddCertificate();
        certificatesCardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    },
    {
      key: 'languages',
      label: 'Dil bilgisi ekle',
      done: (profile.value?.languages?.length ?? 0) > 0,
      action: async () => {
        await startAddLanguage();
        languagesCardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    },
    {
      key: 'links',
      label: 'LinkedIn, GitHub veya portfolyo ekle',
      done: hasLinks,
      action: () => openCardAndFocus('links', linksCardRef, linkedinInput)
    }
  ];

  const isFullyDone = (item) =>
    item.done && (!item.subItems?.length || item.subItems.every((sub) => sub.done));

  return [...items.filter((item) => !isFullyDone(item)), ...items.filter((item) => isFullyDone(item))];
});

const totalTodoCount = computed(() =>
  todoItems.value.reduce((acc, item) => acc + 1 + (item.subItems?.length ?? 0), 0)
);
const completedCount = computed(() =>
  todoItems.value.reduce(
    (acc, item) =>
      acc + (item.done ? 1 : 0) + (item.subItems ? item.subItems.filter((sub) => sub.done).length : 0),
    0
  )
);
const completionPercent = computed(() =>
  totalTodoCount.value ? Math.round((completedCount.value / totalTodoCount.value) * 100) : 0
);
const isProfileComplete = computed(
  () => totalTodoCount.value > 0 && completedCount.value === totalTodoCount.value
);

async function openProfileEmailVerification() {
  if (isEmailVerified.value || verifyPromptOpen.value) return;
  await ensureVerifiedEmail({ autoSend: true });
}

async function load() {
  if (!auth.isAuthenticated) return;
  loading.value = true;
  try {
    const [profileRes, cvsRes, researchRes] = await Promise.allSettled([
      getProfile(),
      listCvs(),
      getResearchProfile(),
      loadCountries(),
      auth.user?.emailVerified === undefined ? auth.refreshMe() : Promise.resolve()
    ]);
    if (profileRes.status !== 'fulfilled') throw profileRes.reason;
    await loadCountries();
    profile.value = profileRes.value;
    fillForm(profile.value);
    cvs.value = cvsRes.status === 'fulfilled' ? cvsRes.value : [];
    researchProfile.value = researchRes.status === 'fulfilled' ? researchRes.value : null;
  } catch (error) {
    ElMessage.error(error.message);
    router.push({ name: 'home' });
  } finally {
    loading.value = false;
  }
}

async function importFromDrive() {
  if (!driveUrl.value.trim()) {
    ElMessage.warning('Google Drive bağlantısı gir');
    return;
  }
  driveImporting.value = true;
  try {
    profile.value = await importProfilePhotoFromDrive(driveUrl.value.trim());
    resetPhotoEditorState();
    photoCrop.cropHasLocalChanges.value = true;
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: profile.value }));
    ElMessage.success('Drive görseli yüklendi; daireyi konumlandırıp kaydedebilirsin');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    driveImporting.value = false;
  }
}

async function removePhoto() {
  photoUploading.value = true;
  try {
    profile.value = await deleteProfilePhoto();
    resetPhotoEditorState();
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: profile.value }));
    ElMessage.success('Profil fotoğrafı kaldırıldı');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    photoUploading.value = false;
  }
}

async function saveCroppedPhoto() {
  if (!photoCrop.cropPreviewUrl.value) {
    cancelEditing();
    return;
  }
  photoUploading.value = true;
  try {
    const croppedFile = await photoCrop.exportCroppedFile();
    const originalToSend =
      photoCrop.pendingOriginalFile.value || (!profile.value?.photoOriginalUrl ? croppedFile : null);

    profile.value = await uploadProfilePhoto(croppedFile, originalToSend);
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: profile.value }));
    resetPhotoEditorState();
    await runCardFlip('photo', () => {
      editingCard.value = '';
    });
    ElMessage.success('Profil fotoğrafı kaydedildi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    photoUploading.value = false;
  }
}

async function saveCard(card) {
  savingCard.value = card;
  try {
    let payload = {};
    if (card === 'identity') {
      payload = {
        firstName: form.firstName,
        lastName: form.lastName,
        additionalName: form.additionalName,
        headline: form.headline,
        industry: form.industry
      };
    } else if (card === 'address') {
      payload = {
        country: form.country,
        region: form.region,
        city: form.city,
        district: form.district,
        postalCode: form.postalCode,
        address: form.address,
        privacy: { address: form.privacy.address }
      };
    } else if (card === 'contact') {
      const hasAnyBirth = Boolean(form.birthDay || form.birthMonth || form.birthYear);
      const hasAllBirth = Boolean(form.birthDay && form.birthMonth && form.birthYear);
      if (hasAnyBirth && !hasAllBirth) {
        ElMessage.warning('Doğum tarihi için gün, ay ve yıl seçin');
        savingCard.value = '';
        return;
      }
      const nextBirthday = hasAllBirth ? `${form.birthYear}-${form.birthMonth}-${form.birthDay}` : '';
      const selectedDial = dialForIso(form.phoneCountry);
      const localPhone = form.phone.trim();
      const fullPhone = localPhone ? (localPhone.startsWith('+') ? localPhone : `${selectedDial} ${localPhone}`) : '';
      payload = {
        profileSlug: form.profileSlug,
        phone: fullPhone,
        phoneType: form.phoneType,
        birthday: nextBirthday,
        portfolioUrl: form.portfolioUrl,
        websiteType: form.websiteType,
        privacy: {
          email: form.privacy.email,
          phone: form.privacy.phone,
          birthday: form.privacy.birthday
        }
      };
    } else if (card === 'summary') {
      payload = { summary: form.summary };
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
        githubUrl: form.githubUrl,
        linkedinUrl: form.linkedinUrl,
        customLinks: cleanedCustomLinks
      };
    }

    profile.value = await updateProfile(payload);
    fillForm(profile.value);
    await runCardFlip(card, () => {
      editingCard.value = '';
    });
    if (card === 'identity') {
      await auth.refreshMe().catch(() => {});
      window.dispatchEvent(new CustomEvent('profile:updated', { detail: profile.value }));
    }
    ElMessage.success('Değişiklikler kaydedildi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingCard.value = '';
  }
}

async function saveExperience(addAnother = false) {
  if (!expForm.startMonthNum || !expForm.startYear) {
    ElMessage.warning('Başlangıç ay ve yılını seçin');
    return;
  }
  if (!expForm.isCurrent && (!expForm.endMonthNum || !expForm.endYear)) {
    ElMessage.warning('Bitiş ay ve yılını seçin');
    return;
  }
  savingExperience.value = true;
  try {
    const startMonth = `${expForm.startYear}-${expForm.startMonthNum}`;
    const endMonth = expForm.isCurrent ? '' : `${expForm.endYear}-${expForm.endMonthNum}`;
    const payload = {
      title: expForm.title,
      employmentType: expForm.employmentType,
      company: expForm.company,
      location: expForm.location,
      locationType: expForm.locationType,
      startMonth,
      endMonth,
      isCurrent: expForm.isCurrent,
      description: expForm.description
    };
    profile.value = editingExperienceId.value
      ? await updateProfileExperience(editingExperienceId.value, payload)
      : await createProfileExperience(payload);
    editingExperienceId.value = '';
    if (addAnother) {
      resetExperienceForm();
      ElMessage.success('Deneyim eklendi; yeni deneyim girebilirsin');
    } else {
      await runCardFlip('experience', () => {
        editingCard.value = '';
      });
      ElMessage.success('Deneyim kaydedildi');
    }
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingExperience.value = false;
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

async function clearCard(card, label) {
  if (savingCard.value) return;
  const confirmed = await confirmDeleteAction(
    `${label} silmek istediğine emin misin?`,
    'Bilgiyi sil'
  );
  if (!confirmed) return;

  savingCard.value = card;
  try {
    let payload = {};
    if (card === 'summary') {
      payload = { summary: '' };
    } else if (card === 'address') {
      payload = { country: '', region: '', city: '', district: '', postalCode: '', address: '' };
    } else if (card === 'contact') {
      payload = { phone: '', birthday: '', portfolioUrl: '' };
    } else if (card === 'links') {
      payload = { githubUrl: '', linkedinUrl: '', customLinks: [] };
    }
    profile.value = await updateProfile(payload);
    if (editingCard.value === card) {
      await runCardFlip(card, () => {
        editingCard.value = '';
      });
    }
    fillForm(profile.value);
    if (card === 'address') {
      locationSchema.value = createDefaultLocationSchema();
      regionOptions.value = [];
      cityOptions.value = [];
      districtOptions.value = [];
    }
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: profile.value }));
    ElMessage.success(`${label} silindi`);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingCard.value = '';
  }
}

async function resetAllProfileData() {
  if (resettingProfile.value) return;
  const target = academic.value ? academicView.value : null;
  if (academic.value && (!target || target.busy || target.loading)) return;
  const confirmed = await confirmDeleteAction(
    target ? 'Akademik profilin, ORCID bağlantın ve tüm kayıtlı yayınların silinecek. Mesleki profilin, yüklediğin PDF dosyaları ve geçmiş başvuruların korunur. Devam etmek istiyor musun?' :
    'Özet, adres, iletişim detayları, deneyim, eğitim, yetkinlik, proje, sertifika, dil, bağlantı ve mevcut CV bilgilerin silinecek. Profil fotoğrafın ve hesap giriş bilgilerin korunur. Devam etmek istiyor musun?',
    'Profil verilerini sıfırla'
  );
  if (!confirmed) return;

  resettingProfile.value = true;
  try {
    if (target) {
      await target.reset();
      closeCvPreview();
      closeFillPanel();
      cvPreviewData.value = null;
      fillText.value = '';
      ElMessage.success('Akademik profil sıfırlandı');
      return;
    }
    profile.value = await resetProfile();
    cvs.value = [];
    closeCvPreview();
    fillForm(profile.value);
    skillsDraft.value = [];
    editingCard.value = '';
    resetPhotoEditorState();
    window.dispatchEvent(new CustomEvent('profile:updated', { detail: profile.value }));
    ElMessage.success('Profil verileri ve mevcut CV sıfırlandı');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    resettingProfile.value = false;
  }
}

async function clearSkills() {
  if (savingSkills.value) return;
  const confirmed = await confirmDeleteAction(
    'Tüm yetkinliklerini silmek istediğine emin misin?',
    'Yetkinlikleri sil'
  );
  if (!confirmed) return;

  savingSkills.value = true;
  try {
    profile.value = await updateProfileSkills([]);
    skillsDraft.value = [];
    if (editingCard.value === 'skills') {
      await runCardFlip('skills', () => {
        editingCard.value = '';
      });
    }
    ElMessage.success('Yetkinlikler silindi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingSkills.value = false;
  }
}

async function removeExperience(expId) {
  if (savingExperience.value) return;
  const exp = (profile.value?.experiences ?? []).find((item) => item.id === expId);
  const label = exp?.title ? `"${exp.title}" deneyimini` : 'Bu deneyimi';
  const confirmed = await confirmDeleteAction(`${label} silmek istediğine emin misin?`, 'Deneyimi sil');
  if (!confirmed) return;

  savingExperience.value = true;
  try {
    profile.value = await deleteProfileExperience(expId);
    if (editingExperienceId.value === expId) {
      editingExperienceId.value = '';
      await runCardFlip('experience', () => {
        editingCard.value = '';
      });
    }
    ElMessage.success('Deneyim silindi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingExperience.value = false;
  }
}

function resetExperienceForm() {
  expForm.title = '';
  expForm.employmentType = 'full_time';
  expForm.company = '';
  expForm.location = '';
  expForm.locationType = 'on_site';
  expForm.startMonth = '';
  expForm.startMonthNum = '';
  expForm.startYear = '';
  expForm.endMonth = '';
  expForm.endMonthNum = '';
  expForm.endYear = '';
  expForm.isCurrent = false;
  expForm.description = '';
}

async function startAddExperience() {
  resetExperienceForm();
  editingExperienceId.value = '';
  searchExperienceCities('');
  const prev = editingCard.value;
  await runCardFlip([prev, 'experience'], () => {
    editingCard.value = 'experience';
  });
  experienceCardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function startEditExperience(exp) {
  editingExperienceId.value = exp.id;
  expForm.title = exp.title ?? '';
  expForm.employmentType = exp.employmentType || 'full_time';
  expForm.company = exp.company ?? '';
  expForm.location = exp.location ?? '';
  expForm.locationType = exp.locationType || 'on_site';
  expForm.startMonth = exp.startMonth ?? '';
  if (exp.startMonth && /^\d{4}-\d{2}$/.test(exp.startMonth)) {
    const [sy, sm] = exp.startMonth.split('-');
    expForm.startYear = sy;
    expForm.startMonthNum = sm;
  } else {
    expForm.startYear = '';
    expForm.startMonthNum = '';
  }
  expForm.endMonth = exp.endMonth ?? '';
  if (exp.endMonth && /^\d{4}-\d{2}$/.test(exp.endMonth)) {
    const [ey, em] = exp.endMonth.split('-');
    expForm.endYear = ey;
    expForm.endMonthNum = em;
  } else {
    expForm.endYear = '';
    expForm.endMonthNum = '';
  }
  expForm.isCurrent = Boolean(exp.isCurrent);
  expForm.description = exp.description ?? '';
  searchExperienceCities('');
  const prev = editingCard.value;
  runCardFlip([prev, 'experience'], () => {
    editingCard.value = 'experience';
  });
}

function formatMonthName(ym) {
  if (!ym) return '';
  const [y, m] = String(ym).split('-');
  if (!y || !m) return ym;
  const monthLabel = monthOptions.value.find((opt) => opt.value === m)?.label;
  return monthLabel ? `${monthLabel} ${y}` : `${m}.${y}`;
}

function formatExperienceRange(exp) {
  const start = formatMonthName(exp?.startMonth);
  if (!start) return '';
  if (exp?.isCurrent || !exp?.endMonth) return `${start} -`;
  return `${start} - ${formatMonthName(exp.endMonth)}`;
}

function formatExperienceLocation(exp) {
  const type = exp?.locationType || 'on_site';
  const loc = String(exp?.location || '').trim();
  if (type === 'remote') return locationTypeLabels.remote;
  if (type === 'hybrid') return [loc, locationTypeLabels.hybrid].filter(Boolean).join(' · ');
  return loc;
}

function onEduGradeInput(event) {
  const cleaned = event.target.value.replace(/[^0-9.,/\s]/g, '').slice(0, 15);
  eduForm.grade = cleaned;
  if (event.target.value !== cleaned) {
    event.target.value = cleaned;
  }
}

function resetEducationForm() {
  eduForm.school = '';
  eduForm.degree = '';
  eduForm.fieldOfStudy = '';
  eduForm.startMonth = '';
  eduForm.startMonthNum = '';
  eduForm.startYear = '';
  eduForm.endMonth = '';
  eduForm.endMonthNum = '';
  eduForm.endYear = '';
  eduForm.isCurrent = false;
  eduForm.grade = '';
  eduForm.description = '';
}

async function startAddEducation() {
  resetEducationForm();
  editingEducationId.value = '';
  const prev = editingCard.value;
  await runCardFlip([prev, 'education'], () => {
    editingCard.value = 'education';
  });
  educationCardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function startEditEducation(edu) {
  editingEducationId.value = edu.id;
  eduForm.school = edu.school ?? '';
  eduForm.degree = edu.degree ?? '';
  eduForm.fieldOfStudy = edu.fieldOfStudy ?? '';
  eduForm.startMonth = edu.startMonth ?? '';
  const [sYear = '', sMonth = ''] = (edu.startMonth ?? '').split('-');
  eduForm.startYear = sYear;
  eduForm.startMonthNum = sMonth;
  eduForm.endMonth = edu.endMonth ?? '';
  const [eYear = '', eMonth = ''] = (edu.endMonth ?? '').split('-');
  eduForm.endYear = eYear;
  eduForm.endMonthNum = eMonth;
  eduForm.isCurrent = Boolean(edu.isCurrent);
  eduForm.grade = edu.grade ?? '';
  eduForm.description = edu.description ?? '';
  const prev = editingCard.value;
  runCardFlip([prev, 'education'], () => {
    editingCard.value = 'education';
  });
}

async function saveEducation() {
  if (!eduForm.school?.trim()) {
    ElMessage.warning('Lütfen okul veya üniversite seçin');
    return;
  }
  if (!eduForm.startMonthNum || !eduForm.startYear) {
    ElMessage.warning('Lütfen başlangıç ay ve yılını seçin');
    return;
  }
  if (!eduForm.isCurrent && (!eduForm.endMonthNum || !eduForm.endYear)) {
    ElMessage.warning('Lütfen bitiş ay ve yılını seçin');
    return;
  }
  savingEducation.value = true;
  try {
    const startMonth = `${eduForm.startYear}-${eduForm.startMonthNum}`;
    const endMonth = eduForm.isCurrent ? '' : `${eduForm.endYear}-${eduForm.endMonthNum}`;
    const payload = {
      school: eduForm.school.trim(),
      degree: eduForm.degree,
      fieldOfStudy: eduForm.fieldOfStudy?.trim() || '',
      startMonth,
      endMonth,
      isCurrent: eduForm.isCurrent,
      grade: eduForm.grade.trim(),
      description: eduForm.description
    };
    profile.value = editingEducationId.value
      ? await updateProfileEducation(editingEducationId.value, payload)
      : await createProfileEducation(payload);
    editingEducationId.value = '';
    await runCardFlip('education', () => {
      editingCard.value = '';
    });
    ElMessage.success('Eğitim bilgisi kaydedildi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingEducation.value = false;
  }
}

async function removeEducation(eduId) {
  if (savingEducation.value) return;
  const edu = (profile.value?.educations ?? []).find((item) => item.id === eduId);
  const label = edu?.school ? `"${edu.school}" eğitim bilgisini` : 'Bu eğitim bilgisini';
  const confirmed = await confirmDeleteAction(`${label} silmek istediğine emin misin?`, 'Eğitim bilgisini sil');
  if (!confirmed) return;

  savingEducation.value = true;
  try {
    profile.value = await deleteProfileEducation(eduId);
    if (editingEducationId.value === eduId) {
      editingEducationId.value = '';
      await runCardFlip('education', () => {
        editingCard.value = '';
      });
    }
    ElMessage.success('Eğitim bilgisi silindi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingEducation.value = false;
  }
}

const downloadingProfileCv = ref(false);
const cvPreviewOpen = ref(false);
const cvPreviewLoading = ref(false);
const cvPreviewError = ref('');
const cvPreviewData = ref(null);
const cvCustomName = ref('');
const fillPanelOpen = ref(false);
const fillMode = ref('file');
const fillText = ref('');
const fillTextImporting = ref(false);
const fillDragOver = ref(false);
const hasSideRail = computed(() => cvPreviewOpen.value || fillPanelOpen.value);
watch(panel, () => {
  closeCvPreview();
  closeFillPanel();
  cvPreviewData.value = null;
  cvCustomName.value = '';
  fillText.value = '';
  fillMode.value = 'file';
});

const CV_PROFICIENCY_LABELS = {
  native: 'Ana dil',
  fluent: 'Akıcı',
  advanced: 'İleri',
  intermediate: 'Orta',
  beginner: 'Başlangıç'
};

function formatCvMonthRange(start, end, isCurrent) {
  if (!start && !end) return '';
  const right = isCurrent || end === null ? 'Devam ediyor' : end || '';
  if (start && right) return `${start} - ${right}`;
  return start || right;
}

const cvContactParts = computed(() => {
  const contact = cvPreviewData.value?.contact;
  if (!contact) return [];
  return [
    contact.email,
    contact.phone,
    contact.location,
    contact.linkedin,
    contact.github,
    contact.website
  ].filter(Boolean);
});

const cvNonEmptyAcademicSections = computed(() =>
  (cvPreviewData.value?.academicSections ?? []).filter(([, value]) => Boolean(String(value ?? '').trim()))
);

const hasCvPreviewContent = computed(() => {
  const cv = cvPreviewData.value;
  if (!cv) return false;
  return Boolean(
    cv.headline ||
    cv.summary ||
    cvContactParts.value.length ||
    cvNonEmptyAcademicSections.value.length ||
    cv.skills?.length ||
    cv.experiences?.length ||
    cv.education?.length ||
    cv.projects?.length ||
    cv.certificates?.length ||
    cv.languages?.length
  );
});

function currentPdf() {
  if (academic.value) return academicView.value.pdf();
  return downloadProfileCvPdf({
    title: cvCustomName.value.trim(),
    headline: (profile.value?.headline || '').trim()
  });
}

async function loadCvPreview({ refresh = false } = {}) {
  cvPreviewLoading.value = true;
  cvPreviewError.value = '';
  try {
    const active = panel.value;
    const data = academic.value
      ? await academicView.value.preview({ refresh })
      : (await getProfileCv())?.atsCv ?? null;
    if (panel.value !== active || !cvPreviewOpen.value) return;
    cvPreviewData.value = data;
  } catch (error) {
    cvPreviewData.value = null;
    cvPreviewError.value = error?.message || 'CV önizlemesi yüklenemedi.';
    ElMessage.error(cvPreviewError.value);
  } finally {
    cvPreviewLoading.value = false;
  }
}

async function openCvPreview() {
  fillPanelOpen.value = false;
  if (!cvCustomName.value) {
    cvCustomName.value = `${displayFullName.value || 'Ozgecmis'} - ${academic.value ? 'Akademik CV' : 'CV'}`;
  }
  cvPreviewOpen.value = true;
  await loadCvPreview();
}

function toggleCvPreview() {
  if (cvPreviewOpen.value) {
    closeCvPreview();
    return;
  }
  openCvPreview();
}

function openFillPanel() {
  cvPreviewOpen.value = false;
  fillPanelOpen.value = true;
}

function closeFillPanel() {
  fillPanelOpen.value = false;
}

function toggleFillPanel() {
  if (fillPanelOpen.value) {
    closeFillPanel();
    return;
  }
  openFillPanel();
}

const swapSavedHeights = new WeakMap();

function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function onCardBeforeLeave(el) {
  const host = el?.parentElement;
  if (!host || prefersReducedMotion()) return;
  swapSavedHeights.set(host, host.getBoundingClientRect().height);
}

function onCardEnter(el) {
  const host = el?.parentElement;
  if (!host || prefersReducedMotion()) return;
  const fromHeight = swapSavedHeights.get(host);
  swapSavedHeights.delete(host);
  if (fromHeight === undefined) return;
  const toHeight = el.getBoundingClientRect().height;
  if (Math.abs(toHeight - fromHeight) < 2) return;
  host.style.overflow = 'hidden';
  host.style.height = `${fromHeight}px`;
  void host.offsetHeight;
  host.style.transition = 'height 260ms cubic-bezier(0.22, 1, 0.36, 1)';
  host.style.height = `${toHeight}px`;
}

function clearCardHostHeight(el) {
  const host = el?.parentElement;
  if (!host) return;
  host.style.height = '';
  host.style.overflow = '';
  host.style.transition = '';
}

function onCvPreviewWheel(event) {
  const card = event.currentTarget?.querySelector?.('.rail-card');
  if (!card) {
    event.preventDefault();
    return;
  }
  const canScroll = card.scrollHeight > card.clientHeight + 2;
  if (!canScroll) {
    event.preventDefault();
    return;
  }
  const atTop = card.scrollTop <= 0 && event.deltaY < 0;
  const atBottom = card.scrollTop + card.clientHeight >= card.scrollHeight - 1 && event.deltaY > 0;
  if (atTop || atBottom) {
    event.preventDefault();
  }
}

const MAX_UPLOADED_CVS = 3;
const cvFileInputRef = ref(null);
const aiImportInputRef = ref(null);
const cvFileUploading = ref(false);
const cvFileOpening = ref('');
const cvFileDeleting = ref('');
const aiImporting = ref(false);

const uploadedCvFiles = computed(() =>
  (cvs.value ?? [])
    .filter((item) => item?.file?.originalName || item?.file?.path)
    .slice(0, MAX_UPLOADED_CVS)
);

async function onUploadProfilePdfChange(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (file.type !== 'application/pdf') {
    ElMessage.error('Sadece PDF dosyası yükleyebilirsin');
    event.target.value = '';
    return;
  }
  if (uploadedCvFiles.value.length >= MAX_UPLOADED_CVS) {
    ElMessage.warning(`En fazla ${MAX_UPLOADED_CVS} adet PDF CV yükleyebilirsin`);
    event.target.value = '';
    return;
  }
  cvFileUploading.value = true;
  try {
    await uploadProfileCvFile(file);
    cvs.value = await listCvs();
    ElMessage.success('PDF CV profile yüklendi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    cvFileUploading.value = false;
    event.target.value = '';
  }
}

async function openUploadedProfilePdf(cvId) {
  if (cvFileOpening.value) return;
  cvFileOpening.value = cvId || 'default';
  try {
    const blob = await getProfileCvFileBlob(cvId);
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    const timerId = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      openedPdfTimers.delete(timerId);
    }, 60_000);
    openedPdfTimers.set(timerId, url);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    cvFileOpening.value = '';
  }
}

async function removeUploadedProfilePdf(cvItem) {
  if (!cvItem?.id || cvFileDeleting.value) return;
  const label = cvItem.file?.originalName || cvItem.title || 'Bu PDF CV';
  const confirmed = await confirmDeleteAction(`"${label}" dosyasını silmek istediğine emin misin?`, 'CV dosyasını sil');
  if (!confirmed) return;

  cvFileDeleting.value = cvItem.id;
  try {
    await deleteProfileCvFile(cvItem.id);
    cvs.value = await listCvs();
    ElMessage.success('PDF CV kaldırıldı');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    cvFileDeleting.value = '';
  }
}

async function applyImportedProfileResult(result, successMessage) {
  if (result?.profile) {
    profile.value = result.profile;
    fillForm(profile.value);
  }
  cvs.value = await listCvs();
  ElMessage.success(successMessage);
}

async function fillProfileFromUploadedCvs() {
  if (!uploadedCvFiles.value.length) {
    aiImportInputRef.value?.click();
    return;
  }
  if (aiImporting.value) return;
  aiImporting.value = true;
  try {
    if (academic.value) {
      const target = academicView.value;
      const files = await Promise.all(uploadedCvFiles.value.map(async item =>
        new File([await getProfileCvFileBlob(item.id)], item.file.originalName, { type: 'application/pdf' })
      ));
      await target.importFiles(files);
      return;
    }
    const result = await importProfileFromUploadedCvs();
    const count = result?.processedCount ?? uploadedCvFiles.value.length;
    await applyImportedProfileResult(
      result,
      count > 1
        ? `${count} CV birleştirilerek profil dolduruldu`
        : 'Profil yüklü CV bilgileriyle dolduruldu'
    );
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    aiImporting.value = false;
  }
}

async function importProfileDocFile(file) {
  if (!file || aiImporting.value) return;
  aiImporting.value = true;
  try {
    if (academic.value) {
      await academicView.value.importFiles([file]);
      return;
    }
    const result = await importProfileFromCv(file);
    await applyImportedProfileResult(result, 'Profil dosya bilgileriyle dolduruldu');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    aiImporting.value = false;
  }
}

async function onAiImportProfileChange(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    await importProfileDocFile(file);
  } finally {
    event.target.value = '';
  }
}

async function onFillDocDrop(event) {
  fillDragOver.value = false;
  const file = event.dataTransfer?.files?.[0];
  if (!file) return;
  await importProfileDocFile(file);
}

async function fillProfileFromText() {
  const text = fillText.value.trim();
  if (text.length < 20) {
    ElMessage.warning('Lütfen analiz için en az 20 karakterlik özgeçmiş metni gir');
    return;
  }
  if (fillTextImporting.value || aiImporting.value) return;
  fillTextImporting.value = true;
  try {
    if (academic.value) {
      await academicView.value.importFiles([new File([text], 'profil.txt', { type: 'text/plain' })]);
      return;
    }
    const result = await importProfileFromText(text);
    await applyImportedProfileResult(result, 'Profil metin bilgileriyle dolduruldu');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    fillTextImporting.value = false;
  }
}

function closeCvPreview() {
  cvPreviewOpen.value = false;
}

const soaLoading = ref('');
const soaResult = ref(null);
const soaLabel = ref('');

async function resolveSyncedProfileId() {
  const res = await getProfileCv();
  if (!res?.cvId) {
    throw new Error('Senkronize profil kaydı bulunamadı');
  }
  return res.cvId;
}

async function runSoapSummary() {
  if (soaLoading.value) return;
  soaLoading.value = 'soap-summary';
  try {
    const id = await resolveSyncedProfileId();
    const data = await getSoapSummary(id);
    soaLabel.value = 'SOAP Özet Yanıtı (port 8081 · WSDL)';
    soaResult.value = data;
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    soaLoading.value = '';
  }
}

async function runSoapValidation() {
  if (soaLoading.value) return;
  soaLoading.value = 'soap-validation';
  try {
    const id = await resolveSyncedProfileId();
    const data = await getSoapValidation(id);
    soaLabel.value = 'SOAP Doğrulama Yanıtı (port 8081 · WSDL)';
    soaResult.value = data;
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    soaLoading.value = '';
  }
}

async function runGrpcAnalysis() {
  if (soaLoading.value) return;
  soaLoading.value = 'grpc-analysis';
  try {
    const id = await resolveSyncedProfileId();
    const data = await getGrpcAnalysis(id);
    soaLabel.value = 'gRPC Analiz Yanıtı (port 50051 · Protobuf)';
    soaResult.value = data;
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    soaLoading.value = '';
  }
}

async function downloadProfileCv() {
  if (downloadingProfileCv.value) return;
  downloadingProfileCv.value = true;
  try {
    const blob = await currentPdf();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const rawName = (cvCustomName.value.trim() || `${profile.value?.profileSlug || 'jobridge'}-cv`).replace(/[^a-zA-Z0-9ğüşöçıİĞÜŞÖÇ _-]/g, '-');
    link.download = rawName.toLowerCase().endsWith('.pdf') ? rawName : `${rawName}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    downloadingProfileCv.value = false;
  }
}

// --- Yetkinlikler (Skills) ---
const skillsDraft = ref([]);
const skillInput = ref('');
const savingSkills = ref(false);

async function startEditingSkills() {
  skillsDraft.value = [...(profile.value?.skills ?? [])];
  skillInput.value = '';
  const prev = editingCard.value;
  await runCardFlip([prev, 'skills'], () => {
    editingCard.value = 'skills';
  });
}

function addSkillDraft() {
  const val = skillInput.value.trim();
  if (!val) return;
  if (!skillsDraft.value.some((s) => s.toLowerCase() === val.toLowerCase())) {
    skillsDraft.value.push(val);
  }
  skillInput.value = '';
}

function removeSkillDraft(index) {
  skillsDraft.value.splice(index, 1);
}

async function saveSkills() {
  if (savingSkills.value) return;
  if (skillInput.value.trim()) addSkillDraft();
  savingSkills.value = true;
  try {
    profile.value = await updateProfileSkills(skillsDraft.value);
    await runCardFlip('skills', () => {
      editingCard.value = '';
    });
    ElMessage.success('Yetkinlikler kaydedildi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingSkills.value = false;
  }
}

function parseYearMonth(ym) {
  if (ym && /^\d{4}-\d{2}$/.test(ym)) {
    const [year, monthNum] = ym.split('-');
    return { year, monthNum };
  }
  return { year: '', monthNum: '' };
}

function buildYearMonth(year, monthNum) {
  if (!year && !monthNum) return '';
  if (!year || !monthNum) return null;
  return `${year}-${monthNum}`;
}

// --- Projeler (Projects) ---
const editingProjectId = ref('');
const savingProject = ref(false);
const projectForm = reactive({
  name: '',
  url: '',
  technologiesText: '',
  startMonth: '',
  startMonthNum: '',
  startYear: '',
  endMonth: '',
  endMonthNum: '',
  endYear: '',
  isCurrent: false,
  description: ''
});

async function startAddProject() {
  editingProjectId.value = '';
  projectForm.name = '';
  projectForm.url = '';
  projectForm.technologiesText = '';
  projectForm.startMonth = '';
  projectForm.startMonthNum = '';
  projectForm.startYear = '';
  projectForm.endMonth = '';
  projectForm.endMonthNum = '';
  projectForm.endYear = '';
  projectForm.isCurrent = false;
  projectForm.description = '';
  const prev = editingCard.value;
  await runCardFlip([prev, 'projects'], () => {
    editingCard.value = 'projects';
  });
}

function startEditProject(proj) {
  editingProjectId.value = proj.id;
  projectForm.name = proj.name || '';
  projectForm.url = proj.url || '';
  projectForm.technologiesText = (proj.technologies ?? []).join(', ');
  projectForm.startMonth = proj.startMonth || '';
  const start = parseYearMonth(proj.startMonth);
  projectForm.startYear = start.year;
  projectForm.startMonthNum = start.monthNum;
  projectForm.endMonth = proj.endMonth || '';
  const end = parseYearMonth(proj.endMonth);
  projectForm.endYear = end.year;
  projectForm.endMonthNum = end.monthNum;
  projectForm.isCurrent = Boolean(proj.isCurrent);
  projectForm.description = proj.description || '';
  const prev = editingCard.value;
  runCardFlip([prev, 'projects'], () => {
    editingCard.value = 'projects';
  });
}

async function saveProject() {
  if (savingProject.value) return;
  if (!projectForm.name.trim()) {
    ElMessage.warning('Proje adı gereklidir');
    return;
  }
  const startMonth = buildYearMonth(projectForm.startYear, projectForm.startMonthNum);
  if (startMonth === null) {
    ElMessage.warning('Başlangıç için ay ve yılı birlikte seçin');
    return;
  }
  const endMonth = projectForm.isCurrent ? null : buildYearMonth(projectForm.endYear, projectForm.endMonthNum);
  if (!projectForm.isCurrent && endMonth === null) {
    ElMessage.warning('Bitiş için ay ve yılı birlikte seçin');
    return;
  }
  savingProject.value = true;
  try {
    const payload = {
      name: projectForm.name.trim(),
      url: projectForm.url.trim(),
      technologies: projectForm.technologiesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      startMonth,
      endMonth,
      isCurrent: projectForm.isCurrent,
      description: projectForm.description.trim()
    };
    profile.value = editingProjectId.value
      ? await updateProfileProject(editingProjectId.value, payload)
      : await createProfileProject(payload);
    editingProjectId.value = '';
    await runCardFlip('projects', () => {
      editingCard.value = '';
    });
    ElMessage.success('Proje kaydedildi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingProject.value = false;
  }
}

async function removeProject(projectId) {
  if (savingProject.value) return;
  const proj = (profile.value?.projects ?? []).find((item) => item.id === projectId);
  const label = proj?.name ? `"${proj.name}" projesini` : 'Bu projeyi';
  const confirmed = await confirmDeleteAction(`${label} silmek istediğine emin misin?`, 'Projeyi sil');
  if (!confirmed) return;

  savingProject.value = true;
  try {
    profile.value = await deleteProfileProject(projectId);
    if (editingProjectId.value === projectId) {
      editingProjectId.value = '';
      await runCardFlip('projects', () => {
        editingCard.value = '';
      });
    }
    ElMessage.success('Proje silindi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingProject.value = false;
  }
}

// --- Sertifikalar (Certificates) ---
const editingCertificateId = ref('');
const savingCertificate = ref(false);
const certForm = reactive({
  name: '',
  issuer: '',
  issueMonth: '',
  issueMonthNum: '',
  issueYear: '',
  credentialId: '',
  credentialUrl: ''
});

async function startAddCertificate() {
  editingCertificateId.value = '';
  certForm.name = '';
  certForm.issuer = '';
  certForm.issueMonth = '';
  certForm.issueMonthNum = '';
  certForm.issueYear = '';
  certForm.credentialId = '';
  certForm.credentialUrl = '';
  const prev = editingCard.value;
  await runCardFlip([prev, 'certificates'], () => {
    editingCard.value = 'certificates';
  });
}

function startEditCertificate(cert) {
  editingCertificateId.value = cert.id;
  certForm.name = cert.name || '';
  certForm.issuer = cert.issuer || '';
  certForm.issueMonth = cert.issueMonth || '';
  const issue = parseYearMonth(cert.issueMonth);
  certForm.issueYear = issue.year;
  certForm.issueMonthNum = issue.monthNum;
  certForm.credentialId = cert.credentialId || '';
  certForm.credentialUrl = cert.credentialUrl || '';
  const prev = editingCard.value;
  runCardFlip([prev, 'certificates'], () => {
    editingCard.value = 'certificates';
  });
}

async function saveCertificate() {
  if (savingCertificate.value) return;
  if (!certForm.name.trim() || !certForm.issuer.trim()) {
    ElMessage.warning('Sertifika adı ve veren kurum gereklidir');
    return;
  }
  const issueMonth = buildYearMonth(certForm.issueYear, certForm.issueMonthNum);
  if (issueMonth === null) {
    ElMessage.warning('Tarih için ay ve yılı birlikte seçin');
    return;
  }
  savingCertificate.value = true;
  try {
    const payload = {
      name: certForm.name.trim(),
      issuer: certForm.issuer.trim(),
      issueMonth,
      credentialId: certForm.credentialId.trim(),
      credentialUrl: certForm.credentialUrl.trim()
    };
    profile.value = editingCertificateId.value
      ? await updateProfileCertificate(editingCertificateId.value, payload)
      : await createProfileCertificate(payload);
    editingCertificateId.value = '';
    await runCardFlip('certificates', () => {
      editingCard.value = '';
    });
    ElMessage.success('Sertifika kaydedildi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingCertificate.value = false;
  }
}

async function removeCertificate(certId) {
  if (savingCertificate.value) return;
  const cert = (profile.value?.certificates ?? []).find((item) => item.id === certId);
  const label = cert?.name ? `"${cert.name}" sertifikasını` : 'Bu sertifikayı';
  const confirmed = await confirmDeleteAction(`${label} silmek istediğine emin misin?`, 'Sertifikayı sil');
  if (!confirmed) return;

  savingCertificate.value = true;
  try {
    profile.value = await deleteProfileCertificate(certId);
    if (editingCertificateId.value === certId) {
      editingCertificateId.value = '';
      await runCardFlip('certificates', () => {
        editingCard.value = '';
      });
    }
    ElMessage.success('Sertifika silindi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingCertificate.value = false;
  }
}

// --- Diller (Languages) ---
const LANGUAGE_PROFICIENCY_LABELS = {
  native: 'Ana dil',
  fluent: 'Akıcı',
  advanced: 'İleri',
  intermediate: 'Orta',
  beginner: 'Başlangıç'
};
const editingLanguageId = ref('');
const savingLanguage = ref(false);
const langForm = reactive({
  language: '',
  proficiency: 'intermediate'
});

async function startAddLanguage() {
  editingLanguageId.value = '';
  langForm.language = '';
  langForm.proficiency = 'intermediate';
  const prev = editingCard.value;
  await runCardFlip([prev, 'languages'], () => {
    editingCard.value = 'languages';
  });
}

function startEditLanguage(lang) {
  editingLanguageId.value = lang.id;
  langForm.language = lang.language || '';
  langForm.proficiency = lang.proficiency || 'intermediate';
  const prev = editingCard.value;
  runCardFlip([prev, 'languages'], () => {
    editingCard.value = 'languages';
  });
}

async function saveLanguage() {
  if (savingLanguage.value) return;
  if (!langForm.language.trim()) {
    ElMessage.warning('Dil adı gereklidir');
    return;
  }
  savingLanguage.value = true;
  try {
    const payload = {
      language: langForm.language.trim(),
      proficiency: langForm.proficiency
    };
    profile.value = editingLanguageId.value
      ? await updateProfileLanguage(editingLanguageId.value, payload)
      : await createProfileLanguage(payload);
    editingLanguageId.value = '';
    await runCardFlip('languages', () => {
      editingCard.value = '';
    });
    ElMessage.success('Dil bilgisi kaydedildi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingLanguage.value = false;
  }
}

async function removeLanguage(langId) {
  if (savingLanguage.value) return;
  const lang = (profile.value?.languages ?? []).find((item) => item.id === langId);
  const label = lang?.language ? `"${lang.language}" dil bilgisini` : 'Bu dil bilgisini';
  const confirmed = await confirmDeleteAction(`${label} silmek istediğine emin misin?`, 'Dil bilgisini sil');
  if (!confirmed) return;

  savingLanguage.value = true;
  try {
    profile.value = await deleteProfileLanguage(langId);
    if (editingLanguageId.value === langId) {
      editingLanguageId.value = '';
      await runCardFlip('languages', () => {
        editingCard.value = '';
      });
    }
    ElMessage.success('Dil bilgisi silindi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingLanguage.value = false;
  }
}

onMounted(load);

onBeforeUnmount(() => {
  if (focusTimer) {
    window.clearTimeout(focusTimer);
    focusTimer = null;
  }
  for (const [timerId, url] of openedPdfTimers.entries()) {
    window.clearTimeout(timerId);
    URL.revokeObjectURL(url);
  }
  openedPdfTimers.clear();
});
</script>

<template>
  <div class="profile-switch" role="radiogroup" aria-label="Profil görünümü">
    <label><input v-model="panel" type="radio" value="career" /> Mesleki profil</label>
    <label><input v-model="panel" type="radio" value="academic" /> Akademik profil</label>
  </div>
  <div class="page page--form" :class="{ 'page--cv-wide': hasSideRail }">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 100%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <div v-else class="split split--profile" :class="{ 'is-complete': isProfileComplete && !hasSideRail, 'has-cv-preview': hasSideRail }">
      <div class="stack profile-cards-stack">
        <!-- Kimlik (kart dışı üst profil bloğu) -->
        <section
          ref="identityCardRef"
          class="identity-hero"
          :class="{ 'identity-hero--editing': editingCard === 'photo' || editingCard === 'identity' }"
        >
          <button
            v-if="editingCard === 'identity' || editingCard === 'photo'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            :aria-label="t('ui.duzenlemeyi_kapat_tzbj')"
            :title="t('ui.duzenlemeyi_kapat_tzbj')"
            @click="cancelEditing"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <Transition
              name="card-swap"
              mode="out-in"
              @before-leave="onCardBeforeLeave"
              @enter="onCardEnter"
              @after-enter="clearCardHostHeight"
              @enter-cancelled="clearCardHostHeight"
            >
              <ImageCropperModal
                v-if="editingCard === 'photo'"
                key="photo-edit"
                :cropper="photoCrop"
                alt="Profil fotoğrafı kırpma alanı"
                empty-text="Fotoğrafı buraya sürükle veya seç"
                empty-hint="JPG, PNG, WEBP · maks 3 MB"
                flip-id="id-avatar"
                :disabled="photoUploading"
              >
                <template #controls-top="{ openFilePicker }">
                  <div class="stack-sm">
                    <button type="button" class="btn btn--sm" :disabled="photoUploading" @click="openFilePicker">
                      Yeni resim yükle
                    </button>

                    <button
                      type="button"
                      class="btn btn--sm btn--ghost photo-editor__drive-btn"
                      @click="driveBoxOpen = !driveBoxOpen"
                    >
                      <DriveLogo :size="15" />
                      <span>Google Drive’dan yükle</span>
                    </button>

                    <div v-if="driveBoxOpen" class="drive-import-box">
                      <input
                        v-model="driveUrl"
                        class="input"
                        type="url"
                        placeholder="https://drive.google.com/file/d/..."
                        @keyup.enter="importFromDrive"
                      />
                      <button
                        type="button"
                        class="btn btn--sm btn--accent"
                        :disabled="driveImporting"
                        @click="importFromDrive"
                      >
                        {{ driveImporting ? 'Alınıyor…' : 'Getir' }}
                      </button>
                    </div>
                  </div>
                </template>
                <template #controls-bottom>
                  <div class="stack-sm">
                    <button
                      v-if="profile?.photoUrl || photoCrop.cropPreviewUrl.value"
                      type="button"
                      class="btn btn--sm btn--danger"
                      :disabled="photoUploading"
                      @click="removePhoto"
                    >
                      {{ t('ui.resmi_kaldir_234q') }}
                    </button>
                    <div v-if="photoCrop.cropPreviewUrl.value && !photoCrop.cropError.value" class="card-edit-actions">
                      <button
                        type="button"
                        class="btn btn--sm btn--accent"
                        :disabled="photoUploading"
                        @click="saveCroppedPhoto"
                      >
                        {{ photoUploading ? 'Kaydediliyor…' : 'Kaydet' }}
                      </button>
                    </div>
                  </div>
                </template>
              </ImageCropperModal>

              <component
                :is="editingCard === 'identity' ? 'form' : 'div'"
                v-else
                key="identity-view"
                class="stack"
                :class="{ 'editing-form': editingCard === 'identity' }"
                @submit.prevent="editingCard === 'identity' && saveCard('identity')"
              >
                <div class="identity-hero__row">
                  <div ref="photoSectionRef" class="profile-photo-row">
                    <button
                      type="button"
                      data-flip-id="id-avatar"
                      class="profile-avatar-btn"
                      :title="t('ui.profil_fotografini_duzenle_q8mo')"
                      :aria-label="t('ui.profil_fotografini_duzenle_q8mo')"
                      @click="startEditing('photo')"
                    >
                      <img
                        v-if="profile?.photoUrl && !avatarLoadError"
                        :src="profile.photoUrl"
                        alt="Profil fotoğrafı"
                        class="profile-avatar profile-avatar--hero"
                        @error="avatarLoadError = true"
                      />
                      <div v-else class="profile-avatar profile-avatar--hero profile-avatar--empty">{{ (profile?.name || displayFullName || 'A').slice(0, 1) }}</div>
                      <span class="profile-avatar-btn__overlay" aria-hidden="true">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                        </svg>
                      </span>
                    </button>
                    <div class="identity-hero__meta">
                      <template v-if="editingCard === 'identity'">
                        <div class="identity-hero__name-inputs">
                          <input
                            :value="form.firstName"
                            class="identity-inline-input identity-inline-input--name"
                            maxlength="80"
                            :placeholder="t('ui.isim_5gjv')"
                            :aria-label="t('ui.isim_5gjv')"
                            required
                            @input="onPersonNameInput('firstName', $event)"
                          />
                          <input
                            :value="form.lastName"
                            class="identity-inline-input identity-inline-input--name"
                            maxlength="80"
                            :placeholder="t('ui.soyisim_1t6h')"
                            :aria-label="t('ui.soyisim_1t6h')"
                            @input="onPersonNameInput('lastName', $event)"
                          />
                        </div>
                        <input
                          ref="headlineInput"
                          v-model="form.headline"
                          class="identity-inline-input identity-inline-input--headline"
                          maxlength="200"
                          :placeholder="t('ui.baslik_wwln')"
                          :aria-label="t('ui.baslik_wwln')"
                        />
                      </template>
                      <template v-else>
                        <h1 class="identity-hero__name">{{ displayFullName }}</h1>
                        <p v-if="academic || profile?.headline" class="identity-hero__headline">{{ academic ? 'Akademik özgeçmiş' : profile.headline }}</p>
                      </template>
                    </div>
                    <div v-if="editingCard !== 'identity'" class="identity-hero__cv-actions">
                      <button
                        type="button"
                        class="btn btn--sm"
                        :class="cvPreviewOpen ? 'btn--accent is-active' : 'btn--ghost'"
                        @click="toggleCvPreview"
                      >
                        {{ cvPreviewOpen ? 'Önizlemeyi Kapat' : 'CV Görüntüle' }}
                      </button>
                      <button
                        type="button"
                        class="btn btn--sm"
                        :class="fillPanelOpen ? 'btn--accent is-active' : 'btn--primary'"
                        @click="toggleFillPanel"
                      >
                        {{ fillPanelOpen ? 'Paneli Kapat' : 'Profilimi Doldur' }}
                      </button>
                    </div>
                  </div>
                  <button
                    v-if="editingCard !== 'identity'"
                    type="button"
                    class="panel__edit-btn identity-hero__edit"
                    :aria-label="t('ui.kimlik_bilgilerini_duzenle_1iql')"
                    :title="t('ui.kimlik_bilgilerini_duzenle_1iql')"
                    @click="startEditing('identity')"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </button>
                </div>

                <template v-if="editingCard === 'identity'">
                  <div class="field-grid">
                    <label data-flip-id="id-add" class="field">
                      <span class="field__label">{{ t('ui.ek_ad_13ut') }}</span>
                      <input
                        :value="form.additionalName"
                        class="input"
                        maxlength="120"
                        :placeholder="t('ui.ikinci_ad_takma_ad_1ory')"
                        @input="onPersonNameInput('additionalName', $event)"
                      />
                    </label>
                    <label data-flip-id="id-ind" class="field">
                      <span class="field__label">{{ t('ui.sektor_14w8') }}</span>
                      <input v-model="form.industry" class="input" maxlength="120" placeholder="Yazılım Geliştirme" />
                    </label>
                  </div>
                  <div class="card-edit-actions">
                    <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">{{ t('account.cancel') }}</button>
                    <button type="submit" class="btn btn--sm btn--accent" :disabled="savingCard === 'identity'">
                      {{ savingCard === 'identity' ? 'Kaydediliyor…' : 'Kaydet' }}
                    </button>
                  </div>
                </template>
              </component>
            </Transition>
          </div>
        </section>

        <ResearchProfileView v-if="academic" ref="academicView" :career="profile" />
        <template v-else>
        <!-- Özet (kart dışı özet bloğu) -->
        <section ref="summaryCardRef" class="identity-hero summary-hero" :class="{ 'identity-hero--editing': editingCard === 'summary' }">
          <button
            v-if="editingCard === 'summary'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            :aria-label="t('ui.duzenlemeyi_kapat_tzbj')"
            :title="t('ui.duzenlemeyi_kapat_tzbj')"
            @click="cancelEditing"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
          <button
            v-else-if="!profile?.summary"
            type="button"
            class="panel__edit-btn identity-hero__edit"
            :aria-label="t('ui.ozet_ekle_7056')"
            :title="t('ui.ozet_ekle_7056')"
            @click="startEditing('summary')"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <Transition
              name="card-swap"
              mode="out-in"
              @before-leave="onCardBeforeLeave"
              @enter="onCardEnter"
              @after-enter="clearCardHostHeight"
              @enter-cancelled="clearCardHostHeight"
            >
              <div v-if="editingCard !== 'summary'" key="summary-view" class="summary-hero__view">
                <span class="field__label">{{ t('ui.ozet_3v85') }}</span>
                <div
                  class="summary-hero__box"
                  :class="{ 'section-box--clickable': !profile?.summary, 'section-box--has-actions': Boolean(profile?.summary) }"
                  :role="!profile?.summary ? 'button' : undefined"
                  :tabindex="!profile?.summary ? 0 : undefined"
                  @click="!profile?.summary && openCardAndFocus('summary', summaryCardRef, summaryInput)"
                  @keydown.enter.prevent="!profile?.summary && openCardAndFocus('summary', summaryCardRef, summaryInput)"
                  @keydown.space.prevent="!profile?.summary && openCardAndFocus('summary', summaryCardRef, summaryInput)"
                >
                  <div v-if="profile?.summary" class="section-box__actions">
                    <button
                      type="button"
                      class="panel__edit-btn"
                      :aria-label="t('ui.ozeti_duzenle_1a9s')"
                      :title="t('ui.ozeti_duzenle_1a9s')"
                      @click="startEditing('summary')"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="panel__edit-btn panel__edit-btn--danger"
                      aria-label="Özeti sil"
                      title="Özeti sil"
                      :disabled="savingCard === 'summary'"
                      @click="clearCard('summary', 'Özet bilgisini')"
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
                  <p v-if="profile?.summary" class="address-hero__text" style="white-space: pre-line">
                    {{ profile.summary }}
                  </p>
                  <p v-else class="muted small" style="margin: 0">
                    Kısa profesyonel özetini ekleyerek işverenlerin seni ilk bakışta tanımasını sağla.
                  </p>
                </div>
              </div>
              <form v-else key="summary-edit" class="stack editing-form" @submit.prevent="saveCard('summary')">
                <label class="field">
                  <span class="field__label">{{ t('ui.ozet_3v85') }}</span>
                  <textarea
                    ref="summaryInput"
                    v-model="form.summary"
                    class="textarea"
                    rows="5"
                    maxlength="4000"
                    :placeholder="t('ui.ne_yapiyorsun_hangi_teknolojilerde_g_p1mv')"
                  ></textarea>
                </label>
                <div class="card-edit-actions">
                  <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">{{ t('account.cancel') }}</button>
                  <button type="submit" class="btn btn--sm btn--accent" :disabled="savingCard === 'summary'">
                    {{ savingCard === 'summary' ? 'Kaydediliyor…' : 'Kaydet' }}
                  </button>
                </div>
              </form>
            </Transition>
          </div>
        </section>

        <!-- Adres (kart dışı konum bloğu) -->
        <section ref="addressCardRef" class="identity-hero address-hero" :class="{ 'identity-hero--editing': editingCard === 'address' }">
          <button
            v-if="editingCard === 'address'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            :aria-label="t('ui.duzenlemeyi_kapat_tzbj')"
            :title="t('ui.duzenlemeyi_kapat_tzbj')"
            @click="cancelEditing"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
          <button
            v-else-if="!hasAddressInfo"
            type="button"
            class="panel__edit-btn identity-hero__edit"
            :aria-label="t('ui.adres_ekle_1o4a')"
            :title="t('ui.adres_ekle_1o4a')"
            @click="startEditing('address')"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <Transition
              name="card-swap"
              mode="out-in"
              @before-leave="onCardBeforeLeave"
              @enter="onCardEnter"
              @after-enter="clearCardHostHeight"
              @enter-cancelled="clearCardHostHeight"
            >
              <div v-if="editingCard !== 'address'" key="address-view" class="address-hero__view">
                <span class="field__label">{{ t('privacyModal.field.address') }}</span>
                <div
                  class="section-box"
                  :class="{ 'section-box--clickable': !formattedViewAddress, 'section-box--has-actions': hasAddressInfo }"
                  :role="!formattedViewAddress ? 'button' : undefined"
                  :tabindex="!formattedViewAddress ? 0 : undefined"
                  @click="!formattedViewAddress && startEditing('address')"
                  @keydown.enter.prevent="!formattedViewAddress && startEditing('address')"
                  @keydown.space.prevent="!formattedViewAddress && startEditing('address')"
                >
                  <div v-if="hasAddressInfo" class="section-box__actions">
                    <button
                      type="button"
                      class="panel__edit-btn"
                      :aria-label="t('ui.adres_bilgilerini_duzenle_1gyh')"
                      :title="t('ui.adres_bilgilerini_duzenle_1gyh')"
                      @click="startEditing('address')"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="panel__edit-btn panel__edit-btn--danger"
                      aria-label="Adres bilgilerini sil"
                      title="Adres bilgilerini sil"
                      :disabled="savingCard === 'address'"
                      @click="clearCard('address', 'Adres bilgilerini')"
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
                  <p v-if="formattedViewAddress" class="address-hero__text">{{ formattedViewAddress }}</p>
                  <p v-else class="muted small" style="margin: 0">
                    Yaşadığın ülkeyi ve şehri ekleyerek konumuna uygun ilanlarla öne çık.
                  </p>
                </div>
              </div>

              <form v-else key="address-edit" class="stack editing-form address-hero__form" @submit.prevent="saveCard('address')">
              <span class="field__label">{{ t('privacyModal.field.address') }}</span>
              <div class="field-grid">
                <div data-flip-id="addr-country" class="field">
                  <span class="field__label">{{ t('ui.ulke_3yru') }}</span>
                  <SlidingSelect
                    :model-value="form.country"
                    :options="countrySelectOptions"
                    searchable
                    clearable
                    search-placeholder="Ülke ara…"
                    :aria-label="t('ui.ulke_3yru')"
                    :placeholder="t('ui.ulke_secin_ulhf')"
                    @change="onCountryChange"
                  />
                </div>
                <div v-if="!form.country || locationSchema.hasRegion" data-flip-id="addr-region" class="field">
                  <span class="field__label">{{ locationSchema.regionLabel || 'Bölge' }}</span>
                  <SlidingSelect
                    :model-value="form.region"
                    :options="regionSelectOptions"
                    searchable
                    clearable
                    :search-placeholder="`${locationSchema.regionLabel || 'Bölge'} ara…`"
                    :aria-label="locationSchema.regionLabel || 'Bölge'"
                    :placeholder="`${locationSchema.regionLabel || 'Bölge'} seçin`"
                    @search="onRegionSearch"
                    @change="onRegionChange"
                  />
                </div>
                <div data-flip-id="addr-city" class="field">
                  <span class="field__label">{{ locationSchema.cityLabel || 'Şehir' }}</span>
                  <SlidingSelect
                    ref="cityInput"
                    :model-value="form.city"
                    :options="citySelectOptions"
                    searchable
                    clearable
                    :search-placeholder="`${locationSchema.cityLabel || 'Şehir'} ara…`"
                    :aria-label="locationSchema.cityLabel || 'Şehir'"
                    :placeholder="`${locationSchema.cityLabel || 'Şehir'} seçin`"
                    @search="onCitySearch"
                    @change="onCityChange"
                  />
                </div>
                <div v-if="!form.country || locationSchema.hasDistrict" data-flip-id="addr-district" class="field">
                  <span class="field__label">{{ locationSchema.districtLabel || 'İlçe' }}</span>
                  <SlidingSelect
                    :model-value="form.district"
                    :options="districtSelectOptions"
                    searchable
                    clearable
                    :search-placeholder="`${locationSchema.districtLabel || 'İlçe'} ara…`"
                    :aria-label="locationSchema.districtLabel || 'İlçe'"
                    :placeholder="`${locationSchema.districtLabel || 'İlçe'} seçin`"
                    @search="onDistrictSearch"
                    @change="onDistrictChange"
                  />
                </div>
                <label v-if="form.country" data-flip-id="addr-postal" class="field">
                  <span class="field__label">{{ locationSchema.postalLabel || 'Posta Kodu' }}</span>
                  <input
                    :value="form.postalCode"
                    class="input"
                    :inputmode="form.country === 'Türkiye' ? 'numeric' : 'text'"
                    :maxlength="form.country === 'Türkiye' ? 5 : 20"
                    :placeholder="locationSchema.postalPlaceholder || 'Posta kodu'"
                    @input="onPostalCodeInput"
                  />
                </label>
              </div>

              <div data-flip-id="addr-street" class="sensitive-field">
                <div class="sensitive-field__head">
                  <span class="field__label">{{ t('ui.acik_adres_1t02') }}</span>
                  <div class="privacy-select-wrap">
                    <SlidingSelect v-model="form.privacy.address" compact :options="privacySelectOptions" aria-label="Adres görünürlüğü" />
                  </div>
                </div>
                <div class="textarea-counter-wrap">
                  <textarea
                    ref="addressTextarea"
                    v-model="form.address"
                    class="textarea textarea--autogrow"
                    rows="2"
                    maxlength="220"
                    :placeholder="t('ui.acik_adres_1thn')"
                    @input="autoResizeAddress"
                  ></textarea>
                  <span class="textarea-counter" aria-hidden="true">{{ form.address.length }}/220</span>
                </div>
              </div>

              <p v-if="formattedEditAddress" class="address-hero__preview">{{ formattedEditAddress }}</p>

              <div class="card-edit-actions">
                <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">{{ t('account.cancel') }}</button>
                <button type="submit" class="btn btn--sm btn--accent" :disabled="savingCard === 'address'">
                  {{ savingCard === 'address' ? 'Kaydediliyor…' : 'Kaydet' }}
                </button>
              </div>
            </form>
            </Transition>
          </div>
        </section>

        <!-- İletişim Bilgileri (kart dışı iletişim bloğu) -->
        <section ref="contactCardRef" class="identity-hero contact-hero" :class="{ 'identity-hero--editing': editingCard === 'contact' }">
          <button
            v-if="editingCard === 'contact'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            :aria-label="t('ui.duzenlemeyi_kapat_tzbj')"
            :title="t('ui.duzenlemeyi_kapat_tzbj')"
            @click="cancelEditing"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <Transition
              name="card-swap"
              mode="out-in"
              @before-leave="onCardBeforeLeave"
              @enter="onCardEnter"
              @after-enter="clearCardHostHeight"
              @enter-cancelled="clearCardHostHeight"
            >
              <div v-if="editingCard !== 'contact'" key="contact-view" class="contact-hero__view">
              <span class="field__label">{{ t('ui.iletisim_bilgileri_1j5h') }}</span>
              <div class="section-box section-box--has-actions">
                <div class="section-box__actions">
                  <button
                    type="button"
                    class="panel__edit-btn"
                    :aria-label="t('ui.iletisim_bilgilerini_duzenle_qnxw')"
                    :title="t('ui.iletisim_bilgilerini_duzenle_qnxw')"
                    @click="startEditing('contact')"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </button>
                  <button
                    v-if="hasContactOptionalInfo"
                    type="button"
                    class="panel__edit-btn panel__edit-btn--danger"
                    aria-label="İletişim bilgilerini sil"
                    title="İletişim bilgilerini sil"
                    :disabled="savingCard === 'contact'"
                    @click="clearCard('contact', 'İletişim bilgilerini')"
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
                <div class="contact-list">
              <div data-flip-id="ct-email" class="contact-list__row">
                <div class="contact-row__info">
                  <div class="contact-row__label-wrap">
                    <span class="field__label">{{ t('account.email') }}</span>
                  </div>
                  <div class="contact-row__value-wrap">
                    <span class="contact-row__value">{{ profile?.email || auth.user?.email }}</span>
                    <span v-if="isEmailVerified" class="pill pill--success pill--icon" :title="t('verify.verifiedBadge')" :aria-label="t('verify.verifiedBadge')">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M20 6 9 17l-5-5" transform="translate(0 -0.44)" />
                      </svg>
                    </span>
                    <button
                      v-else
                      type="button"
                      class="btn btn--sm btn--verify-warn"
                      @click="openProfileEmailVerification"
                    >
                      {{ t('verify.verifyBtn') }}
                    </button>
                  </div>
                </div>
              </div>

              <div v-if="profile?.phone" data-flip-id="ct-phone" class="contact-list__row">
                <div class="contact-row__info">
                  <div class="contact-row__label-wrap">
                    <span class="field__label">{{ t('ui.telefon_3w35') }}</span>
                    <span class="type-chip">{{ phoneTypeLabels[profile?.phoneType || 'mobile'] }}</span>
                  </div>
                  <span class="contact-row__value">{{ profile.phone }}</span>
                </div>
              </div>

              <div v-if="profile?.birthday" data-flip-id="ct-bday" class="contact-list__row">
                <div class="contact-row__info">
                  <div class="contact-row__label-wrap">
                    <span class="field__label">{{ t('ui.dogum_tarihi_1ar4') }}</span>
                  </div>
                  <span class="contact-row__value">{{ formatBirthday(profile.birthday) }}</span>
                </div>
              </div>

              <div v-if="profile?.portfolioUrl" data-flip-id="ct-web" class="contact-list__row">
                <div class="contact-row__info">
                  <div class="contact-row__label-wrap">
                    <span class="field__label">{{ t('ui.kisisel_web_sitesi_1dm7') }}</span>
                    <span class="type-chip">{{ websiteTypeLabels[profile?.websiteType || 'portfolio'] }}</span>
                  </div>
                  <a
                    :href="profile.portfolioUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-link contact-row__value"
                  >
                    {{ profile.portfolioUrl }}
                  </a>
                </div>
              </div>
              </div>
              </div>
            </div>

            <form v-else key="contact-edit" class="stack editing-form" @submit.prevent="saveCard('contact')">
              <span class="field__label">{{ t('ui.iletisim_bilgileri_1j5h') }}</span>
              <div data-flip-id="ct-email" class="sensitive-field">
                <div class="sensitive-field__head">
                  <span class="field__label">{{ t('account.email') }}</span>
                  <div class="privacy-select-wrap">
                    <SlidingSelect v-model="form.privacy.email" compact :options="privacySelectOptions" aria-label="E-posta görünürlüğü" />
                  </div>
                </div>
                <div class="contact-row__value-wrap">
                  <span class="contact-row__value">{{ profile?.email || auth.user?.email || '—' }}</span>
                  <span v-if="isEmailVerified" class="pill pill--success pill--icon" :title="t('verify.verifiedBadge')" :aria-label="t('verify.verifiedBadge')">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M20 6 9 17l-5-5" transform="translate(0 -0.44)" />
                    </svg>
                  </span>
                  <button v-else type="button" class="btn btn--sm btn--verify-warn" @click="openProfileEmailVerification">
                    {{ t('verify.verifyBtn') }}
                  </button>
                </div>
              </div>

              <div data-flip-id="ct-phone" class="sensitive-field">
                <div class="sensitive-field__head">
                  <span class="field__label">{{ t('ui.telefon_3w35') }}</span>
                  <div class="privacy-select-wrap">
                    <SlidingSelect v-model="form.privacy.phone" compact :options="privacySelectOptions" aria-label="Telefon görünürlüğü" />
                  </div>
                </div>
                <div class="phone-field-row">
                  <div class="phone-input-group">
                    <el-select-v2
                      v-model="form.phoneCountry"
                      :options="phoneCodeSelectOptions"
                      filterable
                      :filter-method="filterPhoneCodes"
                      class="phone-code-select"
                      placeholder="+90"
                      no-match-text="Bulunamadı"
                      @change="onPhoneCountryChange"
                      @visible-change="(visible) => { if (!visible) phoneCodeQuery = ''; }"
                    >
                      <template #label="{ value }">
                        <span class="phone-code-chip">
                          <span>{{ dialForIso(value) }}</span>
                          <span :class="['fi', `fi-${String(value || 'tr').toLowerCase()}`, 'phone-flag']" aria-hidden="true"></span>
                        </span>
                      </template>
                      <template #default="{ item }">
                        <span class="phone-code-chip">
                          <span>{{ item.dial }}</span>
                          <span :class="['fi', `fi-${item.isoLower}`, 'phone-flag']" aria-hidden="true"></span>
                        </span>
                      </template>
                    </el-select-v2>
                    <input
                      :value="form.phone"
                      class="input"
                      type="tel"
                      inputmode="numeric"
                      autocomplete="tel-national"
                      :placeholder="phonePlaceholder"
                      @input="onPhoneInput"
                    />
                  </div>
                  <SlidingSelect v-model="form.phoneType" :options="phoneTypeSelectOptions" :aria-label="t('ui.telefon_turu_1r6s')" />
                </div>
              </div>

              <div data-flip-id="ct-bday" class="sensitive-field">
                <div class="sensitive-field__head">
                  <span class="field__label">{{ t('ui.dogum_tarihi_1ar4') }}</span>
                  <div class="privacy-select-wrap">
                    <SlidingSelect v-model="form.privacy.birthday" compact :options="privacySelectOptions" aria-label="Doğum tarihi görünürlüğü" />
                  </div>
                </div>
                <div class="birthday-grid">
                  <el-select-v2
                    v-model="form.birthDay"
                    :options="birthDayOptions"
                    filterable
                    clearable
                    :placeholder="t('ui.gun_1mrd')"
                    no-match-text="Bulunamadı"
                    style="width: 100%"
                  />
                  <el-select-v2
                    v-model="form.birthMonth"
                    :options="monthOptions"
                    filterable
                    clearable
                    :placeholder="t('ui.ay_1nc')"
                    no-match-text="Bulunamadı"
                    style="width: 100%"
                    @change="syncBirthdayDayLimit"
                  />
                  <el-select-v2
                    v-model="form.birthYear"
                    :options="birthYearOptions"
                    filterable
                    clearable
                    :placeholder="t('ui.yil_21dg')"
                    no-match-text="Bulunamadı"
                    style="width: 100%"
                    @change="syncBirthdayDayLimit"
                  />
                </div>
              </div>

              <div data-flip-id="ct-web" class="field-grid">
                <label class="field">
                  <span class="field__label">{{ t('ui.kisisel_web_sitesi_1dm7') }}</span>
                  <input v-model="form.portfolioUrl" class="input" type="url" maxlength="500" placeholder="https://..." />
                </label>
                <div class="field">
                  <span class="field__label">{{ t('ui.web_sitesi_turu_1ooz') }}</span>
                  <SlidingSelect v-model="form.websiteType" :options="websiteTypeSelectOptions" :aria-label="t('ui.web_sitesi_turu_1ooz')" />
                </div>
              </div>

              <label data-flip-id="ct-slug" class="field">
                <span class="field__label">{{ t('ui.profil_url_ep59') }}</span>
                <div class="slug-input-wrap">
                  <span class="slug-input-prefix">jobridge.com/</span>
                  <input
                    :value="form.profileSlug"
                    class="input"
                    maxlength="80"
                    autocomplete="off"
                    spellcheck="false"
                    :placeholder="profile?.profileSlug || 'profil-baglantisi'"
                    @input="onSlugInput"
                  />
                </div>
              </label>

              <div class="card-edit-actions">
                <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">{{ t('account.cancel') }}</button>
                <button type="submit" class="btn btn--sm btn--accent" :disabled="savingCard === 'contact'">
                  {{ savingCard === 'contact' ? 'Kaydediliyor…' : 'Kaydet' }}
                </button>
              </div>
            </form>
            </Transition>
          </div>
        </section>

        <!-- Deneyim (kart dışı deneyim bloğu) -->
        <section ref="experienceCardRef" class="identity-hero experience-hero" :class="{ 'identity-hero--editing': editingCard === 'experience' }">
          <button
            v-if="editingCard === 'experience'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            :aria-label="t('ui.duzenlemeyi_kapat_tzbj')"
            :title="t('ui.duzenlemeyi_kapat_tzbj')"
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
            :aria-label="t('ui.deneyim_ekle_1jfk')"
            :title="t('ui.deneyim_ekle_1jfk')"
            @click="startAddExperience"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <div class="experience-hero__wrap">
              <span class="field__label">{{ t('ui.deneyim_1h7a') }}</span>
              <Transition
                name="card-swap"
                mode="out-in"
                @before-leave="onCardBeforeLeave"
                @enter="onCardEnter"
                @after-enter="clearCardHostHeight"
                @enter-cancelled="clearCardHostHeight"
              >
                <form v-if="editingCard === 'experience'" key="exp-edit" class="stack editing-form" @submit.prevent="saveExperience(false)">
              <div class="field-grid">
                <label class="field">
                  <span class="field__label">{{ t('ui.pozisyon_unvan_lz64') }}</span>
                  <input v-model="expForm.title" class="input" maxlength="120" placeholder="Örn. Backend Developer" required />
                </label>
                <div class="field">
                  <span class="field__label">{{ t('ui.calisma_sekli_29bv') }}</span>
                  <SlidingSelect v-model="expForm.employmentType" :options="employmentTypeSelectOptions" :aria-label="t('ui.calisma_sekli_29bv')" />
                </div>
                <label class="field">
                  <span class="field__label">{{ t('ui.sirket_pbd2') }}</span>
                  <input v-model="expForm.company" class="input" maxlength="120" placeholder="Örn. JoBridge" required />
                </label>
                <div class="field">
                  <span class="field__label">{{ t('ui.calisma_modeli_byew') }}</span>
                  <SlidingSelect v-model="expForm.locationType" :options="locationTypeSelectOptions" :aria-label="t('ui.calisma_modeli_byew')" />
                </div>
                <div v-if="expForm.locationType !== 'remote'" class="field">
                  <span class="field__label">{{ t('ui.konum_179s') }}</span>
                  <el-select-v2
                    v-model="expForm.location"
                    :options="expCityOptions"
                    filterable
                    remote
                    :remote-method="searchExperienceCities"
                    :loading="expCityLoading"
                    clearable
                    placeholder="Şehir veya ülke ara…"
                    no-match-text="Sonuç bulunamadı"
                    style="width: 100%"
                  />
                </div>
                <div class="field">
                  <span class="field__label">{{ t('ui.baslangic_1ow7') }}</span>
                  <div class="month-year-grid">
                    <el-select-v2
                      v-model="expForm.startMonthNum"
                      :options="monthOptions"
                      filterable
                      clearable
                      :placeholder="t('ui.ay_1nc')"
                      no-match-text="Bulunamadı"
                      style="width: 100%"
                    />
                    <el-select-v2
                      v-model="expForm.startYear"
                      :options="experienceYearOptions"
                      filterable
                      clearable
                      :placeholder="t('ui.yil_21dg')"
                      no-match-text="Bulunamadı"
                      style="width: 100%"
                    />
                  </div>
                </div>
                <div class="end-date-slot">
                  <div class="end-date-collapse" :class="{ 'is-collapsed': expForm.isCurrent }">
                    <div class="end-date-collapse__inner">
                      <div class="field">
                        <span class="field__label">{{ t('ui.bitis_127x') }}</span>
                        <div class="month-year-grid">
                          <el-select-v2
                            v-model="expForm.endMonthNum"
                            :options="monthOptions"
                            filterable
                            clearable
                            :placeholder="t('ui.ay_1nc')"
                            no-match-text="Bulunamadı"
                            style="width: 100%"
                          />
                          <el-select-v2
                            v-model="expForm.endYear"
                            :options="experienceYearOptions"
                            filterable
                            clearable
                            :placeholder="t('ui.yil_21dg')"
                            no-match-text="Bulunamadı"
                            style="width: 100%"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                  <label class="exp-current-check">
                    <input v-model="expForm.isCurrent" type="checkbox" />
                    <span>{{ t('ui.halen_bu_pozisyonda_calisiyorum_1isj') }}</span>
                  </label>
                </div>
              </div>

              <label class="field">
                <span class="field__label">{{ t('ui.aciklama_bs7z') }}</span>
                <textarea
                  v-model="expForm.description"
                  class="textarea"
                  rows="3"
                  placeholder="Sorumluluklar ve öne çıkan çıktılar…"
                ></textarea>
              </label>

              <div class="card-edit-actions">
                <button
                  v-if="editingExperienceId"
                  type="button"
                  class="btn btn--sm btn--danger"
                  style="margin-right: auto"
                  :disabled="savingExperience"
                  @click="removeExperience(editingExperienceId)"
                >
                  {{ t('ui.sil_1s52') }}
                </button>
                <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">{{ t('account.cancel') }}</button>
                <button
                  type="button"
                  class="btn btn--sm btn--ghost"
                  :disabled="savingExperience"
                  @click="saveExperience(true)"
                >
                  Kaydet ve yeni ekle
                </button>
                <button type="submit" class="btn btn--sm btn--accent" :disabled="savingExperience">
                  {{ savingExperience ? 'Kaydediliyor…' : 'Kaydet' }}
                </button>
              </div>

              <div v-if="(profile?.experiences ?? []).length" class="exp-list" style="margin-top: 8px; padding-top: 14px; border-top: 1px solid var(--line)">
                <article
                  v-for="exp in profile.experiences.filter((item) => item.id !== editingExperienceId)"
                  :key="exp.id"
                  class="exp-item exp-item--row"
                >
                  <div class="exp-item__body">
                    <div class="exp-item__top">
                      <h3 class="exp-item__title">{{ exp.title }}</h3>
                      <span v-if="formatExperienceRange(exp)" class="exp-item__dates">{{ formatExperienceRange(exp) }}</span>
                    </div>
                    <p class="exp-item__meta">
                      {{ exp.company }} · {{ employmentTypeLabels[exp.employmentType] || exp.employmentType }}
                    </p>
                    <p v-if="formatExperienceLocation(exp)" class="exp-item__sub">
                      {{ formatExperienceLocation(exp) }}
                    </p>
                    <p v-if="exp.description" class="exp-item__desc">{{ exp.description }}</p>
                  </div>
                  <div class="exp-item__actions">
                    <button
                      type="button"
                      class="panel__edit-btn"
                      :title="t('ui.deneyimi_duzenle_syyn')"
                      :aria-label="t('ui.deneyimi_duzenle_syyn')"
                      @click="startEditExperience(exp)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="panel__edit-btn panel__edit-btn--danger"
                      title="Deneyimi sil"
                      aria-label="Deneyimi sil"
                      :disabled="savingExperience"
                      @click="removeExperience(exp.id)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M3 6h18" />
                        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                        <line x1="10" y1="11" x2="10" y2="17" />
                        <line x1="14" y1="11" x2="14" y2="17" />
                      </svg>
                    </button>
                  </div>
                </article>
              </div>
            </form>

            <div v-else-if="hasExperiences" key="exp-list" class="section-box exp-list">
              <article v-for="exp in profile.experiences" :key="exp.id" class="exp-item exp-item--row">
                <div class="exp-item__body">
                  <div class="exp-item__top">
                    <h3 class="exp-item__title">{{ exp.title }}</h3>
                    <span v-if="formatExperienceRange(exp)" class="exp-item__dates">{{ formatExperienceRange(exp) }}</span>
                  </div>
                  <p class="exp-item__meta">
                    {{ exp.company }} · {{ employmentTypeLabels[exp.employmentType] || exp.employmentType }}
                  </p>
                  <p v-if="formatExperienceLocation(exp)" class="exp-item__sub">
                    {{ formatExperienceLocation(exp) }}
                  </p>
                  <p v-if="exp.description" class="exp-item__desc">{{ exp.description }}</p>
                </div>
                <div class="exp-item__actions">
                  <button
                    type="button"
                    class="panel__edit-btn"
                    :title="t('ui.deneyimi_duzenle_syyn')"
                    :aria-label="t('ui.deneyimi_duzenle_syyn')"
                    @click="startEditExperience(exp)"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    class="panel__edit-btn panel__edit-btn--danger"
                    title="Deneyimi sil"
                    aria-label="Deneyimi sil"
                    :disabled="savingExperience"
                    @click="removeExperience(exp.id)"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M3 6h18" />
                      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                      <line x1="10" y1="11" x2="10" y2="17" />
                      <line x1="14" y1="11" x2="14" y2="17" />
                    </svg>
                  </button>
                </div>
              </article>
            </div>

            <div
              v-else
              key="exp-empty"
              class="section-box section-box--clickable"
              role="button"
              tabindex="0"
              @click="startAddExperience"
              @keydown.enter.prevent="startAddExperience"
              @keydown.space.prevent="startAddExperience"
            >
              <p class="muted small" style="margin: 0">
                Çalıştığın pozisyonları, şirketleri ve sorumluluklarını ekleyerek kariyer geçmişini paylaş.
              </p>
            </div>
            </Transition>
            </div>
          </div>
        </section>

        <!-- Eğitim (kart dışı eğitim bloğu) -->
        <section ref="educationCardRef" class="identity-hero education-hero" :class="{ 'identity-hero--editing': editingCard === 'education' }">
          <button
            v-if="editingCard === 'education'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            :aria-label="t('ui.duzenlemeyi_kapat_tzbj')"
            :title="t('ui.duzenlemeyi_kapat_tzbj')"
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
            :aria-label="t('ui.egitim_ekle_mbno')"
            :title="t('ui.egitim_ekle_mbno')"
            @click="startAddEducation"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <div class="education-hero__wrap">
              <span class="field__label">{{ t('ui.egitim_113u') }}</span>
              <Transition
                name="card-swap"
                mode="out-in"
                @before-leave="onCardBeforeLeave"
                @enter="onCardEnter"
                @after-enter="clearCardHostHeight"
                @enter-cancelled="clearCardHostHeight"
              >
                <form v-if="editingCard === 'education'" key="edu-edit" class="stack editing-form" @submit.prevent="saveEducation">
                <div class="field-grid">
                  <div class="field">
                    <span class="field__label">{{ t('ui.okul_universite_1dkg') }}</span>
                    <el-select-v2
                      v-model="eduForm.school"
                      :options="SCHOOL_OPTIONS"
                      filterable
                      allow-create
                      clearable
                      :placeholder="t('ui.okul_veya_universite_secin_r91n')"
                      no-match-text="Sonuç bulunamadı"
                      style="width: 100%"
                    />
                  </div>
                  <div class="field">
                    <span class="field__label">{{ t('ui.derece_xsog') }}</span>
                    <el-select-v2
                      v-model="eduForm.degree"
                      :options="DEGREE_OPTIONS"
                      filterable
                      clearable
                      :placeholder="t('ui.derece_secin_oqlx')"
                      no-match-text="Sonuç bulunamadı"
                      style="width: 100%"
                    />
                  </div>
                  <div class="field">
                    <span class="field__label">{{ t('ui.bolum_alan_gjuc') }}</span>
                    <el-select-v2
                      v-model="eduForm.fieldOfStudy"
                      :options="FIELD_OF_STUDY_OPTIONS"
                      filterable
                      allow-create
                      clearable
                      :placeholder="t('ui.bolum_veya_alan_secin_1pqu')"
                      no-match-text="Sonuç bulunamadı"
                      style="width: 100%"
                    />
                  </div>
                  <label class="field">
                    <span class="field__label">{{ t('ui.not_ortalamasi_16nd') }}</span>
                    <input
                      :value="eduForm.grade"
                      class="input"
                      inputmode="decimal"
                      maxlength="15"
                      placeholder="Örn. 3.45 / 4.00"
                      @input="onEduGradeInput"
                    />
                  </label>
                  <div class="field">
                    <span class="field__label">{{ t('ui.baslangic_1ow7') }}</span>
                    <div class="month-year-grid">
                      <el-select-v2
                        v-model="eduForm.startMonthNum"
                        :options="monthOptions"
                        filterable
                        clearable
                        :placeholder="t('ui.ay_1nc')"
                        no-match-text="Bulunamadı"
                        style="width: 100%"
                      />
                      <el-select-v2
                        v-model="eduForm.startYear"
                        :options="educationYearOptions"
                        filterable
                        clearable
                        :placeholder="t('ui.yil_21dg')"
                        no-match-text="Bulunamadı"
                        style="width: 100%"
                      />
                    </div>
                  </div>
                  <div class="end-date-slot">
                    <div class="end-date-collapse" :class="{ 'is-collapsed': eduForm.isCurrent }">
                      <div class="end-date-collapse__inner">
                        <div class="field">
                          <span class="field__label">{{ t('ui.bitis_127x') }}</span>
                          <div class="month-year-grid">
                            <el-select-v2
                              v-model="eduForm.endMonthNum"
                              :options="monthOptions"
                              filterable
                              clearable
                              :placeholder="t('ui.ay_1nc')"
                              no-match-text="Bulunamadı"
                              style="width: 100%"
                            />
                            <el-select-v2
                              v-model="eduForm.endYear"
                              :options="educationYearOptions"
                              filterable
                              clearable
                              :placeholder="t('ui.yil_21dg')"
                              no-match-text="Bulunamadı"
                              style="width: 100%"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                    <label class="exp-current-check">
                      <input v-model="eduForm.isCurrent" type="checkbox" />
                      <span>{{ t('ui.halen_devam_ediyorum_dxwj') }}</span>
                    </label>
                  </div>
                </div>

                <label class="field">
                  <span class="field__label">{{ t('ui.aciklama_bs7z') }}</span>
                  <textarea
                    v-model="eduForm.description"
                    class="textarea"
                    rows="3"
                    placeholder="Kulüpler, projeler veya öne çıkan dersler…"
                  ></textarea>
                </label>

                <div class="card-edit-actions">
                  <button
                    v-if="editingEducationId"
                    type="button"
                    class="btn btn--sm btn--danger"
                    style="margin-right: auto"
                    :disabled="savingEducation"
                    @click="removeEducation(editingEducationId)"
                  >
                    {{ t('ui.sil_1s52') }}
                  </button>
                  <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">{{ t('account.cancel') }}</button>
                  <button type="submit" class="btn btn--sm btn--accent" :disabled="savingEducation">
                    {{ savingEducation ? 'Kaydediliyor…' : 'Kaydet' }}
                  </button>
                </div>
              </form>

              <div v-else-if="hasEducations" key="edu-list" class="section-box exp-list">
                <article v-for="edu in profile.educations" :key="edu.id" class="exp-item exp-item--row">
                  <div class="exp-item__body">
                    <div class="exp-item__top">
                      <h3 class="exp-item__title">{{ edu.school }}</h3>
                      <span v-if="formatExperienceRange(edu)" class="exp-item__dates">{{ formatExperienceRange(edu) }}</span>
                    </div>
                    <p v-if="edu.degree || edu.fieldOfStudy" class="exp-item__meta">
                      {{ [edu.degree, edu.fieldOfStudy].filter(Boolean).join(' · ') }}
                    </p>
                    <p v-if="edu.grade" class="exp-item__sub">Not: {{ edu.grade }}</p>
                    <p v-if="edu.description" class="exp-item__desc">{{ edu.description }}</p>
                  </div>
                  <div class="exp-item__actions">
                    <button
                      type="button"
                      class="panel__edit-btn"
                      :title="t('ui.egitimi_duzenle_1n2q')"
                      :aria-label="t('ui.egitimi_duzenle_1n2q')"
                      @click="startEditEducation(edu)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="panel__edit-btn panel__edit-btn--danger"
                      title="Eğitimi sil"
                      aria-label="Eğitimi sil"
                      :disabled="savingEducation"
                      @click="removeEducation(edu.id)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M3 6h18" />
                        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                        <line x1="10" y1="11" x2="10" y2="17" />
                        <line x1="14" y1="11" x2="14" y2="17" />
                      </svg>
                    </button>
                  </div>
                </article>
              </div>

              <div
                v-else
                key="edu-empty"
                class="section-box section-box--clickable"
                role="button"
                tabindex="0"
                @click="startAddEducation"
                @keydown.enter.prevent="startAddEducation"
                @keydown.space.prevent="startAddEducation"
              >
                <p class="muted small" style="margin: 0">
                  Okul, bölüm, derece ve not ortalamanı ekleyerek eğitim geçmişini tamamla.
                </p>
              </div>
            </Transition>
            </div>
          </div>
        </section>

        <!-- Yetkinlikler -->
        <section ref="skillsCardRef" class="identity-hero experience-hero" :class="{ 'identity-hero--editing': editingCard === 'skills' }">
          <button
            v-if="editingCard === 'skills'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            :aria-label="t('ui.duzenlemeyi_kapat_tzbj')"
            :title="t('ui.duzenlemeyi_kapat_tzbj')"
            @click="cancelEditing"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
          <button
            v-else-if="!profile?.skills?.length"
            type="button"
            class="panel__edit-btn identity-hero__edit"
            aria-label="Yetkinlik ekle"
            title="Yetkinlik ekle"
            @click="startEditingSkills"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <div class="experience-hero__view">
              <span class="field__label">Yetkinlikler</span>
              <Transition
                name="card-swap"
                mode="out-in"
                @before-leave="onCardBeforeLeave"
                @enter="onCardEnter"
                @after-enter="clearCardHostHeight"
                @enter-cancelled="clearCardHostHeight"
              >
                <form v-if="editingCard === 'skills'" key="skills-edit" class="stack editing-form" @submit.prevent="saveSkills">
                  <div style="display: flex; gap: 8px">
                    <input
                      v-model="skillInput"
                      class="input"
                      maxlength="100"
                      placeholder="Örn: Node.js, Vue.js, SQL"
                      @keydown.enter.prevent="addSkillDraft"
                    />
                    <button type="button" class="btn btn--sm" @click="addSkillDraft">Ekle</button>
                  </div>
                  <div v-if="skillsDraft.length" class="skills">
                    <span v-for="(skill, idx) in skillsDraft" :key="skill" class="skill">
                      {{ skill }}
                      <button type="button" class="skill-remove" aria-label="Kaldır" @click="removeSkillDraft(idx)">×</button>
                    </span>
                  </div>
                  <div class="card-edit-actions">
                    <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">{{ t('account.cancel') }}</button>
                    <button type="submit" class="btn btn--sm btn--accent" :disabled="savingSkills">
                      {{ savingSkills ? 'Kaydediliyor…' : 'Kaydet' }}
                    </button>
                  </div>
                </form>
                <div
                  v-else
                  key="skills-view"
                  class="section-box"
                  :class="{ 'section-box--clickable': !profile?.skills?.length, 'section-box--has-actions': Boolean(profile?.skills?.length) }"
                  :role="!profile?.skills?.length ? 'button' : undefined"
                  :tabindex="!profile?.skills?.length ? 0 : undefined"
                  @click="!profile?.skills?.length && startEditingSkills()"
                  @keydown.enter.prevent="!profile?.skills?.length && startEditingSkills()"
                  @keydown.space.prevent="!profile?.skills?.length && startEditingSkills()"
                >
                  <div v-if="profile?.skills?.length" class="section-box__actions">
                    <button
                      type="button"
                      class="panel__edit-btn"
                      aria-label="Yetkinlikleri düzenle"
                      title="Yetkinlikleri düzenle"
                      @click="startEditingSkills"
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="panel__edit-btn panel__edit-btn--danger"
                      aria-label="Yetkinlikleri sil"
                      title="Yetkinlikleri sil"
                      :disabled="savingSkills"
                      @click="clearSkills"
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
                  <div v-if="profile?.skills?.length" class="skills">
                    <span v-for="skill in profile.skills" :key="skill" class="skill">{{ skill }}</span>
                  </div>
                  <p v-else class="muted small" style="margin: 0">
                    Bildiğin teknolojileri, araçları ve güçlü olduğun alanları etiket olarak ekle.
                  </p>
                </div>
              </Transition>
            </div>
          </div>
        </section>

        <!-- Projeler -->
        <section ref="projectsCardRef" class="identity-hero experience-hero" :class="{ 'identity-hero--editing': editingCard === 'projects' }">
          <button
            v-if="editingCard === 'projects'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            :aria-label="t('ui.duzenlemeyi_kapat_tzbj')"
            :title="t('ui.duzenlemeyi_kapat_tzbj')"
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
            aria-label="Proje ekle"
            title="Proje ekle"
            @click="startAddProject"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <div class="experience-hero__view">
              <span class="field__label">Projeler</span>
              <Transition
                name="card-swap"
                mode="out-in"
                @before-leave="onCardBeforeLeave"
                @enter="onCardEnter"
                @after-enter="clearCardHostHeight"
                @enter-cancelled="clearCardHostHeight"
              >
              <form v-if="editingCard === 'projects'" key="projects-edit" class="stack editing-form" @submit.prevent="saveProject">
                <div class="field-grid">
                  <label class="field">
                    <span class="field__label">Proje adı</span>
                    <input v-model="projectForm.name" class="input" maxlength="160" placeholder="JoBridge Platform" required />
                  </label>
                  <label class="field">
                    <span class="field__label">Proje bağlantısı</span>
                    <input v-model="projectForm.url" class="input" type="url" maxlength="500" placeholder="https://github.com/..." />
                  </label>
                  <div class="field">
                    <span class="field__label">{{ t('ui.baslangic_1ow7') }}</span>
                    <div class="month-year-grid">
                      <el-select-v2
                        v-model="projectForm.startMonthNum"
                        :options="monthOptions"
                        filterable
                        clearable
                        :placeholder="t('ui.ay_1nc')"
                        no-match-text="Bulunamadı"
                        style="width: 100%"
                      />
                      <el-select-v2
                        v-model="projectForm.startYear"
                        :options="experienceYearOptions"
                        filterable
                        clearable
                        :placeholder="t('ui.yil_21dg')"
                        no-match-text="Bulunamadı"
                        style="width: 100%"
                      />
                    </div>
                  </div>
                  <div class="end-date-slot">
                    <div class="end-date-collapse" :class="{ 'is-collapsed': projectForm.isCurrent }">
                      <div class="end-date-collapse__inner">
                        <div class="field">
                          <span class="field__label">{{ t('ui.bitis_127x') }}</span>
                          <div class="month-year-grid">
                            <el-select-v2
                              v-model="projectForm.endMonthNum"
                              :options="monthOptions"
                              filterable
                              clearable
                              :placeholder="t('ui.ay_1nc')"
                              no-match-text="Bulunamadı"
                              style="width: 100%"
                            />
                            <el-select-v2
                              v-model="projectForm.endYear"
                              :options="experienceYearOptions"
                              filterable
                              clearable
                              :placeholder="t('ui.yil_21dg')"
                              no-match-text="Bulunamadı"
                              style="width: 100%"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                    <label class="exp-current-check">
                      <input v-model="projectForm.isCurrent" type="checkbox" />
                      <span>{{ t('ui.halen_devam_ediyorum_dxwj') }}</span>
                    </label>
                  </div>
                </div>
                <label class="field">
                  <span class="field__label">Teknolojiler (virgülle ayır)</span>
                  <input v-model="projectForm.technologiesText" class="input" placeholder="Vue.js, Node.js, MySQL" />
                </label>
                <label class="field">
                  <span class="field__label">{{ t('ui.aciklama_bs7z') }}</span>
                  <textarea v-model="projectForm.description" class="textarea" rows="3" maxlength="2000" placeholder="Projenin amacı ve katkınız…" />
                </label>
                <div class="card-edit-actions">
                  <button
                    v-if="editingProjectId"
                    type="button"
                    class="btn btn--sm btn--danger"
                    style="margin-right: auto"
                    :disabled="savingProject"
                    @click="removeProject(editingProjectId)"
                  >
                    {{ t('ui.sil_1s52') }}
                  </button>
                  <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">{{ t('account.cancel') }}</button>
                  <button type="submit" class="btn btn--sm btn--accent" :disabled="savingProject">
                    {{ savingProject ? 'Kaydediliyor…' : 'Kaydet' }}
                  </button>
                </div>
              </form>
              <div v-else-if="profile?.projects?.length" key="projects-list" class="section-box exp-list">
                <article v-for="proj in profile.projects" :key="proj.id" class="exp-item exp-item--row">
                  <div class="exp-item__body">
                    <div class="exp-item__top">
                      <h3 class="exp-item__title">{{ proj.name }}</h3>
                      <span v-if="formatExperienceRange(proj)" class="exp-item__dates">
                        {{ formatExperienceRange(proj) }}
                      </span>
                    </div>
                    <a v-if="proj.url" :href="proj.url" target="_blank" rel="noopener noreferrer" class="text-link small">{{ proj.url }}</a>
                    <div v-if="proj.technologies?.length" class="skills" style="margin-top: 8px">
                      <span v-for="tech in proj.technologies" :key="tech" class="skill">{{ tech }}</span>
                    </div>
                    <p v-if="proj.description" class="exp-item__desc">{{ proj.description }}</p>
                  </div>
                  <div class="exp-item__actions">
                    <button
                      type="button"
                      class="panel__edit-btn"
                      aria-label="Projeyi düzenle"
                      title="Projeyi düzenle"
                      @click="startEditProject(proj)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="panel__edit-btn panel__edit-btn--danger"
                      aria-label="Projeyi sil"
                      title="Projeyi sil"
                      :disabled="savingProject"
                      @click="removeProject(proj.id)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M3 6h18" />
                        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                        <line x1="10" y1="11" x2="10" y2="17" />
                        <line x1="14" y1="11" x2="14" y2="17" />
                      </svg>
                    </button>
                  </div>
                </article>
              </div>
              <div
                v-else
                key="projects-empty"
                class="section-box section-box--clickable"
                role="button"
                tabindex="0"
                @click="startAddProject"
                @keydown.enter.prevent="startAddProject"
                @keydown.space.prevent="startAddProject"
              >
                <p class="muted small" style="margin: 0">
                  Üzerinde çalıştığın projeleri, kullandığın teknolojileri ve canlı bağlantıları sergile.
                </p>
              </div>
              </Transition>
            </div>
          </div>
        </section>

        <!-- Sertifikalar -->
        <section ref="certificatesCardRef" class="identity-hero experience-hero" :class="{ 'identity-hero--editing': editingCard === 'certificates' }">
          <button
            v-if="editingCard === 'certificates'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            :aria-label="t('ui.duzenlemeyi_kapat_tzbj')"
            :title="t('ui.duzenlemeyi_kapat_tzbj')"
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
            aria-label="Sertifika ekle"
            title="Sertifika ekle"
            @click="startAddCertificate"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <div class="experience-hero__view">
              <span class="field__label">Sertifikalar</span>
              <Transition
                name="card-swap"
                mode="out-in"
                @before-leave="onCardBeforeLeave"
                @enter="onCardEnter"
                @after-enter="clearCardHostHeight"
                @enter-cancelled="clearCardHostHeight"
              >
              <form v-if="editingCard === 'certificates'" key="certs-edit" class="stack editing-form" @submit.prevent="saveCertificate">
                <div class="field-grid">
                  <label class="field">
                    <span class="field__label">Sertifika adı</span>
                    <input v-model="certForm.name" class="input" maxlength="160" placeholder="AWS Certified Developer" required />
                  </label>
                  <label class="field">
                    <span class="field__label">Veren kurum</span>
                    <input v-model="certForm.issuer" class="input" maxlength="160" placeholder="Amazon Web Services" required />
                  </label>
                  <div class="field">
                    <span class="field__label">Tarih</span>
                    <div class="month-year-grid">
                      <el-select-v2
                        v-model="certForm.issueMonthNum"
                        :options="monthOptions"
                        filterable
                        clearable
                        :placeholder="t('ui.ay_1nc')"
                        no-match-text="Bulunamadı"
                        style="width: 100%"
                      />
                      <el-select-v2
                        v-model="certForm.issueYear"
                        :options="experienceYearOptions"
                        filterable
                        clearable
                        :placeholder="t('ui.yil_21dg')"
                        no-match-text="Bulunamadı"
                        style="width: 100%"
                      />
                    </div>
                  </div>
                  <label class="field">
                    <span class="field__label">Yeterlilik kimliği (isteğe bağlı)</span>
                    <input v-model="certForm.credentialId" class="input" maxlength="120" placeholder="ABC-12345" />
                  </label>
                  <label class="field">
                    <span class="field__label">Doğrulama URL (isteğe bağlı)</span>
                    <input v-model="certForm.credentialUrl" class="input" type="url" maxlength="500" placeholder="https://..." />
                  </label>
                </div>
                <div class="card-edit-actions">
                  <button
                    v-if="editingCertificateId"
                    type="button"
                    class="btn btn--sm btn--danger"
                    style="margin-right: auto"
                    :disabled="savingCertificate"
                    @click="removeCertificate(editingCertificateId)"
                  >
                    {{ t('ui.sil_1s52') }}
                  </button>
                  <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">{{ t('account.cancel') }}</button>
                  <button type="submit" class="btn btn--sm btn--accent" :disabled="savingCertificate">
                    {{ savingCertificate ? 'Kaydediliyor…' : 'Kaydet' }}
                  </button>
                </div>
              </form>
              <div v-else-if="profile?.certificates?.length" key="certs-list" class="section-box exp-list">
                <article v-for="cert in profile.certificates" :key="cert.id" class="exp-item exp-item--row">
                  <div class="exp-item__body">
                    <div class="exp-item__top">
                      <div class="cert-item__title">
                        <h3 class="exp-item__title">{{ cert.name }}</h3>
                        <span v-if="!cert.credentialUrl" class="cert-status--unverified">
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="10" />
                            <line x1="12" y1="8" x2="12" y2="12" />
                            <line x1="12" y1="16" x2="12.01" y2="16" />
                          </svg>
                          <span>Doğrulanmadı</span>
                        </span>
                      </div>
                      <span v-if="cert.issueMonth" class="exp-item__dates">
                        {{ formatMonthName(cert.issueMonth) }}
                      </span>
                    </div>
                    <p class="exp-item__meta">{{ cert.issuer }}<template v-if="cert.credentialId"> · ID: {{ cert.credentialId }}</template></p>
                    <a v-if="cert.credentialUrl" :href="cert.credentialUrl" target="_blank" rel="noopener noreferrer" class="text-link small">{{ t('verify.verifyBtn') }}</a>
                  </div>
                  <div class="exp-item__actions">
                    <button
                      type="button"
                      class="panel__edit-btn"
                      aria-label="Sertifikayı düzenle"
                      title="Sertifikayı düzenle"
                      @click="startEditCertificate(cert)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="panel__edit-btn panel__edit-btn--danger"
                      aria-label="Sertifikayı sil"
                      title="Sertifikayı sil"
                      :disabled="savingCertificate"
                      @click="removeCertificate(cert.id)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M3 6h18" />
                        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                        <line x1="10" y1="11" x2="10" y2="17" />
                        <line x1="14" y1="11" x2="14" y2="17" />
                      </svg>
                    </button>
                  </div>
                </article>
              </div>
              <div
                v-else
                key="certs-empty"
                class="section-box section-box--clickable"
                role="button"
                tabindex="0"
                @click="startAddCertificate"
                @keydown.enter.prevent="startAddCertificate"
                @keydown.space.prevent="startAddCertificate"
              >
                <p class="muted small" style="margin: 0">
                  Aldığın sertifikaları, veren kurumları ve doğrulama bağlantılarını profiline ekle.
                </p>
              </div>
              </Transition>
            </div>
          </div>
        </section>

        <!-- Diller -->
        <section ref="languagesCardRef" class="identity-hero experience-hero" :class="{ 'identity-hero--editing': editingCard === 'languages' }">
          <button
            v-if="editingCard === 'languages'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            :aria-label="t('ui.duzenlemeyi_kapat_tzbj')"
            :title="t('ui.duzenlemeyi_kapat_tzbj')"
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
            aria-label="Dil ekle"
            title="Dil ekle"
            @click="startAddLanguage"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <div class="experience-hero__view">
              <span class="field__label">Diller</span>
              <Transition
                name="card-swap"
                mode="out-in"
                @before-leave="onCardBeforeLeave"
                @enter="onCardEnter"
                @after-enter="clearCardHostHeight"
                @enter-cancelled="clearCardHostHeight"
              >
              <form v-if="editingCard === 'languages'" key="langs-edit" class="stack editing-form" @submit.prevent="saveLanguage">
                <div class="field-grid">
                  <label class="field">
                    <span class="field__label">Dil</span>
                    <input v-model="langForm.language" class="input" maxlength="100" placeholder="İngilizce" required />
                  </label>
                  <div class="field">
                    <span class="field__label">Seviye</span>
                    <SlidingSelect v-model="langForm.proficiency" :options="proficiencySelectOptions" aria-label="Seviye" />
                  </div>
                </div>
                <div class="card-edit-actions">
                  <button
                    v-if="editingLanguageId"
                    type="button"
                    class="btn btn--sm btn--danger"
                    style="margin-right: auto"
                    :disabled="savingLanguage"
                    @click="removeLanguage(editingLanguageId)"
                  >
                    {{ t('ui.sil_1s52') }}
                  </button>
                  <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">{{ t('account.cancel') }}</button>
                  <button type="submit" class="btn btn--sm btn--accent" :disabled="savingLanguage">
                    {{ savingLanguage ? 'Kaydediliyor…' : 'Kaydet' }}
                  </button>
                </div>
              </form>
              <div v-else-if="profile?.languages?.length" key="langs-list" class="section-box exp-list exp-list--langs">
                <article v-for="lang in profile.languages" :key="lang.id" class="exp-item exp-item--row">
                  <div class="exp-item__body">
                    <div class="exp-item__top">
                      <h3 class="exp-item__title">{{ lang.language }}</h3>
                      <span class="exp-item__dates">{{ LANGUAGE_PROFICIENCY_LABELS[lang.proficiency] ?? lang.proficiency }}</span>
                    </div>
                  </div>
                  <div class="exp-item__actions">
                    <button
                      type="button"
                      class="panel__edit-btn"
                      aria-label="Dili düzenle"
                      title="Dili düzenle"
                      @click="startEditLanguage(lang)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      class="panel__edit-btn panel__edit-btn--danger"
                      aria-label="Dili sil"
                      title="Dili sil"
                      :disabled="savingLanguage"
                      @click="removeLanguage(lang.id)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M3 6h18" />
                        <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                        <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                        <line x1="10" y1="11" x2="10" y2="17" />
                        <line x1="14" y1="11" x2="14" y2="17" />
                      </svg>
                    </button>
                  </div>
                </article>
              </div>
              <div
                v-else
                key="langs-empty"
                class="section-box section-box--clickable"
                role="button"
                tabindex="0"
                @click="startAddLanguage"
                @keydown.enter.prevent="startAddLanguage"
                @keydown.space.prevent="startAddLanguage"
              >
                <p class="muted small" style="margin: 0">
                  Bildiğin yabancı dilleri ve seviyelerini ekleyerek çok dilli fırsatlara hazırlan.
                </p>
              </div>
              </Transition>
            </div>
          </div>
        </section>

        <!-- Bağlantılar (kart dışı bağlantılar bloğu) -->
        <section ref="linksCardRef" class="identity-hero links-hero" :class="{ 'identity-hero--editing': editingCard === 'links' }">
          <button
            v-if="editingCard === 'links'"
            type="button"
            class="panel__edit-btn is-active identity-hero__close"
            :aria-label="t('ui.duzenlemeyi_kapat_tzbj')"
            :title="t('ui.duzenlemeyi_kapat_tzbj')"
            @click="cancelEditing"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
          <button
            v-else-if="!hasLinksInfo"
            type="button"
            class="panel__edit-btn identity-hero__edit"
            :aria-label="t('ui.baglanti_ekle_f87t')"
            :title="t('ui.baglanti_ekle_f87t')"
            @click="startEditing('links')"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 5v14" />
              <path d="M5 12h14" />
            </svg>
          </button>

          <div class="identity-hero__body">
            <Transition
              name="card-swap"
              mode="out-in"
              @before-leave="onCardBeforeLeave"
              @enter="onCardEnter"
              @after-enter="clearCardHostHeight"
              @enter-cancelled="clearCardHostHeight"
            >
            <div v-if="editingCard !== 'links'" key="links-view" class="links-hero__view">
              <span class="field__label">{{ t('ui.baglantilar_1kpi') }}</span>
              <div
                class="section-box"
                :class="{ 'section-box--clickable': !hasLinksInfo, 'section-box--has-actions': hasLinksInfo }"
                :role="!hasLinksInfo ? 'button' : undefined"
                :tabindex="!hasLinksInfo ? 0 : undefined"
                @click="!hasLinksInfo && startEditing('links')"
                @keydown.enter.prevent="!hasLinksInfo && startEditing('links')"
                @keydown.space.prevent="!hasLinksInfo && startEditing('links')"
              >
                <div v-if="hasLinksInfo" class="section-box__actions">
                  <button
                    type="button"
                    class="panel__edit-btn"
                    :aria-label="t('ui.baglantilari_duzenle_68li')"
                    :title="t('ui.baglantilari_duzenle_68li')"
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
                    @click="clearCard('links', 'Bağlantı bilgilerini')"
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
                <dl v-if="hasLinksInfo" class="profile-kv-grid">
                  <div v-if="profile?.githubUrl" data-flip-id="lnk-gh" class="profile-kv">
                    <dt>GitHub</dt>
                    <dd>
                      <a :href="profile.githubUrl" target="_blank" rel="noopener noreferrer" class="text-link">
                        {{ profile.githubUrl }}
                      </a>
                    </dd>
                  </div>
                  <div v-if="profile?.linkedinUrl" data-flip-id="lnk-li" class="profile-kv">
                    <dt>LinkedIn</dt>
                    <dd>
                      <a :href="profile.linkedinUrl" target="_blank" rel="noopener noreferrer" class="text-link">
                        {{ profile.linkedinUrl }}
                      </a>
                    </dd>
                  </div>
                  <div v-for="(item, idx) in (profile?.customLinks ?? [])" :key="`${item.label}-${idx}`" class="profile-kv">
                    <dt>{{ item.label }}</dt>
                    <dd>
                      <a :href="item.url" target="_blank" rel="noopener noreferrer" class="text-link">
                        {{ item.url }}
                      </a>
                    </dd>
                  </div>
                </dl>
                <p v-else class="muted small" style="margin: 0">
                  GitHub, LinkedIn, portfolyo veya diğer profil bağlantılarını tek yerde topla.
                </p>
              </div>
            </div>
            <form v-else key="links-edit" class="stack editing-form" @submit.prevent="saveCard('links')">
              <span class="field__label">{{ t('ui.baglantilar_1kpi') }}</span>
              <label data-flip-id="lnk-gh" class="field">
                <span class="field__label">GitHub</span>
                <input v-model="form.githubUrl" class="input" type="url" maxlength="500" placeholder="https://github.com/..." />
              </label>
              <label data-flip-id="lnk-li" class="field">
                <span class="field__label">LinkedIn</span>
                <input ref="linkedinInput" v-model="form.linkedinUrl" class="input" type="url" maxlength="500" placeholder="https://linkedin.com/in/..." />
              </label>
              <div v-for="(item, idx) in form.customLinks" :key="idx" class="custom-link-row">
                <label class="field">
                  <span class="field__label">Platform adı</span>
                  <input v-model="item.label" class="input" maxlength="60" placeholder="X, Instagram, Medium..." />
                </label>
                <label class="field">
                  <span class="field__label">Bağlantı URL</span>
                  <input v-model="item.url" class="input" type="url" maxlength="500" placeholder="https://..." />
                </label>
                <button
                  type="button"
                  class="btn btn--sm btn--danger custom-link-row__remove"
                  aria-label="Bağlantıyı kaldır"
                  title="Kaldır"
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
                <button type="button" class="btn btn--sm btn--ghost" @click="cancelEditing">{{ t('account.cancel') }}</button>
                <button type="submit" class="btn btn--sm btn--accent" :disabled="savingCard === 'links'">
                  {{ savingCard === 'links' ? 'Kaydediliyor…' : 'Kaydet' }}
                </button>
              </div>
            </form>
            </Transition>
          </div>
        </section>

        <!-- Servis Protokol Kanıtı (SOA: SOAP / WSDL & gRPC) -->
        <section class="identity-hero">
          <div class="identity-hero__body">
            <div class="experience-hero__view">
              <div class="section-box stack-sm">
                <div class="profile-cv-bar">
                  <div class="profile-cv-bar__info">
                    <span class="field__label" style="margin: 0">Servis Protokol Kanıtı (SOA)</span>
                    <span class="profile-cv-bar__hint">
                      Profil özeti, doğrulama ve analiz servislerini canlı SOAP (WSDL) ve gRPC üzerinden test et.
                    </span>
                  </div>
                  <div class="profile-cv-bar__actions">
                    <button
                      type="button"
                      class="btn btn--sm btn--ghost"
                      :disabled="Boolean(soaLoading)"
                      @click="runSoapSummary"
                    >
                      {{ soaLoading === 'soap-summary' ? 'SOAP çalışıyor…' : 'SOAP Özet' }}
                    </button>
                    <button
                      type="button"
                      class="btn btn--sm btn--ghost"
                      :disabled="Boolean(soaLoading)"
                      @click="runSoapValidation"
                    >
                      {{ soaLoading === 'soap-validation' ? 'SOAP çalışıyor…' : 'SOAP Doğrulama' }}
                    </button>
                    <button
                      type="button"
                      class="btn btn--sm btn--ghost"
                      :disabled="Boolean(soaLoading)"
                      @click="runGrpcAnalysis"
                    >
                      {{ soaLoading === 'grpc-analysis' ? 'gRPC çalışıyor…' : 'gRPC Analiz' }}
                    </button>
                    <a
                      href="/api/soap/wsdl"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn--sm btn--ghost"
                    >
                      WSDL (XML)
                    </a>
                  </div>
                </div>
                <div v-if="soaResult" class="soa-output">
                  <div class="soa-output__head">
                    <span class="mono small muted">{{ soaLabel }}</span>
                    <button
                      type="button"
                      class="text-link small"
                      style="background: transparent; border: 0; padding: 0"
                      @click="soaResult = null"
                    >
                      Temizle
                    </button>
                  </div>
                  <pre class="code soa-output__pre">{{ JSON.stringify(soaResult, null, 2) }}</pre>
                </div>
              </div>
            </div>
          </div>
        </section>

        </template>
        <!-- Profil Verilerini Sıfırla -->
        <section class="identity-hero">
          <div class="identity-hero__body">
            <div class="experience-hero__view">
              <div class="section-box profile-cv-bar">
                <div class="profile-cv-bar__info">
                  <span class="field__label" style="margin: 0">Profil Verilerini Sıfırla</span>
                  <span class="profile-cv-bar__hint">
                    {{ academic ? 'Akademik bilgilerini, ORCID bağlantını ve yayınlarını temizler. Mesleki profilin, yüklenen PDF’ler ve başvuruların korunur.' : 'Tüm profil alanlarını ve mevcut CV’yi temizler; profil fotoğrafın ve hesap giriş bilgilerin korunur.' }}
                  </span>
                </div>
                <div class="profile-cv-bar__actions">
                  <button
                    type="button"
                    class="btn btn--sm btn--danger"
                    :disabled="resettingProfile || (academic && (academicView?.busy || academicView?.loading))"
                    @click="resetAllProfileData"
                  >
                    {{ resettingProfile ? 'Sıfırlanıyor…' : 'Profil Verilerini Sıfırla' }}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      <Transition name="rail-swap" mode="out-in">
      <aside v-if="cvPreviewOpen" key="cv-preview-rail" class="rail profile-cv-preview-rail" @wheel="onCvPreviewWheel">
        <div class="rail-card stack">
          <div class="stack-sm">
            <div class="field">
              <div class="profile-todo-head">
                <span class="field__label">CV Adı</span>
                <button type="button" class="panel__edit-btn" aria-label="Önizlemeyi kapat" :title="t('common.close')" @click="closeCvPreview">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </svg>
                </button>
              </div>
              <div class="cv-name-refresh-row">
                <input
                  v-model="cvCustomName"
                  class="input"
                  maxlength="120"
                  placeholder="Ad Soyad - CV"
                  @keydown.enter.prevent="loadCvPreview({ refresh: true })"
                />
                <button
                  type="button"
                  class="cv-refresh-btn"
                  :class="{ 'is-spinning': cvPreviewLoading }"
                  :disabled="cvPreviewLoading"
                  aria-label="Önizlemeyi güncelle"
                  title="Önizlemeyi güncelle"
                  @click="loadCvPreview({ refresh: true })"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                    <path d="M3 3v5h5" />
                    <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                    <path d="M16 16h5v5" />
                  </svg>
                </button>
              </div>
            </div>
            <div>
              <button type="button" class="btn btn--sm btn--primary btn--block" :disabled="downloadingProfileCv" @click="downloadProfileCv">
                {{ downloadingProfileCv ? 'Hazırlanıyor…' : 'CV İndir' }}
              </button>
            </div>
          </div>

          <Transition name="cv-preview-swap" mode="out-in">
            <div v-if="cvPreviewLoading" key="cv-skeleton" class="skeleton" style="height: 280px; border-radius: var(--radius-control)"></div>
            <div v-else-if="cvPreviewError" key="cv-error" class="cv-preview-error">
              <p class="small muted" style="margin: 0">{{ cvPreviewError }}</p>
              <button type="button" class="btn btn--sm btn--primary" @click="loadCvPreview({ refresh: true })">
                Tekrar dene
              </button>
            </div>
            <article v-else-if="cvPreviewData" key="cv-sheet" class="cv-sheet">
              <header class="cv-sheet__head">
                <h3 class="cv-sheet__name">{{ cvPreviewData.name || 'Aday' }}</h3>
                <p v-if="cvPreviewData.headline" class="cv-sheet__headline">{{ cvPreviewData.headline }}</p>
                <p v-if="cvContactParts.length" class="cv-sheet__contact">{{ cvContactParts.join('  |  ') }}</p>
              </header>

              <p v-if="!hasCvPreviewContent" class="cv-sheet__empty">
                Henüz CV’de gösterilecek profil bilgisi eklenmemiş.
              </p>

              <section v-if="cvPreviewData.summary" class="cv-sheet__section">
                <h4 class="cv-sheet__heading">{{ cvPreviewData.academicSections ? 'Akademik biyografi' : 'Profesyonel Özet' }}</h4>
                <p class="cv-sheet__text">{{ cvPreviewData.summary }}</p>
              </section>

              <section v-for="[label, value] in cvNonEmptyAcademicSections" :key="label" class="cv-sheet__section">
                <h4 class="cv-sheet__heading">{{ label }}</h4>
                <p class="cv-sheet__text">{{ value }}</p>
              </section>

              <section v-if="cvPreviewData.skills?.length" class="cv-sheet__section">
                <h4 class="cv-sheet__heading">Yetkinlikler</h4>
                <p class="cv-sheet__text">{{ cvPreviewData.skills.join(' • ') }}</p>
              </section>

              <section v-if="cvPreviewData.experiences?.length" class="cv-sheet__section">
                <h4 class="cv-sheet__heading">İş Deneyimi</h4>
                <div v-for="(exp, idx) in cvPreviewData.experiences" :key="idx" class="cv-sheet__item">
                  <div class="cv-sheet__item-title">{{ [exp.role, exp.company].filter(Boolean).join(' — ') }}</div>
                  <div v-if="formatCvMonthRange(exp.startDate, exp.endDate, exp.isCurrent) || exp.location" class="cv-sheet__item-meta">
                    {{ [formatCvMonthRange(exp.startDate, exp.endDate, exp.isCurrent), exp.location].filter(Boolean).join('  |  ') }}
                  </div>
                  <p v-if="exp.description" class="cv-sheet__text">{{ exp.description }}</p>
                </div>
              </section>

              <section v-if="cvPreviewData.education?.length" class="cv-sheet__section">
                <h4 class="cv-sheet__heading">Eğitim</h4>
                <div v-for="(edu, idx) in cvPreviewData.education" :key="idx" class="cv-sheet__item">
                  <div class="cv-sheet__item-title">{{ edu.school }}</div>
                  <div
                    v-if="[edu.degree, edu.field].filter(Boolean).length || formatCvMonthRange(edu.startDate, edu.endDate, edu.isCurrent) || edu.grade"
                    class="cv-sheet__item-meta"
                  >
                    {{
                      [
                        [edu.degree, edu.field].filter(Boolean).join(' · '),
                        formatCvMonthRange(edu.startDate, edu.endDate, edu.isCurrent),
                        edu.grade ? `Not: ${edu.grade}` : ''
                      ]
                        .filter(Boolean)
                        .join('  |  ')
                    }}
                  </div>
                  <p v-if="edu.description" class="cv-sheet__text">{{ edu.description }}</p>
                </div>
              </section>

              <section v-if="cvPreviewData.projects?.length" class="cv-sheet__section">
                <h4 class="cv-sheet__heading">Projeler</h4>
                <div v-for="(proj, idx) in cvPreviewData.projects" :key="idx" class="cv-sheet__item">
                  <div class="cv-sheet__item-title">{{ proj.url ? `${proj.name} (${proj.url})` : proj.name }}</div>
                  <div v-if="proj.technologies?.length" class="cv-sheet__item-meta">
                    Teknolojiler: {{ proj.technologies.join(', ') }}
                  </div>
                  <p v-if="proj.description" class="cv-sheet__text">{{ proj.description }}</p>
                </div>
              </section>

              <section v-if="cvPreviewData.certificates?.length" class="cv-sheet__section">
                <h4 class="cv-sheet__heading">Sertifikalar</h4>
                <ul class="cv-sheet__list">
                  <li v-for="(cert, idx) in cvPreviewData.certificates" :key="idx">
                    {{ [cert.name, cert.issuer, cert.issueDate].filter(Boolean).join(' — ') }}
                  </li>
                </ul>
              </section>

              <section v-if="cvPreviewData.languages?.length" class="cv-sheet__section">
                <h4 class="cv-sheet__heading">Diller</h4>
                <p class="cv-sheet__text">
                  {{
                    cvPreviewData.languages
                      .map((lang) => `${lang.language} (${CV_PROFICIENCY_LABELS[lang.proficiency] ?? lang.proficiency})`)
                      .join(' • ')
                  }}
                </p>
              </section>
            </article>
          </Transition>
        </div>
      </aside>

      <aside v-else-if="fillPanelOpen" key="profile-fill-rail" class="rail profile-cv-preview-rail profile-fill-rail" @wheel="onCvPreviewWheel">
        <div class="rail-card stack">
          <div class="profile-todo-head">
            <p class="rail-card__label">Profilimi Doldur</p>
            <button type="button" class="panel__edit-btn" aria-label="Profil doldurma panelini kapat" :title="t('common.close')" @click="closeFillPanel">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>

          <div class="mode" role="tablist" aria-label="Profil doldurma yöntemi">
            <button
              type="button"
              role="tab"
              :aria-selected="fillMode === 'file'"
              :class="{ 'is-active': fillMode === 'file' }"
              @click="fillMode = 'file'"
            >
              Döküman / PDF
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="fillMode === 'text'"
              :class="{ 'is-active': fillMode === 'text' }"
              @click="fillMode = 'text'"
            >
              Metin Yapıştır
            </button>
          </div>

          <input
            ref="aiImportInputRef"
            type="file"
            accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
            hidden
            @change="onAiImportProfileChange"
          />
          <input
            ref="cvFileInputRef"
            type="file"
            accept="application/pdf"
            hidden
            @change="onUploadProfilePdfChange"
          />

          <Transition name="cv-preview-swap" mode="out-in">
            <div v-if="fillMode === 'file'" key="fill-file" class="stack-sm">
              <button
                type="button"
                class="doc-dropzone"
                :class="{ 'is-dragover': fillDragOver }"
                :disabled="aiImporting"
                @dragover.prevent="fillDragOver = true"
                @dragleave="fillDragOver = false"
                @drop.prevent="onFillDocDrop"
                @click="aiImportInputRef?.click()"
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
                <strong v-if="aiImporting">Döküman analiz ediliyor…</strong>
                <strong v-else>Özgeçmiş dosyanı sürükle veya seç</strong>
                <span class="small muted">{{ academic ? 'PDF, DOCX, TXT veya MD · en fazla 8 MB. Önerileri kontrol edip kaydet.' : 'PDF, DOCX, TXT veya MD · deneyim, eğitim ve yetkinlikler otomatik doldurulur' }}</span>
                <span class="btn btn--sm btn--primary" aria-hidden="true">
                  {{ aiImporting ? 'Analiz ediliyor…' : 'Dosya seç' }}
                </span>
              </button>

              <div class="profile-fill-multi stack-sm">
                <div class="profile-fill-multi__head">
                  <small v-if="academic">PDF arşivi mesleki profille ortaktır.</small>
                  <span class="field__label" style="margin: 0">Çoklu PDF Birleştir</span>
                  <span class="mono small muted">{{ uploadedCvFiles.length }}/{{ MAX_UPLOADED_CVS }}</span>
                </div>

                <div v-if="uploadedCvFiles.length" class="profile-cv-list">
                  <div v-for="cvItem in uploadedCvFiles" :key="cvItem.id" class="profile-cv-list__row">
                    <span class="profile-cv-bar__filename" :title="cvItem.file?.originalName || cvItem.title">
                      {{ cvItem.file?.originalName || cvItem.title }}
                    </span>
                    <div class="profile-cv-list__row-actions">
                      <button
                        type="button"
                        class="btn btn--sm btn--ghost"
                        :disabled="cvFileOpening === cvItem.id"
                        @click="openUploadedProfilePdf(cvItem.id)"
                      >
                        {{ cvFileOpening === cvItem.id ? 'Açılıyor…' : 'PDF Getir' }}
                      </button>
                      <button
                        type="button"
                        class="panel__edit-btn panel__edit-btn--danger"
                        title="CV dosyasını sil"
                        aria-label="CV dosyasını sil"
                        :disabled="cvFileDeleting === cvItem.id"
                        @click="removeUploadedProfilePdf(cvItem)"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M3 6h18" />
                          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                          <line x1="10" y1="11" x2="10" y2="17" />
                          <line x1="14" y1="11" x2="14" y2="17" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
                <span v-else class="profile-cv-bar__hint">
                  İstersen en fazla 3 PDF CV saklayıp tek tıkla birleştirerek profilini doldurabilirsin.
                </span>

                <div class="profile-cv-bar__actions" style="justify-content: flex-end">
                  <button
                    type="button"
                    class="btn btn--sm btn--ghost"
                    :disabled="cvFileUploading || uploadedCvFiles.length >= MAX_UPLOADED_CVS"
                    @click="cvFileInputRef?.click()"
                  >
                    {{
                      cvFileUploading
                        ? 'Yükleniyor…'
                        : uploadedCvFiles.length >= MAX_UPLOADED_CVS
                          ? 'Maks. 3 CV'
                          : 'PDF Ekle'
                    }}
                  </button>
                  <button
                    type="button"
                    class="btn btn--sm btn--accent"
                    :disabled="aiImporting || !uploadedCvFiles.length"
                    @click="fillProfileFromUploadedCvs"
                  >
                    {{ aiImporting ? 'Dolduruluyor…' : 'Birleştirip Doldur' }}
                  </button>
                </div>
              </div>
            </div>

            <div v-else key="fill-text" class="stack-sm">
              <label class="field">
                <span class="field__label">Özgeçmiş veya profil metni</span>
                <textarea
                  v-model="fillText"
                  class="textarea profile-fill-textarea"
                  rows="7"
                  maxlength="12000"
                  placeholder="Özgeçmiş metnini, LinkedIn özetini, deneyimlerini veya notlarını buraya yapıştır…"
                ></textarea>
              </label>
              <div class="profile-fill-text-meta">
                <span class="small muted">En az 20 karakter</span>
                <span class="mono small muted">{{ fillText.trim().length }} / 12000</span>
              </div>
              <button
                type="button"
                class="btn btn--primary btn--block"
                :disabled="fillTextImporting || aiImporting || fillText.trim().length < 20"
                @click="fillProfileFromText"
              >
                {{ fillTextImporting ? 'Alanlar çıkarılıyor…' : 'Metinden Profili Doldur' }}
              </button>
            </div>
          </Transition>
        </div>
      </aside>

      <aside v-else key="profile-todo-rail" class="rail profile-todo-rail" :class="{ 'is-complete': isProfileComplete }" :aria-hidden="isProfileComplete">
        <div class="rail-card">
          <div class="profile-todo-head">
            <p class="rail-card__label">{{ t('ui.profil_tamamlama_1eul') }}</p>
            <span class="mono small">{{ completedCount }}/{{ totalTodoCount }}</span>
          </div>

          <div class="profile-todo-bar" aria-hidden="true">
            <span :style="{ width: `${completionPercent}%` }"></span>
          </div>

          <ul v-sliding-menu="{ selector: '.profile-todo-item', radius: '10px' }" class="profile-todo-list">
            <li v-for="item in todoItems" :key="item.key">
              <button
                type="button"
                class="profile-todo-item"
                :class="{ 'is-done': item.done }"
                :tabindex="isProfileComplete ? -1 : 0"
                @click="item.action()"
              >
                <span class="profile-todo-box" aria-hidden="true">
                  <svg v-if="item.done" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </span>
                <span class="profile-todo-label">{{ item.label }}</span>
                <span v-if="!item.done" class="profile-todo-arrow" aria-hidden="true">→</span>
              </button>

              <div v-if="item.subItems?.length" class="todo-sub-collapse" :class="{ 'is-open': item.done }">
                <div class="todo-sub-collapse__inner">
                  <ul class="profile-todo-sublist">
                    <li v-for="sub in item.subItems" :key="sub.key">
                      <button
                        type="button"
                        class="profile-todo-item profile-todo-item--sub"
                        :class="{ 'is-done': sub.done }"
                        :tabindex="isProfileComplete || !item.done ? -1 : 0"
                        @click="sub.action()"
                      >
                        <span class="profile-todo-box" aria-hidden="true">
                          <svg v-if="sub.done" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M20 6 9 17l-5-5" />
                          </svg>
                        </span>
                        <span class="profile-todo-label">{{ sub.label }}</span>
                        <span v-if="!sub.done" class="profile-todo-arrow" aria-hidden="true">→</span>
                      </button>
                    </li>
                  </ul>
                </div>
              </div>
            </li>
          </ul>
        </div>
      </aside>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.profile-switch { display: flex; flex-wrap: wrap; gap: 1rem; margin: 1rem auto; width: fit-content; }
.profile-switch label { cursor: pointer; padding: .6rem; }
.profile-switch label:has(:checked) { font-weight: 650; border-bottom: 2px solid currentColor; }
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
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-sm);
  padding: 16px 20px;
}

.editing-form {
  min-width: 0;
  max-width: 100%;
  padding-right: 42px;
  box-sizing: border-box;
}

.experience-hero__view .editing-form,
.experience-hero__wrap .editing-form,
.education-hero__wrap .editing-form {
  padding-right: 0;
}

.editing-form :deep(.field-grid > *),
.editing-form .field-grid > *,
.editing-form .field {
  min-width: 0;
}

.identity-hero__close {
  position: absolute;
  top: 10px;
  right: 20px;
  z-index: 2;
}

.identity-hero__body {
  padding: 0;
  min-width: 0;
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

.profile-avatar--hero.profile-avatar--empty {
  display: grid;
  place-items: center;
  font-weight: 700;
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
}

.section-box--has-actions {
  position: relative;
}

.section-box__actions {
  position: absolute;
  top: 10px;
  right: 12px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  opacity: 0;
  transform: translateX(4px) scale(0.9);
  pointer-events: none;
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.section-box--has-actions:hover .section-box__actions,
.section-box--has-actions:focus-within .section-box__actions {
  opacity: 1;
  transform: translateX(0) scale(1);
  pointer-events: auto;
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
  transition: border-color 160ms var(--ease), box-shadow 160ms var(--ease), padding-right 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.summary-hero__box.section-box--has-actions {
  display: flex;
  align-items: center;
  min-height: 68px;
}

.summary-hero__box.section-box--has-actions .address-hero__text {
  flex: 1;
  min-width: 0;
}

.summary-hero__box .section-box__actions {
  top: 50%;
  right: 10px;
  flex-direction: column;
  transform: translateY(-50%) scale(0.92);
}

.summary-hero__box .section-box__actions .panel__edit-btn {
  width: 26px;
  height: 26px;
}

.summary-hero__box.section-box--has-actions:hover .section-box__actions,
.summary-hero__box.section-box--has-actions:focus-within .section-box__actions {
  transform: translateY(-50%) scale(1);
}

.summary-hero__box.section-box--has-actions:hover,
.summary-hero__box.section-box--has-actions:focus-within {
  padding-right: 48px;
}

.section-box.section-box--has-actions:hover,
.section-box.section-box--has-actions:focus-within {
  padding-right: 82px;
}

@media (hover: none) {
  .summary-hero__box.section-box--has-actions {
    padding-right: 48px;
  }

  .summary-hero__box .section-box__actions {
    transform: translateY(-50%);
  }

  .section-box.section-box--has-actions {
    padding-right: 82px;
  }

  .section-box__actions {
    opacity: 1;
    transform: none;
    pointer-events: auto;
  }
}

.section-box--clickable {
  cursor: pointer;
}

.section-box--clickable:hover,
.section-box--clickable:focus-visible {
  border-color: var(--line-strong);
  background: color-mix(in srgb, var(--surface-2) 55%, var(--surface));
  box-shadow: var(--shadow-sm);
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

.privacy-select-wrap {
  flex-shrink: 0;
  min-width: 112px;
}

.slug-input-wrap {
  display: flex;
  align-items: center;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-control);
  background: var(--surface);
  overflow: hidden;
}

.phone-field-row {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(112px, 0.75fr);
  gap: 8px;
  align-items: center;
}

.phone-input-group {
  display: grid;
  grid-template-columns: 94px minmax(0, 1fr);
  gap: 6px;
  align-items: center;
  min-width: 0;
}

.phone-input-group .input {
  min-width: 0;
}

@media (max-width: 600px) {
  .phone-field-row {
    grid-template-columns: 1fr;
  }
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

.page--form {
  transition: max-width 380ms cubic-bezier(0.22, 1, 0.36, 1);
}

.page--form.page--cv-wide {
  max-width: min(1240px, 100%);
}

.split--profile {
  transition:
    grid-template-columns 380ms cubic-bezier(0.22, 1, 0.36, 1),
    gap 380ms cubic-bezier(0.22, 1, 0.36, 1);
}

.split--profile.is-complete {
  grid-template-columns: minmax(0, 1fr) 0px;
  gap: 0;
}

.split--profile.has-cv-preview {
  grid-template-columns: minmax(0, 1fr) 520px;
}

.profile-cv-preview-rail .rail-card {
  max-height: calc(100dvh - var(--topbar-h) - 56px);
  overflow-y: auto;
  overscroll-behavior: contain;
}

.cv-preview-error {
  min-height: 220px;
  padding: 24px 18px;
  border-radius: var(--radius-control);
  border: 1px dashed var(--line-strong);
  background: var(--surface-2);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 12px;
}

.cv-name-refresh-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cv-name-refresh-row .input {
  flex: 1;
  min-width: 0;
}

.cv-refresh-btn {
  width: 34px;
  height: 34px;
  flex-shrink: 0;
  display: inline-grid;
  place-items: center;
  border-radius: var(--radius-control);
  border: 0;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition: color 150ms var(--ease), transform 140ms var(--ease);
}

@media (hover: hover) {
  .cv-refresh-btn:hover:not(:disabled) {
    background: transparent;
    color: var(--ink);
  }
}

.cv-refresh-btn:active:not(:disabled) {
  transform: scale(0.92);
}

.cv-refresh-btn:disabled {
  opacity: 0.6;
  cursor: wait;
}

.cv-refresh-btn.is-spinning svg {
  animation: cvRefreshSpin 760ms linear infinite;
}

@keyframes cvRefreshSpin {
  to { transform: rotate(360deg); }
}

.cv-preview-swap-enter-active,
.cv-preview-swap-leave-active {
  transition: opacity 220ms var(--ease), transform 240ms cubic-bezier(0.22, 1, 0.36, 1);
}

.cv-preview-swap-enter-from,
.cv-preview-swap-leave-to {
  opacity: 0;
  transform: scale(0.985) translateY(4px);
}

.rail-swap-enter-active,
.rail-swap-leave-active {
  transition: opacity 240ms var(--ease), transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
}

.rail-swap-enter-from {
  opacity: 0;
  transform: translateX(18px);
}

.rail-swap-leave-to {
  opacity: 0;
  transform: translateX(12px);
}

.cv-sheet {
  width: 100%;
  background: #ffffff;
  color: #0f172a;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  padding: 20px 22px;
}

.cv-sheet__head {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.cv-sheet__name {
  margin: 0;
  font-size: 1.3rem;
  line-height: 1.25;
  font-weight: 700;
  color: #0f172a;
  word-break: break-word;
}

.cv-sheet__headline {
  margin: 0;
  font-size: 0.96rem;
  line-height: 1.4;
  color: #334155;
  word-break: break-word;
}

.cv-sheet__contact {
  margin: 2px 0 0;
  font-size: 0.84rem;
  line-height: 1.45;
  color: #475569;
  word-break: break-word;
}

.cv-sheet__empty {
  margin: 14px 0 0;
  font-size: 0.9rem;
  color: #64748b;
}

.cv-sheet__section {
  margin-top: 14px;
}

.cv-sheet__heading {
  margin: 0 0 8px;
  padding-bottom: 4px;
  border-bottom: 1px solid #cbd5e1;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #111827;
}

.cv-sheet__text {
  margin: 0;
  font-size: 0.9rem;
  line-height: 1.55;
  color: #1e293b;
  white-space: pre-line;
  word-break: break-word;
}

.cv-sheet__item + .cv-sheet__item {
  margin-top: 10px;
}

.cv-sheet__item-title {
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1.35;
  color: #0f172a;
  word-break: break-word;
}

.cv-sheet__item-meta {
  margin: 2px 0 4px;
  font-size: 0.82rem;
  line-height: 1.4;
  color: #475569;
  word-break: break-word;
}

.cv-sheet__list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 0.9rem;
  line-height: 1.5;
  color: #1e293b;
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

@media (max-width: 1080px) {
  .split--profile.has-cv-preview {
    grid-template-columns: 1fr;
  }

  .profile-cv-preview-rail .rail-card {
    max-height: none;
  }
}

@media (max-width: 960px) {
  .split--profile.is-complete,
  .split--profile.has-cv-preview {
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
  transition: background 150ms ease, border-color 150ms ease;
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

.photo-editor__drive-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border: 1px solid var(--line);
}

.drive-import-box {
  display: flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
}

.drive-import-box .input {
  flex: 1;
  min-width: 0;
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

.exp-item {
  position: relative;
  min-width: 0;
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
  transition: padding-right 180ms cubic-bezier(0.22, 1, 0.36, 1);
}

.exp-list:not(.exp-list--langs) .exp-item:hover .exp-item__body,
.exp-list:not(.exp-list--langs) .exp-item:focus-within .exp-item__body {
  padding-right: 38px;
}

.exp-list--langs .exp-item:hover .exp-item__body,
.exp-list--langs .exp-item:focus-within .exp-item__body {
  padding-right: 68px;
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

.exp-item__edit,
.exp-item__actions {
  position: absolute;
  right: 0;
  top: 50%;
  z-index: 2;
  flex-shrink: 0;
  opacity: 0;
  transform: translateY(-50%) scale(0.92);
  pointer-events: none;
  transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1), color 140ms ease;
}

.exp-item__actions {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.exp-list:not(.exp-list--langs) .exp-item__actions .panel__edit-btn {
  width: 26px;
  height: 26px;
}

.exp-list--langs .exp-item__actions {
  flex-direction: row;
  transform: translateY(-50%) translateX(4px) scale(0.9);
}

.exp-item:not(.section-box):not(:last-child) .exp-item__edit,
.exp-item:not(.section-box):not(:last-child) .exp-item__actions {
  top: calc(50% - 7px);
}

.exp-item:hover .exp-item__edit,
.exp-item:focus-within .exp-item__edit,
.exp-item:hover .exp-item__actions,
.exp-item:focus-within .exp-item__actions {
  opacity: 1;
  transform: translateY(-50%) scale(1);
  pointer-events: auto;
}

@media (hover: none) {
  .exp-list:not(.exp-list--langs) .exp-item__body {
    padding-right: 38px;
  }

  .exp-list--langs .exp-item__body {
    padding-right: 68px;
  }

  .exp-item__edit,
  .exp-item__actions {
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
  overflow-wrap: anywhere;
  word-break: break-word;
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

.profile-fill-rail .doc-dropzone {
  width: 100%;
  padding: 20px 16px;
  border-radius: 10px;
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
  transition: border-color 150ms var(--ease), background-color 150ms var(--ease);
}

.profile-fill-rail .doc-dropzone:disabled {
  opacity: 0.65;
  cursor: wait;
}

@media (hover: hover) {
  .profile-fill-rail .doc-dropzone:hover:not(:disabled) {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
}

.profile-fill-rail .doc-dropzone:focus-visible,
.profile-fill-rail .doc-dropzone.is-dragover {
  border-color: var(--accent);
  background: var(--accent-soft);
  outline: none;
}

.profile-fill-multi {
  padding: 12px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface-2);
}

.profile-fill-multi__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.profile-fill-textarea {
  resize: none;
  max-height: 300px;
  overflow-y: auto;
}

.profile-fill-text-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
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

.cert-status--unverified {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.78rem;
  font-weight: 500;
  color: var(--warning);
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

.profile-cv-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.profile-cv-list__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-control);
  background: var(--surface-2);
}

.profile-fill-rail .profile-cv-list__row {
  border-radius: 6px;
}

.profile-cv-list__row-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.soa-output {
  margin-top: 4px;
  padding-top: 10px;
  border-top: 1px solid var(--line);
}

.soa-output__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.soa-output__pre {
  margin: 0;
  max-height: 220px;
  overflow: auto;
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
  transition: opacity 150ms var(--ease);
}

.skill-remove:hover {
  opacity: 1;
}
</style>
