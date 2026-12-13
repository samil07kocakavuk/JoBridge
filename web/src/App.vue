<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import tr from 'element-plus/es/locale/lang/tr';
import { useAuthStore } from './stores/auth';
import { getUnreadNotificationCount } from './api';
import { startRealtime, stopRealtime, subscribeRealtime } from './realtime';
import AssistantWidget from './components/AssistantWidget.vue';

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
  'candidate-home': 'Aday Masası',
  'employer-home': 'İşveren Masası',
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
  'job-gap': 'Gap Raporu',
  'applicant-detail': 'Aday Karnesi',
  'job-edit': 'İlan Düzenle',
  applications: 'Başvurular',
  'technical-test': 'Teknik Test',
  messages: 'Mesajlar',
  notifications: 'Bildirimler',
  'verify-email': 'E-posta Doğrulama',
  account: 'Hesap',
  analytics: 'Analitik',
  admin: 'Admin',
  profile: 'Profil',
  meet: 'Google Meet'
};

const routeLabel = computed(() => routeLabels[route.name] ?? 'Masa');
const roleLabel = computed(() => (auth.isAdmin ? 'Admin' : auth.isEmployer ? 'İşveren' : auth.isCandidate ? 'Aday' : 'Kullanıcı'));
const sidebarLabel = computed(() => (auth.isAdmin ? 'Yönetim masası' : auth.isEmployer ? 'İşveren masası' : 'Aday masası'));

const navItems = computed(() => {
  const items = [];
  if (!auth.isAdmin) {
    items.push({ to: auth.isEmployer ? '/employer' : '/candidate', index: '00', label: 'Genel Bakış', names: ['candidate-home', 'employer-home', 'home'] });
  }
  items.push({
    to: auth.isEmployer ? '/employer/jobs' : '/jobs',
    index: '01',
    label: auth.isEmployer ? 'İlanlarım' : 'İlanlar',
    names: ['jobs', 'employer-jobs', 'employer-job-detail', 'job-detail', 'job-edit', 'job-applicants']
  });

  if (auth.isCandidate) {
    items.push(
      { to: '/cvs', index: '02', label: "CV'ler", names: ['cvs', 'cv-new', 'cv-detail', 'cv-edit'] },
      { to: '/applications', index: '03', label: 'Başvurular', names: ['applications'] },
      { to: '/profile', index: '04', label: 'Profil', names: ['profile'] },
      { to: '/messages', index: '05', label: 'Mesajlar', names: ['messages'] }
    );
  }

  if (auth.isEmployer) {
    items.push(
      { to: '/employer/applications', index: '02', label: 'Başvurular', names: ['employer-applications'] },
      { to: '/messages', index: '03', label: 'Mesajlar', names: ['messages'] },
      { to: '/analytics', index: '04', label: 'Analitik', names: ['analytics'] },
      { to: '/meet', index: '05', label: 'Google Meet', names: ['meet'] },
      { to: '/account', index: '06', label: 'Hesap', names: ['account'] }
    );
  }

  if (auth.isAdmin) {
    items.push(
      { to: '/analytics', index: '02', label: 'Analitik', names: ['analytics'] },
      { to: '/admin', index: '03', label: 'Admin', names: ['admin'] },
      { to: '/meet', index: '04', label: 'Google Meet', names: ['meet'] }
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

      <router-link to="/" class="brand" aria-label="İstihdam Masası ana sayfa">
        <span class="brand__mark" aria-hidden="true"></span>
        <span>
          <span class="brand__word">İstihdam<em>Masası</em></span>
          <span class="brand__sub">Yetenek ile ilan<br />aynı masada</span>
        </span>
      </router-link>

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
            <span class="sidebar__idx">{{ item.index }}</span>
            <span>{{ item.label }}</span>
          </router-link>
        </nav>
      </div>

      <div class="sidebar__footer">
        <div class="sidebar__user">
          <p class="sidebar__role">{{ roleLabel }}</p>
          <p class="sidebar__email">{{ auth.user?.email }}</p>
          <div class="sidebar__actions">
            <button type="button" class="sidebar__action" @click="logout">Çıkış yap</button>
          </div>
        </div>
        <p class="sidebar__stamp">
          Yerel masa · 2026<br />
          Veritabanı + SOA
        </p>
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
            MASA <span>/</span> <strong>{{ routeLabel }}</strong>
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
            Bildirimler
            <span v-if="unreadNotifications" class="topbar__badge">{{ unreadNotifications }}</span>
          </router-link>
          <span class="topbar__date">{{ today }}</span>
          <span class="status"><i></i> Yerel MySQL</span>
        </div>
      </header>

      <main>
        <router-view />
      </main>

      <footer class="app-footer">
        <span>İstihdam Masası · Akıllı yetenek eşleştirme</span>
        <span>YZM 3101 · YZM 3219</span>
      </footer>
    </div>

    <AssistantWidget />
  </div>
  </el-config-provider>
</template>
