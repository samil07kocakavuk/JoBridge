<script setup>
import { useLocale } from '../composables/useLocale';
import { onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  deleteAdminApplication,
  deleteAdminJob,
  getAdminOverview,
  listAdminApplications,
  listAdminAudit,
  listAdminJobs,
  listAdminUsers,
  updateAdminJob,
  updateAdminUser
} from '../api';
import PageHeader from '../components/PageHeader.vue';
import SlidingSelect from '../components/SlidingSelect.vue';
import EmptyState from '../components/EmptyState.vue';
import { useDateFormat } from '../composables/useDateFormat';

const { formatDateTime } = useDateFormat();

const userRoleFilterOptions = [
  { label: 'Tümü', value: '' },
  { label: 'Aday', value: 'candidate' },
  { label: 'İşveren', value: 'employer' },
  { label: 'Admin', value: 'admin' }
];

const userRoleRowOptions = [
  { label: 'Aday', value: 'candidate' },
  { label: 'İşveren', value: 'employer' },
  { label: 'Admin', value: 'admin' }
];

const jobStatusFilterOptions = [
  { label: 'Tümü', value: '' },
  { label: 'Açık', value: 'open' },
  { label: 'Kapalı', value: 'closed' }
];

const appStatusFilterOptions = [
  { label: 'Tümü', value: '' },
  { label: 'Başvurdu', value: 'applied' },
  { label: 'Kısa liste', value: 'shortlisted' },
  { label: 'Mülakat', value: 'interview' },
  { label: 'Red', value: 'rejected' },
  { label: 'Geri çekildi', value: 'withdrawn' }
];

const loading = ref(true);
const loadError = ref('');
const activeTab = ref('users');
const tabRefs = ref([]);
const overview = ref(null);
const users = ref([]);
const jobs = ref([]);
const applications = ref([]);
const audit = ref([]);
const busyId = ref('');
const filters = ref({
  userQ: '',
  userRole: '',
  jobQ: '',
  jobStatus: '',
  applicationQ: '',
  applicationStatus: ''
});

const tabs = [
  { id: 'users', label: 'Kullanıcılar' },
  { id: 'jobs', label: 'İlanlar' },
  { id: 'applications', label: 'Başvurular' },
  { id: 'audit', label: 'Audit log' }
];

function formatDate(value) {
  return formatDateTime(value);
}

function applicationStatusTone(status) {
  if (['shortlisted', 'interview'].includes(status)) return 'pill--success';
  if (status === 'rejected') return 'pill--danger';
  if (status === 'applied') return 'pill--info';
  return 'pill--muted';
}

function onTabKeydown(event, index) {
  let nextIdx = -1;
  if (event.key === 'ArrowRight') nextIdx = (index + 1) % tabs.length;
  else if (event.key === 'ArrowLeft') nextIdx = (index - 1 + tabs.length) % tabs.length;
  else if (event.key === 'Home') nextIdx = 0;
  else if (event.key === 'End') nextIdx = tabs.length - 1;
  if (nextIdx < 0) return;
  event.preventDefault();
  activeTab.value = tabs[nextIdx].id;
  tabRefs.value[nextIdx]?.focus?.();
}

function roleLabel(role) {
  return role === 'candidate' ? 'Aday' : role === 'employer' ? 'İşveren' : 'Admin';
}

function actionLabel(action) {
  return (action ?? '').replaceAll('.', ' / ').replaceAll('_', ' ');
}

async function loadOverview() {
  overview.value = await getAdminOverview();
}

async function loadUsers() {
  users.value = await listAdminUsers({ q: filters.value.userQ, role: filters.value.userRole });
}

async function loadJobs() {
  jobs.value = await listAdminJobs({ q: filters.value.jobQ, status: filters.value.jobStatus });
}

async function loadApplications() {
  applications.value = await listAdminApplications({
    q: filters.value.applicationQ,
    status: filters.value.applicationStatus
  });
}

async function loadAudit() {
  audit.value = await listAdminAudit({ limit: 100 });
}

async function loadAll() {
  loading.value = true;
  loadError.value = '';
  try {
    await Promise.all([loadOverview(), loadUsers(), loadJobs(), loadApplications(), loadAudit()]);
  } catch (error) {
    loadError.value = error?.message || 'Yönetim verileri yüklenemedi.';
    ElMessage.error(loadError.value);
  } finally {
    loading.value = false;
  }
}

async function changeRole(user, event) {
  const nextRole = typeof event === 'string' ? event : event?.target?.value;
  if (nextRole === user.role) return;
  busyId.value = user.id;
  try {
    await updateAdminUser(user.id, { role: nextRole });
    ElMessage.success(`${user.email} → ${roleLabel(nextRole)}`);
    await Promise.all([loadUsers(), loadOverview(), loadAudit()]);
  } catch (error) {
    ElMessage.error(error.message);
    await loadUsers();
  } finally {
    busyId.value = '';
  }
}

async function toggleActive(user) {
  busyId.value = user.id;
  try {
    await updateAdminUser(user.id, { isActive: !user.isActive });
    ElMessage.success(user.isActive ? 'Hesap kapatıldı' : 'Hesap açıldı');
    await Promise.all([loadUsers(), loadOverview(), loadAudit()]);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    busyId.value = '';
  }
}

async function changeJobStatus(job) {
  busyId.value = job.id;
  try {
    await updateAdminJob(job.id, { status: job.status === 'open' ? 'closed' : 'open' });
    ElMessage.success(job.status === 'open' ? 'İlan kapatıldı' : 'İlan açıldı');
    await Promise.all([loadJobs(), loadOverview(), loadAudit()]);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    busyId.value = '';
  }
}

async function removeJob(job) {
  try {
    await ElMessageBox.confirm(`${job.title} ilanı ve bağlı başvuruları silinecek.`, 'İlan silinsin mi?', {
      confirmButtonText: 'Sil',
      cancelButtonText: 'Vazgeç',
      type: 'warning'
    });
    busyId.value = job.id;
    await deleteAdminJob(job.id);
    ElMessage.success('İlan silindi');
    await Promise.all([loadJobs(), loadOverview(), loadApplications(), loadAudit()]);
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(error.message);
  } finally {
    busyId.value = '';
  }
}

async function removeApplication(application) {
  try {
    await ElMessageBox.confirm(
      `${application.candidateEmail || application.candidateName} başvurusu silinecek.`,
      'Başvuru silinsin mi?',
      { confirmButtonText: 'Sil', cancelButtonText: 'Vazgeç', type: 'warning' }
    );
    busyId.value = application.id;
    await deleteAdminApplication(application.id);
    ElMessage.success('Başvuru silindi');
    await Promise.all([loadApplications(), loadOverview(), loadAudit()]);
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(error.message);
  } finally {
    busyId.value = '';
  }
}

onMounted(loadAll);

const { t } = useLocale();
</script>

<template>
  <div class="page">
    <PageHeader
      :title="t('role.admin')"
      lead="Kullanıcı, ilan ve başvuru moderasyonu; kritik işlemler audit log'a yazılır."
    >
      <template #actions>
        <router-link to="/analytics" class="btn btn--ghost">{{ t('nav.analytics') }}</router-link>
      </template>
    </PageHeader>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="loadError"
      title="Yönetim paneli yüklenemedi."
      :text="loadError"
    >
      <button type="button" class="btn btn--primary" @click="loadAll">Tekrar dene</button>
    </EmptyState>

    <template v-else-if="overview">
      <section class="stats">
        <div class="stat">
          <p class="stat__label">Kullanıcı</p>
          <p class="stat__value">{{ overview.users.total }}</p>
          <p class="stat__note">{{ overview.users.candidates }} aday · {{ overview.users.employers }} işveren</p>
        </div>
        <div class="stat">
          <p class="stat__label">İlan</p>
          <p class="stat__value">{{ overview.jobs.total }}</p>
          <p class="stat__note">{{ overview.jobs.open }} açık · {{ overview.jobs.closed }} kapalı</p>
        </div>
        <div class="stat">
          <p class="stat__label">Başvuru</p>
          <p class="stat__value">{{ overview.applications.total }}</p>
          <p class="stat__note">{{ overview.applications.interview }} mülakat · {{ overview.applications.shortlisted }} kısa liste</p>
        </div>
        <div class="stat">
          <p class="stat__label">Mesaj</p>
          <p class="stat__value">{{ overview.messages }}</p>
          <p class="stat__note">{{ overview.notifications }} bildirim</p>
        </div>
      </section>

      <div v-sliding-menu="{ selector: '.admin-tab', activeSelector: '.is-active', radius: '10px' }" class="admin-tabs" role="tablist" aria-label="Admin bölümleri">
        <button
          v-for="(tab, index) in tabs"
          :id="`admin-tab-${tab.id}`"
          :key="tab.id"
          :ref="(el) => { if (el) tabRefs[index] = el; }"
          type="button"
          role="tab"
          :tabindex="activeTab === tab.id ? 0 : -1"
          :aria-selected="activeTab === tab.id"
          :aria-controls="`admin-panel-${tab.id}`"
          class="admin-tab"
          :class="{ 'is-active': activeTab === tab.id }"
          @click="activeTab = tab.id"
          @keydown="onTabKeydown($event, index)"
        >
          {{ tab.label }}
        </button>
      </div>

      <section
        v-if="activeTab === 'users'"
        id="admin-panel-users"
        class="section"
        role="tabpanel"
        aria-labelledby="admin-tab-users"
      >
        <div class="section-head">
          <h2>Kullanıcılar</h2>
          <span class="mono small muted">{{ users.length }} kayıt</span>
        </div>
        <div class="filter-row">
          <label class="field">
            <span class="field__label">Ara</span>
            <input v-model="filters.userQ" class="input" placeholder="E-posta, ad veya id" @keyup.enter="loadUsers" />
          </label>
          <div class="field">
            <span class="field__label">Rol</span>
            <SlidingSelect v-model="filters.userRole" :options="userRoleFilterOptions" aria-label="Rol" @change="loadUsers" />
          </div>
          <button type="button" class="btn btn--ghost" @click="loadUsers">Filtrele</button>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Kullanıcı</th><th>Rol</th><th>Durum</th><th>Başvuru</th><th>İlan</th><th>Kayıt</th><th></th></tr>
            </thead>
            <tbody>
              <tr v-for="user in users" :key="user.id">
                <td>
                  <strong>{{ user.name || '—' }}</strong>
                  <span class="table-sub">{{ user.email }}</span>
                </td>
                <td>
                  <SlidingSelect
                    compact
                    :model-value="user.role"
                    :options="userRoleRowOptions"
                    :disabled="busyId === user.id"
                    aria-label="Kullanıcı rolü"
                    @change="changeRole(user, $event)"
                  />
                </td>
                <td>
                  <span class="pill" :class="user.isActive ? 'pill--success' : 'pill--muted'">
                    {{ user.isActive ? 'Aktif' : 'Kapalı' }}
                  </span>
                </td>
                <td>{{ user.applicationCount }}</td>
                <td>{{ user.jobCount }}</td>
                <td class="mono small">{{ formatDate(user.createdAt) }}</td>
                <td>
                  <button
                    type="button"
                    class="btn btn--sm"
                    :class="user.isActive ? 'btn--danger' : 'btn--success'"
                    :disabled="busyId === user.id"
                    @click="toggleActive(user)"
                  >
                    {{ user.isActive ? 'Kapat' : 'Aç' }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section
        v-else-if="activeTab === 'jobs'"
        id="admin-panel-jobs"
        class="section"
        role="tabpanel"
        aria-labelledby="admin-tab-jobs"
      >
        <div class="section-head">
          <h2>İlanlar</h2>
          <span class="mono small muted">{{ jobs.length }} kayıt</span>
        </div>
        <div class="filter-row">
          <label class="field">
            <span class="field__label">Ara</span>
            <input v-model="filters.jobQ" class="input" placeholder="Başlık, şirket, şehir" @keyup.enter="loadJobs" />
          </label>
          <div class="field">
            <span class="field__label">Durum</span>
            <SlidingSelect v-model="filters.jobStatus" :options="jobStatusFilterOptions" aria-label="İlan durumu" @change="loadJobs" />
          </div>
          <button type="button" class="btn btn--ghost" @click="loadJobs">Filtrele</button>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr><th>İlan</th><th>Kaynak</th><th>Durum</th><th>Başvuru</th><th>Tarih</th><th></th></tr></thead>
            <tbody>
              <tr v-for="job in jobs" :key="job.id">
                <td>
                  <strong>{{ job.title }}</strong>
                  <span class="table-sub">{{ job.company }} · {{ job.city || '—' }}</span>
                </td>
                <td class="mono small">{{ job.source }}</td>
                <td><span class="pill" :class="job.status === 'open' ? 'pill--success' : 'pill--muted'">{{ job.status }}</span></td>
                <td>{{ job.applicationCount }}</td>
                <td class="mono small">{{ formatDate(job.createdAt) }}</td>
                <td class="table-actions">
                  <button type="button" class="btn btn--sm" :disabled="busyId === job.id" @click="changeJobStatus(job)">
                    {{ job.status === 'open' ? 'Kapat' : 'Aç' }}
                  </button>
                  <button type="button" class="btn btn--sm btn--danger" :disabled="busyId === job.id" @click="removeJob(job)">
                    {{ t('ui.sil_1s52') }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section
        v-else-if="activeTab === 'applications'"
        id="admin-panel-applications"
        class="section"
        role="tabpanel"
        aria-labelledby="admin-tab-applications"
      >
        <div class="section-head">
          <h2>{{ t('nav.applications') }}</h2>
          <span class="mono small muted">{{ applications.length }} kayıt</span>
        </div>
        <div class="filter-row">
          <label class="field">
            <span class="field__label">Ara</span>
            <input v-model="filters.applicationQ" class="input" placeholder="Aday veya ilan" @keyup.enter="loadApplications" />
          </label>
          <div class="field">
            <span class="field__label">Durum</span>
            <SlidingSelect v-model="filters.applicationStatus" :options="appStatusFilterOptions" aria-label="Başvuru durumu" @change="loadApplications" />
          </div>
          <button type="button" class="btn btn--ghost" @click="loadApplications">Filtrele</button>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr><th>{{ t('role.candidate') }}</th><th>İlan</th><th>Durum</th><th>Skor</th><th>Teknik</th><th>Tarih</th><th></th></tr></thead>
            <tbody>
              <tr v-for="application in applications" :key="application.id">
                <td>
                  <strong>{{ application.candidateName || '—' }}</strong>
                  <span class="table-sub">{{ application.candidateEmail }}</span>
                </td>
                <td>{{ application.jobTitle }}<span class="table-sub">{{ application.company }}</span></td>
                <td><span class="pill" :class="applicationStatusTone(application.status)">{{ application.status }}</span></td>
                <td>{{ application.matchScore }}</td>
                <td>{{ application.technicalScore ?? '—' }}</td>
                <td class="mono small">{{ formatDate(application.appliedAt) }}</td>
                <td>
                  <button type="button" class="btn btn--sm btn--danger" :disabled="busyId === application.id" @click="removeApplication(application)">
                    {{ t('ui.sil_1s52') }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section
        v-else
        id="admin-panel-audit"
        class="section"
        role="tabpanel"
        aria-labelledby="admin-tab-audit"
      >
        <div class="section-head">
          <h2>Audit log</h2>
          <span class="mono small muted">Son 100 işlem</span>
        </div>
        <div class="data-table-wrap">
          <table class="data-table">
            <thead><tr><th>İşlem</th><th>Aktör</th><th>Varlık</th><th>Zaman</th></tr></thead>
            <tbody>
              <tr v-for="entry in audit" :key="entry.id">
                <td><strong>{{ actionLabel(entry.action) }}</strong></td>
                <td>{{ entry.actorName || entry.actorEmail || entry.actorId }}</td>
                <td class="mono small">{{ entry.entityType }} · {{ entry.entityId }}</td>
                <td class="mono small">{{ formatDate(entry.createdAt) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>
