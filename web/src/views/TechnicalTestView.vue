<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  getApplication,
  getTechnicalTest,
  startTechnicalTest,
  submitTechnicalTest
} from '../api';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import EmptyState from '../components/EmptyState.vue';
import PageHeader from '../components/PageHeader.vue';
import ScoreMeter from '../components/ScoreMeter.vue';
import StatusPill from '../components/StatusPill.vue';

const route = useRoute();
const router = useRouter();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();
const application = ref(null);
const testState = ref('loading');
const loadError = ref('');
const test = ref(null);
const questions = ref([]);
const attempts = ref(0);
const maxAttempts = ref(2);
const answers = reactive({});
const starting = ref(false);
const submitting = ref(false);
const remaining = ref(0);
let timer = null;

const remainingLabel = computed(() => {
  const seconds = Math.max(0, remaining.value);
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
});

const answeredCount = computed(
  () => questions.value.filter((question) => (answers[question.id] ?? '').trim() !== '').length
);

const OPTION_KEYS = ['A', 'B', 'C', 'D'];

function optionKey(option, idx) {
  const match = String(option ?? '').trim().match(/^([A-Da-d])[).:-]\s/);
  if (match) return match[1].toUpperCase();
  return OPTION_KEYS[idx] ?? String(idx + 1);
}

function normalizeAnswer(question) {
  const raw = String(answers[question.id] ?? '');
  return question.kind === 'single' ? raw.trim().toUpperCase() : raw;
}

function clearTimer() {
  if (timer) {
    window.clearInterval(timer);
    timer = null;
  }
}

function applyResult(result) {
  testState.value = result.state;
  test.value = result.test ?? null;
  questions.value = result.questions ?? [];
  attempts.value = result.attempts ?? attempts.value;
  maxAttempts.value = result.maxAttempts ?? 2;
  if (result.test?.attemptNo) attempts.value = Math.max(attempts.value, Number(result.test.attemptNo));

  for (const question of questions.value) {
    if (answers[question.id] === undefined) answers[question.id] = '';
  }

  if (result.state === 'in_progress' && result.test?.expiresAt) {
    tick();
    if (!timer && testState.value === 'in_progress' && remaining.value > 0) {
      timer = window.setInterval(tick, 1000);
    }
  } else {
    clearTimer();
  }
}

function tick() {
  if (!test.value?.expiresAt) return;
  remaining.value = Math.max(0, Math.floor((new Date(test.value.expiresAt).getTime() - Date.now()) / 1000));
  if (remaining.value === 0 && testState.value === 'in_progress' && !submitting.value) {
    clearTimer();
    void submit(true);
  }
}

async function load() {
  testState.value = 'loading';
  loadError.value = '';
  try {
    const [applicationData, testData] = await Promise.all([
      getApplication(route.params.id),
      getTechnicalTest(route.params.id)
    ]);
    application.value = applicationData;
    applyResult(testData);
  } catch (error) {
    testState.value = 'error';
    loadError.value = error?.message || 'Teknik test bulunamadı veya erişim iznin yok.';
    ElMessage.error(loadError.value);
  }
}

async function start() {
  if (starting.value || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('Teknik testi başlatmak'))) return;
  if (attempts.value >= 1) {
    try {
      await ElMessageBox.confirm(
        `${attempts.value}. test sonucunuz silinecektir ve yalnızca ${attempts.value + 1}. testiniz geçerli sayılacaktır. Devam etmek istiyor musunuz?`,
        'Yeni teste başla',
        {
          confirmButtonText: 'Evet, yeni testi başlat',
          cancelButtonText: 'Vazgeç',
          type: 'warning'
        }
      );
    } catch {
      return;
    }
  }
  starting.value = true;
  try {
    applyResult(await startTechnicalTest(route.params.id));
    ElMessage.success('Test başladı');
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    starting.value = false;
  }
}

async function submit(auto = false) {
  if (submitting.value || (!auto && verifyPromptOpen.value)) return;
  if (!auto) {
    if (!(await ensureVerifiedEmail('Teknik testi göndermek'))) return;
    try {
      await ElMessageBox.confirm(
        'Cevapların kaydedilecek ve bu deneme tamamlanacak. Devam etmek istiyor musun?',
        'Testi gönder',
        {
          confirmButtonText: 'Evet, gönder',
          cancelButtonText: 'Vazgeç',
          type: 'warning'
        }
      );
    } catch {
      return;
    }
  } else {
    clearTimer();
  }

  submitting.value = true;
  try {
    const result = await submitTechnicalTest(
      route.params.id,
      questions.value.map((question) => ({
        questionId: question.id,
        answer: normalizeAnswer(question)
      }))
    );
    clearTimer();
    applyResult(await getTechnicalTest(route.params.id));
    ElMessage.success(`Test gönderildi: ${result.score}/100`);
  } catch (error) {
    if (error?.code === 'TEST_EXPIRED' || error?.code === 'TEST_NOT_FOUND' || error?.status === 400) {
      clearTimer();
      testState.value = 'expired';
      try {
        applyResult(await getTechnicalTest(route.params.id));
      } catch {
        // Keep expired state even if refresh fails.
      }
      ElMessage.warning(error?.message || 'Test süresi doldu.');
    } else if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error?.message || 'Test gönderilemedi.');
    }
  } finally {
    submitting.value = false;
  }
}

onMounted(load);
onBeforeUnmount(clearTimer);

const { t } = useLocale();
</script>

<template>
  <div class="page page--form">
    <PageHeader
      title="Teknik test"
      lead="İlandaki yetkinliklere göre hazırlanmış kısa test. Cevaplar kaydedilir, puan işveren karnesine yansır."
    >
      <template #actions>
        <button type="button" class="btn btn--ghost" @click="router.push({ name: 'applications' })">
          {{ t('nav.applications') }}
        </button>
      </template>
    </PageHeader>

    <div v-if="testState !== 'error'" class="test-meta-line">
      <span>{{ application?.job?.title || 'Başvuru' }}</span>
      <span v-if="application?.job?.company">{{ application.job.company }}</span>
      <span>Deneme {{ attempts }}/{{ maxAttempts }}</span>
      <span v-if="testState === 'in_progress'" class="test-timer">{{ remainingLabel }}</span>
    </div>

    <div v-if="testState === 'loading'" class="stack-sm">
      <div class="skeleton skeleton--line" style="width: 100%"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="testState === 'error'"
      title="Teknik test bulunamadı"
      :text="loadError || 'Bu başvuru için aktif bir teknik test bulunamadı veya erişim iznin yok.'"
    >
      <router-link to="/applications" class="btn btn--primary">Başvurulara dön</router-link>
    </EmptyState>

    <div v-else-if="testState === 'not_started'" class="empty">
      <p class="empty__index">TEST</p>
      <h2>Hazır mısın?</h2>
      <p>
        {{ maxAttempts }} deneme hakkın var. Test yaklaşık 20 dakika sürer; süre bitince
        cevaplar otomatik gönderilir. Yeni bir deneme başlatırsan önceki test sonucun silinir ve
        yalnızca son denemen geçerli sayılır.
      </p>
      <div class="empty__actions">
        <button type="button" class="btn btn--accent" :disabled="starting" @click="start">
          {{ starting ? 'Başlıyor…' : 'Testi başlat' }}
        </button>
      </div>
    </div>

    <div v-else-if="testState === 'expired'" class="empty">
      <p class="empty__index">SÜRE</p>
      <h2>Test süresi doldu.</h2>
      <p>Yeni bir deneme başlatabilirsin. Kalan deneme: {{ Math.max(0, maxAttempts - attempts) }}.</p>
      <div class="empty__actions">
        <button
          type="button"
          class="btn btn--accent"
          :disabled="starting || attempts >= maxAttempts"
          @click="start"
        >
          {{ starting ? 'Başlıyor…' : 'Yeniden başlat' }}
        </button>
      </div>
    </div>

    <div v-else-if="testState === 'submitted'" class="test-result">
      <div class="test-result__score">
        <ScoreMeter :score="test?.score ?? 0" :tone="test?.passed ? 'olive' : 'accent'" />
        <StatusPill :tone="test?.passed ? 'success' : 'danger'" :label="test?.passed ? 'Geçti' : 'Geçmedi'" />
      </div>
      <div class="stack">
        <p class="lede">
          Test tamamlandı. Puanın işveren aday karnesinde “doğrulanmış teknik skor” olarak görünür.
        </p>
        <div class="cluster">
          <span class="pill pill--muted">Deneme {{ test?.attemptNo }}/{{ maxAttempts }}</span>
          <button
            v-if="attempts < maxAttempts"
            type="button"
            class="btn btn--ghost"
            :disabled="starting"
            @click="start"
          >
            Tekrar dene
          </button>
          <router-link to="/applications" class="btn btn--primary">Başvurulara dön</router-link>
        </div>
      </div>
    </div>

    <div v-else-if="testState === 'in_progress'" class="stack-lg">
      <div class="test-progress">
        <span>{{ answeredCount }}/{{ questions.length }} cevap</span>
        <span>Kalan süre: {{ remainingLabel }}</span>
      </div>

      <article v-for="(question, index) in questions" :key="question.id" class="test-question panel">
        <div class="panel__head">
          <span class="mono small muted">{{ String(index + 1).padStart(2, '0') }} / {{ question.skill || 'genel' }}</span>
          <span class="mono small muted">{{ question.points }} puan</span>
        </div>
        <div class="panel__body">
          <h3 class="test-question__prompt">{{ question.prompt }}</h3>

          <div v-if="question.kind === 'single'" class="test-options">
            <label
              v-for="(option, optionIdx) in question.options"
              :key="`${question.id}-${optionIdx}`"
              class="test-option"
              :class="{ 'is-selected': answers[question.id] === optionKey(option, optionIdx) }"
            >
              <input
                v-model="answers[question.id]"
                type="radio"
                :name="`q-${question.id}`"
                :value="optionKey(option, optionIdx)"
              />
              <span>{{ option }}</span>
            </label>
          </div>

          <label v-else class="field" style="margin-top: 12px">
            <span class="field__label">Kısa cevap</span>
            <input v-model="answers[question.id]" class="input" placeholder="Cevabını yaz" />
          </label>
        </div>
      </article>

      <div class="form-actions">
        <button type="button" class="btn btn--accent" :disabled="submitting" @click="submit(false)">
          {{ submitting ? 'Gönderiliyor…' : 'Testi gönder' }}
        </button>
      </div>
    </div>
  </div>
</template>
