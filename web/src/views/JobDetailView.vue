<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  aiTailorCv,
  applyToJob,
  deleteJob,
  getJob,
  getJobMatch,
  getProfile,
  listApplications,
  previewJobAtsCv,
  recordJobView,
  updateProfile,
  updateProfileSkills,
  withdrawApplication
} from '../api';
import { useAuthStore } from '../stores/auth';
import { useViewedJobs } from '../composables/useViewedJobs';
import AtsCvPreviewModal from '../components/AtsCvPreviewModal.vue';
import PageHeader from '../components/PageHeader.vue';
import StatusPill from '../components/StatusPill.vue';
import ScoreMeter from '../components/ScoreMeter.vue';
import SkillList from '../components/SkillList.vue';
import PublicHeader from '../components/PublicHeader.vue';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { markJobViewed } = useViewedJobs();

const job = ref(null);
const loading = ref(true);
const match = ref(null);
const matchError = ref('');
const application = ref(null);
const applying = ref(false);
const matchLoading = ref(false);
const profileComplete = ref(false);
const tailoring = ref(false);
const tailorApplying = ref(false);
const tailorDialogVisible = ref(false);
const tailored = ref(null);
const atsModalOpen = ref(false);
const atsModalLoading = ref(false);
const atsModalData = ref(null);

async function openAtsPreview() {
  if (!job.value?.id || !auth.isCandidate) return;
  atsModalData.value = { atsCv: null, match: null, job: job.value };
  atsModalOpen.value = true;
  atsModalLoading.value = true;
  try {
    atsModalData.value = await previewJobAtsCv(job.value.id);
  } catch (error) {
    ElMessage.error(error.message);
    atsModalOpen.value = false;
  } finally {
    atsModalLoading.value = false;
  }
}

const isOwner = computed(
  () => auth.isEmployer && job.value?.source === 'internal' && job.value?.employerId === auth.user?.id
);

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('tr-TR');
}

async function load() {
  loading.value = true;
  try {
    job.value = await getJob(route.params.id);
    markJobViewed(job.value?.id || route.params.id);
    if (auth.isCandidate && job.value?.id) {
      recordJobView(job.value.id).catch(() => {});
    }
    await loadCandidateState();
  } catch (error) {
    ElMessage.error(error.message);
    router.push({ name: 'jobs' });
  } finally {
    loading.value = false;
  }
}

async function loadCandidateState() {
  if (!auth.isCandidate) return;

  matchLoading.value = true;
  try {
    const [applications, profileData] = await Promise.all([
      listApplications().catch(() => []),
      getProfile().catch(() => null)
    ]);
    application.value = applications.find((item) => item.jobId === job.value.id) ?? null;
    profileComplete.value = Boolean(
      profileData &&
      (profileData.headline?.trim() ||
        profileData.summary?.trim() ||
        profileData.skills?.length ||
        profileData.experiences?.length ||
        profileData.educations?.length)
    );
  } catch {
    application.value = null;
  }

  try {
    match.value = await getJobMatch(job.value.id);
    matchError.value = '';
  } catch (error) {
    match.value = null;
    matchError.value = error.message;
  } finally {
    matchLoading.value = false;
  }
}

async function apply() {
  applying.value = true;
  try {
    application.value = await applyToJob(job.value.id, match.value?.cvId);
    ElMessage.success('Başvuru alındı');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    applying.value = false;
  }
}

async function withdraw() {
  try {
    await ElMessageBox.confirm('Başvuru geri çekilsin mi?', 'Başvuruyu geri çek', {
      type: 'warning'
    });
  } catch {
    return;
  }

  try {
    await withdrawApplication(application.value.id);
    ElMessage.success('Başvuru geri çekildi');
    await loadCandidateState();
  } catch (error) {
    ElMessage.error(error.message);
  }
}

async function remove() {
  try {
    await ElMessageBox.confirm(`"${job.value.title}" silinsin mi?`, 'İlan sil', { type: 'warning' });
  } catch {
    return;
  }

  try {
    await deleteJob(job.value.id);
    ElMessage.success('İlan silindi');
    router.push({ name: 'jobs' });
  } catch (error) {
    ElMessage.error(error.message);
  }
}

async function tailorCv() {
  tailoring.value = true;
  try {
    tailored.value = await aiTailorCv(job.value.id);
    tailorDialogVisible.value = true;
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    tailoring.value = false;
  }
}

async function applyTailoredCv() {
  if (!tailored.value) return;
  tailorApplying.value = true;
  try {
    const ops = [];
    const patch = {};
    if (tailored.value.suggestions?.headline) patch.headline = tailored.value.suggestions.headline;
    if (tailored.value.suggestions?.summary) patch.summary = tailored.value.suggestions.summary;
    if (Object.keys(patch).length) ops.push(updateProfile(patch));
    if (tailored.value.suggestions?.skills?.length) {
      ops.push(updateProfileSkills(tailored.value.suggestions.skills));
    }
    await Promise.all(ops);
    ElMessage.success('Profil ilana göre güncellendi');
    tailorDialogVisible.value = false;
    await loadCandidateState();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    tailorApplying.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div :class="{ 'public-shell': !auth.isAuthenticated }">
    <PublicHeader v-if="!auth.isAuthenticated" :redirect="route.fullPath" />
    <div class="page" :class="{ 'public-shell__main': !auth.isAuthenticated }">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 60%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else-if="job">
      <PageHeader>
        <template #title>
          <h1 class="detail-title">
            {{ job.title }}
            <StatusPill :status="job.status" />
          </h1>
        </template>
        <template #meta>
          <div class="detail-sub">
            <router-link
              v-if="job.companyId"
              :to="{ name: 'company', params: { id: job.companyId } }"
              class="text-link"
            >
              {{ job.company }}
            </router-link>
            <span v-else>{{ job.company }}</span>
            <span>{{ job.city || 'Uzaktan' }}</span>
            <span>{{ formatDate(job.postedAt) }}</span>
            <span v-if="job.salary">{{ job.salary }}</span>
          </div>
        </template>
        <template #actions>
          <button type="button" class="btn btn--ghost" @click="router.push({ name: 'jobs' })">Geri</button>
          <template v-if="isOwner">
            <button
              type="button"
              class="btn"
              @click="router.push({ name: 'job-applicants', params: { id: job.id } })"
            >
              Başvuranlar
            </button>
            <button
              type="button"
              class="btn btn--ghost"
              @click="router.push({ name: 'job-edit', params: { id: job.id } })"
            >
              Düzenle
            </button>
            <button type="button" class="btn btn--danger" @click="remove">Sil</button>
          </template>
        </template>
      </PageHeader>

      <div class="split split--job">
        <div class="stack-lg">
          <section class="section">
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">01</span> İlan</h2>
            </div>
            <p v-if="job.description" class="detail-body">{{ job.description }}</p>
            <p v-else class="muted">Açıklama girilmedi.</p>

            <div style="margin-top: 20px">
              <SkillList :skills="job.skills ?? []" label="Aranan yetkinlikler" />
            </div>
          </section>

        </div>

        <aside class="rail">
          <div v-if="!auth.isAuthenticated" class="rail-card rail-card--dark">
            <p class="rail-card__label">Başvuru & Uyum Skoru</p>
            <p class="small" style="margin-top: 8px; opacity: 0.85">
              CV uyum skorunu görmek, özgeçmişini ilana uyarlamak ve tek tıkla başvurmak için giriş yap.
            </p>
            <div class="rail-actions" style="margin-top: 16px">
              <router-link
                :to="{ name: 'login', query: { redirect: route.fullPath } }"
                class="btn btn--sm btn--accent btn--block"
              >
                Giriş yap ve başvur
              </router-link>
            </div>
          </div>

          <div v-if="auth.isCandidate" class="rail-card rail-card--dark">
            <p class="rail-card__label">Uyum skoru</p>

            <div v-if="matchLoading" class="stack-sm">
              <div class="skeleton skeleton--line" style="width: 70%"></div>
              <div class="skeleton skeleton--line" style="width: 100%"></div>
            </div>

            <template v-else-if="match">
              <ScoreMeter :score="match.score" :components="match.components" tone="olive" />

              <p class="small" style="margin-top: 10px">
                <span class="pill pill--info mono">
                  {{
                    match.totalApplicants === 0
                      ? 'Henüz başvuru yok — ilk başvuran sen olabilirsin'
                      : `${match.totalApplicants} başvuru arasında #${match.rank}`
                  }}
                </span>
              </p>

              <div class="stack-sm" style="margin-top: 16px">
                <SkillList :skills="match.matchedSkills ?? []" variant="match" label="Eşleşen" />
                <SkillList :skills="match.missingSkills ?? []" variant="missing" label="Eksik" />
              </div>

              <router-link
                :to="{ name: 'job-gap', params: { id: job.id } }"
                class="text-link small"
                style="display: inline-block; margin-top: 12px"
              >
                Detaylı gap raporu <span class="arrow">→</span>
              </router-link>

              <div class="cluster" style="margin-top: 16px">
                <StatusPill v-if="application" :status="application.status" />
                <span v-if="application" class="mono small muted">
                  {{ formatDate(application.appliedAt) }}
                </span>
              </div>

              <div class="rail-actions">
                <button
                  type="button"
                  class="btn btn--sm btn--block"
                  @click="openAtsPreview"
                >
                  ATS CV Oluştur
                </button>
                <button
                  type="button"
                  class="btn btn--sm btn--ghost btn--block"
                  :disabled="tailoring"
                  @click="tailorCv"
                >
                  {{ tailoring ? 'Profil uyarlanıyor…' : 'Profilimi Bu İlana Uyarla' }}
                </button>
                <button
                  v-if="!application && job.status === 'open'"
                  type="button"
                  class="btn btn--sm btn--accent btn--block"
                  :disabled="applying"
                  @click="apply"
                >
                  {{ applying ? 'Başvuruluyor…' : 'Bu ilana başvur' }}
                </button>
                <button
                  v-if="application && application.status !== 'withdrawn'"
                  type="button"
                  class="btn btn--sm btn--danger btn--block"
                  @click="withdraw"
                >
                  Başvuruyu geri çek
                </button>
                <span v-if="job.status === 'closed'" class="mono small muted">İlan başvuruya kapalı.</span>
              </div>
            </template>

            <template v-else>
              <p class="small" style="margin-top: 10px">
                {{
                  profileComplete
                    ? (matchError || 'Uyum skoru hesaplanamadı.')
                    : 'Uyum skoru için profil bilgilerinizi (özet, yetkinlik veya deneyim) tamamlayın.'
                }}
              </p>
              <router-link to="/profile" class="btn btn--sm btn--block" style="margin-top: 14px">
                {{ profileComplete ? 'Profili görüntüle' : 'Profilini tamamla' }}
              </router-link>
            </template>
          </div>

          <div class="rail-card">
            <p class="rail-card__label">İlan künyesi</p>
            <dl class="meta-list">
              <div class="meta-list__row">
                <dt>Şirket</dt>
                <dd>
                  <router-link
                    v-if="job.companyId"
                    :to="{ name: 'company', params: { id: job.companyId } }"
                    class="text-link"
                  >
                    {{ job.company }}
                  </router-link>
                  <span v-else>{{ job.company }}</span>
                </dd>
              </div>
              <div class="meta-list__row"><dt>Şehir</dt><dd>{{ job.city || 'Uzaktan' }}</dd></div>
              <div class="meta-list__row"><dt>Maaş</dt><dd>{{ job.salary || 'Belirtilmedi' }}</dd></div>
              <div class="meta-list__row"><dt>Tip</dt><dd>{{ job.employmentType || 'Belirtilmedi' }}</dd></div>
              <div class="meta-list__row"><dt>Yayın</dt><dd>{{ formatDate(job.postedAt) }}</dd></div>
            </dl>
          </div>

          <div v-if="isOwner" class="rail-card">
            <p class="rail-card__label">İşveren</p>
            <p class="small muted">Bu ilan size ait. Başvuranları uyum skoruna göre okuyun.</p>
            <div class="rail-actions">
              <router-link
                :to="{ name: 'job-applicants', params: { id: job.id } }"
                class="btn btn--sm btn--primary btn--block"
              >
                Başvuranları aç
              </router-link>
            </div>
          </div>
        </aside>
      </div>

      <el-dialog
        v-model="tailorDialogVisible"
        title="İlana Özel Profil Adaptasyonu (Halüsinasyonsuz)"
        width="640px"
      >
        <div v-if="tailored" class="stack-sm">
          <p class="small muted">{{ tailored.message }}</p>

          <div class="tailor-block">
            <p class="rail-card__label">Önerilen Başlık</p>
            <p class="small">{{ tailored.suggestions?.headline || '—' }}</p>
          </div>

          <div class="tailor-block">
            <p class="rail-card__label">Önerilen Özet</p>
            <p class="small detail-body">{{ tailored.suggestions?.summary || '—' }}</p>
          </div>

          <div v-if="tailored.highlightedExperiences?.length" class="tailor-block">
            <p class="rail-card__label">Öne Çıkarılacak Deneyimler</p>
            <ul class="tailor-list">
              <li v-for="(item, idx) in tailored.highlightedExperiences" :key="idx" class="small">
                {{ item }}
              </li>
            </ul>
          </div>

          <SkillList
            v-if="tailored.suggestions?.skills?.length"
            :skills="tailored.suggestions.skills"
            variant="match"
            label="Önceliklendirilen Mevcut Yetkinlikler"
          />

          <SkillList
            v-if="tailored.missingSkills?.length"
            :skills="tailored.missingSkills"
            variant="missing"
            label="Eksik Yetkinlikler (Profile eklenmedi)"
          />
        </div>

        <template #footer>
          <div class="cluster" style="justify-content: flex-end">
            <button type="button" class="btn btn--sm btn--ghost" @click="tailorDialogVisible = false">
              Kapat
            </button>
            <button
              type="button"
              class="btn btn--sm btn--accent"
              :disabled="tailorApplying"
              @click="applyTailoredCv"
            >
              {{ tailorApplying ? 'Uygulanıyor…' : 'Profilime Uygula' }}
            </button>
          </div>
        </template>
      </el-dialog>
    </template>
    </div>
    <AtsCvPreviewModal
      :open="atsModalOpen"
      :loading="atsModalLoading"
      :ats-cv="atsModalData?.atsCv"
      :match="atsModalData?.match"
      :job="atsModalData?.job"
      @close="atsModalOpen = false"
    />
  </div>
</template>

<style scoped>
.detail-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin-top: 14px;
}

.tailor-block {
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 6px;
}

.tailor-list {
  margin: 6px 0 0 18px;
  padding: 0;
}
</style>
