<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { confirmPasswordReset, requestPasswordReset } from '../api';
import { useAuthStore } from '../stores/auth';
import BrandLogo from '../components/BrandLogo.vue';
import ThemeToggle from '../components/ThemeToggle.vue';
import LegalModal from '../components/LegalModal.vue';
import FieldError from '../components/FieldError.vue';
import PasswordRules from '../components/PasswordRules.vue';
import PasswordToggleButton from '../components/PasswordToggleButton.vue';
import GoogleAuthButton from '../components/GoogleAuthButton.vue';
import OtpCodeInput from '../components/OtpCodeInput.vue';
import { isPasswordStrong } from '../utils/passwordRules';
import { hasFirstAndLastName, normalizeFullName } from '../utils/nameRules';
import { shouldAllowAuthenticatedLoginRoute } from '../router/loginGuard';

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();
const isAddAccountMode = computed(() => route.query.mode === 'add');

const mode = ref(route.query.mode === 'register' ? 'register' : 'login');
const loading = ref(false);
const error = ref('');
const showPassword = ref(false);
const showConfirmPassword = ref(false);
const legalOpen = ref(false);
const legalDoc = ref('kvkk');

function homeRouteForRole(role) {
  if (role === 'admin') return { name: 'admin' };
  if (role === 'employer') return { name: 'employer-home' };
  return { name: 'candidate-home' };
}

watch(
  () => [auth.isAuthenticated, auth.user?.role],
  ([authenticated, role]) => {
    if (!authenticated || loading.value || route.name !== 'login' || shouldAllowAuthenticatedLoginRoute(route)) return;
    const redirect = typeof route.query.redirect === 'string' && route.query.redirect ? route.query.redirect : null;
    router.replace(redirect || homeRouteForRole(role));
  },
  { immediate: true }
);

function openLegal(key) {
  legalDoc.value = key;
  legalOpen.value = true;
}

onMounted(async () => {
  if (typeof route.query.email === 'string' && route.query.email.trim()) {
    form.email = route.query.email.trim();
  } else if (route.query.mode === 'add') {
    form.email = '';
  } else if (isRegister.value && form.email.trim().toLowerCase() === readRememberedEmail().trim().toLowerCase()) {
    form.email = '';
  }
  if (typeof route.query.google_error === 'string' && route.query.google_error) {
    error.value = route.query.google_error;
  }

  const rawHash = typeof window !== 'undefined' ? window.location.hash : '';
  if (!rawHash || !rawHash.includes('google_token=')) return;

  const params = new URLSearchParams(rawHash.slice(1));
  const googleToken = params.get('google_token');
  const redirect = params.get('redirect');
  let parsedHint = null;
  const rawHint = params.get('google_hint');
  if (rawHint) {
    try {
      parsedHint = JSON.parse(rawHint);
    } catch {
      parsedHint = null;
    }
  }
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  if (!googleToken) return;

  loading.value = true;
  try {
    await auth.completeExternalLogin(googleToken, parsedHint);
    ElMessage.success('Google ile giriş yapıldı');
    if (redirect) {
      router.replace(redirect);
    } else {
      router.replace(homeRouteForRole(auth.user?.role));
    }
  } catch (requestError) {
    error.value = requestError.message;
  } finally {
    loading.value = false;
  }
});

const REMEMBER_PREF_KEY = 'jobridge_remember_me';
const REMEMBER_EMAIL_KEY = 'jobridge_remembered_email';

function readRememberPref() {
  try {
    return localStorage.getItem(REMEMBER_PREF_KEY) !== '0';
  } catch {
    return true;
  }
}

function readRememberedEmail() {
  try {
    return localStorage.getItem(REMEMBER_EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

function saveRememberState(remember, email) {
  try {
    localStorage.setItem(REMEMBER_PREF_KEY, remember ? '1' : '0');
    if (remember && email) {
      localStorage.setItem(REMEMBER_EMAIL_KEY, email);
    } else {
      localStorage.removeItem(REMEMBER_EMAIL_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

const form = reactive({
  name: '',
  companyName: '',
  email: mode.value === 'register' ? '' : readRememberedEmail(),
  password: '',
  confirm: '',
  role: 'candidate',
  rememberMe: readRememberPref(),
  acceptLegal: false,
  acceptMarketing: false
});

const isRegister = computed(() => mode.value === 'register');
const isForgot = computed(() => mode.value === 'forgot');
const forgotStep = ref('email');
const resetCode = ref('');
const hasSubmitted = ref(false);
const nameInputRef = ref(null);
const companyInputRef = ref(null);
const emailInputRef = ref(null);
const passwordInputRef = ref(null);
const confirmInputRef = ref(null);
const legalCheckboxRef = ref(null);
const resetOtpRef = ref(null);
const resetPasswordInputRef = ref(null);
const resetConfirmInputRef = ref(null);
const otpError = ref(false);
let otpFocusTimer = null;

const fieldErrors = reactive({
  name: '',
  companyName: '',
  email: '',
  password: '',
  confirm: '',
  resetCode: '',
  acceptLegal: ''
});

const RESET_OTP_ERROR_CODES = new Set([
  'INVALID_RESET_CODE',
  'RESET_CODE_NOT_FOUND',
  'RESET_CODE_USED',
  'RESET_CODE_EXPIRED',
  'RESET_CODE_LOCKED'
]);

const passwordVisible = computed(() => (showPassword.value ? 'text' : 'password'));
const confirmPasswordVisible = computed(() => (showConfirmPassword.value ? 'text' : 'password'));

const FIELD_KEYS = ['name', 'companyName', 'email', 'password', 'confirm', 'resetCode', 'acceptLegal'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clearFieldErrors() {
  for (const key of FIELD_KEYS) {
    fieldErrors[key] = '';
  }
  otpError.value = false;
}

function validateField(key) {
  if (key === 'name') {
    if (!isRegister.value) return '';
    const raw = form.name.trim();
    if (!raw) return 'Ad ve soyadınızı girin.';
    const normalized = normalizeFullName(raw);
    if (normalized.length < 2 || !hasFirstAndLastName(normalized)) {
      return 'Lütfen adınızı ve soyadınızı doğru yazdığınızdan emin olun.';
    }
    if (normalized.length > 100) return 'Ad ve soyad en fazla 100 karakter olabilir.';
    return '';
  }

  if (key === 'companyName') {
    if (!isRegister.value || form.role !== 'employer') return '';
    const trimmed = form.companyName.trim();
    if (!trimmed) return 'Şirket adını girin.';
    if (trimmed.length < 2) return 'Şirket adı en az 2 karakter olmalıdır.';
    if (trimmed.length > 180) return 'Şirket adı en fazla 180 karakter olabilir.';
    return '';
  }

  if (key === 'email') {
    const email = form.email.trim();
    if (!email) return 'E-posta adresinizi girin.';
    if (!EMAIL_PATTERN.test(email)) return 'Geçerli bir e-posta adresi girin (ör. ornek@mail.com).';
    return '';
  }

  if (key === 'password') {
    if (isForgot.value && forgotStep.value !== 'reset') return '';
    if (!form.password) {
      return isForgot.value ? 'Yeni şifrenizi girin.' : 'Şifrenizi girin.';
    }
    if (form.password.length < 8) return 'Şifre en az 8 karakter olmalıdır.';
    if (isRegister.value || (isForgot.value && forgotStep.value === 'reset')) {
      if (/\s/.test(form.password)) return 'Şifre boşluk içeremez.';
      if (!isPasswordStrong(form.password)) return 'Tüm şifre kurallarını karşılamalısınız.';
    }
    return '';
  }

  if (key === 'confirm') {
    if (!isRegister.value && !(isForgot.value && forgotStep.value === 'reset')) return '';
    if (!form.confirm) return 'Şifrenizi tekrar girin.';
    if (form.password !== form.confirm) return 'Girilen şifreler eşleşmiyor.';
    return '';
  }

  if (key === 'resetCode') {
    if (!(isForgot.value && forgotStep.value === 'reset')) return '';
    const clean = resetCode.value.trim();
    if (!clean) return '6 haneli doğrulama kodunu girin.';
    if (!/^\d{6}$/.test(clean)) return '6 haneli doğrulama kodunu eksiksiz girin.';
    return '';
  }

  if (key === 'acceptLegal') {
    if (!isRegister.value) return '';
    if (!form.acceptLegal) {
      return 'Devam etmek için KVKK Aydınlatma Metni, Kullanım Koşulları ve Gizlilik Politikasını onaylamalısınız.';
    }
    return '';
  }

  return '';
}

function getActiveFieldKeys() {
  if (isForgot.value) {
    return forgotStep.value === 'reset'
      ? ['email', 'resetCode', 'password', 'confirm']
      : ['email'];
  }
  if (isRegister.value) {
    return [
      'name',
      'email',
      'password',
      'confirm',
      ...(form.role === 'employer' ? ['companyName'] : []),
      'acceptLegal'
    ];
  }
  return ['email', 'password'];
}

function focusInvalidField(key) {
  if (key === 'resetCode') {
    otpError.value = true;
    resetOtpRef.value?.triggerShake?.();
    resetOtpRef.value?.focusFirstEmpty?.();
    return;
  }
  const refMap = {
    name: nameInputRef,
    email: emailInputRef,
    password: isForgot.value ? resetPasswordInputRef : passwordInputRef,
    confirm: isForgot.value ? resetConfirmInputRef : confirmInputRef,
    companyName: companyInputRef,
    acceptLegal: legalCheckboxRef
  };
  refMap[key]?.value?.focus?.();
}

function applyServerError(requestError) {
  if (requestError?.code === 'EMAIL_IN_USE') {
    fieldErrors.email = requestError.message;
    emailInputRef.value?.focus?.();
    return;
  }

  if (Array.isArray(requestError?.details)) {
    let mappedAny = false;
    for (const issue of requestError.details) {
      const pathKey = issue?.path?.[0];
      if (typeof pathKey === 'string' && pathKey in fieldErrors && issue?.message) {
        fieldErrors[pathKey] = issue.message;
        mappedAny = true;
      }
    }
    if (mappedAny) return;
  }

  error.value = requestError.message;
}

for (const key of ['name', 'companyName', 'email', 'password', 'confirm', 'acceptLegal']) {
  watch(
    () => form[key],
    () => {
      if (key === 'email' || key === 'password') {
        error.value = '';
      }
      if (hasSubmitted.value || fieldErrors[key]) {
        fieldErrors[key] = validateField(key);
      }
      if (key === 'password' && (hasSubmitted.value || fieldErrors.confirm)) {
        fieldErrors.confirm = validateField('confirm');
      }
    }
  );
}

watch(
  () => route.query.mode,
  (nextMode) => {
    const target = nextMode === 'register' ? 'register' : 'login';
    if (mode.value !== target) {
      switchMode(target);
    }
  }
);

watch(
  () => form.role,
  (role) => {
    if (role !== 'employer') {
      fieldErrors.companyName = '';
    }
  }
);

watch(resetCode, () => {
  error.value = '';
  if (hasSubmitted.value || fieldErrors.resetCode || otpError.value) {
    fieldErrors.resetCode = validateField('resetCode');
    otpError.value = Boolean(fieldErrors.resetCode);
  }
});

onBeforeUnmount(() => {
  if (otpFocusTimer) window.clearTimeout(otpFocusTimer);
});

function switchMode(next) {
  mode.value = next;
  error.value = '';
  hasSubmitted.value = false;
  clearFieldErrors();
  if (next === 'register') {
    if (form.email.trim().toLowerCase() === readRememberedEmail().trim().toLowerCase()) {
      form.email = '';
    }
  } else if (next === 'login' && !form.email && form.rememberMe) {
    form.email = readRememberedEmail();
  }
  form.companyName = '';
  form.password = '';
  form.confirm = '';
  resetCode.value = '';
  forgotStep.value = 'email';
  resetOtpRef.value?.reset?.();
  showPassword.value = false;
  showConfirmPassword.value = false;
}

function onResetCodeComplete() {
  if (otpError.value || fieldErrors.resetCode) {
    fieldErrors.resetCode = '';
    otpError.value = false;
  }
  if (!form.password) {
    resetPasswordInputRef.value?.focus?.();
  }
}

function validate() {
  hasSubmitted.value = true;
  clearFieldErrors();
  const activeKeys = getActiveFieldKeys();
  let firstInvalid = null;

  for (const key of activeKeys) {
    const msg = validateField(key);
    if (msg) {
      fieldErrors[key] = msg;
      if (!firstInvalid) firstInvalid = key;
    }
  }

  if (firstInvalid) {
    focusInvalidField(firstInvalid);
    return false;
  }
  return true;
}

async function submitForgot() {
  error.value = '';
  if (!validate()) return;

  const email = form.email.trim().toLowerCase();
  let focusOtpIndex = null;
  loading.value = true;
  try {
    if (forgotStep.value === 'email') {
      await requestPasswordReset(email);
      resetCode.value = '';
      hasSubmitted.value = false;
      clearFieldErrors();
      resetOtpRef.value?.reset?.();
      forgotStep.value = 'reset';
      ElMessage.success('E-posta adresinize 6 haneli doğrulama kodu gönderildi');
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (otpFocusTimer) window.clearTimeout(otpFocusTimer);
      otpFocusTimer = window.setTimeout(() => {
        if (isForgot.value && forgotStep.value === 'reset') {
          resetOtpRef.value?.focus?.(0);
        }
      }, prefersReduced ? 0 : 180);
      return;
    }

    await confirmPasswordReset({
      email,
      code: resetCode.value.trim(),
      newPassword: form.password
    });
    ElMessage.success('Şifreniz sıfırlandı. Yeni şifrenizle giriş yapabilirsiniz.');
    switchMode('login');
  } catch (requestError) {
    if (
      forgotStep.value === 'reset' &&
      (RESET_OTP_ERROR_CODES.has(requestError?.code) ||
        String(requestError?.message || '').toLowerCase().includes('kod'))
    ) {
      fieldErrors.resetCode = requestError.message;
      otpError.value = true;
      resetOtpRef.value?.triggerShake?.();
      focusOtpIndex = 5;
    } else {
      error.value = requestError.message;
    }
  } finally {
    loading.value = false;
    if (focusOtpIndex !== null) {
      resetOtpRef.value?.focus?.(focusOtpIndex);
    }
  }
}

async function resendResetCode() {
  error.value = '';
  fieldErrors.resetCode = '';
  otpError.value = false;
  const emailMsg = validateField('email');
  if (emailMsg) {
    fieldErrors.email = emailMsg;
    emailInputRef.value?.focus?.();
    return;
  }
  const email = form.email.trim().toLowerCase();
  let shouldFocusOtp = false;
  loading.value = true;
  try {
    await requestPasswordReset(email);
    resetCode.value = '';
    resetOtpRef.value?.reset?.();
    shouldFocusOtp = true;
    ElMessage.success('Yeni doğrulama kodu gönderildi');
  } catch (requestError) {
    error.value = requestError.message;
  } finally {
    loading.value = false;
    if (shouldFocusOtp) {
      resetOtpRef.value?.focus?.(0);
    }
  }
}

async function submit() {
  if (isForgot.value) {
    await submitForgot();
    return;
  }
  error.value = '';
  if (!validate()) return;

  loading.value = true;
  try {
    ElMessage.closeAll();

    if (isRegister.value) {
      await auth.register({
        name: normalizeFullName(form.name),
        companyName: form.role === 'employer' ? form.companyName.trim() || undefined : undefined,
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role: form.role,
        acceptLegal: Boolean(form.acceptLegal),
        acceptMarketing: Boolean(form.acceptMarketing)
      });
      ElMessage.success('Hesabınız oluşturuldu');
    } else {
      const normalizedEmail = form.email.trim().toLowerCase();
      await auth.login(normalizedEmail, form.password, form.rememberMe);
      saveRememberState(form.rememberMe, normalizedEmail);
      ElMessage.success('Giriş yapıldı');
    }

    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : null;
    if (redirect) {
      router.push(redirect);
    } else {
      router.push(homeRouteForRole(auth.user?.role));
    }
  } catch (requestError) {
    applyServerError(requestError);
  } finally {
    loading.value = false;
  }
}

const { t } = useLocale();
</script>

<template>
  <div class="login">
    <aside class="login__aside">
      <div style="display: flex; justify-content: space-between; align-items: center">
        <BrandLogo />
        <ThemeToggle />
      </div>

      <div class="login__statement">
        <p class="eyebrow eyebrow--paper">Akıllı Kariyer & Yetenek Platformu</p>
        <h1>Doğru yetenek,<br /><em>doğru fırsatla</em> buluşsun.</h1>
        <p>
          CV’nizi yapılandırın, canlı ilanlarla yetkinlik bazlı eşleşin, uyum skorunuzu
          şeffaf biçimde görün ve tüm işe alım sürecini tek merkezden yönetin.
        </p>
      </div>

      <div class="login__stamp">
        <span>Yetkinlik Bazlı Eşleşme</span>
        <span>AI CV & İlan Asistanı</span>
        <span>Entegre Google Meet</span>
      </div>
    </aside>

    <main class="login__main" :class="{ 'login__main--register': isRegister }">
      <form
        class="login__form"
        :class="{ 'login__form--register': isRegister }"
        novalidate
        @submit.prevent="submit"
      >
        <div class="login__form-head">
          <div class="slot-stage login__title-stage">
            <Transition name="slot-crossfade">
              <div :key="`${mode}-${isForgot ? forgotStep : 'std'}`">
                <h2>{{ isForgot ? 'Şifre sıfırlama' : isRegister ? 'Hesap oluştur' : 'JoBridge’e giriş yap' }}</h2>
                <p class="muted small login__form-sub">
                  {{
                    isForgot
                      ? forgotStep === 'email'
                        ? 'Hesabınıza bağlı e-posta adresini girin, doğrulama kodu gönderelim.'
                        : 'E-postanıza gelen 6 haneli kodu ve yeni şifrenizi girin.'
                      : isRegister
                        ? 'Aday veya işveren olarak başlayın.'
                        : 'Kariyer panelinize devam edin.'
                  }}
                </p>
              </div>
            </Transition>
          </div>

          <div v-if="!isForgot" class="login__head-mode">
            <div
              class="mode mode--compact"
              role="tablist"
              aria-label="Giriş veya kayıt"
            >
              <button
                type="button"
                role="tab"
                :aria-selected="!isRegister"
                :class="{ 'is-active': !isRegister }"
                @click="switchMode('login')"
              >
                Giriş yap
              </button>
              <button
                type="button"
                role="tab"
                :aria-selected="isRegister"
                :class="{ 'is-active': isRegister }"
                @click="switchMode('register')"
              >
                Kayıt ol
              </button>
            </div>
          </div>
        </div>

        <div class="auth-collapse" :class="{ 'is-open': isRegister }" :aria-hidden="!isRegister">
          <div class="auth-collapse__inner">
            <fieldset class="auth-fieldset auth-collapse__body" :inert="!isRegister || undefined">
              <div class="field">
                <label class="field__label" for="login-name">Ad soyad</label>
                <input
                  id="login-name"
                  ref="nameInputRef"
                  v-model="form.name"
                  class="input input--lg"
                  :class="{ 'is-invalid': Boolean(fieldErrors.name) }"
                  type="text"
                  autocomplete="name"
                  placeholder="Adınız ve soyadınız"
                  :required="isRegister"
                  :aria-invalid="Boolean(fieldErrors.name) || undefined"
                  :aria-describedby="fieldErrors.name ? 'login-name-error' : undefined"
                />
                <FieldError id="login-name-error" :message="fieldErrors.name" />
              </div>
            </fieldset>
          </div>
        </div>

        <div class="field login__email-field">
          <label class="field__label" for="login-email">{{ t('account.email') }}</label>
          <input
            id="login-email"
            ref="emailInputRef"
            v-model="form.email"
            class="input input--lg"
            :class="{ 'is-invalid': Boolean(fieldErrors.email) }"
            type="email"
            :autocomplete="isRegister ? 'email' : 'username'"
            placeholder="ornek@mail.com"
            required
            :aria-invalid="Boolean(fieldErrors.email) || undefined"
            :aria-describedby="fieldErrors.email ? 'login-email-error' : undefined"
          />
          <FieldError id="login-email-error" :message="fieldErrors.email" />
        </div>

        <div class="auth-collapse" :class="{ 'is-open': !isForgot }" :aria-hidden="isForgot">
          <div class="auth-collapse__inner">
            <fieldset class="auth-fieldset auth-collapse__body" :inert="isForgot || undefined">
              <div class="field">
                <label class="field__label" for="login-password">Şifre</label>
                <span class="password-wrap">
                  <input
                    id="login-password"
                    ref="passwordInputRef"
                    v-model="form.password"
                    class="input input--lg"
                    :class="{ 'is-invalid': Boolean(fieldErrors.password) }"
                    :type="passwordVisible"
                    :autocomplete="isRegister ? 'new-password' : 'current-password'"
                    placeholder="En az 8 karakter"
                    :required="!isForgot"
                    :aria-invalid="Boolean(fieldErrors.password) || undefined"
                    :aria-describedby="fieldErrors.password ? 'login-password-error' : undefined"
                  />
                  <PasswordToggleButton v-model="showPassword" />
                </span>
                <FieldError id="login-password-error" :message="!isForgot ? fieldErrors.password : ''" />
              </div>
            </fieldset>
          </div>
        </div>

        <div
          class="auth-collapse"
          :class="{ 'is-open': !isForgot && !isRegister }"
          :aria-hidden="isForgot || isRegister"
        >
          <div class="auth-collapse__inner">
            <div
              class="auth-collapse__body auth-collapse__body--remember"
              :inert="isForgot || isRegister || undefined"
            >
              <label class="login__remember">
                <input v-model="form.rememberMe" type="checkbox" />
                <span>{{ t('ui.beni_hatirla_1ak0') }}</span>
              </label>
            </div>
          </div>
        </div>

        <div
          class="auth-collapse"
          :class="{ 'is-open': isForgot && forgotStep === 'reset' }"
          :aria-hidden="!(isForgot && forgotStep === 'reset')"
        >
          <div class="auth-collapse__inner">
            <fieldset
              class="auth-fieldset auth-collapse__body stack"
              :inert="!(isForgot && forgotStep === 'reset') || undefined"
            >
              <div class="field">
                <span class="field__label">{{ t('ui.6_haneli_dogrulama_kodu_q3b3') }}</span>
                <OtpCodeInput
                  ref="resetOtpRef"
                  v-model="resetCode"
                  :disabled="loading"
                  :has-error="otpError || Boolean(fieldErrors.resetCode)"
                  :stagger-reveal="isForgot && forgotStep === 'reset'"
                  :tab-index="isForgot && forgotStep === 'reset' ? 0 : -1"
                  align="start"
                  :aria-label="t('ui.6_haneli_dogrulama_kodu_q3b3')"
                  @complete="onResetCodeComplete"
                />
                <FieldError id="login-reset-code-error" :message="fieldErrors.resetCode" />
              </div>

              <div class="field">
                <label class="field__label" for="login-reset-password">Yeni şifre</label>
                <span class="password-wrap">
                  <input
                    id="login-reset-password"
                    ref="resetPasswordInputRef"
                    v-model="form.password"
                    class="input input--lg"
                    :class="{ 'is-invalid': Boolean(fieldErrors.password) }"
                    :type="passwordVisible"
                    autocomplete="new-password"
                    placeholder="En az 8 karakter"
                    :required="isForgot && forgotStep === 'reset'"
                    :aria-invalid="Boolean(fieldErrors.password) || undefined"
                    :aria-describedby="fieldErrors.password ? 'login-reset-password-error' : undefined"
                  />
                  <PasswordToggleButton v-model="showPassword" />
                </span>
                <FieldError
                  id="login-reset-password-error"
                  :message="isForgot && forgotStep === 'reset' ? fieldErrors.password : ''"
                />
              </div>

              <PasswordRules
                :password="form.password"
                :show-invalid="hasSubmitted && isForgot && forgotStep === 'reset' && Boolean(fieldErrors.password)"
              />

              <div class="field">
                <label class="field__label" for="login-reset-confirm">Yeni şifre tekrar</label>
                <span class="password-wrap">
                  <input
                    id="login-reset-confirm"
                    ref="resetConfirmInputRef"
                    v-model="form.confirm"
                    class="input input--lg"
                    :class="{ 'is-invalid': Boolean(fieldErrors.confirm) }"
                    :type="confirmPasswordVisible"
                    autocomplete="new-password"
                    placeholder="Yeni şifreyi tekrar girin"
                    :required="isForgot && forgotStep === 'reset'"
                    :aria-invalid="Boolean(fieldErrors.confirm) || undefined"
                    :aria-describedby="fieldErrors.confirm ? 'login-reset-confirm-error' : undefined"
                  />
                  <PasswordToggleButton v-model="showConfirmPassword" />
                </span>
                <FieldError
                  id="login-reset-confirm-error"
                  :message="isForgot && forgotStep === 'reset' ? fieldErrors.confirm : ''"
                />
              </div>
            </fieldset>
          </div>
        </div>

        <div class="auth-collapse" :class="{ 'is-open': isRegister }" :aria-hidden="!isRegister">
          <div class="auth-collapse__inner">
            <fieldset class="auth-fieldset auth-collapse__body stack" :inert="!isRegister || undefined">
              <PasswordRules
                :password="form.password"
                :show-invalid="hasSubmitted && isRegister && Boolean(fieldErrors.password)"
              />

              <div class="field">
                <label class="field__label" for="login-confirm">Şifre tekrar</label>
                <span class="password-wrap">
                  <input
                    id="login-confirm"
                    ref="confirmInputRef"
                    v-model="form.confirm"
                    class="input input--lg"
                    :class="{ 'is-invalid': Boolean(fieldErrors.confirm) }"
                    :type="confirmPasswordVisible"
                    autocomplete="new-password"
                    placeholder="Şifreyi tekrar girin"
                    :required="isRegister"
                    :aria-invalid="Boolean(fieldErrors.confirm) || undefined"
                    :aria-describedby="fieldErrors.confirm ? 'login-confirm-error' : undefined"
                  />
                  <PasswordToggleButton v-model="showConfirmPassword" />
                </span>
                <FieldError id="login-confirm-error" :message="isRegister ? fieldErrors.confirm : ''" />
              </div>

              <div class="auth-role-section">
                <div class="field">
                  <span class="field__label">Hesap türü</span>
                  <div class="mode mode--full" role="radiogroup" aria-label="Hesap türü">
                    <button
                      type="button"
                      role="radio"
                      :aria-checked="form.role === 'candidate'"
                      :class="{ 'is-active': form.role === 'candidate' }"
                      @click="form.role = 'candidate'"
                    >
                      {{ t('role.candidate') }}
                    </button>
                    <button
                      type="button"
                      role="radio"
                      :aria-checked="form.role === 'employer'"
                      :class="{ 'is-active': form.role === 'employer' }"
                      @click="form.role = 'employer'"
                    >
                      {{ t('role.employer') }}
                    </button>
                  </div>
                </div>

                <div
                  class="auth-collapse"
                  :class="{ 'is-open': isRegister && form.role === 'employer' }"
                  :aria-hidden="!(isRegister && form.role === 'employer')"
                >
                  <div class="auth-collapse__inner">
                    <div
                      class="auth-collapse__body auth-collapse__body--nested"
                      :inert="!(isRegister && form.role === 'employer') || undefined"
                    >
                      <div class="field">
                        <label class="field__label" for="login-company">Şirket adı</label>
                        <input
                          id="login-company"
                          ref="companyInputRef"
                          v-model="form.companyName"
                          class="input input--lg"
                          :class="{ 'is-invalid': Boolean(fieldErrors.companyName) }"
                          type="text"
                          maxlength="180"
                          autocomplete="organization"
                          placeholder="Şirket adı"
                          :required="isRegister && form.role === 'employer'"
                          :aria-invalid="Boolean(fieldErrors.companyName) || undefined"
                          :aria-describedby="fieldErrors.companyName ? 'login-company-error' : undefined"
                        />
                        <FieldError id="login-company-error" :message="fieldErrors.companyName" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div class="field">
                <div class="consent-group" :class="{ 'is-invalid': Boolean(fieldErrors.acceptLegal) }">
                  <label class="consent-row" :class="{ 'is-invalid': Boolean(fieldErrors.acceptLegal) }">
                    <input
                      ref="legalCheckboxRef"
                      v-model="form.acceptLegal"
                      type="checkbox"
                      :aria-invalid="Boolean(fieldErrors.acceptLegal) || undefined"
                      :aria-describedby="fieldErrors.acceptLegal ? 'login-legal-error' : undefined"
                    />
                    <span>
                      <button type="button" class="text-link" @click.prevent="openLegal('kvkk')">KVKK Aydınlatma Metni</button>,
                      <button type="button" class="text-link" @click.prevent="openLegal('terms')">Kullanım Koşulları</button>
                      ve <button type="button" class="text-link" @click.prevent="openLegal('privacy')">Gizlilik Politikası</button>
                      kapsamında CV verilerimin işverenlerle ve AI eşleşme servisleriyle işlenmesini onaylıyorum.
                    </span>
                  </label>
                  <label class="consent-row">
                    <input v-model="form.acceptMarketing" type="checkbox" />
                    <span>
                      İYS kapsamında JoBridge duyuru ve yeni özellik bilgilendirmelerini e-posta ile almak istiyorum (opsiyonel).
                    </span>
                  </label>
                </div>
                <FieldError id="login-legal-error" :message="fieldErrors.acceptLegal" />
              </div>
            </fieldset>
          </div>
        </div>

        <div class="auth-collapse" :class="{ 'is-open': Boolean(error) }" :aria-hidden="!error">
          <div class="auth-collapse__inner">
            <div class="auth-collapse__body">
              <p class="login__error">{{ error }}</p>
            </div>
          </div>
        </div>

        <button type="submit" class="btn btn--primary btn--block" :disabled="loading">
          <Transition name="auth-copy" mode="out-in">
            <span
              :key="
                loading
                  ? 'loading'
                  : isForgot
                    ? `forgot-${forgotStep}`
                    : mode
              "
            >
              {{
                loading
                  ? 'İşleniyor…'
                  : isForgot
                    ? forgotStep === 'email'
                      ? 'Doğrulama kodu gönder'
                      : 'Şifreyi sıfırla'
                    : isRegister
                      ? 'Onayla ve Katıl'
                      : 'Giriş yap'
              }}
            </span>
          </Transition>
        </button>

        <div
          class="auth-collapse"
          :class="{ 'is-open': !isForgot && !isRegister }"
          :aria-hidden="isForgot || isRegister"
        >
          <div class="auth-collapse__inner">
            <div
              class="auth-collapse__body auth-collapse__body--compact"
              style="display: flex; justify-content: center; padding-top: 12px; padding-bottom: 0"
              :inert="isForgot || isRegister || undefined"
            >
              <button
                type="button"
                class="text-link small"
                style="background: transparent; border: 0; padding: 2px 4px; box-shadow: none"
                @click="switchMode('forgot')"
              >
                Şifreni mi unuttun?
              </button>
            </div>
          </div>
        </div>

        <Transition name="auth-copy" mode="out-in">
          <div v-if="isForgot" key="forgot-foot" class="stack" style="margin-top: 16px">
            <p class="login__human-switch">
              <button
                v-if="forgotStep === 'reset'"
                type="button"
                class="text-link"
                :disabled="loading"
                style="margin-right: 14px"
                @click="resendResetCode"
              >
                {{ t('verify.resendBtn') }}
              </button>
              <button type="button" class="text-link" @click="switchMode('login')">
                Giriş ekranına dön
              </button>
            </p>
          </div>

          <div v-else key="auth-foot" class="stack login__auth-foot">
            <div class="login__divider"><span>veya</span></div>

            <GoogleAuthButton
              :role="isRegister ? form.role : 'candidate'"
              :redirect="typeof route.query.redirect === 'string' ? route.query.redirect : ''"
              :disabled="loading"
              :enable-one-tap="!isAddAccountMode"
              :allow-when-authenticated="isAddAccountMode"
              :prefer-account-picker="isAddAccountMode"
              @error="error = $event"
              @loading="loading = $event"
            />

            <p class="login__human-switch">
              {{ isRegister ? 'Zaten hesabın var mı?' : 'JoBridge’de yeni misin?' }}
              <button type="button" class="text-link" @click="switchMode(isRegister ? 'login' : 'register')">
                {{ isRegister ? 'Giriş yap' : 'Hemen katıl' }}
              </button>
            </p>
          </div>
        </Transition>

        <p class="login__foot">
          JoBridge Güvenli Oturum · JWT & bcrypt korumalı
        </p>
      </form>
    </main>

    <LegalModal
      :open="legalOpen"
      :doc-key="legalDoc"
      @close="legalOpen = false"
      @select="legalDoc = $event"
    />
  </div>
</template>

<style scoped>
.login__email-field {
  margin-bottom: 16px;
}

.login__auth-foot {
  margin-top: 16px;
}

.login__main--register {
  padding-block: 16px;
}

.login__form--register {
  padding: 22px 28px;
}

.login__form--register .login__form-head {
  margin-bottom: 14px;
}

.login__form--register .auth-collapse__body {
  padding-bottom: 10px;
}

.login__form--register .login__email-field {
  margin-bottom: 10px;
}

.login__form--register .stack {
  gap: 10px;
}

.login__form--register :deep(.input--lg) {
  min-height: 40px;
  padding-block: 8px;
}

.login__form--register :deep(.consent-group) {
  padding: 10px 12px;
  gap: 6px;
}

.login__form--register .login__auth-foot {
  margin-top: 12px;
  gap: 10px;
}

.login__form--register .login__foot {
  margin-top: 12px;
}
</style>
