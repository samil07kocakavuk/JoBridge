<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { getResearchProfile, importAcademicWorks, listAcademicWorks, previewAcademicWorks, searchAcademicAuthors, updateResearchProfile } from '../api';
import { useAuthStore } from '../stores/auth';
import PageHeader from '../components/PageHeader.vue';
import SlidingSelect from '../components/SlidingSelect.vue';
import { apiFetch } from '../api/client';

async function removeWork(id) {
  try {
    await apiFetch(`/research/academic/works/${encodeURIComponent(id)}`, { method: 'DELETE' });
    importedWorks.value = importedWorks.value.filter(work => work.id !== id);
  } catch (error) {
    ElMessage.error(error.message);
  }
}

const degreeLevelOptions = [
  { label: 'Seç', value: '' },
  { label: 'Lisans', value: 'Lisans' },
  { label: 'Yüksek Lisans', value: 'Yüksek Lisans' },
  { label: 'Doktora', value: 'Doktora' }
];

const auth = useAuthStore();
const loading = ref(true);
const saving = ref(false);
const academicName = ref(auth.user?.name || '');
const academicOrcid = ref('');
const academicSearched = ref(false);
const academicWorksLoading = ref(false);
const academicSearching = ref(false);
const academicCandidates = ref([]);
const selectedAuthor = ref(null);
const academicWorks = ref([]);
const selectedWorkIds = ref([]);
const importing = ref(false);
const importedWorks = ref([]);
const selectedWorkCount = computed(() => selectedWorkIds.value.length);
const form = reactive({
  field: '',
  degreeLevel: '',
  researchInterests: '',
  methods: '',
  publications: '',
  languages: '',
  orcid: '',
  scholarUrl: ''
});

onMounted(async () => {
  try {
    Object.assign(form, await getResearchProfile());
    academicOrcid.value = form.orcid;
    importedWorks.value = await listAcademicWorks();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
});

async function searchAcademic() {
  academicSearching.value = true;
  academicSearched.value = false;
  selectedAuthor.value = null;
  academicWorks.value = [];
  selectedWorkIds.value = [];
  try {
    academicCandidates.value = await searchAcademicAuthors(academicName.value, academicOrcid.value);
    academicSearched.value = true;
    if (!academicCandidates.value.length) ElMessage.info('Bu isim/ORCID ile araştırmacı bulunamadı');
    else if (academicOrcid.value && academicCandidates.value.length === 1) await chooseAuthor(academicCandidates.value[0]);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    academicSearching.value = false;
  }
}

async function chooseAuthor(author) {
  selectedAuthor.value = author;
  academicWorks.value = [];
  selectedWorkIds.value = [];
  academicWorksLoading.value = true;
  try {
    const result = await previewAcademicWorks(author.id);
    academicWorks.value = result.works;
    selectedWorkIds.value = result.works.map((work) => work.id);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    academicWorksLoading.value = false;
  }
}

function clearAcademicSearch() {
  academicCandidates.value = [];
  academicSearched.value = false;
  selectedAuthor.value = null;
  academicWorks.value = [];
  selectedWorkIds.value = [];
}

function selectAllWorks() {
  selectedWorkIds.value = academicWorks.value.map((work) => work.id);
}

function clearAllWorks() {
  selectedWorkIds.value = [];
}

function toggleWork(id) {
  if (selectedWorkIds.value.includes(id)) {
    selectedWorkIds.value = selectedWorkIds.value.filter((item) => item !== id);
  } else {
    selectedWorkIds.value = [...selectedWorkIds.value, id];
  }
}

async function importSelected() {
  if (!selectedAuthor.value || !selectedWorkIds.value.length) {
    ElMessage.warning('Önce doğru araştırmacıyı seçip çalışmaları işaretle');
    return;
  }
  importing.value = true;
  try {
    const result = await importAcademicWorks(selectedAuthor.value.id, selectedWorkIds.value);
    const topics = result.author?.topics ?? [];
    if (!form.field && topics.length) form.field = topics[0];
    if (!form.researchInterests && topics.length) form.researchInterests = topics.join(', ');
    if (!form.orcid && result.author?.orcid) form.orcid = result.author.orcid;
    importedWorks.value = await listAcademicWorks();
    ElMessage.success(`${result.imported} çalışma eklendi; profil alanları önerilerle dolduruldu, kontrol edip kaydet`);
    academicWorks.value = [];
    selectedWorkIds.value = [];
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    importing.value = false;
  }
}

async function save() {
  saving.value = true;
  try {
    Object.assign(form, await updateResearchProfile(form));
    ElMessage.success('Araştırma profili kaydedildi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="page page--form">
    <PageHeader title="Araştırma Profilim" lead="Akademik fırsat eşleşmelerinde kullanılacak araştırma bilgilerin.">
      <template #actions><router-link :to="{ name: 'jobs', query: { scope: 'academy' } }" class="btn btn--ghost">Fırsatlara dön</router-link></template>
    </PageHeader>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <form v-else class="stack" @submit.prevent="save">
      <section class="panel">
        <div class="panel__body stack">
          <div class="field-grid">
            <label class="field">Akademik unvan<input v-model="form.academicTitle" class="input" maxlength="100" /></label>
            <label class="field">Üniversite / kurum<input v-model="form.institution" class="input" maxlength="200" /></label>
            <label class="field">Fakülte / bölüm<input v-model="form.department" class="input" maxlength="200" /></label>
            <label class="field">Akademik biyografi<textarea v-model="form.biography" class="textarea" maxlength="4000"></textarea></label>
            <label class="field">
              <span class="field__label">Araştırma alanı</span>
              <input v-model="form.field" class="input" placeholder="Yapay zeka, robotik, biyoinformatik..." />
            </label>
            <div class="field">
              <span class="field__label">Derece</span>
              <SlidingSelect v-model="form.degreeLevel" :options="degreeLevelOptions" aria-label="Derece" />
            </div>
          </div>
          <label class="field">
            <span class="field__label">Araştırma ilgi alanları</span>
            <textarea v-model="form.researchInterests" class="textarea" rows="4" placeholder="İlgilendiğin problemler, projeler, alt alanlar..."></textarea>
          </label>
          <label class="field">
            <span class="field__label">Yöntemler / araçlar</span>
            <textarea v-model="form.methods" class="textarea" rows="3" placeholder="Python, ROS, istatistiksel modelleme, saha çalışması..."></textarea>
          </label>
          <label class="field">
            <span class="field__label">Yayınlar / araştırma çıktıları</span>
            <textarea v-model="form.publications" class="textarea" rows="4" placeholder="Makale, bildiri, tez, proje..."></textarea>
          </label>
          <div class="field-grid">
            <label class="field"><span class="field__label">Diller</span><input v-model="form.languages" class="input" placeholder="İngilizce C1, Almanca A1" /></label>
            <label class="field"><span class="field__label">ORCID</span><input v-model="form.orcid" class="input" placeholder="0000-0000-0000-0000" /></label>
          </div>
          <label class="field"><span class="field__label">Google Scholar / akademik profil</span><input v-model="form.scholarUrl" class="input" placeholder="https://scholar.google.com/..." /></label>
        </div>
      </section>

      <section class="panel">
        <div class="panel__head">
          <div>
            <h2 class="panel__title">Akademik Yayınlar</h2>
            <p class="form-note" style="margin: 4px 0 0">OpenAlex public API ile yayınlarını getir; aynı isimdeki kişileri kurum/ORCID ile ayırt et.</p>
          </div>
          <span class="mono small muted">{{ importedWorks.length }} kayıtlı çalışma</span>
        </div>
        <div class="panel__body stack">
          <div class="field-grid">
            <label class="field">
              <span class="field__label">Araştırmacı adı</span>
              <input v-model="academicName" class="input" placeholder="Ad Soyad" @keyup.enter="searchAcademic" />
            </label>
            <label class="field">
              <span class="field__label">ORCID (varsa daha kesin)</span>
              <input v-model="academicOrcid" class="input" placeholder="0000-0000-0000-0000" @keyup.enter="searchAcademic" />
            </label>
          </div>
          <div class="cluster">
            <button type="button" class="btn btn--accent" :disabled="academicSearching" @click="searchAcademic">
              {{ academicSearching ? 'Aranıyor…' : 'Akademik geçmişimi getir' }}
            </button>
            <button v-if="academicCandidates.length || selectedAuthor" type="button" class="btn btn--ghost" @click="clearAcademicSearch">Temizle</button>
            <span class="mono small muted">Kaynak: OpenAlex</span>
          </div>

          <p class="form-note">Aynı isimde birden fazla araştırmacı olabilir. ORCID varsa onu kullan; yoksa kurum ve çalışma sayısına göre doğru kişiyi seç.</p>

          <p v-if="academicSearched && !academicCandidates.length" class="muted small">
            Eşleşen araştırmacı bulunamadı. ORCID ekleyerek tekrar dene.
          </p>

          <div v-if="academicCandidates.length" class="stack-sm">
            <button
              v-for="author in academicCandidates"
              :key="author.id"
              type="button"
              class="academic-candidate"
              :class="{ 'is-selected': selectedAuthor?.id === author.id }"
              @click="chooseAuthor(author)"
            >
              <div>
                <div class="recent-row__title">{{ author.name }}</div>
                <div class="recent-row__meta">
                  {{ author.institutions.join(', ') || 'Kurum bilgisi yok' }} · {{ author.worksCount }} çalışma
                  <template v-if="author.orcid"> · ORCID {{ author.orcid }}</template>
                </div>
              </div>
              <span class="pill" :class="selectedAuthor?.id === author.id ? 'pill--success' : ''">
                {{ selectedAuthor?.id === author.id ? 'Seçildi' : 'Bu benim' }}
              </span>
            </button>
          </div>

          <div v-if="selectedAuthor" class="recent-row" style="border: 1px solid var(--accent); background: var(--accent-soft)">
            <div>
              <div class="recent-row__title">Seçilen araştırmacı: {{ selectedAuthor.name }}</div>
              <div class="recent-row__meta">{{ selectedAuthor.institutions.join(', ') || 'Kurum bilgisi yok' }} · {{ selectedAuthor.worksCount }} çalışma</div>
            </div>
            <span class="pill pill--success">Doğru kişi</span>
          </div>

          <div v-if="academicWorksLoading" class="stack-sm">
            <div class="skeleton skeleton--line"></div>
            <div class="skeleton skeleton--row"></div>
          </div>

          <div v-if="academicWorks.length" class="stack-sm">
            <div class="cluster" style="justify-content: space-between; align-items: center; flex-wrap: wrap">
              <strong>Çalışmalar</strong>
              <div class="cluster">
                <button type="button" class="btn btn--sm btn--ghost" @click="selectAllWorks">Tümünü seç</button>
                <button type="button" class="btn btn--sm btn--ghost" @click="clearAllWorks">Temizle</button>
                <span class="mono small muted">{{ selectedWorkCount }}/{{ academicWorks.length }} seçili</span>
              </div>
            </div>
            <label v-for="work in academicWorks" :key="work.id" class="recent-row" style="cursor: pointer">
              <span style="display: flex; gap: 10px; align-items: flex-start">
                <input
                  type="checkbox"
                  :checked="selectedWorkIds.includes(work.id)"
                  @change="toggleWork(work.id)"
                />
                <span>
                  <span class="recent-row__title">{{ work.title }}</span>
                  <span class="recent-row__meta">{{ work.venue || 'Yayın yeri yok' }} · {{ work.year || '—' }} · {{ work.citations }} atıf</span>
                </span>
              </span>
              <span class="mono small muted">{{ work.type }}</span>
            </label>
            <div class="form-actions" style="justify-content: flex-end">
              <button type="button" class="btn btn--accent" :disabled="importing || !selectedWorkCount" @click="importSelected">
                {{ importing ? 'Aktarılıyor…' : `${selectedWorkCount} çalışmayı profile ekle` }}
              </button>
            </div>
          </div>

          <div v-if="importedWorks.length" class="stack-sm">
            <strong>Profildeki çalışmalar</strong>
            <div v-for="work in importedWorks" :key="work.id" class="recent-row">
              <div>
                <div class="recent-row__title">{{ work.title }}</div>
                <div class="recent-row__meta">{{ work.venue || '—' }} · {{ work.year || '—' }} · {{ work.citations }} atıf</div>
              </div>
              <a v-if="work.url" :href="work.url" target="_blank" rel="noopener noreferrer" class="text-link small">Aç ↗</a>
              <button type="button" class="btn btn--ghost btn--sm" @click="removeWork(work.id)">Kaldır</button>
            </div>
          </div>
        </div>
      </section>

      <div class="form-actions" style="justify-content: flex-end">
        <button type="submit" class="btn btn--accent" :disabled="saving">{{ saving ? 'Kaydediliyor…' : 'Profili kaydet' }}</button>
      </div>
    </form>
  </div>
</template>
