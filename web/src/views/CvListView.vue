<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { activateCv, deleteCv, listCvs } from '../api';
import PageHeader from '../components/PageHeader.vue';
import StatusPill from '../components/StatusPill.vue';
import EmptyState from '../components/EmptyState.vue';
import SkillList from '../components/SkillList.vue';

const router = useRouter();
const loading = ref(false);
const cvs = ref([]);

const activeCount = computed(() => cvs.value.filter((cv) => cv.isActive).length);

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('tr-TR');
}

async function load() {
  loading.value = true;
  try {
    cvs.value = await listCvs();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
}

async function activate(cv) {
  try {
    await activateCv(cv.id);
    ElMessage.success('Aktif CV güncellendi');
    await load();
  } catch (error) {
    ElMessage.error(error.message);
  }
}

async function remove(cv) {
  try {
    await ElMessageBox.confirm(`"${cv.title}" silinsin mi?`, 'CV sil', { type: 'warning' });
  } catch {
    return;
  }

  try {
    await deleteCv(cv.id);
    ElMessage.success('CV silindi');
    await load();
  } catch (error) {
    ElMessage.error(error.message);
  }
}

onMounted(load);
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="Aday masası / CV dosyası"
      title="CV'ler"
      lead="Birden fazla CV tut, birini aktif seç. Başvurularda aktif CV kullanılır."
    >
      <template #meta>
        <div class="page-head__meta">
          <span>{{ cvs.length }} dosya</span>
          <span>{{ activeCount }} aktif</span>
        </div>
      </template>
      <template #actions>
        <router-link to="/cvs/new" class="btn btn--primary">Yeni CV <span class="arrow">→</span></router-link>
      </template>
    </PageHeader>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="!cvs.length"
      index="01"
      title="Masa henüz boş."
      text="İlk CV'ni oluştur; deneyim, yetkinlik ve PDF tek dosyada buluşsun."
    >
      <router-link to="/cvs/new" class="btn btn--primary">İlk CV'yi oluştur <span class="arrow">→</span></router-link>
    </EmptyState>

    <div v-else class="ledger">
      <article v-for="(cv, index) in cvs" :key="cv.id" class="ledger__row">
        <span class="ledger__index">{{ String(index + 1).padStart(2, '0') }}</span>

        <div class="ledger__body">
          <div class="cluster">
            <h2 class="ledger__title">{{ cv.title }}</h2>
            <StatusPill v-if="cv.isActive" status="active" />
          </div>

          <p v-if="cv.headline" class="ledger__note">{{ cv.headline }}</p>
          <p v-else-if="cv.summary" class="ledger__note">{{ cv.summary }}</p>

          <SkillList :skills="cv.skills ?? []" />

          <div class="ledger__meta">
            <span>{{ cv.experiences?.length ?? 0 }} deneyim</span>
            <span>{{ cv.skills?.length ?? 0 }} yetkinlik</span>
            <span>Güncelleme {{ formatDate(cv.updatedAt) }}</span>
          </div>
        </div>

        <div class="ledger__aside">
          <span class="mono small muted">{{ cv.file ? 'PDF var' : 'PDF yok' }}</span>
          <div class="ledger__actions">
            <button
              type="button"
              class="btn btn--sm"
              @click="router.push({ name: 'cv-detail', params: { id: cv.id } })"
            >
              Aç
            </button>
            <button
              v-if="!cv.isActive"
              type="button"
              class="btn btn--sm btn--ghost"
              @click="activate(cv)"
            >
              Aktif yap
            </button>
            <button type="button" class="btn btn--sm btn--danger" @click="remove(cv)">Sil</button>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>
