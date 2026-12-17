<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { aiAssistant, aiCancelPlan, aiExecutePlan, aiUpdatePlan, createJob } from '../api';
import { useAuthStore } from '../stores/auth';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();

const open = ref(false);
const input = ref('');
const sending = ref(false);
const confirming = ref('');
const publishing = ref(false);
const scrollBox = ref(null);
const assistantTitle = computed(() => 'JoBot');
const assistantRoleLabel = computed(() =>
  auth.isEmployer ? 'İşveren Asistanı' : auth.isCandidate ? 'Kariyer Asistanı' : 'Asistan'
);
const greeting = () => auth.isEmployer
  ? 'Merhaba, ben JoBot. İlan açabilir, başvuruları AI ile sıralayabilir, Meet mülakatı planlayabilir veya size ilan metni yazabilirim.'
  : 'Merhaba, ben JoBot. CV’nize uygun işleri bulabilir, CV’nizi düzenleyebilir veya mesajınızı daha profesyonel yazabilirim.';
const messages = ref([{ role: 'assistant', text: greeting() }]);

const context = computed(() => {
  const jobId =
    ['job-detail', 'job-applicants', 'job-gap', 'job-edit'].includes(route.name) ? route.params.id :
    route.name === 'applicant-detail' ? route.params.jobId :
    null;
  const cvId = ['cv-detail', 'cv-edit'].includes(route.name) ? route.params.id : null;
  return {
    route: route.fullPath,
    jobId: jobId || null,
    cvId: cvId || null,
    applicationId: route.params.applicationId || null,
    conversationId: typeof route.query.conversationId === 'string' ? route.query.conversationId : null
  };
});

const contextLabel = computed(() => {
  if (context.value.jobId) return 'İlan bağlamı açık';
  if (context.value.cvId) return 'CV bağlamı açık';
  if (context.value.conversationId) return 'Konuşma bağlamı açık';
  return assistantRoleLabel.value;
});

watch(
  () => auth.user?.role,
  () => {
    messages.value = [{ role: 'assistant', text: greeting() }];
  }
);

const quickPrompts = computed(() => {
  if (auth.isEmployer) {
    return [
      context.value.jobId ? 'Bu ilandaki en uygun 5 adayı göster' : 'İstanbul’da Node.js backend ilanı aç',
      context.value.jobId ? 'Yarın 14:00 için Meet mülakatı planla' : 'Yeni bir ilan aç',
      'Bana ilan metni yaz'
    ];
  }
  return [
    'Bana uygun Node.js işlerini bul',
    'CV’mi daha teknik ve kısa yap',
    'Şu mesajı düzelt: selam mülakata gelir misin?'
  ];
});

function toLocalDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (number) => String(number).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

async function scrollToEnd() {
  await nextTick();
  if (scrollBox.value) scrollBox.value.scrollTop = scrollBox.value.scrollHeight;
}

async function send(text = input.value) {
  const message = String(text ?? '').trim();
  if (!message || sending.value) return;
  const history = messages.value
    .slice(-10)
    .map((item) => ({ role: item.role, text: item.text }));
  input.value = '';
  messages.value.push({ role: 'user', text: message });
  sending.value = true;
  await scrollToEnd();
  try {
    const result = await aiAssistant(message, context.value, history);
    const plan = result.plan
      ? {
          ...result.plan,
          steps: result.plan.steps.map((step) => ({
            ...step,
            selected: true,
            startLocal: toLocalDateTime(step.args?.startAt),
            endLocal: toLocalDateTime(step.args?.endAt)
          }))
        }
      : undefined;
    messages.value.push({
      role: 'assistant',
      text: result.reply,
      data: result.data,
      plan
    });
  } catch (error) {
    messages.value.push({ role: 'assistant', text: error.message });
  } finally {
    sending.value = false;
    await scrollToEnd();
  }
}

function updateDraftSkills(draft, event) {
  draft.skills = String(event.target.value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

async function publishDraft(message) {
  if (publishing.value) return;
  publishing.value = true;
  try {
    const draft = message.data.draft;
    const job = await createJob({
      ...draft,
      skills: draft.skills ?? [],
      status: draft.status || 'open'
    });
    message.data = { type: 'created_job', job };
    message.text = `İlan oluşturuldu: ${job.title}.`;
    await router.push({ name: 'job-detail', params: { id: job.id } });
    ElMessage.success('İlan yayınlandı');
  } catch (error) {
    messages.value.push({ role: 'assistant', text: error.message });
  } finally {
    publishing.value = false;
  }
}

async function executePlan(message) {

  if (!message.plan?.id || confirming.value) return;
  const stepIndexes = message.plan.steps
    .map((step, index) => (step.selected === false ? null : index))
    .filter((index) => index !== null);
  if (!stepIndexes.length) {
    ElMessage.warning('En az bir işlem seç');
    return;
  }
  confirming.value = 'plan';
  try {
    const steps = message.plan.steps.map((step) => {
      const args = { ...step.args };
      if (step.tool === 'schedule_interview') {
        if (step.startLocal) args.startAt = new Date(step.startLocal).toISOString();
        if (step.endLocal) args.endAt = new Date(step.endLocal).toISOString();
      }
      return { tool: step.tool, args, label: step.label };
    });
    await aiUpdatePlan(message.plan.id, steps);
    const result = await aiExecutePlan(message.plan.id, stepIndexes);
    message.plan = null;
    messages.value.push({
      role: 'assistant',
      text: result.reply,
      data: result.data
    });
    const results = result.data?.results ?? [];
    const failed = results.some((item) => !item.ok);
    const warned = results.some((item) => item.ok && item.result?.warning);
    ElMessage[failed || warned ? 'warning' : 'success'](
      failed ? 'Plan kısmen uygulandı' : warned ? 'Plan uyarıyla uygulandı' : 'Plan uygulandı'
    );
  } catch (error) {
    messages.value.push({ role: 'assistant', text: error.message });
  } finally {
    confirming.value = '';
    await scrollToEnd();
  }
}

async function cancelPlan(message) {
  if (!message.plan?.id || confirming.value) return;
  confirming.value = 'cancel';
  try {
    await aiCancelPlan(message.plan.id);
    message.plan = null;
    ElMessage.info('Plan iptal edildi');
  } catch (error) {
    messages.value.push({ role: 'assistant', text: error.message });
  } finally {
    confirming.value = '';
    await scrollToEnd();
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success('Kopyalandı');
  } catch {
    ElMessage.info(text);
  }
}

function applyCv(data) {
  window.dispatchEvent(new CustomEvent('assistant:apply-cv', { detail: data.suggestions }));
  if (route.name !== 'cv-edit') {
    ElMessage.info('CV düzenleme ekranında uygulanabilir');
  }
}

function openAssistant() {
  open.value = true;
  scrollToEnd();
}

watch(open, (value) => {
  if (value) scrollToEnd();
});
</script>

<template>
  <div class="assistant">
    <button
      v-if="!open"
      type="button"
      class="assistant__fab"
      aria-label="JoBot'u aç"
      @click="openAssistant"
    >
      <span class="assistant__fab-icon" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
          <rect x="4" y="8" width="16" height="11" rx="3.5" />
          <path d="M12 8V5" />
          <circle cx="12" cy="4" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="9" cy="13" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="15" cy="13" r="1.25" fill="currentColor" stroke="none" />
          <path d="M9.5 16.2h5" />
          <path d="M2.5 12v3M21.5 12v3" />
        </svg>
      </span>
      <span class="assistant__fab-label">JoBot</span>
    </button>

    <section v-else class="assistant__panel" aria-label="JoBot">
      <header class="assistant__head">
        <div>
          <p class="mono small muted">{{ assistantTitle }}</p>
          <strong>{{ contextLabel }}</strong>
        </div>
        <button type="button" class="assistant__close" aria-label="Kapat" @click="open = false">×</button>
      </header>

      <div ref="scrollBox" class="assistant__messages">
        <div v-for="(message, index) in messages" :key="index" class="assistant__message" :class="`is-${message.role}`">
          <p>{{ message.text }}</p>

          <div v-if="message.data?.type === 'applicants'" class="assistant__list">
            <router-link
              v-for="candidate in message.data.candidates"
              :key="candidate.applicationId"
              :to="{ name: 'applicant-detail', params: { jobId: message.data.jobId, applicationId: candidate.applicationId } }"
              class="assistant__row"
              @click="open = false"
            >
              <span>{{ candidate.candidateName || candidate.candidateEmail }}</span>
              <span class="mono small">{{ candidate.matchScore }}/100</span>
              <small>{{ candidate.reason }}</small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'jobs'" class="assistant__list">
            <router-link
              v-for="job in message.data.jobs"
              :key="job.id"
              :to="{ name: 'job-detail', params: { id: job.id } }"
              class="assistant__row"
              @click="open = false"
            >
              <span>{{ job.title }}</span>
              <span class="mono small">{{ job.match?.score ?? '—' }}/100</span>
              <small>{{ job.company }} · {{ job.reason }}</small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'applications'" class="assistant__list">
            <router-link
              v-for="application in message.data.applications"
              :key="application.applicationId"
              :to="{ name: 'job-detail', params: { id: application.jobId } }"
              class="assistant__row"
              @click="open = false"
            >
              <span>{{ application.jobTitle || 'İlan' }}</span>
              <span class="mono small">{{ application.status }}</span>
              <small>{{ application.company }}<template v-if="application.interview?.startAt"> · {{ application.interview.startAt.slice(0, 10) }}</template></small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'cv'" class="assistant__list">
            <p v-if="message.data.suggestions?.headline"><strong>Başlık:</strong> {{ message.data.suggestions.headline }}</p>
            <p v-if="message.data.suggestions?.summary"><strong>Özet:</strong> {{ message.data.suggestions.summary }}</p>
            <p v-if="message.data.suggestions?.skills?.length">
              <strong>Yetkinlikler:</strong> {{ message.data.suggestions.skills.join(', ') }}
            </p>
            <button type="button" class="btn btn--sm btn--accent" @click="applyCv(message.data)">
              CV formuna uygula
            </button>
          </div>

          <div v-if="message.data?.type === 'message'" class="assistant__list">
            <p class="assistant__rewrite">{{ message.data.text }}</p>
            <button type="button" class="btn btn--sm btn--ghost" @click="copyText(message.data.text)">Kopyala</button>
          </div>

          <div v-if="message.data?.type === 'job_draft'" class="assistant__form">
            <label>
              <span>Başlık</span>
              <input v-model="message.data.draft.title" class="input" />
            </label>
            <label>
              <span>Şirket</span>
              <input v-model="message.data.draft.company" class="input" />
            </label>
            <div class="assistant__form-grid">
              <label>
                <span>Şehir</span>
                <input v-model="message.data.draft.city" class="input" />
              </label>
              <label>
                <span>Maaş</span>
                <input v-model="message.data.draft.salary" class="input" />
              </label>
            </div>
            <label>
              <span>Çalışma tipi</span>
              <input v-model="message.data.draft.employmentType" class="input" />
            </label>
            <label>
              <span>Yetkinlikler (virgülle)</span>
              <input
                :value="(message.data.draft.skills || []).join(', ')"
                class="input"
                @input="updateDraftSkills(message.data.draft, $event)"
              />
            </label>
            <label>
              <span>Açıklama</span>
              <textarea v-model="message.data.draft.description" class="textarea" rows="4"></textarea>
            </label>
            <button type="button" class="btn btn--sm btn--accent" :disabled="publishing" @click="publishDraft(message)">
              {{ publishing ? 'Yayınlanıyor…' : 'İlanı yayınla' }}
            </button>
          </div>

          <div v-if="message.data?.type === 'created_job'" class="assistant__list">
            <router-link :to="{ name: 'job-detail', params: { id: message.data.job.id } }" class="text-link" @click="open = false">
              {{ message.data.job.title }} · ilanı aç →
            </router-link>
          </div>

          <div v-if="message.data?.type === 'interview'" class="assistant__list">
            <a v-if="message.data.interview?.meetLink" :href="message.data.interview.meetLink" target="_blank" rel="noreferrer" class="text-link">
              Meet’e katıl →
            </a>
          </div>

          <div v-if="message.data?.type === 'plan_result'" class="assistant__list">
            <div v-for="(item, resultIndex) in message.data.results" :key="resultIndex" class="assistant__row">
              <span>{{ item.step.label }}</span>
              <small v-if="item.ok">
                Tamamlandı
                <a
                  v-if="item.result?.interview?.meetLink"
                  :href="item.result.interview.meetLink"
                  target="_blank"
                  rel="noreferrer"
                  class="text-link"
                >
                  Meet’e katıl →
                </a>
                <router-link
                  v-if="item.result?.job?.id"
                  :to="{ name: 'job-detail', params: { id: item.result.job.id } }"
                  class="text-link"
                  @click="open = false"
                >
                  İlanı aç →
                </router-link>
              </small>
              <small v-else class="assistant__error">{{ item.error?.message }}</small>
              <small v-if="item.result?.warning" class="assistant__error">{{ item.result.warning }}</small>
              <small v-if="item.result?.oauthUrl">
                <a :href="item.result.oauthUrl" class="text-link">Google Meet’i bağla →</a>
              </small>
            </div>
          </div>

          <div v-if="message.plan?.steps?.length" class="assistant__actions">
            <p class="small muted">Onay bekleyen işlemler</p>
            <ol class="assistant__plan">
              <li v-for="(step, stepIndex) in message.plan.steps" :key="stepIndex">
                <label class="assistant__step">
                  <input v-model="step.selected" type="checkbox" />
                  <span>{{ step.label }}</span>
                </label>
                <textarea
                  v-if="step.tool === 'send_application_message'"
                  v-model="step.args.body"
                  class="input assistant__plan-input"
                  rows="2"
                  aria-label="Mesaj metni"
                ></textarea>
                <div v-if="step.tool === 'schedule_interview'" class="assistant__plan-times">
                  <label>
                    <span>Başlangıç</span>
                    <input v-model="step.startLocal" type="datetime-local" class="input" />
                  </label>
                  <label>
                    <span>Bitiş</span>
                    <input v-model="step.endLocal" type="datetime-local" class="input" />
                  </label>
                </div>
              </li>
            </ol>
            <div class="assistant__actions">
              <button
                type="button"
                class="btn btn--sm btn--accent"
                :disabled="Boolean(confirming)"
                @click="executePlan(message)"
              >
                {{ confirming === 'plan' ? 'Uygulanıyor…' : 'Onayla ve uygula' }}
              </button>
              <button
                type="button"
                class="btn btn--sm btn--ghost"
                :disabled="Boolean(confirming)"
                @click="cancelPlan(message)"
              >
                Vazgeç
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="assistant__quick">
        <button v-for="prompt in quickPrompts" :key="prompt" type="button" @click="send(prompt)">
          {{ prompt }}
        </button>
      </div>

      <form class="assistant__compose" @submit.prevent="send()">
        <input v-model="input" class="input" placeholder="Bir şey yaz…" :disabled="sending" />
        <button type="submit" class="btn btn--accent" :disabled="sending || !input.trim()">Gönder</button>
      </form>
    </section>
  </div>
</template>
