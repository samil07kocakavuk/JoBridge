<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { getJob, listApplicants, updateApplicationStatus } from '../api';
import PageHeader from '../components/PageHeader.vue';
import StatusPill from '../components/StatusPill.vue';
import ScoreMeter from '../components/ScoreMeter.vue';
import EmptyState from '../components/EmptyState.vue';
import SkillList from '../components/SkillList.vue';

const route = useRoute();
const router = useRouter();

const job = ref(null);
const applicants = ref([]);
const loading = ref(true);
const updatingId = ref('');

const shortlistedCount = computed(
  () => applicants.value.filter((item) => ['shortlisted', 'interview'].includes(item.status)).length
);
const averageScore = computed(() => {
  if (!applicants.value.length) return 0;
  const total = applicants.value.reduce((sum, item) => sum + (Number(item.matchScore) || 0), 0);
  return Math.round(total / applicants.value.length);
});

function displayName(applicant) {
  const name = applicant.candidateName?.trim();
  if (!name || name === 'candidate') return 'Aday';
  if (name === 'employer') return 'İşveren';
  return name;
}

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('tr-TR');
}

async function load() {
  loading.value = true;
  try {
    job.value = await getJob(route.params.id);
    applicants.value = await listApplicants(route.params.id);
  } catch (error) {
    ElMessage.error(error.message);
    router.push({ name: 'jobs' });
  } finally {
    loading.value = false;
  }
}

async function setStatus(applicant, status) {
  updatingId.value = applicant.id;
  try {
    await updateApplicationStatus(applicant.id, status);
    ElMessage.success('Başvuru durumu güncellendi');
    await load();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    updatingId.value = '';
  }
}

onMounted(load);
</script>

<template>
  <div class="page">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 50%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else-if="job">
      <PageHeader
        eyebrow="İşveren masası / Aday havuzu"
        title="Başvuranlar"
        :lead="`${job.title} · ${job.company} — Adaylar uyum skoruna göre sıralanır.`"
      >
        <template #meta>
          <div class="page-head__meta">
            <span>{{ applicants.length }} aday</span>
            <span>{{ shortlistedCount }} kısa liste</span>
          </div>
        </template>
        <template #actions>
          <button type="button" class="btn btn--ghost" @click="router.push({ name: 'job-detail', params: { id: job.id } })">
            İlana dön
          </button>
        </template>
      </PageHeader>

      <EmptyState
        v-if="!applicants.length"
        index="04"
        title="Havuz henüz boş."
        text="Bu ilana henüz başvuru yok. İlanı paylaş veya Jooble hattından aday çek."
      >
        <button type="button" class="btn btn--ghost" @click="router.push({ name: 'job-detail', params: { id: job.id } })">
          İlana dön
        </button>
      </EmptyState>

      <template v-else>
        <div class="stats">
          <div class="stat">
            <p class="stat__label">Aday</p>
            <p class="stat__value">{{ applicants.length }}</p>
            <p class="stat__note">Başvuru</p>
          </div>
          <div class="stat">
            <p class="stat__label">Ortalama skor</p>
            <p class="stat__value">{{ averageScore }}</p>
            <p class="stat__note">/ 100</p>
          </div>
          <div class="stat">
            <p class="stat__label">Kısa liste</p>
            <p class="stat__value">{{ shortlistedCount }}</p>
            <p class="stat__note">Olumlu</p>
          </div>
          <div class="stat">
            <p class="stat__label">İlan</p>
            <p class="stat__value" style="font-size: 24px">{{ job.status === 'open' ? 'Açık' : 'Kapalı' }}</p>
            <p class="stat__note">{{ formatDate(job.postedAt) }}</p>
          </div>
        </div>

        <div class="rank-list">
          <article v-for="(applicant, index) in applicants" :key="applicant.id" class="rank-row">
            <span class="rank-row__num">{{ String(index + 1).padStart(2, '0') }}</span>

            <div>
              <div class="rank-row__name">
                {{ displayName(applicant) }}
              </div>
              <div class="rank-row__meta">
                {{ applicant.candidateEmail || 'E-posta yok' }} · {{ applicant.cv?.title || 'CV' }}
                <span v-if="applicant.cv?.headline"> · {{ applicant.cv.headline }}</span>
              </div>

              <div class="stack-xs" style="margin-top: 12px">
                <SkillList :skills="applicant.matchedSkills ?? []" variant="match" label="Eşleşen" />
                <SkillList :skills="applicant.missingSkills ?? []" variant="missing" label="Eksik" />
              </div>

              <div class="rank-row__actions">
                <router-link
                  :to="{ name: 'applicant-detail', params: { jobId: job.id, applicationId: applicant.id } }"
                  class="btn btn--sm"
                >
                  Karne
                </router-link>
                <button
                  type="button"
                  class="btn btn--sm btn--primary"
                  @click="router.push({ name: 'messages', query: { applicationId: applicant.id } })"
                >
                  Mesaj
                </button>
                <button
                  type="button"
                  class="btn btn--sm btn--success"
                  :disabled="updatingId === applicant.id || applicant.status === 'shortlisted'"
                  @click="setStatus(applicant, 'shortlisted')"
                >
                  Kısa liste
                </button>
                <button
                  type="button"
                  class="btn btn--sm btn--warning"
                  :disabled="updatingId === applicant.id || applicant.status === 'interview'"
                  @click="setStatus(applicant, 'interview')"
                >
                  Mülakat
                </button>
                <button
                  type="button"
                  class="btn btn--sm btn--danger"
                  :disabled="updatingId === applicant.id || applicant.status === 'rejected'"
                  @click="setStatus(applicant, 'rejected')"
                >
                  Reddet
                </button>
              </div>
            </div>

            <div class="rank-row__side">
              <ScoreMeter :score="applicant.matchScore" :components="applicant.matchComponents" />
            </div>

            <div class="rank-row__side">
              <StatusPill :status="applicant.status" />
              <StatusPill
                v-if="applicant.technicalScore != null"
                tone="success"
                :label="`Teknik ${applicant.technicalScore}`"
              />
              <span class="rank-row__date">{{ formatDate(applicant.appliedAt) }}</span>
            </div>
          </article>
        </div>
      </template>
    </template>
  </div>
</template>
