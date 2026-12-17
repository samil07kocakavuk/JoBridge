<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import tr from 'element-plus/es/locale/lang/tr';
import { useAuthStore } from './stores/auth';
import { getProfile, getUnreadNotificationCount } from './api';
import { startRealtime, stopRealtime, subscribeRealtime } from './realtime';
import AssistantWidget from './components/AssistantWidget.vue';
import BrandLogo from './components/BrandLogo.vue';
import ThemeToggle from './components/ThemeToggle.vue';

const SIDEBAR_STORAGE_KEY = 'jobridge-sidebar-collapsed';
const SEEKING_STORAGE_PREFIX = 'jobridge-job-seeking:';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const navOpen = ref(false);
const sidebarCollapsed = ref(false);
const isSeekingJob = ref(true);
const userMenuOpen = ref(false);
const userMenuRef = ref(null);
const islandRef = ref(null);
const navLinkRefs = ref([]);
const navIndicatorStyle = ref({ transform: 'translateY(0px)', height: '40px', opacity: '0' });
const profilePhotoUrl = ref('');
const unreadNotifications = ref(0);
let unreadTimer = null;
let offRealtime = null;

function loadSeekingPreference() {
  const key = `${SEEKING_STORAGE_PREFIX}${auth.user?.id || 'default'}`;
  try {
    const raw = window.localStorage.getItem(key);
    isSeekingJob.value = raw === null ? true : raw === '1';
  } catch {
    isSeekingJob.value = true;
  }
}

function toggleSeekingJob() {
  isSeekingJob.value = !isSeekingJob.value;
  const key = `${SEEKING_STORAGE_PREFIX}${auth.user?.id || 'default'}`;
  try {
    window.localStorage.setItem(key, isSeekingJob.value ? '1' : '0');
  } catch {
    // Ignore storage restrictions.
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

const routeLabels = {
  home: 'Genel Bakış',
  'candidate-home': 'Aday Paneli',
  'employer-home': 'İşveren Paneli',
  cvs: "CV'ler",
  'cv-new': 'Yeni CV',
  'cv-detail': 'CV Detayı',
  'cv-edit': 'CV Düzenle',
  jobs: 'İlanlar',
  'job-new': 'Yeni İlan',
  'employer-jobs': 'İlanlarım',
  'employer-applications': 'Başvurular',
  'employer-job-detail': 'İlan Detayı',
  'job-detail': 'İlan Detayı',
  'job-applicants': 'Başvuranlar',
  'job-gap': 'Uyum Raporu',
  'applicant-detail': 'Aday Karnesi',
  'job-edit': 'İlan Düzenle',
  applications: 'Başvurular',
  'technical-test': 'Teknik Test',
  messages: 'Mesajlar',
  notifications: 'Bildirimler',
  'verify-email': 'E-posta Doğrulama',
  account: 'Ayarlar',
  help: 'Yardım Merkezi',
  analytics: 'Analitik',
  admin: 'Yönetim',
  profile: 'Profil',
  meet: 'Mülakatlar'
};

const routeLabel = computed(() => routeLabels[route.name] ?? 'Panel');
const roleLabel = computed(() => {
  if (auth.isAdmin) return 'Admin';
  if (auth.isEmployer) return 'İşveren';
  if (auth.isCandidate) return isSeekingJob.value ? 'Aday · İş Arıyor' : 'Aday';
  return 'Kullanıcı';
});

const avatarRingTone = computed(() => {
  if (auth.isEmployer) return 'user-avatar-ring--employer';
  if (auth.isAdmin) return 'user-avatar-ring--admin';
  return isSeekingJob.value ? 'user-avatar-ring--seeking' : 'user-avatar-ring--passive';
});

const userInitial = computed(() => {
  const source = auth.user?.name?.trim() || auth.user?.email?.trim() || 'K';
  return source.slice(0, 1).toUpperCase();
});

const profileRoute = computed(() => (auth.isCandidate ? '/profile' : '/account'));

const navItems = computed(() => {
  const items = [];
  if (!auth.isAdmin) {
    items.push({
      to: auth.isEmployer ? '/employer' : '/candidate',
      icon: 'home',
      label: 'Genel Bakış',
      names: ['candidate-home', 'employer-home', 'home']
    });
  }
  items.push({
    to: auth.isEmployer ? '/employer/jobs' : '/jobs',
    icon: 'briefcase',
    label: auth.isEmployer ? 'İlanlarım' : 'İlanlar',
    names: ['jobs', 'employer-jobs', 'employer-job-detail', 'job-detail', 'job-edit', 'job-applicants']
  });

  if (auth.isCandidate) {
    items.push(
      { to: '/cvs', icon: 'file', label: "CV'ler", names: ['cvs', 'cv-new', 'cv-detail', 'cv-edit'] },
      { to: '/applications', icon: 'layers', label: 'Başvurular', names: ['applications'] },
      { to: '/messages', icon: 'message', label: 'Mesajlar', names: ['messages'] }
    );
  }

  if (auth.isEmployer) {
    items.push(
      { to: '/employer/applications', icon: 'layers', label: 'Başvurular', names: ['employer-applications'] },
      { to: '/messages', icon: 'message', label: 'Mesajlar', names: ['messages'] },
      { to: '/analytics', icon: 'chart', label: 'Analitik', names: ['analytics'] },
      { to: '/meet', icon: 'video', label: 'Mülakatlar', names: ['meet'] }
    );
  }

  if (auth.isAdmin) {
    items.push(
      { to: '/analytics', icon: 'chart', label: 'Analitik', names: ['analytics'] },
      { to: '/admin', icon: 'shield', label: 'Yönetim', names: ['admin'] },
      { to: '/meet', icon: 'video', label: 'Mülakatlar', names: ['meet'] }
    );
  }

  return items;
});

function isActive(item) {
  return item.names.includes(route.name);
}

async function updateNavIndicator() {
  await nextTick();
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
  if (!auth.isAuthenticated || !auth.isCandidate) {
    profilePhotoUrl.value = '';
    return;
  }
  try {
    const profile = await getProfile();
    profilePhotoUrl.value = profile?.photoUrl || '';
  } catch {
    profilePhotoUrl.value = '';
  }
}

function handleProfileUpdated(event) {
  profilePhotoUrl.value = event?.detail?.photoUrl || '';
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

function logout() {
  userMenuOpen.value = false;
  auth.logout();
  ElMessage.closeAll();
  router.push({ name: 'login' });
}

function handleUnauthorized() {
  userMenuOpen.value = false;
  auth.logout();
  ElMessage.closeAll();
  if (route.name !== 'login') {
    router.push({ name: 'login', query: { redirect: route.fullPath } });
  }
}

function handleDocumentClick(event) {
  if (!userMenuOpen.value) return;
  if (userMenuRef.value && !userMenuRef.value.contains(event.target)) {
    userMenuOpen.value = false;
  }
}

function handleKeydown(event) {
  if (event.key === 'Escape' && userMenuOpen.value) {
    userMenuOpen.value = false;
  }
}

watch(
  () => route.fullPath,
  () => {
    navOpen.value = false;
    userMenuOpen.value = false;
    if (islandRef.value) islandRef.value.scrollTop = 0;
    updateNavIndicator();
  }
);

watch(
  () => [auth.user?.id, navItems.value.length],
  () => {
    navLinkRefs.value = [];
    loadSeekingPreference();
    updateNavIndicator();
  }
);

onMounted(async () => {
  loadSeekingPreference();
  updateNavIndicator();
  window.addEventListener('auth:unauthorized', handleUnauthorized);
  window.addEventListener('notifications:refresh', refreshUnread);
  window.addEventListener('profile:updated', handleProfileUpdated);
  document.addEventListener('mousedown', handleDocumentClick);
  window.addEventListener('keydown', handleKeydown);
  offRealtime = subscribeRealtime(({ event }) => {
    if (event === 'notification.created') refreshUnread();
  });
  if (auth.isAuthenticated) startRealtime();
  await Promise.all([refreshUnread(), refreshProfileAvatar()]);
  unreadTimer = window.setInterval(refreshUnread, 30000);
  if (!auth.token) return;
  try {
    await auth.refreshMe();
    await refreshProfileAvatar();
  } catch {
    auth.logout();
    router.push({ name: 'login' });
  }
});

watch(
  () => auth.isAuthenticated,
  (authenticated) => {
    if (authenticated) {
      startRealtime();
      refreshProfileAvatar();
    } else {
      stopRealtime();
      profilePhotoUrl.value = '';
    }
    refreshUnread();
  }
);

onBeforeUnmount(() => {
  window.removeEventListener('auth:unauthorized', handleUnauthorized);
  window.removeEventListener('notifications:refresh', refreshUnread);
  window.removeEventListener('profile:updated', handleProfileUpdated);
  document.removeEventListener('mousedown', handleDocumentClick);
  window.removeEventListener('keydown', handleKeydown);
  if (offRealtime) offRealtime();
  stopRealtime();
  if (unreadTimer) window.clearInterval(unreadTimer);
});
</script>

<template>
  <el-config-provider :locale="tr">
    <div v-if="!auth.isAuthenticated" class="public">
      <router-view />
    </div>

    <div v-else class="app-shell" :class="{ 'is-collapsed': sidebarCollapsed }">
      <header class="topbar">
        <div class="topbar__left">
          <button type="button" class="nav-toggle" aria-label="Menüyü aç" @click="navOpen = true">
            <span></span>
          </button>
          <button
            type="button"
            class="sidebar__collapse-btn"
            :aria-label="sidebarCollapsed ? 'Sol paneli genişlet' : 'Sol paneli daralt'"
            :title="sidebarCollapsed ? 'Genişlet' : 'Daralt'"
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
          <p class="topbar__crumb">
            <span>/</span>
            <strong>{{ routeLabel }}</strong>
          </p>
        </div>

        <div class="topbar__right">
          <router-link
            v-if="auth.user?.emailVerified === false"
            to="/verify-email"
            class="topbar__verify"
          >
            E-postanı doğrula
          </router-link>
          <router-link to="/notifications" class="topbar__bell" aria-label="Bildirimler" title="Bildirimler">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            <span v-if="unreadNotifications" class="topbar__badge">{{ unreadNotifications }}</span>
          </router-link>
          <ThemeToggle />
        </div>
      </header>

      <aside class="sidebar" :class="{ 'is-open': navOpen, 'is-collapsed': sidebarCollapsed }">
        <div class="sidebar__mobile-head">
          <BrandLogo subtitle="" />
          <button type="button" class="sidebar__close" aria-label="Menüyü kapat" @click="navOpen = false">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <div class="sidebar__section">
          <nav class="sidebar__nav" aria-label="Ana menü">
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
              <svg v-if="item.icon === 'home'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></svg>
              <svg v-else-if="item.icon === 'briefcase'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
              <svg v-else-if="item.icon === 'file'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></svg>
              <svg v-else-if="item.icon === 'layers'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5" /><path d="m3 17 9 5 9-5" /></svg>
              <svg v-else-if="item.icon === 'message'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
              <svg v-else-if="item.icon === 'chart'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18" /><path d="M18 17V9" /><path d="M13 17V5" /><path d="M8 17v-3" /></svg>
              <svg v-else-if="item.icon === 'video'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="14" height="12" rx="2" /><path d="m16 10 6-3v10l-6-3z" /></svg>
              <svg v-else-if="item.icon === 'shield'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
              <span class="sidebar__link-text">{{ item.label }}</span>
            </router-link>
          </nav>
        </div>

        <div ref="userMenuRef" class="sidebar__footer">
          <Transition name="user-popover">
            <div v-if="userMenuOpen" class="user-popover" role="menu" aria-label="Kullanıcı menüsü">
              <template v-if="auth.isCandidate">
                <button
                  type="button"
                  class="user-popover__status"
                  role="menuitemcheckbox"
                  :aria-checked="isSeekingJob"
                  @click="toggleSeekingJob"
                >
                  <span class="user-popover__status-left">
                    <span class="user-popover__dot" :class="{ 'is-on': isSeekingJob }" aria-hidden="true"></span>
                    <span>Aktif iş arıyorum</span>
                  </span>
                  <span class="user-popover__switch" :class="{ 'is-on': isSeekingJob }" aria-hidden="true">
                    <span></span>
                  </span>
                </button>
                <div class="user-popover__divider" aria-hidden="true"></div>
              </template>

              <button type="button" class="user-popover__item" role="menuitem" @click="goFromUserMenu(profileRoute)">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 20c0-3.3 3.6-6 8-6s8 2.7 8 6" />
                </svg>
                <span>Profil</span>
              </button>

              <button type="button" class="user-popover__item" role="menuitem" @click="goFromUserMenu('/account')">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
                <span>Settings</span>
              </button>

              <button type="button" class="user-popover__item" role="menuitem" @click="goFromUserMenu('/help')">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                  <path d="M12 17h.01" />
                </svg>
                <span>Help Center</span>
              </button>

              <div class="user-popover__divider" aria-hidden="true"></div>

              <button type="button" class="user-popover__item user-popover__item--danger" role="menuitem" @click="logout">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                <span>Sign out</span>
              </button>
            </div>
          </Transition>

          <button
            type="button"
            class="sidebar__user-btn"
            :class="{ 'is-open': userMenuOpen }"
            :aria-expanded="userMenuOpen"
            aria-haspopup="menu"
            :title="sidebarCollapsed ? `${roleLabel} · ${auth.user?.email || ''}` : undefined"
            @click="userMenuOpen = !userMenuOpen"
          >
            <span class="user-avatar-ring" :class="avatarRingTone" aria-hidden="true">
              <img
                v-if="profilePhotoUrl"
                :src="profilePhotoUrl"
                alt=""
                class="user-avatar-ring__img"
              />
              <span v-else class="user-avatar-ring__fallback">{{ userInitial }}</span>
            </span>

            <span class="sidebar__user-meta">
              <span class="sidebar__role">{{ roleLabel }}</span>
              <span class="sidebar__email">{{ auth.user?.name || auth.user?.email }}</span>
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
      </aside>

      <button
        v-if="navOpen"
        type="button"
        class="sidebar-scrim"
        aria-label="Menüyü kapat"
        @click="navOpen = false"
      ></button>

      <div class="main">
        <div class="workspace-island">
          <div ref="islandRef" class="workspace-island__scroll">
            <main>
              <router-view />
            </main>

            <footer class="app-footer">
              <span>JoBridge · Akıllı Yetenek ve Kariyer Köprüsü</span>
              <span>Aday & İşveren Platformu</span>
            </footer>
          </div>
        </div>
      </div>

      <AssistantWidget />
    </div>
  </el-config-provider>
</template>
