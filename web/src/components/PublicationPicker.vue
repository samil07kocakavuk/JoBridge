<script setup>
import { computed, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { searchAcademicAuthors, previewAcademicWorks, importAcademicWorks } from '../api';
const props = defineProps({ initial: String, works: { type: Array, required: true } });
const emit = defineEmits(['fill', 'imported']);
const term = ref(props.initial || '');
const authors = ref([]);
const author = ref(null);
const papers = ref([]);
const selected = ref([]);
const busy = ref(false);
const available = computed(() => {
  const saved = new Set(props.works.map(w => w.externalId));
  return papers.value.filter(w => !saved.has(w.id));
});
async function search() {
  if (busy.value) return;
  author.value = null;
  authors.value = [];
  busy.value = true;
  try {
    const id = term.value.match(/\d{4}-\d{4}-\d{4}-\d{3}[\dX]/i)?.[0];
    authors.value = await searchAcademicAuthors(id ? '' : term.value.trim(), id || '');
    if (!authors.value.length) ElMessage.info('Araştırmacı bulunamadı.');
  } catch (error) { ElMessage.error(error.message); }
  finally { busy.value = false; }
}
async function preview(person) {
  author.value = person;
  selected.value = [];
  papers.value = [];
  busy.value = true;
  try { papers.value = (await previewAcademicWorks(person.id)).works; }
  catch (error) { ElMessage.error(error.message); }
  finally { busy.value = false; }
}
async function add() {
  busy.value = true;
  try {
    const result = await importAcademicWorks(author.value.id, selected.value);
    selected.value = [];
    emit('imported');
    ElMessage.success(`${result.imported} yayın eklendi.`);
  } catch (error) { ElMessage.error(error.message); }
  finally { busy.value = false; }
}
</script>
<template>
  <section class="picker stack-sm">
    <form class="cluster" @submit.prevent="search">
      <input v-model="term" class="input" required minlength="2" aria-label="Ad soyad veya ORCID" placeholder="Ad soyad veya ORCID" />
      <button type="submit" class="btn btn--primary" :disabled="busy">{{ busy ? 'Bekle…' : 'OpenAlex’te ara' }}</button>
    </form>
    <div v-for="person in authors" :key="person.id" class="stack-sm">
      <strong>{{ person.name }} · {{ person.worksCount }} çalışma</strong>
      <small>{{ person.orcid }} · {{ person.institutions.join(', ') }}</small>
      <div class="cluster">
        <button type="button" class="btn btn--ghost" :disabled="busy" @click="emit('fill', person.draft)">Bilgileri forma aktar</button>
        <button type="button" class="btn btn--ghost" :disabled="busy" @click="preview(person)">Yayınları seç</button>
      </div>
    </div>
    <template v-if="author && !busy">
      <strong>{{ author.name }} · {{ available.length }} eklenebilir yayın</strong>
      <div class="papers">
        <label v-for="work in available" :key="work.id"><input v-model="selected" type="checkbox" :value="work.id" /> <span>{{ work.title }}<br /><small>{{ work.year }} · {{ work.venue }} · {{ work.citations }} atıf</small></span></label>
      </div>
      <div v-if="available.length" class="cluster">
        <button class="btn btn--ghost" @click="selected = selected.length === available.length ? [] : available.map(w => w.id)">{{ selected.length === available.length ? 'Seçimi kaldır' : 'Tümünü seç' }}</button>
        <button class="btn btn--primary" :disabled="!selected.length" @click="add">Seçilenleri ekle ({{ selected.length }})</button>
      </div>
    </template>
  </section>
</template>
<style scoped>
.picker { padding:16px; background:var(--accent-soft); border-radius:14px; margin-bottom:18px; }
.papers { max-height:340px; overflow:auto; }
label { display:flex; align-items:baseline; gap:8px; padding:10px 0; cursor:pointer; }
.cluster { display:flex; flex-wrap:wrap; gap:8px; }
.cluster input { flex:1; min-width:155px; }
</style>
