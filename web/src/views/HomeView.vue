<script setup>
import { computed, onMounted, ref } from 'vue';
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
  if (!auth.isAuthenticated) return;
  loading.value = true;
  try {
    if (auth.isCandidate) await loadCandidate();
    else await loadEmployer();
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div v-if="!auth.isAuthenticated" class="landing">
    <header class="landing__nav">
      <BrandLogo />
      <div class="landing__nav-actions">
        <ThemeToggle />
        <router-link to="/login" class="btn btn--ghost">Giriş yap</router-link>
        <router-link to="/login" class="btn btn--primary">Hemen başla</router-link>
      </div>
    </header>

    <section class="landing__hero">
      <div>
        <p class="eyebrow">Akıllı Kariyer & Yetenek Köprüsü</p>
        <h1 class="landing__title">
          Yetenek ile doğru fırsatı <span>tek akışta</span> birleştirin.
        </h1>
        <p class="landing__desc">
          JoBridge; yapılandırılmış CV yönetimi, canlı ilan havuzu, şeffaf uyum skoru ve
          uçtan uca başvuru takibiyle adaylar ve işverenler arasında akıllı bir köprü kurar.
        </p>
        <div class="landing__cta">
          <router-link to="/login" class="btn btn--primary">Platforma giriş yap</router-link>
          <router-link to="/login" class="btn">İşveren olarak keşfet</router-link>
        </div>
      </div>

      <div class="landing__preview" aria-label="Örnek eşleşme önizlemesi">
        <div class="landing__preview-head">
          <span>Canlı Eşleşme Özeti</span>
          <span class="pill pill--success">Aktif Eşleşme</span>
        </div>
        <div class="landing__preview-card">
          <div>
            <strong>Senior Frontend Developer</strong>
            <p class="muted small">İstanbul · Hibrit · Vue 3 / TypeScript</p>
          </div>
          <span class="pill pill--success mono">92 / 100</span>
        </div>
        <div class="landing__preview-card">
          <div>
            <strong>Backend Platform Engineer</strong>
            <p class="muted small">Uzaktan · Node.js / MySQL</p>
          </div>
          <span class="pill pill--info mono">86 / 100</span>
        </div>
        <div class="landing__preview-card">
          <div>
            <strong>AI Eksik Yetkinlik Analizi</strong>
            <p class="muted small">CV adaptasyonu ve teknik test hazır</p>
          </div>
          <span class="pill pill--warning">Hazır</span>
        </div>
      </div>
    </section>

    <section class="landing__features">
      <article class="landing__feature">
        <div class="landing__feature-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>
        </div>
        <h2>Akıllı CV & PDF Analizi</h2>
        <p>PDF veya DOCX özgeçmişinizi saniyeler içinde ayrıştırın, ilana özel AI adaptasyonu ile güçlendirin.</p>
      </article>
      <article class="landing__feature">
        <div class="landing__feature-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
        </div>
        <h2>Şeffaf Uyum Skoru</h2>
        <p>Yetkinlik, metin ve deneyim bileşenleriyle her ilan için 100 üzerinden net eşleşme ve gap raporu alın.</p>
      </article>
      <article class="landing__feature">
        <div class="landing__feature-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="6" width="14" height="12" rx="2"/><path d="m16 10 6-3v10l-6-3z"/></svg>
        </div>
        <h2>Tek Merkezden Mülakat & İletişim</h2>
        <p>Teknik değerlendirme, anlık mesajlaşma ve Google Meet mülakat planlamasını tek panelde yönetin.</p>
      </article>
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
