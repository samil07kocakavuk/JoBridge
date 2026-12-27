<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { getGoogleAuthUrl } from '../api';
import { useAuthStore } from '../stores/auth';
import { useLocale } from '../composables/useLocale';
import { initGoogleOneTap, storeHintFromCredential, useGoogleHint } from '../composables/useGoogleHint';

const { t } = useLocale();

const props = defineProps({
  role: { type: String, default: 'candidate' },
  redirect: { type: String, default: '' },
  variant: { type: String, default: 'default' },
  disabled: { type: Boolean, default: false },
  enableOneTap: { type: Boolean, default: true },
  allowWhenAuthenticated: { type: Boolean, default: false },
  preferAccountPicker: { type: Boolean, default: false },
  customConnect: { type: Boolean, default: false },
  connecting: { type: Boolean, default: false },
  connectVerb: { type: String, default: '' },
  defaultLabel: { type: String, default: '' },
  switchLabel: { type: String, default: '' }
});

const emit = defineEmits(['error', 'loading', 'connect']);

const router = useRouter();
const auth = useAuthStore();
const { googleHint } = useGoogleHint();

const busy = ref(false);
const avatarFailed = ref(false);
const isBusy = computed(() => busy.value || props.connecting);

const resolvedDefaultLabel = computed(() => props.defaultLabel || t('google.continue'));
const resolvedSwitchLabel = computed(() => props.switchLabel || t('google.useAnother'));

const hasHint = computed(() => !props.preferAccountPicker && Boolean(googleHint.value?.email));
const displayLabel = computed(() => {
  const first = googleHint.value?.firstName || googleHint.value?.name || '';
  return first ? t('google.continueAs', { name: first }) : resolvedDefaultLabel.value;
});
const avatarInitial = computed(() => {
  const source = googleHint.value?.firstName || googleHint.value?.name || googleHint.value?.email || 'G';
  return source.slice(0, 1).toUpperCase();
});

function navigateAfterAuth() {
  if (props.redirect) {
    router.push(props.redirect);
    return;
  }
  const targetRole = auth.user?.role;
  router.push(
    targetRole === 'admin'
      ? { name: 'admin' }
      : targetRole === 'employer'
        ? { name: 'employer-home' }
        : { name: 'candidate-home' }
  );
}

async function handleGisCredential(credential) {
  if (props.customConnect) {
    const hint = storeHintFromCredential(credential);
    if (hint?.email) {
      emit('connect', { useHint: true, email: hint.email, hint });
    }
    return;
  }
  if (busy.value || (auth.isAuthenticated && !props.allowWhenAuthenticated)) return;
  busy.value = true;
  emit('loading', true);
  try {
    await auth.completeGoogleTokenLogin({
      credential,
      role: props.role === 'employer' ? 'employer' : 'candidate'
    });
    ElMessage.success('Google ile giriş yapıldı');
    navigateAfterAuth();
  } catch (error) {
    const msg = error?.message || 'Google ile giriş tamamlanamadı';
    emit('error', msg);
    ElMessage.error(msg);
  } finally {
    busy.value = false;
    emit('loading', false);
  }
}

async function startGoogleOAuth({ useHint = true } = {}) {
  if (isBusy.value || props.disabled) return;
  if (props.customConnect) {
    emit('connect', {
      useHint,
      email: useHint && googleHint.value?.email ? googleHint.value.email : '',
      hint: useHint ? googleHint.value : null
    });
    return;
  }
  busy.value = true;
  emit('loading', true);
  emit('error', '');
  try {
    const result = await getGoogleAuthUrl({
      role: props.role === 'employer' ? 'employer' : 'candidate',
      redirect: props.redirect,
      loginHint: !props.preferAccountPicker && useHint && googleHint.value?.email ? googleHint.value.email : ''
    });
    window.location.href = result.url;
  } catch (error) {
    const msg = error?.message || 'Google bağlantısı başlatılamadı';
    emit('error', msg);
    ElMessage.error(msg);
    busy.value = false;
    emit('loading', false);
  }
}

onMounted(() => {
  if (props.enableOneTap && (!auth.isAuthenticated || props.customConnect)) {
    void initGoogleOneTap({
      prompt: true,
      onCredential: handleGisCredential
    });
  }
});
</script>

<template>
  <div class="google-auth-wrap" :class="{ 'google-auth-wrap--hero': variant === 'hero' }">
    <button
      type="button"
      class="google-auth-btn"
      :class="[
        variant === 'hero' ? 'google-auth-btn--hero' : 'btn btn--block login__google',
        { 'is-personalized': hasHint }
      ]"
      :disabled="isBusy || disabled"
      @click="startGoogleOAuth({ useHint: true })"
    >
      <template v-if="hasHint">
        <span class="google-auth-btn__avatar" aria-hidden="true">
          <img
            v-if="googleHint.picture && !avatarFailed"
            :src="googleHint.picture"
            alt=""
            referrerpolicy="no-referrer"
            @error="avatarFailed = true"
          />
          <span v-else class="google-auth-btn__initial">{{ avatarInitial }}</span>
        </span>
        <span class="google-auth-btn__meta">
          <span class="google-auth-btn__name">{{ isBusy ? 'Bağlanıyor…' : displayLabel }}</span>
          <span class="google-auth-btn__email">{{ googleHint.email }}</span>
        </span>
        <svg class="google-auth-btn__mark" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.58-5.15 3.58-8.84z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.87-3.01c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.11A12 12 0 0 0 12 24z" />
          <path fill="#FBBC05" d="M5.27 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.27V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4-3.11z" />
          <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4 3.11c.95-2.85 3.6-4.96 6.73-4.96z" />
        </svg>
      </template>

      <template v-else>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.58-5.15 3.58-8.84z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.87-3.01c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.11A12 12 0 0 0 12 24z" />
          <path fill="#FBBC05" d="M5.27 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.27V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4-3.11z" />
          <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4 3.11c.95-2.85 3.6-4.96 6.73-4.96z" />
        </svg>
        <span>{{ isBusy ? '…' : resolvedDefaultLabel }}</span>
      </template>
    </button>

    <button
      v-if="hasHint"
      type="button"
      class="google-auth-switch"
      :disabled="isBusy || disabled"
      @click="startGoogleOAuth({ useHint: false })"
    >
      {{ resolvedSwitchLabel }}
    </button>
  </div>
</template>

<style scoped>
.google-auth-wrap {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  width: 100%;
}

.google-auth-wrap--hero {
  width: auto;
  align-items: center;
}

.google-auth-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.google-auth-btn.is-personalized {
  justify-content: flex-start;
  text-align: left;
  min-height: 48px;
  padding: 6px 14px 6px 10px;
  gap: 10px;
}

.google-auth-btn--hero {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 11px 22px;
  min-height: 48px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--line-strong);
  background: var(--surface-elevated);
  color: var(--ink);
  font-size: 0.92rem;
  font-weight: 600;
  cursor: pointer;
  box-shadow: var(--shadow-md);
  transition: background 200ms var(--ease), border-color 200ms var(--ease), transform 140ms var(--ease), box-shadow 200ms var(--ease);
}

.google-auth-btn--hero.is-personalized {
  min-width: 268px;
  padding: 6px 16px 6px 8px;
}

.google-auth-btn--hero:hover:not(:disabled) {
  background: var(--surface-2);
}

.google-auth-btn--hero:active:not(:disabled) {
  transform: scale(0.98);
}

.google-auth-btn__avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  overflow: hidden;
  flex-shrink: 0;
  background: var(--accent-soft);
  border: 1px solid rgba(148, 163, 184, 0.35);
  display: inline-grid;
  place-items: center;
}

.google-auth-btn__avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.google-auth-btn__initial {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--accent);
}

.google-auth-btn__meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
  line-height: 1.2;
}

.google-auth-btn__name {
  font-size: 0.86rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.google-auth-btn__email {
  margin-top: 2px;
  font-size: 0.74rem;
  font-weight: 500;
  opacity: 0.72;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.google-auth-btn__mark {
  flex-shrink: 0;
  margin-left: auto;
}

.google-auth-switch {
  align-self: center;
  padding: 2px 6px;
  border: 0;
  background: transparent;
  font-size: 0.76rem;
  font-weight: 500;
  color: var(--muted);
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 2px;
  cursor: pointer;
  transition: color 160ms var(--ease), text-decoration-color 180ms var(--ease);
}

.google-auth-switch:hover:not(:disabled) {
  color: var(--accent);
  text-decoration-color: currentColor;
}

.google-auth-wrap--hero .google-auth-switch {
  color: var(--hero-ink-muted);
}

.google-auth-wrap--hero .google-auth-switch:hover:not(:disabled) {
  color: var(--hero-ink);
}
</style>
