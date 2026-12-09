<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { aiRecommendJobs, applyToJob, getJoobleStatus, getRecommendedJobs, importJoobleJobs, importLeverJobs, listApplications, listJobs, searchJoobleLive, searchLeverLive } from '../api';
import { useAuthStore } from '../stores/auth';
import PageHeader from '../components/PageHeader.vue';
import StatusPill from '../components/StatusPill.vue';
import EmptyState from '../components/EmptyState.vue';

const auth = useAuthStore();
const router = useRouter();

const jobs = ref([]);
const applications = ref([]);
const loading = ref(false);
const importing = ref(false);
const applyingId = ref('');
const jooble = ref(null);
const live = ref(null);
const liveSource = ref('jooble');
const liveLoading = ref(false);
const liveError = ref('');
const lastImport = ref(null);
const liveQuery = ref({ q: '', city: '', source: 'jooble' });
const visibleCount = ref(12);
const mode = ref('all');
const recommendedCv = ref(null);
const aiPrompt = ref('');
const aiRecommendation = ref(null);
const aiLoading = ref(false);

const filters = reactive({ q: '', city: '' });

const displayJobs = computed(() => jobs.value.slice(0, visibleCount.value));
const applicationsByJob = computed(
  () => new Map(applications.value.map((item) => [item.jobId, item]))
);

function applicationFor(jobId) {
  return applicationsByJob.value.get(jobId) ?? null;
}

function isOwner(job) {
  return auth.isEmployer && job.source === 'internal' && job.employerId === auth.user?.id;
}

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('tr-TR');
}

async function loadStatus() {
  try {
    jooble.value = await getJoobleStatus();
  } catch (error) {
    ElMessage.error(error.message);
  }
}

async function loadApplications() {
  if (!auth.isCandidate) return;
  try {
    applications.value = await listApplications();
  } catch {
    applications.value = [];
  }
}

async function loadJobs() {
  loading.value = true;
  visibleCount.value = 12;
  mode.value = 'all';
  recommendedCv.value = null;
  try {
    jobs.value = await listJobs({
      q: filters.q || undefined,
      city: filters.city || undefined
    });
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
}

async function loadRecommended() {
  loading.value = true;
  visibleCount.value = 12;
  try {
    const result = await getRecommendedJobs({
      q: filters.q || undefined,
      city: filters.city || undefined
    });
    jobs.value = result.jobs;
    recommendedCv.value = result.cv;
    mode.value = 'recommended';
  } catch (error) {
    if (error.payload?.error?.code === 'CV_REQUIRED') {
      ElMessage.warning('Öneriler için önce bir CV oluştur');
    } else {
      ElMessage.error(error.message);
    }
  } finally {
    loading.value = false;
  }
}

async function searchLive(source = 'jooble') {
  liveSource.value = source;

  if (!filters.q.trim() && !filters.city.trim()) {
    ElMessage.warning('Canlı arama için anahtar kelime veya şehir gir');
    return;
  }

  liveError.value = '';
  lastImport.value = null;
  liveLoading.value = true;
  liveQuery.value = {
    q: filters.q.trim(),
    city: filters.city.trim(),
    source
  };

  try {
    const request = source === 'lever'
      ? searchLeverLive({
          q: liveQuery.value.q,
          city: liveQuery.value.city,
          resultOnPage: 20
        })
      : searchJoobleLive({
          q: liveQuery.value.q,
          city: liveQuery.value.city,
          resultOnPage: 20
        });

    // Keep the local list and its count consistent with the live query.
    await loadJobs();
    live.value = await request;
  } catch (error) {
    live.value = null;
    liveError.value = error.message;
  } finally {
    liveLoading.value = false;
  }
}

async function importLive() {
  if (!liveQuery.value.q || !liveQuery.value.city) {
    ElMessage.warning('Masaya aktarmak için anahtar kelime ve şehir birlikte olmalı');
    return;
  }

  importing.value = true;
  try {
    const result = liveQuery.value.source === 'lever'
      ? await importLeverJobs({
          q: liveQuery.value.q,
          city: liveQuery.value.city,
          resultOnPage: 20
        })
      : await importJoobleJobs({
          keywords: liveQuery.value.q,
          location: liveQuery.value.city,
          resultOnPage: 20
        });

    lastImport.value = result;
    const sourceName = liveQuery.value.source === 'lever' ? 'Şirket kariyerleri' : (result.provider === 'fixture' ? 'Fixture' : 'Jooble');
    ElMessage.success(
      `${sourceName}: ${result.created} yeni, ${result.updated} güncel ilan masaya eklendi`
    );
    await loadJobs();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    importing.value = false;
  }
}

function closeLive() {
  live.value = null;
  liveError.value = '';
  lastImport.value = null;
}

function searchWithoutCity() {
  filters.city = '';
  searchLive(liveSource.value);
}

function showImported() {
  filters.q = '';
  loadJobs();
}

async function apply(job) {
  applyingId.value = job.id;
  try {
    const application = await applyToJob(job.id);
    applications.value = [...applications.value, application];
    ElMessage.success('Başvuru alındı');
  } catch (error) {
    if (error.payload?.error?.code === 'CV_REQUIRED') {
      ElMessage.warning('Başvuru için önce bir CV oluştur');
    } else {
      ElMessage.error(error.message);
    }
  } finally {
    applyingId.value = '';
  }
}

async function recommendWithAi() {
  if (aiPrompt.value.trim().length < 3) {
    ElMessage.warning('Nasıl bir iş aradığını kısaca yaz');
    return;
  }
  aiLoading.value = true;
  try {
    aiRecommendation.value = await aiRecommendJobs(aiPrompt.value);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    aiLoading.value = false;
  }
}

function showMore() {
  visibleCount.value += 12;
}

function clearFilters() {
  filters.q = '';
  filters.city = '';
  closeLive();
  loadJobs();
}

onMounted(async () => {
  await Promise.all([loadStatus(), loadJobs(), loadApplications()]);
});
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="Masa / İlan akışı"
      title="İlanlar"
      lead="Masadaki ilanlarda, Jooble'da veya şirket kariyerlerinde ara; şehirle daralt. Uygun ilanı aç, skorunu gör ve başvur."
    >
      <template #meta>
        <div class="page-head__meta">
          <span>Masadaki {{ jobs.length }} ilan</span>
          <span>Jooble + Lever</span>
        </div>
      </template>
      <template #actions>
        <button
          v-if="auth.isCandidate"
          type="button"
          class="btn"
          :class="mode === 'recommended' ? 'btn--ghost' : 'btn--primary'"
          :disabled="loading"
          @click="mode === 'recommended' ? loadJobs() : loadRecommended()"
        >
          {{ mode === 'recommended' ? 'Tüm ilanlar' : 'Bana en uygun' }}
        </button>
        <router-link v-if="auth.isEmployer" to="/jobs/new" class="btn btn--primary">
          Yeni ilan <span class="arrow">→</span>
        </router-link>
      </template>
    </PageHeader>

    <form class="job-search" role="search" @submit.prevent="loadJobs">
      <label class="job-search__field">
        <span class="field__label">Ne arıyorsun?</span>
        <input
          v-model="filters.q"
          class="input input--lg"
          type="search"
          placeholder="Pozisyon, şirket veya yetkinlik"
        />
      </label>
      <label class="job-search__field job-search__field--city">
        <span class="field__label">Nerede?</span>
        <input v-model="filters.city" class="input input--lg" placeholder="Şehir" />
      </label>
      <div class="job-search__actions">
        <button type="submit" class="btn btn--accent job-search__submit">
          İlan ara <span class="arrow">→</span>
        </button>
        <button type="button" class="btn btn--ghost" :disabled="liveLoading" @click="searchLive('jooble')">
          {{ liveLoading ? 'Aranıyor…' : "Jooble'da ara" }}
        </button>
        <button type="button" class="btn btn--ghost" :disabled="liveLoading" @click="searchLive('lever')">
          Kariyer ağları
        </button>
        <button type="button" class="btn btn--ghost" @click="clearFilters">Temizle</button>
      </div>
    </form>

    <div class="search-note">
      <span>
        <template v-if="filters.q || filters.city">
          “{{ [filters.q, filters.city].filter(Boolean).join(' · ') }}” için masada {{ jobs.length }} sonuç
        </template>
        <template v-else>
          Masadaki ilanlar · {{ jobs.length }} kayıt
        </template>
      </span>
      <span v-if="auth.isCandidate" class="search-note__hint">
        Başvurular aktif CV ile yapılır.
        <router-link to="/cvs">CV'lerim <span class="arrow">→</span></router-link>
      </span>
    </div>

    <section v-if="auth.isCandidate" class="panel" style="margin-bottom: 20px">
      <div class="panel__head">
        <div>
          <h2 class="panel__title">AI kariyer asistanı</h2>
          <p class="form-note">“Uzaktan çalışabileceğim Node.js ilanları” veya “beni en çok geliştirecek backend işleri” yaz.</p>
        </div>
        <span class="pill pill--success">Gemini</span>
      </div>
      <div class="panel__body stack">
        <div class="field-grid">
          <label class="field">
            <span class="field__label">İş isteğin</span>
            <input v-model="aiPrompt" class="input" placeholder="Bana uygun işleri bul…" @keyup.enter="recommendWithAi" />
          </label>
          <div class="field" style="justify-content: flex-end">
            <span class="field__label">&nbsp;</span>
            <button type="button" class="btn btn--primary" :disabled="aiLoading" @click="recommendWithAi">
              {{ aiLoading ? 'Aranıyor…' : 'AI ile iş bul' }}
            </button>
          </div>
        </div>

        <div v-if="aiRecommendation" class="prefill-box">
          <p class="small" style="margin: 0">{{ aiRecommendation.summary || 'AI önerileri' }}</p>
          <div class="ledger">
            <router-link
              v-for="(job, index) in aiRecommendation.jobs"
              :key="job.id"
              :to="{ name: 'job-detail', params: { id: job.id } }"
              class="ledger__row"
              style="padding: 10px 0"
            >
              <span class="ledger__index">{{ String(index + 1).padStart(2, '0') }}</span>
              <span class="ledger__body">
                <span class="ledger__title">{{ job.title }}</span>
                <span class="ledger__meta">{{ job.company }} · {{ job.city || 'Uzaktan' }} · {{ job.reason }}</span>
              </span>
              <span class="ledger__aside mono small">{{ job.match?.score ?? '—' }}/100</span>
            </router-link>
          </div>
        </div>
      </div>
    </section>

    <div class="jooble-line">
      <span>
        <strong>{{ jooble?.configured ? 'Jooble hattı açık' : 'Jooble hattı fixture' }}</strong>
        <span v-if="jooble"> · {{ jooble.provider }} · günlük {{ jooble.dailyLimit }} istek</span>
      </span>
      <a href="https://tr.jooble.org/api/about" target="_blank" rel="noreferrer" class="text-link">
        API hattı <span class="arrow">↗</span>
      </a>
    </div>


    <section v-if="live || liveLoading || liveError" class="panel live-panel">
      <div class="panel__head">
        <div>
          <h2 class="panel__title">{{ (live?.source || liveSource) === 'lever' ? 'Şirket kariyerleri' : 'Jooble canlı' }}</h2>
          <p class="form-note">
            <template v-if="liveQuery.q || liveQuery.city">
              “{{ [liveQuery.q, liveQuery.city].filter(Boolean).join(' · ') }}”
            </template>
            <template v-if="live">
              · {{ live.totalCount.toLocaleString('tr-TR') }} sonuç
            </template>
          </p>
        </div>
        <div class="cluster">
          <button
            v-if="live && live.jobs.length"
            type="button"
            class="btn btn--sm btn--accent"
            :disabled="importing || !liveQuery.q || !liveQuery.city"
            @click="importLive"
          >
            {{ importing ? 'Aktarılıyor…' : `${live.matchedCount} sonucu aktar` }}
          </button>
          <button type="button" class="btn btn--sm btn--ghost" @click="closeLive">Kapat</button>
        </div>
      </div>

      <div v-if="liveLoading" class="panel__body stack-sm">
        <div class="skeleton skeleton--line" style="width: 70%"></div>
        <div class="skeleton skeleton--line" style="width: 100%"></div>
      </div>

      <div v-else-if="liveError" class="panel__body">
        <p class="login__error">{{ liveError }}</p>
        <button type="button" class="btn btn--sm btn--ghost" style="margin-top: 12px" @click="searchLive(liveSource)">
          Tekrar dene
        </button>
      </div>

      <template v-else-if="live">
        <div class="live-meta">
          <span>
            {{ (live?.source || liveSource) === 'lever' ? 'Lever · Trendyol / Peak Games / DreamGames' : (live.provider === 'jooble' ? 'Jooble canlı' : 'Fixture') }}
            · {{ live.cached ? 'cache' : 'yeni istek' }}
          </span>
          <span>
            {{ live.rawCount }} tarandı · {{ live.matchedCount }} filtreye uydu ·
            {{ live.jobs.length }} gösteriliyor · toplam {{ live.totalCount.toLocaleString('tr-TR') }}
          </span>
        </div>

        <p v-if="live.fallback" class="live-fallback-note">
          “{{ liveQuery.q }}” için Jooble’ın Türkçe sonuçları uygun değildi; “{{ live.queryUsed }}”
          aramasıyla {{ live.matchedCount }} ilan bulundu.
        </p>

        <p v-if="live.source === 'jooble' && live.matchedCount > 0 && live.matchedCount < live.rawCount" class="live-filter-note">
          Jooble’ın {{ live.rawCount }} sonucundan {{ live.matchedCount }} tanesi
          “{{ [liveQuery.q, liveQuery.city].filter(Boolean).join(' · ') }}” filtrelerinin ikisine de uydu.
        </p>

        <p v-if="lastImport" class="live-import-note">
          {{ lastImport.created }} yeni, {{ lastImport.updated }} güncel aktarıldı.
          Yerel filtrede {{ jobs.length }} eşleşme var.
          <button type="button" class="text-link" @click="showImported">Tüm şehir ilanlarını göster</button>
        </p>

        <div v-if="live.jobs.length" class="live-list">
          <a
            v-for="(job, index) in live.jobs.slice(0, 10)"
            :key="job.externalId || index"
            :href="job.url"
            target="_blank"
            rel="noreferrer"
            class="live-row"
          >
            <span class="ledger__index">{{ String(index + 1).padStart(2, '0') }}</span>
            <span class="live-row__body">
              <span class="live-row__title">{{ job.title }}</span>
              <span class="live-row__meta">
                {{ job.company }} · {{ job.city || 'Şehir yok' }} · {{ formatDate(job.postedAt) }}
              </span>
              <span class="live-row__snippet">{{ job.snippet }}</span>
            </span>
            <span class="live-row__aside">
              <StatusPill :status="live.source === 'lever' ? 'lever' : 'jooble'" />
              <span class="mono small muted">Kaynak ↗</span>
            </span>
          </a>
        </div>
        <div v-else class="panel__body">
          <p class="muted">
            <template v-if="live.source === 'lever'">
              Şirket kariyerlerinde {{ live.totalCount.toLocaleString('tr-TR') }} sonuç var; “{{ [liveQuery.q, liveQuery.city].filter(Boolean).join(' · ') }}”
              filtrelerinin ikisine de uyan sonuç yok.
            </template>
            <template v-else>
              Jooble {{ live.totalCount.toLocaleString('tr-TR') }} sonuç döndürdü; “{{ [liveQuery.q, liveQuery.city].filter(Boolean).join(' · ') }}”
              filtrelerinin ikisine de uyan sonuç yok.
            </template>
          </p>
          <button v-if="liveQuery.city" type="button" class="btn btn--sm btn--ghost" style="margin-top: 12px" @click="searchWithoutCity">
            Şehri kaldırıp {{ live.source === 'lever' ? 'şirket kariyerlerinde' : "Jooble'da" }} ara
          </button>
        </div>
        <p v-if="live.jobs.length > 10" class="panel__body form-note">
          İlk 10 sonuç gösteriliyor. Masaya aktarınca eşleşen sonuçların tamamı yerel listeye eklenir.
        </p>
      </template>
    </section>

    <div v-if="mode === 'recommended'" class="recommend-banner">
      <span>
        <strong>{{ recommendedCv?.title || 'Aktif CV' }}</strong> ile skora göre sıralı
        · {{ recommendedCv?.skills?.length ?? 0 }} yetkinlik
      </span>
      <router-link to="/cvs" class="text-link small">CV değiştir <span class="arrow">→</span></router-link>
    </div>

    <div class="results-bar">
      <p class="mono small muted">
        {{ mode === 'recommended' ? 'Bana uygun' : 'Masadaki ilanlar' }} · {{ jobs.length }} kayıt · {{ displayJobs.length }} gösteriliyor
      </p>
      <p class="mono small muted results-bar__meta">
        {{ filters.city ? `Şehir: ${filters.city}` : 'Tüm şehirler' }} · {{ mode === 'recommended' ? 'Skor ↓' : 'Yeni → eski' }}
      </p>
    </div>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="!jobs.length"
      index="02"
      title="Bu aramada ilan yok."
      text="Şehri temizle veya farklı bir pozisyon/yetkinlik ara."
    >
      <button type="button" class="btn btn--ghost" @click="clearFilters">Filtreleri temizle</button>
      <button type="button" class="btn btn--primary" :disabled="liveLoading" @click="searchLive('jooble')">
        Jooble'da ara
      </button>
      <button type="button" class="btn btn--ghost" :disabled="liveLoading" @click="searchLive('lever')">
        Kariyer ağları
      </button>
    </EmptyState>

    <div v-else class="ledger">
      <article v-for="(job, index) in displayJobs" :key="job.id" class="ledger__row job-row">
        <span class="ledger__index">{{ String(index + 1).padStart(2, '0') }}</span>

        <div class="ledger__body">
          <div class="cluster">
            <router-link
              :to="{ name: 'job-detail', params: { id: job.id } }"
              class="ledger__title"
            >
              {{ job.title }}
            </router-link>
            <StatusPill :status="job.source" />
            <StatusPill
              v-if="applicationFor(job.id)"
              :status="applicationFor(job.id).status"
            />
          </div>

          <div class="ledger__meta">
            <span>{{ job.company }}</span>
            <span>{{ job.city || 'Uzaktan' }}</span>
            <span>{{ formatDate(job.postedAt) }}</span>
            <span v-if="job.salary">{{ job.salary }}</span>
          </div>

          <div class="skills" style="margin-top: 10px">
            <span v-for="skill in (job.skills ?? []).slice(0, 4)" :key="skill" class="skill">{{ skill }}</span>
            <span v-if="(job.skills ?? []).length > 4" class="skill">+{{ job.skills.length - 4 }}</span>
          </div>
        </div>

        <div class="ledger__aside">
          <div v-if="job.match" class="match-compact">
            <strong>{{ job.match.score }}</strong>
            <span>/100 uyum</span>
            <small v-if="job.match.missingSkills?.length">{{ job.match.missingSkills.length }} eksik</small>
          </div>
          <StatusPill :status="job.status" />
          <div class="ledger__actions">
            <router-link
              :to="{ name: 'job-detail', params: { id: job.id } }"
              class="btn btn--sm"
            >
              Detay
            </router-link>
            <router-link
              v-if="job.match"
              :to="{ name: 'job-gap', params: { id: job.id } }"
              class="btn btn--sm btn--ghost"
            >
              Gap
            </router-link>
            <button
              v-if="auth.isCandidate && !applicationFor(job.id) && job.status === 'open'"
              type="button"
              class="btn btn--sm btn--accent"
              :disabled="applyingId === job.id"
              @click="apply(job)"
            >
              {{ applyingId === job.id ? '…' : 'Başvur' }}
            </button>
            <router-link
              v-if="isOwner(job)"
              :to="{ name: 'job-applicants', params: { id: job.id } }"
              class="btn btn--sm btn--ghost"
            >
              Başvuranlar
            </router-link>
          </div>
        </div>
      </article>
    </div>

    <div v-if="!loading && visibleCount < jobs.length" class="center" style="margin-top: 24px">
      <button type="button" class="btn btn--ghost" @click="showMore">
        {{ Math.min(12, jobs.length - visibleCount) }} ilan daha göster
      </button>
    </div>
  </div>
</template>
