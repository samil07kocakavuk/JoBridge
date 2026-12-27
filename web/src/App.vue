<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import tr from 'element-plus/es/locale/lang/tr';
import en from 'element-plus/es/locale/lang/en';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import hi from 'element-plus/es/locale/lang/hi';
import es from 'element-plus/es/locale/lang/es';
import fr from 'element-plus/es/locale/lang/fr';
import { useAuthStore } from './stores/auth';
import { shouldAllowAuthenticatedLoginRoute } from './router/loginGuard';
import { TOKEN_KEY, USER_KEY } from './api/client';
import {
  getMyCompany,
  getProfile,
  getUnreadNotificationCount,
  updateProfile
} from './api';
import { useLocale } from './composables/useLocale';
import { useTheme } from './composables/useTheme';
import { syncGoogleHintFromSession } from './composables/useGoogleHint';
import {
  dismissEmailVerifyPrompt,
  initEmailVerifyPromptListener
} from './composables/useEmailVerifyPrompt';
import { startRealtime, stopRealtime, subscribeRealtime } from './realtime';
import AssistantWidget from './components/AssistantWidget.vue';
import BrandLogo from './components/BrandLogo.vue';
import EmailVerificationModal from './components/EmailVerificationModal.vue';
import ApplyPrivacyModal from './components/ApplyPrivacyModal.vue';
import NotificationsPopover from './components/NotificationsPopover.vue';
import { getAvatarStyle, getInitials } from './utils/avatar';

const SIDEBAR_STORAGE_KEY = 'jobridge-sidebar-collapsed';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { locale, t } = useLocale();
const { theme, setTheme } = useTheme();
const elementLocales = { tr, en, zh: zhCn, hi, es, fr };
const elementLocale = computed(() => elementLocales[locale.value] || tr);
const navOpen = ref(false);
const loggingOut = ref(false);
const sidebarCollapsed = ref(false);
const isSeekingJob = ref(true);
const seekingSaving = ref(false);
const userMenuOpen = ref(false);
const notificationsOpen = ref(false);
const userMenuRef = ref(null);
const notificationsMenuRef = ref(null);
const islandRef = ref(null);
const navLinkRefs = ref([]);
const navIndicatorStyle = ref({ transform: 'translateY(0px)', height: '40px', opacity: '0' });
const profilePhotoUrl = ref('');
const avatarBroken = ref(false);
const unreadNotifications = ref(0);
const sessionWarning = ref('');
const retryingSession = ref(false);
let unreadTimer = null;
let navIndicatorTimer = null;
let offRealtime = null;

async function toggleSeekingJob() {
  if (!auth.isCandidate || seekingSaving.value) return;
  const previous = isSeekingJob.value;
  const next = !previous;
  isSeekingJob.value = next;
  seekingSaving.value = true;
  try {
    const profile = await updateProfile({ isSeeking: next });
    isSeekingJob.value = profile?.isSeeking !== false;
  } catch (error) {
    isSeekingJob.value = previous;
    ElMessage.error(error?.message || t('user.seeking'));
  } finally {
    seekingSaving.value = false;
  }
}

try {
  sidebarCollapsed.value = window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === '1';
} catch {
  sidebarCollapsed.value = false;
}

function toggleSidebarCollapse() {
  sidebarCollapsed.value = !sidebarCollapsed.value;
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, sidebarCollapsed.value ? '1' : '0');
  } catch {
    // Ignore private-browsing storage restrictions.
  }
}

const employerCompanyName = ref('');

const displayName = computed(() =>
  auth.user?.name?.trim() ||
  auth.user?.email ||
  'Kullanıcı'
);

const avatarRingTone = computed(() => {
  if (auth.isEmployer) return 'user-avatar-ring--employer';
  if (auth.isAdmin) return 'user-avatar-ring--admin';
  return isSeekingJob.value ? 'user-avatar-ring--seeking' : 'user-avatar-ring--passive';
});

const userInitials = computed(() => getInitials(displayName.value, 'K'));
const userAvatarStyle = computed(() => (auth.isCandidate ? getAvatarStyle(displayName.value) : null));

const profileRoute = computed(() =>
  auth.isCandidate ? '/profile' : auth.isEmployer ? '/employer/profile' : '/account'
);

const navItems = computed(() => {
  const items = [];
  if (!auth.isAdmin) {
    items.push({
      to: auth.isEmployer ? '/employer' : '/candidate',
      icon: 'home',
      label: t('nav.home'),
      names: ['candidate-home', 'employer-home', 'home']
    });
  }
  if (auth.isEmployer) {
    items.push({
      to: '/employer/jobs',
      icon: 'briefcase',
      label: t('nav.myJobs'),
      names: [
        'employer-jobs',
        'employer-job-detail',
        'job-new',
        'job-edit',
        'job-applicants',
        'research',
        'research-detail'
      ]
    });
  } else {
    items.push({
      to: '/jobs',
      icon: 'briefcase',
      label: t('nav.jobs'),
      names: [
        'jobs',
        'job-detail',
        'job-gap',
        'research',
        'research-detail',
        'research-applications',
        'research-profile'
      ]
    });
    if (auth.isCandidate && auth.isAcademic) {
      items.push({
        to: '/research/new',
        icon: 'plus',
        label: 'Akademik İlan Aç',
        names: ['research-new', 'research-edit']
      });
    }
  }

  if (auth.isCandidate) {
    items.push(
      { to: '/applications', icon: 'layers', label: t('nav.applications'), names: ['applications', 'technical-test'] },
      { to: '/messages', icon: 'message', label: t('nav.messages'), names: ['messages'] }
    );
  }

  if (auth.isEmployer) {
    items.push(
      { to: '/employer/applications', icon: 'layers', label: t('nav.applications'), names: ['employer-applications', 'applicant-detail'] },
      { to: '/messages', icon: 'message', label: t('nav.messages'), names: ['messages'] },
      { to: '/meet', icon: 'video', label: t('nav.meet'), names: ['meet'] }
    );
  }

  if (auth.isAdmin) {
    items.push(
      { to: '/admin', icon: 'shield', label: t('nav.admin'), names: ['admin'] },
      { to: '/meet', icon: 'video', label: t('nav.meet'), names: ['meet'] }
    );
  }

  return items;
});

function isActive(item) {
  return item.names.includes(route.name);
}

let navIndicatorSeq = 0;

async function updateNavIndicator() {
  const seq = ++navIndicatorSeq;
  await nextTick();
  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    await new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
  }
  if (seq !== navIndicatorSeq) return;
  const activeIndex = navItems.value.findIndex((item) => isActive(item));
  if (activeIndex < 0) {
    navIndicatorStyle.value = { ...navIndicatorStyle.value, opacity: '0' };
    return;
  }
  const rawEl = navLinkRefs.value[activeIndex];
  const el = rawEl?.$el ?? rawEl;
  if (!el || typeof el.offsetTop !== 'number') {
    navIndicatorStyle.value = { ...navIndicatorStyle.value, opacity: '0' };
    return;
  }
  navIndicatorStyle.value = {
    transform: `translateY(${el.offsetTop}px)`,
    height: `${el.offsetHeight || 40}px`,
    opacity: '1'
  };
}

async function refreshProfileAvatar() {
  if (!auth.isAuthenticated) {
    profilePhotoUrl.value = '';
    avatarBroken.value = false;
    employerCompanyName.value = '';
    isSeekingJob.value = true;
    return;
  }
  if (auth.isEmployer) {
    try {
      const company = await getMyCompany();
      profilePhotoUrl.value = company?.logoUrl || '';
      avatarBroken.value = false;
      employerCompanyName.value = company?.name || '';
      auth.setCurrentAccountPhoto(profilePhotoUrl.value);
      syncGoogleHintFromSession(auth.user, profilePhotoUrl.value);
    } catch {
      profilePhotoUrl.value = '';
      avatarBroken.value = false;
      employerCompanyName.value = '';
    }
    return;
  }
  if (!auth.isCandidate) {
    profilePhotoUrl.value = '';
    avatarBroken.value = false;
    employerCompanyName.value = '';
    isSeekingJob.value = true;
    return;
  }
  try {
    const profile = await getProfile();
    profilePhotoUrl.value = profile?.photoUrl || '';
    avatarBroken.value = false;
    isSeekingJob.value = profile?.isSeeking !== false;
    auth.setCurrentAccountPhoto(profilePhotoUrl.value);
    syncGoogleHintFromSession(auth.user, profilePhotoUrl.value);
  } catch {
    profilePhotoUrl.value = '';
    avatarBroken.value = false;
    isSeekingJob.value = true;
  }
}

function handleProfileUpdated(event) {
  const detail = event?.detail;
  if (!detail) return;
  profilePhotoUrl.value = detail.photoUrl || detail.logoUrl || '';
  avatarBroken.value = false;
  auth.setCurrentAccountPhoto(profilePhotoUrl.value);
  syncGoogleHintFromSession(auth.user, profilePhotoUrl.value);
  if (auth.isEmployer && detail.name !== undefined) {
    employerCompanyName.value = detail.name || '';
  }
  if (typeof detail.isSeeking === 'boolean') {
    isSeekingJob.value = detail.isSeeking;
  }
}

async function refreshUnread() {
  if (!auth.isAuthenticated) {
    unreadNotifications.value = 0;
    return;
  }
  try {
    const result = await getUnreadNotificationCount();
    unreadNotifications.value = result.count ?? 0;
  } catch {
    // Notification badge is best-effort.
  }
}

function goFromUserMenu(path) {
  userMenuOpen.value = false;
  navOpen.value = false;
  router.push(path);
}

function toggleUserMenu() {
  userMenuOpen.value = !userMenuOpen.value;
  if (userMenuOpen.value) {
    notificationsOpen.value = false;
  } else {
    accountsExpanded.value = false;
  }
}

function toggleNotifications() {
  notificationsOpen.value = !notificationsOpen.value;
  if (notificationsOpen.value) userMenuOpen.value = false;
}

const switching = ref(false);
const accountsExpanded = ref(false);
const brokenAccountAvatars = ref({});
const otherSavedAccounts = computed(() =>
  auth.savedAccounts.filter((acc) => acc.id !== auth.user?.id)
);
const primaryOtherAccount = computed(() => otherSavedAccounts.value[0] || null);
const extraSavedAccounts = computed(() => otherSavedAccounts.value.slice(1));

function accountInitial(acc) {
  return String(acc?.name || acc?.email || '?').trim().slice(0, 1).toUpperCase();
}

function markAccountAvatarBroken(id) {
  brokenAccountAvatars.value = { ...brokenAccountAvatars.value, [id]: true };
}

async function switchSavedAccount(account) {
  if (!account || switching.value || account.id === auth.user?.id) return;
  switching.value = true;
  try {
    const res = await auth.switchAccount(account.id);
    userMenuOpen.value = false;
    if (res.ok) {
      const targetPath =
        res.user?.role === 'admin'
          ? '/admin'
          : res.user?.role === 'employer'
            ? '/employer'
            : '/candidate';
      window.location.assign(targetPath);
      return;
    }
    if (res.expired) {
      ElMessage.warning(`${account.email} oturumunun süresi dolmuş; tekrar giriş yapabilirsin.`);
      router.push({ name: 'login', query: { mode: 'add', email: account.email } });
    } else {
      ElMessage.error('Hesap değiştirilemedi.');
    }
  } finally {
    switching.value = false;
  }
}

function goAddAccount() {
  userMenuOpen.value = false;
  router.push({ name: 'login', query: { mode: 'add' } });
}

async function logout() {
  loggingOut.value = true;
  userMenuOpen.value = false;
  notificationsOpen.value = false;
  sessionWarning.value = '';
  dismissEmailVerifyPrompt();
  stopRealtime();
  auth.logout();
  ElMessage.closeAll();
  try {
    await router.replace({ name: 'login' });
  } catch {
    // Fallback below if navigation is aborted
  } finally {
    loggingOut.value = false;
  }
  if (route.name !== 'login') {
    window.location.replace('/login');
  }
}

function handleUnauthorized() {
  userMenuOpen.value = false;
  notificationsOpen.value = false;
  sessionWarning.value = '';
  dismissEmailVerifyPrompt();
  stopRealtime();
  auth.logout();
  ElMessage.closeAll();
  if (route.name !== 'login') {
    router.replace({ name: 'login', query: { redirect: route.fullPath } });
  }
}

async function verifySession() {
  if (!auth.token) {
    sessionWarning.value = '';
    return;
  }
  retryingSession.value = true;
  try {
    await auth.refreshMe();
    sessionWarning.value = '';
    if (!auth.token) return;
    await refreshProfileAvatar();
  } catch (error) {
    if (!auth.token) return;
    if (error?.status === 401 || error?.code === 'ACCOUNT_DISABLED') {
      sessionWarning.value = '';
      stopRealtime();
      auth.logout();
      ElMessage.closeAll();
      if (route.name !== 'login') {
        router.replace({ name: 'login', query: { redirect: route.fullPath } });
      }
      return;
    }
    sessionWarning.value = error?.status >= 500
      ? `Sunucu geçici olarak yanıt veremiyor (${error.status}). Oturumunuz korunuyor.`
      : 'Sunucu bağlantısı kurulamadı. İnternet bağlantınızı kontrol edip tekrar deneyebilirsiniz.';
  } finally {
    retryingSession.value = false;
  }
}

function handleDocumentClick(event) {
  if (userMenuOpen.value && userMenuRef.value && !userMenuRef.value.contains(event.target)) {
    userMenuOpen.value = false;
  }
  if (
    notificationsOpen.value &&
    notificationsMenuRef.value &&
    !notificationsMenuRef.value.contains(event.target)
  ) {
    notificationsOpen.value = false;
  }
}

function handleKeydown(event) {
  if (event.key !== 'Escape') return;
  if (userMenuOpen.value) userMenuOpen.value = false;
  if (notificationsOpen.value) notificationsOpen.value = false;
}

function redirectForCurrentRole() {
  if (auth.isAdmin) return router.replace({ name: 'admin' });
  if (auth.isEmployer) return router.replace({ name: 'employer-home' });
  if (auth.isCandidate) return router.replace({ name: 'candidate-home' });
  return router.replace({ name: 'login' });
}

async function handleStorageChange(event) {
  if (event.key !== TOKEN_KEY && event.key !== USER_KEY && event.key !== null) return;
  const result = await auth.syncFromStorage();
  if (!result.changed) return;

  userMenuOpen.value = false;
  notificationsOpen.value = false;
  ElMessage.closeAll();

  if (!result.authenticated) {
    stopRealtime();
    profilePhotoUrl.value = '';
    employerCompanyName.value = '';
    unreadNotifications.value = 0;
    if (route.meta.requiresAuth) {
      router.replace({ name: 'login' });
    }
    return;
  }

  stopRealtime();
  startRealtime();
  await Promise.all([refreshUnread(), refreshProfileAvatar()]);

  const meta = route.meta || {};
  const roleMismatch =
    (meta.candidate && !auth.isCandidate) ||
    (meta.employer && !auth.isEmployer) ||
    (meta.admin && !auth.isAdmin) ||
    (meta.employerOrAdmin && !(auth.isEmployer || auth.isAdmin));

  if (result.roleChanged || roleMismatch) {
    redirectForCurrentRole();
  }
}

watch(
  () => route.fullPath,
  (nextFull, prevFull) => {
    navOpen.value = false;
    userMenuOpen.value = false;
    notificationsOpen.value = false;
    const nextPath = String(nextFull || '').split('?')[0];
    const prevPath = String(prevFull || '').split('?')[0];
    if (nextPath !== prevPath && islandRef.value) {
      islandRef.value.scrollTop = 0;
    }
    void updateNavIndicator();
  }
);

watch(
  () => [auth.user?.id, navItems.value.length],
  () => {
    navLinkRefs.value = [];
    void updateNavIndicator();
  }
);

watch(
  () => [sidebarCollapsed.value, navOpen.value, locale.value],
  () => {
    void updateNavIndicator();
    if (navIndicatorTimer) window.clearTimeout(navIndicatorTimer);
    navIndicatorTimer = window.setTimeout(() => {
      navIndicatorTimer = null;
      void updateNavIndicator();
    }, 220);
  }
);

onMounted(async () => {
  initEmailVerifyPromptListener();
  void updateNavIndicator();
  window.addEventListener('auth:unauthorized', handleUnauthorized);
  window.addEventListener('notifications:refresh', refreshUnread);
  window.addEventListener('profile:updated', handleProfileUpdated);
  window.addEventListener('storage', handleStorageChange);
  window.addEventListener('resize', updateNavIndicator);
  document.addEventListener('mousedown', handleDocumentClick);
  window.addEventListener('keydown', handleKeydown);
  offRealtime = subscribeRealtime(({ event }) => {
    if (event === 'notification.created') void refreshUnread();
  });
  if (auth.isAuthenticated) startRealtime();
  await Promise.all([refreshUnread(), refreshProfileAvatar()]);
  unreadTimer = window.setInterval(refreshUnread, 30000);
  if (typeof window === 'undefined' || !window.location.hash.includes('google_token=')) {
    await verifySession();
  }
});

watch(
  () => [auth.isAuthenticated, auth.user?.id, auth.user?.role],
  ([authenticated]) => {
    if (authenticated) {
      startRealtime();
      void refreshProfileAvatar();
      void updateNavIndicator();
    } else {
      sessionWarning.value = '';
      dismissEmailVerifyPrompt();
      stopRealtime();
      profilePhotoUrl.value = '';
      avatarBroken.value = false;
      isSeekingJob.value = true;
    }
    void refreshUnread();
  }
);

onBeforeUnmount(() => {
  window.removeEventListener('auth:unauthorized', handleUnauthorized);
  window.removeEventListener('notifications:refresh', refreshUnread);
  window.removeEventListener('profile:updated', handleProfileUpdated);
  window.removeEventListener('storage', handleStorageChange);
  window.removeEventListener('resize', updateNavIndicator);
  document.removeEventListener('mousedown', handleDocumentClick);
  window.removeEventListener('keydown', handleKeydown);
  if (offRealtime) offRealtime();
  stopRealtime();
  if (unreadTimer) window.clearInterval(unreadTimer);
  if (navIndicatorTimer) window.clearTimeout(navIndicatorTimer);
});
</script>

<template>
  <el-config-provider :locale="elementLocale">
    <div v-if="!auth.isAuthenticated || shouldAllowAuthenticatedLoginRoute(route)" class="public">
      <router-view v-if="(!route.meta.requiresAuth || route.name === 'login') && !loggingOut" v-slot="{ Component, route: viewRoute }">
        <Transition name="page-fade" mode="out-in">
          <component :is="Component" :key="viewRoute.matched[0]?.path || viewRoute.path" />
        </Transition>
      </router-view>
    </div>

    <div v-else class="app-shell" :class="{ 'is-collapsed': sidebarCollapsed }">
      <header class="topbar">
        <div class="topbar__left">
          <button type="button" class="nav-toggle" :aria-label="t('menu.open')" @click="navOpen = true">
            <span></span>
          </button>
          <button
            type="button"
            class="sidebar__collapse-btn"
            :aria-label="sidebarCollapsed ? t('sidebar.expand') : t('sidebar.collapse')"
            :title="sidebarCollapsed ? t('sidebar.expandShort') : t('sidebar.collapseShort')"
            @click="toggleSidebarCollapse"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <path d="M9 3v18" />
              <path v-if="sidebarCollapsed" d="m13 9 3 3-3 3" />
              <path v-else d="m16 9-3 3 3 3" />
            </svg>
          </button>
          <BrandLogo class="topbar__brand" subtitle="" />
        </div>

        <div class="topbar__right">
          <div ref="notificationsMenuRef" class="topbar__notifications">
            <button
              type="button"
              class="topbar__bell"
              :class="{ 'is-open': notificationsOpen }"
              :aria-expanded="notificationsOpen"
              aria-haspopup="dialog"
              :aria-label="t('notifications.title')"
              :title="t('notifications.title')"
              @click="toggleNotifications"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              <span v-if="unreadNotifications" class="topbar__badge">{{ unreadNotifications }}</span>
            </button>
            <Transition name="notifications-popover">
              <NotificationsPopover v-if="notificationsOpen" @close="notificationsOpen = false" />
            </Transition>
          </div>
        </div>
      </header>

      <aside class="sidebar" :class="{ 'is-open': navOpen, 'is-collapsed': sidebarCollapsed }">
        <div class="sidebar__mobile-head">
          <BrandLogo subtitle="" />
          <button type="button" class="sidebar__close" :aria-label="t('menu.close')" @click="navOpen = false">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <div class="sidebar__section">
          <nav v-sliding-menu="{ selector: '.sidebar__link', activeSelector: '.is-active', radius: '12px' }" class="sidebar__nav" :aria-label="t('menu.main')">
            <span class="sidebar__nav-indicator" :style="navIndicatorStyle" aria-hidden="true"></span>
            <router-link
              v-for="(item, index) in navItems"
              :key="item.to"
              :ref="(el) => { if (el) navLinkRefs[index] = el; }"
              :to="item.to"
              class="sidebar__link"
              :class="{ 'is-active': isActive(item) }"
              :aria-current="isActive(item) ? 'page' : undefined"
              :title="sidebarCollapsed ? item.label : undefined"
            >
              <svg v-if="item.icon === 'home'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="icon-fill" d="M3 10.5 12 3l9 7.5" /><path class="icon-fill" d="M5 9.5V20h14V9.5" /></svg>
              <svg v-else-if="item.icon === 'briefcase'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect class="icon-fill" x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
              <svg v-else-if="item.icon === 'file'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="icon-fill" d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path class="icon-fold" d="M14 2v6h6" /></svg>
              <svg v-else-if="item.icon === 'layers'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="icon-fill" d="m12 2 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5" /><path d="m3 17 9 5 9-5" /></svg>
              <svg v-else-if="item.icon === 'message'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="icon-fill" d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
              <svg v-else-if="item.icon === 'chart'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18" /><rect class="icon-fill" x="7" y="13" width="3" height="5" rx="1" /><rect class="icon-fill" x="12" y="8" width="3" height="10" rx="1" /><rect class="icon-fill" x="17" y="4" width="3" height="14" rx="1" /></svg>
              <svg v-else-if="item.icon === 'video'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect class="icon-fill" x="2" y="6" width="14" height="12" rx="2" /><path class="icon-fill" d="m16 10 6-3v10l-6-3z" /></svg>
              <svg v-else-if="item.icon === 'shield'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="icon-fill" d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
              <svg v-else-if="item.icon === 'plus'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 8v8" /><path d="M8 12h8" /></svg>
              <span class="sidebar__link-text">{{ item.label }}</span>
            </router-link>
          </nav>
        </div>

        <div ref="userMenuRef" class="sidebar__footer">
          <div :class="{ 'sidebar__collapsed-stack': sidebarCollapsed }">
          <Transition name="user-popover">
            <div v-if="userMenuOpen" v-sliding-menu="{ selector: '.user-popover__status, .user-popover__item', radius: '10px' }" class="user-popover" role="menu" :aria-label="t('menu.user')">
              <template v-if="auth.isCandidate">
                <button
                  type="button"
                  class="user-popover__status"
                  role="menuitemcheckbox"
                  :aria-checked="isSeekingJob"
                  :disabled="seekingSaving"
                  @click="toggleSeekingJob"
                >
                  <span class="user-popover__status-left">
                    <span class="user-popover__dot" :class="{ 'is-on': isSeekingJob }" aria-hidden="true"></span>
                    <span>{{ t('user.seeking') }}</span>
                  </span>
                  <span class="user-popover__switch" :class="{ 'is-on': isSeekingJob }" aria-hidden="true">
                    <span></span>
                  </span>
                </button>
              </template>

              <div class="user-popover__theme-seg" role="radiogroup" :aria-label="t('account.theme')">
                <span
                  class="user-popover__theme-thumb"
                  :class="{ 'is-dark': theme === 'dark' }"
                  aria-hidden="true"
                ></span>
                <button
                  type="button"
                  role="radio"
                  :aria-checked="theme === 'light'"
                  class="user-popover__theme-opt"
                  :class="{ 'is-active': theme === 'light' }"
                  @click="setTheme('light', $event)"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2" />
                    <path d="M12 20v2" />
                    <path d="m4.93 4.93 1.41 1.41" />
                    <path d="m17.66 17.66 1.41 1.41" />
                    <path d="M2 12h2" />
                    <path d="M20 12h2" />
                    <path d="m6.34 17.66-1.41 1.41" />
                    <path d="m19.07 4.93-1.41 1.41" />
                  </svg>
                  <span>{{ t('account.light') }}</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  :aria-checked="theme === 'dark'"
                  class="user-popover__theme-opt"
                  :class="{ 'is-active': theme === 'dark' }"
                  @click="setTheme('dark', $event)"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                  </svg>
                  <span>{{ t('account.dark') }}</span>
                </button>
              </div>
              <div class="user-popover__divider" aria-hidden="true"></div>

              <button type="button" class="user-popover__item" role="menuitem" @click="goFromUserMenu(profileRoute)">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 20c0-3.3 3.6-6 8-6s8 2.7 8 6" />
                </svg>
                <span>{{ t('user.profile') }}</span>
              </button>

              <button type="button" class="user-popover__item" role="menuitem" @click="goFromUserMenu('/account')">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
                <span>{{ t('user.settings') }}</span>
              </button>

              <div class="user-popover__divider" aria-hidden="true"></div>

              <button type="button" class="user-popover__item" role="menuitem" @click="goFromUserMenu('/help')">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                  <path d="M12 17h.01" />
                </svg>
                <span>{{ t('user.help') }}</span>
              </button>

              <button type="button" class="user-popover__item user-popover__item--danger" data-sliding-tone="danger" role="menuitem" @click="logout">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                <span>{{ t('user.signOut') }}</span>
              </button>
            </div>
          </Transition>

          <Transition name="user-popover">
            <div v-if="sidebarCollapsed && userMenuOpen" class="user-popover user-popover--accounts" role="menu" aria-label="Hesaplar">
              <div v-if="primaryOtherAccount" class="user-popover__accounts-sandwich">
                <div
                  class="user-popover__accounts-extra-wrap"
                  :class="{ 'is-open': accountsExpanded }"
                >
                  <div class="user-popover__accounts-extra">
                    <div class="user-popover__accounts-add-row">
                      <button
                        type="button"
                        class="user-popover__add-plus"
                        title="Başka hesap ekle"
                        aria-label="Başka hesap ekle"
                        @click="goAddAccount"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <line x1="12" y1="5" x2="12" y2="19" />
                          <line x1="5" y1="12" x2="19" y2="12" />
                        </svg>
                        <span>Hesap Ekle</span>
                      </button>
                    </div>
                    <button
                      v-for="acc in extraSavedAccounts"
                      :key="acc.id"
                      type="button"
                      class="user-popover__item user-popover__item--account"
                      role="menuitem"
                      :disabled="switching"
                      @click="switchSavedAccount(acc)"
                    >
                      <span class="user-popover__acc-avatar" aria-hidden="true">
                        <img
                          v-if="acc.photoUrl && !brokenAccountAvatars[acc.id]"
                          :src="acc.photoUrl"
                          alt=""
                          referrerpolicy="no-referrer"
                          @error="markAccountAvatarBroken(acc.id)"
                        />
                        <span v-else>{{ accountInitial(acc) }}</span>
                      </span>
                      <span class="user-popover__item-copy">
                        <span class="user-popover__acc-name">{{ acc.name }}</span>
                        <small class="user-popover__item-meta">{{ acc.email }}</small>
                      </span>
                    </button>
                  </div>
                </div>

                <div class="user-popover__account-row">
                  <button
                    type="button"
                    class="user-popover__item user-popover__item--account"
                    role="menuitem"
                    :disabled="switching"
                    @click="switchSavedAccount(primaryOtherAccount)"
                  >
                    <span class="user-popover__acc-avatar" aria-hidden="true">
                      <img
                        v-if="primaryOtherAccount.photoUrl && !brokenAccountAvatars[primaryOtherAccount.id]"
                        :src="primaryOtherAccount.photoUrl"
                        alt=""
                        referrerpolicy="no-referrer"
                        @error="markAccountAvatarBroken(primaryOtherAccount.id)"
                      />
                      <span v-else>{{ accountInitial(primaryOtherAccount) }}</span>
                    </span>
                    <span class="user-popover__item-copy">
                      <span class="user-popover__acc-name">{{ primaryOtherAccount.name }}</span>
                      <small class="user-popover__item-meta">{{ primaryOtherAccount.email }}</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    class="user-popover__acc-arrow"
                    :class="{ 'is-open': accountsExpanded }"
                    :aria-expanded="accountsExpanded"
                    :title="accountsExpanded ? 'Hesapları gizle' : 'Diğer hesaplar ve ekle'"
                    :aria-label="accountsExpanded ? 'Hesapları gizle' : 'Diğer hesaplar ve ekle'"
                    @click.stop="accountsExpanded = !accountsExpanded"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <polyline points="18 15 12 9 6 15" />
                    </svg>
                  </button>
                </div>
              </div>
              <div v-else class="user-popover__accounts-add-row">
                <button
                  type="button"
                  class="user-popover__add-plus"
                  title="Başka hesap ekle"
                  aria-label="Başka hesap ekle"
                  @click="goAddAccount"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <line x1="12" y1="5" x2="12" y2="19" />
                    <line x1="5" y1="12" x2="19" y2="12" />
                  </svg>
                  <span>Hesap Ekle</span>
                </button>
              </div>
            </div>
          </Transition>
          </div>

          <div class="sidebar__user-card" :class="{ 'is-open': userMenuOpen }">
            <div v-if="!sidebarCollapsed" class="sidebar__accounts-drawer" :class="{ 'is-open': userMenuOpen }">
              <div class="sidebar__accounts-drawer-inner">
                <div v-if="primaryOtherAccount" class="user-popover__accounts-sandwich">
                  <div
                    class="user-popover__accounts-extra-wrap"
                    :class="{ 'is-open': accountsExpanded }"
                  >
                    <div class="user-popover__accounts-extra">
                      <div class="user-popover__accounts-add-row">
                        <button
                          type="button"
                          class="user-popover__add-plus"
                          title="Başka hesap ekle"
                          aria-label="Başka hesap ekle"
                          @click="goAddAccount"
                        >
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <line x1="12" y1="5" x2="12" y2="19" />
                            <line x1="5" y1="12" x2="19" y2="12" />
                          </svg>
                          <span>Hesap Ekle</span>
                        </button>
                      </div>
                      <button
                        v-for="acc in extraSavedAccounts"
                        :key="acc.id"
                        type="button"
                        class="user-popover__item user-popover__item--account"
                        role="menuitem"
                        :disabled="switching"
                        @click="switchSavedAccount(acc)"
                      >
                        <span class="user-popover__acc-avatar" aria-hidden="true">
                          <img
                            v-if="acc.photoUrl && !brokenAccountAvatars[acc.id]"
                            :src="acc.photoUrl"
                            alt=""
                            referrerpolicy="no-referrer"
                            @error="markAccountAvatarBroken(acc.id)"
                          />
                          <span v-else>{{ accountInitial(acc) }}</span>
                        </span>
                        <span class="user-popover__item-copy">
                          <span class="user-popover__acc-name">{{ acc.name }}</span>
                          <small class="user-popover__item-meta">{{ acc.email }}</small>
                        </span>
                      </button>
                    </div>
                  </div>

                  <div class="user-popover__account-row">
                    <button
                      type="button"
                      class="user-popover__item user-popover__item--account"
                      role="menuitem"
                      :disabled="switching"
                      @click="switchSavedAccount(primaryOtherAccount)"
                    >
                      <span class="user-popover__acc-avatar" aria-hidden="true">
                        <img
                          v-if="primaryOtherAccount.photoUrl && !brokenAccountAvatars[primaryOtherAccount.id]"
                          :src="primaryOtherAccount.photoUrl"
                          alt=""
                          referrerpolicy="no-referrer"
                          @error="markAccountAvatarBroken(primaryOtherAccount.id)"
                        />
                        <span v-else>{{ accountInitial(primaryOtherAccount) }}</span>
                      </span>
                      <span class="user-popover__item-copy">
                        <span class="user-popover__acc-name">{{ primaryOtherAccount.name }}</span>
                        <small class="user-popover__item-meta">{{ primaryOtherAccount.email }}</small>
                      </span>
                    </button>
                    <button
                      type="button"
                      class="user-popover__acc-arrow"
                      :class="{ 'is-open': accountsExpanded }"
                      :aria-expanded="accountsExpanded"
                      :title="accountsExpanded ? 'Hesapları gizle' : 'Diğer hesaplar ve ekle'"
                      :aria-label="accountsExpanded ? 'Hesapları gizle' : 'Diğer hesaplar ve ekle'"
                      @click.stop="accountsExpanded = !accountsExpanded"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="18 15 12 9 6 15" />
                      </svg>
                    </button>
                  </div>
                </div>
                <div v-else class="user-popover__accounts-add-row">
                  <button
                    type="button"
                    class="user-popover__add-plus"
                    title="Başka hesap ekle"
                    aria-label="Başka hesap ekle"
                    @click="goAddAccount"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <line x1="12" y1="5" x2="12" y2="19" />
                      <line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                    <span>Hesap Ekle</span>
                  </button>
                </div>
                <div class="user-popover__divider" aria-hidden="true"></div>
              </div>
            </div>

            <button
              type="button"
              class="sidebar__user-btn"
              :class="{ 'is-open': userMenuOpen }"
              :aria-expanded="userMenuOpen"
              aria-haspopup="menu"
              :title="sidebarCollapsed ? `${displayName} · ${auth.user?.email || ''}` : undefined"
              @click="toggleUserMenu"
            >
            <span class="user-avatar-ring" :class="avatarRingTone" aria-hidden="true">
              <img
                v-if="profilePhotoUrl && !avatarBroken"
                :src="profilePhotoUrl"
                alt=""
                class="user-avatar-ring__img"
                @error="avatarBroken = true"
              />
              <span v-else-if="auth.isEmployer" class="user-avatar-ring__fallback" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="4" y="2" width="16" height="20" rx="2" />
                  <path d="M9 22v-4h6v4" />
                  <path d="M8 6h.01" />
                  <path d="M16 6h.01" />
                  <path d="M8 10h.01" />
                  <path d="M16 10h.01" />
                  <path d="M8 14h.01" />
                  <path d="M16 14h.01" />
                </svg>
              </span>
              <span
                v-else
                class="user-avatar-ring__fallback profile-avatar--initials"
                :style="userAvatarStyle"
              >{{ userInitials }}</span>
            </span>

            <span class="sidebar__user-meta">
              <span class="sidebar__user-name">{{ displayName }}</span>
              <span class="sidebar__user-email">{{ auth.user?.email }}</span>
            </span>

            <svg
              class="sidebar__user-chevron"
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="m18 15-6-6-6 6" />
            </svg>
          </button>
          </div>
        </div>
      </aside>

      <Transition name="fade-soft">
        <button
          v-if="navOpen"
          type="button"
          class="sidebar-scrim"
          :aria-label="t('menu.close')"
          @click="navOpen = false"
        ></button>
      </Transition>

      <div class="main">
        <div class="workspace-island">
          <div ref="islandRef" class="workspace-island__scroll">
            <Transition name="panel-expand">
              <div v-if="sessionWarning" class="session-banner" role="status">
                <span>{{ sessionWarning }}</span>
                <div class="session-banner__actions">
                  <button
                    type="button"
                    class="btn btn--sm btn--ghost"
                    :disabled="retryingSession"
                    @click="verifySession"
                  >
                    {{ retryingSession ? 'Deneniyor…' : 'Tekrar dene' }}
                  </button>
                  <button
                    type="button"
                    class="btn btn--sm btn--ghost"
                    :aria-label="t('common.close')"
                    @click="sessionWarning = ''"
                  >
                    ×
                  </button>
                </div>
              </div>
            </Transition>
            <main>
              <router-view v-slot="{ Component, route: viewRoute }">
                <Transition name="page-fade" mode="out-in">
                  <component :is="Component" :key="viewRoute.matched[0]?.path || viewRoute.path" />
                </Transition>
              </router-view>
            </main>
          </div>
        </div>
      </div>

      <AssistantWidget />
    </div>

    <EmailVerificationModal />
    <ApplyPrivacyModal />
  </el-config-provider>
</template>
