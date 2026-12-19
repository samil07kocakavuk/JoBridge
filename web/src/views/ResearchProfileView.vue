<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { getResearchProfile, importAcademicWorks, listAcademicWorks, previewAcademicWorks, searchAcademicAuthors, updateResearchProfile } from '../api';
import { useAuthStore } from '../stores/auth';
import PageHeader from '../components/PageHeader.vue';

const auth = useAuthStore();
const loading = ref(true);
const saving = ref(false);
const academicName = ref(auth.user?.name || '');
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
    importedWorks.value = await listAcademicWorks();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
});

async function searchAcademic() {
  academicSearching.value = true;
  selectedAuthor.value = null;
  academicWorks.value = [];
  selectedWorkIds.value = [];
  try {
    academicCandidates.value = await searchAcademicAuthors(academicName.value);
    if (!academicCandidates.value.length) ElMessage.info('Bu isimle araştırmacı bulunamadı');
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
  try {
    const result = await previewAcademicWorks(author.id);
    academicWorks.value = result.works;
    selectedWorkIds.value = result.works.map((work) => work.id);
  } catch (error) {
    ElMessage.error(error.message);
  }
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
    const selected = new Set(selectedWorkIds.value);
    const selectedWorks = academicWorks.value.filter((work) => selected.has(work.id));
    const result = await importAcademicWorks(selectedAuthor.value.id, selectedWorkIds.value);
    const topics = result.author?.topics ?? [];
    if (!form.field && topics.length) form.field = topics[0];
    if (!form.researchInterests && topics.length) form.researchInterests = topics.join(', ');
    if (!form.orcid && result.author?.orcid) form.orcid = result.author.orcid;
    if (!form.publications && selectedWorks.length) {
      form.publications = selectedWorks
        .map((work) => `${work.title} (${work.year || '—'})${work.venue ? ` — ${work.venue}` : ''}`)
        .join('\n');
    }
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
      <template #actions><router-link to="/research" class="btn btn--ghost">Fırsatlara dön</router-link></template>
    </PageHeader>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <form v-else class="stack" @submit.prevent="save">
      <section class="panel">
        <div class="panel__body stack">
          <div class="field-grid">
            <label class="field">
              <span class="field__label">Araştırma alanı</span>
              <input v-model="form.field" class="input" placeholder="Yapay zeka, robotik, biyoinformatik..." />
            </label>
            <label class="field">
              <span class="field__label">Derece</span>
              <select v-model="form.degreeLevel" class="select">
                <option value="">Seç</option>
                <option>Lisans</option>
                <option>Yüksek Lisans</option>
                <option>Doktora</option>
              </select>
            </label>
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
            <h2 class="panel__title">Akademik geçmiş</h2>
            <p class="form-note" style="margin: 4px 0 0">OpenAlex public API ile yayınlarını getir; aynı isimdeki kişileri kurum/ORCID ile ayırt et.</p>
          </div>
          <span class="mono small muted">{{ importedWorks.length }} kayıtlı çalışma</span>
        </div>
        <div class="panel__body stack">
          <div class="field-grid">
            <label class="field">
              <span class="field__label">Araştırmacı adı</span>
              <input v-model="academicName" class="input" placeholder="Ad Soyad" />
            </label>
            <div class="field" style="align-content: end">
              <span class="field__label">&nbsp;</span>
              <button type="button" class="btn" :disabled="academicSearching" @click="searchAcademic">
                {{ academicSearching ? 'Aranıyor…' : 'Akademik geçmişimi getir' }}
              </button>
            </div>
          </div>

          <p class="form-note">Aynı isimde birden fazla araştırmacı olabilir. Doğru kişiyi seçmeden hiçbir veri kaydedilmez.</p>

          <div v-if="academicCandidates.length" class="stack-sm">
            <button
              v-for="author in academicCandidates"
              :key="author.id"
              type="button"
              class="recent-row"
              style="width: 100%; text-align: left; cursor: pointer"
              :style="selectedAuthor?.id === author.id ? 'border-color: var(--accent)' : ''"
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

          <div v-if="academicWorks.length" class="stack-sm">
            <div class="cluster" style="justify-content: space-between">
              <strong>Çalışmalar</strong>
              <span class="mono small muted">{{ selectedWorkCount }}/{{ academicWorks.length }} seçili</span>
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
