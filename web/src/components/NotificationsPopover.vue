<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import {
  clearNotifications,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../api';
import { subscribeRealtime } from '../realtime';
import { useLocale } from '../composables/useLocale';
import { useDateFormat } from '../composables/useDateFormat';

const emit = defineEmits(['close']);
const router = useRouter();
const { t } = useLocale();
const { formatDateTime } = useDateFormat();

const notifications = ref([]);
const loading = ref(true);
const loadError = ref('');
const markingAll = ref(false);
const clearing = ref(false);
let offRealtime = null;

const unreadCount = computed(() => notifications.value.filter((item) => !item.readAt).length);

function formatDate(value) {
  return formatDateTime(value);
}

async function load() {
  loading.value = true;
  loadError.value = '';
  try {
    notifications.value = await listNotifications();
  } catch (error) {
    loadError.value = error?.message || t('notifications.loadFailed');
    ElMessage.error(loadError.value);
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

async function clearAll() {
  clearing.value = true;
  try {
    await clearNotifications();
    notifications.value = [];
    window.dispatchEvent(new Event('notifications:refresh'));
    ElMessage.success(t('notifications.cleared'));
  } catch (error) {
    ElMessage.error(error.message);
  } finally {
    clearing.value = false;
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
  <div class="notifications-popover" role="dialog" :aria-label="t('notifications.title')">
    <div class="notifications-popover__body">
      <div v-if="loading" class="notifications-popover__loading">
        <div class="skeleton skeleton--row"></div>
        <div class="skeleton skeleton--row"></div>
        <div class="skeleton skeleton--row"></div>
      </div>

      <div v-else-if="loadError" class="notifications-popover__empty">
        <strong>{{ t('notifications.loadFailedTitle') }}</strong>
        <p>{{ loadError }}</p>
        <button type="button" class="btn btn--sm btn--ghost" style="margin-top: 10px" @click="load">
          {{ t('common.retry') }}
        </button>
      </div>

      <div v-else-if="!notifications.length" class="notifications-popover__empty">
        <strong>{{ t('notifications.emptyTitle') }}</strong>
        <p>{{ t('notifications.emptyText') }}</p>
      </div>

      <div
        v-else
        v-sliding-menu="{ selector: '.notification-row', radius: '10px', insetX: 0, insetY: 2 }"
        class="notification-list notifications-popover__list"
      >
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

    <div v-if="!loading && notifications.length" class="notifications-popover__actions">
      <button
        v-if="notifications.length > 1 && unreadCount"
        type="button"
        class="notifications-popover__action"
        :disabled="markingAll"
        @click="markAll"
      >
        {{ markingAll ? t('notifications.marking') : t('notifications.markAll') }}
      </button>
      <button
        type="button"
        class="notifications-popover__action notifications-popover__action--danger"
        :disabled="clearing"
        @click="clearAll"
      >
        {{ clearing ? t('notifications.clearing') : t('notifications.clear') }}
      </button>
    </div>
  </div>
</template>
