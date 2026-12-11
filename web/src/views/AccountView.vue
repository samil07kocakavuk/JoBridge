<script setup>
import { useAuthStore } from '../stores/auth';
import PageHeader from '../components/PageHeader.vue';
import EmailVerificationCard from '../components/EmailVerificationCard.vue';

const auth = useAuthStore();
</script>

<template>
  <div class="page page--form">
    <PageHeader
      eyebrow="İşveren masası / Hesap"
      title="Hesap"
      lead="Hesap bilgilerin ve e-posta doğrulama durumun."
    />
    <div class="stack">
      <section class="panel">
        <div class="panel__head">
          <h2 class="panel__title">Kimlik</h2>
        </div>
        <div class="panel__body">
          <dl class="meta-list">
            <div class="meta-list__row"><dt>Ad</dt><dd>{{ auth.user?.name || '—' }}</dd></div>
            <div class="meta-list__row"><dt>E-posta</dt><dd>{{ auth.user?.email || '—' }}</dd></div>
            <div class="meta-list__row"><dt>Rol</dt><dd>İşveren</dd></div>
          </dl>
        </div>
      </section>
      <EmailVerificationCard />
    </div>
  </div>
</template>
