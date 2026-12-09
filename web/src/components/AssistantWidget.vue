<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { aiAssistant, aiPlanInterview, createJob } from '../api';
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
const assistantTitle = computed(() => (auth.isEmployer ? 'İşveren Asistanı' : auth.isCandidate ? 'Aday Asistanı' : 'Masa Asistanı'));
const greeting = () => auth.isEmployer
  ? 'Merhaba. İlan açabilir, başvuruları AI ile sıralayabilir, Meet mülakatı planlayabilir veya size ilan metni yazabilirim.'
  : 'Merhaba. CV’nize uygun işleri bulabilir, CV’nizi düzenleyebilir veya mesajınızı daha profesyonel yazabilirim.';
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
  return assistantTitle.value;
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

async function scrollToEnd() {
  await nextTick();
  if (scrollBox.value) scrollBox.value.scrollTop = scrollBox.value.scrollHeight;
}

async function send(text = input.value) {
  const message = String(text ?? '').trim();
  if (!message || sending.value) return;
  input.value = '';
  messages.value.push({ role: 'user', text: message });
  sending.value = true;
  await scrollToEnd();
  try {
    const result = await aiAssistant(message, context.value);
    messages.value.push({
      role: 'assistant',
      text: result.reply,
      data: result.data,
      action: result.action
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

async function confirmAction(message) {

  const action = message.action;
  if (!action || confirming.value) return;
  confirming.value = action.type;
  try {
    if (action.type === 'plan_interview') {
      const result = await aiPlanInterview(action.jobId, action.prompt);
      messages.value.push({
        role: 'assistant',
        text: 'Meet mülakatı planlandı.',
        data: { type: 'interview', interview: result.interview }
      });
      message.action = null;
    }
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
      aria-label="Masa asistanını aç"
      @click="openAssistant"
    >
      AI
    </button>

    <section v-else class="assistant__panel" aria-label="Masa asistanı">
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

          <div v-if="message.action" class="assistant__actions">
            <button
              type="button"
              class="btn btn--sm btn--accent"
              :disabled="Boolean(confirming)"
              @click="confirmAction(message)"
            >
              {{ confirming ? 'İşleniyor…' : 'Onayla ve uygula' }}
            </button>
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
