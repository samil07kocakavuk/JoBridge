<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { deleteJob, getJob, listApplicants } from '../api';
import { useAuthStore } from '../stores/auth';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import PageHeader from '../components/PageHeader.vue';
import StatusPill from '../components/StatusPill.vue';
import SkillList from '../components/SkillList.vue';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();

const job = ref(null);
const applicants = ref([]);
const loading = ref(true);
const removing = ref(false);

const shortlisted = computed(
  () => applicants.value.filter((item) => ['shortlisted', 'interview'].includes(item.status)).length
);
const interviews = computed(
  () => applicants.value.filter((item) => item.status === 'interview').length
);

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('tr-TR');
}

async function load() {
  loading.value = true;
  try {
    const jobResult = await getJob(route.params.id);
    if (jobResult.source !== 'internal' || jobResult.employerId !== auth.user?.id) {
      ElMessage.warning('Bu ilan size ait değil');
      router.push({ name: 'employer-jobs' });
      return;
    }
    job.value = jobResult;
    applicants.value = await listApplicants(jobResult.id);
  } catch (error) {
    ElMessage.error(error.message);
    router.push({ name: 'employer-jobs' });
  } finally {
    loading.value = false;
  }
}

async function remove() {
  if (removing.value || verifyPromptOpen.value || !job.value?.id) return;
  if (!(await ensureVerifiedEmail('İlanı silmek'))) return;
  try {
    await ElMessageBox.confirm(`"${job.value.title}" ilanı silinsin mi?`, 'İlan sil', { type: 'warning' });
  } catch {
    return;
  }
  removing.value = true;
  try {
    await deleteJob(job.value.id);
    ElMessage.success('İlan silindi');
    router.push({ name: 'employer-jobs' });
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    removing.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="page">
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
            <span>{{ job.company }}</span>
            <span>{{ job.city || 'Uzaktan' }}</span>
            <span>{{ formatDate(job.postedAt) }}</span>
            <span v-if="job.salary">{{ job.salary }}</span>
          </div>
        </template>
        <template #actions>
          <router-link to="/employer/jobs" class="btn btn--ghost">İlanlarım</router-link>
          <router-link
            :to="{ name: 'job-applicants', params: { id: job.id } }"
            class="btn btn--primary"
          >
            Başvuranlar
          </router-link>
          <router-link
            :to="{ name: 'job-edit', params: { id: job.id } }"
            class="btn btn--ghost"
          >
            Düzenle
          </router-link>
          <button type="button" class="btn btn--danger" :disabled="removing" @click="remove">
            {{ removing ? 'Siliniyor…' : 'Sil' }}
          </button>
        </template>
      </PageHeader>

      <div class="stats stats--three">
        <div class="stat">
          <p class="stat__label">Başvuru</p>
          <p class="stat__value">{{ applicants.length }}</p>
          <p class="stat__note">Bu ilana gelen adaylar</p>
        </div>
        <div class="stat">
          <p class="stat__label">Kısa liste</p>
          <p class="stat__value">{{ shortlisted }}</p>
          <p class="stat__note">Olumlu ilerleyen</p>
        </div>
        <div class="stat">
          <p class="stat__label">Mülakat</p>
          <p class="stat__value">{{ interviews }}</p>
          <p class="stat__note">Planlanan görüşme</p>
        </div>
      </div>

      <div class="split split--job">
        <div class="stack-lg">
          <section class="section">
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">01</span> İlan metni</h2>
            </div>
            <p v-if="job.description" class="detail-body">{{ job.description }}</p>
            <p v-else class="muted">Açıklama girilmedi.</p>
            <div style="margin-top: 20px">
              <SkillList :skills="job.skills ?? []" label="Aranan yetkinlikler" />
            </div>
          </section>
        </div>

        <aside class="rail">
          <div class="rail-card rail-card--dark">
            <p class="rail-card__label">Sıradaki adım</p>
            <h3>Adayları incele.</h3>
            <p class="muted small" style="margin-top: 8px">
              Uyum ve teknik skora göre sıralanmış adaylardan kısa liste oluştur, mesaj gönder veya mülakata al.
            </p>
            <router-link
              :to="{ name: 'job-applicants', params: { id: job.id } }"
              class="btn btn--sm btn--block"
              style="margin-top: 14px"
            >
              Başvuranları aç
            </router-link>
          </div>

          <div class="rail-card">
            <p class="rail-card__label">İlan künyesi</p>
            <dl class="meta-list">
              <div class="meta-list__row"><dt>Durum</dt><dd><StatusPill :status="job.status" /></dd></div>
              <div class="meta-list__row"><dt>Şehir</dt><dd>{{ job.city || 'Uzaktan' }}</dd></div>
              <div class="meta-list__row"><dt>Maaş</dt><dd>{{ job.salary || 'Belirtilmedi' }}</dd></div>
              <div class="meta-list__row"><dt>Tip</dt><dd>{{ job.employmentType || 'Belirtilmedi' }}</dd></div>
              <div class="meta-list__row"><dt>Yayın</dt><dd>{{ formatDate(job.postedAt) }}</dd></div>
            </dl>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>
