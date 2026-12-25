<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  downloadApplicantCvPdf,
  getApplicantDetail,
  getApplicationTestResult,
  moveApplicationToTrash,
  updateApplicationMeta,
  updateApplicationStatus
} from '../api';
import { useDateFormat } from '../composables/useDateFormat';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import PageHeader from '../components/PageHeader.vue';
import EmptyState from '../components/EmptyState.vue';
import ScoreMeter from '../components/ScoreMeter.vue';
import SkillList from '../components/SkillList.vue';
import StatusPill from '../components/StatusPill.vue';
import SlidingSelect from '../components/SlidingSelect.vue';

const ratingSelectOptions = [
  { label: 'Puan yok', value: '' },
  { label: '5 — Çok güçlü', value: '5' },
  { label: '4 — Güçlü', value: '4' },
  { label: '3 — Uygun', value: '3' },
  { label: '2 — Zayıf', value: '2' },
  { label: '1 — Uygun değil', value: '1' }
];

const route = useRoute();
const router = useRouter();
const { formatDate } = useDateFormat();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();
const application = ref(null);
const technical = ref(null);
const loading = ref(true);
const loadError = ref('');
const savingMeta = ref(false);
const updating = ref(false);
const downloadingCv = ref(false);

async function downloadApplicantCv() {
  if (!application.value?.id || downloadingCv.value) return;
  downloadingCv.value = true;
  try {
    const blob = await downloadApplicantCvPdf(application.value.id);
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safe = (application.value.candidateName || 'aday').replace(/[^a-zA-Z0-9_-]/g, '-');
    link.download = `${safe}-ats-cv.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    downloadingCv.value = false;
  }
}
const note = ref('');
const rating = ref('');

const technicalAttempts = computed(() => {
  if (technical.value?.state !== 'submitted') return [];
  return technical.value.attempts?.length ? technical.value.attempts : [technical.value];
});

const totalTechnicalScore = computed(() => {
  if (!technicalAttempts.value.length) return 0;
  return Number(technicalAttempts.value[0]?.score ?? 0);
});

const statusLabels = {
  applied: 'Başvuruldu',
  shortlisted: 'Kısa liste',
  interview: 'Mülakat',
  rejected: 'Reddedildi',
  withdrawn: 'Geri çekildi'
};

function statusLabel(status) {
  return statusLabels[status] ?? status;
}

function safeProjectUrl(rawUrl) {
  const value = String(rawUrl ?? '').trim();
  if (!value) return '';
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
}

function fill(applicationData) {
  application.value = applicationData;
  note.value = applicationData.employerNote ?? '';
  rating.value = applicationData.employerRating ?? '';
}

async function load() {
  loading.value = true;
  loadError.value = '';
  application.value = null;
  try {
    fill(await getApplicantDetail(route.params.applicationId));
    try {
      technical.value = await getApplicationTestResult(route.params.applicationId);
    } catch {
      technical.value = null;
    }
  } catch (error) {
    loadError.value = error?.message || 'Başvuru bulunamadı veya erişim izniniz yok.';
  } finally {
    loading.value = false;
  }
}

async function openMessages() {
  if (!application.value?.id || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('Mesaj göndermek'))) return;
  router.push({ name: 'messages', query: { applicationId: application.value.id } });
}

async function saveMeta() {
  if (savingMeta.value || verifyPromptOpen.value || !application.value?.id) return;
  if (!(await ensureVerifiedEmail('Aday notunu kaydetmek'))) return;
  savingMeta.value = true;
  try {
    const updated = await updateApplicationMeta(application.value.id, {
      employerNote: note.value,
      employerRating: rating.value === '' ? null : Number(rating.value)
    });
    fill(updated);
    ElMessage.success('Aday notu kaydedildi');
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    savingMeta.value = false;
  }
}

async function setStatus(status) {
  if (updating.value || verifyPromptOpen.value || !application.value?.id) return;
  const actionText =
    status === 'shortlisted'
      ? 'Adayı kısa listeye almak'
      : status === 'rejected'
        ? 'Başvuruyu reddetmek'
        : 'Mülakat durumunu güncellemek';
  if (!(await ensureVerifiedEmail(actionText))) return;

  let rejectionReason;
  if (status === 'rejected') {
    try {
      const promptRes = await ElMessageBox.prompt(
        'İsterseniz adaya gösterilecek kısa bir reddetme açıklaması yazabilirsiniz (isteğe bağlı).',
        'Başvuruyu reddet',
        {
          confirmButtonText: 'Reddet',
          cancelButtonText: 'Vazgeç',
          inputType: 'textarea',
          inputPlaceholder: 'Örn. Bu pozisyon için daha fazla üretim deneyimi arıyoruz.',
          inputValue: application.value?.rejectionReason || ''
        }
      );
      rejectionReason = String(promptRes?.value ?? '').trim() || null;
    } catch {
      return;
    }
  }

  updating.value = true;
  try {
    await updateApplicationStatus(application.value.id, status, undefined, rejectionReason);
    await load();
    ElMessage.success('Başvuru durumu güncellendi');
    if (status === 'interview') {
      router.push({ name: 'meet', query: { applicationId: application.value.id } });
    }
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    updating.value = false;
  }
}

async function handleTrashApplication() {
  if (!application.value?.id || updating.value) return;
  try {
    await ElMessageBox.confirm(
      'Bu reddedilen başvuru çöp kutusuna taşınacak ve 30 gün boyunca burada saklanacak. Devam edilsin mi?',
      'Çöp kutusuna taşı',
      {
        confirmButtonText: 'Çöp kutusuna taşı',
        cancelButtonText: 'Vazgeç',
        type: 'warning',
        confirmButtonClass: 'el-button--danger'
      }
    );
  } catch {
    return;
  }
  updating.value = true;
  try {
    await moveApplicationToTrash(application.value.id);
    ElMessage.success('Başvuru çöp kutusuna taşındı');
    router.push({ name: 'employer-applications' });
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    updating.value = false;
  }
}

onMounted(load);

const { t } = useLocale();
</script>

<template>
  <div class="page">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 45%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else-if="application">
      <PageHeader>
        <template #title>
          <h1 class="detail-title">
            <img
              v-if="application.candidatePhotoUrl"
              :src="application.candidatePhotoUrl"
              alt="Aday fotoğrafı"
              class="person-avatar person-avatar--detail"
            />
            {{ application.candidateName || application.candidateEmail || 'Aday' }}
            <StatusPill :status="application.status" />
          </h1>
        </template>
        <template #meta>
          <div class="detail-sub">
            <span>{{ application.job?.title }}</span>
            <span>{{ application.cv?.title || 'CV' }}</span>
            <span>Başvuru {{ formatDate(application.appliedAt) }}</span>
          </div>
        </template>
        <template #actions>
          <button
            type="button"
            class="btn btn--accent"
            @click="openMessages"
          >
            Mesaj
          </button>
          <button
            type="button"
            class="btn btn--ghost"
            @click="router.push({ name: 'employer-job-detail', params: { id: application.jobId } })"
          >
            İlan &amp; Başvurular
          </button>
        </template>
      </PageHeader>

      <div class="split">
        <div class="stack-lg">
          <section class="section">
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">01</span> Uyum</h2>
            </div>
            <ScoreMeter
              :score="application.matchScore"
              :components="application.matchComponents"
              tone="olive"
            />
            <div class="stack-sm" style="margin-top: 18px">
              <SkillList :skills="application.matchedSkills ?? []" variant="match" label="Eşleşen" />
              <SkillList :skills="application.missingSkills ?? []" variant="missing" label="Eksik" />
            </div>
          </section>

          <section class="section">
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">02</span> CV özeti</h2>
              <button
                type="button"
                class="btn btn--sm"
                :disabled="downloadingCv"
                @click="downloadApplicantCv"
              >
                {{ downloadingCv ? 'PDF hazırlanıyor…' : 'ATS CV İndir (PDF)' }}
              </button>
            </div>
            <p v-if="application.cv?.summary" class="detail-body">{{ application.cv.summary }}</p>
            <p v-else class="muted">CV özeti yok.</p>
            <div style="margin-top: 16px">
              <SkillList :skills="application.cv?.skills ?? []" label="Yetkinlikler" />
            </div>

            <div v-if="application.cv?.experiences?.length" class="timeline" style="margin-top: 20px">
              <div
                v-for="(item, index) in application.cv.experiences"
                :key="index"
                class="timeline__item"
              >
                <div class="timeline__date">{{ item.startDate || '—' }}<br />{{ item.endDate || 'Devam' }}</div>
                <div>
                  <div class="timeline__role">{{ item.role || 'Rol' }}</div>
                  <div class="timeline__org">{{ item.company || 'Şirket' }}</div>
                  <p v-if="item.description" class="timeline__text">{{ item.description }}</p>
                </div>
              </div>
            </div>

            <div v-if="application.cv?.education?.length" class="timeline" style="margin-top: 20px">
              <div v-for="(item, index) in application.cv.education" :key="index" class="timeline__item">
                <div class="timeline__date">{{ item.startDate || '—' }}<br />{{ item.endDate || '—' }}</div>
                <div>
                  <div class="timeline__role">{{ item.school || 'Okul' }}</div>
                  <div class="timeline__org">{{ [item.degree, item.field].filter(Boolean).join(' · ') || 'Derece' }}</div>
                </div>
              </div>
            </div>

            <div v-if="application.cv?.projects?.length" class="stack-sm" style="margin-top: 20px">
              <div v-for="(project, index) in application.cv.projects" :key="index" class="recent-row">
                <div>
                  <div class="recent-row__title">{{ project.name }}</div>
                  <p v-if="project.description" class="timeline__text">{{ project.description }}</p>
                </div>
                <a
                  v-if="safeProjectUrl(project.url)"
                  :href="safeProjectUrl(project.url)"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-link mono small timeline__link"
                  :aria-label="`${project.name || 'Proje'} bağlantısını aç`"
                  title="Bağlantıyı aç"
                >
                  ↗
                </a>
              </div>
            </div>
          </section>

          <section class="section">
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">03</span> Teknik doğrulama</h2>
            </div>
            <template v-if="technical?.state === 'submitted'">
              <div class="stack-lg">
                <div
                  v-for="attempt in technicalAttempts"
                  :key="attempt.attemptNo"
                >
                  <div class="cluster">
                    <StatusPill :tone="attempt.passed ? 'success' : 'danger'" :label="`Deneme ${attempt.attemptNo}: ${attempt.score}/100`" />
                    <StatusPill :tone="attempt.passed ? 'success' : 'danger'" :label="attempt.passed ? 'Geçti' : 'Geçmedi'" />
                  </div>
                  <div class="stack-sm" style="margin-top: 16px">
                    <div v-for="(question, index) in attempt.questions" :key="question.id" class="recent-row">
                      <div>
                        <div class="recent-row__title">{{ String(index + 1).padStart(2, '0') }} · {{ question.prompt }}</div>
                        <div class="recent-row__meta">
                          Cevap: {{ question.answer || '—' }} · Doğru cevap: {{ question.correctAnswer || '—' }} · {{ question.pointsAwarded }}/{{ question.points }} puan
                        </div>
                      </div>
                      <StatusPill :tone="question.isCorrect ? 'success' : 'danger'" :label="question.isCorrect ? 'Doğru' : 'Yanlış'" />
                    </div>
                  </div>
                </div>

                <div class="recent-row" style="border-top: 2px solid var(--line-strong); padding-top: 14px">
                  <div>
                    <div class="recent-row__title">Toplam Teknik Puan</div>
                    <div class="recent-row__meta">
                      {{
                        technicalAttempts
                          .slice()
                          .reverse()
                          .map((a) => `Deneme ${a.attemptNo}: ${a.score}/100`)
                          .join(' · ')
                      }}
                    </div>
                  </div>
                  <StatusPill
                    :tone="totalTechnicalScore >= 60 ? 'success' : 'danger'"
                    :label="`Toplam: ${totalTechnicalScore}/100`"
                  />
                </div>
              </div>
            </template>
            <p v-else class="muted">Aday henüz teknik testi tamamlamadı.</p>
          </section>

          <section class="section">
            <div class="section__head">
              <h2 class="section__title"><span class="section__index">04</span> İşveren notu</h2>
            </div>
            <div class="stack">
              <label class="field">
                <span class="field__label">Not</span>
                <textarea
                  v-model="note"
                  class="textarea"
                  rows="4"
                  placeholder="Görüşme notu, güçlü/zayıf yönler, takip maddesi..."
                ></textarea>
              </label>
              <div class="field-grid">
                <div class="field">
                  <span class="field__label">Puan</span>
                  <SlidingSelect v-model="rating" :options="ratingSelectOptions" aria-label="Puan" />
                </div>
                <div class="field" style="align-content: end">
                  <span class="field__label">&nbsp;</span>
                  <button type="button" class="btn btn--primary" :disabled="savingMeta" @click="saveMeta">
                    {{ savingMeta ? 'Kaydediliyor…' : 'Notu kaydet' }}
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>

        <aside class="rail">
          <div class="rail-card rail-card--dark">
            <p class="rail-card__label">Durum</p>
            <div class="cluster">
              <StatusPill :status="application.status" />
            </div>
            <dl class="meta-list" style="margin-top: 16px">
              <div class="meta-list__row"><dt>Skor</dt><dd>{{ application.matchScore }}/100</dd></div>
              <div class="meta-list__row"><dt>Puan</dt><dd>{{ application.employerRating ?? '—' }}</dd></div>
              <div class="meta-list__row"><dt>Başvuru</dt><dd>{{ formatDate(application.appliedAt) }}</dd></div>
            </dl>
            <div class="rail-actions">
              <button type="button" class="btn btn--sm btn--primary btn--block" @click="openMessages">Mesaj</button>
              <button
                v-if="application.status === 'rejected'"
                type="button"
                class="btn btn--sm btn--block"
                :disabled="updating"
                @click="setStatus('reviewing')"
              >
                Reddi geri al (İnceleniyor)
              </button>
              <button type="button" class="btn btn--sm btn--success btn--block" :disabled="updating || application.status === 'withdrawn' || application.status === 'shortlisted'" @click="setStatus('shortlisted')">Kısa liste</button>
              <button type="button" class="btn btn--sm btn--warning btn--block" :disabled="updating || application.status === 'withdrawn' || application.status === 'interview'" @click="setStatus('interview')">Mülakat</button>
              <button type="button" class="btn btn--sm btn--danger btn--block" :disabled="updating || application.status === 'withdrawn' || application.status === 'rejected'" @click="setStatus('rejected')">Reddet</button>
              <p v-if="application.status === 'withdrawn'" class="small muted" style="margin: 2px 0 0">
                Aday bu başvuruyu geri çektiği için durum güncellenemez.
              </p>
              <router-link
                v-if="application.status === 'interview'"
                :to="{ name: 'meet', query: { applicationId: application.id } }"
                class="btn btn--sm btn--accent btn--block"
                style="text-align: center"
              >
                Mülakat daveti oluştur
              </router-link>
              <button
                v-if="application.status === 'rejected'"
                type="button"
                class="btn btn--sm btn--danger btn--block"
                :disabled="updating"
                @click="handleTrashApplication"
              >
                Çöp kutusuna taşı
              </button>
              <div
                v-if="application.status === 'rejected' && application.rejectionReason"
                style="
                  margin-top: 8px;
                  padding: 10px 12px;
                  border-radius: var(--radius-control);
                  border: 1px solid color-mix(in srgb, var(--danger, #dc2626) 28%, var(--line));
                  background: color-mix(in srgb, var(--danger, #dc2626) 8%, transparent);
                "
              >
                <span class="field__label" style="margin-bottom: 4px; display: block">Reddetme açıklaması</span>
                <p class="small" style="margin: 0; white-space: pre-line">{{ application.rejectionReason }}</p>
              </div>
            </div>
          </div>

          <div class="rail-card">
            <p class="rail-card__label">{{ t('role.candidate') }}</p>
            <p class="small">{{ application.candidateEmail }}</p>
            <p class="mono small muted" style="margin-top: 8px">{{ application.cv?.headline }}</p>
          </div>

          <div class="rail-card">
            <p class="rail-card__label">Durum geçmişi</p>
            <div v-if="application.history?.length" class="stack-xs">
              <div v-for="entry in application.history" :key="entry.id" class="recent-row" style="padding: 10px 0">
                <div>
                  <div class="mono small">{{ statusLabel(entry.toStatus) }}</div>
                  <div class="rank-row__date">{{ formatDate(entry.changedAt) }}</div>
                </div>
                <StatusPill :status="entry.toStatus" />
              </div>
            </div>
            <p v-else class="muted small">Geçmiş yok.</p>
          </div>
        </aside>
      </div>
    </template>

    <EmptyState
      v-else
      title="Başvuru bulunamadı."
      :text="loadError || 'Aradığınız başvuru silinmiş olabilir veya bu kayda erişim yetkiniz bulunmuyor.'"
    >
      <button type="button" class="btn btn--primary" @click="router.push({ name: 'employer-applications' })">
        Başvurulara dön
      </button>
    </EmptyState>
  </div>
</template>

<style scoped>
.timeline {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}

.timeline__item {
  display: grid;
  grid-template-columns: 116px minmax(0, 1fr);
  gap: 6px 16px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--line);
}

.timeline__item:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.timeline__date {
  font-family: var(--mono);
  font-size: 0.78rem;
  line-height: 1.45;
  color: var(--muted);
  white-space: nowrap;
}

.timeline__role {
  font-size: 0.94rem;
  font-weight: 600;
  color: var(--ink);
  line-height: 1.35;
}

.timeline__org {
  margin-top: 2px;
  font-size: 0.86rem;
  color: var(--ink-2);
}

.timeline__text {
  margin: 6px 0 0;
  font-size: 0.86rem;
  line-height: 1.5;
  color: var(--ink-2);
  white-space: pre-line;
  word-break: break-word;
}

.timeline__link {
  flex-shrink: 0;
  padding: 4px 6px;
  line-height: 1;
}

@media (max-width: 600px) {
  .timeline__item {
    grid-template-columns: 1fr;
  }
}
</style>
