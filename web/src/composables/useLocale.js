import { ref } from 'vue';

const STORAGE_KEY = 'jobridge-locale';
const locale = ref('tr');
let initialized = false;

const messages = {
  tr: {
    'nav.home': 'Ana Sayfa',
    'nav.jobs': 'İlanlar',
    'nav.myJobs': 'İlanlarım',
    'nav.cvs': "CV'ler",
    'nav.research': 'Araştırma',
    'nav.applications': 'Başvurular',
    'nav.messages': 'Mesajlar',
    'nav.analytics': 'Analitik',
    'nav.meet': 'Mülakatlar',
    'nav.admin': 'Yönetim',
    'menu.open': 'Menüyü aç',
    'menu.close': 'Menüyü kapat',
    'menu.main': 'Ana menü',
    'menu.user': 'Kullanıcı menüsü',
    'topbar.verify': 'E-postanı doğrula',
    'sidebar.expand': 'Sol paneli genişlet',
    'sidebar.collapse': 'Sol paneli daralt',
    'sidebar.expandShort': 'Genişlet',
    'sidebar.collapseShort': 'Daralt',
    'notifications.title': 'Bildirimler',
    'notifications.markAll': 'Tümünü oku',
    'notifications.marking': 'Okunuyor…',
    'notifications.marked': 'Bildirimler okundu',
    'notifications.clear': 'Temizle',
    'notifications.clearing': 'Temizleniyor…',
    'notifications.cleared': 'Bildirimler temizlendi',
    'notifications.emptyTitle': 'Henüz bildirim yok',
    'notifications.emptyText': 'Yeni başvuru, mesaj veya durum değişikliği olduğunda burada görünecek.',
    'user.seeking': 'İş arıyorum',
    'user.profile': 'Profil',
    'user.settings': 'Ayarlar',
    'user.help': 'Yardım Merkezi',
    'user.signOut': 'Çıkış Yap',
    'footer.tagline': 'JoBridge · Akıllı Yetenek ve Kariyer Köprüsü',
    'footer.subtitle': 'Aday & İşveren Platformu',
    'account.title': 'Ayarlar',
    'account.lead': 'Oturum bilgilerinizi, görünüm temanızı, uygulama dilini ve hesap güvenliğinizi yönetin.',
    'account.info': 'Hesap Bilgileri',
    'account.fullName': 'Ad Soyad',
    'account.email': 'E-posta',
    'account.role': 'Rol',
    'account.appearance': 'Görünüm',
    'account.theme': 'Arayüz Teması',
    'account.themeNote': 'Açık ve koyu mod tercihini cihazınıza kaydeder.',
    'account.light': 'Açık',
    'account.dark': 'Koyu',
    'account.language': 'Dil',
    'account.languageNote': 'Arayüz için tercih ettiğiniz dili seçin.',
    'account.dangerZone': 'Tehlikeli Bölge',
    'account.deleteNote': 'Hesabınız ve ilişkili tüm başvuru/ilan kayıtlarınız kalıcı olarak silinir.',
    'account.delete': 'Hesabı sil',
    'account.deletePrompt': 'Hesabını ve tüm kayıtlarını kalıcı olarak silmek için şifreni gir.',
    'account.deleteGooglePrompt': 'Google ile giriş yaptın. Hesabını kalıcı olarak silmek için e-posta adresini yaz.',
    'account.deleteConfirm': 'Kalıcı olarak sil',
    'account.cancel': 'Vazgeç',
    'account.deleted': 'Hesap silindi',
    'role.admin': 'Admin',
    'role.employer': 'İşveren',
    'role.candidate': 'Aday',
    'sort.label': 'Sıralama:',
    'sort.newest': 'En Yeni',
    'sort.oldest': 'En Eski',
    'sort.nearest': 'Bana En Yakın',
    'sort.match': 'Uyum Skoru',
    'sort.salary': 'Maaş (Yüksek → Düşük)',
    'jobs.results': 'ilan listeleniyor',
    'jobs.geoDenied': 'Konum izni verilmedi. "Bana En Yakın" sıralaması için tarayıcı konum iznine izin verin.',
    'jobs.geoUnavailable': 'Konum bilgisi alınamadı. Lütfen tekrar deneyin.',
    'jobs.geoUnsupported': 'Tarayıcınız konum hizmetini desteklemiyor.'
  },
  en: {
    'nav.home': 'Home',
    'nav.jobs': 'Jobs',
    'nav.myJobs': 'My Jobs',
    'nav.cvs': 'CVs',
    'nav.research': 'Research',
    'nav.applications': 'Applications',
    'nav.messages': 'Messages',
    'nav.analytics': 'Analytics',
    'nav.meet': 'Interviews',
    'nav.admin': 'Admin',
    'menu.open': 'Open menu',
    'menu.close': 'Close menu',
    'menu.main': 'Main menu',
    'menu.user': 'User menu',
    'topbar.verify': 'Verify your email',
    'sidebar.expand': 'Expand sidebar',
    'sidebar.collapse': 'Collapse sidebar',
    'sidebar.expandShort': 'Expand',
    'sidebar.collapseShort': 'Collapse',
    'notifications.title': 'Notifications',
    'notifications.markAll': 'Read all',
    'notifications.marking': 'Reading…',
    'notifications.marked': 'Notifications marked as read',
    'notifications.clear': 'Clear',
    'notifications.clearing': 'Clearing…',
    'notifications.cleared': 'Notifications cleared',
    'notifications.emptyTitle': 'No notifications yet',
    'notifications.emptyText': 'New applications, messages, or status changes will appear here.',
    'user.seeking': 'Looking for a job',
    'user.profile': 'Profile',
    'user.settings': 'Settings',
    'user.help': 'Help Center',
    'user.signOut': 'Sign out',
    'footer.tagline': 'JoBridge · Smart Talent and Career Bridge',
    'footer.subtitle': 'Candidate & Employer Platform',
    'account.title': 'Settings',
    'account.lead': 'Manage your account details, appearance theme, app language, and account security.',
    'account.info': 'Account Information',
    'account.fullName': 'Full Name',
    'account.email': 'Email',
    'account.role': 'Role',
    'account.appearance': 'Appearance',
    'account.theme': 'Interface Theme',
    'account.themeNote': 'Saves your light or dark mode preference on this device.',
    'account.light': 'Light',
    'account.dark': 'Dark',
    'account.language': 'Language',
    'account.languageNote': 'Choose the language used by the interface.',
    'account.dangerZone': 'Danger Zone',
    'account.deleteNote': 'Your account and all related application/job records will be permanently deleted.',
    'account.delete': 'Delete account',
    'account.deletePrompt': 'Enter your password to permanently delete your account and all records.',
    'account.deleteGooglePrompt': 'You signed in with Google. Type your email address to permanently delete your account.',
    'account.deleteConfirm': 'Delete permanently',
    'account.cancel': 'Cancel',
    'account.deleted': 'Account deleted',
    'role.admin': 'Admin',
    'role.employer': 'Employer',
    'role.candidate': 'Candidate',
    'sort.label': 'Sort:',
    'sort.newest': 'Newest',
    'sort.oldest': 'Oldest',
    'sort.nearest': 'Nearest to Me',
    'sort.match': 'Match Score',
    'sort.salary': 'Salary (High → Low)',
    'jobs.results': 'jobs found',
    'jobs.geoDenied': 'Location permission was denied. Allow browser location access to use "Nearest to Me".',
    'jobs.geoUnavailable': 'Could not get your location. Please try again.',
    'jobs.geoUnsupported': 'Your browser does not support location services.'
  }
};

function applyDocumentLanguage(next) {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
  }
}

export function initLocale() {
  if (initialized) return;
  initialized = true;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'tr' || saved === 'en') locale.value = saved;
  } catch {
    // Ignore storage restrictions.
  }
  applyDocumentLanguage(locale.value);
}

export function useLocale() {
  initLocale();

  function setLocale(next) {
    if (next !== 'tr' && next !== 'en') return;
    locale.value = next;
    applyDocumentLanguage(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore private-browsing storage restrictions.
    }
  }

  function t(key) {
    return messages[locale.value]?.[key] ?? messages.tr[key] ?? key;
  }

  return { locale, setLocale, t };
}
