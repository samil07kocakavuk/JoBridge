<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '../stores/auth';
import { getGoogleAuthUrl, listApplications, listCvs, listJobs } from '../api';
import StatusPill from '../components/StatusPill.vue';
import EmptyState from '../components/EmptyState.vue';
import BrandLogo from '../components/BrandLogo.vue';
import ThemeToggle from '../components/ThemeToggle.vue';
import LegalModal from '../components/LegalModal.vue';

const auth = useAuthStore();
const router = useRouter();

const loading = ref(false);
const cvs = ref([]);
const applications = ref([]);
const jobs = ref([]);

const platformPillars = [
  {
    key: 'matching',
    tab: 'Akıllı Eşleşme',
    badge: 'Eşleşme Motoru',
    title: 'Her başvuru için şeffaf, ölçülebilir uyum puanı',
    description:
      'JoBridge; açık pozisyonları tek standartta normalize eder. Adayın yetkinlikleri, özgeçmiş metni ve deneyimi ağırlıklandırılarak 100 üzerinden net bir puan üretilir.',
    highlights: [
      'Yetkinlik, metin ve deneyim bazlı 3 katmanlı puanlama',
      'Başvuru öncesi gerçekçi uygunluk ve sıralama görünürlüğü',
      'İşveren havuzunda adayları en yüksek uyumdan başlayarak listeleme'
    ],
    metrics: [
      { label: 'Yetkinlik Örtüşmesi', value: '94%', tone: 'success' },
      { label: 'Deneyim Uyumu', value: '88%', tone: 'info' },
      { label: 'Genel Eşleşme', value: '92 / 100', tone: 'success' }
    ]
  },
  {
    key: 'cv',
    tab: 'CV & Gap Analizi',
    badge: 'Aday Stüdyosu',
    title: 'Özgeçmişinizi hedef pozisyona göre güçlendirin',
    description:
      'PDF veya DOCX formatındaki CV’nizi saniyeler içinde yapılandırılmış profile dönüştürün. Hedeflediğiniz ilana göre eksik kalan yetkinlikleri Gap Raporu ile tespit edin ve AI adaptasyon önerilerini uygulayın.',
    highlights: [
      'Otomatik PDF / DOCX ayrıştırma ve canlı CV önizleme',
      'İlana özel eksik yetkinlik (Gap) raporu ve gelişim önerileri',
      'Tek tıkla ilana uyarlanmış özet ve teknik beceri düzenleme'
    ],
    metrics: [
      { label: 'Ayrıştırma Süresi', value: '< 3 sn', tone: 'info' },
      { label: 'Tespit Edilen Eksik', value: '2 Alan', tone: 'warning' },
      { label: 'Skor Artışı', value: '+14 Puan', tone: 'success' }
    ]
  },
  {
    key: 'hiring',
    tab: 'İşe Alım & Meet',
    badge: 'İşveren Akışı',
    title: 'Aday değerlendirmeden mülakata kesintisiz süreç',
    description:
      'Başvuran adayların teknik test sonuçlarını, uyum karnelerini ve mesaj geçmişini tek ekranda inceleyin. Kısa listeye aldığınız adaylarla doğrudan Google Meet görüşmesi planlayın.',
    highlights: [
      'Otomatik teknik doğrulama testleri ve detaylı aday karnesi',
      'Gerçek zamanlı aday-işveren mesajlaşması ve bildirimler',
      'Google Meet entegrasyonuyla tek tıkla takvim ve bağlantı oluşturma'
    ],
    metrics: [
      { label: 'Değerlendirme Hızı', value: '3.2x', tone: 'success' },
      { label: 'Kısa Liste Kalitesi', value: '%91', tone: 'success' },
      { label: 'Mülakat Planlama', value: 'Tek Tık', tone: 'info' }
    ]
  }
];

const activePillarKey = ref('matching');
const openFaqIndex = ref(0);
const showAllCategories = ref(false);
const legalOpen = ref(false);
const legalDoc = ref('kvkk');
const heroSearch = reactive({ q: '', city: '' });

function submitHeroSearch() {
  const query = {};
  if (heroSearch.q.trim()) query.q = heroSearch.q.trim();
  if (heroSearch.city.trim()) query.city = heroSearch.city.trim();
  router.push({ name: 'jobs', query });
}

const jobCategories = [
  'Mühendislik',
  'Frontend Geliştirme',
  'Backend & Node.js',
  'Veri Bilimi & AI',
  'Ürün Yönetimi',
  'UI / UX Tasarım',
  'DevOps & Bulut',
  'Staj & Yeni Mezun',
  'Mobil Geliştirme',
  'Siber Güvenlik',
  'Kalite Güvence (QA)',
  'İş Geliştirme',
  'Finans & Analiz',
  'İnsan Kaynakları',
  'Pazarlama & Büyüme',
  'Proje Yönetimi'
];

const visibleCategories = computed(() =>
  showAllCategories.value ? jobCategories : jobCategories.slice(0, 8)
);

function selectCategory(category) {
  router.push({ name: 'jobs', query: { q: category } });
}

async function handleGoogleContinue() {
  try {
    const result = await getGoogleAuthUrl({ role: 'candidate' });
    window.location.href = result.url;
  } catch (error) {
    ElMessage.error(error.message);
  }
}

function openLegal(key) {
  legalDoc.value = key;
  legalOpen.value = true;
}
const activePillar = computed(
  () => platformPillars.find((item) => item.key === activePillarKey.value) ?? platformPillars[0]
);

const statementFeatures = [
  'Yetkinlik bazlı uyum skoru',
  'PDF ve DOCX CV ayrıştırma',
  'İlana özel AI CV adaptasyonu',
  'Eksik yetkinlik (Gap) analizi',
  'Tek tıkla Google Meet mülakatı',
  'Teknik doğrulama testleri'
];

const audienceCards = [
  {
    role: 'Adaylar',
    headline: 'Kariyerinizi şansa değil, net verilere dayandırın',
    description:
      'Birden fazla CV versiyonunu tek yerden yönetin, başvurduğunuz her ilanda neden güçlü olduğunuzu veya hangi yetkinliği tamamlamanız gerektiğini önceden görün.',
    benefits: [
      'Aktif CV ile tüm ilanlarda anlık uyum skoru',
      'İlana göre AI destekli özgeçmiş iyileştirme',
      'Başvuru, teknik test ve mülakat takibi'
    ]
  },
  {
    role: 'İşverenler',
    headline: 'Yüzlerce başvuru arasında doğru adayı ilk bakışta seçin',
    description:
      'İlanlarınızı dakikalar içinde yayınlayın; gelen adayları rastgele sırayla değil, pozisyon gereksinimlerine göre hesaplanmış uyum skoruyla değerlendirin.',
    benefits: [
      'Skora göre sıralı, filtrelenebilir aday havuzu',
      'Aday karnesi üzerinden güçlü/eksik yön analizi',
      'AI asistan ile doğal dilden hızlı ilan oluşturma'
    ]
  },
  {
    role: 'İK & Mülakat Ekipleri',
    headline: 'Tüm değerlendirme ve görüşme trafiğini tek merkezde toplayın',
    description:
      'Dağınık e-postalar ve harici tablolar yerine teknik testleri, aday mesajlaşmalarını ve Google Meet görüşme bağlantılarını tek bir iş akışında birleştirin.',
    benefits: [
      'Google Meet ve Calendar ile otomatik mülakat linki',
      'Pozisyona özel teknik doğrulama testleri',
      'Ekip içi durum takibi ve analitik raporlama'
    ]
  }
];

const faqItems = [
  {
    question: 'JoBridge nasıl çalışır?',
    answer:
      'Adaylar PDF/DOCX özgeçmişlerini yükleyip saniyeler içinde profil oluşturur; sistem açık pozisyonları analiz ederek en uyumlu fırsatları sıralar. İşverenler ise gelen başvuruları uyum skoruna göre inceleyip tek merkezden ilerler.'
  },
  {
    question: 'AI Eşleşme ve uyum skoru nasıl hesaplanır?',
    answer:
      'Her ilan için yetkinlik örtüşmesi, metin benzerliği ve deneyim uyumu ayrı ayrı ölçülür. 100 üzerinden net bir uyum skorunun yanında eksik yetkinlikleri gösteren bir Gap Raporu ve AI CV adaptasyon önerileri sunulur.'
  },
  {
    question: 'JoBridge kimler için uygundur?',
    answer:
      'Doğru pozisyona odaklanmak isteyen adaylar, nitelikli aday havuzunu hızlıca filtrelemek isteyen işverenler ve teknik test ile mülakat takvimini tek akışta yönetmek isteyen İK ekipleri için tasarlanmıştır.'
  },
  {
    question: 'Google Meet ve teknik değerlendirme süreci nasıl işler?',
    answer:
      'İşverenler Google Meet entegrasyonuyla doğrudan uygulama içinden mülakat planlayabilir ve adaylara otomatik görüşme bağlantısı iletebilir. Ayrıca pozisyona özel teknik doğrulama testleri de aynı akışta takip edilir.'
  }
];

function toggleFaq(index) {
  openFaqIndex.value = openFaqIndex.value === index ? -1 : index;
}

let revealObserver = null;

function setupRevealObserver() {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return;
  const elements = document.querySelectorAll('.landing__reveal');
  if (!elements.length) return;
  revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver?.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.14 }
  );
  for (const el of elements) revealObserver.observe(el);
}

const displayName = computed(() => {
  const raw = auth.user?.name?.trim();
  if (!raw || raw === 'candidate' || raw === 'employer') return auth.isEmployer ? 'İşveren' : 'Aday';
  return raw.split(' ')[0];
});

const activeCv = computed(() => cvs.value.find((cv) => cv.isActive) ?? cvs.value[0] ?? null);
const shortlistedCount = computed(
  () => applications.value.filter((item) => ['shortlisted', 'interview'].includes(item.status)).length
);
const interviewCount = computed(
  () => applications.value.filter((item) => item.status === 'interview').length
);
const ownJobs = computed(() => jobs.value.filter((job) => job.employerId === auth.user?.id));
const openOwnJobs = computed(() => ownJobs.value.filter((job) => job.status === 'open').length);
const closedOwnJobs = computed(() => ownJobs.value.filter((job) => job.status === 'closed').length);
const latestJobs = computed(() => jobs.value.slice(0, 4));
const recentApplications = computed(() => applications.value.slice(0, 4));

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('tr-TR');
}

async function loadCandidate() {
  const [cvResult, applicationResult, jobResult] = await Promise.all([
    listCvs().catch(() => []),
    listApplications().catch(() => []),
    listJobs().catch(() => [])
  ]);
  cvs.value = cvResult;
  applications.value = applicationResult;
  jobs.value = jobResult;
}

async function loadEmployer() {
  jobs.value = await listJobs().catch(() => []);
}

onMounted(async () => {
  if (!auth.isAuthenticated) {
    setupRevealObserver();
    return;
  }
  loading.value = true;
  try {
    if (auth.isCandidate) await loadCandidate();
    else await loadEmployer();
  } finally {
    loading.value = false;
  }
});

onBeforeUnmount(() => {
  if (revealObserver) {
    revealObserver.disconnect();
    revealObserver = null;
  }
});
</script>

<template>
  <div v-if="!auth.isAuthenticated" class="landing">
    <header class="landing__header">
      <div class="landing__nav">
        <div class="landing__nav-spacer" aria-hidden="true"></div>

        <BrandLogo subtitle="" bare />

        <div class="landing__nav-actions">
          <ThemeToggle />
          <router-link to="/login" class="btn btn--ghost">Giriş yap</router-link>
          <router-link to="/login" class="btn btn--primary">Hemen başla</router-link>
        </div>
      </div>
    </header>

    <section class="landing__hero-band">
      <div class="landing__hero-pattern" aria-hidden="true"></div>
      <div class="landing__hero-inner">
        <div class="landing__hero-center">
          <h1 class="landing__title" style="margin-top: 0">
            Yeteneğini keşfet.<br />
            Doğru ekiple eşleş.<br />
            Kariyerine yön ver.
          </h1>
          <p class="landing__desc">
            Özgeçmişinizi yapılandırın, canlı ilanlarla yetkinlik bazlı eşleşin ve
            başvurudan Google Meet mülakatına kadar tüm süreci tek merkezden yönetin.
          </p>

          <form class="landing__hero-search" role="search" @submit.prevent="submitHeroSearch">
            <label class="landing__hero-search-field">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                v-model="heroSearch.q"
                type="search"
                aria-label="Pozisyon, yetkinlik veya şirket"
                placeholder="Pozisyon, yetkinlik veya şirket"
              />
            </label>
            <span class="landing__hero-search-sep" aria-hidden="true"></span>
            <label class="landing__hero-search-field landing__hero-search-field--city">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <input
                v-model="heroSearch.city"
                type="text"
                aria-label="Şehir veya Uzaktan"
                placeholder="Şehir veya Uzaktan"
              />
            </label>
            <button type="submit" class="landing__hero-search-btn">İlan Ara</button>
          </form>

          <div class="landing__cta">
            <button type="button" class="btn btn--hero-light" @click="handleGoogleContinue">
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.58-5.15 3.58-8.84z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.87-3.01c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.11A12 12 0 0 0 12 24z" />
                <path fill="#FBBC05" d="M5.27 14.27A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.27V6.62H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.38l4-3.11z" />
                <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.62l4 3.11c.95-2.85 3.6-4.96 6.73-4.96z" />
              </svg>
              Google ile devam et
            </button>
            <router-link :to="{ name: 'login', query: { mode: 'register' } }" class="btn btn--hero-glass">
              E-posta ile katıl
            </router-link>
          </div>
          <p class="landing__hero-human">
            JoBridge’de yeni misin?
            <router-link :to="{ name: 'login', query: { mode: 'register' } }">Hemen katıl</router-link>
            · Zaten hesabın var mı?
            <router-link to="/login">Giriş yap</router-link>
          </p>
        </div>
      </div>
    </section>

    <section class="landing__statement-band">
      <div class="landing__statement-inner">
        <p class="landing__statement-lead">
          “Doğru yeteneği doğru fırsatla buluşturmak için tasarlanmış akıllı bir platform.”
        </p>
        <ul class="landing__check-grid">
          <li v-for="feature in statementFeatures" :key="feature" class="landing__check-item">
            <span class="landing__check-icon" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
            </span>
            <span>{{ feature }}</span>
          </li>
        </ul>
      </div>
    </section>

    <section class="landing__categories landing__reveal">
      <div class="landing__categories-inner">
        <div class="landing__categories-copy">
          <h2>Sana uygun işi veya stajı bul</h2>
          <p class="muted">
            İlgilendiğin alanı seçerek aktif ilanları ve uyum skorlarını keşfet.
          </p>
        </div>

        <div class="landing__categories-wrap">
          <div class="landing__category-pills">
            <button
              v-for="cat in visibleCategories"
              :key="cat"
              type="button"
              class="landing__category-pill"
              @click="selectCategory(cat)"
            >
              {{ cat }}
            </button>
          </div>
          <button
            type="button"
            class="landing__show-all"
            :aria-expanded="showAllCategories"
            @click="showAllCategories = !showAllCategories"
          >
            {{ showAllCategories ? 'Daha az göster' : 'Tümünü göster' }}
          </button>
        </div>
      </div>
    </section>

    <section class="landing__employer-strip landing__reveal">
      <div class="landing__employer-strip-inner">
        <h2>İlanınızı doğru yeteneklere ulaştırın</h2>
        <router-link to="/employer-start" class="btn btn--primary">Ücretsiz İlan Aç</router-link>
      </div>
    </section>

    <section id="platform" class="landing__platform landing__reveal">
      <div class="landing__platform-head">
        <p class="eyebrow">JoBridge Platform Mimarisi</p>
        <h2>Kariyer ve işe alım süreçleri için uçtan uca altyapı</h2>
      </div>

      <div class="landing__pillar-tabs" role="tablist" aria-label="Platform modülleri">
        <button
          v-for="pillar in platformPillars"
          :key="pillar.key"
          type="button"
          class="landing__pillar-tab"
          :class="{ 'is-active': activePillarKey === pillar.key }"
          @click="activePillarKey = pillar.key"
        >
          {{ pillar.tab }}
        </button>
      </div>

      <div class="landing__pillar-panel">
        <div class="landing__pillar-copy">
          <span class="pill pill--info">{{ activePillar.badge }}</span>
          <h3>{{ activePillar.title }}</h3>
          <p>{{ activePillar.description }}</p>
          <ul class="landing__pillar-list">
            <li v-for="point in activePillar.highlights" :key="point">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
              <span>{{ point }}</span>
            </li>
          </ul>
        </div>

        <div class="landing__pillar-board">
          <div class="landing__pillar-board-head">
            <span>Canlı Sistem Özeti</span>
            <span class="pill pill--success">Aktif Modül</span>
          </div>
          <div class="landing__pillar-metrics">
            <div v-for="metric in activePillar.metrics" :key="metric.label" class="landing__pillar-metric">
              <span class="muted small">{{ metric.label }}</span>
              <strong class="mono">{{ metric.value }}</strong>
            </div>
          </div>
          <div class="landing__pillar-footer">
            <span class="small muted">Güncel açık pozisyonlar</span>
            <router-link to="/login" class="text-link small">Platforma git</router-link>
          </div>
        </div>
      </div>
    </section>

    <section id="roller" class="landing__personas landing__reveal">
      <div class="landing__personas-head">
        <h2>
          Modern kariyer yolculuğundaki
          <span>adaylar, işverenler ve İK ekipleri</span> için.
        </h2>
      </div>

      <div class="landing__audience-grid">
        <article v-for="card in audienceCards" :key="card.role" class="landing__audience-card">
          <span class="pill pill--info">{{ card.role }}</span>
          <h3>{{ card.headline }}</h3>
          <p class="landing__audience-desc">{{ card.description }}</p>
          <ul class="landing__audience-list">
            <li v-for="benefit in card.benefits" :key="benefit">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>
              <span>{{ benefit }}</span>
            </li>
          </ul>
        </article>
      </div>
    </section>

    <section id="sss" class="landing__faq landing__reveal">
      <div class="landing__faq-head">
        <h2>Sık Sorulan Sorular</h2>
      </div>

      <div class="landing__faq-list">
        <div
          v-for="(item, index) in faqItems"
          :key="item.question"
          class="landing__faq-item"
          :class="{ 'is-open': openFaqIndex === index }"
        >
          <button
            type="button"
            class="landing__faq-q"
            :aria-expanded="openFaqIndex === index"
            @click="toggleFaq(index)"
          >
            <span>{{ item.question }}</span>
            <span class="landing__faq-icon" aria-hidden="true">{{ openFaqIndex === index ? '−' : '+' }}</span>
          </button>
          <div v-if="openFaqIndex === index" class="landing__faq-a">
            <p>{{ item.answer }}</p>
          </div>
        </div>
      </div>
    </section>

    <section class="landing__closing landing__reveal">
      <div class="landing__closing-grid">
        <div class="landing__closing-card landing__closing-card--left" aria-hidden="true">
          <span class="landing__float-label">Aday Profili</span>
          <strong>%94 Eşleşme</strong>
          <p>Vue 3 · TypeScript · Node.js</p>
        </div>

        <div class="landing__closing-inner">
          <span class="landing__hero-badge">JoBridge</span>
          <h2>Kariyer köprünü kurmaya hazır mısın?</h2>
          <p>Ücretsiz hesap oluşturun ve saniyeler içinde ilk eşleşmenizi görün.</p>
          <div class="landing__cta">
            <router-link to="/login" class="btn btn--hero-light">Hemen başla</router-link>
            <router-link to="/login" class="btn btn--hero-glass">Giriş yap</router-link>
          </div>
        </div>

        <div class="landing__closing-card landing__closing-card--right" aria-hidden="true">
          <span class="landing__float-label">Mülakat Takvimi</span>
          <strong>Google Meet</strong>
          <p>Tek tıkla görüşme bağlantısı</p>
        </div>
      </div>
    </section>

    <footer class="landing__footer">
      <div class="landing__footer-grid">
        <div>
          <BrandLogo subtitle="Akıllı Yetenek ve Kariyer Köprüsü" bare />
          <p class="muted small" style="margin-top: 12px; max-width: 28ch">
            Adaylar ve işverenler için şeffaf, yetkinlik bazlı eşleşme platformu.
          </p>
        </div>

        <div class="landing__footer-col">
          <h4>Genel</h4>
          <router-link :to="{ name: 'login', query: { mode: 'register' } }">Kayıt Ol</router-link>
          <router-link to="/login">Giriş Yap</router-link>
          <a href="#platform">Platform Mimarisi</a>
          <a href="#sss">Sık Sorulan Sorular</a>
        </div>

        <div class="landing__footer-col">
          <h4>Adaylar & İşverenler</h4>
          <router-link to="/jobs">İlanları Keşfet</router-link>
          <router-link to="/cvs/new">CV Oluştur</router-link>
          <router-link to="/employer-start">İlan Yayınla</router-link>
          <a href="#roller">Kimler İçin?</a>
        </div>

        <div class="landing__footer-col">
          <h4>Yasal</h4>
          <button type="button" @click="openLegal('kvkk')">KVKK Aydınlatma Metni</button>
          <button type="button" @click="openLegal('terms')">Kullanım Koşulları</button>
          <button type="button" @click="openLegal('privacy')">Gizlilik & Çerezler</button>
          <button type="button" @click="openLegal('imprint')">Künye</button>
        </div>
      </div>

      <div class="landing__bottom">
        <span>JoBridge © 2026 · Akıllı Yetenek ve Kariyer Köprüsü</span>
        <span>Türkiye</span>
      </div>
    </footer>

    <LegalModal
      :open="legalOpen"
      :doc-key="legalDoc"
      @close="legalOpen = false"
      @select="legalDoc = $event"
    />
  </div>

  <div v-else-if="auth.isCandidate" class="page">
    <section class="hero">
      <div class="hero__head">
        <div>
          <h1>Hoş geldin, {{ displayName }}</h1>
        </div>
        <div class="hero__actions">
          <router-link to="/cvs" class="btn btn--primary">CV'lerim</router-link>
          <router-link to="/jobs" class="btn">İlanları keşfet</router-link>
        </div>
      </div>
      <div class="hero__foot">
        <p class="lede" style="margin-top: 0">
          CV’lerinizi yönetin, aktif özgeçmişinizle ilan uyum skorlarını görün ve başvurularınızı takip edin.
        </p>
      </div>
    </section>

    <div class="workflow-strip">
      <router-link to="/cvs/new" class="workflow-step">
        <span class="workflow-step__index">Adım 1</span>
        <strong>CV oluştur veya yükle</strong>
        <small>Özgeçmişinizi yükleyin ya da form üzerinden tamamlayın.</small>
      </router-link>
      <router-link to="/jobs" class="workflow-step">
        <span class="workflow-step__index">Adım 2</span>
        <strong>Uygun ilanları bul</strong>
        <small>Açık pozisyonları uyum skoruna göre inceleyin.</small>
      </router-link>
      <router-link to="/applications" class="workflow-step">
        <span class="workflow-step__index">Adım 3</span>
        <strong>Süreci takip et</strong>
        <small>Mülakat, teknik test ve işveren mesajlarını anlık izleyin.</small>
      </router-link>
    </div>

    <div v-if="loading" class="stack-sm" style="margin-top: 20px">
      <div class="skeleton skeleton--line" style="width: 100%"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else>
      <div class="stats">
        <div class="stat">
          <p class="stat__label">CV Sayısı</p>
          <p class="stat__value">{{ cvs.length }}</p>
          <p class="stat__note">{{ activeCv ? 'Aktif CV hazır' : 'Henüz CV yok' }}</p>
        </div>
        <div class="stat">
          <p class="stat__label">Başvurular</p>
          <p class="stat__value">{{ applications.length }}</p>
          <p class="stat__note">Toplam başvuru</p>
        </div>
        <div class="stat">
          <p class="stat__label">Kısa Liste</p>
          <p class="stat__value">{{ shortlistedCount }}</p>
          <p class="stat__note">Olumlu ilerleyen</p>
        </div>
        <div class="stat">
          <p class="stat__label">Mülakat</p>
          <p class="stat__value">{{ interviewCount }}</p>
          <p class="stat__note">Planlanan görüşme</p>
        </div>
      </div>

      <div class="split" style="margin-top: 24px">
        <div class="stack-lg">
          <section>
            <div class="section__head">
              <h2 class="section__title">Son Başvurular</h2>
              <router-link to="/applications" class="text-link small">Tümünü gör</router-link>
            </div>

            <div v-if="recentApplications.length" class="ledger">
              <div
                v-for="application in recentApplications"
                :key="application.id"
                class="ledger__row"
              >
                <span class="ledger__index">{{ application.matchScore }}</span>
                <span class="ledger__body">
                  <router-link
                    class="ledger__title"
                    :to="{ name: 'job-detail', params: { id: application.jobId } }"
                  >
                    {{ application.job?.title ?? 'İlan bulunamadı' }}
                  </router-link>
                  <span class="ledger__meta">
                    <span>{{ application.job?.company ?? '—' }}</span>
                    <span>{{ application.job?.city ?? '—' }}</span>
                    <span>{{ formatDate(application.appliedAt) }}</span>
                  </span>
                  <span v-if="application.interview?.meetLink" style="display: block; margin-top: 8px">
                    <a
                      v-if="!application.interview.joinStatus || application.interview.joinStatus === 'approved'"
                      :href="application.interview.meetLink"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn--sm btn--success"
                    >
                      Meet mülakatına katıl
                    </a>
                    <span v-else-if="application.interview.joinStatus === 'pending'" class="small muted">
                      Meet katılımı işveren onayı bekliyor
                    </span>
                    <span v-else class="small muted">Meet katılımı onaylanmadı</span>
                  </span>
                </span>
                <span class="ledger__aside">
                  <StatusPill :status="application.status" />
                  <span class="mono small muted">{{ application.matchScore }}/100</span>
                </span>
              </div>
            </div>

            <EmptyState
              v-else
              title="Henüz başvurunuz yok"
              text="İlanları inceleyin, aktif CV’nizle eşleşin ve ilk başvurunuzu gönderin."
            >
              <router-link to="/jobs" class="btn btn--primary">İlanlara göz at</router-link>
            </EmptyState>
          </section>

          <section>
            <div class="section__head">
              <h2 class="section__title">Öne Çıkan İlanlar</h2>
              <router-link to="/jobs" class="text-link small">Tüm ilanlar</router-link>
            </div>

            <div v-if="latestJobs.length" class="ledger">
              <router-link
                v-for="(job, index) in latestJobs"
                :key="job.id"
                class="ledger__row"
                :to="{ name: 'job-detail', params: { id: job.id } }"
              >
                <span class="ledger__index">{{ String(index + 1).padStart(2, '0') }}</span>
                <span class="ledger__body">
                  <span class="ledger__title">{{ job.title }}</span>
                  <span class="ledger__meta">
                    <span>{{ job.company }}</span>
                    <span>{{ job.city || 'Uzaktan' }}</span>
                    <span>{{ formatDate(job.postedAt) }}</span>
                  </span>
                </span>
                <span class="ledger__aside">
                  <StatusPill :status="job.status" />
                  <span class="mono small muted">{{ (job.skills ?? []).slice(0, 2).join(' · ') }}</span>
                </span>
              </router-link>
            </div>
            <p v-else class="muted">Henüz ilan bulunmuyor.</p>
          </section>
        </div>

        <aside class="rail">
          <div class="rail-card rail-card--dark">
            <p class="rail-card__label">Aktif CV</p>
            <template v-if="activeCv">
              <h3>{{ activeCv.title }}</h3>
              <p class="muted small" style="margin-top: 6px">{{ activeCv.headline || 'Başlık eklenmedi.' }}</p>
              <div class="skills" style="margin-top: 14px">
                <span v-for="skill in (activeCv.skills ?? []).slice(0, 4)" :key="skill" class="skill">{{ skill }}</span>
              </div>
              <router-link
                :to="{ name: 'cv-detail', params: { id: activeCv.id } }"
                class="btn btn--primary btn--sm btn--block"
                style="margin-top: 16px"
              >
                CV’yi görüntüle
              </router-link>
            </template>
            <template v-else>
              <h3>Henüz CV oluşturmadınız</h3>
              <p class="muted small" style="margin-top: 6px">Başvuru yapabilmek için ilk CV’nizi oluşturun.</p>
              <router-link to="/cvs/new" class="btn btn--primary btn--sm btn--block" style="margin-top: 16px">
                Yeni CV oluştur
              </router-link>
            </template>
          </div>

          <div class="rail-card">
            <p class="rail-card__label">Kariyer Özeti</p>
            <dl class="meta-list">
              <div class="meta-list__row"><dt>CV Dosyası</dt><dd class="mono">{{ cvs.length }}</dd></div>
              <div class="meta-list__row"><dt>Başvuru</dt><dd class="mono">{{ applications.length }}</dd></div>
              <div class="meta-list__row"><dt>Kısa Liste</dt><dd class="mono">{{ shortlistedCount }}</dd></div>
              <div class="meta-list__row"><dt>Açık İlan</dt><dd class="mono">{{ jobs.length }}</dd></div>
            </dl>
            <router-link to="/cvs/new" class="text-link small" style="display: inline-block; margin-top: 14px">
              Yeni CV oluştur
            </router-link>
          </div>
        </aside>
      </div>
    </template>
  </div>

  <div v-else class="page">
    <section class="hero">
      <div class="hero__head">
        <div>
          <h1>İşe alım süreçleriniz tek merkezde</h1>
        </div>
        <div class="hero__actions">
          <router-link to="/jobs/new" class="btn btn--primary">Yeni ilan aç</router-link>
          <router-link to="/employer/applications" class="btn">Başvuruları incele</router-link>
          <router-link to="/employer/jobs" class="btn btn--ghost">İlanlarım</router-link>
        </div>
      </div>
      <div class="hero__foot">
        <p class="lede" style="margin-top: 0">
          İlanlarınızı yayınlayın, adayları uyum skoruna göre sıralayın ve mülakatları planlayın.
        </p>
      </div>
    </section>

    <div class="workflow-strip">
      <router-link to="/jobs/new" class="workflow-step">
        <span class="workflow-step__index">Adım 1</span>
        <strong>İlan yayınla</strong>
        <small>Formla veya AI asistan ile hızlıca yeni pozisyon açın.</small>
      </router-link>
      <router-link to="/employer/applications" class="workflow-step">
        <span class="workflow-step__index">Adım 2</span>
        <strong>Adayları değerlendir</strong>
        <small>Tüm başvuruları uyum skoruna göre tek listede inceleyin.</small>
      </router-link>
      <router-link to="/meet" class="workflow-step">
        <span class="workflow-step__index">Adım 3</span>
        <strong>Mülakat planla</strong>
        <small>Google Meet bağlantısı ile görüşme takvimi oluşturun.</small>
      </router-link>
    </div>

    <div v-if="loading" class="stack-sm" style="margin-top: 20px">
      <div class="skeleton skeleton--line" style="width: 100%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else>
      <div class="stats stats--three">
        <div class="stat">
          <p class="stat__label">Toplam İlan</p>
          <p class="stat__value">{{ ownJobs.length }}</p>
          <p class="stat__note">Açık pozisyon</p>
        </div>
        <div class="stat">
          <p class="stat__label">Açık İlan</p>
          <p class="stat__value">{{ openOwnJobs }}</p>
          <p class="stat__note">Başvuruya açık</p>
        </div>
        <div class="stat">
          <p class="stat__label">Kapalı İlan</p>
          <p class="stat__value">{{ closedOwnJobs }}</p>
          <p class="stat__note">Arşivlenen</p>
        </div>
      </div>

      <div class="split" style="margin-top: 24px">
        <div class="stack-lg">
          <section>
            <div class="section__head">
              <h2 class="section__title">İlanlarınız</h2>
              <router-link to="/jobs/new" class="text-link small">Yeni ilan</router-link>
            </div>

            <div v-if="ownJobs.length" class="ledger">
              <router-link
                v-for="job in ownJobs"
                :key="job.id"
                class="ledger__row"
                :to="{ name: 'employer-job-detail', params: { id: job.id } }"
              >
                <span class="ledger__index">{{ job.status === 'open' ? 'AÇIK' : 'KAPALI' }}</span>
                <span class="ledger__body">
                  <span class="ledger__title">{{ job.title }}</span>
                  <span class="ledger__meta">
                    <span>{{ job.company }}</span>
                    <span>{{ job.city || 'Uzaktan' }}</span>
                    <span>{{ formatDate(job.postedAt) }}</span>
                  </span>
                </span>
                <span class="ledger__aside">
                  <StatusPill :status="job.status" />
                  <span class="mono small muted">{{ job.skills?.length ?? 0 }} yetkinlik</span>
                </span>
              </router-link>
            </div>

            <EmptyState
              v-else
              title="Henüz ilan oluşturmadınız"
              text="İlk ilanınızı açın; adaylar uyum skoruna göre otomatik sıralansın."
            >
              <router-link to="/jobs/new" class="btn btn--primary">Yeni ilan aç</router-link>
            </EmptyState>
          </section>
        </div>

        <aside class="rail">
          <div class="rail-card rail-card--dark">
            <p class="rail-card__label">AI İlan & Aday Asistanı</p>
            <h3>Hızlı işe alım akışı</h3>
            <p class="muted small" style="margin-top: 8px">
              Sağ alttaki JoBridge Asistan ile doğal dille ilan açabilir, adayları sıralayabilir ve Meet mülakatı planlayabilirsiniz.
            </p>
            <div class="rail-actions" style="margin-top: 14px">
              <router-link to="/employer/jobs" class="btn btn--primary btn--sm btn--block">İlanlarım</router-link>
              <router-link to="/jobs/new" class="btn btn--sm btn--block">Formla ilan aç</router-link>
            </div>
          </div>

          <div class="rail-card">
            <p class="rail-card__label">Hızlı İşlemler</p>
            <div class="rail-actions">
              <router-link to="/employer/applications" class="btn btn--sm btn--block">Başvuru havuzu</router-link>
              <router-link to="/meet" class="btn btn--sm btn--ghost btn--block">Google Meet ayarları</router-link>
            </div>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>
