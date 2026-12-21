<script setup>
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { downloadProfileCvPdf, getCv, getGrpcAnalysis, getProfileCv, getSoapSummary, uploadCvFile } from '../api';
import PageHeader from '../components/PageHeader.vue';
import StatusPill from '../components/StatusPill.vue';
import SkillList from '../components/SkillList.vue';

const route = useRoute();
const router = useRouter();

const cv = ref(null);
const loading = ref(true);
const uploading = ref(false);
const fileInput = ref(null);
const soapLoading = ref(false);
const grpcLoading = ref(false);
const soapResult = ref(null);
const grpcResult = ref(null);

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('tr-TR');
}

const downloadingPdf = ref(false);

async function downloadAtsPdf() {
  if (downloadingPdf.value) return;
  downloadingPdf.value = true;
  try {
    const blob = await downloadProfileCvPdf();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'jobridge-ats-cv.pdf';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    downloadingPdf.value = false;
  }
}

async function load() {
  loading.value = true;
  try {
    if (route.params.id) {
      cv.value = await getCv(route.params.id);
    } else {
      const res = await getProfileCv();
      cv.value = res?.cv ?? null;
    }
  } catch (error) {
    ElMessage.error(error.message);
    router.push({ name: 'profile' });
  } finally {
    loading.value = false;
  }
}

async function onFileChange(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  if (file.type !== 'application/pdf') {
    ElMessage.error('Sadece PDF yükleyebilirsin');
    event.target.value = '';
    return;
  }

  uploading.value = true;
  try {
    await uploadCvFile(cv.value.id, file);
    await load();
    ElMessage.success(cv.value?.rawText ? 'PDF yüklendi ve metin çıkarıldı' : 'PDF yüklendi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    uploading.value = false;
    event.target.value = '';
  }
}

async function loadSoap() {
  soapLoading.value = true;
  try {
    soapResult.value = await getSoapSummary(cv.value.id);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    soapLoading.value = false;
  }
}

async function loadGrpc() {
  grpcLoading.value = true;
  try {
    grpcResult.value = await getGrpcAnalysis(cv.value.id);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    grpcLoading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="page">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 55%"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else-if="cv">
      <PageHeader>
        <template #title>
          <h1 class="detail-title">
            {{ cv.title }}
            <StatusPill v-if="cv.isActive" status="active" />
          </h1>
        </template>
        <template #meta>
          <div class="detail-sub">
            <span>{{ cv.headline || 'Başlık yok' }}</span>
            <span>Güncelleme {{ formatDate(cv.updatedAt) }}</span>
            <span>ID {{ cv.id.slice(0, 8) }}</span>
          </div>
        </template>
        <template #actions>
          <button type="button" class="btn btn--ghost" @click="router.push({ name: 'profile' })">Profile dön</button>
          <button type="button" class="btn btn--primary" :disabled="downloadingPdf" @click="downloadAtsPdf">
            {{ downloadingPdf ? 'Hazırlanıyor…' : 'ATS PDF İndir' }}
          </button>
        </template>
      </PageHeader>

      <div class="split">
        <div class="stack-lg">
          <section class="section">
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">01</span> Özet</h2>
            </div>
            <p v-if="cv.summary" class="detail-body" style="white-space: pre-wrap">{{ cv.summary }}</p>
            <p v-else class="muted">Özet girilmedi.</p>
            <div style="margin-top: 18px">
              <SkillList :skills="cv.skills ?? []" label="Yetkinlikler" />
            </div>
          </section>

          <section class="section">
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">02</span> Deneyim</h2>
            </div>

            <div v-if="cv.experiences?.length" class="timeline">
              <div v-for="(item, index) in cv.experiences" :key="index" class="timeline__item">
                <div class="timeline__date">
                  <span class="timeline__label">Başlangıç:</span> {{ item.startDate || '—' }}<br />
                  <span class="timeline__label">Bitiş:</span> {{ item.endDate || 'Devam' }}
                </div>
                <div>
                  <div class="timeline__role">
                    <span class="timeline__label">Pozisyon:</span> {{ item.role || 'Rol belirtilmedi' }}
                  </div>
                  <div class="timeline__org">
                    <span class="timeline__label">Şirket:</span> {{ item.company || 'Şirket belirtilmedi' }}
                  </div>
                  <p v-if="item.description" class="timeline__text detail-body">
                    <span class="timeline__label">Açıklama:</span> {{ item.description }}
                  </p>
                </div>
              </div>
            </div>
            <p v-else class="muted">Deneyim eklenmedi.</p>
          </section>

          <section v-if="cv.education?.length" class="section">
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">03</span> Eğitim</h2>
            </div>
            <div class="timeline">
              <div v-for="(item, index) in cv.education" :key="index" class="timeline__item">
                <div class="timeline__date">
                  <span class="timeline__label">Başlangıç:</span> {{ item.startDate || '—' }}<br />
                  <span class="timeline__label">Bitiş:</span> {{ item.endDate || 'Devam' }}
                </div>
                <div>
                  <div class="timeline__role">
                    <span class="timeline__label">Okul:</span> {{ item.school || 'Okul belirtilmedi' }}
                  </div>
                  <div class="timeline__org">
                    <span class="timeline__label">Derece:</span> {{ item.degree || 'Belirtilmedi' }}
                  </div>
                  <div class="timeline__org">
                    <span class="timeline__label">Bölüm:</span> {{ item.field || 'Belirtilmedi' }}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section v-if="cv.projects?.length" class="section">
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">04</span> Projeler</h2>
            </div>
            <div class="stack-sm">
              <div v-for="(project, index) in cv.projects" :key="index" class="recent-row">
                <div>
                  <div class="recent-row__title">
                    <span class="timeline__label">Proje:</span> {{ project.name || 'Proje' }}
                  </div>
                  <p v-if="project.description" class="timeline__text detail-body">
                    <span class="timeline__label">Açıklama:</span> {{ project.description }}
                  </p>
                </div>
                <span class="mono small muted">{{ String(index + 1).padStart(2, '0') }}</span>
              </div>
            </div>
          </section>

          <details v-if="cv.rawText">
            <summary>PDF metni · {{ cv.rawText.length.toLocaleString('tr-TR') }} karakter</summary>
            <pre class="raw-text" style="margin-top: 12px">{{ cv.rawText.slice(0, 4000) }}</pre>
            <p v-if="cv.rawText.length > 4000" class="muted small" style="margin-top: 8px">
              İlk 4.000 karakter gösteriliyor.
            </p>
          </details>
        </div>

        <aside class="rail">
          <div class="rail-card rail-card--dark">
            <p class="rail-card__label">Dosya durumu</p>
            <div class="cluster">
              <StatusPill :status="cv.isActive ? 'active' : 'passive'" :label="cv.isActive ? 'Aktif CV' : 'Pasif CV'" />
              <span class="mono small muted">{{ cv.file ? 'PDF bağlı' : 'PDF yok' }}</span>
            </div>
            <dl class="meta-list" style="margin-top: 16px">
              <div class="meta-list__row"><dt>Deneyim</dt><dd>{{ cv.experiences?.length ?? 0 }}</dd></div>
              <div class="meta-list__row"><dt>Yetkinlik</dt><dd>{{ cv.skills?.length ?? 0 }}</dd></div>
              <div class="meta-list__row"><dt>Güncelleme</dt><dd>{{ formatDate(cv.updatedAt) }}</dd></div>
            </dl>
            <button
              type="button"
              class="btn btn--sm btn--block"
              style="margin-top: 16px"
              @click="router.push({ name: 'cv-edit', params: { id: cv.id } })"
            >
              CV'yi düzenle
            </button>
          </div>

          <div class="rail-card">
            <p class="rail-card__label">PDF dosyası</p>
            <template v-if="cv.file">
              <p class="small" style="word-break: break-word">{{ cv.file.originalName }}</p>
              <dl class="meta-list" style="margin-top: 10px">
                <div class="meta-list__row"><dt>Boyut</dt><dd>{{ formatBytes(cv.file.size) }}</dd></div>
                <div class="meta-list__row"><dt>SHA-256</dt><dd class="mono small">{{ cv.file.sha256 ? `${cv.file.sha256.slice(0, 12)}…` : '—' }}</dd></div>
              </dl>
            </template>
            <p v-else class="muted small">Henüz PDF yüklenmedi.</p>

            <input ref="fileInput" type="file" accept="application/pdf" hidden @change="onFileChange" />
            <button
              type="button"
              class="btn btn--sm btn--block"
              style="margin-top: 14px"
              :disabled="uploading"
              @click="fileInput?.click()"
            >
              {{ uploading ? 'Yükleniyor…' : cv.file ? 'PDF değiştir' : 'PDF yükle' }}
            </button>
          </div>

          <div class="rail-card">
            <p class="rail-card__label">Protokol kanıtı</p>
            <div class="protocol-grid">
              <div class="protocol-block">
                <button type="button" class="btn btn--sm btn--block" :disabled="soapLoading" @click="loadSoap">
                  {{ soapLoading ? 'SOAP çalışıyor…' : 'SOAP özet' }}
                </button>
                <pre v-if="soapResult" class="code" style="margin-top: 10px; max-height: 220px">{{ JSON.stringify(soapResult, null, 2) }}</pre>
              </div>
              <div class="protocol-block">
                <button type="button" class="btn btn--sm btn--block" :disabled="grpcLoading" @click="loadGrpc">
                  {{ grpcLoading ? 'gRPC çalışıyor…' : 'gRPC analiz' }}
                </button>
                <pre v-if="grpcResult" class="code" style="margin-top: 10px; max-height: 220px">{{ JSON.stringify(grpcResult, null, 2) }}</pre>
              </div>
            </div>
            <p class="mono small muted" style="margin-top: 12px">SOAP 8081 · gRPC 50051</p>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.detail-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  margin-top: 14px;
}

.timeline__label {
  color: var(--muted);
  font-weight: 600;
  margin-right: 4px;
}
</style>
