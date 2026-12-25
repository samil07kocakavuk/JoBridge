<script setup>
import { useLocale } from '../composables/useLocale';
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { getJob, getJobMatch, getProfile } from '../api';
import PageHeader from '../components/PageHeader.vue';
import ScoreMeter from '../components/ScoreMeter.vue';
import SkillList from '../components/SkillList.vue';
import StatusPill from '../components/StatusPill.vue';

const route = useRoute();
const router = useRouter();
const job = ref(null);
const match = ref(null);
const error = ref('');
const loading = ref(true);
const profileComplete = ref(false);

async function load() {
  loading.value = true;
  try {
    const [jobData, profileData] = await Promise.all([
      getJob(route.params.id),
      getProfile().catch(() => null)
    ]);
    job.value = jobData;
    profileComplete.value = Boolean(
      profileData &&
      (profileData.headline?.trim() ||
        profileData.summary?.trim() ||
        profileData.skills?.length ||
        profileData.experiences?.length ||
        profileData.educations?.length)
    );
    try {
      match.value = await getJobMatch(route.params.id);
    } catch (requestError) {
      error.value = requestError.message;
    }
  } catch (requestError) {
    ElMessage.error(requestError.message);
    router.push({ name: 'jobs' });
  } finally {
    loading.value = false;
  }
}

onMounted(load);

const { t } = useLocale();
</script>

<template>
  <div class="page">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 55%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else-if="job">
      <PageHeader>
        <template #title>
          <h1 class="detail-title">{{ job.title }}</h1>
        </template>
        <template #meta>
          <div class="detail-sub">
            <span>{{ job.company }}</span>
            <span>{{ job.city || 'Uzaktan' }}</span>
            <span>{{ match?.cvTitle || 'Aktif CV' }}</span>
          </div>
        </template>
        <template #actions>
          <button type="button" class="btn btn--ghost" @click="router.push({ name: 'job-detail', params: { id: job.id } })">
            İlana dön
          </button>
        </template>
      </PageHeader>

      <div v-if="match" class="split">
        <div class="stack-lg">
          <section class="section">
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">01</span> Uyum</h2>
            </div>
            <ScoreMeter :score="match.score" :components="match.components" tone="olive" />
            <p class="muted small" style="margin-top: 18px">
              Skor; yetkinlik eşleşmesi, metin benzerliği ve deneyim sayısından hesaplanır.
            </p>
          </section>

          <section class="section">
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">02</span> Yetkinlik açığı</h2>
            </div>
            <div class="stack-sm">
              <SkillList :skills="match.matchedSkills ?? []" variant="match" label="Eşleşen yetkinlikler" />
              <SkillList :skills="match.missingSkills ?? []" variant="missing" label="Eksik yetkinlikler" />
            </div>
            <p v-if="!match.missingSkills?.length" class="muted small" style="margin-top: 16px">
              İlandaki tüm yetkinlikler CV'nde görünüyor.
            </p>
          </section>

          <section class="section">
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">03</span> Sonraki adım</h2>
            </div>
            <p class="muted">
              Eksik yetkinlikleri profiline eklemek için profilini düzenleyebilir veya bu ilana
              doğrudan başvurabilirsin.
            </p>
            <div class="cluster" style="margin-top: 18px">
              <router-link to="/profile" class="btn btn--ghost">Profilim</router-link>
              <button
                type="button"
                class="btn btn--accent"
                @click="router.push({ name: 'job-detail', params: { id: job.id } })"
              >
                İlana git / başvur <span class="arrow">→</span>
              </button>
            </div>
          </section>
        </div>

        <aside class="rail">
          <div class="rail-card rail-card--dark">
            <p class="rail-card__label">{{ t('ui.ozet_3v85') }}</p>
            <div class="cluster">
              <StatusPill :status="job.status" />
            </div>
            <dl class="meta-list" style="margin-top: 16px">
              <div class="meta-list__row"><dt>Eşleşen</dt><dd>{{ match.matchedSkills?.length ?? 0 }}</dd></div>
              <div class="meta-list__row"><dt>Eksik</dt><dd>{{ match.missingSkills?.length ?? 0 }}</dd></div>
              <div class="meta-list__row"><dt>Model</dt><dd>{{ match.modelVersion }}</dd></div>
            </dl>
          </div>
          <div class="rail-card">
            <p class="rail-card__label">Profil</p>
            <p class="small">{{ match.cvTitle || 'Profil özeti' }}</p>
            <router-link to="/profile" class="text-link small" style="display: inline-block; margin-top: 10px">
              Profili düzenle <span class="arrow">→</span>
            </router-link>
          </div>
        </aside>
      </div>

      <div v-else class="empty">
        <p class="empty__index">GAP</p>
        <h2>{{ profileComplete ? 'Uyum raporu alınamadı.' : 'Profilini tamamla.' }}</h2>
        <p>{{ profileComplete ? error : 'Gap raporu için önce profil bilgilerini (özet, yetkinlik veya deneyim) tamamla.' }}</p>
        <div class="empty__actions">
          <router-link to="/profile" class="btn btn--primary">
            {{ profileComplete ? 'Profilime git' : 'Profilini tamamla' }}
          </router-link>
        </div>
      </div>
    </template>
  </div>
</template>
