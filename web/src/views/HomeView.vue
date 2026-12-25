<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '../stores/auth';
import { getProfile, listApplications, listJobs } from '../api';
import { useDateFormat } from '../composables/useDateFormat';
import StatusPill from '../components/StatusPill.vue';
import EmptyState from '../components/EmptyState.vue';
import BrandLogo from '../components/BrandLogo.vue';
import ThemeToggle from '../components/ThemeToggle.vue';
import LegalModal from '../components/LegalModal.vue';
import GoogleAuthButton from '../components/GoogleAuthButton.vue';
import SmartJobSearchBar from '../components/SmartJobSearchBar.vue';
import LandingWorkflowDiagram from '../components/LandingWorkflowDiagram.vue';
import LandingPlatformMockup from '../components/LandingPlatformMockup.vue';

const auth = useAuthStore();
const router = useRouter();
const { formatDate } = useDateFormat();

const loading = ref(false);
const loadError = ref('');
const profile = ref(null);
const applications = ref([]);
const jobs = ref([]);
const pillarTabRefs = ref([]);
const statementSectionRef = ref(null);
const statementVisible = ref(false);

const platformPillars = [
  {
    key: 'matching',
    tab: 'Akıllı Eşleşme',
    badge: 'Eşleşme & Sıralama',
    title: 'Başvurmadan önce /10 uyum puanını ve eksiklerini gör',
    description:
      'Profilindeki yetkinlik, özet ve deneyim bilgileri açık ilanlarla karşılaştırılır. Eksik yetkinliklerin kırmızı etiketle ayrılır; başvurduğunda tüm adaylar arasında kaçıncı sırada olduğunu görürsün.',
    schemaFlow: ['Profil Verisi', '10 Üzerinden Analiz', 'Eksikler & Sıralama'],
    ctaLabel: 'Açık ilanları incele',
    ctaTo: '/jobs'
  },
  {
    key: 'cv',
    tab: 'Profil & ATS CV',
    badge: 'Arka Plan CV Motoru',
    title: 'Her ilan için ayrı CV hazırlama; profilin arka planda halletsin',
    description:
      'PDF CV’ni içe aktar veya profil kartlarını doldur. Profilin güncellendikçe ATS uyumlu PDF CV’n arka planda hazırlanır; başvuruda otomatik oluşur, profilinden tek tıkla önizleyip indirebilirsin.',
    schemaFlow: ['PDF / Profil Girişi', 'Tek Merkez Profil', 'İlana Özel ATS PDF'],
    ctaLabel: 'Profil oluştur',
    ctaTo: { name: 'login', query: { mode: 'register' } }
  },
  {
    key: 'hiring',
    tab: 'İşveren Havuzu & Meet',
    badge: 'İşveren Paneli',
    title: 'Doğru adayı uyum sırasıyla gör, tek tıkla görüşmeye geç',
    description:
      'İlan metninden yetkinlik ve çalışma modeli otomatik önerilir. Başvurular uyum skoruna göre sıralanır; teknik test gönderebilir, adaylarla mesajlaşabilir ve Google Meet linki oluşturabilirsin.',
    schemaFlow: ['Hızlı İlan Açma', 'Skora Göre Sıralı Havuz', 'Teknik Test & Meet'],
    ctaLabel: 'Ücretsiz ilan aç',
    ctaTo: '/employer-start'
  },
  {
    key: 'academy',
    tab: 'JoBot & Akademi',
    badge: 'Asistan & Araştırma',
    title: 'Doğal dilden işlem yap, akademik fırsatları aynı yerden keşfet',
    description:
      'JoBot asistanı ile onaylı planlar üzerinden hızlıca ilan açabilir veya sürecini yönetebilirsin. İlanlar ekranındaki Akademi sekmesinden burs ve araştırma kadrolarını da takip edebilirsin.',
    schemaFlow: ['İş / Akademi Filtresi', 'JoBot Doğal Dil', 'Onaylı Hızlı Aksiyon'],
    ctaLabel: 'Fırsatlara göz at',
    ctaTo: { name: 'jobs', query: { scope: 'academy' } }
  }
];

const activePillarKey = ref('matching');
const openFaqIndex = ref(0);
const showAllCategories = ref(false);
const categoriesViewportRef = ref(null);
const categoriesPillsRef = ref(null);
let categoriesAnimTimer = null;
const legalOpen = ref(false);
const legalDoc = ref('kvkk');

function onHeroSearch(query) {
  const clean = String(query ?? '').trim();
  router.push(clean ? { name: 'jobs', query: { q: clean } } : { name: 'jobs' });
}

const jobCategories = [
  'Backend & Node.js',
  'Frontend Geliştirme',
  'Staj & Yeni Mezun',
  'Akademik Araştırma',
  'Veri Bilimi & AI',
  'DevOps & Bulut',
  'Ürün Yönetimi',
  'Freelance & Proje',
  'UI / UX Tasarım',
  'Mobil Geliştirme',
  'Siber Güvenlik',
  'Kalite Güvence (QA)',
  'İş Geliştirme',
  'Finans & Analiz',
  'Pazarlama & Büyüme',
  'Proje Yönetimi'
];

function computeCollapsedCategoriesHeight() {
  const pillsEl = categoriesPillsRef.value;
  if (!pillsEl) return null;
  const items = pillsEl.querySelectorAll('.landing__category-pill');
  const cutoff = items[7] || items[items.length - 1];
  if (!cutoff) return null;
  return Math.ceil(cutoff.offsetTop + cutoff.offsetHeight + 6);
}

function syncCollapsedCategoriesHeight() {
  const viewportEl = categoriesViewportRef.value;
  if (!viewportEl || showAllCategories.value) return;
  const h = computeCollapsedCategoriesHeight();
  if (h) viewportEl.style.height = `${h}px`;
}

function toggleCategories() {
  const viewportEl = categoriesViewportRef.value;
  const pillsEl = categoriesPillsRef.value;
  if (!viewportEl || !pillsEl) {
    showAllCategories.value = !showAllCategories.value;
    return;
  }

  if (categoriesAnimTimer) {
    window.clearTimeout(categoriesAnimTimer);
    categoriesAnimTimer = null;
  }

  const startHeight = viewportEl.getBoundingClientRect().height;
  viewportEl.style.height = `${startHeight}px`;
  showAllCategories.value = !showAllCategories.value;

  nextTick(() => {
    const targetHeight = showAllCategories.value
      ? Math.ceil(pillsEl.scrollHeight + 4)
      : (computeCollapsedCategoriesHeight() ?? Math.ceil(pillsEl.scrollHeight));
    void viewportEl.offsetHeight;
    viewportEl.style.height = `${targetHeight}px`;
    if (showAllCategories.value) {
      categoriesAnimTimer = window.setTimeout(() => {
        if (showAllCategories.value && categoriesViewportRef.value) {
          categoriesViewportRef.value.style.height = '';
        }
      }, 340);
    }
  });
}

function selectCategory(category) {
  if (category === 'Akademik Araştırma') {
    router.push({ name: 'jobs', query: { scope: 'academy' } });
    return;
  }
  router.push({ name: 'jobs', query: { q: category } });
}

function openLegal(key) {
  legalDoc.value = key;
  legalOpen.value = true;
}
const activePillar = computed(
  () => platformPillars.find((item) => item.key === activePillarKey.value) ?? platformPillars[0]
);

function onPillarTabKeydown(event, index) {
  let nextIdx = -1;
  if (event.key === 'ArrowRight') nextIdx = (index + 1) % platformPillars.length;
  else if (event.key === 'ArrowLeft') nextIdx = (index - 1 + platformPillars.length) % platformPillars.length;
  else if (event.key === 'Home') nextIdx = 0;
  else if (event.key === 'End') nextIdx = platformPillars.length - 1;
  if (nextIdx < 0) return;
  event.preventDefault();
  activePillarKey.value = platformPillars[nextIdx].key;
  pillarTabRefs.value[nextIdx]?.focus?.();
}

const audienceCards = [
  {
    key: 'candidates',
    role: 'Adaylar',
    headline: 'Profilini kur, doğru ilana nokta atışı başvur.',
    tags: ['/10 Uyum', 'Otomatik ATS CV'],
    action: 'Açık ilanları gör',
    to: '/jobs'
  },
  {
    key: 'students',
    role: 'Öğrenciler & Stajyerler',
    headline: 'Staj, yarı zamanlı ve proje rollerinde öne çık.',
    tags: ['Staj & Part-Time', 'Teknik Test'],
    action: 'Staj & proje keşfet',
    to: { name: 'jobs', query: { q: 'Staj' } }
  },
  {
    key: 'employers',
    role: 'İşverenler',
    headline: 'Dakikalar içinde ilan aç, uyumlu adayı ilk sırada gör.',
    tags: ['Skorlu Havuz', 'Google Meet'],
    action: 'Ücretsiz ilan aç',
    to: '/employer-start'
  },
  {
    key: 'researchers',
    role: 'Akademisyenler & Araştırmacılar',
    headline: 'Burs, laboratuvar ve akademik ilanlara tek yerden ulaş.',
    tags: ['Akademi Kapsamı', 'Araştırma'],
    action: 'Akademiyi incele',
    to: { name: 'jobs', query: { scope: 'academy' } }
  }
];

const faqItems = [
  {
    question: 'JoBridge tam olarak nasıl çalışır?',
    answer:
      'Adaylar profilini oluşturur veya PDF özgeçmişini içe aktarır; açık iş, staj ve akademi ilanlarını keşfeder. İşverenler ise şirket profilini dakikalar içinde kurup ilan açar ve adayları 10 üzerinden hesaplanan uyum puanına göre değerlendirir.'
  },
  {
    question: 'Her başvuru için ayrı ayrı CV hazırlamam gerekiyor mu?',
    answer:
      'Hayır. Profil ekranına girdiğin deneyim, eğitim, yetkinlik, proje, sertifika ve dil bilgileri arka planda kullanılır. Başvuru yaptığında ilana özel ATS uyumlu PDF CV’n otomatik hazırlanır; istersen profilinden önizleyip indirebilirsin.'
  },
  {
    question: 'Uyum skoru (/10) ve başvuru sıralamam nasıl belirlenir?',
    answer:
      'Profilindeki yetkinlikler, özet ve iş deneyimin ilan gereksinimleriyle karşılaştırılarak 10 üzerinden şeffaf bir puan üretilir. Başvuru öncesinde eksik yetkinliklerini görür, başvuru sonrasında ise tüm adaylar arasında kaçıncı sırada olduğunu takip edebilirsin.'
  },
  {
    question: 'Henüz hesabım ve profilim yokken ilanlara bakabilir miyim?',
    answer:
      'Evet. Kayıt olmadan da tüm iş, staj ve araştırma ilanlarını arayabilir, filtreleyebilir ve detaylarını inceleyebilirsin. Kişisel uyum skorun, başvuru sıralaman ve otomatik ATS CV özellikleri ise ücretsiz profilini oluşturduğunda devreye girer.'
  },
  {
    question: 'İşverenler için ilan açmak ve aday bulmak ne kadar kolay?',
    answer:
      'Şirket profili oluşturduktan sonra ilan açıklamanı yazman yeterli; sistem aranan yetkinlikleri, çalışma şeklini ve modeli otomatik önerir. Dilersen JoBot asistanına doğal dille ilan taslağı hazırlatabilir, gelen adayları skora göre sıralayıp güçlü/eksik yönlerini görebilirsin.'
  },
  {
    question: 'Akademik ve araştırma fırsatlarına nasıl ulaşabilirim?',
    answer:
      'İlanlar sayfasının sol üstündeki İş İlanları / Akademi filtresini seçerek burs, laboratuvar, yüksek lisans, doktora ve öğretim/araştırma kadrolarını aynı arayüzde arayabilir ve başvurabilirsin.'
  },
  {
    question: 'Mülakatlar, teknik testler ve mesajlaşma nerede yönetilir?',
    answer:
      'Harici araçlara gerek kalmadan tüm iletişim JoBridge içinde gerçekleşir. İşverenler başvuru üzerinden pozisyona özel teknik doğrulama testi gönderebilir, adaylarla anlık mesajlaşabilir ve tek tıkla Google Meet görüşmesi planlayabilir.'
  },
  {
    question: 'JoBridge’i kullanmak ücretli mi?',
    answer:
      'Hayır. Adaylar için profil oluşturma, PDF ayrıştırma, uyum analizi, ATS CV önizleme/indirme ve başvuru; işverenler için ise şirket profili kurma ve ilan yayınlama tamamen ücretsizdir.'
  }
];

function toggleFaq(index) {
  openFaqIndex.value = openFaqIndex.value === index ? -1 : index;
}

let revealObserver = null;

function setupRevealObserver() {
  if (typeof window === 'undefined') return;
  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const elements = document.querySelectorAll('.landing__reveal');
  for (const el of elements) el.classList.add('is-visible');
  if (prefersReduced || !('IntersectionObserver' in window)) {
    statementVisible.value = true;
    return;
  }
  if (!statementSectionRef.value) return;
  revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          if (entry.target === statementSectionRef.value) {
            statementVisible.value = true;
          }
          revealObserver?.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.01 }
  );
  revealObserver.observe(statementSectionRef.value);
}

const displayName = computed(() => {
  const raw = auth.user?.name?.trim();
  if (!raw || raw === 'candidate' || raw === 'employer') return auth.isEmployer ? 'İşveren' : 'Aday';
  return raw.split(' ')[0];
});

const isProfileComplete = computed(() => {
  const p = profile.value;
  if (!p) return false;
  return Boolean(
    p.headline?.trim() ||
    p.summary?.trim() ||
    p.skills?.length ||
    p.experiences?.length ||
    p.educations?.length
  );
});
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

async function loadCandidate() {
  const [profileRes, appRes, jobRes] = await Promise.allSettled([
    getProfile(),
    listApplications(),
    listJobs()
  ]);
  const errors = [];
  if (profileRes.status === 'fulfilled') profile.value = profileRes.value;
  else errors.push(profileRes.reason);
  if (appRes.status === 'fulfilled') applications.value = appRes.value;
  else errors.push(appRes.reason);
  if (jobRes.status === 'fulfilled') jobs.value = jobRes.value;
  else errors.push(jobRes.reason);

  if (errors.length === 3) {
    throw errors[0];
  }
  if (errors.length) {
    loadError.value = errors[0]?.message || 'Bazı özet veriler yüklenemedi.';
  }
}

async function loadEmployer() {
  jobs.value = await listJobs();
}

async function loadDashboard() {
  if (!auth.isAuthenticated) return;
  loading.value = true;
  loadError.value = '';
  try {
    if (auth.isCandidate) await loadCandidate();
    else await loadEmployer();
  } catch (error) {
    loadError.value = error?.message || 'Ana sayfa verileri yüklenemedi.';
    ElMessage.error(loadError.value);
  } finally {
    loading.value = false;
  }
}

onMounted(async () => {
  if (!auth.isAuthenticated) {
    setupRevealObserver();
    await nextTick();
    syncCollapsedCategoriesHeight();
    window.addEventListener('resize', syncCollapsedCategoriesHeight);
    return;
  }
  await loadDashboard();
});

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('resize', syncCollapsedCategoriesHeight);
  }
  if (categoriesAnimTimer) {
    window.clearTimeout(categoriesAnimTimer);
    categoriesAnimTimer = null;
  }
  if (revealObserver) {
    revealObserver.disconnect();
    revealObserver = null;
  }
});

const { t } = useLocale();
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
          <router-link :to="{ name: 'login', query: { mode: 'register' } }" class="btn btn--primary">{{ t('header.getStarted') }}</router-link>
        </div>
      </div>
    </header>

    <section class="landing__hero-band">
      <div class="landing__hero-pattern" aria-hidden="true"></div>
      <div class="landing__hero-inner">
        <div class="landing__hero-center">
          <h1 class="landing__title" style="margin-top: 0">
            İş, staj ve akademi için<br />
            yeteneği doğru fırsatla<br />
            buluşturan akıllı köprü.
          </h1>
          <p class="landing__desc">
            Profil oluşturmadan ilan keşfine, ilana özel ATS CV’den Google Meet mülakatına kadar tüm kariyer ve işe alım adımlarında baştan sona yanında.
          </p>

          <SmartJobSearchBar variant="hero" @search="onHeroSearch" />

          <div class="landing__cta">
            <GoogleAuthButton variant="hero" role="candidate" />
            <router-link :to="{ name: 'login', query: { mode: 'register' } }" class="btn btn--hero-glass">
              {{ t('ui.e_posta_ile_katil_1wmo') }}
            </router-link>
          </div>
        </div>
      </div>
    </section>

    <section ref="statementSectionRef" class="landing__statement-band landing__reveal">
      <LandingWorkflowDiagram :visible="statementVisible" />
    </section>

    <section class="landing__categories landing__reveal">
      <div class="landing__categories-inner">
        <div class="landing__categories-copy">
          <h2>Tam zamanlıdan staja, uzaktandan akademiye — sana uygun fırsatı bul</h2>
          <p class="muted">
            Tam zamanlı, yarı zamanlı, staj, proje veya araştırma ilanlarını şimdi seçip incele; hesabını açıp profilini doldurduğunda sana özel uyum puanın otomatik hesaplansın.
          </p>
        </div>

        <div class="landing__categories-wrap">
          <div
            ref="categoriesViewportRef"
            class="landing__category-viewport"
            :class="{ 'is-expanded': showAllCategories }"
          >
            <div ref="categoriesPillsRef" class="landing__category-pills">
              <button
                v-for="(cat, idx) in jobCategories"
                :key="cat"
                type="button"
                class="landing__category-pill"
                :class="{ 'is-extra': idx >= 8, 'is-shown': showAllCategories }"
                :style="idx >= 8 ? { '--pill-delay': `${(idx - 8) * 20}ms` } : undefined"
                :tabindex="idx < 8 || showAllCategories ? 0 : -1"
                :aria-hidden="idx >= 8 && !showAllCategories ? 'true' : undefined"
                @click="selectCategory(cat)"
              >
                {{ cat }}
              </button>
            </div>
          </div>
          <button
            type="button"
            class="landing__show-all"
            :aria-expanded="showAllCategories"
            @click="toggleCategories"
          >
            {{ showAllCategories ? 'Daha az göster' : 'Tümünü göster' }}
          </button>
        </div>
      </div>
    </section>

    <section class="landing__employer-band landing__reveal">
      <div class="landing__employer-grid">
        <div class="landing__employer-copy">
          <span class="landing__employer-kicker">{{ t('ui.isveren_misin_1l9a') }}</span>
          <h2>Doğru adayı bulmak yüzlerce CV elemekten ibaret olmasın.</h2>
          <p>
            Şirket profilini dakikalar içinde kur; ilan metnini yazdığında sistem gereken yetkinlikleri ve çalışma modelini otomatik önersin. Başvurular geldikçe adayları uyum skoruna göre sıralayıp doğrudan önüne getiririz.
          </p>
          <div class="landing__employer-actions">
            <router-link to="/employer-start" class="btn btn--primary">{{ t('ui.ucretsiz_ilan_ac_3ly4') }}</router-link>
            <a href="#platform" class="btn btn--ghost">{{ t('ui.nasil_calistigini_gor_1964') }}</a>
          </div>
        </div>

        <div class="landing__employer-card" aria-label="İşveren işe alım özeti">
          <div class="landing__emp-block">
            <div class="landing__emp-block-head">
              <strong>Akıllı İlan Çıkarımı</strong>
              <span class="landing__emp-badge">{{ t('ui.jobot_16p3') }}</span>
            </div>
            <p class="landing__emp-sub">“Backend Node.js ekibimize hibrit takım arkadaşı arıyoruz.”</p>
            <div class="landing__emp-chips">
              <span>Node.js</span>
              <span>PostgreSQL</span>
              <span>{{ t('ui.hibrit_zqs6') }}</span>
              <span>{{ t('ui.tam_zamanli_taki') }}</span>
            </div>
          </div>

          <div class="landing__emp-block">
            <div class="landing__emp-block-head">
              <strong>Uyum Sıralı Aday Havuzu</strong>
              <span class="landing__emp-count">Otomatik Sıralı</span>
            </div>
            <div class="landing__emp-ranks">
              <div class="landing__emp-rank-row">
                <span class="landing__emp-rank-num">#1</span>
                <span class="landing__emp-rank-name">Selin K.</span>
                <span class="landing__emp-bar"><i style="width: 96%"></i></span>
                <strong>9.6</strong>
              </div>
              <div class="landing__emp-rank-row">
                <span class="landing__emp-rank-num">#2</span>
                <span class="landing__emp-rank-name">Mert A.</span>
                <span class="landing__emp-bar"><i style="width: 89%"></i></span>
                <strong>8.9</strong>
              </div>
            </div>
          </div>

          <div class="landing__emp-foot">
            <span class="landing__emp-pill-ok">✓ Teknik Test Hazır</span>
            <span class="landing__emp-pill-meet">Google Meet Bağlantısı</span>
          </div>
        </div>
      </div>
    </section>

    <section id="platform" class="landing__platform landing__reveal">
      <div class="landing__platform-head">
        <p class="eyebrow">JoBridge Nasıl Çalışır?</p>
        <h2>Profil, uyum analizi ve işe alım tek merkezde</h2>
      </div>

      <div class="landing__pillar-tabs" role="tablist" aria-label="Platform modülleri">
        <button
          v-for="(pillar, idx) in platformPillars"
          :id="`landing-pillar-tab-${pillar.key}`"
          :key="pillar.key"
          :ref="(el) => { if (el) pillarTabRefs[idx] = el; }"
          type="button"
          role="tab"
          :tabindex="activePillarKey === pillar.key ? 0 : -1"
          :aria-selected="activePillarKey === pillar.key"
          class="landing__pillar-tab"
          :class="{ 'is-active': activePillarKey === pillar.key }"
          @click="activePillarKey = pillar.key"
          @keydown="onPillarTabKeydown($event, idx)"
        >
          {{ pillar.tab }}
        </button>
      </div>

      <div class="landing__pillar-panel">
        <div class="landing__pillar-copy">
          <Transition name="pillar-copy-swap" mode="out-in">
            <div :key="activePillar.key" class="landing__pillar-copy-inner">
              <span class="landing__pillar-kicker">{{ activePillar.badge }}</span>
              <h3>{{ activePillar.title }}</h3>
              <p>{{ activePillar.description }}</p>
              <div class="landing__pillar-flow" aria-label="Süreç akışı">
                <template v-for="(node, idx) in activePillar.schemaFlow" :key="node">
                  <span class="landing__pillar-node">{{ node }}</span>
                  <svg
                    v-if="idx < activePillar.schemaFlow.length - 1"
                    class="landing__pillar-arrow"
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.4"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 12h14" />
                    <path d="m12 5 7 7-7 7" />
                  </svg>
                </template>
              </div>
              <router-link :to="activePillar.ctaTo" class="text-link small landing__pillar-action">
                {{ activePillar.ctaLabel }}
              </router-link>
            </div>
          </Transition>
        </div>

        <LandingPlatformMockup :active-key="activePillarKey" />
      </div>
    </section>

    <section id="roller" class="landing__personas landing__reveal">
      <div class="landing__personas-head">
        <h2>
          Adaylardan işverenlere,
          <span>öğrencilerden akademisyenlere her rol için.</span>
        </h2>
      </div>

      <div class="landing__audience-grid">
        <router-link
          v-for="card in audienceCards"
          :key="card.role"
          :to="card.to"
          class="landing__audience-card"
          :class="`landing__audience-card--${card.key}`"
        >
          <span class="landing__audience-icon" aria-hidden="true">
            <svg v-if="card.key === 'candidates'" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
            <svg v-else-if="card.key === 'students'" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
              <path d="M6 12v5c3 3 9 3 12 0v-5" />
            </svg>
            <svg v-else-if="card.key === 'employers'" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect width="20" height="14" x="2" y="7" rx="2" ry="2" />
              <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
            </svg>
            <svg v-else width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M10 2v7.31" />
              <path d="M14 9.3V1.99" />
              <path d="M8.5 2h7" />
              <path d="M14 9.3a6.5 6.5 0 1 1-4 0" />
            </svg>
          </span>
          <div class="landing__audience-body">
            <h3>{{ card.role }}</h3>
            <p class="landing__audience-desc">{{ card.headline }}</p>
            <div class="landing__audience-foot">
              <div class="landing__audience-tags">
                <span v-for="tag in card.tags" :key="tag" class="landing__audience-tag">{{ tag }}</span>
              </div>
              <span class="landing__audience-go">
                <span>{{ card.action }}</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </span>
            </div>
          </div>
        </router-link>
      </div>
    </section>

    <section id="sss" class="landing__faq landing__reveal">
      <div class="landing__faq-head">
        <h2>{{ t('ui.sik_sorulan_sorular_14do') }}</h2>
      </div>

      <div class="landing__faq-list">
        <div
          v-for="(item, index) in faqItems"
          :key="item.question"
          class="landing__faq-item"
          :class="{ 'is-open': openFaqIndex === index }"
          :style="{ '--faq-delay': `${index * 55}ms` }"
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
          <div class="landing__faq-answer-wrap">
            <div class="landing__faq-answer-inner">
              <div class="landing__faq-a">
                <p>{{ item.answer }}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="landing__closing landing__reveal">
      <div class="landing__closing-grid">
        <div class="landing__closing-card landing__closing-card--left" aria-hidden="true">
          <span class="landing__float-label">Aday Profili</span>
          <strong>9.4 / 10 Uyum</strong>
          <p>Vue 3 · TypeScript · Node.js</p>
        </div>

        <div class="landing__closing-inner">
          <h2>Kariyer köprünü kurmaya hazır mısın?</h2>
          <p>Ücretsiz hesap oluştur, profilini tamamla ve saniyeler içinde ilk eşleşmeni gör.</p>
          <div class="landing__cta">
            <router-link :to="{ name: 'login', query: { mode: 'register' } }" class="btn btn--hero-light">
              {{ t('header.getStarted') }}
            </router-link>
          </div>
        </div>

        <div class="landing__closing-card landing__closing-card--right" aria-hidden="true">
          <span class="landing__float-label">{{ t('ui.mulakat_takvimi_1rfx') }}</span>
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
          <a href="#sss">{{ t('ui.sik_sorulan_sorular_14do') }}</a>
        </div>

        <div class="landing__footer-col">
          <h4>Adaylar & İşverenler</h4>
          <router-link to="/jobs">İlanları Keşfet</router-link>
          <router-link to="/profile">Profil Oluştur</router-link>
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
          <router-link to="/profile" class="btn btn--primary">Profilim</router-link>
          <router-link to="/jobs" class="btn">{{ t('help.exploreJobs') }}</router-link>
        </div>
      </div>
      <div class="hero__foot">
        <p class="lede" style="margin-top: 0">
          Profil bilgilerinizi güncel tutun, ilan uyum skorlarını görün ve başvurularınızı takip edin.
        </p>
      </div>
    </section>

    <div class="workflow-strip">
      <router-link to="/profile" class="workflow-step">
        <span class="workflow-step__index">Adım 1</span>
        <strong>Profilini tamamla</strong>
        <small>Yetkinlik, deneyim ve eğitim bilgilerinizi ekleyin.</small>
      </router-link>
      <router-link to="/jobs" class="workflow-step">
        <span class="workflow-step__index">Adım 2</span>
        <strong>{{ t('ui.uygun_ilanlari_bul_19m0') }}</strong>
        <small>Açık pozisyonları uyum skoruna göre inceleyin.</small>
      </router-link>
      <router-link to="/applications" class="workflow-step">
        <span class="workflow-step__index">Adım 3</span>
        <strong>{{ t('ui.sureci_takip_et_1qdz') }}</strong>
        <small>Mülakat, teknik test ve işveren mesajlarını anlık izleyin.</small>
      </router-link>
    </div>

    <div v-if="loading" class="stack-sm" style="margin-top: 20px">
      <div class="skeleton skeleton--line" style="width: 100%"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="loadError && !profile && !applications.length && !jobs.length"
      title="Ana sayfa verileri yüklenemedi."
      :text="loadError"
      style="margin-top: 20px"
    >
      <button type="button" class="btn btn--primary" @click="loadDashboard">Tekrar dene</button>
    </EmptyState>

    <template v-else>
      <div v-if="loadError" class="session-banner" role="status" style="margin: 20px 0 0">
        <span>{{ loadError }}</span>
        <button type="button" class="btn btn--sm btn--ghost" @click="loadDashboard">Tekrar dene</button>
      </div>
      <div class="stats">
        <div class="stat">
          <p class="stat__label">Profil Durumu</p>
          <p class="stat__value">{{ isProfileComplete ? 'Hazır' : 'Eksik' }}</p>
          <p class="stat__note">{{ isProfileComplete ? 'Eşleştirme aktif' : 'Profilini tamamla' }}</p>
        </div>
        <div class="stat">
          <p class="stat__label">{{ t('nav.applications') }}</p>
          <p class="stat__value">{{ applications.length }}</p>
          <p class="stat__note">{{ t('ui.toplam_basvuru_pjxk') }}</p>
        </div>
        <div class="stat">
          <p class="stat__label">{{ t('ui.kisa_liste_axr7') }}</p>
          <p class="stat__value">{{ shortlistedCount }}</p>
          <p class="stat__note">{{ t('ui.olumlu_ilerleyen_ty6q') }}</p>
        </div>
        <div class="stat">
          <p class="stat__label">Mülakat</p>
          <p class="stat__value">{{ interviewCount }}</p>
          <p class="stat__note">{{ t('ui.planlanan_gorusme_dfyp') }}</p>
        </div>
      </div>

      <div class="split" style="margin-top: 24px">
        <div class="stack-lg">
          <section>
            <div class="section__head">
              <h2 class="section__title">{{ t('ui.son_basvurular_oa1s') }}</h2>
              <router-link to="/applications" class="text-link small">{{ t('ui.tumunu_gor_e1ki') }}</router-link>
            </div>

            <div v-if="recentApplications.length" v-sliding-menu="{ selector: '.ledger__row', radius: '12px', insetX: 6, insetY: 4 }" class="ledger">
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
              :title="t('ui.henuz_basvurunuz_yok_15qi')"
              text="İlanları inceleyin, aktif CV’nizle eşleşin ve ilk başvurunuzu gönderin."
            >
              <router-link to="/jobs" class="btn btn--primary">{{ t('ui.ilanlara_goz_at_1jws') }}</router-link>
            </EmptyState>
          </section>

          <section>
            <div class="section__head">
              <h2 class="section__title">{{ t('ui.one_cikan_ilanlar_1ass') }}</h2>
              <router-link to="/jobs" class="text-link small">{{ t('ui.tum_ilanlar_1qec') }}</router-link>
            </div>

            <div v-if="latestJobs.length" v-sliding-menu="{ selector: '.ledger__row', radius: '12px', insetX: 6, insetY: 4 }" class="ledger">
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
            <p v-else class="muted">{{ t('ui.henuz_ilan_bulunmuyor_b7ia') }}</p>
          </section>
        </div>

        <aside class="rail">
          <div class="rail-card">
            <p class="rail-card__label">Profil Özeti</p>
            <template v-if="isProfileComplete">
              <h3>{{ profile.firstName ? `${profile.firstName} ${profile.lastName ?? ''}`.trim() : displayName }}</h3>
              <p class="muted small" style="margin-top: 6px">{{ profile.headline || 'Başlık eklenmedi.' }}</p>
              <div class="skills" style="margin-top: 14px">
                <span v-for="skill in (profile.skills ?? []).slice(0, 4)" :key="skill" class="skill">{{ skill }}</span>
              </div>
              <router-link
                to="/profile"
                class="btn btn--primary btn--sm btn--block"
                style="margin-top: 16px"
              >
                Profili görüntüle
              </router-link>
            </template>
            <template v-else>
              <h3>Profiliniz henüz eksik</h3>
              <p class="muted small" style="margin-top: 6px">Başvuru yapabilmek ve uyum skoru görmek için profilinizi tamamlayın.</p>
              <router-link to="/profile" class="btn btn--primary btn--sm btn--block" style="margin-top: 16px">
                Profilini tamamla
              </router-link>
            </template>
          </div>

          <div class="rail-card">
            <p class="rail-card__label">Kariyer Özeti</p>
            <dl class="meta-list">
              <div class="meta-list__row"><dt>Yetkinlik</dt><dd class="mono">{{ profile?.skills?.length ?? 0 }}</dd></div>
              <div class="meta-list__row"><dt>Başvuru</dt><dd class="mono">{{ applications.length }}</dd></div>
              <div class="meta-list__row"><dt>{{ t('ui.kisa_liste_axr7') }}</dt><dd class="mono">{{ shortlistedCount }}</dd></div>
              <div class="meta-list__row"><dt>Açık İlan</dt><dd class="mono">{{ jobs.length }}</dd></div>
            </dl>
            <router-link to="/profile" class="text-link small" style="display: inline-block; margin-top: 14px">
              Profili düzenle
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

    <EmptyState
      v-else-if="loadError && !jobs.length"
      title="İlanlar yüklenemedi."
      :text="loadError"
      style="margin-top: 20px"
    >
      <button type="button" class="btn btn--primary" @click="loadDashboard">Tekrar dene</button>
    </EmptyState>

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
              <router-link to="/jobs/new" class="text-link small">{{ t('ui.yeni_ilan_1wq2') }}</router-link>
            </div>

            <div v-if="ownJobs.length" v-sliding-menu="{ selector: '.ledger__row', radius: '12px', insetX: 6, insetY: 4 }" class="ledger">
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
          <div class="rail-card">
            <p class="rail-card__label">AI İlan & Aday Asistanı</p>
            <h3>Hızlı işe alım akışı</h3>
            <p class="muted small" style="margin-top: 8px">
              Sağ alttaki JoBridge Asistan ile doğal dille ilan açabilir, adayları sıralayabilir ve Meet mülakatı planlayabilirsiniz.
            </p>
            <div class="rail-actions" style="margin-top: 14px">
              <router-link to="/employer/jobs" class="btn btn--primary btn--sm btn--block">{{ t('nav.myJobs') }}</router-link>
              <router-link to="/jobs/new" class="btn btn--sm btn--block">Formla ilan aç</router-link>
            </div>
          </div>

          <div class="rail-card">
            <p class="rail-card__label">Hızlı İşlemler</p>
            <div class="rail-actions">
              <router-link to="/employer/applications" class="btn btn--sm btn--block">Başvuru havuzu</router-link>
              <router-link to="/meet" class="btn btn--sm btn--block">Google Meet ayarları</router-link>
            </div>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>
