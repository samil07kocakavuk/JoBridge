<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { listEmployerResearch, listJobs } from '../api';
import { useAuthStore } from '../stores/auth';
import PageHeader from '../components/PageHeader.vue';
import StatusPill from '../components/StatusPill.vue';
import EmptyState from '../components/EmptyState.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const jobs = ref([]);
const academicItems = ref([]);
const loading = ref(true);
const scopeMenuOpen = ref(false);
const scopeDropdownRef = ref(null);
const listingScope = ref(route.query.scope === 'academy' ? 'academy' : 'jobs');
const isAcademyScope = computed(() => listingScope.value === 'academy');

const ownJobs = computed(() => jobs.value.filter((job) => job.employerId === auth.user?.id));
const openJobs = computed(() => ownJobs.value.filter((job) => job.status === 'open'));
const verifiedAcademyCount = computed(() => academicItems.value.filter((item) => item.verified).length);

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('tr-TR');
}

function selectScope(nextScope) {
  scopeMenuOpen.value = false;
  if (listingScope.value === nextScope) return;
  listingScope.value = nextScope;
  router.replace({
    query: nextScope === 'academy' ? { ...route.query, scope: 'academy' } : undefined
  }).catch(() => {});
}

function handleOutsideClick(event) {
  if (scopeMenuOpen.value && scopeDropdownRef.value && !scopeDropdownRef.value.contains(event.target)) {
    scopeMenuOpen.value = false;
  }
}

async function load() {
  loading.value = true;
  try {
    const [allJobs, employerResearch] = await Promise.all([
      listJobs(),
      listEmployerResearch()
    ]);
    jobs.value = allJobs;
    academicItems.value = employerResearch;
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
}

watch(
  () => route.query.scope,
  (val) => {
    listingScope.value = val === 'academy' ? 'academy' : 'jobs';
  }
);

onMounted(() => {
  document.addEventListener('mousedown', handleOutsideClick);
  load();
});

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', handleOutsideClick);
});
</script>

<template>
  <div class="page">
    <PageHeader
      title="İlanlarım"
      lead="Yalnızca kendi ilanların. İş ilanları ve akademik fırsatlar arasında filtreleyebilirsin."
    >
      <template #meta>
        <div class="page-head__meta">
          <template v-if="isAcademyScope">
            <span>{{ academicItems.length }} akademik ilan</span>
            <span>{{ verifiedAcademyCount }} doğrulanmış</span>
          </template>
          <template v-else>
            <span>{{ ownJobs.length }} ilan</span>
            <span>{{ openJobs.length }} açık</span>
          </template>
        </div>
      </template>
      <template #actions>
        <router-link to="/employer/applications" class="btn btn--ghost">Başvurular</router-link>
        <router-link v-if="isAcademyScope" to="/employer/research/new" class="btn btn--primary">Akademik ilan ver</router-link>
        <template v-else>
          <router-link :to="{ name: 'job-new', query: { import: '1' } }" class="btn btn--ghost">
            Dökümandan doldur
          </router-link>
          <router-link to="/jobs/new" class="btn btn--primary">Yeni ilan</router-link>
        </template>
      </template>
    </PageHeader>

    <div class="jobs-toolbar" style="margin-top: 0">
      <div class="jobs-chips">
        <div
          ref="scopeDropdownRef"
          class="jf-dropdown"
          :class="{ 'is-open': scopeMenuOpen }"
          :style="{ width: scopeMenuOpen ? '152px' : isAcademyScope ? '106px' : '118px' }"
        >
          <button
            type="button"
            class="jobs-chip jobs-chip--heading"
            :class="{ 'is-open': scopeMenuOpen }"
            :aria-expanded="scopeMenuOpen"
            @click="scopeMenuOpen = !scopeMenuOpen"
          >
            <span>{{ isAcademyScope ? 'Akademi' : 'İş İlanları' }}</span>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="jobs-chip__chevron" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          <Transition name="jf-morph">
            <div v-if="scopeMenuOpen" class="jf-popover jf-popover--morph" @mousedown.stop @click.stop>
              <div class="jf-popover__divider"></div>
              <div v-sliding-menu="{ selector: '.jf-choice', radius: '8px' }" class="jf-popover__list">
                <label class="jf-choice">
                  <input type="radio" :checked="!isAcademyScope" @change="selectScope('jobs')" />
                  <span>İş İlanları</span>
                </label>
                <label class="jf-choice">
                  <input type="radio" :checked="isAcademyScope" @change="selectScope('academy')" />
                  <span>Akademi</span>
                </label>
              </div>
            </div>
          </Transition>
        </div>
      </div>
    </div>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else-if="isAcademyScope">
      <EmptyState
        v-if="!academicItems.length"
        index="01"
        title="Henüz akademik ilanın yok."
        text="Araştırma pozisyonu, laboratuvar asistanlığı veya staj ilanı yayınlayabilirsin."
      >
        <router-link to="/employer/research/new" class="btn btn--primary">Akademik ilan ver</router-link>
      </EmptyState>

      <div v-else v-sliding-menu="{ selector: '.ledger__row', radius: '12px', insetX: 6, insetY: 4 }" class="ledger">
        <router-link
          v-for="(item, index) in academicItems"
          :key="item.id"
          :to="{ name: 'research-detail', params: { id: item.id } }"
          class="ledger__row"
        >
          <span class="ledger__index">{{ String(index + 1).padStart(2, '0') }}</span>
          <span class="ledger__body">
            <span class="ledger__title">{{ item.title }}</span>
            <span class="ledger__meta">
              <span>{{ item.institution?.name }}</span>
              <span>{{ item.country }}<template v-if="item.city"> · {{ item.city }}</template></span>
              <span>{{ item.type }}</span>
              <span>{{ item.field }}</span>
            </span>
          </span>
          <span class="ledger__aside">
            <span class="pill" :class="item.verified ? 'pill--success' : 'pill--warning'">
              {{ item.verified ? 'Doğrulanmış' : 'Doğrulama bekliyor' }}
            </span>
            <span class="mono small muted">{{ formatDate(item.deadline) }}</span>
          </span>
        </router-link>
      </div>
    </template>

    <template v-else>
      <EmptyState
        v-if="!ownJobs.length"
        index="01"
        title="Henüz ilanın yok."
        text="Sağ alttaki asistanla doğal dilden ilan oluştur veya formu kullan."
      >
        <router-link to="/jobs/new" class="btn btn--primary">Formla ilan aç</router-link>
      </EmptyState>

      <div v-else v-sliding-menu="{ selector: '.ledger__row', radius: '12px', insetX: 6, insetY: 4 }" class="ledger">
        <router-link
          v-for="(job, index) in ownJobs"
          :key="job.id"
          :to="{ name: 'employer-job-detail', params: { id: job.id } }"
          class="ledger__row"
        >
          <span class="ledger__index">{{ String(index + 1).padStart(2, '0') }}</span>
          <span class="ledger__body">
            <span class="ledger__title">{{ job.title }}</span>
            <span class="ledger__meta">
              <span>{{ job.company }}</span>
              <span>{{ job.city || 'Uzaktan' }}</span>
              <span>{{ formatDate(job.postedAt) }}</span>
              <span>{{ job.skills?.length ?? 0 }} yetkinlik</span>
            </span>
          </span>
          <span class="ledger__aside">
            <StatusPill :status="job.status" />
            <span class="mono small muted">{{ job.employmentType || '—' }}</span>
          </span>
        </router-link>
      </div>
    </template>
  </div>
</template>
