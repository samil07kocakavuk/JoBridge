<script setup>
import AcademicSnapshot from './AcademicSnapshot.vue';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { aiAssistant, aiCancelPlan, aiExecutePlan, aiUpdatePlan, createJob, getProfile, updateProfile, updateProfileSkills } from '../api';
import { useAuthStore } from '../stores/auth';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import { useLocale } from '../composables/useLocale';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { t } = useLocale();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();

const open = ref(false);
const closing = ref(false);
let closeTimer = null;
const input = ref('');
const sending = ref(false);
const confirming = ref('');
const publishing = ref(false);
const applyingProfile = ref(false);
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
  ? 'Selam, ben JoBot! İlan açmana, adayları sıralamana, Meet mülakatı planlamana ve mesajlarını takip etmene yardım edebilirim. Bugün ne yapalım?'
  : 'Selam, ben JoBot! Sana uygun ilanları ve akademik fırsatları bulmana, profilini güçlendirmene, başvurularını ve mülakatlarını takip etmene yardım edebilirim. Nereden başlayalım?';
const messages = ref([{ role: 'assistant', text: greeting() }]);

const context = computed(() => {
  const jobId =
    route.name === 'jobs' && typeof route.query.job === 'string' ? route.query.job :
    ['job-detail', 'employer-job-detail', 'job-gap', 'job-edit'].includes(route.name) ? route.params.id :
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
  if (auth.isAdmin) {
    return [
      'Platform özetini göster',
      'Kullanıcıları listele',
      'İlanları listele',
      'Başvuruları listele'
    ].map((label) => ({ label, text: label, tone: 'neutral' }));
  }
  if (auth.isEmployer) {
    return [
      context.value.jobId ? 'Bu ilandaki en uygun 5 adayı göster' : 'İlanlarımı göster',
      context.value.jobId ? 'Yarın 14:00 için Meet mülakatı planla' : 'İstanbul’da Node.js backend ilanı aç',
      'İstanbul’da Frontend Geliştirici ilan metni yaz',
      'Mesajlarımı göster'
    ].map((label) => ({ label, text: label, tone: 'neutral' }));
  }
  return [
    'Profilimi göster',
    'Bana uygun ilanları bul',
    'Başvurularımı özetle',
    'Mülakatlarımı göster',
    'Araştırma fırsatlarını göster'
  ].map((label) => ({ label, text: label, tone: 'neutral' }));
});

function normalizeClientText(value) {
  return String(value ?? '')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferClientTone(label) {
  const text = normalizeClientText(label);
  if (/^(hayir|vazgec|iptal|istemiyorum|gerek yok|simdilik|simdi degil|kalsin|silme|yapma|reddet)/.test(text)) {
    return 'negative';
  }
  if (/^(evet|olur|tamam|onayla|devam|uygula|gonder|yayinla|basvur|planla|ekle|kaydet|goster|tekrar dene)/.test(text)) {
    return 'positive';
  }
  return 'neutral';
}

function normalizeChip(item) {
  if (!item) return null;
  if (typeof item === 'string') {
    const label = item.trim();
    if (!label) return null;
    return { label, text: label, tone: inferClientTone(label) };
  }
  const label = String(item.label ?? item.text ?? '').trim();
  if (!label) return null;
  const text = String(item.text ?? label).trim() || label;
  const tone = ['positive', 'negative', 'neutral'].includes(item.tone) ? item.tone : inferClientTone(label);
  return { label, text, tone, action: typeof item.action === 'function' ? item.action : null };
}

function isYesNoPrompt(reply) {
  const text = normalizeClientText(reply);
  if (!text) return false;
  if (/\b(hangisi|hangi |kac |ne zaman|saat kacta|tarih ve saat|hangi ilan|hangi aday)\b/.test(text)) {
    return false;
  }
  return (
    /\b(mi|mu)\s*\?/.test(text) ||
    /\b(eyim|ayim|elim|alim)\s+mi\b/.test(text) ||
    /\b(ister misin|ister misiniz|olur mu|uygun mu|onayliyor musun|onayliyor musunuz|devam edeyim|devam edelim|emin misin|kabul ediyor musun|olsun mu)\b/.test(text)
  );
}

function yesNoChipsForPrompt(reply) {
  const text = normalizeClientText(reply);
  if (/iptal/.test(text)) return [{ label: 'Evet, iptal et', tone: 'positive' }, { label: 'Hayır, kalsın', tone: 'negative' }];
  if (/\bsil/.test(text)) return [{ label: 'Evet, sil', tone: 'positive' }, { label: 'Hayır, vazgeç', tone: 'negative' }];
  if (/geri cek/.test(text)) return [{ label: 'Evet, geri çek', tone: 'positive' }, { label: 'Hayır, kalsın', tone: 'negative' }];
  if (/basvur/.test(text)) return [{ label: 'Evet, başvur', tone: 'positive' }, { label: 'Hayır, şimdilik değil', tone: 'negative' }];
  if (/yayinla|ilan ac/.test(text)) return [{ label: 'Evet, yayınla', tone: 'positive' }, { label: 'Hayır, düzenle', tone: 'negative' }];
  if (/gonder/.test(text)) return [{ label: 'Evet, gönder', tone: 'positive' }, { label: 'Hayır, değiştir', tone: 'negative' }];
  if (/mulakat|planla/.test(text)) return [{ label: 'Evet, planla', tone: 'positive' }, { label: 'Hayır, farklı tarih', tone: 'negative' }];
  if (/uygula|guncelle|kaydet|ekle|aktar/.test(text)) return [{ label: 'Evet, uygula', tone: 'positive' }, { label: 'Hayır, kalsın', tone: 'negative' }];
  if (/goster|listele|bul|ara|oner|ozetle|getir|sirala/.test(text)) return [{ label: 'Evet, göster', tone: 'positive' }, { label: 'Hayır, gerek yok', tone: 'negative' }];
  return [{ label: 'Evet, devam et', tone: 'positive' }, { label: 'Hayır, vazgeç', tone: 'negative' }];
}

function suggestionsForMessage(message) {
  if (!message || message === messages.value[0]) return initialPrompts.value;

  if (message.plan?.steps?.length) {
    return [
      { label: 'Evet, onayla ve uygula', tone: 'positive', action: () => executePlan(message) },
      { label: 'Hayır, vazgeç', tone: 'negative', action: () => cancelPlan(message) }
    ];
  }

  if (message.retryPrompt) {
    return [
      { label: 'Tekrar dene', tone: 'positive', action: () => send(message.retryPrompt) },
      { label: 'Vazgeç', text: 'Şimdilik vazgeç', tone: 'negative' }
    ];
  }

  const data = message.data;
  const type = data?.type;
  const isReadDataCard = [
    'employer_jobs',
    'jobs',
    'jobs_search',
    'applicants',
    'applications',
    'profile',
    'company_profile',
    'notifications',
    'meet_status',
    'test_summary',
    'admin_overview',
    'gap_report',
    'interviews',
    'conversations',
    'employer_research',
    'employer_research_applications',
    'research_applications',
    'research',
    'academic_works',
    'academic_profile',
    'job_detail',
    'records',
    'created_job',
    'navigation'
  ].includes(type);

  if (type === 'job_draft') {
    return [
      { label: 'Evet, ilanı yayınla', tone: 'positive', action: () => publishDraft(message) },
      { label: 'Hayır, vazgeç', tone: 'negative', action: () => dismissDraft(message) },
      { label: 'İlan metnini yeniden yaz', tone: 'neutral' }
    ];
  }

  if (type === 'cv' && !data.applied) {
    return [
      { label: 'Evet, profilime uygula', tone: 'positive', action: () => applyProfileSuggestions(message) },
      { label: 'Şimdilik kalsın', text: 'Şimdilik kalsın, teşekkürler', tone: 'negative' },
      { label: 'Özetimi daha teknik yap', tone: 'neutral' }
    ];
  }

  if (Array.isArray(message.suggestions) && message.suggestions.length) {
    const normalized = message.suggestions.map(normalizeChip).filter(Boolean).slice(0, 4);
    const hasOnlyYesNo = normalized.length > 0 && normalized.every((chip) => chip.tone === 'positive' || chip.tone === 'negative');
    if (normalized.length && !(isReadDataCard && hasOnlyYesNo)) {
      return normalized;
    }
  }

  if (!isReadDataCard && isYesNoPrompt(message.text)) {
    return yesNoChipsForPrompt(message.text).map(normalizeChip);
  }

  if (type === 'jobs') {
    if (data.emptyKind === 'admin_jobs' || auth.isAdmin) {
      return ['Platform özetini göster', 'Kullanıcıları listele', 'Başvuruları listele'].map(normalizeChip);
    }
    const count = data.jobs?.length ?? 0;
    return (count <= 1
      ? ['Bana birkaç ilan daha öner', 'Profilimi göster']
      : ['Daha fazla ilan öner', 'Profilimi göster', 'Başvurularımı özetle']).map(normalizeChip);
  }
  if (type === 'jobs_search') {
    return (auth.isEmployer
      ? ['İlanlarımı göster', 'İstanbul’da yazılım ilanı taslağı yaz']
      : ['Profilime uygun ilanları bul', 'Başvurularımı özetle']).map(normalizeChip);
  }
  if (type === 'employer_jobs') {
    return (data.jobs?.length
      ? ['İstanbul’da yazılım ilanı taslağı yaz', 'Mülakatlarımı göster', 'Mesajlarımı göster']
      : ['İstanbul’da Node.js backend ilanı aç', 'İstanbul’da yazılım ilanı taslağı yaz']).map(normalizeChip);
  }
  if (type === 'employer_research') {
    return (auth.isEmployer
      ? (data.opportunities?.length ? ['Akademik başvurularımı göster', 'İlanlarımı göster'] : ['İlanlarımı göster', 'İstanbul’da yazılım ilanı taslağı yaz'])
      : (data.opportunities?.length
          ? ['Akademik ilanlarıma gelen başvuruları göster', 'Akademik profilimi göster', 'Araştırma fırsatlarını göster']
          : ['Akademik profilimi göster', 'Araştırma fırsatlarını göster'])).map(normalizeChip);
  }
  if (type === 'employer_research_applications') {
    return (auth.isEmployer
      ? ['Akademik ilanlarımı göster', 'İlanlarımı göster']
      : ['Açtığım akademik ilanları göster', 'Akademik profilimi göster']).map(normalizeChip);
  }
  if (type === 'research_applications') {
    return ['Araştırma fırsatlarını göster', 'Akademik profilimi göster'].map(normalizeChip);
  }
  if (type === 'applicants') {
    const count = data.candidates?.length ?? 0;
    return (!count
      ? ['İlanlarımı göster', 'Aday havuzunu yeniden sırala']
      : ['En yüksek 3 adayı göster', 'Mülakat planlamak istiyorum', 'Adaya mesaj metni yaz']).map(normalizeChip);
  }
  if (type === 'applications') {
    if (data.emptyKind === 'trash' || auth.isEmployer) {
      return ['İlanlarımı göster', 'Mülakatlarımı göster', 'Mesajlarımı göster'].map(normalizeChip);
    }
    if (data.emptyKind === 'admin_applications' || auth.isAdmin) {
      return ['Platform özetini göster', 'İlanları listele', 'Kullanıcıları listele'].map(normalizeChip);
    }
    return ['Mülakatı olan başvurularımı göster', 'Bana uygun ilanları bul'].map(normalizeChip);
  }
  if (type === 'company_profile') {
    return ['İlanlarımı göster', 'Google Meet durumumu göster', 'Mülakatlarımı göster'].map(normalizeChip);
  }
  if (type === 'notifications') {
    return ((data.unreadCount ?? 0) > 0
      ? ['Tüm bildirimleri okundu işaretle', auth.isEmployer ? 'İlanlarımı göster' : 'Başvurularımı özetle']
      : [auth.isEmployer ? 'İlanlarımı göster' : 'Başvurularımı özetle', 'Mesajlarımı göster']).map(normalizeChip);
  }
  if (type === 'meet_status' || type === 'test_summary') {
    return (auth.isEmployer
      ? ['İlanlarımı göster', 'Mülakatlarımı göster', 'Mesajlarımı göster']
      : ['Başvurularımı özetle', 'Mülakatlarımı göster']).map(normalizeChip);
  }
  if (type === 'admin_overview' || auth.isAdmin) {
    return ['Platform özetini göster', 'Kullanıcıları listele', 'İlanları listele', 'Başvuruları listele'].map(normalizeChip);
  }
  if (type === 'profile') {
    return ['Profilimi güçlendir', 'Profilime uygun ilanları bul'].map(normalizeChip);
  }
  if (type === 'gap_report') {
    return ['Bu ilana göre profilimi uyarla', 'Bana uygun ilanları bul', 'Profilimi göster'].map(normalizeChip);
  }
  if (type === 'cv') {
    return ['Özetimi daha teknik yap', 'Yetkinliklerimi geliştir', 'Bana uygun ilanları bul'].map(normalizeChip);
  }
  if (type === 'message') {
    return ['Daha resmi bir tonla yaz', 'Daha kısa hale getir', 'Daha samimi yaz'].map(normalizeChip);
  }
  if (type === 'created_job') {
    return ['Bu ilana uygun adayları listele', 'İlanlarımı göster'].map(normalizeChip);
  }
  if (type === 'interview') {
    return (context.value.applicationId
      ? ['Mülakatı yeniden planla', 'Mülakatı iptal et', 'Mesajlarımı göster']
      : ['Mesajlarımı göster', 'Mülakatı olan başvuruları göster']).map(normalizeChip);
  }
  if (type === 'plan_result') {
    const failed = (data.results ?? []).some((item) => !item.ok);
    return (failed
      ? [{ label: 'Kalan adımı tekrar dene', tone: 'positive' }, { label: 'Vazgeç', tone: 'negative' }, { label: 'Planı yeniden oluştur', tone: 'neutral' }]
      : ['Sonucu özetle', auth.isEmployer ? 'İlanlarımı göster' : 'Başvurularımı özetle']).map(normalizeChip);
  }

  const text = normalizeClientText(message.text);
  if (text.includes('tarih') || text.includes('saat') || text.includes('zaman')) {
    return [{ label: 'Yarın 14:00', tone: 'neutral' }, { label: 'Cuma 10:00', tone: 'neutral' }, { label: 'Vazgeç', tone: 'negative' }].map(normalizeChip);
  }
  if (text.includes('akademik') && auth.isEmployer) {
    return ['İlanlarımı göster', 'İstanbul’da yazılım ilanı taslağı yaz', 'Mesajlarımı göster'].map(normalizeChip);
  }
  if (text.includes('ilan')) {
    return (auth.isEmployer
      ? ['İlanlarımı göster', 'İstanbul’da yazılım ilanı taslağı yaz']
      : ['Bana uygun ilanları göster', 'Bu ilana göre profilimi uyarla']).map(normalizeChip);
  }
  if (text.includes('profil') || text.includes('cv')) {
    return (auth.isEmployer
      ? ['Şirket profilimi göster', 'İlanlarımı göster']
      : ['Profilimi göster', 'Profilimi güçlendir']).map(normalizeChip);
  }
  if (text.includes('mesaj')) return ['Mesajı daha resmi yap', 'Mesajı daha kısa yap'].map(normalizeChip);
  if (text.includes('basvuru')) {
    return (auth.isEmployer
      ? ['İlanlarımı göster', 'Çöp kutusundaki başvuruları göster', 'Mülakatlarımı göster']
      : ['Başvurularımı özetle', 'Mülakatlarımı göster']).map(normalizeChip);
  }
  if (auth.isEmployer) return ['İlanlarımı göster', 'Mesajlarımı göster', 'Mülakatlarımı göster'].map(normalizeChip);
  return ['Bana uygun ilanları göster', 'Profilimi güçlendir'].map(normalizeChip);
}

const suggestedPrompts = computed(() => {
  if (sending.value || confirming.value || publishing.value || applyingProfile.value) return [];
  const lastAssistant = [...messages.value].reverse().find((message) => message.role === 'assistant');
  return suggestionsForMessage(lastAssistant).filter(Boolean);
});

const pairedQuickReplies = computed(() => {
  const list = suggestedPrompts.value;
  const pos = list.find((item) => item.tone === 'positive');
  const neg = list.find((item) => item.tone === 'negative');
  if (pos && neg) {
    return {
      pair: [pos, neg],
      rest: list.filter((item) => item !== pos && item !== neg)
    };
  }
  return { pair: [], rest: list };
});

function handleQuickReply(chip) {
  if (!chip) return;
  if (chip.action) {
    chip.action();
    return;
  }
  void send(chip.text || chip.label);
}

function selectAcademicAuthor(author) {
  if (!author?.id || sending.value) return;
  void send(`Bu benim profilim: ${author.name} (${author.id})`);
}

function setPlanInstitution(step, institution) {
  if (!step?.args) return;
  step.args.institution = institution;
}

function cleanAcademicArgs(args = {}) {
  const cleaned = {};
  for (const [key, value] of Object.entries(args)) {
    if (value == null) continue;
    const str = String(value).trim();
    if (str) cleaned[key] = str;
  }
  return cleaned;
}

function shortOrcid(value) {
  return String(value ?? '').replace(/^https?:\/\/orcid\.org\//i, '').trim();
}

const ACADEMIC_FIELD_LABELS = {
  institution: 'Kurum / Üniversite',
  department: 'Bölüm',
  academicTitle: 'Akademik Unvan',
  degreeLevel: 'Derece',
  field: 'Araştırma Alanı',
  researchInterests: 'Araştırma İlgileri',
  orcid: 'ORCID',
  biography: 'Akademik Özet',
  scholarUrl: 'Google Scholar',
  methods: 'Yöntemler',
  languages: 'Diller'
};

function academicFieldLabel(key) {
  return ACADEMIC_FIELD_LABELS[key] || key;
}

function formatWorkMeta(work) {
  return [
    work?.year || null,
    work?.venue || null,
    Number(work?.citations) > 0 ? `${work.citations} atıf` : null
  ].filter(Boolean).join(' · ');
}

function buildHistoryRefs(data) {
  if (!data || typeof data !== 'object') return null;
  if (Array.isArray(data.jobs) && data.jobs.length) {
    return data.jobs.slice(0, 10).map(({ id, title, company, city }) => ({ id, title, company, city }));
  }
  if (Array.isArray(data.candidates) && data.candidates.length) {
    return data.candidates.slice(0, 10).map(({ applicationId, candidateName, status, matchScore }) => ({ applicationId, candidateName, status, matchScore }));
  }
  if (Array.isArray(data.applications) && data.applications.length) {
    return data.applications.slice(0, 10).map(({ applicationId, jobId, jobTitle, status }) => ({ applicationId, jobId, jobTitle, status }));
  }
  if (Array.isArray(data.interviews) && data.interviews.length) {
    return data.interviews.slice(0, 10).map(({ id, applicationId, jobId, jobTitle, startAt }) => ({ id, applicationId, jobId, jobTitle, startAt }));
  }
  if (Array.isArray(data.conversations) && data.conversations.length) {
    return data.conversations.slice(0, 10).map(({ id, applicationId, jobTitle, person }) => ({ id, applicationId, jobTitle, person }));
  }
  if (data.job?.id) {
    return [{ id: data.job.id, title: data.job.title, company: data.job.company }];
  }
  if (Array.isArray(data.authors) && data.authors.length) {
    return data.authors.slice(0, 10).map(({ id, name, orcid, worksCount, institutions }) => ({
      id, name, orcid, worksCount, institutions: (institutions ?? []).slice(0, 2)
    }));
  }
  if (Array.isArray(data.opportunities) && data.opportunities.length) {
    return data.opportunities.slice(0, 10).map(({ id, title, country, type }) => ({ id, title, country, type }));
  }
  if (Array.isArray(data.items) && data.items.length) {
    return data.items.slice(0, 10).map(({ id, title, name, orcid, topics }) => ({ id, title, name, orcid, topics }));
  }
  return null;
}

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

function extractSuggestions(result) {
  if (Array.isArray(result?.suggestions)) return result.suggestions;
  if (Array.isArray(result?.data?.suggestions)) return result.data.suggestions;
  return [];
}

function resetChat() {
  if (sending.value) return;
  input.value = '';
  confirming.value = '';
  publishing.value = false;
  applyingProfile.value = false;
  messages.value = [{ role: 'assistant', text: greeting() }];
}

async function send(text = input.value) {
  const message = String(text ?? '').trim();
  if (!message || sending.value) return;
  const history = messages.value
    .slice(-10)
    .map((item) => {
      const refs = buildHistoryRefs(item.data);
      return { role: item.role, text: `${item.text}${refs ? ` ${JSON.stringify(refs)}` : ''}`.slice(0, 3000) };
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
      suggestions: extractSuggestions(result),
      plan
    });
  } catch (error) {
    messages.value.push({
      role: 'assistant',
      text: error?.message || 'Şu an yanıt veremedim. Tekrar denememi ister misin?',
      retryPrompt: message
    });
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
    await router.push(auth.isEmployer ? { name: 'employer-job-detail', params: { id: job.id } } : { name: 'job-detail', params: { id: job.id } });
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
      let args = { ...step.args };
      if (['schedule_interview', 'reschedule_interview'].includes(step.tool)) {
        if (step.startLocal) args.startAt = new Date(step.startLocal).toISOString();
        if (step.endLocal) args.endAt = new Date(step.endLocal).toISOString();
      }
      if (step.tool === 'update_academic_profile') {
        args = cleanAcademicArgs(args);
      }
      return { tool: step.tool, args, label: step.label };
    });
    await aiUpdatePlan(message.plan.id, steps);
    const result = await aiExecutePlan(message.plan.id, stepIndexes);
    message.plan = null;
    messages.value.push({
      role: 'assistant',
      text: result.reply,
      data: result.data,
      suggestions: extractSuggestions(result)
    });
    const results = result.data?.results ?? [];
    if (results.some(item => item.ok && ['update_academic_profile', 'import_works', 'remove_work'].includes(item.step.tool))) {
      window.dispatchEvent(new Event('academic-profile-updated'));
    }
    if (results.some((item) => item.ok)) {
      window.dispatchEvent(new Event('profile-updated'));
    }
    if (results.some(item => item.ok && item.step.tool === 'toggle_academic_account')) {
      await auth.refreshMe().catch(() => null);
    }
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
    messages.value.push({
      role: 'assistant',
      text: 'İşlem iptal edildi. Başka nasıl yardımcı olabilirim?',
      suggestions: auth.isEmployer
        ? [{ label: 'İlanlarımı göster', tone: 'neutral' }, { label: 'Mesajlarımı göster', tone: 'neutral' }]
        : [{ label: 'Profilimi göster', tone: 'neutral' }, { label: 'Bana uygun ilanları bul', tone: 'neutral' }]
    });
    ElMessage.info('Plan iptal edildi');
  } catch (error) {
    messages.value.push({ role: 'assistant', text: error?.message || 'Plan iptal edilemedi' });
  } finally {
    confirming.value = '';
    await scrollToEnd();
  }
}

function dismissDraft(message) {
  if (!message?.data || message.data.type !== 'job_draft') return;
  message.data = null;
  messages.value.push({
    role: 'assistant',
    text: 'İlan taslağını kapattım. Yeni bir taslak hazırlamamı ister misin?',
    suggestions: [
      { label: 'Evet, yeni taslak yaz', text: 'Yeni bir ilan taslağı hazırla', tone: 'positive' },
      { label: 'Hayır, şimdilik değil', text: 'Şimdilik gerek yok', tone: 'negative' }
    ]
  });
  void scrollToEnd();
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    ElMessage.success('Kopyalandı');
  } catch {
    ElMessage.info(text);
  }
}

async function applyProfileSuggestions(message) {
  const suggestions = message?.data?.suggestions;
  if (!suggestions || applyingProfile.value) return;
  applyingProfile.value = true;
  try {
    const patch = {};
    if (suggestions.headline) patch.headline = suggestions.headline;
    if (suggestions.summary) patch.summary = suggestions.summary;
    if (Object.keys(patch).length) {
      await updateProfile(patch);
    }
    if (Array.isArray(suggestions.skills) && suggestions.skills.length) {
      const current = await getProfile().catch(() => null);
      const existing = Array.isArray(current?.skills)
        ? current.skills.map((item) => (typeof item === 'string' ? item : item?.name)).filter(Boolean)
        : [];
      const seen = new Set();
      const merged = [];
      for (const skill of [...suggestions.skills, ...existing]) {
        const clean = String(skill ?? '').trim();
        const key = clean.toLocaleLowerCase('tr-TR');
        if (!clean || seen.has(key)) continue;
        seen.add(key);
        merged.push(clean);
      }
      await updateProfileSkills(merged.slice(0, 100));
    }
    message.data = { ...message.data, applied: true };
    window.dispatchEvent(new Event('profile-updated'));
    messages.value.push({
      role: 'assistant',
      text: 'Öneriler profiline uygulandı. Profilini açıp kontrol etmek ister misin?',
      data: { type: 'navigation', path: '/profile' },
      suggestions: [
        { label: 'Bana uygun ilanları bul', tone: 'positive' },
        { label: 'Başka değişiklik yap', text: 'Profilimi tekrar iyileştir', tone: 'neutral' }
      ]
    });
    ElMessage.success('Profil güncellendi');
  } catch (error) {
    messages.value.push({ role: 'assistant', text: error?.message || 'Profil güncellendi' });
  } finally {
    applyingProfile.value = false;
    await scrollToEnd();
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

  void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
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

  void Promise.allSettled(animations.map((a) => a.finished)).then(() => {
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
  if (value) void scrollToEnd();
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
      :aria-label="t('ui.jobot_u_ac_slof')"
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

    <section v-else ref="panelRef" class="assistant__panel" :class="{ 'is-closing': closing }" :aria-label="t('ui.jobot_16p3')">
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
        <div class="assistant__head-actions">
          <button
            type="button"
            class="assistant__reset"
            aria-label="Yeni sohbet"
            title="Yeni sohbet"
            :disabled="sending || messages.length <= 1"
            @click="resetChat"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>
          <button type="button" class="assistant__close" :aria-label="t('common.close')" @click="closeAssistant">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>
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

          <div v-if="message.data?.type === 'jobs_search'" class="assistant__list">
            <p v-if="!message.data.jobs?.length" class="small muted">Eşleşen ilan bulunamadı.</p>
            <router-link
              v-for="job in message.data.jobs"
              :key="job.id"
              :to="auth.isEmployer ? { name: 'employer-job-detail', params: { id: job.id } } : { name: 'job-detail', params: { id: job.id } }"
              class="assistant__row"
              @click="open = false"
            >
              <span>{{ job.title }}</span>
              <span class="mono small">{{ job.city || 'Uzaktan' }}</span>
              <small>{{ job.company }}<template v-if="job.salary"> · {{ job.salary }}</template></small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'employer_jobs'" class="assistant__list">
            <p v-if="!message.data.jobs?.length" class="small muted">Henüz yayınladığın bir ilan yok.</p>
            <router-link
              v-for="job in message.data.jobs"
              :key="job.id"
              :to="{ name: 'employer-job-detail', params: { id: job.id } }"
              class="assistant__row"
              @click="open = false"
            >
              <span>{{ job.title }}</span>
              <span class="mono small">{{ job.status === 'closed' ? 'KAPALI' : 'AÇIK' }}</span>
              <small>{{ job.city || 'Uzaktan' }}<template v-if="job.skills?.length"> · {{ job.skills.slice(0, 4).join(' · ') }}</template></small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'profile'" class="assistant__list">
            <router-link :to="{ name: 'profile' }" class="assistant__row" @click="open = false">
              <span>{{ message.data.profile?.headline || 'Profil özeti' }}</span>
              <span class="mono small">{{ message.data.profile?.skills?.length ?? 0 }} yetkinlik</span>
              <small>{{ message.data.profile?.experienceCount ?? 0 }} deneyim · {{ message.data.profile?.educationCount ?? 0 }} eğitim · {{ message.data.profile?.projectCount ?? 0 }} proje</small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'gap_report'" class="assistant__list">
            <router-link
              v-if="message.data.jobId"
              :to="{ name: 'job-gap', params: { id: message.data.jobId } }"
              class="assistant__row"
              @click="open = false"
            >
              <span>{{ message.data.jobTitle || 'Eksik Yetkinlik (Gap) Raporu' }}</span>
              <span class="mono small">Uyum %{{ Math.round(Number(message.data.score || 0)) }}</span>
              <small>
                {{ message.data.matchedSkills?.length ?? 0 }} eşleşen ·
                {{ message.data.missingSkills?.length ?? 0 }} eksik yetkinlik
                <template v-if="message.data.totalApplicants">
                  · Sıra {{ message.data.rank }}/{{ message.data.totalApplicants }}
                </template>
              </small>
              <small v-if="message.data.missingSkills?.length">
                Eksik: {{ message.data.missingSkills.slice(0, 6).join(', ') }}
              </small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'company_profile'" class="assistant__list">
            <router-link to="/employer/profile" class="assistant__row" @click="open = false">
              <span>{{ message.data.company?.name || 'Şirket Profili' }}</span>
              <span v-if="typeof message.data.company?.completeness === 'number'" class="mono small">
                Doluluk %{{ message.data.company.completeness }}
              </span>
              <small>
                {{ [message.data.company?.industry, message.data.company?.city, message.data.company?.companySize].filter(Boolean).join(' · ') || 'Şirket profil detaylarını görüntüle' }}
              </small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'notifications' && message.data.notifications?.length" class="assistant__list">
            <component
              :is="note.link ? 'router-link' : 'div'"
              v-for="note in (message.data.notifications || []).slice(0, 6)"
              :key="note.id"
              :to="note.link || undefined"
              class="assistant__row"
              @click="note.link && (open = false)"
            >
              <span>{{ note.title }}</span>
              <span v-if="!note.readAt" class="mono small">Yeni</span>
              <small v-if="note.body">{{ note.body }}</small>
            </component>
          </div>

          <div v-if="message.data?.type === 'meet_status'" class="assistant__list">
            <router-link to="/meet" class="assistant__row" @click="open = false">
              <span>Google Meet Durumu</span>
              <span class="mono small">{{ message.data.connected ? 'Bağlı' : message.data.configured ? 'Bağlı değil' : 'Yapılandırılmamış' }}</span>
              <small v-if="message.data.organizer">{{ message.data.organizer }}</small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'test_summary' && message.data.test" class="assistant__list">
            <component
              :is="(auth.isEmployer && context.jobId && message.data.applicationId) || (auth.isCandidate && message.data.applicationId) ? 'router-link' : 'div'"
              :to="auth.isEmployer && context.jobId && message.data.applicationId
                ? { name: 'applicant-detail', params: { jobId: context.jobId, applicationId: message.data.applicationId } }
                : (auth.isCandidate && message.data.applicationId ? { name: 'technical-test', params: { id: message.data.applicationId } } : undefined)"
              class="assistant__row"
              @click="((auth.isEmployer && context.jobId && message.data.applicationId) || (auth.isCandidate && message.data.applicationId)) && (open = false)"
            >
              <span>Teknik Test Özeti</span>
              <span v-if="message.data.test.score !== null && message.data.test.score !== undefined" class="mono small">
                Skor %{{ Math.round(Number(message.data.test.score)) }}
              </span>
              <small>
                {{
                  [
                    message.data.test.state === 'not_started'
                      ? 'Henüz test başlatılmamış'
                      : message.data.test.state === 'submitted'
                        ? 'Tamamlandı'
                        : message.data.test.status || 'Durum bilinmiyor',
                    Number.isFinite(Number(message.data.test.correctCount)) && Number.isFinite(Number(message.data.test.totalCount))
                      ? `${message.data.test.correctCount}/${message.data.test.totalCount} doğru`
                      : null,
                    message.data.test.questionCount ? `${message.data.test.questionCount} soru` : null
                  ].filter(Boolean).join(' · ')
                }}
              </small>
            </component>
          </div>

          <div v-if="message.data?.type === 'academic_authors'" class="assistant__list">
            <p v-if="!message.data.authors?.length" class="small muted">Eşleşen yazar bulunamadı.</p>
            <div
              v-for="author in message.data.authors"
              :key="author.id"
              class="assistant__author-card"
            >
              <div class="assistant__author-head">
                <strong>{{ author.name }}</strong>
                <span class="mono small assistant__author-stats">{{ author.worksCount }} yayın · {{ author.citedByCount }} atıf</span>
              </div>
              <small v-if="author.institutions?.length" class="assistant__author-meta">
                {{ author.institutions.join(' · ') }}
              </small>
              <small v-else class="assistant__author-meta muted">Kurum bilgisi belirtilmemiş</small>
              <small v-if="author.orcid" class="assistant__author-orcid">
                ORCID:
                <a :href="author.orcid" target="_blank" rel="noreferrer" class="text-link">{{ shortOrcid(author.orcid) }}</a>
              </small>
              <div v-if="author.topics?.length" class="assistant__topic-list">
                <span v-for="topic in author.topics.slice(0, 4)" :key="topic" class="assistant__topic-chip">
                  {{ topic }}
                </span>
              </div>
              <div class="assistant__author-actions">
                <button
                  type="button"
                  class="btn btn--sm btn--accent"
                  :disabled="sending"
                  @click="selectAcademicAuthor(author)"
                >
                  Bu benim profilim
                </button>
              </div>
            </div>
          </div>

          <div v-if="message.data?.type === 'academic_works'" class="assistant__list">
            <details v-if="message.data.works?.length" class="assistant__accordion">
              <summary class="assistant__accordion-head">
                <span>Yayınlar ({{ message.data.works.length }})</span>
                <svg class="assistant__chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <div class="assistant__works-list">
                <div v-for="(work, workIndex) in message.data.works" :key="work.id || workIndex" class="assistant__work-row">
                  <a v-if="work.url" :href="work.url" target="_blank" rel="noreferrer" class="assistant__work-title">
                    {{ work.title }}
                  </a>
                  <strong v-else class="assistant__work-title">{{ work.title }}</strong>
                  <small v-if="formatWorkMeta(work)" class="muted">{{ formatWorkMeta(work) }}</small>
                </div>
              </div>
            </details>
            <p v-else class="small muted">Yayın bulunamadı.</p>
          </div>

          <div v-if="message.data?.type === 'academic_profile'" class="assistant__list">
            <div class="assistant__author-card">
              <div class="assistant__author-head">
                <strong>{{ message.data.profile?.academicTitle || message.data.profile?.institution || 'Akademik Profil' }}</strong>
                <span v-if="message.data.profile?.degreeLevel" class="mono small assistant__author-stats">{{ message.data.profile.degreeLevel }}</span>
              </div>
              <small v-if="message.data.profile?.institution" class="assistant__author-meta">
                {{ message.data.profile.institution }}<template v-if="message.data.profile?.department"> · {{ message.data.profile.department }}</template>
              </small>
              <small v-if="message.data.profile?.field" class="assistant__author-meta">
                Alan: {{ message.data.profile.field }}
              </small>
              <small v-if="message.data.profile?.orcid" class="assistant__author-orcid">
                ORCID: {{ shortOrcid(message.data.profile.orcid) }}
              </small>
              <router-link :to="{ name: 'profile', query: { panel: 'academic' } }" class="text-link small" @click="open = false">
                Akademik profili aç →
              </router-link>
            </div>
            <details v-if="message.data.profile?.works?.length" class="assistant__accordion">
              <summary class="assistant__accordion-head">
                <span>Yayınlarım ({{ message.data.profile.works.length }})</span>
                <svg class="assistant__chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <div class="assistant__works-list">
                <div v-for="(work, workIndex) in message.data.profile.works" :key="work.id || workIndex" class="assistant__work-row">
                  <a v-if="work.url" :href="work.url" target="_blank" rel="noreferrer" class="assistant__work-title">
                    {{ work.title }}
                  </a>
                  <strong v-else class="assistant__work-title">{{ work.title }}</strong>
                  <small v-if="formatWorkMeta(work)" class="muted">{{ formatWorkMeta(work) }}</small>
                </div>
              </div>
            </details>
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

          <div v-if="message.data?.type === 'employer_research'" class="assistant__list">
            <p v-if="!message.data.opportunities?.length" class="small muted">Henüz açtığın bir akademik ilan yok.</p>
            <router-link
              v-for="item in message.data.opportunities"
              :key="item.id"
              :to="{ name: 'research-edit', params: { id: item.id } }"
              class="assistant__row"
              @click="open = false"
            >
              <span>{{ item.title }}</span>
              <span class="mono small">{{ item.status === 'closed' ? 'KAPALI' : 'AÇIK' }}</span>
              <small>{{ item.type }} · {{ item.field }}<template v-if="item.deadline"> · Son: {{ String(item.deadline).slice(0, 10) }}</template></small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'employer_research_applications'" class="assistant__list">
            <p v-if="!message.data.applications?.length" class="small muted">Akademik ilanlarına henüz başvuru yok.</p>
            <component
              :is="auth.isEmployer || app.opportunityId ? 'router-link' : 'div'"
              v-for="app in message.data.applications"
              :key="app.id"
              :to="auth.isEmployer ? { name: 'employer-jobs', query: { scope: 'academy' } } : (app.opportunityId ? { name: 'research-detail', params: { id: app.opportunityId } } : undefined)"
              class="assistant__row"
              @click="(auth.isEmployer || app.opportunityId) && (open = false)"
            >
              <span>{{ app.applicantName || 'Aday' }}</span>
              <span class="mono small">Akademik</span>
              <small>{{ app.title }}<template v-if="app.note"> · {{ app.note }}</template></small>
            </component>
          </div>

          <div v-if="message.data?.type === 'research_applications'" class="assistant__list">
            <p v-if="!message.data.applications?.length" class="small muted">Henüz akademik bir ilana başvurun yok.</p>
            <component
              :is="app.opportunityId ? 'router-link' : 'div'"
              v-for="app in message.data.applications"
              :key="app.id"
              :to="app.opportunityId ? { name: 'research-detail', params: { id: app.opportunityId } } : undefined"
              class="assistant__row"
              @click="app.opportunityId && (open = false)"
            >
              <span>{{ app.title || 'Akademik Fırsat' }}</span>
              <span class="mono small">{{ app.status || 'submitted' }}</span>
              <small>{{ [app.institutionName, app.country, app.type].filter(Boolean).join(' · ') }}</small>
            </component>
          </div>

          <div v-if="message.data?.type === 'applications'" class="assistant__list">
            <component
              :is="message.data.emptyKind === 'trash' || auth.isAdmin || application.jobId ? 'router-link' : 'div'"
              v-for="application in message.data.applications"
              :key="application.applicationId || application.id"
              :to="message.data.emptyKind === 'trash'
                ? { name: 'employer-applications' }
                : auth.isAdmin
                  ? { name: 'admin' }
                  : (application.jobId ? { name: auth.isEmployer ? 'employer-job-detail' : 'job-detail', params: { id: application.jobId } } : undefined)"
              class="assistant__row"
              @click="(message.data.emptyKind === 'trash' || auth.isAdmin || application.jobId) && (open = false)"
            >
              <span>{{ application.jobTitle || application.candidateName || 'Başvuru' }}</span>
              <span class="mono small">{{ application.status }}</span>
              <small>{{ application.company || application.candidateEmail || '' }}<template v-if="application.interview?.startAt"> · {{ application.interview.startAt.slice(0, 10) }}</template></small>
            </component>
          </div>

          <div v-if="message.data?.type === 'cvs'" class="assistant__list">
            <router-link
              v-for="cv in message.data.cvs"
              :key="cv.id"
              :to="{ name: 'profile' }"
              class="assistant__row"
              @click="open = false"
            >
              <span>{{ cv.title }}</span>
              <span class="mono small">{{ cv.isActive ? 'AKTİF' : 'PASİF' }}</span>
              <small>{{ cv.headline || 'Başlık yok' }}<template v-if="cv.skills?.length"> · {{ cv.skills.slice(0, 4).join(' · ') }}</template></small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'cv_detail'" class="assistant__list">
            <router-link :to="{ name: 'profile' }" class="assistant__row" @click="open = false">
              <span>{{ message.data.cv.title }}</span>
              <span class="mono small">{{ message.data.cv.isActive ? 'AKTİF' : 'PASİF' }}</span>
              <small>{{ message.data.cv.headline || 'Başlık yok' }} · {{ message.data.cv.experienceCount }} deneyim · {{ message.data.cv.skills?.length ?? 0 }} yetkinlik</small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'interviews'" class="assistant__list">
            <router-link
              v-for="interview in message.data.interviews"
              :key="interview.id"
              :to="interview.jobId ? { name: auth.isEmployer ? 'employer-job-detail' : 'job-detail', params: { id: interview.jobId } } : (auth.isEmployer ? { name: 'meet' } : { name: 'messages' })"
              class="assistant__row"
              @click="open = false"
            >
              <span>{{ interview.jobTitle || interview.title || 'Mülakat' }}</span>
              <span class="mono small">{{ interview.startAt ? interview.startAt.slice(0, 10) : '—' }}</span>
              <small>{{ interview.candidateName || interview.company || '—' }} · {{ interview.status === 'cancelled' ? 'İptal edildi' : interview.joinStatus === 'approved' ? 'Katılım onaylı' : interview.joinStatus === 'rejected' ? 'Katılım reddedildi' : 'Katılım onayı bekliyor' }}</small>
            </router-link>
          </div>

          <div v-if="message.data?.type === 'job_detail' && message.data.job?.id" class="assistant__list">
            <router-link
              :to="auth.isEmployer ? { name: 'employer-job-detail', params: { id: message.data.job.id } } : { name: 'job-detail', params: { id: message.data.job.id } }"
              class="assistant__row"
              @click="open = false"
            >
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
            <p v-if="message.data.missingSkills?.length" class="small muted">
              <strong>İlanda olup profilde olmayan:</strong> {{ message.data.missingSkills.join(', ') }}
            </p>
            <button
              type="button"
              class="btn btn--sm btn--accent"
              :disabled="applyingProfile || message.data.applied"
              @click="applyProfileSuggestions(message)"
            >
              {{ message.data.applied ? 'Profiline uygulandı' : applyingProfile ? 'Uygulanıyor…' : 'Profilime uygula' }}
            </button>
          </div>

          <div v-if="message.data?.type === 'message'" class="assistant__list">
            <p class="assistant__rewrite">{{ message.data.text }}</p>
            <button type="button" class="btn btn--sm btn--ghost" @click="copyText(message.data.text)">Kopyala</button>
          </div>

          <div v-if="message.data?.type === 'job_draft'" class="assistant__form">
            <label>
              <span>{{ t('ui.baslik_wwln') }}</span>
              <input v-model="message.data.draft.title" class="input" />
            </label>
            <label>
              <span>{{ t('ui.sirket_pbd2') }}</span>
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
              <span>{{ t('ui.aciklama_bs7z') }}</span>
              <textarea v-model="message.data.draft.description" class="textarea" rows="4"></textarea>
            </label>
            <button type="button" class="btn btn--sm btn--accent" :disabled="publishing" @click="publishDraft(message)">
              {{ publishing ? 'Yayınlanıyor…' : 'İlanı yayınla' }}
            </button>
          </div>

          <div v-if="message.data?.type === 'created_job' && message.data.job?.id" class="assistant__list">
            <router-link
              :to="auth.isEmployer ? { name: 'employer-job-detail', params: { id: message.data.job.id } } : { name: 'job-detail', params: { id: message.data.job.id } }"
              class="text-link"
              @click="open = false"
            >
              {{ message.data.job.title }} · ilanı aç →
            </router-link>
          </div>

          <div v-if="message.data?.type === 'interview'" class="assistant__list">
            <a v-if="message.data.interview?.meetLink" :href="message.data.interview.meetLink" target="_blank" rel="noreferrer" class="text-link">
              Meet’e katıl →
            </a>
          </div>

          <router-link v-if="message.data?.type === 'navigation'" class="text-link" :to="message.data.path">Sayfayı aç</router-link>
          <div v-if="message.data?.type === 'records' && message.data.items?.length" class="assistant__list">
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
                  :to="{ name: 'profile' }"
                  class="text-link"
                  @click="open = false"
                >
                  Profili aç →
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
                <details v-if="step.tool === 'apply_research' && message.plan.previews?.[step.args.revision]">
                  <summary>Paylaşılacak birleşik CV ve uygunluk skoru</summary>
                  <AcademicSnapshot :profile="message.plan.previews[step.args.revision]" />
                </details>
                <div v-if="step.tool === 'update_academic_profile'" class="assistant__academic-summary">
                  <div v-if="message.plan.institutionOptions?.length > 1" class="assistant__inst-picks">
                    <span class="small muted">Kurum seç:</span>
                    <button
                      v-for="inst in message.plan.institutionOptions"
                      :key="inst"
                      type="button"
                      class="assistant__topic-chip is-clickable"
                      :class="{ 'is-active': step.args.institution === inst }"
                      @click="setPlanInstitution(step, inst)"
                    >
                      {{ inst }}
                    </button>
                  </div>
                  <dl class="assistant__academic-kv">
                    <template v-for="(value, key) in step.args" :key="key">
                      <div v-if="value && key !== 'revision'">
                        <dt>{{ academicFieldLabel(key) }}</dt>
                        <dd>{{ value }}</dd>
                      </div>
                    </template>
                  </dl>
                </div>
                <div v-else-if="step.tool === 'import_works'" class="small muted">
                  {{ step.args.workIds?.length ?? 0 }} yayın akademik profiline aktarılacak.
                </div>
                <template v-else>
                  <div v-for="(value, key) in step.args" :key="key" style="overflow-wrap:anywhere">
                    <small v-if="key !== 'revision'">{{ academicFieldLabel(key) }}: {{ value }}</small>
                  </div>
                </template>
                <textarea
                  v-if="step.tool === 'send_application_message'"
                  v-model="step.args.body"
                  class="input assistant__plan-input"
                  rows="2"
                  aria-label="Mesaj metni"
                ></textarea>
                <div v-if="['schedule_interview', 'reschedule_interview'].includes(step.tool)" class="assistant__plan-times">
                  <label>
                    <span>{{ t('ui.baslangic_1ow7') }}</span>
                    <input v-model="step.startLocal" type="datetime-local" class="input" />
                  </label>
                  <label>
                    <span>{{ t('ui.bitis_127x') }}</span>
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
                {{ t('account.cancel') }}
              </button>
            </div>
          </div>
        </div>
        <div v-if="sending" class="assistant__message is-assistant assistant__thinking" role="status" aria-live="polite">
          <span class="assistant__thinking-dots" aria-hidden="true"><i></i><i></i><i></i></span>
          <span>Düşünüyor…</span>
        </div>
      </div>

      <div v-if="suggestedPrompts.length" class="assistant__quick" aria-label="Hazır cevaplar">
        <div v-if="pairedQuickReplies.pair.length" class="assistant__quick-row">
          <button
            v-for="(chip, index) in pairedQuickReplies.pair"
            :key="`pair-${index}-${chip.label}`"
            type="button"
            :class="`is-${chip.tone}`"
            @click="handleQuickReply(chip)"
          >
            {{ chip.label }}
          </button>
        </div>
        <button
          v-for="(chip, index) in pairedQuickReplies.rest"
          :key="`rest-${index}-${chip.label}`"
          type="button"
          :class="`is-${chip.tone}`"
          @click="handleQuickReply(chip)"
        >
          {{ chip.label }}
        </button>
      </div>

      <form class="assistant__compose" @submit.prevent="send()">
        <div class="assistant__compose-box">
          <label for="assistant-compose-input" class="sr-only">Asistana mesaj yaz</label>
          <input
            id="assistant-compose-input"
            v-model="input"
            class="assistant__compose-input"
            placeholder="Bir şey yaz…"
            :disabled="sending"
          />
          <button
            type="submit"
            class="composer-send-btn"
            :disabled="sending || !input.trim()"
            :aria-label="sending ? 'Gönderiliyor…' : t('ui.gonder_11fg')"
          >
            <span>{{ t('ui.gonder_11fg') }}</span>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M22 2 11 13" />
              <path d="m22 2-7 20-4-9-9-4Z" />
            </svg>
          </button>
        </div>
      </form>
      </div>
    </section>
  </div>
</template>

<style scoped>
.assistant__head {
  position: relative;
  z-index: 2;
  flex-shrink: 0;
}

.assistant__head-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.assistant__reset {
  width: 30px;
  height: 30px;
  display: inline-grid;
  place-items: center;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: rgba(255, 255, 255, 0.88);
  cursor: pointer;
  transition: background-color 150ms var(--ease), opacity 150ms var(--ease);
}

.assistant__reset:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.16);
}

.assistant__reset:disabled {
  opacity: 0.42;
  cursor: default;
}

.assistant__quick {
  animation-delay: 40ms;
  animation-duration: 180ms;
}

.assistant__head-context {
  color: rgba(255, 255, 255, 0.94);
  border-left-color: rgba(255, 255, 255, 0.42);
}

.assistant__content {
  position: relative;
  z-index: 1;
  flex: 1 1 auto;
  min-height: 0;
}

.assistant__messages {
  min-height: 0;
}
</style>
