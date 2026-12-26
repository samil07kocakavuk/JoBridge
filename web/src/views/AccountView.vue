<script setup>
import { computed, onBeforeUnmount, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  changePassword,
  deleteAccount,
  getGoogleAuthUrl,
  requestAccountDataEmail,
  requestAccountDeleteCode,
  updateMe
} from '../api';
import OtpCodeInput from '../components/OtpCodeInput.vue';
import PasswordToggleButton from '../components/PasswordToggleButton.vue';
import { useAuthStore } from '../stores/auth';
import { useTheme } from '../composables/useTheme';
import { LOCALE_SEARCH_NAMES, useLocale } from '../composables/useLocale';
import { useTimezone } from '../composables/useTimezone';
import { useDateFormat } from '../composables/useDateFormat';
import { useUnitSystem } from '../composables/useUnitSystem';
import BrandLogo from '../components/BrandLogo.vue';
import LegalModal from '../components/LegalModal.vue';
import PasswordRules from '../components/PasswordRules.vue';
import { isPasswordStrong } from '../utils/passwordRules';

const auth = useAuthStore();
const togglingAcademic = ref(false);

async function toggleAcademicAccount() {
  if (!auth.isCandidate || togglingAcademic.value) return;
  const next = !auth.isAcademic;
  togglingAcademic.value = true;
  try {
    const updated = await updateMe({ isAcademic: next });
    auth.setUser(updated);
    ElMessage.success(
      next
        ? 'Akademik hesap etkinleştirildi.'
        : 'Standart hesaba dönüldü.'
    );
  } catch (error) {
    ElMessage.error(error?.message || 'Hesap türü güncellenemedi.');
  } finally {
    togglingAcademic.value = false;
  }
}
const router = useRouter();
const { theme, setTheme } = useTheme();
const { locale, setLocale, t, localeOptions } = useLocale();
const LOCALE_FLAGS = {
  tr: 'tr',
  en: 'gb',
  zh: 'cn',
  hi: 'in',
  es: 'es',
  fr: 'fr'
};
const LOCALE_PRIMARY_LOCALIZED = {
  tr: { tr: 'Türkçe', en: 'İngilizce', zh: 'Çince', hi: 'Hintçe', es: 'İspanyolca', fr: 'Fransızca' },
  en: { tr: 'Turkish', en: 'English', zh: 'Chinese', hi: 'Hindi', es: 'Spanish', fr: 'French' },
  zh: { tr: '土耳其语', en: '英语', zh: '中文', hi: '印地语', es: '西班牙语', fr: '法语' },
  hi: { tr: 'तुर्की', en: 'अंग्रेज़ी', zh: 'चीनी', hi: 'हिन्दी', es: 'स्पेनिश', fr: 'फ्रेंच' },
  es: { tr: 'Turco', en: 'Inglés', zh: 'Chino', hi: 'Hindi', es: 'Español', fr: 'Francés' },
  fr: { tr: 'Turc', en: 'Anglais', zh: 'Chinois', hi: 'Hindi', es: 'Espagnol', fr: 'Français' }
};
const localeQuery = ref('');
const localeSelectOptions = computed(() => {
  const searchNames = LOCALE_SEARCH_NAMES[locale.value] || LOCALE_SEARCH_NAMES.tr;
  const displayNames = LOCALE_PRIMARY_LOCALIZED[locale.value] || LOCALE_PRIMARY_LOCALIZED.tr;
  const q = localeQuery.value.trim().toLocaleLowerCase(locale.value === 'tr' ? 'tr-TR' : undefined);
  return localeOptions
    .map((item) => {
      const localName = displayNames[item.value] || '';
      const searchText = `${item.label} ${searchNames[item.value] || ''} ${item.value}`.toLocaleLowerCase(
        locale.value === 'tr' ? 'tr-TR' : undefined
      );
      return {
        ...item,
        flag: LOCALE_FLAGS[item.value] || 'tr',
        localName: localName && localName !== item.label ? localName : '',
        searchText
      };
    })
    .filter((item) => !q || item.searchText.includes(q));
});
function filterLocaleOptions(query) {
  localeQuery.value = String(query ?? '');
}
function onLocaleDropdownVisibleChange(visible) {
  if (!visible) localeQuery.value = '';
}
const { timezone, setTimezone, timezoneOptions } = useTimezone();
const { dateFormat, setDateFormat, dateFormatOptions, formatDate } = useDateFormat();
const { unitSystem, setUnitSystem } = useUnitSystem();

const unitSystemCopy = computed(() => {
  const loc = locale.value;
  if (loc === 'en') {
    return {
      title: 'Measurement System',
      note: 'Choose whether distances and units use metric (km) or imperial (mi).',
      metric: 'Metric (km)',
      imperial: 'Imperial (mi)'
    };
  }
  if (loc === 'zh') {
    return {
      title: '计量单位',
      note: '选择距离与单位使用公制（km）或英制（mi）。',
      metric: '公制 (km)',
      imperial: '英制 (mi)'
    };
  }
  if (loc === 'hi') {
    return {
      title: 'मापन प्रणाली',
      note: 'चुनें कि दूरी और इकाइयाँ मीट्रिक (km) में दिखें या इंपीरियल (mi) में।',
      metric: 'मीट्रिक (km)',
      imperial: 'इंपीरियल (mi)'
    };
  }
  if (loc === 'es') {
    return {
      title: 'Sistema de medidas',
      note: 'Elige si las distancias y unidades se muestran en métrico (km) o imperial (mi).',
      metric: 'Métrico (km)',
      imperial: 'Imperial (mi)'
    };
  }
  if (loc === 'fr') {
    return {
      title: 'Système de mesure',
      note: "Choisissez l'affichage des distances en métrique (km) ou impérial (mi).",
      metric: 'Métrique (km)',
      imperial: 'Impérial (mi)'
    };
  }
  return {
    title: 'Ölçü Birimi',
    note: 'Mesafe ve birimlerin metrik (km) veya emperyal (mi) olarak gösterilmesini seçin.',
    metric: 'Metrik (km)',
    imperial: 'Emperyal (mi)'
  };
});

const currentDatePreview = computed(() => formatDate(new Date()));

const dateFormatCopy = computed(() => {
  const loc = locale.value;
  if (loc === 'en') {
    return {
      title: 'Date Format',
      note: 'Choose how dates are displayed across the app.',
      placeholder: 'Select date format'
    };
  }
  if (loc === 'zh') {
    return {
      title: '日期显示格式',
      note: '选择全站日期的显示格式。',
      placeholder: '选择日期格式'
    };
  }
  if (loc === 'hi') {
    return {
      title: 'दिनांक प्रारूप',
      note: 'चुनें कि पूरे ऐप में दिनांक कैसे दिखाई जाएँ।',
      placeholder: 'दिनांक प्रारूप चुनें'
    };
  }
  if (loc === 'es') {
    return {
      title: 'Formato de fecha',
      note: 'Elige cómo se muestran las fechas en la aplicación.',
      placeholder: 'Seleccionar formato de fecha'
    };
  }
  if (loc === 'fr') {
    return {
      title: 'Format de date',
      note: "Choisissez le format d'affichage des dates dans l'application.",
      placeholder: 'Choisir un format de date'
    };
  }
  return {
    title: 'Tarih Gösterim Stili',
    note: 'Tarihlerin uygulama genelinde nasıl gösterileceğini seçin.',
    placeholder: 'Tarih stili seçin'
  };
});

const intlLocales = {
  tr: 'tr-TR',
  en: 'en-US',
  zh: 'zh-CN',
  hi: 'hi-IN',
  es: 'es-ES',
  fr: 'fr-FR'
};

const currentTimeInZone = computed(() => {
  try {
    return new Intl.DateTimeFormat(intlLocales[locale.value] || 'tr-TR', {
      timeZone: timezone.value,
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date());
  } catch {
    return '';
  }
});

const isGoogleAccount = computed(() => auth.user?.authProvider === 'google');
const hasPassword = computed(() => auth.user?.hasPassword ?? auth.user?.authProvider !== 'google');
const connectingGoogle = ref(false);
const savingPassword = ref(false);
const passwordForm = reactive({
  currentPassword: '',
  newPassword: '',
  confirmPassword: ''
});

const securityCopy = computed(() => {
  const loc = locale.value;
  if (loc === 'en') {
    return {
      connectionsTitle: 'Connections',
      googleTitle: 'Google',
      googleConnectedNote: auth.user?.email || '',
      googleDisconnectedNote: 'Link your Google account to enable Google sign-in.',
      connectedBadge: 'Connected',
      connectGoogle: 'Enable Google sign-in',
      connectingGoogle: 'Redirecting…',
      passwordTitle: hasPassword.value ? 'Change Password' : 'Create Password',
      currentPassword: 'Current password',
      newPassword: 'New password',
      confirmPassword: 'Confirm new password',
      passwordHint: 'At least 8 characters',
      savePassword: hasPassword.value ? 'Update password' : 'Set password',
      savingPassword: 'Saving…',
      passwordMismatch: 'New passwords do not match',
      passwordTooShort: 'New password must be at least 8 characters',
      passwordUpdated: 'Password updated'
    };
  }
  if (loc === 'zh') {
    return {
      connectionsTitle: '关联账号',
      googleTitle: 'Google',
      googleConnectedNote: auth.user?.email || '',
      googleDisconnectedNote: '绑定 Google 账号以启用 Google 登录。',
      connectedBadge: '已绑定',
      connectGoogle: '启用 Google 登录',
      connectingGoogle: '跳转中…',
      passwordTitle: hasPassword.value ? '修改密码' : '设置密码',
      currentPassword: '当前密码',
      newPassword: '新密码',
      confirmPassword: '确认新密码',
      passwordHint: '至少 8 个字符',
      savePassword: hasPassword.value ? '更新密码' : '设置密码',
      savingPassword: '保存中…',
      passwordMismatch: '两次输入的新密码不一致',
      passwordTooShort: '新密码至少需要 8 个字符',
      passwordUpdated: '密码已更新'
    };
  }
  if (loc === 'hi') {
    return {
      connectionsTitle: 'कनेक्शन',
      googleTitle: 'Google',
      googleConnectedNote: auth.user?.email || '',
      googleDisconnectedNote: 'Google साइन-इन सक्षम करने के लिए अपना Google खाता लिंक करें।',
      connectedBadge: 'जुड़ा हुआ',
      connectGoogle: 'Google साइन-इन सक्षम करें',
      connectingGoogle: 'रीडायरेक्ट हो रहा है…',
      passwordTitle: hasPassword.value ? 'पासवर्ड बदलें' : 'पासवर्ड बनाएँ',
      currentPassword: 'वर्तमान पासवर्ड',
      newPassword: 'नया पासवर्ड',
      confirmPassword: 'नए पासवर्ड की पुष्टि करें',
      passwordHint: 'कम से कम 8 अक्षर',
      savePassword: hasPassword.value ? 'पासवर्ड अपडेट करें' : 'पासवर्ड सेट करें',
      savingPassword: 'सहेजा जा रहा है…',
      passwordMismatch: 'नए पासवर्ड मेल नहीं खाते',
      passwordTooShort: 'नया पासवर्ड कम से कम 8 अक्षर का होना चाहिए',
      passwordUpdated: 'पासवर्ड अपडेट किया गया'
    };
  }
  if (loc === 'es') {
    return {
      connectionsTitle: 'Conexiones',
      googleTitle: 'Google',
      googleConnectedNote: auth.user?.email || '',
      googleDisconnectedNote: 'Vincula tu cuenta de Google para activar el inicio de sesión con Google.',
      connectedBadge: 'Conectado',
      connectGoogle: 'Activar inicio con Google',
      connectingGoogle: 'Redirigiendo…',
      passwordTitle: hasPassword.value ? 'Cambiar contraseña' : 'Crear contraseña',
      currentPassword: 'Contraseña actual',
      newPassword: 'Nueva contraseña',
      confirmPassword: 'Confirmar nueva contraseña',
      passwordHint: 'Al menos 8 caracteres',
      savePassword: hasPassword.value ? 'Actualizar contraseña' : 'Guardar contraseña',
      savingPassword: 'Guardando…',
      passwordMismatch: 'Las nuevas contraseñas no coinciden',
      passwordTooShort: 'La nueva contraseña debe tener al menos 8 caracteres',
      passwordUpdated: 'Contraseña actualizada'
    };
  }
  if (loc === 'fr') {
    return {
      connectionsTitle: 'Connexions',
      googleTitle: 'Google',
      googleConnectedNote: auth.user?.email || '',
      googleDisconnectedNote: 'Liez votre compte Google pour activer la connexion avec Google.',
      connectedBadge: 'Connecté',
      connectGoogle: 'Activer la connexion Google',
      connectingGoogle: 'Redirection…',
      passwordTitle: hasPassword.value ? 'Changer le mot de passe' : 'Créer un mot de passe',
      currentPassword: 'Mot de passe actuel',
      newPassword: 'Nouveau mot de passe',
      confirmPassword: 'Confirmer le nouveau mot de passe',
      passwordHint: 'Au moins 8 caractères',
      savePassword: hasPassword.value ? 'Mettre à jour' : 'Définir le mot de passe',
      savingPassword: 'Enregistrement…',
      passwordMismatch: 'Les nouveaux mots de passe ne correspondent pas',
      passwordTooShort: 'Le nouveau mot de passe doit contenir au moins 8 caractères',
      passwordUpdated: 'Mot de passe mis à jour'
    };
  }
  return {
    connectionsTitle: 'Bağlantılar',
    googleTitle: 'Google',
    googleConnectedNote: auth.user?.email || '',
    googleDisconnectedNote: 'Hesabına Google ile giriş yapabilmeyi buradan aktifleştirebilirsin.',
    connectedBadge: 'Bağlı',
    connectGoogle: 'Google ile girişi aktifleştir',
    connectingGoogle: 'Yönlendiriliyor…',
    passwordTitle: hasPassword.value ? 'Şifre Değiştir' : 'Şifre Oluştur',
    currentPassword: 'Mevcut şifre',
    newPassword: 'Yeni şifre',
    confirmPassword: 'Yeni şifre (tekrar)',
    passwordHint: 'En az 8 karakter',
    savePassword: hasPassword.value ? 'Şifreyi güncelle' : 'Şifreyi kaydet',
    savingPassword: 'Kaydediliyor…',
    passwordMismatch: 'Yeni şifreler eşleşmiyor',
    passwordTooShort: 'Yeni şifre en az 8 karakter olmalıdır',
    passwordUpdated: 'Şifre güncellendi'
  };
});

async function connectGoogleAccount() {
  if (connectingGoogle.value) return;
  connectingGoogle.value = true;
  try {
    const res = await getGoogleAuthUrl({
      role: auth.user?.role || 'candidate',
      redirect: '/account'
    });
    if (res?.url) {
      window.location.href = res.url;
    }
  } catch (error) {
    ElMessage.error(error.message);
    connectingGoogle.value = false;
  }
}

async function submitPasswordChange() {
  if (savingPassword.value) return;
  if (!isPasswordStrong(passwordForm.newPassword)) {
    ElMessage.warning(
      locale.value === 'en'
        ? 'Password must be at least 8 characters with uppercase, lowercase, number, and symbol (no spaces).'
        : 'Şifre en az 8 karakter olmalı; büyük harf, küçük harf, rakam ve özel karakter içermeli (boşluksuz).'
    );
    return;
  }
  if (hasPassword.value && passwordForm.newPassword === passwordForm.currentPassword) {
    ElMessage.warning(
      locale.value === 'en'
        ? 'New password cannot be the same as your current password.'
        : 'Yeni şifre mevcut şifreyle aynı olamaz.'
    );
    return;
  }
  if (passwordForm.newPassword !== passwordForm.confirmPassword) {
    ElMessage.warning(securityCopy.value.passwordMismatch);
    return;
  }
  savingPassword.value = true;
  try {
    const updatedUser = await changePassword({
      currentPassword: hasPassword.value ? passwordForm.currentPassword : '',
      newPassword: passwordForm.newPassword
    });
    if (updatedUser) {
      auth.setUser(auth.user ? { ...auth.user, ...updatedUser } : updatedUser);
    }
    passwordForm.currentPassword = '';
    passwordForm.newPassword = '';
    passwordForm.confirmPassword = '';
    ElMessage.success(securityCopy.value.passwordUpdated);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    savingPassword.value = false;
  }
}
const legalOpen = ref(false);
const legalDoc = ref('kvkk');

function openLegal(doc) {
  legalDoc.value = doc;
  legalOpen.value = true;
}

const footerCopy = computed(() => {
  const loc = locale.value;
  if (loc === 'en') {
    return {
      sectionTitle: 'Platform & Legal',
      subtitle: 'Smart Talent & Career Bridge',
      desc: 'A transparent, competency-based matching platform for candidates and employers.',
      general: 'General',
      home: 'Home',
      help: 'Help Center',
      profile: 'Profile',
      audience: 'Candidates & Employers',
      exploreJobs: 'Explore Jobs',
      createCv: 'My Profile',
      postJob: 'Post a Job',
      legal: 'Legal',
      kvkk: 'KVKK Privacy Notice',
      terms: 'Terms of Use',
      privacy: 'Privacy & Cookies',
      imprint: 'Imprint',
      bottom: 'JoBridge © 2026 · Smart Talent & Career Bridge',
      country: 'Türkiye'
    };
  }
  if (loc === 'zh') {
    return {
      sectionTitle: '平台与法律信息',
      subtitle: '智能人才与职业桥梁',
      desc: '面向求职者与雇主的透明化能力匹配平台。',
      general: '常规',
      home: '首页',
      help: '帮助中心',
      profile: '个人资料',
      audience: '求职者与雇主',
      exploreJobs: '浏览职位',
      createCv: '我的个人资料',
      postJob: '发布职位',
      legal: '法律条款',
      kvkk: 'KVKK 隐私声明',
      terms: '使用条款',
      privacy: '隐私与 Cookie',
      imprint: '版权说明',
      bottom: 'JoBridge © 2026 · 智能人才与职业桥梁',
      country: '土耳其'
    };
  }
  if (loc === 'hi') {
    return {
      sectionTitle: 'प्लेटफ़ॉर्म और कानूनी जानकारी',
      subtitle: 'स्मार्ट टैलेंट और करियर ब्रिज',
      desc: 'उम्मीदवारों और नियोक्ताओं के लिए पारदर्शी, कौशल-आधारित मिलान प्लेटफ़ॉर्म।',
      general: 'सामान्य',
      home: 'होम',
      help: 'सहायता केंद्र',
      profile: 'प्रोफ़ाइल',
      audience: 'उम्मीदवार और नियोक्ता',
      exploreJobs: 'नौकरियाँ खोजें',
      createCv: 'मेरी प्रोफ़ाइल',
      postJob: 'नौकरी पोस्ट करें',
      legal: 'कानूनी',
      kvkk: 'KVKK गोपनीयता सूचना',
      terms: 'उपयोग की शर्तें',
      privacy: 'गोपनीयता और कुकीज़',
      imprint: 'विवरण',
      bottom: 'JoBridge © 2026 · स्मार्ट टैलेंट और करियर ब्रिज',
      country: 'तुर्किये'
    };
  }
  if (loc === 'es') {
    return {
      sectionTitle: 'Plataforma y Legal',
      subtitle: 'Puente Inteligente de Talento y Carrera',
      desc: 'Una plataforma transparente de emparejamiento por competencias para candidatos y empleadores.',
      general: 'General',
      home: 'Inicio',
      help: 'Centro de ayuda',
      profile: 'Perfil',
      audience: 'Candidatos y Empleadores',
      exploreJobs: 'Explorar empleos',
      createCv: 'Mi Perfil',
      postJob: 'Publicar empleo',
      legal: 'Legal',
      kvkk: 'Aviso de privacidad KVKK',
      terms: 'Términos de uso',
      privacy: 'Privacidad y cookies',
      imprint: 'Aviso legal',
      bottom: 'JoBridge © 2026 · Puente Inteligente de Talento y Carrera',
      country: 'Turquía'
    };
  }
  if (loc === 'fr') {
    return {
      sectionTitle: 'Plateforme & Mentions légales',
      subtitle: 'Passerelle Intelligente Talents & Carrières',
      desc: 'Une plateforme transparente de mise en relation par compétences pour candidats et employeurs.',
      general: 'Général',
      home: 'Accueil',
      help: "Centre d'aide",
      profile: 'Profil',
      audience: 'Candidats & Employeurs',
      exploreJobs: 'Explorer les offres',
      createCv: 'Mon Profil',
      postJob: 'Publier une offre',
      legal: 'Légal',
      kvkk: 'Notice de confidentialité KVKK',
      terms: "Conditions d'utilisation",
      privacy: 'Confidentialité & Cookies',
      imprint: 'Mentions légales',
      bottom: 'JoBridge © 2026 · Passerelle Intelligente Talents & Carrières',
      country: 'Turquie'
    };
  }
  return {
    sectionTitle: 'Platform & Yasal',
    subtitle: 'Akıllı Yetenek ve Kariyer Köprüsü',
    desc: 'Adaylar ve işverenler için şeffaf, yetkinlik bazlı eşleşme platformu.',
    general: 'Genel',
    home: 'Ana Sayfa',
    help: 'Yardım Merkezi',
    profile: 'Profil',
    audience: 'Adaylar & İşverenler',
    exploreJobs: 'İlanları Keşfet',
    createCv: 'Profilim',
    postJob: 'İlan Yayınla',
    legal: 'Yasal',
    kvkk: 'KVKK Aydınlatma Metni',
    terms: 'Kullanım Koşulları',
    privacy: 'Gizlilik & Çerezler',
    imprint: 'Künye',
    bottom: 'JoBridge © 2026 · Akıllı Yetenek ve Kariyer Köprüsü',
    country: 'Türkiye'
  };
});

const emailingPdf = ref(false);

const exportCopy = computed(() => {
  const loc = locale.value;
  if (loc === 'en') {
    return {
      title: 'Data Report',
      heading: 'Receive your account data by email',
      note: 'Collects your profile, contact info, experience, education, CVs, and applications into a single PDF attachment sent to your email.',
      emailBtn: 'Send via Email',
      emailingBtn: 'Sending…',
      emailDone: `Data report sent to ${auth.user?.email || 'your email'}`
    };
  }
  if (loc === 'zh') {
    return {
      title: '数据报告',
      heading: '通过邮件接收账号数据报告',
      note: '将您的个人资料、联系方式、工作经历、教育背景、简历和申请记录整理为附件发送至您的邮箱。',
      emailBtn: '发送到邮箱',
      emailingBtn: '发送中…',
      emailDone: `数据报告已发送至 ${auth.user?.email || '您的邮箱'}`
    };
  }
  if (loc === 'hi') {
    return {
      title: 'डेटा रिपोर्ट',
      heading: 'अपना डेटा रिपोर्ट ईमेल पर प्राप्त करें',
      note: 'आपकी प्रोफ़ाइल, संपर्क, अनुभव, शिक्षा, सीवी और आवेदन एक फ़ाइल में संकलित होकर आपके ईमेल पर भेजे जाएँगे।',
      emailBtn: 'ईमेल पर भेजें',
      emailingBtn: 'भेजा जा रहा है…',
      emailDone: `डेटा रिपोर्ट ${auth.user?.email || 'आपके ईमेल'} पर भेजी गई`
    };
  }
  if (loc === 'es') {
    return {
      title: 'Informe de datos',
      heading: 'Recibe tus datos por correo electrónico',
      note: 'Reúne tu perfil, contacto, experiencia, formación, CV y postulaciones y los envía a tu correo electrónico.',
      emailBtn: 'Enviar por correo',
      emailingBtn: 'Enviando…',
      emailDone: `Informe enviado a ${auth.user?.email || 'tu correo'}`
    };
  }
  if (loc === 'fr') {
    return {
      title: 'Rapport de données',
      heading: 'Recevoir vos données par e-mail',
      note: 'Rassemble votre profil, coordonnées, expériences, formation, CV et candidatures et les envoie à votre adresse e-mail.',
      emailBtn: 'Envoyer par e-mail',
      emailingBtn: 'Envoi…',
      emailDone: `Rapport envoyé à ${auth.user?.email || 'votre e-mail'}`
    };
  }
  return {
    title: 'Veri Raporu',
    heading: 'Hesap verilerini e-posta ile al',
    note: 'Profil, iletişim, deneyim, eğitim, CV ve başvuru kayıtların toplanıp e-posta adresine gönderilir.',
    emailBtn: 'E-posta ile Gönder',
    emailingBtn: 'Gönderiliyor…',
    emailDone: `Veri raporun ${auth.user?.email || 'e-posta adresine'} gönderildi`
  };
});

async function handleEmailDataPdf() {
  if (emailingPdf.value) return;
  emailingPdf.value = true;
  try {
    await requestAccountDataEmail();
    ElMessage.success(exportCopy.value.emailDone);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    emailingPdf.value = false;
  }
}

const deleteModalOpen = ref(false);
const deletingAccount = ref(false);

const deleteCopy = computed(() => {
  const loc = locale.value;
  if (loc === 'en') {
    return {
      title: 'Delete Account',
      subtitle: 'You\'re going to delete your "Account"',
      tooltip: 'Permanent action. Your profile, CVs, applications, and messages will be erased.',
      infoLabel: 'Info',
      cancel: 'No, keep it.',
      confirm: 'Yes, Delete!'
    };
  }
  if (loc === 'zh') {
    return {
      title: '删除账号',
      subtitle: '您即将删除您的“账号”',
      tooltip: '此操作不可撤销。您的资料、简历、申请和消息将被永久删除。',
      infoLabel: '详情',
      cancel: '不了，保留账号',
      confirm: '确认删除！'
    };
  }
  if (loc === 'hi') {
    return {
      title: 'खाता हटाएँ',
      subtitle: 'आप अपना "खाता" स्थायी रूप से हटाने जा रहे हैं',
      tooltip: 'यह स्थायी है। आपकी प्रोफ़ाइल, सीवी, आवेदन और संदेश हमेशा के लिए हटा दिए जाएँगे।',
      infoLabel: 'जानकारी',
      cancel: 'नहीं, इसे रखें।',
      confirm: 'हाँ, हटाएँ!'
    };
  }
  if (loc === 'es') {
    return {
      title: 'Eliminar cuenta',
      subtitle: 'Vas a eliminar tu "Cuenta"',
      tooltip: 'Acción permanente. Se borrarán tu perfil, CVs, postulaciones y mensajes.',
      infoLabel: 'Información',
      cancel: 'No, mantenerla.',
      confirm: 'Sí, ¡eliminar!'
    };
  }
  if (loc === 'fr') {
    return {
      title: 'Supprimer le compte',
      subtitle: 'Vous allez supprimer votre « Compte »',
      tooltip: 'Action définitive. Votre profil, CV, candidatures et messages seront supprimés.',
      infoLabel: 'Info',
      cancel: 'Non, le garder.',
      confirm: 'Oui, supprimer !'
    };
  }
  return {
    title: 'Hesabı Sil',
    subtitle: '"Hesabınızı" kalıcı olarak silmek üzeresiniz',
    tooltip: "Bu işlem geri alınamaz. Profilin, CV'lerin, başvuruların ve mesajların kalıcı olarak silinir.",
    infoLabel: 'Bilgi',
    cancel: 'Hayır, kalsın.',
    confirm: 'Evet, Sil!'
  };
});

const deletePassword = ref('');
const deletePasswordShown = ref(false);
const deleteOtp = ref('');
const deleteOtpSent = ref(false);
const deleteSendingCode = ref(false);
const deleteError = ref('');
const deleteCooldown = ref(0);
let deleteCooldownTimer = null;

const hasPasswordAccount = computed(() => Boolean(auth.user?.hasPassword));

function stopDeleteCooldown() {
  if (deleteCooldownTimer) {
    window.clearInterval(deleteCooldownTimer);
    deleteCooldownTimer = null;
  }
}

function startDeleteCooldown(seconds = 180) {
  stopDeleteCooldown();
  deleteCooldown.value = Math.max(0, Number(seconds) || 0);
  if (!deleteCooldown.value) return;
  deleteCooldownTimer = window.setInterval(() => {
    if (deleteCooldown.value <= 1) {
      deleteCooldown.value = 0;
      stopDeleteCooldown();
    } else {
      deleteCooldown.value -= 1;
    }
  }, 1000);
}

onBeforeUnmount(stopDeleteCooldown);

function openDeleteModal() {
  deletePassword.value = '';
  deletePasswordShown.value = false;
  deleteOtp.value = '';
  deleteOtpSent.value = false;
  deleteError.value = '';
  deleteModalOpen.value = true;
  if (!hasPasswordAccount.value && deleteCooldown.value === 0) {
    sendDeleteOtpCode();
  }
}

async function sendDeleteOtpCode() {
  if (deleteSendingCode.value || deleteCooldown.value > 0) return;
  deleteSendingCode.value = true;
  deleteError.value = '';
  try {
    const res = await requestAccountDeleteCode();
    deleteOtpSent.value = true;
    startDeleteCooldown(res?.cooldownSeconds ?? 180);
    ElMessage.success(t('account.deleteOtpSent'));
  } catch (error) {
    deleteError.value = error?.message || t('verify.sendFailed');
  } finally {
    deleteSendingCode.value = false;
  }
}

async function confirmDeleteAccount() {
  if (deletingAccount.value) return;
  deleteError.value = '';

  let payload;
  if (hasPasswordAccount.value) {
    if (!deletePassword.value) {
      deleteError.value = t('account.deletePwdRequired');
      return;
    }
    payload = { password: deletePassword.value };
  } else {
    if (!/^\d{6}$/.test(deleteOtp.value)) {
      deleteError.value = t('account.deleteOtpRequired');
      return;
    }
    payload = { code: deleteOtp.value };
  }

  deletingAccount.value = true;
  try {
    await deleteAccount(payload);
    deleteModalOpen.value = false;
    auth.logout({ clearHint: true });
    ElMessage.success(t('account.deleted'));
    router.push({ name: 'login' });
  } catch (error) {
    deleteError.value = error?.message || t('account.deleteFailed');
    ElMessage.error(deleteError.value);
  } finally {
    deletingAccount.value = false;
  }
}
</script>

<template>
  <div class="page page--form">
    <div class="stack account-cards-stack">
      <section v-if="auth.isCandidate" class="account-section">
        <div class="section-header">
          <h2 class="panel__title">Akademik Hesap</h2>
        </div>
        <div class="section-box account-row">
          <div>
            <strong>{{ auth.isAcademic ? 'Akademik hesap etkin' : 'Akademik hesaba geç' }}</strong>
            <p class="form-note">
              {{
                auth.isAcademic
                  ? 'Profil sayfanda mesleki bilgilerinin altında akademik kimlik, araştırma alanları ve yayınların birlikte görünür.'
                  : 'Etkinleştirdiğinde profil sayfana akademik unvan, ORCID, araştırma alanları ve yayınlar bölümleri eklenir.'
              }}
            </p>
          </div>
          <button
            type="button"
            class="btn"
            :class="auth.isAcademic ? 'btn--ghost' : 'btn--primary'"
            :disabled="togglingAcademic"
            @click="toggleAcademicAccount"
          >
            {{
              togglingAcademic
                ? 'Güncelleniyor…'
                : auth.isAcademic
                  ? 'Standart hesaba dön'
                  : 'Akademik hesaba geç'
            }}
          </button>
        </div>
      </section>

      <section class="account-section">
        <div class="section-header">
          <h2 class="panel__title">{{ securityCopy.connectionsTitle }}</h2>
        </div>
        <div class="section-box account-row">
          <div class="account-connection-info">
            <span class="account-connection-icon" aria-hidden="true">
              <img src="../assets/google-logo.svg" alt="" width="22" height="22" />
            </span>
            <div>
              <strong>{{ securityCopy.googleTitle }}</strong>
              <p v-if="!isGoogleAccount || securityCopy.googleConnectedNote" class="form-note">
                {{ isGoogleAccount ? securityCopy.googleConnectedNote : securityCopy.googleDisconnectedNote }}
              </p>
            </div>
          </div>
          <span v-if="isGoogleAccount" class="account-connected-status">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            <span>{{ securityCopy.connectedBadge }}</span>
          </span>
          <button
            v-else
            type="button"
            class="btn btn--ghost"
            :disabled="connectingGoogle"
            @click="connectGoogleAccount"
          >
            {{ connectingGoogle ? securityCopy.connectingGoogle : securityCopy.connectGoogle }}
          </button>
        </div>
      </section>

      <section class="account-section">
        <div class="section-header">
          <h2 class="panel__title">{{ securityCopy.passwordTitle }}</h2>
        </div>
        <form class="section-box stack-sm" @submit.prevent="submitPasswordChange">
          <div v-if="hasPassword" class="password-current-row">
            <label class="field">
              <span class="field__label">{{ securityCopy.currentPassword }}</span>
              <input
                v-model="passwordForm.currentPassword"
                class="input"
                type="password"
                autocomplete="current-password"
                required
              />
            </label>
          </div>
          <div class="field-grid">
            <label class="field">
              <span class="field__label">{{ securityCopy.newPassword }}</span>
              <input
                v-model="passwordForm.newPassword"
                class="input"
                type="password"
                minlength="8"
                maxlength="72"
                autocomplete="new-password"
                :placeholder="securityCopy.passwordHint"
                required
              />
            </label>
            <label class="field">
              <span class="field__label">{{ securityCopy.confirmPassword }}</span>
              <input
                v-model="passwordForm.confirmPassword"
                class="input"
                type="password"
                minlength="8"
                maxlength="72"
                autocomplete="new-password"
                required
              />
            </label>
          </div>
          <PasswordRules :password="passwordForm.newPassword" :locale="locale" />
          <div style="display: flex; justify-content: flex-end">
            <button type="submit" class="btn btn--accent" :disabled="savingPassword">
              {{ savingPassword ? securityCopy.savingPassword : securityCopy.savePassword }}
            </button>
          </div>
        </form>
      </section>

      <section class="account-section">
        <div class="section-header">
          <h2 class="panel__title">{{ t('account.appearance') }}</h2>
        </div>
        <div class="section-box account-row">
          <div>
            <strong>{{ t('account.theme') }}</strong>
            <p class="form-note">{{ t('account.themeNote') }}</p>
          </div>
          <div class="mode" role="radiogroup" aria-label="Theme">
            <button type="button" :class="{ 'is-active': theme === 'light' }" @click="setTheme('light', $event)">
              {{ t('account.light') }}
            </button>
            <button type="button" :class="{ 'is-active': theme === 'dark' }" @click="setTheme('dark', $event)">
              {{ t('account.dark') }}
            </button>
          </div>
        </div>
      </section>

      <section class="account-section">
        <div class="section-header">
          <h2 class="panel__title">{{ t('account.language') }}</h2>
        </div>
        <div class="section-box account-row">
          <div>
            <strong>{{ t('account.language') }}</strong>
            <p class="form-note">{{ t('account.languageNote') }}</p>
          </div>
          <div class="account-select-wrap">
            <el-select-v2
              :model-value="locale"
              :options="localeSelectOptions"
              filterable
              :filter-method="filterLocaleOptions"
              style="width: 100%"
              @visible-change="onLocaleDropdownVisibleChange"
              @change="setLocale"
            >
              <template #prefix>
                <span :class="['fi', `fi-${LOCALE_FLAGS[locale] || 'tr'}`, 'locale-flag']" aria-hidden="true"></span>
              </template>
              <template #default="{ item }">
                <span class="locale-option">
                  <span :class="['fi', `fi-${item.flag}`, 'locale-flag']" aria-hidden="true"></span>
                  <span>{{ item.label }}</span>
                  <span v-if="item.localName" class="muted small">({{ item.localName }})</span>
                </span>
              </template>
            </el-select-v2>
          </div>
        </div>
      </section>

      <section class="account-section">
        <div class="section-header">
          <h2 class="panel__title">{{ t('account.timezone') }}</h2>
        </div>
        <div class="section-box account-row">
          <div>
            <strong>{{ t('account.timezone') }} <span v-if="currentTimeInZone" class="muted small">({{ currentTimeInZone }})</span></strong>
            <p class="form-note">{{ t('account.timezoneNote') }}</p>
          </div>
          <div class="account-select-wrap">
            <el-select-v2
              :model-value="timezone"
              :options="timezoneOptions"
              filterable
              :placeholder="t('account.timezonePlaceholder')"
              style="width: 100%"
              @change="setTimezone"
            />
          </div>
        </div>
      </section>

      <section class="account-section">
        <div class="section-header">
          <h2 class="panel__title">{{ dateFormatCopy.title }}</h2>
        </div>
        <div class="section-box account-row">
          <div>
            <strong>{{ dateFormatCopy.title }} <span class="muted small">({{ currentDatePreview }})</span></strong>
            <p class="form-note">{{ dateFormatCopy.note }}</p>
          </div>
          <div class="account-select-wrap">
            <el-select-v2
              :model-value="dateFormat"
              :options="dateFormatOptions"
              filterable
              :placeholder="dateFormatCopy.placeholder"
              style="width: 100%"
              @change="setDateFormat"
            />
          </div>
        </div>
      </section>

      <section class="account-section">
        <div class="section-header">
          <h2 class="panel__title">{{ unitSystemCopy.title }}</h2>
        </div>
        <div class="section-box account-row">
          <div>
            <strong>{{ unitSystemCopy.title }}</strong>
            <p class="form-note">{{ unitSystemCopy.note }}</p>
          </div>
          <div class="mode" role="radiogroup" :aria-label="unitSystemCopy.title">
            <button type="button" :class="{ 'is-active': unitSystem === 'metric' }" @click="setUnitSystem('metric')">
              {{ unitSystemCopy.metric }}
            </button>
            <button type="button" :class="{ 'is-active': unitSystem === 'imperial' }" @click="setUnitSystem('imperial')">
              {{ unitSystemCopy.imperial }}
            </button>
          </div>
        </div>
      </section>

      <section class="account-section">
        <div class="section-header">
          <h2 class="panel__title">{{ exportCopy.title }}</h2>
        </div>
        <div class="section-box account-row">
          <div style="flex: 1; min-width: 220px">
            <strong>{{ exportCopy.heading }}</strong>
            <p class="form-note">{{ exportCopy.note }}</p>
          </div>
          <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
            <button
              type="button"
              class="btn btn--accent"
              :disabled="emailingPdf"
              @click="handleEmailDataPdf"
            >
              {{ emailingPdf ? exportCopy.emailingBtn : exportCopy.emailBtn }}
            </button>
          </div>
        </div>
      </section>

      <section v-if="!auth.isAdmin" class="account-section">
        <div class="section-header">
          <h2 class="panel__title">{{ t('account.dangerZone') }}</h2>
        </div>
        <div class="section-box account-row">
          <p class="muted small">{{ t('account.deleteNote') }}</p>
          <button type="button" class="btn btn--danger" @click="openDeleteModal">{{ t('account.delete') }}</button>
        </div>
      </section>

      <section class="account-section">
        <div class="section-header">
          <h2 class="panel__title">{{ footerCopy.sectionTitle }}</h2>
        </div>
        <div class="section-box account-footer">
          <div class="account-footer__grid">
            <div>
              <BrandLogo :subtitle="footerCopy.subtitle" bare />
              <p class="muted small" style="margin-top: 10px; max-width: 28ch">
                {{ footerCopy.desc }}
              </p>
            </div>

            <div class="landing__footer-col">
              <h4>{{ footerCopy.general }}</h4>
              <router-link to="/">{{ footerCopy.home }}</router-link>
              <router-link to="/help">{{ footerCopy.help }}</router-link>
              <router-link v-if="auth.isCandidate" to="/profile">{{ footerCopy.profile }}</router-link>
            </div>

            <div class="landing__footer-col">
              <h4>{{ footerCopy.audience }}</h4>
              <router-link to="/jobs">{{ footerCopy.exploreJobs }}</router-link>
              <router-link v-if="auth.isCandidate" to="/profile">{{ footerCopy.createCv }}</router-link>
              <router-link :to="auth.isEmployer ? '/jobs/new' : '/employer-start'">{{ footerCopy.postJob }}</router-link>
            </div>

            <div class="landing__footer-col">
              <h4>{{ footerCopy.legal }}</h4>
              <button type="button" @click="openLegal('kvkk')">{{ footerCopy.kvkk }}</button>
              <button type="button" @click="openLegal('terms')">{{ footerCopy.terms }}</button>
              <button type="button" @click="openLegal('privacy')">{{ footerCopy.privacy }}</button>
              <button type="button" @click="openLegal('imprint')">{{ footerCopy.imprint }}</button>
            </div>
          </div>

          <div class="account-footer__bottom">
            <span>{{ footerCopy.bottom }}</span>
            <span>{{ footerCopy.country }}</span>
          </div>
        </div>
      </section>
    </div>

    <LegalModal
      :open="legalOpen"
      :doc-key="legalDoc"
      @close="legalOpen = false"
      @select="legalDoc = $event"
    />

    <el-dialog
      v-model="deleteModalOpen"
      :show-close="false"
      width="min(420px, 92vw)"
      align-center
      class="delete-confirm-dialog"
    >
      <div class="delete-confirm">
        <div class="delete-confirm__icon" aria-hidden="true">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
            <path d="M12 9v4" />
            <path d="M12 17h.01" />
          </svg>
        </div>

        <h3 class="delete-confirm__title">{{ deleteCopy.title }}</h3>

        <p class="delete-confirm__subtitle">
          <span>{{ deleteCopy.subtitle }}</span>
          <span class="delete-info-wrap" tabindex="0" :aria-label="deleteCopy.infoLabel">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4" />
              <path d="M12 8h.01" />
            </svg>
            <span class="delete-info-tooltip" role="tooltip">{{ deleteCopy.tooltip }}</span>
          </span>
        </p>

        <div v-if="hasPasswordAccount" class="delete-reauth">
          <label class="delete-reauth__label" for="delete-account-password">
            {{ t('account.deletePwdPrompt') }}
          </label>
          <div class="delete-reauth__password-wrap">
            <input
              id="delete-account-password"
              v-model="deletePassword"
              :type="deletePasswordShown ? 'text' : 'password'"
              class="input"
              :placeholder="t('account.deletePwdPlaceholder')"
              autocomplete="current-password"
              :disabled="deletingAccount"
              @keyup.enter="confirmDeleteAccount"
            />
            <PasswordToggleButton v-model="deletePasswordShown" />
          </div>
        </div>

        <div v-else class="delete-reauth">
          <p class="delete-reauth__label">
            {{ t('account.deleteOtpPrompt', { email: auth.user?.email || '' }) }}
          </p>
          <div class="delete-reauth__otp">
            <OtpCodeInput
              v-model="deleteOtp"
              :disabled="deletingAccount"
              :has-error="Boolean(deleteError)"
              @complete="confirmDeleteAccount"
            />
          </div>
          <button
            type="button"
            class="btn btn--sm btn--ghost delete-reauth__send"
            :disabled="deleteSendingCode || deleteCooldown > 0 || deletingAccount"
            @click="sendDeleteOtpCode"
          >
            {{
              deleteSendingCode
                ? t('verify.sendingBtn')
                : deleteCooldown > 0
                  ? t('verify.resendCooldown', { s: deleteCooldown })
                  : deleteOtpSent
                    ? t('verify.resendBtn')
                    : t('verify.sendBtn')
            }}
          </button>
        </div>

        <p v-if="deleteError" class="delete-reauth__error" role="alert">{{ deleteError }}</p>

        <div class="delete-confirm__actions">
          <button
            type="button"
            class="delete-btn delete-btn--cancel"
            :disabled="deletingAccount"
            @click="deleteModalOpen = false"
          >
            {{ deleteCopy.cancel }}
          </button>
          <button
            type="button"
            class="delete-btn delete-btn--danger"
            :disabled="deletingAccount || (hasPasswordAccount ? !deletePassword : !/^\d{6}$/.test(deleteOtp))"
            @click="confirmDeleteAccount"
          >
            {{ deletingAccount ? '...' : deleteCopy.confirm }}
          </button>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<style scoped>
.account-cards-stack {
  gap: 6px;
}

.account-section {
  padding: 10px 20px;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.section-box {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-surface);
  box-shadow: var(--shadow-xs);
  padding: 14px 16px;
}

.account-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.account-embedded :deep(.panel) {
  background: transparent;
  border: 0;
  box-shadow: none;
  padding: 0;
}

.account-embedded :deep(.panel__head) {
  padding: 0;
  margin-bottom: 10px;
  border: 0;
}

.account-embedded :deep(.panel__body) {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-surface);
  box-shadow: var(--shadow-xs);
  padding: 14px 16px;
}

.account-footer {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.account-footer__grid {
  display: grid;
  grid-template-columns: 1.3fr repeat(3, minmax(0, 1fr));
  gap: 24px;
}

.account-footer__bottom {
  border-top: 1px solid var(--line);
  padding-top: 14px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 20px;
  font-size: 0.82rem;
  color: var(--muted);
}

.account-connection-info {
  display: flex;
  align-items: center;
  gap: 12px;
}

.account-connection-icon {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  background: transparent;
  border: 0;
}

.account-connected-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.84rem;
  font-weight: 500;
  color: var(--success);
}

:global(.delete-confirm-dialog .el-dialog__header) {
  display: none;
}

.delete-confirm {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 12px 6px 4px;
}

.delete-confirm__icon {
  width: 48px;
  height: 48px;
  background: transparent;
  color: var(--danger);
  display: grid;
  place-items: center;
  margin-bottom: 12px;
}

.account-select-wrap {
  width: 240px;
  max-width: 100%;
  flex-shrink: 0;
}

.locale-option {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.locale-flag {
  width: 18px;
  height: 13px;
  border-radius: 3px;
  background-size: cover;
  flex-shrink: 0;
}

.password-current-row {
  max-width: calc(50% - 6px);
}

@media (max-width: 640px) {
  .password-current-row {
    max-width: 100%;
  }
}

.delete-confirm__title {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--ink);
}

.delete-confirm__subtitle {
  margin: 8px 0 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 0.9rem;
  color: var(--muted);
}

.delete-info-wrap {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 999px;
  color: var(--muted);
  cursor: help;
  transition: color 140ms ease;
}

.delete-info-wrap:hover,
.delete-info-wrap:focus-visible {
  color: var(--ink);
  outline: none;
}

.delete-info-tooltip {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%) translateY(4px);
  width: min(260px, 76vw);
  padding: 9px 11px;
  border-radius: var(--radius-control);
  background: var(--surface);
  border: 1px solid var(--line-strong);
  box-shadow: var(--shadow-sm);
  color: var(--ink);
  font-size: 0.78rem;
  line-height: 1.4;
  text-align: center;
  opacity: 0;
  pointer-events: none;
  z-index: 20;
  transition: opacity 150ms ease, transform 150ms ease;
}

.delete-info-wrap:hover .delete-info-tooltip,
.delete-info-wrap:focus-visible .delete-info-tooltip {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
}

.delete-confirm__actions {
  margin-top: 22px;
  width: 100%;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.delete-btn {
  padding: 10px 14px;
  border-radius: var(--radius-control);
  border: 0;
  font-size: 0.88rem;
  font-weight: 600;
  cursor: pointer;
  transition: opacity 140ms ease, transform 140ms ease, background 140ms ease;
}

.delete-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.delete-btn--cancel {
  background: var(--surface-2);
  color: var(--ink);
  border: 1px solid var(--line);
}

.delete-btn--cancel:hover:not(:disabled) {
  background: var(--line);
}

.delete-btn--danger {
  background: var(--danger);
  color: #ffffff;
}

.delete-btn--danger:hover:not(:disabled) {
  opacity: 0.92;
}

.delete-reauth {
  margin-top: 16px;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
  text-align: left;
}

.delete-reauth__label {
  margin: 0;
  font-size: 0.82rem;
  color: var(--ink-2);
  text-align: center;
}

.delete-reauth__password-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.delete-reauth__password-wrap .input {
  width: 100%;
  padding-right: 40px;
}

.delete-reauth__password-wrap :deep(.password-toggle) {
  position: absolute;
  right: 6px;
}

.delete-reauth__send {
  align-self: center;
}

.delete-reauth__otp {
  margin-top: 4px;
}

.delete-reauth__error {
  margin: 8px 0 0;
  font-size: 0.8rem;
  color: var(--danger);
  text-align: center;
}

@media (max-width: 820px) {
  .account-footer__grid {
    grid-template-columns: 1fr;
  }
}
</style>
