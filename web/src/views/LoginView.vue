<script setup>
import { computed, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '../stores/auth';
import BrandLogo from '../components/BrandLogo.vue';
import ThemeToggle from '../components/ThemeToggle.vue';
import LegalModal from '../components/LegalModal.vue';

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();

const mode = ref('login');
const loading = ref(false);
const error = ref('');
const showPassword = ref(false);
const legalOpen = ref(false);
const legalDoc = ref('kvkk');

function openLegal(key) {
  legalDoc.value = key;
  legalOpen.value = true;
}

const form = reactive({
  name: '',
  email: '',
  password: '',
  confirm: '',
  role: 'candidate',
  acceptLegal: false,
  acceptMarketing: false
});

const isRegister = computed(() => mode.value === 'register');
const passwordVisible = computed(() => (showPassword.value ? 'text' : 'password'));

function switchMode(next) {
  mode.value = next;
  error.value = '';
  form.password = '';
  form.confirm = '';
  showPassword.value = false;
}

function validate() {
  if (isRegister.value && form.name.trim().length < 2) {
    error.value = 'Ad soyad en az 2 karakter olmalıdır.';
    return false;
  }

  if (!form.email.trim()) {
    error.value = 'E-posta adresi gereklidir.';
    return false;
  }

  if (form.password.length < 8) {
    error.value = 'Şifre en az 8 karakter olmalıdır.';
    return false;
  }

  if (!/\p{L}/u.test(form.password) || !/\d/.test(form.password)) {
    error.value = 'Şifre en az bir harf ve bir rakam içermelidir.';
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

async function submit() {
  error.value = '';
  if (!validate()) return;

  loading.value = true;
  try {
    ElMessage.closeAll();

    if (isRegister.value) {
      await auth.register({
        name: form.name.trim(),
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
      <form class="login__form stack" @submit.prevent="submit">
        <div class="login__form-head">
          <div>
            <h2>{{ isRegister ? 'Hesap oluştur' : 'JoBridge’e giriş yap' }}</h2>
            <p class="muted small" style="margin-top: 4px">
              {{ isRegister ? 'Aday veya işveren olarak başlayın.' : 'Kariyer panelinize devam edin.' }}
            </p>
          </div>
        </div>

        <div class="mode" role="tablist" aria-label="Giriş veya kayıt">
          <button type="button" :class="{ 'is-active': !isRegister }" @click="switchMode('login')">
            Giriş yap
          </button>
          <button type="button" :class="{ 'is-active': isRegister }" @click="switchMode('register')">
            Kayıt ol
          </button>
        </div>

        <label v-if="isRegister" class="field">
          <span class="field__label">Ad soyad</span>
          <input
            v-model="form.name"
            class="input input--lg"
            type="text"
            autocomplete="name"
            placeholder="Adınız ve soyadınız"
            required
          />
        </label>

        <label class="field">
          <span class="field__label">E-posta</span>
          <input
            v-model="form.email"
            class="input input--lg"
            type="email"
            :autocomplete="isRegister ? 'email' : 'username'"
            placeholder="ornek@sirket.com"
            required
          />
        </label>

        <label class="field">
          <span class="field__label">Şifre</span>
          <span class="password-wrap">
            <input
              v-model="form.password"
              class="input input--lg"
              :type="passwordVisible"
              :autocomplete="isRegister ? 'new-password' : 'current-password'"
              placeholder="En az 8 karakter"
              required
            />
            <button
              type="button"
              class="password-toggle"
              @click="showPassword = !showPassword"
            >
              {{ showPassword ? 'Gizle' : 'Göster' }}
            </button>
          </span>
        </label>

        <label v-if="isRegister" class="field">
          <span class="field__label">Şifre tekrar</span>
          <input
            v-model="form.confirm"
            class="input input--lg"
            :type="passwordVisible"
            autocomplete="new-password"
            placeholder="Şifreyi tekrar girin"
            required
          />
        </label>

        <div v-if="isRegister" class="field">
          <span class="field__label">Hesap türü</span>
          <div class="role-grid">
            <button
              type="button"
              class="role-card"
              :class="{ 'is-active': form.role === 'candidate' }"
              @click="form.role = 'candidate'"
            >
              <span class="role-card__index">Aday</span>
              <strong>İş arıyorum</strong>
              <span class="muted small" style="display: block; margin-top: 2px">CV oluştur, eşleş, başvur.</span>
            </button>
            <button
              type="button"
              class="role-card"
              :class="{ 'is-active': form.role === 'employer' }"
              @click="form.role = 'employer'"
            >
              <span class="role-card__index">İşveren</span>
              <strong>Yetenek arıyorum</strong>
              <span class="muted small" style="display: block; margin-top: 2px">İlan aç, adayları sırala.</span>
            </button>
          </div>
        </div>

        <p v-if="isRegister" class="form-note">
          Şifre en az 8 karakter olmalı; en az bir harf ve bir rakam içermelidir.
        </p>

        <div v-if="isRegister" class="consent-group">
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

        <p v-if="error" class="login__error">{{ error }}</p>

        <button type="submit" class="btn btn--primary btn--block" :disabled="loading">
          {{ loading ? 'İşleniyor…' : isRegister ? 'Hesap oluştur' : 'Giriş yap' }}
        </button>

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
