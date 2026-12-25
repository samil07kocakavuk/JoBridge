<script setup>
import { useLocale } from '../composables/useLocale';
import AcademicSnapshot from '../components/AcademicSnapshot.vue';
import { apiFetch } from '../api/client';
import { downloadAcademicCv } from '../api/academic';
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  applyResearchOpportunity,
  getResearchOpportunity,
  saveResearchOpportunity,
  unsaveResearchOpportunity
} from '../api';
import { useAuthStore } from '../stores/auth';
import { useDateFormat } from '../composables/useDateFormat';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import PageHeader from '../components/PageHeader.vue';
import EmptyState from '../components/EmptyState.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const { formatDate: formatPrefDate } = useDateFormat();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();
const item = ref(null);
const loading = ref(true);
const saving = ref(false);
const applying = ref(false);
const note = ref('');

const isCandidate = computed(() => auth.isCandidate);
const canApply = computed(() => isCandidate.value && item.value?.status === 'open' && !item.value?.applicationStatus);

function formatDate(value) {
  if (!value) return 'Belirtilmedi';
  return formatPrefDate(value);
}

async function load() {
  loading.value = true;
  try {
    item.value = await getResearchOpportunity(route.params.id);
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
}

async function toggleSave() {
  saving.value = true;
  try {
    if (item.value.saved) {
      await unsaveResearchOpportunity(item.value.id);
      item.value.saved = false;
    } else {
      await saveResearchOpportunity(item.value.id);
      item.value.saved = true;
    }
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    saving.value = false;
  }
}

async function apply() {
  if (!item.value?.id || !canApply.value || applying.value || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('Akademik ilana başvurmak'))) return;
  applying.value = true;
  try {
    await applyResearchOpportunity(item.value.id, note.value, revision.value);
    ElMessage.success('Araştırma fırsatına başvurun alındı');
    note.value = '';
    await load();
  } catch (error) {
    if (error.code === 'PREVIEW_CHANGED') await refreshPreview();
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    applying.value = false;
  }
}

const sharedProfile = ref(null);
const revision = ref('');
const match = computed(() => sharedProfile.value?.match);
async function refreshPreview() {
  sharedProfile.value = null;
  if (!isCandidate.value) return;
  try {
    const preview = await apiFetch(`/research/opportunities/${encodeURIComponent(route.params.id)}/preview`);
    sharedProfile.value = preview.snapshot;
    revision.value = preview.revision;
  } catch (error) {
    ElMessage.error(error.message);
  }
}
onMounted(refreshPreview);
onMounted(load);

const { t } = useLocale();
</script>

<template>
  <div class="page page--form">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 65%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <template v-else-if="item">
      <PageHeader>
        <template #title><h1>{{ item.title }}</h1></template>
        <template #meta>
          <div class="detail-sub">
            <span>{{ item.institution.name }}</span>
            <span>{{ item.country }}<template v-if="item.city"> · {{ item.city }}</template></span>
            <span>{{ item.type }}</span>
            <span>{{ item.field }}</span>
          </div>
        </template>
        <template #actions>
          <button type="button" class="btn btn--ghost" @click="router.back()">{{ t('ui.geri_1bhr') }}</button>
          <button
            v-if="isCandidate"
            type="button"
            class="btn"
            :disabled="saving"
            @click="toggleSave"
          >
            {{ item.saved ? 'Kaydedildi' : 'Kaydet' }}
          </button>
        </template>
      </PageHeader>

      <div class="split">
        <div class="stack-lg">
          <section class="panel">
            <div class="panel__head">
              <h2 class="panel__title">Fırsat detayı</h2>
              <div class="cluster">
                <span v-if="item.verified" class="pill pill--success">{{ t('ui.dogrulanmis_1prx') }}</span>
                <span v-else class="pill pill--warning">{{ t('ui.dogrulama_bekliyor_1f31') }}</span>
              </div>
            </div>
            <div class="panel__body stack">
              <p class="detail-body" style="white-space: pre-wrap">{{ item.description }}</p>
              <dl class="meta-list">
                <div class="meta-list__row"><dt>Seviye</dt><dd>{{ item.degreeLevel || '—' }}</dd></div>
                <div class="meta-list__row"><dt>Dil</dt><dd>{{ item.language || '—' }}</dd></div>
                <div class="meta-list__row"><dt>Fon</dt><dd>{{ item.funding || '—' }}</dd></div>
                <div class="meta-list__row"><dt>Son başvuru</dt><dd>{{ formatDate(item.deadline) }}</dd></div>
                <div class="meta-list__row"><dt>Çalışma şekli</dt><dd>{{ item.remote ? 'Uzaktan' : 'İş yerinde' }}</dd></div>
                <div class="meta-list__row"><dt>Kaynak</dt><dd>{{ item.source === 'demo' ? 'Demo kataloğu' : item.source }}</dd></div>
              </dl>
              <a
                v-if="item.officialUrl"
                :href="item.officialUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="text-link"
              >
                Resmi ilanı aç →
              </a>
            </div>
          </section>

          <section v-if="isCandidate" class="panel">
            <div class="panel__head"><h2 class="panel__title">Başvuru</h2></div>
            <div class="panel__body stack">
              <template v-if="item.applicationStatus">
                <p class="muted">Bu fırsata <strong>{{ item.applicationStatus }}</strong> durumunda başvurdun.</p>
              </template>
              <template v-else>
                <section v-if="match" class="stack-sm" aria-label="Uygunluk">
                  <strong>Uygunluk skoru: %{{ match.score }}</strong>
                  <progress :value="match.score" max="100" style="width:100%"></progress>
                  <p>Mesleki %{{ match.professional }} <span v-if="match.academic != null">· Akademik %{{ match.academic }}</span></p>
                  <small v-for="item in match.criteria" :key="item.label">{{ item.label }} — {{ item.met ? 'Eşleşti' : 'Eşleşme bulunamadı' }}</small>
                  <p v-if="match.matchedSkills.length">Eşleşen: {{ match.matchedSkills.join(', ') }}</p>
                  <p v-if="match.missingSkills.length">Eksik: {{ match.missingSkills.join(', ') }}</p>
                </section>
                <router-link to="/profile?panel=academic" class="text-link">Akademik profilini düzenle</router-link>
                <p v-if="!sharedProfile?.degreeLevel || !sharedProfile?.researchInterests">Derece ve araştırma ilgilerini doldur. Yayın zorunlu değil.</p>
                <details v-if="sharedProfile">
                  <summary>Paylaşılacak birleşik CV ve skor</summary>
                  <AcademicSnapshot :profile="sharedProfile" />
                  <button type="button" class="btn btn--ghost" @click="downloadAcademicCv(item.id)">Birleşik CV’yi indir</button>
                </details>
                <label class="field">
                  <span class="field__label">Kısa not / motivation</span>
                  <textarea v-model="note" class="textarea" rows="5" maxlength="2000" placeholder="Neden bu araştırma grubu?"></textarea>
                </label>
                <div class="form-actions" style="justify-content: flex-end">
                  <button type="button" class="btn btn--primary" :disabled="!canApply || applying || !sharedProfile?.degreeLevel || !sharedProfile?.researchInterests" @click="apply">
                    {{ applying ? 'Başvuruluyor…' : 'Bu fırsata başvur' }}
                  </button>
                </div>
              </template>
            </div>
          </section>
        </div>

        <aside class="rail">
          <div class="rail-card">
            <p class="rail-card__label">Kurum</p>
            <h3>{{ item.institution.name }}</h3>
            <p class="muted small" style="margin-top: 6px">{{ item.institution.about || 'Kurum açıklaması yok.' }}</p>
            <a v-if="item.institution.website" :href="item.institution.website" target="_blank" rel="noopener noreferrer" class="text-link small">
              Kurum sitesi →
            </a>
          </div>
          <div v-if="item.lab" class="rail-card">
            <p class="rail-card__label">{{ t('ui.laboratuvar_1kdq') }}</p>
            <h3>{{ item.lab.name }}</h3>
            <p class="muted small" style="margin-top: 6px">{{ item.lab.field || 'Alan belirtilmedi' }}<template v-if="item.lab.piName"> · {{ item.lab.piName }}</template></p>
            <p class="muted small">{{ item.lab.about || 'Laboratuvar açıklaması yok.' }}</p>
          </div>
        </aside>
      </div>
    </template>

    <EmptyState v-else title="Fırsat bulunamadı." text="Bu fırsat kaldırılmış veya süresi dolmuş olabilir." />
  </div>
</template>
