<script setup>
import PageHeader from '../components/PageHeader.vue';
import EmailVerificationCard from '../components/EmailVerificationCard.vue';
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
    <EmailVerificationCard />
  </div>
</template>
