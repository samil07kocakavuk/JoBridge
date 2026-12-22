<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { confirmPasswordReset, requestPasswordReset } from '../api';
import { useAuthStore } from '../stores/auth';
import BrandLogo from '../components/BrandLogo.vue';
import ThemeToggle from '../components/ThemeToggle.vue';
import LegalModal from '../components/LegalModal.vue';
import PasswordRules from '../components/PasswordRules.vue';
import PasswordToggleButton from '../components/PasswordToggleButton.vue';
import GoogleAuthButton from '../components/GoogleAuthButton.vue';
import { isPasswordStrong } from '../utils/passwordRules';
import { hasFirstAndLastName, normalizeFullName } from '../utils/nameRules';

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();

const mode = ref(route.query.mode === 'register' ? 'register' : 'login');
const loading = ref(false);
const error = ref('');
const showPassword = ref(false);
const showConfirmPassword = ref(false);
const legalOpen = ref(false);
const legalDoc = ref('kvkk');

function openLegal(key) {
  legalDoc.value = key;
  legalOpen.value = true;
}

onMounted(async () => {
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
      router.push(redirect);
    } else {
      const targetRole = auth.user?.role;
      router.push(
        targetRole === 'admin'
          ? { name: 'admin' }
          : targetRole === 'employer'
            ? { name: 'employer-home' }
            : { name: 'candidate-home' }
      );
    }
  } catch (requestError) {
    auth.logout();
    error.value = requestError.message;
  } finally {
    loading.value = false;
  }
});

const form = reactive({
  name: '',
  companyName: '',
  email: '',
  password: '',
  confirm: '',
  role: 'candidate',
  acceptLegal: false,
  acceptMarketing: false
});

const isRegister = computed(() => mode.value === 'register');
const isForgot = computed(() => mode.value === 'forgot');
const forgotStep = ref('email');
const resetCode = ref('');
const passwordVisible = computed(() => (showPassword.value ? 'text' : 'password'));
const confirmPasswordVisible = computed(() => (showConfirmPassword.value ? 'text' : 'password'));

function switchMode(next) {
  mode.value = next;
  error.value = '';
  form.companyName = '';
  form.password = '';
  form.confirm = '';
  resetCode.value = '';
  forgotStep.value = 'email';
  showPassword.value = false;
  showConfirmPassword.value = false;
}

function validate() {
  if (isRegister.value) {
    const normalizedName = normalizeFullName(form.name);
    if (normalizedName.length < 2 || !hasFirstAndLastName(normalizedName)) {
      error.value = 'Lütfen ad ve soyadınızı en az iki kelime olarak girin.';
      return false;
    }
  }

  if (!form.email.trim()) {
    error.value = 'E-posta adresi gereklidir.';
    return false;
  }

  if (isRegister.value) {
    if (form.password.length < 8) {
      error.value = 'Şifre en az 8 karakter olmalıdır.';
      return false;
    }

    if (!isPasswordStrong(form.password)) {
      error.value =
        'Şifre büyük harf, küçük harf, rakam ve özel karakter içermeli; boşluk içermemelidir.';
      return false;
    }
  } else if (form.password.length < 8) {
    error.value = 'Şifre en az 8 karakter olmalıdır.';
    return false;
  }

  if (isRegister.value && form.password !== form.confirm) {
    error.value = 'Şifreler eşleşmiyor.';
    return false;
  }

  if (isRegister.value && !form.acceptLegal) {
    error.value = 'Devam etmek için KVKK Aydınlatma Metni ve Kullanım Koşullarını onaylamanız gerekir.';
    return false;
  }

  return true;
}

async function submitForgot() {
  error.value = '';
  const email = form.email.trim().toLowerCase();
  if (!email) {
    error.value = 'E-posta adresi gereklidir.';
    return;
  }

  loading.value = true;
  try {
    if (forgotStep.value === 'email') {
      await requestPasswordReset(email);
      forgotStep.value = 'reset';
      ElMessage.success('E-posta adresinize 6 haneli doğrulama kodu gönderildi');
      return;
    }

    if (!/^\d{6}$/.test(resetCode.value.trim())) {
      error.value = '6 haneli doğrulama kodunu girin.';
      return;
    }
    if (form.password.length < 8 || !isPasswordStrong(form.password)) {
      error.value =
        'Yeni şifre en az 8 karakter olmalı; büyük harf, küçük harf, rakam ve özel karakter içermelidir.';
      return;
    }
    if (form.password !== form.confirm) {
      error.value = 'Şifreler eşleşmiyor.';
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
    error.value = requestError.message;
  } finally {
    loading.value = false;
  }
}

async function resendResetCode() {
  error.value = '';
  const email = form.email.trim().toLowerCase();
  if (!email) {
    error.value = 'E-posta adresi gereklidir.';
    return;
  }
  loading.value = true;
  try {
    await requestPasswordReset(email);
    ElMessage.success('Yeni doğrulama kodu gönderildi');
  } catch (requestError) {
    error.value = requestError.message;
  } finally {
    loading.value = false;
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
        companyName: form.companyName.trim() || undefined,
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role: form.role
      });
      ElMessage.success('Hesabınız oluşturuldu');
    } else {
      await auth.login(form.email.trim().toLowerCase(), form.password);
      ElMessage.success('Giriş yapıldı');
    }

    const targetRole = auth.user?.role;
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : null;
    if (redirect) {
      router.push(redirect);
    } else {
      router.push(
        targetRole === 'admin'
          ? { name: 'admin' }
          : targetRole === 'employer'
            ? { name: 'employer-home' }
            : { name: 'candidate-home' }
      );
    }
  } catch (requestError) {
    error.value = requestError.message;
  } finally {
    loading.value = false;
  }
}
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

    <main class="login__main">
      <form class="login__form" @submit.prevent="submit">
        <div class="login__form-head">
          <div class="slot-stage" style="width: 100%">
            <Transition name="slot-crossfade">
              <div :key="`${mode}-${isForgot ? forgotStep : 'std'}`">
                <h2>{{ isForgot ? 'Şifre sıfırlama' : isRegister ? 'Hesap oluştur' : 'JoBridge’e giriş yap' }}</h2>
                <p class="muted small" style="margin-top: 4px">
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
        </div>

        <div class="auth-collapse" :class="{ 'is-open': !isForgot }" :aria-hidden="isForgot">
          <div class="auth-collapse__inner">
            <div class="auth-collapse__body" :inert="isForgot || undefined">
              <div class="mode" role="tablist" aria-label="Giriş veya kayıt">
                <button type="button" :class="{ 'is-active': !isRegister }" @click="switchMode('login')">
                  Giriş yap
                </button>
                <button type="button" :class="{ 'is-active': isRegister }" @click="switchMode('register')">
                  Kayıt ol
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="auth-collapse" :class="{ 'is-open': isRegister }" :aria-hidden="!isRegister">
          <div class="auth-collapse__inner">
            <fieldset class="auth-fieldset auth-collapse__body" :inert="!isRegister || undefined">
              <label class="field">
                <span class="field__label">Ad soyad</span>
                <input
                  v-model="form.name"
                  class="input input--lg"
                  type="text"
                  autocomplete="name"
                  placeholder="Adınız ve soyadınız"
                  :required="isRegister"
                />
              </label>
              <label class="field" style="margin-top: 12px">
                <span class="field__label">Şirket adı</span>
                <input
                  v-model="form.companyName"
                  class="input input--lg"
                  type="text"
                  maxlength="180"
                  autocomplete="organization"
                  placeholder="Şirket adı"
                />
              </label>
            </fieldset>
          </div>
        </div>

        <label class="field" style="margin-bottom: 16px">
          <span class="field__label">E-posta</span>
          <input
            v-model="form.email"
            class="input input--lg"
            type="email"
            :autocomplete="isRegister ? 'email' : 'username'"
            placeholder="ornek@mail.com"
            required
          />
        </label>

        <div class="auth-collapse" :class="{ 'is-open': !isForgot }" :aria-hidden="isForgot">
          <div class="auth-collapse__inner">
            <fieldset class="auth-fieldset auth-collapse__body" :inert="isForgot || undefined">
              <label class="field">
                <span class="field__label">Şifre</span>
                <span class="password-wrap">
                  <input
                    v-model="form.password"
                    class="input input--lg"
                    :type="passwordVisible"
                    :autocomplete="isRegister ? 'new-password' : 'current-password'"
                    placeholder="En az 8 karakter"
                    :required="!isForgot"
                  />
                  <PasswordToggleButton v-model="showPassword" />
                </span>
              </label>
            </fieldset>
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
              <label class="field">
                <span class="field__label">6 haneli doğrulama kodu</span>
                <input
                  v-model="resetCode"
                  class="input input--lg mono"
                  inputmode="numeric"
                  maxlength="6"
                  placeholder="000000"
                  :required="isForgot && forgotStep === 'reset'"
                />
              </label>

              <label class="field">
                <span class="field__label">Yeni şifre</span>
                <span class="password-wrap">
                  <input
                    v-model="form.password"
                    class="input input--lg"
                    :type="passwordVisible"
                    autocomplete="new-password"
                    placeholder="En az 8 karakter"
                    :required="isForgot && forgotStep === 'reset'"
                  />
                  <PasswordToggleButton v-model="showPassword" />
                </span>
              </label>

              <PasswordRules :password="form.password" />

              <label class="field">
                <span class="field__label">Yeni şifre tekrar</span>
                <span class="password-wrap">
                  <input
                    v-model="form.confirm"
                    class="input input--lg"
                    :type="confirmPasswordVisible"
                    autocomplete="new-password"
                    placeholder="Yeni şifreyi tekrar girin"
                    :required="isForgot && forgotStep === 'reset'"
                  />
                  <PasswordToggleButton v-model="showConfirmPassword" />
                </span>
              </label>
            </fieldset>
          </div>
        </div>

        <div class="auth-collapse" :class="{ 'is-open': isRegister }" :aria-hidden="!isRegister">
          <div class="auth-collapse__inner">
            <fieldset class="auth-fieldset auth-collapse__body stack" :inert="!isRegister || undefined">
              <PasswordRules :password="form.password" />

              <label class="field">
                <span class="field__label">Şifre tekrar</span>
                <span class="password-wrap">
                  <input
                    v-model="form.confirm"
                    class="input input--lg"
                    :type="confirmPasswordVisible"
                    autocomplete="new-password"
                    placeholder="Şifreyi tekrar girin"
                    :required="isRegister"
                  />
                  <PasswordToggleButton v-model="showConfirmPassword" />
                </span>
              </label>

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
                    Aday
                  </button>
                  <button
                    type="button"
                    role="radio"
                    :aria-checked="form.role === 'employer'"
                    :class="{ 'is-active': form.role === 'employer' }"
                    @click="form.role = 'employer'"
                  >
                    İşveren
                  </button>
                </div>
              </div>

              <div class="consent-group">
                <label class="consent-row">
                  <input v-model="form.acceptLegal" type="checkbox" />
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
                Kodu tekrar gönder
              </button>
              <button type="button" class="text-link" @click="switchMode('login')">
                Giriş ekranına dön
              </button>
            </p>
          </div>

          <div v-else key="auth-foot" class="stack" style="margin-top: 16px">
            <div class="login__divider"><span>veya</span></div>

            <GoogleAuthButton
              :role="isRegister ? form.role : 'candidate'"
              :redirect="typeof route.query.redirect === 'string' ? route.query.redirect : ''"
              :disabled="loading"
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
