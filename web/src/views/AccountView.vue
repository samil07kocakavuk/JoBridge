<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { deleteAccount } from '../api';
import { useAuthStore } from '../stores/auth';
import { useTheme } from '../composables/useTheme';
import PageHeader from '../components/PageHeader.vue';
import EmailVerificationCard from '../components/EmailVerificationCard.vue';

const auth = useAuthStore();
const router = useRouter();
const { theme, setTheme } = useTheme();

const roleLabel = computed(() =>
  auth.isAdmin ? 'Admin' : auth.isEmployer ? 'İşveren' : 'Aday'
);

async function removeAccount() {
  try {
    const { value } = await ElMessageBox.prompt(
      'Hesabını ve tüm kayıtlarını kalıcı olarak silmek için şifreni gir.',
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
      eyebrow="Hesap & Tercihler"
      title="Ayarlar"
      lead="Oturum bilgilerinizi, görünüm temanızı ve hesap güvenliğinizi yönetin."
    />
    <div class="stack">
      <section class="panel">
        <div class="panel__head">
          <h2 class="panel__title">Hesap Bilgileri</h2>
        </div>
        <div class="panel__body">
          <dl class="meta-list">
            <div class="meta-list__row"><dt>Ad Soyad</dt><dd>{{ auth.user?.name || '—' }}</dd></div>
            <div class="meta-list__row"><dt>E-posta</dt><dd>{{ auth.user?.email || '—' }}</dd></div>
            <div class="meta-list__row"><dt>Rol</dt><dd>{{ roleLabel }}</dd></div>
          </dl>
        </div>
      </section>

      <section class="panel">
        <div class="panel__head">
          <h2 class="panel__title">Görünüm</h2>
        </div>
        <div class="panel__body" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px">
          <div>
            <strong>Arayüz Teması</strong>
            <p class="form-note">Açık ve koyu mod tercihini cihazınıza kaydeder.</p>
          </div>
          <div class="mode" role="radiogroup" aria-label="Tema seçimi">
            <button type="button" :class="{ 'is-active': theme === 'light' }" @click="setTheme('light')">
              Açık
            </button>
            <button type="button" :class="{ 'is-active': theme === 'dark' }" @click="setTheme('dark')">
              Koyu
            </button>
          </div>
        </div>
      </section>

      <EmailVerificationCard />

      <section v-if="!auth.isAdmin" class="panel">
        <div class="panel__head">
          <h2 class="panel__title">Tehlikeli Bölge</h2>
        </div>
        <div class="panel__body" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px">
          <p class="muted small">Hesabınız ve ilişkili tüm başvuru/ilan kayıtlarınız kalıcı olarak silinir.</p>
          <button type="button" class="btn btn--danger" @click="removeAccount">Hesabı sil</button>
        </div>
      </section>
    </div>
  </div>
</template>
