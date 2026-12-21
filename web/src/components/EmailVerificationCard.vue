<script setup>
import { computed, onBeforeUnmount, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { resendVerificationEmail, verifyEmail } from '../api';
import { useAuthStore } from '../stores/auth';

const auth = useAuthStore();
const route = useRoute();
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
    code.value = '';
    if (route.name === 'verify-email') {
      router.push(auth.isEmployer ? { name: 'employer-home' } : { name: 'candidate-home' });
    }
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
  <section class="panel">
    <div class="panel__head">
      <div>
        <h2 class="panel__title">E-posta doğrulama</h2>
        <p class="form-note" style="margin: 4px 0 0">{{ auth.user?.email }}</p>
      </div>
      <span class="pill" :class="isVerified ? 'pill--success' : 'pill--muted'">
        {{ isVerified ? 'Doğrulandı' : 'Bekliyor' }}
      </span>
    </div>
    <div class="panel__body stack">
      <template v-if="!isVerified">
        <p class="muted small" style="margin: 0">
          E-postana gelen 6 haneli kodu gir. Kod 10 dakika geçerlidir.
        </p>
        <div class="field-grid">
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
          <div class="field" style="justify-content: flex-end">
            <span class="field__label">&nbsp;</span>
            <button type="button" class="btn btn--accent" :disabled="verifying" @click="submit">
              {{ verifying ? 'Doğrulanıyor…' : 'Doğrula' }}
            </button>
          </div>
        </div>
        <button
          type="button"
          class="text-link small"
          style="align-self: flex-start; background: transparent; border: 0; padding: 0; box-shadow: none"
          :disabled="resending || cooldown > 0"
          @click="resend"
        >
          {{ cooldown > 0 ? `Tekrar gönder (${cooldown}s)` : resending ? 'Gönderiliyor…' : 'Doğrulama kodu gönder' }}
        </button>
      </template>
      <p v-else class="muted small" style="margin: 0">
        E-posta adresin doğrulandı. Bildirimler ve Meet davetleri bu adrese gönderilebilir.
      </p>
    </div>
  </section>
</template>
