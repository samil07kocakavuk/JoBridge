<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  listConversations,
  listMessages,
  markConversationRead,
  sendMessage,
  startConversation
} from '../api';
import { useAuthStore } from '../stores/auth';
import { subscribeRealtime } from '../realtime';

const auth = useAuthStore();
const route = useRoute();

const conversations = ref([]);
const selectedId = ref('');
const searchQuery = ref('');
const messages = ref([]);
const body = ref('');
const loading = ref(true);
const threadLoading = ref(false);
const sending = ref(false);
let poll = null;
let offRealtime = null;

const selected = computed(
  () => conversations.value.find((conversation) => conversation.id === selectedId.value) ?? null
);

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

function otherName(conversation) {
  return auth.isEmployer ? conversation.candidateName || conversation.candidateEmail : conversation.employerName || conversation.employerEmail;
}

function otherLabel(conversation) {
  return auth.isEmployer ? 'Aday' : 'İşveren';
}

function formatDate(value) {
  if (!value) return '';
  return new Date(value).toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function isMine(message) {
  return message.senderId === auth.user?.id;
}

async function loadConversations() {
  const data = await listConversations();
  conversations.value = data;
  if (selectedId.value && !data.some((conversation) => conversation.id === selectedId.value)) {
    selectedId.value = data[0]?.id ?? '';
  }
  if (!selectedId.value && data.length) {
    selectedId.value = data[0].id;
  }
}

async function loadThread() {
  if (!selectedId.value) {
    messages.value = [];
    return;
  }
  threadLoading.value = true;
  try {
    messages.value = await listMessages(selectedId.value);
    await markConversationRead(selectedId.value);
    const current = conversations.value.find((item) => item.id === selectedId.value);
    if (current) current.unread = 0;
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    threadLoading.value = false;
  }
}

async function selectConversation(id) {
  selectedId.value = id;
  await loadThread();
  await loadConversations();
}

async function ensureConversation() {
  if (route.query.applicationId || route.query.jobId) {
    try {
      const target = route.query.applicationId
        ? { applicationId: String(route.query.applicationId) }
        : { jobId: String(route.query.jobId) };
      const conversation = await startConversation(target);
      await loadConversations();
      selectedId.value = conversation.id;
      await loadThread();
    } catch (error) {
      ElMessage.error(error.message);
    }
    return;
  }

  if (route.query.conversationId) {
    selectedId.value = route.query.conversationId;
    await loadThread();
  }
}

async function send() {
  const text = body.value.trim();
  if (!text || !selectedId.value) return;

  sending.value = true;
  try {
    await sendMessage(selectedId.value, text);
    body.value = '';
    await loadThread();
    await loadConversations();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    sending.value = false;
  }
}

async function init() {
  loading.value = true;
  try {
    await loadConversations();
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
    if (route.name === 'messages') ensureConversation();
  }
);

function handleRealtime({ event, data }) {
  if (event !== 'message.created' || !data?.message) return;
  const message = data.message;
  if (message.conversationId === selectedId.value) {
    if (!messages.value.some((item) => item.id === message.id)) messages.value.push(message);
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
  offRealtime = subscribeRealtime(handleRealtime);
  poll = window.setInterval(async () => {
    try {
      await loadConversations();
      if (selectedId.value) {
        messages.value = await listMessages(selectedId.value);
        const current = conversations.value.find((item) => item.id === selectedId.value);
        if (current?.unread) {
          await markConversationRead(selectedId.value);
          current.unread = 0;
        }
      }
    } catch {
      // Polling is best-effort; manual refresh still works.
    }
  }, 15000);
});

onBeforeUnmount(() => {
  if (poll) window.clearInterval(poll);
  if (offRealtime) offRealtime();
});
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
          <div class="conversation-search">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              v-model="searchQuery"
              type="search"
              class="conversation-search__input"
              placeholder="Kişi veya mesaj ara…"
              aria-label="Kişi veya mesaj ara"
            />
          </div>
        </div>

        <div v-if="!filteredConversations.length" class="messages-empty">
          <p class="muted small">{{ conversations.length ? 'Sonuç bulunamadı.' : 'Hiç mesaj yok.' }}</p>
        </div>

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
              <strong>{{ otherName(conversation) }}</strong>
            </span>
            <span v-if="conversation.unread" class="conversation-item__unread">{{ conversation.unread }}</span>
          </span>
          <span class="conversation-item__job">{{ otherLabel(conversation) }} · {{ conversation.jobTitle }}</span>
          <span class="conversation-item__preview">{{ conversation.lastMessage || 'Henüz mesaj yok' }}</span>
          <span class="conversation-item__date">{{ formatDate(conversation.lastMessageAt) }}</span>
        </button>
      </aside>

      <section class="message-thread">
        <template v-if="selected">
          <header class="message-thread__head">
            <div>
              <h2 class="message-thread__title">{{ otherName(selected) }}</h2>
              <p class="mono small muted">{{ otherLabel(selected) }} · {{ selected.jobTitle }}</p>
            </div>
            <span class="mono small muted">{{ selected.jobCompany }}</span>
          </header>

          <div class="message-scroll">
            <div v-if="threadLoading" class="messages-empty">
              <p class="muted small">Yükleniyor…</p>
            </div>
            <div v-else-if="!visibleMessages.length" class="messages-empty">
              <p class="muted small">Hiç mesaj yok.</p>
            </div>

            <div
              v-for="message in visibleMessages"
              :key="message.id"
              class="message"
              :class="{ 'is-mine': isMine(message) }"
            >
              <div class="message__body">{{ message.body }}</div>
              <div class="message__meta">
                {{ isMine(message) ? 'Sen' : otherName(selected) }} · {{ formatDate(message.createdAt) }}
              </div>
            </div>
          </div>

          <form class="message-compose" @submit.prevent="send">
            <textarea
              v-model="body"
              class="textarea"
              rows="2"
              placeholder="Mesajını yaz…"
              @keydown.enter.exact.prevent="send"
            ></textarea>
            <button type="submit" class="btn btn--accent" :disabled="sending || !body.trim()">
              {{ sending ? 'Gönderiliyor…' : 'Gönder' }}
            </button>
          </form>
        </template>

        <div v-else class="messages-empty">
          <p class="muted small">Hiç mesaj yok.</p>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.conversation-search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  height: 36px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--line);
  background: var(--surface-2);
  color: var(--muted);
  transition: border-color 140ms ease, background 140ms ease;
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
</style>
