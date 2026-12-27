<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import {
  blockConversationCandidate,
  deleteConversation as deleteConversationRequest,
  deleteMessage as deleteMessageRequest,
  getConversationCandidateProfile,
  listConversations,
  listEmployerApplications,
  listMessages,
  markConversationRead,
  previewConversationTarget,
  sendMessage,
  startConversation,
  unblockConversationCandidate
} from '../api';
import { useAuthStore } from '../stores/auth';
import { useDateFormat } from '../composables/useDateFormat';
import { useEmailVerifyPrompt } from '../composables/useEmailVerifyPrompt';
import { subscribeRealtime } from '../realtime';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();
const { isOpen: verifyPromptOpen, ensureVerifiedEmail } = useEmailVerifyPrompt();
const {
  formatDateTime,
  formatTime,
  getMessageDayKey,
  formatMessageDayDivider,
  formatConversationDate
} = useDateFormat();

const MAX_MESSAGE_LENGTH = 2000;
const MIN_COMPOSER_HEIGHT = 32;
const MAX_COMPOSER_HEIGHT = 104;

const conversations = ref([]);
const draftConversation = ref(null);
const selectedId = ref('');
const searchQuery = ref('');
const searchFocused = ref(false);
const applicantSuggestions = ref([]);
const messages = ref([]);
const body = ref('');
const loading = ref(true);
const threadLoading = ref(false);
const threadAnimating = ref(true);
const sending = ref(false);
const composerHeight = ref(MIN_COMPOSER_HEIGHT);
const composerScrollable = ref(false);
const composerExpanded = ref(false);
const actionsReservePx = ref(100);
const mirrorRef = ref(null);
const inlineRulerRef = ref(null);
const composerBoxRef = ref(null);
const composerFieldRef = ref(null);
const actionsRef = ref(null);
const scrollBoxRef = ref(null);
const threadHeadRef = ref(null);
const headOverlayHeight = ref(78);
const composeBarRef = ref(null);
const composeOverlayHeight = ref(64);
const copiedMessageId = ref('');
const deletingMessageIds = ref(new Set());
const multilineIds = ref(new Set());
const bubbleEls = new Map();
let copyTimer = null;
let composeResizeObserver = null;
let poll = null;
let offRealtime = null;
let threadRequestSeq = 0;
let isUnmounted = false;

function scrollThreadToBottom() {
  nextTick(() => {
    if (scrollBoxRef.value) {
      scrollBoxRef.value.scrollTop = scrollBoxRef.value.scrollHeight;
    }
  });
}

const selected = computed(() => {
  if (selectedId.value === '__draft__' && draftConversation.value) {
    return draftConversation.value;
  }
  return conversations.value.find((conversation) => conversation.id === selectedId.value) ?? null;
});

function syncComposerHeight() {
  const mirror = mirrorRef.value;
  if (!mirror) return;
  const measured = mirror.scrollHeight;
  const clamped = Math.min(MAX_COMPOSER_HEIGHT, Math.max(MIN_COMPOSER_HEIGHT, measured));
  composerHeight.value = clamped;
  composerScrollable.value = measured > MAX_COMPOSER_HEIGHT;
  nextTick(() => measureOverlayHeight(composeBarRef, composeOverlayHeight));
}

function syncComposerLayout() {
  const actionsEl = actionsRef.value;
  const actionsW = actionsEl ? Math.ceil(actionsEl.offsetWidth) : 90;
  actionsReservePx.value = actionsW + 10;

  const text = body.value;
  if (!text) {
    composerExpanded.value = false;
  } else if (text.includes('\n')) {
    composerExpanded.value = true;
  } else {
    const boxEl = composerBoxRef.value;
    const rulerEl = inlineRulerRef.value;
    const boxInner = boxEl ? boxEl.clientWidth - 22 : 440;
    const singleLineBudget = Math.max(120, boxInner - actionsReservePx.value - 8);
    const rulerW = rulerEl ? rulerEl.offsetWidth : 0;
    if (!composerExpanded.value && rulerW >= singleLineBudget) {
      composerExpanded.value = true;
    } else if (composerExpanded.value && rulerW <= singleLineBudget - 18) {
      composerExpanded.value = false;
    }
  }

  nextTick(syncComposerHeight);
}

function measureOverlayHeight(elRef, heightRef) {
  const el = elRef.value;
  if (!el) return;
  const nextHeight = Math.ceil(el.offsetHeight);
  if (!nextHeight || nextHeight === heightRef.value) return;
  const scrollEl = scrollBoxRef.value;
  const wasAtBottom = scrollEl
    ? scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight <= 56
    : false;
  heightRef.value = nextHeight;
  if (wasAtBottom) {
    scrollThreadToBottom();
  }
}

function measureOverlayHeights() {
  measureOverlayHeight(composeBarRef, composeOverlayHeight);
  measureOverlayHeight(threadHeadRef, headOverlayHeight);
}

function setBubbleRef(id, el) {
  if (el) {
    bubbleEls.set(id, el);
  } else {
    bubbleEls.delete(id);
  }
}

function isBubbleMultiline(el) {
  if (!el) return false;
  const cs = window.getComputedStyle(el);
  const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
  const borderY = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
  const bodyEl = el.querySelector('.message__body');
  const bodyCs = bodyEl ? window.getComputedStyle(bodyEl) : cs;
  const lineHeight = parseFloat(bodyCs.lineHeight) || (parseFloat(bodyCs.fontSize) || 14.7) * 1.44;
  return el.offsetHeight > padY + borderY + lineHeight * 1.5;
}

function syncMultilineStates() {
  const next = new Set();
  for (const [id, el] of bubbleEls.entries()) {
    if (isBubbleMultiline(el)) next.add(id);
  }
  const prev = multilineIds.value;
  if (next.size === prev.size && [...next].every((id) => prev.has(id))) {
    return;
  }
  multilineIds.value = next;
}

function bindComposeObserver() {
  if (composeResizeObserver) {
    composeResizeObserver.disconnect();
    composeResizeObserver = null;
  }
  const composeEl = composeBarRef.value;
  const headEl = threadHeadRef.value;
  const scrollEl = scrollBoxRef.value;
  if (!composeEl && !headEl && !scrollEl) return;
  if (typeof ResizeObserver === 'function') {
    composeResizeObserver = new ResizeObserver(() => {
      syncComposerHeight();
      measureOverlayHeights();
      syncMultilineStates();
    });
    if (composeEl) {
      composeResizeObserver.observe(composeEl);
    }
    if (composerFieldRef.value) {
      composeResizeObserver.observe(composerFieldRef.value);
    }
    if (headEl) {
      composeResizeObserver.observe(headEl);
    }
    if (scrollEl) {
      composeResizeObserver.observe(scrollEl);
    }
  }
  measureOverlayHeights();
  nextTick(syncMultilineStates);
}

watch(
  body,
  () => {
    syncComposerLayout();
  },
  { flush: 'post' }
);

watch(
  composerExpanded,
  () => {
    nextTick(syncComposerHeight);
  },
  { flush: 'post' }
);

watch(
  () => Boolean(selected.value),
  () => {
    nextTick(() => {
      syncComposerLayout();
      bindComposeObserver();
    });
  },
  { flush: 'post' }
);

watch(
  selectedId,
  () => {
    nextTick(() => {
      syncComposerLayout();
      bindComposeObserver();
    });
  },
  { flush: 'post' }
);

watch(
  () => [messages.value, searchQuery.value, threadLoading.value],
  () => {
    nextTick(syncMultilineStates);
  },
  { flush: 'post' }
);

const filteredApplicantSuggestions = computed(() => {
  if (!auth.isEmployer || !applicantSuggestions.value.length) return [];
  const q = searchQuery.value.trim().toLocaleLowerCase('tr-TR');
  const seen = new Set();
  const list = [];
  for (const item of applicantSuggestions.value) {
    if (!item?.candidateEmail && !item?.candidateName) continue;
    const key = `${item.candidateEmail || item.candidateId || item.id}`.toLocaleLowerCase('tr-TR');
    if (seen.has(key)) continue;
    const hay = [item.candidateName, item.candidateEmail, item.jobTitle]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase('tr-TR');
    if (q && !hay.includes(q)) continue;
    seen.add(key);
    list.push(item);
    if (list.length >= 6) break;
  }
  return list;
});

let searchBlurTimer = null;

function onSearchFocus() {
  if (searchBlurTimer) {
    window.clearTimeout(searchBlurTimer);
    searchBlurTimer = null;
  }
  searchFocused.value = true;
}

function onSearchBlur() {
  searchBlurTimer = window.setTimeout(() => {
    searchFocused.value = false;
  }, 140);
}

async function selectApplicantSuggestion(applicant) {
  searchFocused.value = false;
  if (!applicant?.id) return;
  const existing = conversations.value.find(
    (c) =>
      c.applicationId === applicant.id ||
      (applicant.candidateId && c.candidateId === applicant.candidateId && c.jobId === applicant.jobId)
  );
  if (existing) {
    searchQuery.value = '';
    await selectConversation(existing.id);
    return;
  }
  try {
    const res = await previewConversationTarget({ applicationId: applicant.id });
    if (res?.existingId) {
      await loadConversations();
      searchQuery.value = '';
      await selectConversation(res.existingId);
      return;
    }
    if (res?.draft) {
      draftConversation.value = res.draft;
      selectedId.value = res.draft.id;
      messages.value = [];
      searchQuery.value = '';
    }
  } catch (error) {
    ElMessage.error(error.message || 'Konuşma başlatılamadı');
  }
}

const filteredConversations = computed(() => {
  const q = searchQuery.value.trim().toLocaleLowerCase('tr-TR');
  if (!q) return conversations.value;
  return conversations.value.filter((conversation) => {
    const haystack = [
      otherName(conversation),
      conversation.jobTitle,
      conversation.jobCompany,
      conversation.lastMessage
    ]
      .filter(Boolean)
      .join(' ')
      .toLocaleLowerCase('tr-TR');
    if (haystack.includes(q)) return true;
    if (conversation.id === selectedId.value) {
      return messages.value.some((msg) =>
        String(msg.body || '').toLocaleLowerCase('tr-TR').includes(q)
      );
    }
    return false;
  });
});

const visibleMessages = computed(() => {
  const q = searchQuery.value.trim().toLocaleLowerCase('tr-TR');
  if (!q) return messages.value;
  const matched = messages.value.filter((msg) =>
    String(msg.body || '').toLocaleLowerCase('tr-TR').includes(q)
  );
  return matched.length ? matched : messages.value;
});

const timelineItems = computed(() => {
  const raw = [];
  let lastDayKey = '';
  for (const message of visibleMessages.value) {
    const dayKey = getMessageDayKey(message.createdAt) || 'unknown';
    if (dayKey !== lastDayKey) {
      raw.push({
        kind: 'day',
        key: `day:${dayKey}`,
        label: formatMessageDayDivider(message.createdAt)
      });
      lastDayKey = dayKey;
    }
    raw.push({
      kind: 'message',
      key: message.id,
      message
    });
  }

  return raw.map((entry, idx) => {
    if (entry.kind !== 'message') return entry;
    const prev = raw[idx - 1];
    const next = raw[idx + 1];
    const sender = entry.message.senderId;
    const prevSame = Boolean(prev?.kind === 'message' && prev.message.senderId === sender);
    const nextSame = Boolean(next?.kind === 'message' && next.message.senderId === sender);
    return {
      ...entry,
      prevSame,
      nextSame,
      groupStart: !prevSame && prev?.kind === 'message'
    };
  });
});

function otherName(conversation) {
  return auth.isEmployer ? conversation.candidateName || conversation.candidateEmail : conversation.employerName || conversation.employerEmail;
}

function otherRole(conversation) {
  if (auth.isEmployer) {
    return conversation.candidateHeadline?.trim() || 'Aday';
  }
  return 'İşveren';
}

function companyLabel(conversation) {
  return conversation.companyName || conversation.jobCompany || '';
}

function isLastMessageMine(conversation) {
  return Boolean(conversation?.lastMessage && conversation.lastMessageSenderId === auth.user?.id);
}

function formatDate(value) {
  if (!value) return '';
  return formatDateTime(value);
}

function isMine(message) {
  return message.senderId === auth.user?.id;
}

async function loadConversations() {
  const data = await listConversations();
  conversations.value = data;
  if (selectedId.value === '__draft__' && draftConversation.value) return;
  if (selectedId.value && !data.some((conversation) => conversation.id === selectedId.value)) {
    selectedId.value = data[0]?.id ?? '';
  }
  if (!selectedId.value && data.length) {
    selectedId.value = data[0].id;
  }
}

async function loadThread() {
  const reqSeq = ++threadRequestSeq;
  const targetId = selectedId.value;
  if (!targetId || targetId === '__draft__') {
    messages.value = [];
    threadLoading.value = false;
    threadAnimating.value = true;
    return;
  }
  threadAnimating.value = false;
  threadLoading.value = true;
  try {
    const threadMessages = await listMessages(targetId);
    if (isUnmounted || reqSeq !== threadRequestSeq || selectedId.value !== targetId) return;
    messages.value = threadMessages;
    scrollThreadToBottom();
    await markConversationRead(targetId);
    if (isUnmounted || reqSeq !== threadRequestSeq || selectedId.value !== targetId) return;
    const current = conversations.value.find((item) => item.id === targetId);
    if (current) current.unread = 0;
  } catch (error) {
    if (isUnmounted || reqSeq !== threadRequestSeq || selectedId.value !== targetId) return;
    ElMessage.error(error.message);
  } finally {
    if (!isUnmounted && reqSeq === threadRequestSeq) {
      threadLoading.value = false;
      await nextTick();
      if (!isUnmounted && reqSeq === threadRequestSeq) {
        requestAnimationFrame(() => {
          if (!isUnmounted && reqSeq === threadRequestSeq) {
            threadAnimating.value = true;
          }
        });
      }
    }
  }
}

async function selectConversation(id) {
  draftConversation.value = null;
  selectedId.value = id;
  if (route.query.jobId || route.query.applicationId) {
    router.replace({ query: { conversationId: id } }).catch(() => {});
  }
  await loadThread();
  await loadConversations();
}

async function ensureConversation() {
  if (route.query.applicationId || route.query.jobId) {
    try {
      const target = route.query.applicationId
        ? { applicationId: String(route.query.applicationId) }
        : { jobId: String(route.query.jobId) };
      const preview = await previewConversationTarget(target);
      if (preview.existingId) {
        draftConversation.value = null;
        await loadConversations();
        selectedId.value = preview.existingId;
        await loadThread();
      } else if (preview.draft) {
        draftConversation.value = preview.draft;
        selectedId.value = '__draft__';
        messages.value = [];
      }
    } catch (error) {
      ElMessage.error(error.message);
    }
    return;
  }

  if (route.query.conversationId) {
    const nextId = String(route.query.conversationId);
    if (nextId === selectedId.value && messages.value.length) return;
    draftConversation.value = null;
    selectedId.value = nextId;
    await loadThread();
  }
}

async function send() {
  const text = body.value.trim();
  if (!text || !selectedId.value || sending.value || verifyPromptOpen.value) return;
  if (text.length > MAX_MESSAGE_LENGTH) {
    ElMessage.warning(`Mesaj en fazla ${MAX_MESSAGE_LENGTH} karakter olabilir`);
    return;
  }
  if (!(await ensureVerifiedEmail('Mesaj göndermek'))) return;

  sending.value = true;
  try {
    let targetId = selectedId.value;
    if (targetId === '__draft__' && draftConversation.value) {
      const draft = draftConversation.value;
      const created = await startConversation(
        draft.applicationId ? { applicationId: draft.applicationId } : { jobId: draft.jobId }
      );
      targetId = created.id;
      draftConversation.value = null;
      selectedId.value = targetId;
      router.replace({ query: { conversationId: targetId } }).catch(() => {});
    }
    threadAnimating.value = true;
    const sentMsg = await sendMessage(targetId, text);
    body.value = '';
    await nextTick();
    syncComposerLayout();
    if (!messages.value.some((item) => item.id === sentMsg.id)) {
      messages.value = [...messages.value, sentMsg];
    }
    scrollThreadToBottom();
    await loadConversations();
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    sending.value = false;
  }
}

async function init() {
  loading.value = true;
  try {
    await Promise.all([
      loadConversations(),
      auth.isEmployer
        ? listEmployerApplications()
            .then((rows) => {
              applicantSuggestions.value = Array.isArray(rows) ? rows : [];
            })
            .catch(() => {})
        : Promise.resolve()
    ]);
    await ensureConversation();
    if (!messages.value.length && selectedId.value) await loadThread();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
}

watch(
  () => route.query,
  () => {
    if (route.name === 'messages') void ensureConversation();
  }
);

async function copyMessage(message) {
  const text = String(message?.body ?? '');
  if (!text) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    copiedMessageId.value = message.id;
    if (copyTimer) window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      copiedMessageId.value = '';
    }, 1500);
    ElMessage.success({ message: 'Mesaj kopyalandı', duration: 1400 });
  } catch {
    ElMessage.error('Mesaj kopyalanamadı');
  }
}

async function applyMessageRemoval(messageId, conversationId) {
  if (!messageId || conversationId !== selectedId.value) {
    await loadConversations().catch(() => {});
    return;
  }
  const currentConv = selected.value;
  threadAnimating.value = true;
  messages.value = messages.value.filter((item) => item.id !== messageId);
  await loadConversations().catch(() => {});
  if (
    !messages.value.length &&
    currentConv &&
    !conversations.value.some((c) => c.id === currentConv.id)
  ) {
    draftConversation.value = {
      ...currentConv,
      id: '__draft__',
      isDraft: true,
      lastMessage: null,
      lastMessageSenderId: null,
      lastMessageAt: null,
      unread: 0
    };
    selectedId.value = '__draft__';
  }
}

async function removeMessage(message) {
  if (!message?.id || !selectedId.value || selectedId.value === '__draft__' || verifyPromptOpen.value) return;
  if (deletingMessageIds.value.has(message.id)) return;
  if (!(await ensureVerifiedEmail('Mesajı silmek'))) return;
  const conversationId = selectedId.value;
  deletingMessageIds.value = new Set([...deletingMessageIds.value, message.id]);
  try {
    await deleteMessageRequest(conversationId, message.id);
    await applyMessageRemoval(message.id, conversationId);
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error.message);
    }
  } finally {
    const next = new Set(deletingMessageIds.value);
    next.delete(message.id);
    deletingMessageIds.value = next;
  }
}

const candidateProfileOpen = ref(false);
const candidateProfileLoading = ref(false);
const candidateProfile = ref(null);

async function openCandidateProfile(conv) {
  if (!auth.isEmployer || !conv) return;
  if (conv.applicationId && conv.jobId) {
    router.push({
      name: 'applicant-detail',
      params: { jobId: conv.jobId, applicationId: conv.applicationId }
    });
    return;
  }
  if (!conv.id || conv.id === '__draft__') {
    ElMessage.info('Önce sohbeti başlatın');
    return;
  }
  candidateProfileOpen.value = true;
  candidateProfileLoading.value = true;
  candidateProfile.value = null;
  try {
    candidateProfile.value = await getConversationCandidateProfile(conv.id);
  } catch (error) {
    ElMessage.error(error.message || 'Aday profili yüklenemedi');
    candidateProfileOpen.value = false;
  } finally {
    candidateProfileLoading.value = false;
  }
}

const blockingBusy = ref(false);
const deletingConversation = ref(false);

async function removeConversation(conv) {
  if (!conv?.id || conv.id === '__draft__' || deletingConversation.value) return;
  try {
    await ElMessageBox.confirm(
      'Bu kişiyle olan tüm mesaj geçmişi kalıcı olarak silinecek. Devam etmek istiyor musun?',
      'Konuşmayı sil',
      {
        confirmButtonText: 'Sil',
        cancelButtonText: 'Vazgeç',
        type: 'warning'
      }
    );
  } catch {
    return;
  }

  deletingConversation.value = true;
  try {
    await deleteConversationRequest(conv.id);
    conversations.value = conversations.value.filter((item) => item.id !== conv.id);
    messages.value = [];
    selectedId.value = conversations.value[0]?.id || '';
    if (selectedId.value) {
      await loadThread();
    }
    ElMessage.success('Konuşma silindi');
  } catch (error) {
    if (error?.code !== 'EMAIL_VERIFICATION_REQUIRED') {
      ElMessage.error(error?.message || 'Konuşma silinemedi');
    }
  } finally {
    deletingConversation.value = false;
  }
}

async function toggleBlockCandidate(conv) {
  if (!auth.isEmployer || !conv?.id || conv.id === '__draft__' || blockingBusy.value) return;

  if (conv.isBlockedByEmployer) {
    blockingBusy.value = true;
    try {
      await unblockConversationCandidate(conv.id);
      ElMessage.success('Adayın engeli kaldırıldı');
      await loadConversations();
    } catch (error) {
      ElMessage.error(error.message || 'Engel kaldırılamadı');
    } finally {
      blockingBusy.value = false;
    }
    return;
  }

  try {
    await ElMessageBox.confirm(
      `"${otherName(conv)}" mesaj üzerinden engellenecek ve yeni mesaj gönderemeyecek. Devam edilsin mi?`,
      'Adayı engelle',
      {
        confirmButtonText: 'Engelle',
        cancelButtonText: 'Vazgeç',
        type: 'warning',
        confirmButtonClass: 'el-button--danger'
      }
    );
  } catch {
    return;
  }

  blockingBusy.value = true;
  try {
    await blockConversationCandidate(conv.id);
    ElMessage.success('Aday engellendi');
    await loadConversations();
  } catch (error) {
    ElMessage.error(error.message || 'Aday engellenemedi');
  } finally {
    blockingBusy.value = false;
  }
}

function handleRealtime({ event, data }) {
  if (event === 'conversation.updated' && data?.conversationId) {
    const target = conversations.value.find((item) => item.id === data.conversationId);
    if (target) {
      target.isBlockedByEmployer = Boolean(data.isBlockedByEmployer);
      target.blockedAt = data.blockedAt ?? null;
    }
    return;
  }
  if (event === 'message.deleted' && data?.messageId) {
    void applyMessageRemoval(data.messageId, data.conversationId);
    return;
  }
  if (event !== 'message.created' || !data?.message) return;
  const message = data.message;
  if (message.conversationId === selectedId.value) {
    threadAnimating.value = true;
    if (!messages.value.some((item) => item.id === message.id)) {
      messages.value = [...messages.value, message];
      scrollThreadToBottom();
    }
    if (message.senderId !== auth.user?.id) {
      markConversationRead(selectedId.value).catch(() => {});
      const current = conversations.value.find((item) => item.id === selectedId.value);
      if (current) current.unread = 0;
    }
  }
  loadConversations().catch(() => {});
}

onMounted(async () => {
  await init();
  await nextTick();
  syncComposerLayout();
  bindComposeObserver();
  window.addEventListener('resize', syncComposerLayout);
  offRealtime = subscribeRealtime(handleRealtime);
  poll = window.setInterval(async () => {
    try {
      await loadConversations();
      const pollTargetId = selectedId.value;
      if (pollTargetId && pollTargetId !== '__draft__') {
        const latest = await listMessages(pollTargetId);
        if (isUnmounted || pollTargetId !== selectedId.value) return;
        const known = new Set(messages.value.map((item) => item.id));
        const latestIds = new Set(latest.map((item) => item.id));
        const added = latest.filter((item) => !known.has(item.id));
        const removed = messages.value.some((item) => !latestIds.has(item.id));
        if (added.length || removed) {
          threadAnimating.value = true;
          const wasAtBottom = scrollBoxRef.value
            ? scrollBoxRef.value.scrollHeight - scrollBoxRef.value.scrollTop - scrollBoxRef.value.clientHeight <= 56
            : false;
          messages.value = latest;
          if (added.length || wasAtBottom) scrollThreadToBottom();
        }
        const current = conversations.value.find((item) => item.id === pollTargetId);
        if (current?.unread) {
          await markConversationRead(pollTargetId);
          if (!isUnmounted && pollTargetId === selectedId.value) {
            current.unread = 0;
          }
        }
      }
    } catch {
      // Polling is best-effort; manual refresh still works.
    }
  }, 15000);
});

onBeforeUnmount(() => {
  isUnmounted = true;
  window.removeEventListener('resize', syncComposerLayout);
  if (composeResizeObserver) composeResizeObserver.disconnect();
  if (poll) window.clearInterval(poll);
  if (copyTimer) window.clearTimeout(copyTimer);
  if (searchBlurTimer) window.clearTimeout(searchBlurTimer);
  if (offRealtime) offRealtime();
  bubbleEls.clear();
});

const { t } = useLocale();
</script>

<template>
  <div class="page page--messages">
    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <div v-else class="messages-layout">
      <aside class="conversation-list">
        <div class="conversation-list__head">
          <div class="conversation-search-wrap">
            <div class="conversation-search">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
              <input
                v-model="searchQuery"
                type="search"
                class="conversation-search__input"
                :placeholder="auth.isEmployer ? 'Aday, e-posta veya mesaj ara…' : 'Kişi veya mesaj ara…'"
                :aria-label="auth.isEmployer ? 'Aday, e-posta veya mesaj ara' : 'Kişi veya mesaj ara'"
                @focus="onSearchFocus"
                @blur="onSearchBlur"
              />
            </div>

            <Transition name="jf-morph">
              <div
                v-if="auth.isEmployer && searchFocused && filteredApplicantSuggestions.length"
                class="applicant-suggest-menu"
                role="listbox"
                aria-label="Başvuran aday önerileri"
              >
                <div class="applicant-suggest-menu__head">Başvuran adaylar</div>
                <div v-sliding-menu="{ selector: '.applicant-suggest-row', radius: '9px' }" class="applicant-suggest-menu__list">
                  <button
                    v-for="item in filteredApplicantSuggestions"
                    :key="item.id"
                    type="button"
                    class="applicant-suggest-row"
                    @mousedown.prevent="selectApplicantSuggestion(item)"
                  >
                    <img
                      v-if="item.candidatePhotoUrl"
                      :src="item.candidatePhotoUrl"
                      alt=""
                      class="person-avatar person-avatar--xs"
                    />
                    <span v-else class="applicant-suggest-row__avatar" aria-hidden="true">
                      {{ (item.candidateName || item.candidateEmail || 'A').slice(0, 1).toUpperCase() }}
                    </span>
                    <span class="applicant-suggest-row__body">
                      <span class="applicant-suggest-row__name">{{ item.candidateName || 'Aday' }}</span>
                      <span class="applicant-suggest-row__email">{{ item.candidateEmail }}</span>
                      <span v-if="item.jobTitle" class="applicant-suggest-row__job">{{ item.jobTitle }}</span>
                    </span>
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </div>

        <div v-if="!filteredConversations.length" class="messages-empty stack-sm">
          <p class="muted small" style="margin: 0">
            {{ conversations.length ? 'Aramana uygun sohbet bulunamadı.' : 'Henüz sohbet yok. İlanlardan veya başvurulardan mesajlaşma başlatabilirsin.' }}
          </p>
          <router-link v-if="!conversations.length" to="/jobs" class="btn btn--sm btn--ghost">
            İlanlara göz at
          </router-link>
        </div>

        <div
          v-else
          v-sliding-menu="{ selector: '.conversation-item', activeSelector: '.is-active', radius: '12px' }"
          class="conversation-list__items"
        >
          <button
            v-for="conversation in filteredConversations"
          :key="conversation.id"
          type="button"
          class="conversation-item"
          :class="{ 'is-active': conversation.id === selectedId }"
          @click="selectConversation(conversation.id)"
        >
          <span class="conversation-item__top">
            <span class="conversation-item__identity">
              <img
                v-if="auth.isEmployer && conversation.candidatePhotoUrl"
                :src="conversation.candidatePhotoUrl"
                alt="Aday fotoğrafı"
                class="person-avatar person-avatar--xs"
              />
              <strong class="conversation-item__name">{{ otherName(conversation) }}</strong>
              <span class="conversation-item__role">{{ otherRole(conversation) }}</span>
            </span>
            <span
              v-if="conversation.lastMessageAt"
              class="conversation-item__date"
              :title="formatDate(conversation.lastMessageAt)"
            >
              {{ formatConversationDate(conversation.lastMessageAt) }}
            </span>
          </span>
          <span class="conversation-item__job">
            <template v-if="!auth.isEmployer">
              <img
                v-if="conversation.companyLogoUrl"
                :src="conversation.companyLogoUrl"
                :alt="companyLabel(conversation)"
                class="conversation-item__company-icon"
              />
              <span v-if="companyLabel(conversation)">{{ companyLabel(conversation) }}</span>
              <template v-if="companyLabel(conversation) && conversation.jobTitle"> · </template>
            </template>
            <span>{{ conversation.jobTitle }}</span>
          </span>
          <span v-if="conversation.lastMessage || conversation.unread" class="conversation-item__bottom">
            <span v-if="conversation.lastMessage" class="conversation-item__preview">
              <strong v-if="isLastMessageMine(conversation)" class="conversation-item__me">Ben: </strong>{{ conversation.lastMessage }}
            </span>
            <span v-if="conversation.unread" class="conversation-item__unread">{{ conversation.unread }}</span>
          </span>
        </button>
        </div>
      </aside>

      <section class="message-thread">
        <template v-if="selected">
          <header ref="threadHeadRef" class="message-thread__head">
            <div class="message-thread__person">
              <img
                v-if="auth.isEmployer && selected.candidatePhotoUrl"
                :src="selected.candidatePhotoUrl"
                alt="Aday fotoğrafı"
                class="person-avatar person-avatar--sm"
              />
              <div class="message-thread__person-copy">
                <div class="message-thread__title-row">
                  <h2 class="message-thread__title">{{ otherName(selected) }}</h2>
                  <span class="message-thread__role">{{ otherRole(selected) }}</span>
                </div>
                <div v-if="(!auth.isEmployer && companyLabel(selected)) || selected.jobTitle" class="message-thread__company-row">
                  <template v-if="!auth.isEmployer">
                    <img
                      v-if="selected.companyLogoUrl"
                      :src="selected.companyLogoUrl"
                      :alt="companyLabel(selected)"
                      class="message-thread__company-logo"
                    />
                    <span v-if="companyLabel(selected)" class="message-thread__company-name">{{ companyLabel(selected) }}</span>
                    <span v-if="companyLabel(selected) && selected.jobTitle" class="muted">·</span>
                  </template>
                  <span v-if="selected.jobTitle" class="muted">{{ selected.jobTitle }}</span>
                </div>
              </div>
            </div>
            <div style="margin-left: auto; display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0">
              <template v-if="auth.isEmployer">
                <button
                  v-if="selected.isBlockedByEmployer"
                  type="button"
                  class="btn btn--sm btn--ghost"
                  :disabled="blockingBusy"
                  @click="toggleBlockCandidate(selected)"
                >
                  Engeli kaldır
                </button>
                <button
                  v-else-if="selected.applicationStatus === 'rejected'"
                  type="button"
                  class="btn btn--sm btn--danger"
                  :disabled="blockingBusy"
                  @click="toggleBlockCandidate(selected)"
                >
                  Engelle
                </button>
                <button
                  type="button"
                  class="btn btn--sm btn--ghost"
                  @click="openCandidateProfile(selected)"
                >
                  Profili gör
                </button>
              </template>
              <button
                v-if="selected.id !== '__draft__'"
                type="button"
                class="btn btn--sm btn--ghost"
                :disabled="deletingConversation"
                title="Konuşmayı sil"
                @click="removeConversation(selected)"
              >
                Konuşmayı sil
              </button>
            </div>
          </header>

          <div
            ref="scrollBoxRef"
            class="message-scroll"
            :style="selected ? { paddingTop: `${headOverlayHeight + 16}px`, paddingBottom: `${composeOverlayHeight + 12}px` } : undefined"
          >
            <div v-if="threadLoading" class="messages-empty">
              <p class="muted small">{{ t('ui.yukleniyor_1alj') }}</p>
            </div>
            <div v-else-if="!visibleMessages.length" class="messages-empty">
              <p class="muted small">{{ t('ui.hic_mesaj_yok_1niu') }}</p>
            </div>

            <TransitionGroup
              v-else
              name="msg-bubble"
              tag="div"
              class="message-thread-items"
              :class="{ 'is-animated': threadAnimating }"
            >
              <div
                v-for="entry in timelineItems"
                :key="entry.key"
                :class="
                  entry.kind === 'day'
                    ? 'message-day-divider'
                    : [
                        'message-row',
                        {
                          'is-mine': isMine(entry.message),
                          'is-group-start': entry.groupStart
                        }
                      ]
                "
              >
                <span v-if="entry.kind === 'day'">{{ entry.label }}</span>
                <div
                  v-else
                  class="message-cluster"
                  :class="{
                    'is-mine': isMine(entry.message),
                    'is-multiline': multilineIds.has(entry.message.id),
                    'is-deleting': deletingMessageIds.has(entry.message.id)
                  }"
                >
                  <div class="message-actions" aria-label="Mesaj işlemleri">
                    <div class="message-actions__tray">
                      <button
                        v-if="isMine(entry.message)"
                        type="button"
                        class="message-action-btn message-action-btn--delete"
                        :disabled="deletingMessageIds.has(entry.message.id)"
                        title="Mesajı sil"
                        aria-label="Mesajı sil"
                        @mousedown.prevent
                        @click="removeMessage(entry.message)"
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M3 6h18" />
                          <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
                          <path d="M10 11v6" />
                          <path d="M14 11v6" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        class="message-action-btn message-action-btn--copy"
                        :class="{ 'is-copied': copiedMessageId === entry.message.id }"
                        :title="copiedMessageId === entry.message.id ? 'Kopyalandı' : 'Kopyala'"
                        :aria-label="copiedMessageId === entry.message.id ? 'Kopyalandı' : 'Kopyala'"
                        @mousedown.prevent
                        @click="copyMessage(entry.message)"
                      >
                        <svg v-if="copiedMessageId === entry.message.id" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        <svg v-else width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect x="9" y="9" width="13" height="13" rx="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                        </svg>
                      </button>
                    </div>
                  </div>

                  <div
                    :ref="(el) => setBubbleRef(entry.message.id, el)"
                    class="message"
                    :class="{
                      'is-mine': isMine(entry.message),
                      'is-prev-same': entry.prevSame,
                      'is-next-same': entry.nextSame
                    }"
                  >
                    <span class="message__body">{{ entry.message.body }}</span>
                    <span class="message__meta">{{ formatTime(entry.message.createdAt) }}</span>
                  </div>
                </div>
              </div>
            </TransitionGroup>
          </div>

          <div
            v-if="selected.isBlockedByEmployer"
            ref="composeBarRef"
            class="message-compose"
            style="justify-content: center"
          >
            <div class="composer-box" style="justify-content: center; padding: 10px 14px; text-align: center">
              <span class="muted small">
                {{
                  auth.isEmployer
                    ? 'Bu aday engellendi. Mesajlaşmaya devam etmek için yukarıdan engeli kaldırabilirsiniz.'
                    : 'İşveren bu sohbeti engellediği için yeni mesaj gönderemezsiniz.'
                }}
              </span>
            </div>
          </div>

          <form v-else ref="composeBarRef" class="message-compose" @submit.prevent="send">
            <div ref="composerBoxRef" class="composer-box" :class="{ 'is-expanded': composerExpanded }">
              <div class="composer-ruler-clip" aria-hidden="true">
                <div ref="inlineRulerRef" class="composer-inline-ruler">{{ body || ' ' }}</div>
              </div>
              <div
                ref="composerFieldRef"
                class="composer-field"
                :style="{ marginRight: composerExpanded ? '0px' : `${actionsReservePx}px` }"
              >
                <div ref="mirrorRef" class="composer-mirror" aria-hidden="true">{{ `${body || ' '}${body.endsWith('\n') ? '\n ' : ''}` }}</div>
                <label for="messages-composer-input" class="sr-only">Mesaj yaz</label>
                <textarea
                  id="messages-composer-input"
                  v-model="body"
                  class="composer-input"
                  :maxlength="MAX_MESSAGE_LENGTH"
                  :style="{ height: `${composerHeight}px`, overflowY: composerScrollable ? 'auto' : 'hidden' }"
                  :placeholder="t('ui.mesajini_yaz_ajzu')"
                  @keydown.enter.exact.prevent="send"
                ></textarea>
              </div>
              <span
                v-if="composerExpanded && body.length > 0"
                class="composer-counter mono"
                :class="{
                  'is-warn': body.length >= MAX_MESSAGE_LENGTH * 0.85,
                  'is-limit': body.length >= MAX_MESSAGE_LENGTH
                }"
              >
                {{ body.length }}/{{ MAX_MESSAGE_LENGTH }}
              </span>
              <div ref="actionsRef" class="composer-bar-actions">
                <button
                  type="submit"
                  class="composer-send-btn"
                  :disabled="sending || !body.trim()"
                  :aria-label="sending ? 'Gönderiliyor…' : 'Gönder'"
                >
                  <span>{{ sending ? 'Gönderiliyor…' : 'Gönder' }}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M22 2 11 13" />
                    <path d="m22 2-7 20-4-9-9-4Z" />
                  </svg>
                </button>
              </div>
            </div>
          </form>
        </template>

        <div v-else class="messages-empty">
          <p class="muted small">
            {{
              conversations.length
                ? 'Soldan bir sohbet seçin.'
                : auth.isEmployer
                  ? 'Adaylarla mesajlaşmak için yukarıdan aday arayın veya bir başvuru üzerinden mesaj başlatın.'
                  : 'Bir ilana başvurduğunuzda işverenlerle buradan mesajlaşabilirsiniz.'
            }}
          </p>
        </div>
      </section>
    </div>

    <el-dialog
      v-model="candidateProfileOpen"
      title="Aday Profili"
      width="560px"
      append-to-body
    >
      <div v-if="candidateProfileLoading" class="stack-sm">
        <div class="skeleton skeleton--line" style="width: 60%"></div>
        <div class="skeleton skeleton--row"></div>
      </div>
      <div v-else-if="candidateProfile" class="stack">
        <div style="display: flex; align-items: center; gap: 12px">
          <img
            v-if="candidateProfile.photoUrl"
            :src="candidateProfile.photoUrl"
            alt="Aday fotoğrafı"
            class="person-avatar person-avatar--sm"
          />
          <div>
            <h3 style="margin: 0; font-size: 1.05rem">{{ candidateProfile.name }}</h3>
            <p v-if="candidateProfile.headline" class="muted small" style="margin: 2px 0 0">
              {{ candidateProfile.headline }}
            </p>
            <p v-if="candidateProfile.city || candidateProfile.country" class="muted small" style="margin: 2px 0 0">
              {{ [candidateProfile.city, candidateProfile.country].filter(Boolean).join(', ') }}
            </p>
          </div>
        </div>

        <p v-if="candidateProfile.summary" style="margin: 0; white-space: pre-line">
          {{ candidateProfile.summary }}
        </p>

        <div v-if="candidateProfile.email || candidateProfile.phone" class="stack-xs">
          <span class="field__label">İletişim</span>
          <p v-if="candidateProfile.email" class="small" style="margin: 0">{{ candidateProfile.email }}</p>
          <p v-if="candidateProfile.phone" class="small" style="margin: 0">{{ candidateProfile.phone }}</p>
        </div>

        <div v-if="candidateProfile.skills?.length" class="stack-xs">
          <span class="field__label">Yetkinlikler</span>
          <div class="skills">
            <span v-for="skill in candidateProfile.skills" :key="skill" class="skill">{{ skill }}</span>
          </div>
        </div>

        <div v-if="candidateProfile.experiences?.length" class="stack-xs">
          <span class="field__label">{{ t('ui.deneyim_1h7a') }}</span>
          <div v-for="exp in candidateProfile.experiences" :key="exp.id" class="small">
            <strong>{{ exp.title }}</strong> · {{ exp.company }}
            <span v-if="exp.startMonth" class="muted"> ({{ exp.startMonth }} – {{ exp.isCurrent ? 'Devam' : exp.endMonth || '' }})</span>
          </div>
        </div>

        <div v-if="candidateProfile.educations?.length" class="stack-xs">
          <span class="field__label">{{ t('ui.egitim_113u') }}</span>
          <div v-for="edu in candidateProfile.educations" :key="edu.id" class="small">
            <strong>{{ edu.school }}</strong>
            <span v-if="edu.degree || edu.fieldOfStudy" class="muted"> · {{ [edu.degree, edu.fieldOfStudy].filter(Boolean).join(' · ') }}</span>
          </div>
        </div>

        <div v-if="candidateProfile.linkedinUrl || candidateProfile.githubUrl || candidateProfile.portfolioUrl" style="display: flex; gap: 12px; flex-wrap: wrap">
          <a v-if="candidateProfile.linkedinUrl" :href="candidateProfile.linkedinUrl" target="_blank" rel="noopener noreferrer" class="text-link small">LinkedIn</a>
          <a v-if="candidateProfile.githubUrl" :href="candidateProfile.githubUrl" target="_blank" rel="noopener noreferrer" class="text-link small">GitHub</a>
          <a v-if="candidateProfile.portfolioUrl" :href="candidateProfile.portfolioUrl" target="_blank" rel="noopener noreferrer" class="text-link small">{{ t('ui.portfolyo_1foz') }}</a>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<style scoped>
.conversation-search-wrap {
  position: relative;
}

.conversation-search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  height: 36px;
  border-radius: 11px;
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--muted);
  transition: border-color 140ms ease, background 140ms ease, box-shadow 140ms ease;
}

.applicant-suggest-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 20;
  background: var(--surface-elevated);
  border: 1px solid var(--line-strong);
  border-radius: 12px;
  box-shadow: var(--shadow-lg);
  padding: 6px;
  max-height: 268px;
  overflow-y: auto;
}

.applicant-suggest-menu__head {
  padding: 4px 8px 6px;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  color: var(--muted);
}

.applicant-suggest-menu__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.applicant-suggest-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 8px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.applicant-suggest-row__avatar {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  background: var(--surface-2);
  border: 1px solid var(--line);
  color: var(--ink-2);
  font-size: 0.75rem;
  font-weight: 700;
}

.applicant-suggest-row__body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.applicant-suggest-row__name {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.applicant-suggest-row__email {
  font-size: 0.74rem;
  color: var(--accent);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.applicant-suggest-row__job {
  font-size: 0.72rem;
  color: var(--muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.conversation-search:focus-within {
  border-color: var(--accent);
  background: var(--surface);
  color: var(--ink);
}

.conversation-search__input {
  width: 100%;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 0.86rem;
  outline: none;
}

.conversation-search__input::placeholder {
  color: var(--muted);
}

.messages-empty {
  flex: 1;
  min-height: 160px;
  display: grid;
  place-items: center;
  text-align: center;
  padding: 24px;
}

.messages-empty p {
  margin: 0;
}

.message-cluster:focus-within .message-actions {
  pointer-events: auto;
}

.message-cluster:focus-within .message-actions__tray {
  opacity: 1;
  transform: translate3d(0, 0, 0) scale(1);
}

@media (hover: none) {
  .message-cluster .message-actions {
    pointer-events: auto;
  }

  .message-cluster .message-actions__tray {
    opacity: 0.85;
    transform: translate3d(0, 0, 0) scale(1);
  }
}
</style>
