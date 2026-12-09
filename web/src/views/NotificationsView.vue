<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../api';
import PageHeader from '../components/PageHeader.vue';
import EmptyState from '../components/EmptyState.vue';
import { subscribeRealtime } from '../realtime';

const router = useRouter();
const notifications = ref([]);
const loading = ref(true);
const markingAll = ref(false);
let offRealtime = null;

function formatDate(value) {
  if (!value) return '';
  return new Date(value).toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

async function load() {
  loading.value = true;
  try {
    notifications.value = await listNotifications();
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    loading.value = false;
  }
}

async function open(notification) {
  try {
    if (!notification.readAt) {
      await markNotificationRead(notification.id);
      notification.readAt = new Date().toISOString();
      window.dispatchEvent(new Event('notifications:refresh'));
    }
    if (notification.link) {
      router.push(notification.link);
    }
  } catch (error) {
    ElMessage.error(error.message);
  }
}

async function markAll() {
  markingAll.value = true;
  try {
    await markAllNotificationsRead();
    await load();
    window.dispatchEvent(new Event('notifications:refresh'));
    ElMessage.success('Bildirimler okundu');
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    markingAll.value = false;
  }
}

onMounted(async () => {
  await load();
  offRealtime = subscribeRealtime(({ event, data }) => {
    if (event !== 'notification.created' || !data) return;
    if (!notifications.value.some((item) => item.id === data.id)) {
      notifications.value = [data, ...notifications.value];
    }
  });
});

onBeforeUnmount(() => {
  if (offRealtime) offRealtime();
});
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="Masa / Bildirimler"
      title="Bildirimler"
      lead="Başvuru, durum değişikliği, mesaj ve teknik test hareketleri."
    >
      <template #actions>
        <button type="button" class="btn btn--ghost" @click="markAll" :disabled="markingAll">
          {{ markingAll ? 'İşleniyor…' : 'Tümünü okundu yap' }}
        </button>
        <router-link to="/messages" class="btn btn--primary">Mesajlar</router-link>
      </template>
    </PageHeader>

    <div v-if="loading" class="stack-sm">
      <div class="skeleton skeleton--row"></div>
      <div class="skeleton skeleton--row"></div>
    </div>

    <EmptyState
      v-else-if="!notifications.length"
      index="BİLDİRİM"
      title="Masa sessiz."
      text="Yeni başvuru, mesaj veya durum değişikliği olduğunda burada görünecek."
    />

    <div v-else class="notification-list">
      <button
        v-for="notification in notifications"
        :key="notification.id"
        type="button"
        class="notification-row"
        :class="{ 'is-unread': !notification.readAt }"
        @click="open(notification)"
      >
        <span class="notification-row__dot" aria-hidden="true"></span>
        <span class="notification-row__body">
          <span class="notification-row__title">{{ notification.title }}</span>
          <span class="notification-row__text">{{ notification.body }}</span>
        </span>
        <span class="notification-row__date">{{ formatDate(notification.createdAt) }}</span>
      </button>
    </div>
  </div>
</template>
