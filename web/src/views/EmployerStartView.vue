<script setup>
import { useLocale } from '../composables/useLocale';
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '../stores/auth';
import BrandLogo from '../components/BrandLogo.vue';
import ThemeToggle from '../components/ThemeToggle.vue';
import LegalModal from '../components/LegalModal.vue';
import PasswordRules from '../components/PasswordRules.vue';
import GoogleAuthButton from '../components/GoogleAuthButton.vue';
import { isPasswordStrong } from '../utils/passwordRules';
import { hasFirstAndLastName, normalizeFullName } from '../utils/nameRules';

const auth = useAuthStore();
const router = useRouter();

const loading = ref(false);
const error = ref('');
const legalOpen = ref(false);
const legalDoc = ref('kvkk');

const form = reactive({
  name: '',
  email: '',
  password: '',
  acceptLegal: false
});

function openLegal(key) {
  legalDoc.value = key;
  legalOpen.value = true;
}

function validate() {
  const normalizedName = normalizeFullName(form.name);
  if (normalizedName.length < 2 || !hasFirstAndLastName(normalizedName)) {
    error.value = 'Lütfen adınızı ve soyadınızı doğru yazdığınızdan emin olun.';
    return false;
  }
  if (!form.email.trim()) {
    error.value = 'Şirket e-postası gereklidir.';
    return false;
  }
  if (form.password.length < 8) {
    error.value = 'Şifre en az 8 karakter olmalıdır.';
    return false;
  }
  if (!isPasswordStrong(form.password)) {
    error.value = 'Şifre büyük harf, küçük harf, rakam ve özel karakter içermeli; boşluk içermemelidir.';
    return false;
  }
  if (!form.acceptLegal) {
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
    await auth.register({
      name: normalizeFullName(form.name),
      email: form.email.trim().toLowerCase(),
      password: form.password,
      role: 'employer',
      acceptLegal: Boolean(form.acceptLegal)
    });
    ElMessage.success('İşveren hesabınız oluşturuldu');
    router.push({ name: 'job-new' });
  } catch (requestError) {
    error.value = requestError.message;
  } finally {
    loading.value = false;
  }
}

const { t } = useLocale();
</script>

<template>
  <div class="employer-start">
    <header class="landing__header">
      <div class="landing__nav">
        <div class="landing__nav-spacer" aria-hidden="true"></div>
        <BrandLogo subtitle="" bare />
        <div class="landing__nav-actions">
          <ThemeToggle />
          <router-link to="/login" class="btn btn--ghost">Giriş yap</router-link>
        </div>
      </div>
    </header>

    <section class="employer-start__hero">
      <div class="landing__hero-pattern" aria-hidden="true"></div>
      <div class="employer-start__hero-inner">
        <h1>İlk ilanınızı yayınlamak için JoBridge’e katılın</h1>
        <p class="employer-start__sub">
          Pozisyon gereksinimlerini girin, adayları 100 üzerinden uyum skoruna göre otomatik sıralayın.
        </p>

        <form class="employer-start__card" @submit.prevent="submit">
          <label class="field">
            <span class="field__label">Ad soyad</span>
            <input v-model="form.name" class="input" type="text" placeholder="Adınız ve soyadınız" required />
          </label>
          <label class="field">
            <span class="field__label">İş e-postası</span>
            <input v-model="form.email" class="input" type="email" placeholder="ik@sirket.com" required />
          </label>
          <label class="field">
            <span class="field__label">Şifre</span>
            <input
              v-model="form.password"
              class="input"
              type="password"
              minlength="8"
              maxlength="72"
              autocomplete="new-password"
              placeholder="En az 8 karakter"
              required
            />
          </label>
          <PasswordRules :password="form.password" />

          <label class="consent-row" style="margin-top: 4px">
            <input v-model="form.acceptLegal" type="checkbox" />
            <span>
              <button type="button" class="text-link" @click.prevent="openLegal('kvkk')">KVKK Aydınlatma Metni</button>
              ve <button type="button" class="text-link" @click.prevent="openLegal('terms')">Kullanım Koşulları</button>'nı
              kabul ediyorum.
            </span>
          </label>

          <p v-if="error" class="login__error">{{ error }}</p>

          <button type="submit" class="btn btn--primary btn--block" :disabled="loading">
            {{ loading ? 'Hesap oluşturuluyor…' : 'Hemen katıl ve ilan aç' }}
          </button>

          <div class="login__divider"><span>veya</span></div>

          <GoogleAuthButton
            role="employer"
            redirect="/jobs/new"
            :disabled="loading"
            @error="error = $event"
            @loading="loading = $event"
          />

          <p class="employer-start__switch">
            Zaten hesabın var mı?
            <router-link :to="{ name: 'login', query: { redirect: '/jobs/new' } }" class="text-link">Giriş yap</router-link>
          </p>
        </form>
      </div>
    </section>

    <section class="employer-start__values">
      <h2>Nitelikli adaylara ulaşmanın en net yolu</h2>
      <div class="employer-start__grid">
        <article class="employer-start__value">
          <span class="pill pill--info">01 · Havuz</span>
          <h3>Uyum skoruna göre sıralı adaylar</h3>
          <p>
            Başvurular tarih sırasına göre değil; yetkinlik, metin ve deneyim örtüşmesine göre
            hesaplanan 100 puanlık skorla sıralanır.
          </p>
        </article>
        <article class="employer-start__value">
          <span class="pill pill--success">02 · Doğrulama</span>
          <h3>Teknik test ve aday karnesi</h3>
          <p>
            Pozisyona özel teknik değerlendirme soruları ve aday karnesi ile mülakat öncesi
            güçlü ve eksik yönleri net biçimde görün.
          </p>
        </article>
        <article class="employer-start__value">
          <span class="pill pill--warning">03 · Mülakat</span>
          <h3>Tek tıkla Google Meet</h3>
          <p>
            Kısa listeye aldığınız adaylarla doğrudan uygulama içinden mesajlaşın ve otomatik
            Google Meet bağlantısıyla görüşme planlayın.
          </p>
        </article>
      </div>
    </section>

    <footer class="landing__bottom">
      <span>JoBridge · İşveren Çözümleri</span>
      <nav class="landing__footer-links" :aria-label="t('ui.yasal_metinler_if2z')">
        <button type="button" @click="openLegal('kvkk')">KVKK Aydınlatma Metni</button>
        <button type="button" @click="openLegal('terms')">Kullanım Koşulları</button>
        <button type="button" @click="openLegal('privacy')">Gizlilik & Çerezler</button>
        <button type="button" @click="openLegal('imprint')">Künye</button>
      </nav>
    </footer>

    <LegalModal
      :open="legalOpen"
      :doc-key="legalDoc"
      @close="legalOpen = false"
      @select="legalDoc = $event"
    />
  </div>
</template>
