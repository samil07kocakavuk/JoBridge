<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../api';
import { subscribeRealtime } from '../realtime';
import { useLocale } from '../composables/useLocale';

const emit = defineEmits(['close']);
const router = useRouter();
const { t } = useLocale();

const notifications = ref([]);
const loading = ref(true);
const markingAll = ref(false);
let offRealtime = null;

const unreadCount = computed(() => notifications.value.filter((item) => !item.readAt).length);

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
      emit('close');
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
    ElMessage.success(t('notifications.marked'));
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
  <div class="notifications-popover" role="dialog" aria-label="Bildirimler">
    <div class="notifications-popover__head">
      <div class="notifications-popover__title">
        <strong>{{ t('notifications.title') }}</strong>
        <span v-if="unreadCount" class="notifications-popover__count">{{ unreadCount }}</span>
      </div>
      <button
        type="button"
        class="notifications-popover__mark"
        :disabled="markingAll || !unreadCount"
        @click="markAll"
      >
        {{ markingAll ? t('notifications.marking') : t('notifications.markAll') }}
      </button>
    </div>

    <div class="notifications-popover__body">
      <div v-if="loading" class="notifications-popover__loading">
        <div class="skeleton skeleton--row"></div>
        <div class="skeleton skeleton--row"></div>
        <div class="skeleton skeleton--row"></div>
      </div>

      <div v-else-if="!notifications.length" class="notifications-popover__empty">
        <strong>{{ t('notifications.emptyTitle') }}</strong>
        <p>{{ t('notifications.emptyText') }}</p>
      </div>

      <div v-else class="notification-list notifications-popover__list">
        <button
          v-for="notification in notifications"
          :key="notification.id"
          type="button"
          class="notification-row"
          :class="{ 'is-unread': !notification.readAt }"
          @click="open(notification)"
        >
          <span class="notification-row__dot" :class="{ 'is-read': notification.readAt }" aria-hidden="true"></span>
          <span class="notification-row__body">
            <span class="notification-row__title">{{ notification.title }}</span>
            <span class="notification-row__text">{{ notification.body }}</span>
          </span>
          <span class="notification-row__date">{{ formatDate(notification.createdAt) }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
