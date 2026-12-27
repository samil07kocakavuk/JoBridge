<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, ref } from 'vue';

defineProps({
  activeKey: { type: String, required: true }
});

/* Interactive state for Tab 1: Akıllı Eşleşme */
const demoJobs = [
  {
    id: 'fs',
    title: 'Full-Stack Engineer',
    meta: 'Midas Tech · Hibrit',
    posted: '2 gün önce',
    rank: '12 başvuru arasında',
    rankStrong: '2. sıradasın',
    score: 9.4,
    tone: 'var(--success)',
    tags: [
      { label: 'Vue 3', missing: false },
      { label: 'TypeScript', missing: false },
      { label: 'Node.js', missing: false },
      { label: 'Redis', missing: true }
    ]
  },
  {
    id: 'be',
    title: 'Backend Node.js Dev',
    meta: 'Picasso AI · Uzaktan',
    posted: '5 gün önce',
    rank: '19 başvuru arasında',
    rankStrong: '4. sıradasın',
    score: 7.8,
    tone: 'var(--warning)',
    tags: [
      { label: 'Node.js', missing: false },
      { label: 'REST API', missing: false },
      { label: 'Docker', missing: true },
      { label: 'Kubernetes', missing: true }
    ]
  },
  {
    id: 'fe',
    title: 'Vue 3 Frontend Staj',
    meta: 'Bulut Core · İstanbul',
    posted: 'Dün',
    rank: 'Henüz ilk başvuranlardan biri ol',
    rankStrong: '',
    score: 8.9,
    tone: 'var(--success)',
    tags: [
      { label: 'Vue 3', missing: false },
      { label: 'CSS Grid', missing: false },
      { label: 'Vite', missing: false }
    ]
  }
];
const selectedJobId = ref('fs');
const savedDemoIds = ref(new Set());
const appliedDemoIds = ref(new Set());
const selectedDemoJob = computed(
  () => demoJobs.find((j) => j.id === selectedJobId.value) ?? demoJobs[0]
);
const gaugeDashOffset = computed(() => {
  const pct = selectedDemoJob.value.score / 10;
  return (100.5 * (1 - pct)).toFixed(1);
});

function toggleDemoSave(id) {
  const next = new Set(savedDemoIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  savedDemoIds.value = next;
}

function toggleDemoApply(id) {
  const next = new Set(appliedDemoIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  appliedDemoIds.value = next;
}

/* Interactive state for Tab 2: Profil & ATS CV */
const cvFiles = [
  { id: 'f1', name: 'Selin_Kaya_CV.pdf', title: 'Frontend & Vue Geliştirici', style: 'Klasik ATS' },
  { id: 'f2', name: 'Staj_Projelerim.pdf', title: 'Full-Stack Staj Adayı', style: 'Modern ATS' }
];
const selectedCvFileId = ref('f1');
const activeCvModule = ref('Deneyim');
const selectedCvFile = computed(
  () => cvFiles.find((f) => f.id === selectedCvFileId.value) ?? cvFiles[0]
);

/* Interactive state for Tab 3: İşveren Havuzu & Meet */
const demoCandidates = [
  { id: 'c1', rank: '#1', name: 'Selin Kaya', score: '9.6/10', note: 'Eksik: Yok', test: 'Teknik Test: 94%' },
  { id: 'c2', rank: '#2', name: 'Mert Aydın', score: '8.9/10', note: 'Eksik: Redis', test: 'Teknik Test: 88%' },
  { id: 'c3', rank: '#3', name: 'Ece Demir', score: '8.4/10', note: 'Eksik: Docker', test: 'Değerlendirmede' }
];
const selectedCandId = ref('c1');
const shortlistedIds = ref(new Set(['c1']));
const meetScheduledIds = ref(new Set(['c1']));
const selectedCand = computed(
  () => demoCandidates.find((c) => c.id === selectedCandId.value) ?? demoCandidates[0]
);

function toggleShortlist(id) {
  const next = new Set(shortlistedIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  shortlistedIds.value = next;
}

function scheduleMeet(id) {
  const next = new Set(meetScheduledIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  meetScheduledIds.value = next;
}

/* Interactive state for Tab 4: JoBot & Akademi */
const demoScope = ref('academy');
const jobotApplied = ref(false);

const { t } = useLocale();
</script>

<template>
  <div class="pmock">
    <div class="pmock__chrome">
      <div class="pmock__dots" aria-hidden="true">
        <span></span><span></span><span></span>
      </div>
      <div class="pmock__url">
        {{
          activeKey === 'matching'
            ? 'jobridge.app/jobs'
            : activeKey === 'cv'
              ? 'jobridge.app/profile'
              : activeKey === 'hiring'
                ? 'jobridge.app/employer/applications'
                : demoScope === 'academy'
                  ? 'jobridge.app/jobs?scope=academy'
                  : 'jobridge.app/jobs'
        }}
      </div>
      <span class="pmock__env">Etkileşimli Önizleme</span>
    </div>

    <div class="pmock__stage">
      <Transition name="pmock-swap" mode="out-in">
        <!-- 1. Akilli Eslesme & Siralama -->
        <div v-if="activeKey === 'matching'" key="matching" class="pmock__body pmock__split">
          <div class="pmock__list">
            <button
              v-for="job in demoJobs"
              :key="job.id"
              type="button"
              class="pmock__job"
              :class="{ 'is-active': selectedJobId === job.id }"
              @click="selectedJobId = job.id"
            >
              <span class="pmock__job-top">
                <strong>{{ job.title }}</strong>
                <span class="pmock__score" :style="{ color: job.tone }">{{ job.score.toFixed(1) }}/10</span>
              </span>
              <span class="pmock__meta">{{ job.meta }}</span>
            </button>
          </div>

          <div class="pmock__detail">
            <Transition name="pmock-swap" mode="out-in">
              <div :key="selectedDemoJob.id" class="pmock__detail-inner">
                <div class="pmock__detail-head">
                  <div>
                    <strong>{{ selectedDemoJob.title }}</strong>
                    <span class="pmock__meta">{{ selectedDemoJob.meta.split(' · ')[0] }} · {{ selectedDemoJob.posted }}</span>
                    <span class="pmock__rank">
                      {{ selectedDemoJob.rank }} <strong v-if="selectedDemoJob.rankStrong">{{ selectedDemoJob.rankStrong }}</strong>
                    </span>
                  </div>
                  <div class="pmock__gauge" :aria-label="t('ui.uyum_skoru_ugsp')">
                    <svg viewBox="0 0 80 48" width="76" height="46" aria-hidden="true">
                      <path
                        d="M 8 42 A 32 32 0 0 1 72 42"
                        fill="none"
                        stroke="var(--line-strong)"
                        stroke-width="7"
                        stroke-linecap="round"
                      />
                      <path
                        class="pmock__gauge-arc"
                        d="M 8 42 A 32 32 0 0 1 72 42"
                        fill="none"
                        :stroke="selectedDemoJob.tone"
                        stroke-width="7"
                        stroke-linecap="round"
                        stroke-dasharray="100.5"
                        :stroke-dashoffset="gaugeDashOffset"
                      />
                    </svg>
                    <span class="pmock__gauge-val" :style="{ color: selectedDemoJob.tone }">
                      {{ selectedDemoJob.score.toFixed(1) }}
                    </span>
                  </div>
                </div>

                <div class="pmock__tags">
                  <span
                    v-for="tag in selectedDemoJob.tags"
                    :key="tag.label"
                    class="pmock__tag"
                    :class="{ 'is-missing': tag.missing }"
                  >
                    {{ tag.label }}
                  </span>
                </div>

                <div class="pmock__actions">
                  <button
                    type="button"
                    class="pmock__btn-primary"
                    :class="{ 'is-done': appliedDemoIds.has(selectedDemoJob.id) }"
                    @click="toggleDemoApply(selectedDemoJob.id)"
                  >
                    {{ appliedDemoIds.has(selectedDemoJob.id) ? '✓ Başvuruldu' : 'Başvur' }}
                  </button>
                  <button
                    type="button"
                    class="pmock__btn-icon"
                    :class="{ 'is-active': savedDemoIds.has(selectedDemoJob.id) }"
                    @click="toggleDemoSave(selectedDemoJob.id)"
                  >
                    {{ savedDemoIds.has(selectedDemoJob.id) ? 'Kaydedildi' : 'Kaydet' }}
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </div>

        <!-- 2. Profil & Arka Plan ATS CV -->
        <div v-else-if="activeKey === 'cv'" key="cv" class="pmock__body pmock__split pmock__split--cv">
          <div class="pmock__panel">
            <div class="pmock__profile-row">
              <span class="pmock__avatar">SK</span>
              <div>
                <strong>Selin Kaya</strong>
                <span class="pmock__meta">{{ selectedCvFile.title }}</span>
              </div>
            </div>

            <div class="pmock__card-mini">
              <span class="pmock__mini-label">PDF CV Seç (Ayrıştır & Doldur)</span>
              <div class="pmock__mini-tabs">
                <button
                  v-for="f in cvFiles"
                  :key="f.id"
                  type="button"
                  class="pmock__mini-btn"
                  :class="{ 'is-active': selectedCvFileId === f.id }"
                  @click="selectedCvFileId = f.id"
                >
                  {{ f.name }}
                </button>
              </div>
            </div>

            <div class="pmock__card-mini">
              <span class="pmock__mini-label">Öne Çıkan Modül</span>
              <div class="pmock__tags">
                <button
                  v-for="mod in ['Deneyim', 'Projeler', 'Sertifikalar', 'Diller']"
                  :key="mod"
                  type="button"
                  class="pmock__tag pmock__tag--btn"
                  :class="{ 'is-selected': activeCvModule === mod }"
                  @click="activeCvModule = mod"
                >
                  {{ mod }}
                </button>
              </div>
            </div>
          </div>

          <div class="pmock__cv-sheet">
            <Transition name="pmock-swap" mode="out-in">
              <div :key="`${selectedCvFile.id}-${activeCvModule}`" class="pmock__cv-inner">
                <div class="pmock__cv-head">
                  <div>
                    <strong>Selin Kaya — {{ activeCvModule }}</strong>
                    <span>{{ selectedCvFile.style }} · Arka planda hazır</span>
                  </div>
                  <span class="pmock__pill-accent">ATS PDF</span>
                </div>
                <div class="pmock__cv-lines" aria-hidden="true">
                  <span class="is-title"></span>
                  <span class="is-full"></span>
                  <span class="is-mid"></span>
                  <span class="is-title"></span>
                  <span class="is-full"></span>
                  <span class="is-short"></span>
                </div>
              </div>
            </Transition>
          </div>
        </div>

        <!-- 3. Isveren Havuzu, Teknik Test & Meet -->
        <div v-else-if="activeKey === 'hiring'" key="hiring" class="pmock__body pmock__stack">
          <button
            v-for="cand in demoCandidates"
            :key="cand.id"
            type="button"
            class="pmock__cand"
            :class="{ 'is-selected': selectedCandId === cand.id }"
            @click="selectedCandId = cand.id"
          >
            <span class="pmock__cand-left">
              <span class="pmock__rank-badge">{{ cand.rank }}</span>
              <span style="text-align: left">
                <strong>{{ cand.name }}</strong>
                <span class="pmock__meta">{{ cand.score }} · {{ cand.test }}</span>
              </span>
            </span>
            <span
              class="pmock__pill-ok"
              :class="{ 'is-muted': !shortlistedIds.has(cand.id) }"
              @click.stop="toggleShortlist(cand.id)"
              @keydown.enter.stop="toggleShortlist(cand.id)"
            >
              {{ shortlistedIds.has(cand.id) ? '✓ Kısa Liste' : '+ Kısa Listeye Al' }}
            </span>
          </button>

          <div class="pmock__meet-card">
            <div>
              <span class="pmock__mini-label">{{ selectedCand.name }} · {{ selectedCand.note }}</span>
              <strong>
                {{
                  meetScheduledIds.has(selectedCand.id)
                    ? 'Google Meet Planlandı · Tek Tıkla Bağlan'
                    : 'Tek tıkla görüşme bağlantısı oluştur'
                }}
              </strong>
            </div>
            <button
              type="button"
              class="pmock__btn-primary"
              :class="{ 'is-done': meetScheduledIds.has(selectedCand.id) }"
              @click="scheduleMeet(selectedCand.id)"
            >
              {{ meetScheduledIds.has(selectedCand.id) ? '✓ Meet Hazır' : 'Meet Planla' }}
            </button>
          </div>
        </div>

        <!-- 4. JoBot AI & Akademi -->
        <div v-else key="academy" class="pmock__body pmock__stack">
          <div class="pmock__scope-row">
            <button
              type="button"
              class="pmock__scope-chip"
              :class="{ 'is-active': demoScope === 'jobs' }"
              @click="demoScope = 'jobs'"
            >
              {{ t('ui.is_ilanlari_18ph') }}
            </button>
            <button
              type="button"
              class="pmock__scope-chip"
              :class="{ 'is-active': demoScope === 'academy' }"
              @click="demoScope = 'academy'"
            >
              Akademi & Araştırma
            </button>
          </div>

          <Transition name="pmock-swap" mode="out-in">
            <div v-if="demoScope === 'academy'" key="scope-academy" class="pmock__cand">
              <div>
                <strong>Yapay Zeka Lab Araştırmacısı</strong>
                <span class="pmock__meta">İTÜ Bilişim Enstitüsü · Doktora / Burslu</span>
              </div>
              <span class="pmock__pill-accent">{{ t('ui.akademi_bt7a') }}</span>
            </div>
            <div v-else key="scope-jobs" class="pmock__cand">
              <div>
                <strong>Senior Backend Engineer</strong>
                <span class="pmock__meta">Midas Tech · Tam zamanlı · Uzaktan</span>
              </div>
              <span class="pmock__pill-ok">9.4/10 Uyum</span>
            </div>
          </Transition>

          <div class="pmock__jobot-box">
            <div class="pmock__jobot-top">
              <span class="pmock__jobot-badge">JoBot AI Asistan</span>
              <button
                type="button"
                class="pmock__btn-primary"
                :class="{ 'is-done': jobotApplied }"
                @click="jobotApplied = !jobotApplied"
              >
                {{ jobotApplied ? '✓ Plan Uygulandı' : 'Planı Uygula' }}
              </button>
            </div>
            <p>
              {{
                jobotApplied
                  ? '✓ İlan yetkinlikleri eklendi ve uyumlu ilk 2 adaya mülakat mesajı gönderildi.'
                  : '“Bu ilan için aranan yetkinlikleri otomatik ekle ve ilk 2 adaya mülakat mesajı hazırla.”'
              }}
            </p>
          </div>
        </div>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.pmock {
  border-radius: var(--radius-lg);
  border: 1px solid var(--line-strong);
  background: var(--bg);
  box-shadow: var(--shadow-md);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.pmock__chrome {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  background: var(--surface);
  border-bottom: 1px solid var(--line);
}

.pmock__dots {
  display: inline-flex;
  gap: 5px;
}

.pmock__dots span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--line-strong);
}

.pmock__url {
  font-family: var(--mono);
  font-size: 0.72rem;
  color: var(--muted);
  padding: 3px 10px;
  border-radius: var(--radius-pill);
  background: var(--surface-2);
  border: 1px solid var(--line);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pmock__env {
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--accent);
  white-space: nowrap;
}

.pmock__stage {
  height: 288px;
  overflow: hidden;
}

.pmock__body {
  height: 100%;
  padding: 14px;
}

.pmock__split {
  display: grid;
  grid-template-columns: 0.92fr 1.08fr;
  gap: 12px;
}

.pmock__split--cv {
  grid-template-columns: 1.06fr 0.94fr;
}

.pmock__stack {
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.pmock__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pmock__job {
  width: 100%;
  text-align: left;
  padding: 10px;
  border-radius: var(--radius-control);
  background: var(--surface);
  border: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 3px;
  cursor: pointer;
  transition: border-color 180ms var(--ease), background-color 180ms var(--ease), box-shadow 180ms var(--ease);
}

@media (hover: hover) {
  .pmock__job:hover:not(.is-active) {
    border-color: var(--line-strong);
    background: var(--surface-2);
  }
}

.pmock__job.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.pmock__job-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
}

.pmock__job-top strong,
.pmock__detail-head strong,
.pmock__cand strong,
.pmock__profile-row strong {
  font-size: 0.8rem;
  color: var(--ink);
  line-height: 1.25;
}

.pmock__meta {
  display: block;
  font-size: 0.71rem;
  color: var(--muted);
}

.pmock__rank {
  display: inline-block;
  margin-top: 5px;
  font-size: 0.7rem;
  color: var(--accent);
}

.pmock__score {
  font-family: var(--mono);
  font-size: 0.7rem;
  font-weight: 700;
  white-space: nowrap;
}

.pmock__detail,
.pmock__panel {
  padding: 12px;
  border-radius: var(--radius-control);
  background: var(--surface);
  border: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
}

.pmock__detail-inner {
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
}

.pmock__detail-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}

.pmock__gauge {
  position: relative;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.pmock__gauge-arc {
  transition: stroke-dashoffset 420ms cubic-bezier(0.22, 1, 0.36, 1), stroke 260ms var(--ease);
}

.pmock__gauge-val {
  position: absolute;
  bottom: 2px;
  font-family: var(--mono);
  font-size: 0.88rem;
  font-weight: 800;
  transition: color 220ms var(--ease);
}

.pmock__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.pmock__tag {
  padding: 3px 8px;
  border-radius: var(--radius-pill);
  background: var(--surface-2);
  border: 1px solid var(--line);
  font-size: 0.7rem;
  font-weight: 600;
  color: var(--ink-2);
  transition: border-color 160ms var(--ease), background-color 160ms var(--ease), color 160ms var(--ease);
}

.pmock__tag--btn {
  cursor: pointer;
}

.pmock__tag--btn.is-selected {
  background: var(--accent-soft);
  border-color: var(--accent);
  color: var(--accent);
}

.pmock__tag.is-missing {
  background: var(--danger-soft);
  border-color: color-mix(in srgb, var(--danger) 45%, transparent);
  color: var(--danger);
}

.pmock__actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.pmock__btn-primary {
  display: inline-flex;
  align-items: center;
  padding: 5px 12px;
  border: 0;
  border-radius: var(--radius-control-sm);
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 0.72rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 180ms var(--ease), transform 120ms var(--ease);
}

@media (hover: hover) {
  .pmock__btn-primary:hover {
    background: var(--accent-hover);
  }
}

.pmock__btn-primary.is-done {
  background: var(--success);
}

.pmock__btn-primary:active {
  transform: scale(0.97);
}

.pmock__btn-icon {
  padding: 5px 10px;
  border-radius: var(--radius-control-sm);
  border: 1px solid var(--line-strong);
  background: var(--surface-2);
  color: var(--ink-2);
  font-size: 0.71rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 180ms var(--ease), background-color 180ms var(--ease), color 180ms var(--ease);
}

.pmock__btn-icon.is-active {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

.pmock__profile-row {
  display: flex;
  align-items: center;
  gap: 9px;
}

.pmock__avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 0.76rem;
  font-weight: 700;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.pmock__card-mini {
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  border: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pmock__mini-label {
  font-size: 0.68rem;
  font-weight: 600;
  color: var(--muted);
}

.pmock__mini-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.pmock__mini-btn {
  padding: 3px 8px;
  border-radius: 7px;
  border: 1px solid var(--line);
  background: var(--surface);
  color: var(--ink-2);
  font-size: 0.69rem;
  font-weight: 600;
  cursor: pointer;
  transition: border-color 160ms var(--ease), background-color 160ms var(--ease), color 160ms var(--ease);
}

.pmock__mini-btn.is-active {
  border-color: var(--accent);
  color: var(--accent);
  background: var(--accent-soft);
}

.pmock__cv-sheet {
  padding: 12px;
  border-radius: var(--radius-control);
  background: var(--surface);
  border: 1px solid var(--line-strong);
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
}

.pmock__cv-inner {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pmock__cv-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--line);
}

.pmock__cv-head strong {
  display: block;
  font-size: 0.8rem;
  color: var(--ink);
}

.pmock__cv-head span {
  font-size: 0.69rem;
  color: var(--muted);
}

.pmock__cv-lines {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pmock__cv-lines span {
  height: 7px;
  border-radius: 4px;
  background: var(--surface-2);
}

.pmock__cv-lines span.is-title {
  width: 48%;
  height: 8px;
  background: var(--accent-soft);
}

.pmock__cv-lines span.is-full { width: 100%; }
.pmock__cv-lines span.is-mid { width: 78%; }
.pmock__cv-lines span.is-short { width: 58%; }

.pmock__cand {
  width: 100%;
  padding: 8px 12px;
  border-radius: var(--radius-control);
  background: var(--surface);
  border: 1px solid var(--line);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  transition: border-color 180ms var(--ease), background-color 180ms var(--ease);
}

.pmock__cand.is-selected {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.pmock__cand-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pmock__rank-badge {
  font-family: var(--mono);
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--accent);
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  background: var(--accent-soft);
}

.pmock__pill-ok,
.pmock__pill-accent {
  padding: 3px 9px;
  border-radius: var(--radius-pill);
  font-size: 0.69rem;
  font-weight: 600;
  white-space: nowrap;
  transition: background-color 160ms var(--ease), color 160ms var(--ease);
}

.pmock__pill-ok {
  background: var(--success-soft);
  color: var(--success);
}

.pmock__pill-ok.is-muted {
  background: var(--surface-2);
  color: var(--ink-2);
}

.pmock__pill-accent {
  background: var(--accent-soft);
  color: var(--accent);
}

.pmock__meet-card {
  margin-top: auto;
  padding: 10px 12px;
  border-radius: var(--radius-control);
  background: var(--surface);
  border: 1px solid var(--accent-border);
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
}

.pmock__meet-card strong {
  display: block;
  margin-top: 2px;
  font-size: 0.76rem;
  color: var(--ink);
}

.pmock__scope-row {
  display: inline-flex;
  gap: 6px;
}

.pmock__scope-chip {
  padding: 5px 11px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--line);
  background: var(--surface);
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--muted);
  cursor: pointer;
  transition: background-color 180ms var(--ease), border-color 180ms var(--ease), color 180ms var(--ease);
}

.pmock__scope-chip.is-active {
  background: var(--accent);
  border-color: var(--accent);
  color: #ffffff;
}

.pmock__jobot-box {
  margin-top: auto;
  padding: 12px;
  border-radius: var(--radius-control);
  background: var(--surface);
  border: 1px solid var(--accent-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.pmock__jobot-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pmock__jobot-badge {
  padding: 2px 8px;
  border-radius: var(--radius-pill);
  background: var(--accent);
  color: #ffffff;
  font-size: 0.68rem;
  font-weight: 700;
}

.pmock__jobot-box p {
  font-size: 0.77rem;
  color: var(--ink);
  line-height: 1.45;
}

.pmock-swap-enter-active {
  transition: opacity 200ms var(--ease), transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
}

.pmock-swap-leave-active {
  transition: opacity 130ms var(--ease), transform 140ms var(--ease);
}

.pmock-swap-enter-from {
  opacity: 0;
  transform: translateY(6px);
}

.pmock-swap-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

@media (max-width: 720px) {
  .pmock__stage {
    height: auto;
    min-height: 280px;
  }

  .pmock__split,
  .pmock__split--cv {
    grid-template-columns: 1fr;
  }
}
</style>
