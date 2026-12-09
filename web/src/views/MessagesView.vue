<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  listConversations,
  listMessages,
  markConversationRead,
  sendMessage,
  startConversation,
  aiRewriteMessage
} from '../api';
import { useAuthStore } from '../stores/auth';
import PageHeader from '../components/PageHeader.vue';
import { subscribeRealtime } from '../realtime';

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();

const conversations = ref([]);
const selectedId = ref('');
const messages = ref([]);
const body = ref('');
const loading = ref(true);
const threadLoading = ref(false);
const sending = ref(false);
const rewriting = ref(false);
let poll = null;
let offRealtime = null;

const selected = computed(
  () => conversations.value.find((conversation) => conversation.id === selectedId.value) ?? null
);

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
  if (route.query.applicationId) {
    try {
      const conversation = await startConversation(route.query.applicationId);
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

async function polishMessage() {
  const text = body.value.trim();
  if (!text) return;
  rewriting.value = true;
  try {
    const result = await aiRewriteMessage(text);
    body.value = result.text;
    ElMessage.success('Mesaj AI ile düzenlendi');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    rewriting.value = false;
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
  <div class="page">
    <PageHeader
      eyebrow="Masa / Mesajlar"
      title="Mesajlar"
      lead="Başvuruya bağlı aday ↔ işveren yazışması. Mesaj gönderince karşı tarafa bildirim düşer."
    >
      <template #actions>
        <button type="button" class="btn btn--ghost" @click="router.push({ name: 'notifications' })">
          Bildirimler
        </button>
      </template>
    </PageHeader>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <div v-else class="messages-layout">
      <aside class="conversation-list">
        <div class="conversation-list__head">
          <span class="mono small muted">{{ conversations.length }} konuşma</span>
        </div>

        <p v-if="!conversations.length" class="muted small" style="padding: 18px">
          Henüz mesajlaşma yok. Bir aday karnesinden “Mesaj” ile başlatabilirsin.
        </p>

        <button
          v-for="conversation in conversations"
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
            <div v-if="threadLoading" class="muted small">Yükleniyor…</div>
            <p v-else-if="!messages.length" class="muted small">Henüz mesaj yok. İlk mesajı yaz.</p>

            <div
              v-for="message in messages"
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
            <div class="compose-tools">
              <button
                type="button"
                class="btn btn--sm btn--ghost"
                :disabled="rewriting || !body.trim()"
                @click="polishMessage"
              >
                {{ rewriting ? 'Düzeltiliyor…' : 'AI ile düzelt' }}
              </button>
            </div>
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

        <div v-else class="empty" style="margin: 24px">
          <p class="empty__index">MESAJ</p>
          <h2>Konuşma seç.</h2>
          <p>Soldaki listeden bir başvuru konuşması aç.</p>
        </div>
      </section>
    </div>
  </div>
</template>
