<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import tr from 'element-plus/es/locale/lang/tr';
import { useAuthStore } from './stores/auth';
import { getUnreadNotificationCount } from './api';
import { startRealtime, stopRealtime, subscribeRealtime } from './realtime';
import AssistantWidget from './components/AssistantWidget.vue';
import BrandLogo from './components/BrandLogo.vue';
import ThemeToggle from './components/ThemeToggle.vue';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const navOpen = ref(false);
const unreadNotifications = ref(0);
let unreadTimer = null;
let offRealtime = null;

const today = new Intl.DateTimeFormat('tr-TR', {
  day: '2-digit',
  month: 'long',
  year: 'numeric'
}).format(new Date());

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
  account: 'Hesap',
  analytics: 'Analitik',
  admin: 'Yönetim',
  profile: 'Profil',
  meet: 'Mülakatlar'
};

const routeLabel = computed(() => routeLabels[route.name] ?? 'Panel');
const roleLabel = computed(() => (auth.isAdmin ? 'Admin' : auth.isEmployer ? 'İşveren' : auth.isCandidate ? 'Aday' : 'Kullanıcı'));
const sidebarLabel = computed(() => (auth.isAdmin ? 'Yönetim Alanı' : auth.isEmployer ? 'İşveren Alanı' : 'Kariyer Alanı'));

const navItems = computed(() => {
  const items = [];
  if (!auth.isAdmin) {
    items.push({ to: auth.isEmployer ? '/employer' : '/candidate', icon: 'home', label: 'Genel Bakış', names: ['candidate-home', 'employer-home', 'home'] });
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
      { to: '/profile', icon: 'user', label: 'Profil', names: ['profile'] },
      { to: '/messages', icon: 'message', label: 'Mesajlar', names: ['messages'] }
    );
  }

  if (auth.isEmployer) {
    items.push(
      { to: '/employer/applications', icon: 'layers', label: 'Başvurular', names: ['employer-applications'] },
      { to: '/messages', icon: 'message', label: 'Mesajlar', names: ['messages'] },
      { to: '/analytics', icon: 'chart', label: 'Analitik', names: ['analytics'] },
      { to: '/meet', icon: 'video', label: 'Mülakatlar', names: ['meet'] },
      { to: '/account', icon: 'settings', label: 'Hesap', names: ['account'] }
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

function logout() {
  auth.logout();
  ElMessage.closeAll();
  router.push({ name: 'login' });
}

function handleUnauthorized() {
  auth.logout();
  ElMessage.closeAll();
  if (route.name !== 'login') {
    router.push({ name: 'login', query: { redirect: route.fullPath } });
  }
}

watch(
  () => route.fullPath,
  () => {
    navOpen.value = false;
  }
);

onMounted(async () => {
  window.addEventListener('auth:unauthorized', handleUnauthorized);
  window.addEventListener('notifications:refresh', refreshUnread);
  offRealtime = subscribeRealtime(({ event }) => {
    if (event === 'notification.created') refreshUnread();
  });
  if (auth.isAuthenticated) startRealtime();
  await refreshUnread();
  unreadTimer = window.setInterval(refreshUnread, 30000);
  if (!auth.token) return;
  try {
    await auth.refreshMe();
  } catch {
    auth.logout();
    router.push({ name: 'login' });
  }
});

watch(
  () => auth.isAuthenticated,
  (authenticated) => {
    if (authenticated) startRealtime();
    else stopRealtime();
    refreshUnread();
  }
);

onBeforeUnmount(() => {
  window.removeEventListener('auth:unauthorized', handleUnauthorized);
  window.removeEventListener('notifications:refresh', refreshUnread);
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

    <div v-else class="app-shell">
      <aside class="sidebar" :class="{ 'is-open': navOpen }">
        <button type="button" class="sidebar__close" aria-label="Menüyü kapat" @click="navOpen = false">×</button>

        <BrandLogo />

        <div class="sidebar__section">
          <p class="sidebar__label">{{ sidebarLabel }}</p>
          <nav class="sidebar__nav" aria-label="Ana menü">
            <router-link
              v-for="item in navItems"
              :key="item.to"
              :to="item.to"
              class="sidebar__link"
              :class="{ 'is-active': isActive(item) }"
              :aria-current="isActive(item) ? 'page' : undefined"
            >
              <svg v-if="item.icon === 'home'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /></svg>
              <svg v-else-if="item.icon === 'briefcase'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
              <svg v-else-if="item.icon === 'file'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></svg>
              <svg v-else-if="item.icon === 'layers'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 9 5-9 5-9-5 9-5Z" /><path d="m3 12 9 5 9-5" /><path d="m3 17 9 5 9-5" /></svg>
              <svg v-else-if="item.icon === 'user'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 20c0-3.3 3.6-6 8-6s8 2.7 8 6" /></svg>
              <svg v-else-if="item.icon === 'message'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
              <svg v-else-if="item.icon === 'chart'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18" /><path d="M18 17V9" /><path d="M13 17V5" /><path d="M8 17v-3" /></svg>
              <svg v-else-if="item.icon === 'video'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="14" height="12" rx="2" /><path d="m16 10 6-3v10l-6-3z" /></svg>
              <svg v-else-if="item.icon === 'shield'" class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></svg>
              <svg v-else class="sidebar__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
              <span>{{ item.label }}</span>
            </router-link>
          </nav>
        </div>

        <div class="sidebar__footer">
          <div class="sidebar__user">
            <span class="sidebar__role">{{ roleLabel }}</span>
            <p class="sidebar__email">{{ auth.user?.email }}</p>
            <div class="sidebar__actions">
              <button type="button" class="sidebar__action" @click="logout">Çıkış yap</button>
            </div>
          </div>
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
        <header class="topbar">
          <div class="topbar__left">
            <button type="button" class="nav-toggle" aria-label="Menüyü aç" @click="navOpen = true">
              <span></span>
            </button>
            <p class="topbar__crumb">
              JoBridge <span>/</span> <strong>{{ routeLabel }}</strong>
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
            <router-link to="/notifications" class="topbar__bell" aria-label="Bildirimler">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              <span>Bildirimler</span>
              <span v-if="unreadNotifications" class="topbar__badge">{{ unreadNotifications }}</span>
            </router-link>
            <ThemeToggle />
            <span class="topbar__date">{{ today }}</span>
          </div>
        </header>

        <main>
          <router-view />
        </main>

        <footer class="app-footer">
          <span>JoBridge · Akıllı Yetenek ve Kariyer Köprüsü</span>
          <span>Aday & İşveren Platformu</span>
        </footer>
      </div>

      <AssistantWidget />
    </div>
  </el-config-provider>
</template>
