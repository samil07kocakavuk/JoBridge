<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useAuthStore } from '../stores/auth';
import { listApplications, listCvs, listJobs } from '../api';
import StatusPill from '../components/StatusPill.vue';
import EmptyState from '../components/EmptyState.vue';
import BrandLogo from '../components/BrandLogo.vue';
import ThemeToggle from '../components/ThemeToggle.vue';

const auth = useAuthStore();

const loading = ref(false);
const cvs = ref([]);
const applications = ref([]);
const jobs = ref([]);

const demoRoles = [
  {
    key: 'frontend',
    tab: 'Frontend',
    role: 'Frontend Tech Lead',
    company: 'BulutTech · Hibrit',
    score: 94,
    skills: ['Vue 3', 'TypeScript', 'Vite'],
    gap: '1 eksik alan · AI önerisi hazır',
    meet: 'Yarın 14:00 · Google Meet hazır'
  },
  {
    key: 'backend',
    tab: 'Backend',
    role: 'Senior Node.js Engineer',
    company: 'FinBridge · Uzaktan',
    score: 89,
    skills: ['Node.js', 'MySQL', 'gRPC'],
    gap: '2 teknik doğrulama sorusu önerildi',
    meet: 'Perşembe 11:30 · Takvim senkron'
  },
  {
    key: 'ai',
    tab: 'Veri / AI',
    role: 'Applied AI Engineer',
    company: 'VeriLab · İstanbul',
    score: 91,
    skills: ['Python', 'LLM', 'REST API'],
    gap: 'CV özeti ilana göre uyarlandı',
    meet: 'Cuma 16:00 · Teknik görüşme'
  }
];

const activeDemoKey = ref('frontend');
const activeFeatureIndex = ref(0);
const openFaqIndex = ref(0);
const activeDemo = computed(() => demoRoles.find((item) => item.key === activeDemoKey.value) ?? demoRoles[0]);

const faqItems = [
  {
    question: 'JoBridge nasıl çalışır?',
    answer:
      'Adaylar PDF/DOCX özgeçmişlerini yükleyip saniyeler içinde profil oluşturur; sistem kurum içi ve harici ilanları analiz ederek en uyumlu fırsatları sıralar. İşverenler ise gelen başvuruları uyum skoruna göre inceleyip tek merkezden ilerler.'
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
      <div class="landing__hero-inner">
        <div class="landing__float-card landing__float-card--left" aria-hidden="true">
          <p class="landing__float-label">Canlı Uyum Skoru</p>
          <p class="landing__float-value">92 / 100</p>
          <p class="landing__float-sub">Senior Frontend · İstanbul</p>
        </div>

        <div class="landing__hero-center">
          <span class="landing__hero-badge">JoBridge Kariyer Platformu</span>
          <h1 class="landing__title">
            Yeteneğini keşfet.<br />
            Doğru ekiple eşleş.<br />
            Kariyerine yön ver.
          </h1>
          <p class="landing__desc">
            Özgeçmişinizi yapılandırın, canlı ilanlarla yetkinlik bazlı eşleşin ve
            başvurudan Google Meet mülakatına kadar tüm süreci tek merkezden yönetin.
          </p>
          <div class="landing__cta">
            <router-link to="/login" class="btn btn--hero-light">Aday olarak başla</router-link>
            <router-link to="/login" class="btn btn--hero-glass">İşveren olarak keşfet</router-link>
          </div>
        </div>

        <div class="landing__float-card landing__float-card--right" aria-hidden="true">
          <p class="landing__float-label">AI Gap Analizi</p>
          <p class="landing__float-value">+3 Yetkinlik</p>
          <p class="landing__float-sub">İlave CV adaptasyonu hazır</p>
        </div>
      </div>
    </section>

    <section class="landing__statement-band">
      <div class="landing__statement-inner">
        <p class="landing__statement-lead">
          Doğru yeteneği doğru fırsatla buluşturmak için tasarlanmış akıllı bir platform.
        </p>
        <div>
          <p class="landing__statement-quote">
            “İşe alım ve iş arama süreçleri tahminlere değil, şeffaf yetkinlik analizine ve
            doğrudan iletişime dayandığında hem aday hem şirket kazanır.”
          </p>
          <p class="landing__statement-cite">JoBridge Akıllı Eşleşme Motoru</p>
        </div>
      </div>
    </section>

    <section id="nasil-calisir" class="landing__showcase landing__reveal">
      <div class="landing__showcase-head">
        <h2>JoBridge kariyerinizde nasıl fark yaratır?</h2>
      </div>

      <div class="landing__showcase-grid">
        <div class="landing__showcase-copy">
          <div class="landing__showcase-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>
          </div>
          <h3>Şeffaf Eşleşme</h3>
          <p class="muted">
            CV’nizi ve hedef ilanları yetkinlik, metin ve deneyim bileşenleriyle analiz eder;
            her başvuru öncesi net bir uyum skoru ve eksik yetkinlik raporu sunar.
          </p>
          <p class="small muted">Sağdaki ekrandan farklı roller için canlı simülasyonu deneyin.</p>
        </div>

        <div class="landing__showcase-stage">
          <div class="landing__stage-orb" aria-hidden="true"></div>
          <div class="landing__phone-card">
            <div class="landing__phone-top">
              <span>Canlı Eşleşme Simülatörü</span>
              <span class="pill pill--success">Aktif</span>
            </div>

            <div class="landing__demo-tabs" role="tablist" aria-label="Rol örnekleri">
              <button
                v-for="item in demoRoles"
                :key="item.key"
                type="button"
                class="landing__demo-tab"
                :class="{ 'is-active': activeDemoKey === item.key }"
                @click="activeDemoKey = item.key"
              >
                {{ item.tab }}
              </button>
            </div>

            <div class="landing__phone-item landing__phone-item--accent">
              <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px">
                <strong>{{ activeDemo.role }}</strong>
                <span class="mono" style="font-weight: 700; font-size: 1.05rem">{{ activeDemo.score }}/100</span>
              </div>
              <span class="muted small" style="display: block; margin-top: 2px">{{ activeDemo.company }}</span>
              <div class="landing__demo-meter" aria-hidden="true">
                <span :style="{ width: `${activeDemo.score}%` }"></span>
              </div>
              <div class="landing__demo-skills">
                <span v-for="skill in activeDemo.skills" :key="skill">{{ skill }}</span>
              </div>
            </div>

            <div class="landing__phone-item" :class="{ 'is-highlighted': activeFeatureIndex === 1 }">
              <strong style="display: block">Eksik Yetkinlik Raporu</strong>
              <span class="muted small">{{ activeDemo.gap }}</span>
            </div>
            <div class="landing__phone-item" :class="{ 'is-highlighted': activeFeatureIndex === 2 }">
              <strong style="display: block">Google Meet Mülakatı</strong>
              <span class="muted small">{{ activeDemo.meet }}</span>
            </div>
          </div>
        </div>

        <div class="landing__tilted-stack">
          <button
            type="button"
            class="landing__tilted-card"
            :class="{ 'is-selected': activeFeatureIndex === 0 }"
            @click="activeFeatureIndex = 0"
          >
            <h3>CV & PDF Ayrıştırma</h3>
            <p>PDF veya DOCX özgeçmişinizi saniyeler içinde yapılandırılmış profile dönüştürün.</p>
          </button>
          <button
            type="button"
            class="landing__tilted-card"
            :class="{ 'is-selected': activeFeatureIndex === 1 }"
            @click="activeFeatureIndex = 1"
          >
            <h3>Gap Raporu & Test</h3>
            <p>İlana göre eksik yetkinlikleri görün, teknik doğrulama testleriyle öne çıkın.</p>
          </button>
          <button
            type="button"
            class="landing__tilted-card"
            :class="{ 'is-selected': activeFeatureIndex === 2 }"
            @click="activeFeatureIndex = 2"
          >
            <h3>AI Kariyer Asistanı</h3>
            <p>Doğal dille ilan arayın, CV metninizi güçlendirin veya mülakat planlayın.</p>
          </button>
        </div>
      </div>
    </section>

    <section id="ai-eslesme" class="landing__spotlight landing__reveal">
      <div class="landing__spotlight-inner">
        <div class="landing__spotlight-visual">
          <div style="display: flex; justify-content: space-between; align-items: center">
            <span class="eyebrow eyebrow--paper">Çok Katmanlı Skorlama</span>
            <span class="mono" style="font-weight: 700">100 PUAN</span>
          </div>
          <div class="landing__phone-item" style="background: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.18); color: #fff">
            <strong>Yetkinlik + Metin + Deneyim</strong>
            <p style="margin-top: 6px; font-size: 0.86rem; color: rgba(255,255,255,0.8)">
              Kurum içi ilanlar, Jooble ve şirket kariyer sayfaları tek standartta puanlanır.
            </p>
          </div>
        </div>

        <div>
          <p class="eyebrow eyebrow--paper">Neden JoBridge?</p>
          <h2>Yapay zeka destekli, uçtan uca işe alım deneyimi.</h2>
          <p>
            Adaylar başvuru yapmadan önce uyum skorunu ve CV adaptasyon önerilerini görür;
            işverenler ise başvuru havuzunu puana göre sıralayıp tek tıkla Google Meet
            görüşmesi planlayabilir.
          </p>
        </div>
      </div>
    </section>

    <section id="roller" class="landing__personas landing__reveal">
      <h2>
        Modern kariyer yolculuğundaki
        <span>adaylar, işverenler ve İK ekipleri</span> için.
      </h2>

      <div class="landing__persona-grid">
        <div class="landing__persona">
          <div class="landing__persona-ring" aria-hidden="true">
            <svg width="72" height="72" viewBox="0 0 72 72" fill="none">
              <circle cx="36" cy="36" r="34" fill="currentColor" fill-opacity="0.08"/>
              <circle cx="36" cy="27" r="11" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="2"/>
              <path d="M18 56c2.5-9.5 9.5-14 18-14s15.5 4.5 18 14" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </div>
          <strong>Adaylar</strong>
          <p>CV oluşturun, ilanlara göre AI ile uyarlayın ve başvurularınızı anlık izleyin.</p>
        </div>

        <div class="landing__persona">
          <div class="landing__persona-ring" aria-hidden="true">
            <svg width="72" height="72" viewBox="0 0 72 72" fill="none">
              <circle cx="36" cy="36" r="34" fill="currentColor" fill-opacity="0.08"/>
              <rect x="18" y="25" width="36" height="26" rx="5" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="2"/>
              <path d="M28 25v-4a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v4" stroke="currentColor" stroke-width="2"/>
              <path d="M18 35h36" stroke="currentColor" stroke-width="2" opacity="0.65"/>
            </svg>
          </div>
          <strong>İşverenler</strong>
          <p>İlan açın, adayları uyum skoruna göre sıralayın ve teknik karneleri inceleyin.</p>
        </div>

        <div class="landing__persona">
          <div class="landing__persona-ring" aria-hidden="true">
            <svg width="72" height="72" viewBox="0 0 72 72" fill="none">
              <circle cx="36" cy="36" r="34" fill="currentColor" fill-opacity="0.08"/>
              <rect x="16" y="24" width="26" height="24" rx="5" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="2"/>
              <path d="m42 32 13-7v22l-13-7z" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
            </svg>
          </div>
          <strong>İK & Mülakat</strong>
          <p>Anlık mesajlaşma, bildirimler ve Google Meet takvim entegrasyonuyla hızlı karar alın.</p>
        </div>
      </div>
    </section>

    <section id="sss" class="landing__faq landing__reveal">
      <div class="landing__faq-head">
        <p class="eyebrow">Sık Sorulan Sorular</p>
        <h2>Merak edilenler</h2>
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

    <footer class="landing__bottom">
      <span>JoBridge · Akıllı Yetenek ve Kariyer Köprüsü</span>
      <span>Aday & İşveren Platformu</span>
    </footer>
  </div>

  <div v-else-if="auth.isCandidate" class="page">
    <section class="hero">
      <div class="hero__head">
        <div>
          <p class="eyebrow">Aday Paneli</p>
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
        <small>Kurum içi, Jooble ve şirket ilanlarını uyum skoruna göre inceleyin.</small>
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
                      :href="application.interview.meetLink"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn--sm btn--success"
                    >
                      Meet mülakatına katıl
                    </a>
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
                v-for="job in latestJobs"
                :key="job.id"
                class="ledger__row"
                :to="{ name: 'job-detail', params: { id: job.id } }"
              >
                <span class="ledger__index">{{ job.source === 'jooble' ? 'JB' : 'İÇ' }}</span>
                <span class="ledger__body">
                  <span class="ledger__title">{{ job.title }}</span>
                  <span class="ledger__meta">
                    <span>{{ job.company }}</span>
                    <span>{{ job.city || 'Uzaktan' }}</span>
                    <span>{{ formatDate(job.postedAt) }}</span>
                  </span>
                </span>
                <span class="ledger__aside">
                  <StatusPill :status="job.source" />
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
          <p class="eyebrow">İşveren Paneli</p>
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
          Kurum içi ilanlarınızı yayınlayın, adayları uyum skoruna göre sıralayın ve mülakatları planlayın.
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
          <p class="stat__note">Kurum içi pozisyon</p>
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
              text="İlk kurum içi ilanınızı açın; adaylar uyum skoruna göre otomatik sıralansın."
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
