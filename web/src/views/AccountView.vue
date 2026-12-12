<script setup>
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { deleteAccount } from '../api';
import { useAuthStore } from '../stores/auth';
import PageHeader from '../components/PageHeader.vue';
import EmailVerificationCard from '../components/EmailVerificationCard.vue';

const auth = useAuthStore();
const router = useRouter();

async function removeAccount() {
  try {
    const { value } = await ElMessageBox.prompt(
      'Hesabını ve tüm ilan/başvuru kayıtlarını kalıcı olarak silmek için şifreni gir.',
      'Hesabı sil',
      {
        inputType: 'password',
        confirmButtonText: 'Kalıcı olarak sil',
        cancelButtonText: 'Vazgeç',
        type: 'warning'
      }
    );
    await deleteAccount(value);
    auth.logout();
    ElMessage.success('Hesap silindi');
    router.push({ name: 'login' });
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(error.message);
  }
}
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
      <section class="panel">
        <div class="panel__head">
          <h2 class="panel__title">Hesabı sil</h2>
        </div>
        <div class="panel__body">
          <p class="muted small">Hesabın, ilanların ve başvuru kayıtların kalıcı olarak silinir.</p>
          <button type="button" class="btn btn--danger" @click="removeAccount">Hesabı sil</button>
        </div>
      </section>
    </div>
  </div>
</template>
