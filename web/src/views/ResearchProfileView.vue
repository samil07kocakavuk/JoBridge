<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '../stores/auth';
import { apiFetch } from '../api/client';
import { academicPdfBlob } from '../api/academic';
import {
  getResearchProfile,
  listAcademicWorks,
  searchAcademicAuthors,
  updateResearchProfile
} from '../api';
import PublicationPicker from '../components/PublicationPicker.vue';

const auth = useAuthStore();
defineProps({ career: Object });

const sections = [
  {
    id: 'academic-identity',
    title: 'Akademik Kimlik',
    action: 'Akademik kimlik bilgilerini ekle',
    emptyHint: 'Akademik unvan, ORCID ve Google Scholar / akademik profil bağlantını ekle.',
    required: ['academicTitle', 'orcid'],
    fields: [
      ['academicTitle', 'Akademik unvan', 100],
      ['orcid', 'ORCID', 50],
      ['scholarUrl', 'Akademik profil bağlantısı', 300]
    ]
  },
  {
    id: 'research',
    title: 'Araştırma Bilgileri',
    action: 'Araştırma bilgilerini ekle',
    emptyHint: 'Araştırma alanı, ilgileri, yöntemler ve diğer araştırma çıktılarını ekle.',
    required: ['field', 'researchInterests'],
    fields: [
      ['field', 'Araştırma alanı', 150],
      ['researchInterests', 'Araştırma ilgileri', 4000],
      ['methods', 'Yöntemler', 2000],
      ['publications', 'Diğer araştırma çıktıları', 4000]
    ]
  }
];

const form = ref({});
const saved = ref({});
const draft = ref({});
const editing = ref('');
const works = ref([]);
const worksOpen = ref(false);
const loading = ref(true);
const busy = ref(false);
const orcidQuery = ref('');
const orcidLoading = ref(false);
const query = ref('');
const picker = ref(false);
const root = ref(null);

function hasSectionValues(fields) {
  return fields.some(([key]) => Boolean(String(form.value[key] ?? '').trim()));
}

function edit(id, focus = id) {
  if (busy.value) return;
  if (editing.value !== id) {
    draft.value = { ...form.value };
    editing.value = id;
  }
  void jump(focus);
}

function cancelEdit() {
  editing.value = '';
  draft.value = {};
}

function orcidHref(value) {
  const match = String(value ?? '').match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i);
  return match ? `https://orcid.org/${match[0]}` : '';
}

function isSafeHttpUrl(value) {
  return /^https?:\/\//i.test(String(value ?? '').trim());
}

const dirty = computed(() =>
  sections.some(({ fields }) => fields.some(([key]) => (form.value[key] ?? '') !== (saved.value[key] ?? '')))
);

const filtered = computed(() =>
  works.value.filter((w) =>
    `${w.title} ${w.venue} ${w.year}`.toLocaleLowerCase('tr').includes(query.value.toLocaleLowerCase('tr'))
  )
);

const checklist = computed(() => [
  ...sections.map(({ id, action, required }) => ({
    key: `academic-${id}`,
    label: action,
    done: required.every((key) => Boolean(saved.value[key]?.trim())),
    action: () => edit(id, required.find((key) => !form.value[key]?.trim()) ?? id)
  })),
  {
    key: 'academic-works',
    label: 'ORCID ile yayınlarını ekle',
    done: works.value.length > 0,
    action: () => jump('picker')
  }
]);

const totalCitations = computed(() =>
  works.value.reduce((sum, item) => sum + Number(item.citations || 0), 0)
);

async function jump(section) {
  if (section === 'picker') picker.value = true;
  await nextTick();
  const target = root.value?.querySelector(`[data-field="${section}"], #${section}`);
  target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  target?.querySelector('input,textarea')?.focus({ preventScroll: true });
}

async function reset() {
  await apiFetch('/research/profile', { method: 'DELETE' });
  cancelEdit();
  form.value = {};
  saved.value = {};
  works.value = [];
  query.value = '';
  orcidQuery.value = '';
  picker.value = false;
  await reload();
}

function pdf() {
  if (dirty.value) throw new Error('CV’yi görüntülemek için önce akademik değişiklikleri kaydet veya geri al.');
  return academicPdfBlob();
}

defineExpose({ checklist, reset, pdf, importFiles, busy, loading });

async function reload() {
  try {
    const [profile, papers] = await Promise.all([getResearchProfile(), listAcademicWorks()]);
    works.value = papers;
    for (const key of Object.keys(profile)) {
      if ((form.value[key] ?? '') === (saved.value[key] ?? '')) form.value[key] = profile[key];
    }
    saved.value = profile;
    if (!orcidQuery.value && profile?.orcid) {
      orcidQuery.value = profile.orcid;
    }
    loading.value = false;
  } catch (error) {
    ElMessage.error(error.message);
  }
}

function fill(values) {
  const allowedKeys = new Set(sections.flatMap((section) => section.fields.map(([key]) => key)));
  const keys = Object.keys(values).filter((key) => allowedKeys.has(key) && values[key]);
  if (!keys.length) return ElMessage.info('Aktarılabilecek akademik alan bulunamadı.');
  for (const key of keys) {
    form.value[key] = values[key];
    if (editing.value) draft.value[key] = values[key];
  }
  ElMessage.info('Akademik alanlar dolduruldu. Kontrol edip kaydet.');
}

async function fillFromOrcid() {
  const raw = String(orcidQuery.value || form.value.orcid || '').trim();
  const match = raw.match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i);
  if (!match) {
    picker.value = true;
    await jump('picker');
    ElMessage.info('Geçerli bir ORCID (0000-0000-0000-0000) gir veya aşağıdan isminle ara.');
    return;
  }
  orcidLoading.value = true;
  try {
    const authors = await searchAcademicAuthors('', match[0]);
    if (!authors.length) {
      ElMessage.warning('Bu ORCID ile eşleşen araştırmacı bulunamadı.');
      return;
    }
    const author = authors[0];
    if (author.draft) {
      fill(author.draft);
    } else {
      fill({ orcid: match[0] });
    }
    picker.value = true;
    ElMessage.success(`${author.name} bilgileri dolduruldu. Aşağıdan yayınlarını da seçip aktarabilirsin.`);
  } catch (error) {
    ElMessage.error(error?.message || 'ORCID araması başarısız oldu.');
  } finally {
    orcidLoading.value = false;
  }
}

async function importFiles(files) {
  busy.value = true;
  try {
    const merged = {};
    for (const file of files) {
      if (file.size > 8 * 1024 * 1024) throw new Error('Dosya en fazla 8 MB olabilir.');
      const body = new FormData();
      body.append('file', file);
      const parsed = await apiFetch('/research/academic/parse', { method: 'POST', body });
      for (const [key, value] of Object.entries(parsed)) {
        if (!merged[key]) merged[key] = value;
        else if (['researchInterests', 'methods', 'publications'].includes(key)) {
          merged[key] = [...new Set(`${merged[key]}\n${value}`.split('\n'))].join('\n');
        }
      }
    }
    fill(merged);
  } finally {
    busy.value = false;
  }
}

async function save(fields) {
  busy.value = true;
  try {
    const values = fields
      ? Object.fromEntries(fields.map(([key]) => [key, draft.value[key] ?? '']))
      : Object.fromEntries(sections.flatMap((s) => s.fields.map(([key]) => [key, form.value[key] ?? ''])));
    saved.value = await updateResearchProfile(values);
    if (fields) {
      for (const [key] of fields) form.value[key] = saved.value[key];
    } else {
      form.value = { ...saved.value };
    }
    cancelEdit();
    ElMessage.success('Akademik profil kaydedildi.');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    busy.value = false;
  }
}

async function remove(id) {
  busy.value = true;
  try {
    await apiFetch(`/research/academic/works/${encodeURIComponent(id)}`, { method: 'DELETE' });
    works.value = works.value.filter((w) => w.id !== id);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    busy.value = false;
  }
}

onMounted(() => {
  void reload();
  window.addEventListener('academic-profile-updated', reload);
});
onUnmounted(() => window.removeEventListener('academic-profile-updated', reload));
</script>

<template>
  <div ref="root" class="academic-stack">
    <section v-if="loading" class="identity-hero">
      <div class="identity-hero__body">
        <div class="skeleton skeleton--row"></div>
      </div>
    </section>

    <template v-else>
      <section class="identity-hero">
        <div class="identity-hero__body">
          <div class="section-view">
            <span class="field__label">ORCID / OpenAlex ile Akademik Bilgileri Doldur</span>
            <div class="section-box">
              <form class="orcid-bar" @submit.prevent="fillFromOrcid">
                <label for="research-orcid-query" class="sr-only">ORCID numarası</label>
                <input
                  id="research-orcid-query"
                  v-model="orcidQuery"
                  class="input mono"
                  maxlength="50"
                  placeholder="ORCID numaranı gir (örn. 0000-0001-5553-2707)"
                  :disabled="orcidLoading || busy"
                />
                <div class="orcid-bar__actions">
                  <button type="submit" class="btn btn--sm btn--primary" :disabled="orcidLoading || busy">
                    {{ orcidLoading ? 'Çekiliyor…' : 'ORCID ile doldur' }}
                  </button>
                  <button
                    type="button"
                    class="btn btn--sm btn--ghost"
                    :disabled="busy"
                    @click="picker = !picker"
                  >
                    {{ picker ? 'Aramayı kapat' : 'Yayın / İsim ara' }}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </section>

      <Transition name="panel-expand">
      <section v-if="picker" id="picker" class="identity-hero identity-hero--editing">
        <button
          type="button"
          class="panel__edit-btn is-active identity-hero__close"
          aria-label="Aramayı kapat"
          title="Aramayı kapat"
          @click="picker = false"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
        <div class="identity-hero__body editing-form">
          <PublicationPicker :initial="orcidQuery || form.orcid || auth.user?.name" :works="works" @fill="fill" @imported="reload" />
        </div>
      </section>
      </Transition>

      <section
        v-for="{ id, title, emptyHint, fields } in sections"
        :id="id"
        :key="id"
        class="identity-hero"
        :class="{ 'identity-hero--editing': editing === id }"
      >
        <button
          v-if="editing === id"
          type="button"
          class="panel__edit-btn is-active identity-hero__close"
          :aria-label="`${title} düzenlemeyi kapat`"
          title="Düzenlemeyi kapat"
          :disabled="busy"
          @click="cancelEdit"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
        <div v-else-if="hasSectionValues(fields)" class="identity-hero__actions">
          <button
            type="button"
            class="panel__edit-btn"
            :aria-label="`${title} düzenle`"
            :title="`${title} düzenle`"
            :disabled="busy"
            @click="edit(id)"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
          </button>
        </div>
        <button
          v-else
          type="button"
          class="panel__edit-btn identity-hero__edit"
          :aria-label="`${title} ekle`"
          :title="`${title} ekle`"
          :disabled="busy"
          @click="edit(id)"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 5v14" />
            <path d="M5 12h14" />
          </svg>
        </button>

        <div class="identity-hero__body">
          <Transition name="panel-expand" mode="out-in">
          <div v-if="editing !== id" key="view" class="section-view">
            <span class="field__label">{{ title }}</span>
            <div
              class="section-box"
              :class="{ 'section-box--clickable': !hasSectionValues(fields) }"
              :role="!hasSectionValues(fields) ? 'button' : undefined"
              :tabindex="!hasSectionValues(fields) ? 0 : undefined"
              @click="!hasSectionValues(fields) && edit(id)"
              @keydown.enter.prevent="!hasSectionValues(fields) && edit(id)"
              @keydown.space.prevent="!hasSectionValues(fields) && edit(id)"
            >
              <dl v-if="hasSectionValues(fields)" class="profile-kv-grid">
                <template v-for="[key, label, limit] in fields" :key="key">
                  <div v-if="form[key]" class="profile-kv" :class="{ 'profile-kv--full': limit > 300 }">
                    <dt>{{ label }}</dt>
                    <dd v-if="key === 'scholarUrl' && isSafeHttpUrl(form[key])">
                      <a :href="form[key]" target="_blank" rel="noopener noreferrer" class="text-link">{{ form[key] }}</a>
                    </dd>
                    <dd v-else-if="key === 'orcid' && orcidHref(form[key])">
                      <a :href="orcidHref(form[key])" target="_blank" rel="noopener noreferrer" class="text-link">{{ form[key] }}</a>
                    </dd>
                    <dd v-else>{{ form[key] }}</dd>
                  </div>
                </template>
              </dl>
              <p v-else class="muted small" style="margin: 0">{{ emptyHint }}</p>
            </div>
          </div>

          <form v-else key="edit" class="stack editing-form" @submit.prevent="save(fields)">
            <span class="field__label">{{ title }}</span>
            <div class="field-grid">
              <label
                v-for="[key, label, limit] in fields"
                :key="key"
                :data-field="key"
                class="field"
                :class="{ 'field--full': limit > 300 }"
              >
                <span class="field__label">{{ label }}</span>
                <textarea v-if="limit > 300" v-model="draft[key]" class="textarea" rows="3" :maxlength="limit"></textarea>
                <input
                  v-else
                  v-model="draft[key]"
                  class="input"
                  :maxlength="limit"
                  :placeholder="key === 'orcid' ? '0000-0001-5553-2707' : ''"
                />
              </label>
            </div>
            <div class="card-edit-actions">
              <button type="button" class="btn btn--sm btn--ghost" :disabled="busy" @click="cancelEdit">Vazgeç</button>
              <button type="submit" class="btn btn--sm btn--accent" :disabled="busy">
                {{ busy ? 'Kaydediliyor…' : 'Kaydet' }}
              </button>
            </div>
          </form>
          </Transition>
        </div>
      </section>

      <section id="papers" class="identity-hero">
        <button
          type="button"
          class="panel__edit-btn identity-hero__edit"
          aria-label="Yayın ekle"
          title="Yayın ekle"
          :disabled="busy"
          @click="jump('picker')"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 5v14" />
            <path d="M5 12h14" />
          </svg>
        </button>

        <div class="identity-hero__body">
          <div class="section-view">
            <span class="field__label">Akademik Yayınlar</span>
            <div class="section-box" :class="{ 'section-box--clickable': !works.length }">
              <template v-if="works.length">
                <button
                  type="button"
                  class="papers-accordion-head"
                  :aria-expanded="worksOpen"
                  @click="worksOpen = !worksOpen"
                >
                  <span>
                    <strong>{{ works.length }} yayın</strong>
                    <span class="muted small"> · {{ totalCitations }} atıf</span>
                  </span>
                  <svg
                    class="papers-accordion-chevron"
                    :class="{ 'is-open': worksOpen }"
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
                <Transition name="panel-expand">
                <div v-if="worksOpen" class="papers-accordion-body stack-sm">
                  <input
                    v-model="query"
                    class="input"
                    placeholder="Başlık, dergi veya yıl ara"
                    aria-label="Yayınlarda ara"
                  />
                  <p v-if="!filtered.length" class="muted small" style="margin: 0">Eşleşen yayın yok.</p>
                  <div class="papers-scroll">
                    <div v-for="w in filtered" :key="w.id" class="paper-row">
                      <time class="paper-row__year">{{ w.year || '—' }}</time>
                      <div class="paper-row__body">
                        <strong class="paper-row__title">{{ w.title }}</strong>
                        <span class="muted small">{{ [w.venue, `${w.citations} atıf`].filter(Boolean).join(' · ') }}</span>
                        <a
                          v-if="w.url?.startsWith('https://')"
                          :href="w.url"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="text-link small"
                        >
                          {{ w.doi || 'Yayını aç' }}
                        </a>
                      </div>
                      <button
                        type="button"
                        class="panel__edit-btn panel__edit-btn--danger"
                        aria-label="Yayını kaldır"
                        title="Yayını kaldır"
                        :disabled="busy"
                        @click="remove(w.id)"
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M3 6h18" />
                          <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                          <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                          <line x1="10" y1="11" x2="10" y2="17" />
                          <line x1="14" y1="11" x2="14" y2="17" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </div>
                </Transition>
              </template>
              <p
                v-else
                class="muted small"
                style="margin: 0"
                role="button"
                tabindex="0"
                @click="jump('picker')"
                @keydown.enter.prevent="jump('picker')"
              >
                OpenAlex üzerinden akademik yayınlarını arayarak ekleyebilirsin (başvuru için zorunlu değil).
              </p>
            </div>
          </div>
        </div>
      </section>

      <Transition name="panel-expand">
      <section v-if="dirty && !editing" class="identity-hero save-bar-wrap">
        <div class="section-box save-bar">
          <span class="muted small">Kaydedilmemiş akademik değişiklikler var.</span>
          <div class="card-edit-actions" style="padding-top: 0">
            <button type="button" class="btn btn--sm btn--ghost" :disabled="busy" @click="form = { ...saved }">Geri al</button>
            <button type="button" class="btn btn--sm btn--accent" :disabled="busy" @click="save()">Kaydet</button>
          </div>
        </div>
      </section>
      </Transition>
    </template>
  </div>
</template>

<style scoped>
.academic-stack {
  display: contents;
}

.academic-stack [id] {
  scroll-margin-top: calc(var(--topbar-h, 60px) + 18px);
}

.identity-hero {
  position: relative;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-surface);
  box-shadow: none;
  padding: 10px 20px;
  transition: background 180ms ease, border-color 180ms ease, box-shadow 180ms ease;
}

.identity-hero--editing {
  background: var(--surface);
  border-color: var(--line);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-sm);
  padding: 16px 20px;
}

.identity-hero__body {
  padding: 0;
  min-width: 0;
}

.identity-hero__close {
  position: absolute;
  top: 10px;
  right: 20px;
  z-index: 2;
}

.identity-hero__edit,
.identity-hero__actions {
  position: absolute;
  top: 16px;
  right: 20px;
  opacity: 0;
  transform: translateX(4px) scale(0.9);
  pointer-events: none;
  transition:
    opacity 180ms cubic-bezier(0.22, 1, 0.36, 1),
    transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
    background 140ms ease,
    color 140ms ease,
    border-color 140ms ease;
}

.identity-hero__actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.identity-hero:hover .identity-hero__edit,
.identity-hero:focus-within .identity-hero__edit,
.identity-hero:hover .identity-hero__actions,
.identity-hero:focus-within .identity-hero__actions {
  opacity: 1;
  transform: translateX(0) scale(1);
  pointer-events: auto;
}

@media (hover: none) {
  .identity-hero__edit,
  .identity-hero__actions {
    opacity: 1;
    transform: none;
    pointer-events: auto;
  }
}

.panel__edit-btn {
  width: 30px;
  height: 30px;
  display: grid;
  place-items: center;
  border: 1px solid transparent;
  border-radius: var(--radius-control-sm);
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease, border-color 140ms ease;
}

.panel__edit-btn:hover,
.panel__edit-btn.is-active {
  background: transparent;
  border-color: transparent;
  color: var(--ink);
}

.panel__edit-btn--danger:hover {
  color: var(--danger, #dc2626);
}

.panel__edit-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.panel__edit-btn.is-active:hover {
  background: transparent;
  border-color: transparent;
  color: var(--muted);
}

.section-view {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.section-box {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-surface);
  box-shadow: var(--shadow-xs);
  padding: 14px 16px;
  transition: border-color 160ms var(--ease), box-shadow 160ms var(--ease);
}

.section-box--clickable {
  cursor: pointer;
}

.section-box--clickable:hover,
.section-box--clickable:focus-visible {
  border-color: var(--line-strong);
  background: color-mix(in srgb, var(--surface-2) 55%, var(--surface));
  box-shadow: var(--shadow-sm);
  outline: none;
}

.orcid-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.orcid-bar .input {
  flex: 1 1 220px;
  min-width: 0;
}

.orcid-bar__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.profile-kv-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 20px;
  margin: 0;
}

@media (max-width: 640px) {
  .profile-kv-grid {
    grid-template-columns: 1fr;
  }
}

.profile-kv {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.profile-kv--full {
  grid-column: 1 / -1;
}

.profile-kv dt {
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--muted);
}

.profile-kv dd {
  margin: 0;
  font-size: 0.92rem;
  color: var(--ink);
  white-space: pre-line;
  word-break: break-word;
}

.editing-form {
  min-width: 0;
  max-width: 100%;
  padding-right: 42px;
  box-sizing: border-box;
}

.editing-form .field-grid > *,
.editing-form .field {
  min-width: 0;
}

.field--full {
  grid-column: 1 / -1;
}

.card-edit-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 4px;
}

.papers-accordion-head {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 2px 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font-size: 0.92rem;
  cursor: pointer;
  text-align: left;
}

.papers-accordion-chevron {
  flex-shrink: 0;
  color: var(--muted);
  transition: transform 180ms var(--ease);
}

.papers-accordion-chevron.is-open {
  transform: rotate(180deg);
}

.papers-accordion-body {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}

.papers-scroll {
  max-height: 420px;
  overflow-y: auto;
  padding-right: 4px;
}

.paper-row {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: start;
  padding: 12px 0;
  border-bottom: 1px solid var(--line);
}

.paper-row:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.paper-row__year {
  font-size: 0.82rem;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
  padding-top: 2px;
}

.paper-row__body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.paper-row__title {
  font-size: 0.92rem;
  color: var(--ink);
  line-height: 1.35;
}

@media (max-width: 640px) {
  .paper-row {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .paper-row__year {
    grid-column: 1 / -1;
  }
}

.save-bar-wrap {
  position: sticky;
  bottom: 12px;
  z-index: 5;
}

.save-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  box-shadow: var(--shadow-md, var(--shadow-sm));
}
</style>
