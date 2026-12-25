<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { aiAssistant, aiCancelPlan, aiExecutePlan, aiUpdatePlan, createJob } from '../api';
import { useAuthStore } from '../stores/auth';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();

const open = ref(false);
const closing = ref(false);
let closeTimer = null;
const input = ref('');
const sending = ref(false);
const confirming = ref('');
const publishing = ref(false);
const scrollBox = ref(null);
const panelRef = ref(null);
const contentRef = ref(null);
const fabRef = ref(null);
const fabBrandRef = ref(null);
const headBrandRef = ref(null);
const assistantTitle = computed(() => 'JoBot');
const assistantRoleLabel = computed(() =>
  auth.isEmployer ? 'İşveren Asistanı' : auth.isCandidate ? 'Kariyer Asistanı' : 'Asistan'
);
const greeting = () => auth.isEmployer
  ? 'Merhaba, ben JoBot. İlan açabilir, başvuruları sıralayabilir, Meet mülakatı planlayabilir, mülakatı yeniden planlayabilir veya iptal edebilir, mesajlarınızı ve başvurularınızı özetleyebilirim.'
  : 'Merhaba, ben JoBot. Profilinizi inceleyebilir, ilana göre profil önerisi alabilir, size uygun ilanları ve akademik araştırma fırsatlarını bulabilir, ilanlara başvurabilir, başvuru geri çekebilir, başvurularınızı ve mülakatlarınızı gösterebilirim.';
const messages = ref([{ role: 'assistant', text: greeting() }]);

const context = computed(() => {
  const jobId =
    route.name === 'jobs' && typeof route.query.job === 'string' ? route.query.job :
    ['job-detail', 'job-applicants', 'job-gap', 'job-edit'].includes(route.name) ? route.params.id :
    route.name === 'applicant-detail' ? route.params.jobId :
    null;
  return {
    route: route.fullPath,
    jobId: jobId || null,
    applicationId: route.params.applicationId || null,
    conversationId: typeof route.query.conversationId === 'string' ? route.query.conversationId : null
  };
});

const contextLabel = computed(() => {
  if (context.value.jobId) return 'İlan bağlamı açık';
  if (context.value.conversationId) return 'Konuşma bağlamı açık';
  return assistantRoleLabel.value;
});

watch(
  () => auth.user?.role,
  () => {
    messages.value = [{ role: 'assistant', text: greeting() }];
  }
);

const initialPrompts = computed(() => {
  if (auth.isEmployer) {
    return [
      context.value.jobId ? 'Bu ilandaki en uygun 5 adayı göster' : 'İstanbul’da Node.js backend ilanı aç',
      context.value.jobId ? 'Yarın 14:00 için Meet mülakatı planla' : 'Yeni bir ilan aç',
      'Bana ilan metni yaz',
      'Mesajlarımı göster'
    ];
  }
  return [
    'Profilimi göster',
    'Bana uygun ilanları bul',
    'Başvurularımı özetle',
    'Mülakatlarımı göster',
    'Araştırma fırsatlarını göster'
  ];
});

function suggestionsForMessage(message) {
  if (!message || message === messages.value[0]) return initialPrompts.value;
  if (message.plan) return [];

  const data = message.data;
  const type = data?.type;

  if (type === 'jobs') {
    const count = data.jobs?.length ?? 0;
    if (count <= 1) return ['Bana birkaç ilan daha öner', 'CV’lerimi göster'];
    return ['Daha fazla ilan öner', 'CV’lerimi göster', 'Başvurularımı özetle'];
  }
  if (type === 'applicants') {
    const count = data.candidates?.length ?? 0;
    if (!count) return ['Başka bir ilan seç', 'Aday havuzunu yeniden sırala'];
    return ['En yüksek 3 adayı göster', 'Mülakat planlamak istiyorum', 'Adaylara mesaj metni yaz'];
  }
  if (type === 'applications') {
    return ['Mülakatı olan başvurularımı göster', 'Başvuru durumlarımı özetle'];
  }
  if (type === 'cv') {
    return ['Özetimi daha teknik yap', 'Yetkinliklerimi geliştir', 'Bu CV ile uygun ilanları bul'];
  }
  if (type === 'message') {
    return ['Daha resmi bir tonla yaz', 'Daha kısa hale getir', 'Daha samimi yaz'];
  }
  if (type === 'job_draft') {
    return ['İlan metnini yeniden yaz', 'Yetkinlikleri netleştir'];
  }
  if (type === 'created_job') {
    return ['Bu ilana uygun adayları listele', 'Bir mülakat planla'];
  }
  if (type === 'interview') {
    return context.value.applicationId
      ? ['Mülakatı yeniden planla', 'Mülakatı iptal et', 'Mesajlarımı göster']
      : ['Mesajlarımı göster', 'Mülakatı olan başvuruları göster'];
  }
  if (type === 'plan_result') {
    const failed = (data.results ?? []).some((item) => !item.ok);
    return failed
      ? ['Kalan adımı tekrar dene', 'Planı yeniden oluştur', 'Adaya bilgi mesajı yaz']
      : ['Sonucu özetle', 'Yeni bir plan hazırla'];
  }

  const text = String(message.text ?? '').toLocaleLowerCase('tr-TR');
  if (text.includes('tarih') || text.includes('saat') || text.includes('zaman')) {
    return ['Yarın 14:00', 'Cuma günü 10:00'];
  }
  if (text.includes('ilan')) {
    return auth.isEmployer
      ? ['İlan metnini yaz', 'Yeni ilan aç']
      : ['Bana uygun ilanları göster', 'Bu ilan için CV’mi uyarla'];
  }
  if (text.includes('cv')) return ['CV’lerimi göster', 'CV’imi daha güçlü yap'];
  if (text.includes('mesaj')) return ['Mesajı daha resmi yap', 'Mesajı daha kısa yap'];
  if (text.includes('başvuru')) return ['Başvurularımı özetle', 'Mülakatlarımı göster'];
  if (auth.isEmployer) return ['Bu konuda bana seçenek sun', 'Örnek bir ilan taslağı hazırla'];
  return ['Bana uygun ilanları göster', 'CV’imi daha güçlü yap'];
}

const suggestedPrompts = computed(() => {
  if (sending.value) return [];
  const lastAssistant = [...messages.value].reverse().find((message) => message.role === 'assistant');
  return suggestionsForMessage(lastAssistant);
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
    .map((item) => {
      const refs = item.data?.items?.map(({ id, title, name }) => ({ id, title, name }));
      return { role: item.role, text: `${item.text}${refs ? JSON.stringify(refs) : ''}`.slice(0, 3000) };
    });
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
  if (publishing.value || verifyPromptOpen.value) return;
  if (!(await ensureVerifiedEmail('İlanı yayınlamak'))) return;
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
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      messages.value.push({ role: 'assistant', text: error.message });
    }
  } finally {
    publishing.value = false;
  }
}

async function executePlan(message) {
  if (!message.plan?.id || confirming.value || verifyPromptOpen.value) return;
  const stepIndexes = message.plan.steps
    .map((step, index) => (step.selected === false ? null : index))
    .filter((index) => index !== null);
  if (!stepIndexes.length) {
    ElMessage.warning('En az bir işlem seç');
    return;
  }
  if (!(await ensureVerifiedEmail('Asistan planını uygulamak'))) return;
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
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      messages.value.push({ role: 'assistant', text: error.message });
    }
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

let brandFlyCleanup = null;
let lastFabRect = null;
let lastFabBrandRect = null;

function stopBrandFly() {
  if (!brandFlyCleanup) return;
  brandFlyCleanup();
  brandFlyCleanup = null;
}

async function openAssistant() {
  if (closeTimer) {
    window.clearTimeout(closeTimer);
    closeTimer = null;
  }
  closing.value = false;
  stopBrandFly();
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const fabEl = fabRef.value;
  const fabRect = fabEl?.getBoundingClientRect();
  const sourceEl = fabBrandRef.value;
  const sourceRect = sourceEl?.getBoundingClientRect();
  if (fabRect) lastFabRect = fabRect;
  if (sourceRect) lastFabBrandRect = sourceRect;
  const brandClone = sourceEl ? sourceEl.cloneNode(true) : null;

  open.value = true;
  await nextTick();
  const panel = panelRef.value;
  const content = contentRef.value;
  const targetRect = headBrandRef.value?.getBoundingClientRect();
  const panelRect = panel?.getBoundingClientRect();
  const contentRect = content?.getBoundingClientRect();
  const panelRadius = panel ? getComputedStyle(panel).borderRadius : '16px';
  const contentRadius = content ? getComputedStyle(content).borderRadius : '12px';
  await scrollToEnd();

  if (reduceMotion || !panel) return;

  const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const animations = [];
  const extraNodes = [];

  const panelStartTop = panelRect && fabRect ? Math.max(0, panelRect.height - fabRect.height) : 0;
  const panelStartLeft = panelRect && fabRect ? Math.max(0, panelRect.width - fabRect.width) : 0;
  panel.animate(
    [
      { clipPath: `inset(${panelStartTop}px 0px 0px ${panelStartLeft}px round ${panelRadius})` },
      { clipPath: `inset(0px 0px 0px 0px round ${panelRadius})` }
    ],
    {
      duration: 700,
      easing,
      fill: 'backwards'
    }
  );

  if (content && contentRect) {
    content.animate(
      [
        {
          clipPath: `inset(${contentRect.height}px 0px 0px ${contentRect.width}px round ${contentRadius})`
        },
        { clipPath: `inset(0px 0px 0px 0px round ${contentRadius})` }
      ],
      {
        duration: 700,
        easing,
        fill: 'backwards'
      }
    );
  }

  const cleanup = () => {
    if (brandFlyCleanup !== cleanup) return;
    brandFlyCleanup = null;
    headBrandRef.value?.classList.remove('is-flying-in');
    extraNodes.forEach((node) => node.remove());
    animations.forEach((animation) => {
      if (animation.playState === 'running') animation.cancel();
    });
  };
  brandFlyCleanup = cleanup;

  if (sourceRect && targetRect && brandClone && headBrandRef.value) {
    brandClone.classList.add('assistant__brand-fly');
    brandClone.style.left = `${sourceRect.left}px`;
    brandClone.style.top = `${sourceRect.top}px`;
    brandClone.style.width = `${sourceRect.width}px`;
    brandClone.style.height = `${sourceRect.height}px`;
    document.body.appendChild(brandClone);
    extraNodes.push(brandClone);
    headBrandRef.value.classList.add('is-flying-in');

    const brandAnimation = brandClone.animate(
      [
        { transform: 'translate(0, 0)' },
        {
          transform: `translate(${targetRect.left - sourceRect.left}px, ${targetRect.top - sourceRect.top}px)`
        }
      ],
      {
        duration: 700,
        easing,
        fill: 'forwards'
      }
    );
    animations.push(brandAnimation);
  }

  Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
    if (brandFlyCleanup === cleanup) cleanup();
  });
}

function closeAssistant() {
  if (closing.value) return;
  stopBrandFly();

  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const panel = panelRef.value;
  const content = contentRef.value;

  if (reduceMotion || !panel) {
    open.value = false;
    closing.value = false;
    return;
  }

  closing.value = true;
  const easing = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const panelRect = panel.getBoundingClientRect();
  const contentRect = content?.getBoundingClientRect();
  const panelRadius = getComputedStyle(panel).borderRadius || '16px';
  const contentRadius = content ? getComputedStyle(content).borderRadius : '12px';

  const fabW = lastFabRect?.width ?? 108;
  const fabH = lastFabRect?.height ?? 44;
  const panelEndTop = Math.max(0, panelRect.height - fabH);
  const panelEndLeft = Math.max(0, panelRect.width - fabW);

  const animations = [];
  const extraNodes = [];

  const panelAnim = panel.animate(
    [
      { clipPath: `inset(0px 0px 0px 0px round ${panelRadius})` },
      { clipPath: `inset(${panelEndTop}px 0px 0px ${panelEndLeft}px round ${panelRadius})` }
    ],
    {
      duration: 700,
      easing,
      fill: 'forwards'
    }
  );
  animations.push(panelAnim);

  if (content && contentRect) {
    const contentAnim = content.animate(
      [
        { clipPath: `inset(0px 0px 0px 0px round ${contentRadius})` },
        {
          clipPath: `inset(${contentRect.height}px 0px 0px ${contentRect.width}px round ${contentRadius})`
        }
      ],
      {
        duration: 700,
        easing,
        fill: 'forwards'
      }
    );
    animations.push(contentAnim);
  }

  const headBrand = headBrandRef.value;
  const sourceRect = headBrand?.getBoundingClientRect();
  const targetLeft = lastFabBrandRect?.left ?? panelRect.right - fabW + 16;
  const targetTop = lastFabBrandRect?.top ?? panelRect.bottom - fabH + 10;

  if (headBrand && sourceRect) {
    const brandClone = headBrand.cloneNode(true);
    brandClone.classList.add('assistant__brand-fly');
    brandClone.style.left = `${sourceRect.left}px`;
    brandClone.style.top = `${sourceRect.top}px`;
    brandClone.style.width = `${sourceRect.width}px`;
    brandClone.style.height = `${sourceRect.height}px`;
    document.body.appendChild(brandClone);
    extraNodes.push(brandClone);
    headBrand.classList.add('is-flying-in');

    const brandAnim = brandClone.animate(
      [
        { transform: 'translate(0, 0)' },
        { transform: `translate(${targetLeft - sourceRect.left}px, ${targetTop - sourceRect.top}px)` }
      ],
      {
        duration: 700,
        easing,
        fill: 'forwards'
      }
    );
    animations.push(brandAnim);
  }

  const cleanup = () => {
    if (brandFlyCleanup !== cleanup) return;
    brandFlyCleanup = null;
    headBrand?.classList.remove('is-flying-in');
    extraNodes.forEach((node) => node.remove());
    animations.forEach((a) => {
      if (a.playState === 'running') a.cancel();
    });
  };
  brandFlyCleanup = cleanup;

  Promise.allSettled(animations.map((a) => a.finished)).then(() => {
    if (brandFlyCleanup === cleanup) cleanup();
    open.value = false;
    closing.value = false;
    closeTimer = null;
  });
}

function handleOutsidePointerDown(event) {
  if (!open.value || closing.value || verifyPromptOpen.value) return;
  const panel = panelRef.value;
  const fab = fabRef.value;
  const target = event?.target;
  if (!panel || !target) return;
  if (target.closest?.('.verify-modal')) return;
  if (panel.contains(target) || (fab && fab.contains(target))) return;
  closeAssistant();
}

watch(open, (value) => {
  if (value) scrollToEnd();
});

onMounted(() => {
  document.addEventListener('pointerdown', handleOutsidePointerDown);
});

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleOutsidePointerDown);
  if (closeTimer) window.clearTimeout(closeTimer);
  stopBrandFly();
});
</script>

<template>
  <div class="assistant">
    <button
      v-if="!open"
      ref="fabRef"
      type="button"
      class="assistant__fab"
      aria-label="JoBot'u aç"
      @click="openAssistant"
    >
      <span ref="fabBrandRef" class="assistant__brand assistant__fab-brand">
        <span class="assistant__brand-icon" aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 16C4 11.5817 7.58172 8 12 8C16.4183 8 20 11.5817 20 16" stroke-width="2.2" />
            <circle cx="4" cy="17.5" r="2" fill="currentColor" stroke="none" />
            <circle cx="20" cy="17.5" r="2" fill="currentColor" stroke="none" />
            <rect x="6.5" y="11.2" width="11" height="9" rx="3" />
            <circle cx="9.8" cy="14.8" r="1.15" fill="currentColor" stroke="none" />
            <circle cx="14.2" cy="14.8" r="1.15" fill="currentColor" stroke="none" />
            <path d="M10.2 17.7h3.6" />
          </svg>
        </span>
        <span class="assistant__brand-label">{{ assistantTitle }}</span>
      </span>
    </button>

    <section v-else ref="panelRef" class="assistant__panel" :class="{ 'is-closing': closing }" aria-label="JoBot">
      <header class="assistant__head">
        <div class="assistant__head-left">
          <div ref="headBrandRef" class="assistant__brand assistant__head-brand">
            <span class="assistant__brand-icon" aria-hidden="true">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 16C4 11.5817 7.58172 8 12 8C16.4183 8 20 11.5817 20 16" stroke-width="2.2" />
                <circle cx="4" cy="17.5" r="2" fill="currentColor" stroke="none" />
                <circle cx="20" cy="17.5" r="2" fill="currentColor" stroke="none" />
                <rect x="6.5" y="11.2" width="11" height="9" rx="3" />
                <circle cx="9.8" cy="14.8" r="1.15" fill="currentColor" stroke="none" />
                <circle cx="14.2" cy="14.8" r="1.15" fill="currentColor" stroke="none" />
                <path d="M10.2 17.7h3.6" />
              </svg>
            </span>
            <strong class="assistant__brand-label">{{ assistantTitle }}</strong>
          </div>
          <span class="assistant__head-context">{{ contextLabel }}</span>
        </div>
        <button type="button" class="assistant__close" aria-label="Kapat" @click="closeAssistant">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </header>

      <div ref="contentRef" class="assistant__content">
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

          <div v-if="message.data?.type === 'research'" class="assistant__list">
            <router-link
              v-for="item in message.data.opportunities"
              :key="item.id"
              :to="{ name: 'research-detail', params: { id: item.id } }"
              class="assistant__row"
              @click="open = false"
            >
              <span>{{ item.title }}</span>
              <span class="mono small">{{ item.country }}</span>
              <small>{{ item.institution.name }} · {{ item.type }} · {{ item.deadline ? item.deadline.slice(0, 10) : 'Son tarih yok' }}</small>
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

          <div v-if="message.data?.type === 'cvs'" class="assistant__list">
            <router-link
              v-for="cv in message.data.cvs"
              :key="cv.id"
              :to="{ name: 'cv-detail', params: { id: cv.id } }"
              class="assistant__row"
              @click="open = false"
            >
              <span>{{ cv.title }}</span>
              <span class="mono small">{{ cv.isActive ? 'AKTİF' : 'PASİF' }}</span>
              <small>{{ cv.headline || 'Başlık yok' }}<template v-if="cv.skills?.length"> · {{ cv.skills.slice(0, 4).join(' · ') }}</template></small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'cv_detail'" class="assistant__list">
            <router-link :to="{ name: 'cv-detail', params: { id: message.data.cv.id } }" class="assistant__row" @click="open = false">
              <span>{{ message.data.cv.title }}</span>
              <span class="mono small">{{ message.data.cv.isActive ? 'AKTİF' : 'PASİF' }}</span>
              <small>{{ message.data.cv.headline || 'Başlık yok' }} · {{ message.data.cv.experienceCount }} deneyim · {{ message.data.cv.skills?.length ?? 0 }} yetkinlik</small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'interviews'" class="assistant__list">
            <router-link
              v-for="interview in message.data.interviews"
              :key="interview.id"
              :to="interview.jobId ? { name: 'job-detail', params: { id: interview.jobId } } : { name: 'messages' }"
              class="assistant__row"
              @click="open = false"
            >
              <span>{{ interview.jobTitle || interview.title || 'Mülakat' }}</span>
              <span class="mono small">{{ interview.startAt ? interview.startAt.slice(0, 10) : '—' }}</span>
              <small>{{ interview.company || '—' }} · {{ interview.joinStatus === 'approved' ? 'Katılım onaylı' : interview.joinStatus === 'rejected' ? 'Katılım reddedildi' : 'Katılım onayı bekliyor' }}</small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'job_detail'" class="assistant__list">
            <router-link :to="{ name: 'job-detail', params: { id: message.data.job.id } }" class="assistant__row" @click="open = false">
              <span>{{ message.data.job.title }}</span>
              <span class="mono small">{{ message.data.job.city || 'Uzaktan' }}</span>
              <small>{{ message.data.job.company }} · {{ message.data.job.salary || 'Maaş belirtilmedi' }} · {{ message.data.job.skills?.slice(0, 4).join(' · ') }}</small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'conversations'" class="assistant__list">
            <router-link
              v-for="conversation in message.data.conversations"
              :key="conversation.id"
              :to="{ name: 'messages', query: { conversationId: conversation.id } }"
              class="assistant__row"
              @click="open = false"
            >
              <span>{{ conversation.person || 'Kişi' }}</span>
              <span class="mono small">{{ conversation.unread ? `${conversation.unread} yeni` : '' }}</span>
              <small>{{ conversation.jobTitle || 'İlan' }} · {{ conversation.lastMessage || 'Mesaj yok' }}</small>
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

          <router-link v-if="message.data?.type === 'navigation'" class="text-link" :to="message.data.path">Sayfayı aç</router-link>
          <div v-if="message.data?.type === 'records'" class="assistant__list">
            <p v-if="!message.data.items.length">Kayıt bulunamadı.</p>
            <details v-for="(record, index) in message.data.items" :key="index" :open="message.data.items.length === 1">
              <summary>{{ record.title || record.name || record.headline || `Sonuç ${index + 1}` }}</summary>
              <div v-for="(value, key) in record" :key="key" style="overflow-wrap:anywhere">
                <small v-if="value != null && value !== ''">{{ key }}: {{ value }}</small>
              </div>
            </details>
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
                <router-link
                  v-if="item.result?.cv?.id"
                  :to="{ name: 'cv-detail', params: { id: item.result.cv.id } }"
                  class="text-link"
                  @click="open = false"
                >
                  CV’yi aç →
                </router-link>
                <router-link
                  v-if="item.result?.application?.jobId"
                  :to="{ name: 'job-detail', params: { id: item.result.application.jobId } }"
                  class="text-link"
                  @click="open = false"
                >
                  Başvuruyu aç →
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
                <small v-if="step.tool === 'apply_research'">Akademik profilin ve kayıtlı tüm yayınların ilan sahibiyle paylaşılacak.</small>
                <div v-for="(value, key) in step.args" :key="key" style="overflow-wrap:anywhere">
                  <small>{{ key }}: {{ value }}</small>
                </div>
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
        <div v-if="sending" class="assistant__message is-assistant assistant__thinking" role="status" aria-live="polite">
          <span class="assistant__thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span>
          <span>Düşünüyor…</span>
        </div>
      </div>

      <div v-if="suggestedPrompts.length" class="assistant__quick">
        <button v-for="(prompt, index) in suggestedPrompts" :key="`${index}-${prompt}`" type="button" @click="send(prompt)">
          {{ prompt }}
        </button>
      </div>

      <form class="assistant__compose" @submit.prevent="send()">
        <input v-model="input" class="input" placeholder="Bir şey yaz…" :disabled="sending" />
        <button type="submit" class="btn btn--accent" :disabled="sending || !input.trim()">Gönder</button>
      </form>
      </div>
    </section>
  </div>
</template>
