<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { resendVerificationEmail, verifyEmail } from '../api';
import { useAuthStore } from '../stores/auth';
import PageHeader from '../components/PageHeader.vue';

const auth = useAuthStore();
const router = useRouter();
const code = ref('');
const verifying = ref(false);
const resending = ref(false);
const cooldown = ref(0);
let timer = null;

const isVerified = computed(() => auth.user?.emailVerified !== false);

function startCooldown(seconds = 60) {
  cooldown.value = seconds;
  if (timer) window.clearInterval(timer);
  timer = window.setInterval(() => {
    cooldown.value = Math.max(0, cooldown.value - 1);
    if (!cooldown.value) window.clearInterval(timer);
  }, 1000);
}

async function submit() {
  if (!/^\d{6}$/.test(code.value)) {
    ElMessage.warning('6 haneli doğrulama kodunu gir');
    return;
  }
  verifying.value = true;
  try {
    await verifyEmail(code.value);
    await auth.refreshMe();
    ElMessage.success('E-posta doğrulandı');
    router.push(auth.isEmployer ? { name: 'employer-home' } : { name: 'candidate-home' });
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    verifying.value = false;
  }
}

async function resend() {
  if (cooldown.value > 0 || resending.value) return;
  resending.value = true;
  try {
    await resendVerificationEmail();
    startCooldown();
    ElMessage.success('Yeni kod gönderildi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    resending.value = false;
  }
}

onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer);
});
</script>

<template>
  <div class="page page--form">
    <PageHeader
      eyebrow="Hesap / Doğrulama"
      title="E-posta doğrulama"
      lead="Kayıt olduğun e-posta adresine gönderilen 6 haneli kodu gir."
    >
      <template #actions>
        <router-link to="/" class="btn btn--ghost">Masa'ya dön</router-link>
      </template>
    </PageHeader>

    <section class="panel" style="max-width: 560px">
      <div class="panel__head">
        <h2 class="panel__title">{{ isVerified ? 'E-posta doğrulandı' : 'Kodu gir' }}</h2>
        <span class="pill" :class="isVerified ? 'pill--success' : 'pill--muted'">
          {{ isVerified ? 'Doğrulandı' : 'Bekliyor' }}
        </span>
      </div>
      <div class="panel__body stack">
        <p class="muted small" style="margin: 0">
          Doğrulama kodu: <strong class="mono">{{ auth.user?.email }}</strong>
        </p>

        <template v-if="!isVerified">
          <label class="field">
            <span class="field__label">6 haneli kod</span>
            <input
              v-model="code"
              class="input"
              inputmode="numeric"
              maxlength="6"
              autocomplete="one-time-code"
              placeholder="000000"
              @keyup.enter="submit"
            />
          </label>
          <div class="form-actions" style="margin-top: 0">
            <button type="button" class="btn btn--accent" :disabled="verifying" @click="submit">
              {{ verifying ? 'Doğrulanıyor…' : 'Doğrula' }}
            </button>
            <button
              type="button"
              class="btn btn--ghost"
              :disabled="resending || cooldown > 0"
              @click="resend"
            >
              {{ cooldown > 0 ? `Tekrar gönder (${cooldown}s)` : resending ? 'Gönderiliyor…' : 'Kodu tekrar gönder' }}
            </button>
          </div>
          <p class="form-note">
            Kod 10 dakika geçerlidir. Gelmediyse spam klasörünü kontrol et; birkaç dakika sonra tekrar isteyebilirsin.
          </p>
        </template>

        <router-link v-else :to="auth.isEmployer ? '/employer' : '/candidate'" class="btn btn--primary">
          Panele git <span class="arrow">→</span>
        </router-link>
      </div>
    </section>
  </div>
</template>
