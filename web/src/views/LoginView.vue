<script setup>
import { computed, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '../stores/auth';

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();

const mode = ref('login');
const loading = ref(false);
const error = ref('');
const showPassword = ref(false);

const form = reactive({
  name: '',
  email: '',
  password: '',
  confirm: '',
  role: 'candidate'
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
    error.value = 'Ad en az 2 karakter olmalı.';
    return false;
  }

  if (!form.email.trim()) {
    error.value = 'E-posta gerekli.';
    return false;
  }

  if (form.password.length < 8) {
    error.value = 'Şifre en az 8 karakter olmalı.';
    return false;
  }

  if (!/\p{L}/u.test(form.password) || !/\d/.test(form.password)) {
    error.value = 'Şifre en az bir harf ve bir rakam içermeli.';
    return false;
  }

  if (isRegister.value && form.password !== form.confirm) {
    error.value = 'Şifreler eşleşmiyor.';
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
      ElMessage.success('Hesap oluşturuldu');
    } else {
      await auth.login(form.email.trim().toLowerCase(), form.password);
      ElMessage.success('Giriş başarılı');
    }

    const targetRole = auth.user?.role;
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : null;
    if (auth.user?.emailVerified === false) {
      router.push({ name: 'verify-email' });
    } else if (redirect) {
      router.push(redirect);
    } else {
      router.push(targetRole === 'admin' ? { name: 'admin' } : targetRole === 'employer' ? { name: 'employer-home' } : { name: 'candidate-home' });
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
      <router-link to="/" class="brand" aria-label="İstihdam Masası">
        <span class="brand__mark" aria-hidden="true"></span>
        <span>
          <span class="brand__word">İstihdam<em>Masası</em></span>
          <span class="brand__sub">Yetenek ile ilan<br />aynı masada</span>
        </span>
      </router-link>

      <div class="login__statement">
        <p class="eyebrow eyebrow--paper">İş arama değil, eşleşme</p>
        <h1>Doğru iş,<br /><em>doğru yetenek.</em></h1>
        <p>
          CV'ni masaya koy, Jooble ilanlarıyla eşleş, uyum skorunu gör ve başvurunu
          tek yerden yönet. İşveren tarafında başvuranları skora göre oku.
        </p>
      </div>

      <div class="login__stamp">
        <span>Manisa Celal Bayar Üniversitesi<br />YZM 3101 · YZM 3219</span>
        <span>Yerel masa<br />2026</span>
      </div>
    </aside>

    <main class="login__main">
      <div class="login__form-head">
        <div>
          <p class="eyebrow">{{ isRegister ? 'Hesap oluştur' : 'Giriş' }}</p>
          <h2>{{ isRegister ? 'Masaya kaydol.' : "Masa'ya otur." }}</h2>
        </div>
        <button
          type="button"
          class="text-link small"
          @click="switchMode(isRegister ? 'login' : 'register')"
        >
          {{ isRegister ? 'Giriş yap' : 'Hesap oluştur' }}
        </button>
      </div>

      <form class="login__form" @submit.prevent="submit">
        <label v-if="isRegister" class="field">
          <span class="field__label">Ad soyad</span>
          <input
            v-model="form.name"
            class="input input--lg"
            type="text"
            autocomplete="name"
            placeholder="Adın ve soyadın"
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
            placeholder="ornek@eposta.com"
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
            placeholder="Şifreyi tekrar gir"
            required
          />
        </label>

        <div v-if="isRegister" class="field">
          <span class="field__label">Rol seç</span>
          <div class="role-grid">
            <button
              type="button"
              class="role-card"
              :class="{ 'is-active': form.role === 'candidate' }"
              @click="form.role = 'candidate'"
            >
              <span class="role-card__index">01</span>
              <strong>Aday</strong>
              <span>CV oluştur, eşleş, başvur.</span>
            </button>
            <button
              type="button"
              class="role-card"
              :class="{ 'is-active': form.role === 'employer' }"
              @click="form.role = 'employer'"
            >
              <span class="role-card__index">02</span>
              <strong>İşveren</strong>
              <span>İlan aç, başvuranları oku.</span>
            </button>
          </div>
        </div>

        <p v-if="isRegister" class="form-note">
          En az 8 karakter, bir harf ve bir rakam. Şifre bcrypt ile hashlenir; düz metin saklanmaz.
        </p>

        <p v-if="error" class="login__error">{{ error }}</p>

        <button type="submit" class="btn btn--accent btn--block" :disabled="loading">
          {{ loading ? 'İşleniyor…' : isRegister ? 'Hesap oluştur' : "Masa'ya gir" }}
        </button>
      </form>

      <div class="login__foot">
        <span>{{ isRegister ? 'Yeni hesap' : 'Mevcut hesap' }}</span>
        <span>bcrypt · 12 round · JWT 7 gün</span>
      </div>
    </main>
  </div>
</template>
