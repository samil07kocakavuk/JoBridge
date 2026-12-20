<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { deleteAccount } from '../api';
import { useAuthStore } from '../stores/auth';
import { useTheme } from '../composables/useTheme';
import { useLocale } from '../composables/useLocale';
import PageHeader from '../components/PageHeader.vue';
import EmailVerificationCard from '../components/EmailVerificationCard.vue';
import CompanyProfileCard from '../components/CompanyProfileCard.vue';

const auth = useAuthStore();
const router = useRouter();
const { theme, setTheme } = useTheme();
const { locale, setLocale, t } = useLocale();

const roleLabel = computed(() =>
  auth.isAdmin ? t('role.admin') : auth.isEmployer ? t('role.employer') : t('role.candidate')
);
const isGoogleAccount = computed(() => auth.user?.authProvider === 'google');

async function removeAccount() {
  try {
    const googleAccount = isGoogleAccount.value;
    const { value } = await ElMessageBox.prompt(
      googleAccount ? t('account.deleteGooglePrompt') : t('account.deletePrompt'),
      t('account.delete'),
      {
        inputType: googleAccount ? 'text' : 'password',
        inputPlaceholder: googleAccount ? auth.user?.email : '',
        confirmButtonText: t('account.deleteConfirm'),
        cancelButtonText: t('account.cancel'),
        type: 'warning'
      }
    );
    await deleteAccount(googleAccount ? { confirmEmail: value } : { password: value });
    auth.logout();
    ElMessage.success(t('account.deleted'));
    router.push({ name: 'login' });
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(error.message);
  }
}
</script>

<template>
  <div class="page page--form">
    <PageHeader
      :title="t('account.title')"
      :lead="t('account.lead')"
    />
    <div class="stack">
      <section class="panel">
        <div class="panel__head">
          <h2 class="panel__title">{{ t('account.info') }}</h2>
        </div>
        <div class="panel__body">
          <dl class="meta-list">
            <div class="meta-list__row"><dt>{{ t('account.fullName') }}</dt><dd>{{ auth.user?.name || '—' }}</dd></div>
            <div class="meta-list__row"><dt>{{ t('account.email') }}</dt><dd>{{ auth.user?.email || '—' }}</dd></div>
            <div class="meta-list__row"><dt>{{ t('account.role') }}</dt><dd>{{ roleLabel }}</dd></div>
          </dl>
        </div>
      </section>

      <section class="panel">
        <div class="panel__head">
          <h2 class="panel__title">{{ t('account.appearance') }}</h2>
        </div>
        <div class="panel__body" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px">
          <div>
            <strong>{{ t('account.theme') }}</strong>
            <p class="form-note">{{ t('account.themeNote') }}</p>
          </div>
          <div class="mode" role="radiogroup" aria-label="Theme">
            <button type="button" :class="{ 'is-active': theme === 'light' }" @click="setTheme('light')">
              {{ t('account.light') }}
            </button>
            <button type="button" :class="{ 'is-active': theme === 'dark' }" @click="setTheme('dark')">
              {{ t('account.dark') }}
            </button>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel__head">
          <h2 class="panel__title">{{ t('account.language') }}</h2>
        </div>
        <div class="panel__body" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px">
          <div>
            <strong>{{ t('account.language') }}</strong>
            <p class="form-note">{{ t('account.languageNote') }}</p>
          </div>
          <div class="mode" role="radiogroup" aria-label="Language">
            <button type="button" :class="{ 'is-active': locale === 'tr' }" @click="setLocale('tr')">
              Türkçe
            </button>
            <button type="button" :class="{ 'is-active': locale === 'en' }" @click="setLocale('en')">
              English
            </button>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel__head">
          <h2 class="panel__title">{{ t('account.language') }}</h2>
        </div>
        <div class="panel__body" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px">
          <div>
            <strong>{{ t('account.language') }}</strong>
            <p class="form-note">{{ t('account.languageNote') }}</p>
          </div>
          <div class="mode" role="radiogroup" aria-label="Language">
            <button type="button" :class="{ 'is-active': locale === 'tr' }" @click="setLocale('tr')">
              Türkçe
            </button>
            <button type="button" :class="{ 'is-active': locale === 'en' }" @click="setLocale('en')">
              English
            </button>
          </div>
        </div>
      </section>

      <CompanyProfileCard v-if="auth.isEmployer" />

      <EmailVerificationCard />

      <section v-if="!auth.isAdmin" class="panel">
        <div class="panel__head">
          <h2 class="panel__title">{{ t('account.dangerZone') }}</h2>
        </div>
        <div class="panel__body" style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px">
          <p class="muted small">{{ t('account.deleteNote') }}</p>
          <button type="button" class="btn btn--danger" @click="removeAccount">{{ t('account.delete') }}</button>
        </div>
      </section>
    </div>
  </div>
</template>
