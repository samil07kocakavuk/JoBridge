<script setup>
import { computed, onMounted, ref } from 'vue';
import { useAuthStore } from '../stores/auth';
import { listApplications, listCvs, listJobs } from '../api';
import StatusPill from '../components/StatusPill.vue';
import EmptyState from '../components/EmptyState.vue';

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
    <div class="landing__top">
      <router-link to="/" class="brand" aria-label="İstihdam Masası">
        <span class="brand__mark" aria-hidden="true"></span>
        <span>
          <span class="brand__word">İstihdam<em>Masası</em></span>
          <span class="brand__sub">Yetenek ile ilan<br />aynı masada</span>
        </span>
      </router-link>
      <router-link to="/login" class="btn btn--primary">Masa'ya gir <span class="arrow">→</span></router-link>
    </div>

    <section class="landing__hero">
      <div>
        <p class="eyebrow">Akıllı istihdam · Yerel masa</p>
        <h1>İş arama değil,<br /><em>eşleşme.</em></h1>
      </div>
      <div class="landing__hero-copy">
        <p>
          CV'ni masaya koy; Jooble ilanlarıyla yetkinlik bazlı eşleş, uyum skorunu
          gör ve başvurunu tek yerden yönet. İşveren tarafında adaylar skora göre
          sıralanır.
        </p>
        <router-link to="/login" class="btn btn--accent">Masa'ya otur <span class="arrow">→</span></router-link>
        <p class="landing__index">CV · İlan · Eşleşme · Başvuru</p>
      </div>
    </section>

    <section class="landing__grid">
      <div class="landing__cell">
        <p class="eyebrow eyebrow--plain">01 / CV</p>
        <h2>Bir CV değil,<br />bir dosya.</h2>
        <p>Yapılandırılmış deneyim, yetkinlik ve PDF metni aynı masada. Aktif CV'ni seç, başvuruda onu kullan.</p>
      </div>
      <div class="landing__cell">
        <p class="eyebrow eyebrow--plain">02 / Eşleşme</p>
        <h2>İlanı oku,<br />skoru gör.</h2>
        <p>Jooble ilanları normalize edilir; yetkinlik, metin ve deneyim bileşenleriyle şeffaf bir uyum skoru üretilir.</p>
      </div>
      <div class="landing__cell">
        <p class="eyebrow eyebrow--plain">03 / Doğrulama</p>
        <h2>SOAP ve gRPC<br />aynı masada.</h2>
        <p>CV özeti SOAP, analiz gRPC üzerinden çalışır. REST API, Vue arayüzü ve MySQL tek akışta buluşur.</p>
      </div>
    </section>

    <div class="landing__bottom">
      <span>Manisa Celal Bayar Üniversitesi · YZM 3101 / YZM 3219</span>
      <span>2026 · Yerel demo</span>
    </div>
  </div>

  <div v-else-if="auth.isCandidate" class="page">
    <section class="hero">
      <p class="eyebrow">Aday masası</p>
      <h1>Merhaba, <em>{{ displayName }}.</em></h1>
      <div class="hero__foot">
        <p class="lede">
          CV'lerini düzenle, aktif CV'ni seç ve ilanlarla eşleş. Başvurularının
          durumunu buradan takip et.
        </p>
        <div class="hero__actions">
          <router-link to="/cvs" class="btn btn--primary">CV'lerim <span class="arrow">→</span></router-link>
          <router-link to="/jobs" class="btn btn--ghost">İlanlara bak</router-link>
        </div>
      </div>
    </section>

    <div class="workflow-strip">
      <router-link to="/cvs/new" class="workflow-step">
        <span class="workflow-step__index">01</span>
        <strong>CV oluştur</strong>
        <small>CV’ni yükle veya formla tamamla.</small>
      </router-link>
      <router-link to="/jobs" class="workflow-step">
        <span class="workflow-step__index">02</span>
        <strong>İlan bul</strong>
        <small>Masayı, Jooble’ı ve şirket kariyerlerini ara.</small>
      </router-link>
      <router-link to="/applications" class="workflow-step">
        <span class="workflow-step__index">03</span>
        <strong>Başvurularını izle</strong>
        <small>Mülakat, teknik test ve mesajları takip et.</small>
      </router-link>
    </div>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 100%"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else>
      <div class="stats">
        <div class="stat">
          <p class="stat__label">CV dosyası</p>
          <p class="stat__value">{{ cvs.length }}</p>
          <p class="stat__note">{{ activeCv ? 'Aktif CV hazır' : 'Henüz CV yok' }}</p>
        </div>
        <div class="stat">
          <p class="stat__label">Başvuru</p>
          <p class="stat__value">{{ applications.length }}</p>
          <p class="stat__note">Tüm başvurular</p>
        </div>
        <div class="stat">
          <p class="stat__label">Kısa liste</p>
          <p class="stat__value">{{ shortlistedCount }}</p>
          <p class="stat__note">Olumlu dönüş</p>
        </div>
        <div class="stat">
          <p class="stat__label">Mülakat</p>
          <p class="stat__value">{{ interviewCount }}</p>
          <p class="stat__note">Devam eden süreç</p>
        </div>
      </div>

      <div class="split">
        <div class="stack-lg">
          <section>
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">01</span> Son başvurular</h2>
              <router-link to="/applications" class="text-link small">Tümü <span class="arrow">→</span></router-link>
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
                      İşverenin Meet mülakatına katıl →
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
              index="01"
              title="Masa henüz boş."
              text="İlanlara göz at, aktif CV'nle eşleş ve ilk başvurunu yap."
            >
              <router-link to="/jobs" class="btn btn--primary">İlanlara bak <span class="arrow">→</span></router-link>
            </EmptyState>
          </section>

          <section>
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">02</span> Masadan</h2>
              <router-link to="/jobs" class="text-link small">Tüm ilanlar <span class="arrow">→</span></router-link>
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
            <p v-else class="muted">Henüz ilan yok.</p>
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
                class="btn btn--sm btn--block"
                style="margin-top: 16px"
              >
                CV'yi aç
              </router-link>
            </template>
            <template v-else>
              <h3>Henüz CV yok.</h3>
              <p class="muted small" style="margin-top: 6px">Başvuru için önce bir CV oluştur.</p>
              <router-link to="/cvs/new" class="btn btn--sm btn--block" style="margin-top: 16px">
                Yeni CV
              </router-link>
            </template>
          </div>

          <div class="rail-card">
            <p class="rail-card__label">Masa notu</p>
            <dl class="meta-list">
              <div class="meta-list__row"><dt>CV</dt><dd>{{ cvs.length }}</dd></div>
              <div class="meta-list__row"><dt>Başvuru</dt><dd>{{ applications.length }}</dd></div>
              <div class="meta-list__row"><dt>Kısa liste</dt><dd>{{ shortlistedCount }}</dd></div>
              <div class="meta-list__row"><dt>İlan</dt><dd>{{ jobs.length }}</dd></div>
            </dl>
            <router-link to="/cvs/new" class="text-link small" style="display: inline-block; margin-top: 14px">
              Yeni CV oluştur <span class="arrow">→</span>
            </router-link>
          </div>
        </aside>
      </div>
    </template>
  </div>

  <div v-else class="page">
    <section class="hero">
      <p class="eyebrow">İşveren masası</p>
      <h1>İlanlarınız <em>masada.</em></h1>
      <div class="hero__foot">
        <p class="lede">
          Kurum içi ilan aç, başvuranları uyum skoruna göre oku ve
          mülakatları yönet.
        </p>
        <div class="hero__actions">
          <router-link to="/jobs/new" class="btn btn--primary">Yeni ilan <span class="arrow">→</span></router-link>
          <router-link to="/employer/applications" class="btn btn--accent">Başvuruları incele</router-link>
          <router-link to="/employer/jobs" class="btn btn--ghost">İlanlarım</router-link>
        </div>
      </div>
    </section>

    <div class="workflow-strip">
      <router-link to="/jobs/new" class="workflow-step">
        <span class="workflow-step__index">01</span>
        <strong>İlan aç</strong>
        <small>Doğal dille veya formla yeni pozisyon oluştur.</small>
      </router-link>
      <router-link to="/employer/applications" class="workflow-step">
        <span class="workflow-step__index">02</span>
        <strong>Başvuruları incele</strong>
        <small>Tüm ilanlardaki adayları tek listede gör.</small>
      </router-link>
      <router-link to="/meet" class="workflow-step">
        <span class="workflow-step__index">03</span>
        <strong>Mülakat planla</strong>
        <small>Google Meet bağlantısını bağla ve görüşme oluştur.</small>
      </router-link>
    </div>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 100%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else>
      <div class="stats stats--three">
        <div class="stat">
          <p class="stat__label">İlanlarınız</p>
          <p class="stat__value">{{ ownJobs.length }}</p>
          <p class="stat__note">Kurum içi ilan</p>
        </div>
        <div class="stat">
          <p class="stat__label">Açık ilan</p>
          <p class="stat__value">{{ openOwnJobs }}</p>
          <p class="stat__note">Başvuruya açık</p>
        </div>
        <div class="stat">
          <p class="stat__label">Kapalı ilan</p>
          <p class="stat__value">{{ closedOwnJobs }}</p>
          <p class="stat__note">Arşiv</p>
        </div>
      </div>

      <div class="split">
        <div class="stack-lg">
          <section>
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">01</span> İlanlarınız</h2>
              <router-link to="/jobs/new" class="text-link small">Yeni ilan <span class="arrow">→</span></router-link>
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
              index="01"
              title="İlk ilanı aç."
              text="Kurum içi ilan oluştur; başvuranlar skora göre sıralansın."
            >
              <router-link to="/jobs/new" class="btn btn--primary">Yeni ilan <span class="arrow">→</span></router-link>
            </EmptyState>
          </section>
        </div>

        <aside class="rail">
          <div class="rail-card rail-card--dark">
            <p class="rail-card__label">İlan yönetimi</p>
            <h3>İlanların masada.</h3>
            <p class="muted small" style="margin-top: 8px">
              Doğal dille yeni ilan aç, başvuranları AI ile sırala ve Meet mülakatı planla.
            </p>
            <div class="rail-actions" style="margin-top: 14px">
              <router-link to="/employer/jobs" class="btn btn--sm btn--block">İlanlarım</router-link>
              <router-link to="/jobs/new" class="btn btn--sm btn--ghost btn--block">Formla ilan aç</router-link>
            </div>
          </div>

          <div class="rail-card">
            <p class="rail-card__label">Hızlı işlem</p>
            <div class="rail-actions">
              <router-link to="/employer/jobs" class="btn btn--sm btn--block">İlanlarım</router-link>
              <router-link to="/meet" class="btn btn--sm btn--ghost btn--block">Google Meet hesabı</router-link>
            </div>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>
