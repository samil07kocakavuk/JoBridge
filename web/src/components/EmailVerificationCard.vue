<script setup>
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import EmailVerificationFlow from './EmailVerificationFlow.vue';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();

const isVerified = computed(() => auth.user?.emailVerified !== false);

function handleVerified() {
  if (route.name === 'verify-email') {
    router.push(
      auth.isAdmin
        ? { name: 'admin' }
        : auth.isEmployer
          ? { name: 'employer-home' }
          : { name: 'candidate-home' }
    );
  }
}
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
    <div class="panel__body">
      <EmailVerificationFlow
        v-show="!isVerified"
        variant="card"
        :active="!isVerified"
        @verified="handleVerified"
      />
      <p v-show="isVerified" class="muted small" style="margin: 0">
        E-posta adresin doğrulandı. Bildirimler ve Meet davetleri bu adrese gönderilebilir.
      </p>
    </div>
  </section>
</template>
