<template>
  <el-dialog
    :model-value="open"
    width="min(760px, 94vw)"
    class="ats-preview-dialog"
    :title="job ? `ATS CV Önizleme — ${job.title}` : 'ATS CV Önizleme'"
    @update:model-value="(val) => !val && $emit('close')"
  >
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 60%"></div>
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <div v-else-if="atsCv" class="stack">
      <div class="ats-banner">
        <div>
          <strong>ATS Uyumlu Format</strong>
          <p class="small muted" style="margin: 2px 0 0">
            İlana göre eşleşen yetkinlikler öne çıkarıldı; bu ilan otomatik olarak Kaydedilenler'e eklendi.
          </p>
        </div>
        <span v-if="match" class="pill mono" :class="match.score >= 75 ? 'pill--success' : 'pill--info'">
          %{{ match.score }} uyum
        </span>
      </div>

      <div class="ats-edit-grid">
        <label class="field">
          <span class="field__label">Başlık (Headline)</span>
          <input v-model="draftHeadline" class="input" maxlength="200" placeholder="Pozisyon başlığı" />
        </label>
        <label class="field">
          <span class="field__label">{{ t('ui.ozet_3v85') }}</span>
          <textarea v-model="draftSummary" class="textarea" rows="3" maxlength="4000" placeholder="Profesyonel özet" />
        </label>
      </div>

      <div class="ats-sheet">
        <header class="ats-sheet__head">
          <h2>{{ atsCv.name }}</h2>
          <p v-if="draftHeadline" class="ats-sheet__headline">{{ draftHeadline }}</p>
          <p v-if="contactLine" class="ats-sheet__contact">{{ contactLine }}</p>
        </header>

        <section v-if="draftSummary" class="ats-sheet__section">
          <h3>Profesyonel Özet</h3>
          <p>{{ draftSummary }}</p>
        </section>

        <section v-if="atsCv.skills?.length" class="ats-sheet__section">
          <h3>Yetkinlikler</h3>
          <p>{{ atsCv.skills.join(' • ') }}</p>
        </section>

        <section v-if="atsCv.experiences?.length" class="ats-sheet__section">
          <h3>İş Deneyimi</h3>
          <div v-for="(exp, i) in atsCv.experiences" :key="i" class="ats-sheet__item">
            <div class="ats-sheet__item-head">
              <strong>{{ [exp.role, exp.company].filter(Boolean).join(' — ') }}</strong>
              <span>{{ exp.startDate }} - {{ exp.isCurrent || !exp.endDate ? 'Devam ediyor' : exp.endDate }}</span>
            </div>
            <p v-if="exp.description">{{ exp.description }}</p>
          </div>
        </section>

        <section v-if="atsCv.education?.length" class="ats-sheet__section">
          <h3>{{ t('ui.egitim_113u') }}</h3>
          <div v-for="(edu, i) in atsCv.education" :key="i" class="ats-sheet__item">
            <div class="ats-sheet__item-head">
              <strong>{{ edu.school }}</strong>
              <span>{{ edu.startDate }} - {{ edu.isCurrent || !edu.endDate ? 'Devam ediyor' : edu.endDate }}</span>
            </div>
            <p v-if="edu.degree || edu.field">{{ [edu.degree, edu.field].filter(Boolean).join(' · ') }}</p>
          </div>
        </section>

        <section v-if="atsCv.projects?.length" class="ats-sheet__section">
          <h3>Projeler</h3>
          <div v-for="(proj, i) in atsCv.projects" :key="i" class="ats-sheet__item">
            <strong>{{ proj.name }}</strong>
            <p v-if="proj.technologies?.length" class="small muted">{{ proj.technologies.join(', ') }}</p>
            <p v-if="proj.description">{{ proj.description }}</p>
          </div>
        </section>

        <section v-if="atsCv.certificates?.length" class="ats-sheet__section">
          <h3>Sertifikalar</h3>
          <p v-for="(cert, i) in atsCv.certificates" :key="i" style="margin: 2px 0">
            • {{ [cert.name, cert.issuer, cert.issueDate].filter(Boolean).join(' — ') }}
          </p>
        </section>

        <section v-if="atsCv.languages?.length" class="ats-sheet__section">
          <h3>Diller</h3>
          <p>{{ atsCv.languages.map((l) => `${l.language} (${l.proficiency})`).join(' • ') }}</p>
        </section>
      </div>
    </div>

    <template #footer>
      <div class="ats-footer">
        <button type="button" class="btn btn--ghost" @click="$emit('close')">{{ t('common.close') }}</button>
        <button type="button" class="btn btn--primary" :disabled="downloading || loading" @click="handleDownload">
          {{ downloading ? 'PDF hazırlanıyor…' : 'ATS PDF İndir' }}
        </button>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { downloadJobAtsCvPdf } from '../api';

const props = defineProps({
  open: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  atsCv: { type: Object, default: null },
  match: { type: Object, default: null },
  job: { type: Object, default: null }
});

const emit = defineEmits(['close', 'downloaded']);

const draftHeadline = ref('');
const draftSummary = ref('');
const downloading = ref(false);

watch(
  () => props.atsCv,
  (val) => {
    draftHeadline.value = val?.headline ?? '';
    draftSummary.value = val?.summary ?? '';
  },
  { immediate: true }
);

const contactLine = computed(() => {
  const c = props.atsCv?.contact || {};
  return [c.email, c.phone, c.location, c.linkedin, c.github, c.website].filter(Boolean).join('  |  ');
});

async function handleDownload() {
  if (!props.job?.id || downloading.value) return;
  downloading.value = true;
  try {
    const blob = await downloadJobAtsCvPdf(props.job.id, {
      headline: draftHeadline.value,
      summary: draftSummary.value,
      skills: props.atsCv?.skills
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safe = String(props.job.title || 'ilan').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40);
    link.download = `ats-cv-${safe}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    ElMessage.success('ATS CV indirildi ve ilan Kaydedilenler listesine eklendi');
    emit('downloaded', props.job.id);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    downloading.value = false;
  }
}

const { t } = useLocale();
</script>

<style scoped>
.ats-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-radius: var(--radius-surface);
  background: var(--surface-2);
  border: 1px solid var(--line);
}

.ats-edit-grid {
  display: grid;
  gap: 10px;
}

.ats-sheet {
  padding: 20px 22px;
  border-radius: var(--radius-surface);
  border: 1px solid var(--line-strong);
  background: #ffffff;
  color: #0f172a;
  box-shadow: var(--shadow-sm);
  font-size: 0.88rem;
  line-height: 1.5;
  max-height: 46vh;
  overflow-y: auto;
}

.ats-sheet__head h2 {
  margin: 0;
  font-size: 1.25rem;
  color: #0f172a;
}

.ats-sheet__headline {
  margin: 2px 0 0;
  color: #334155;
  font-weight: 600;
}

.ats-sheet__contact {
  margin: 6px 0 0;
  font-size: 0.78rem;
  color: #475569;
}

.ats-sheet__section {
  margin-top: 14px;
}

.ats-sheet__section h3 {
  margin: 0 0 6px;
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #0f172a;
  border-bottom: 1px solid #cbd5e1;
  padding-bottom: 3px;
}

.ats-sheet__section p {
  margin: 0;
  white-space: pre-wrap;
}

.ats-sheet__item {
  margin-bottom: 8px;
}

.ats-sheet__item-head {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  font-size: 0.86rem;
}

.ats-sheet__item-head span {
  color: #64748b;
  font-size: 0.78rem;
  flex-shrink: 0;
}

.ats-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
