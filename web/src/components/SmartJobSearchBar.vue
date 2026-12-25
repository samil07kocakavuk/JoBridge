<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useJobSearchHistory } from '../composables/useJobSearchHistory';

const props = defineProps({
  modelValue: { type: String, default: undefined },
  placeholder: {
    type: String,
    default: 'Pozisyon, şirket, şehir, yetkinlik, maaş veya çalışma şekli ara…'
  },
  ariaLabel: {
    type: String,
    default: 'Pozisyon, şirket, şehir, yetkinlik, maaş veya çalışma şekli ara'
  },
  buttonLabel: { type: String, default: 'İlan Ara' },
  disabled: { type: Boolean, default: false },
  variant: { type: String, default: 'default' }
});

const emit = defineEmits(['update:modelValue', 'search']);

const localQuery = ref('');
const searchFocus = ref(false);
const searchCapsuleRef = ref(null);

const { searchHistory, saveSearchHistory, removeSearchHistoryItem } = useJobSearchHistory();

const queryValue = computed({
  get: () => (props.modelValue !== undefined ? props.modelValue : localQuery.value),
  set: (value) => {
    if (props.modelValue !== undefined) {
      emit('update:modelValue', value);
    } else {
      localQuery.value = value;
    }
  }
});

const filteredHistory = computed(() => {
  const q = queryValue.value.trim().toLocaleLowerCase('tr-TR');
  if (!q) return searchHistory.value;
  return searchHistory.value.filter((item) => item.toLocaleLowerCase('tr-TR').includes(q));
});

function submitSearch() {
  searchFocus.value = false;
  const clean = queryValue.value.trim();
  if (clean) saveSearchHistory(clean);
  emit('search', clean);
}

function selectSuggestion(item) {
  queryValue.value = item;
  searchFocus.value = false;
  saveSearchHistory(item);
  emit('search', item);
}

function handleDocumentMouseDown(event) {
  if (searchFocus.value && searchCapsuleRef.value && !searchCapsuleRef.value.contains(event.target)) {
    searchFocus.value = false;
  }
}

onMounted(() => {
  document.addEventListener('mousedown', handleDocumentMouseDown);
});

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', handleDocumentMouseDown);
});
</script>

<template>
  <div
    ref="searchCapsuleRef"
    class="search-capsule-wrap"
    :class="{ 'search-capsule-wrap--hero': variant === 'hero' }"
  >
    <form
      class="search-capsule search-capsule--single"
      :class="{ 'search-capsule--hero': variant === 'hero' }"
      role="search"
      @submit.prevent="submitSearch"
    >
      <label class="search-capsule__field">
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="m21 21-4.3-4.3" />
        </svg>
        <input
          v-model="queryValue"
          class="search-capsule__input"
          type="search"
          :aria-label="ariaLabel"
          :placeholder="placeholder"
          @focus="searchFocus = true"
        />
      </label>

      <button type="submit" class="btn btn--primary search-capsule__submit" :disabled="disabled">
        {{ buttonLabel }}
      </button>
    </form>

    <Transition name="jf-pop">
      <div
        v-if="searchFocus && filteredHistory.length"
        v-sliding-menu="{ selector: '.search-history-row', radius: '10px' }"
        class="search-history-popover"
        @mousedown.prevent
      >
        <div class="search-history-popover__head">
          <span class="small muted">Son aramalar</span>
        </div>
        <div
          v-for="item in filteredHistory"
          :key="item"
          class="search-history-row"
          @click="selectSuggestion(item)"
        >
          <span class="search-history-row__text">
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <polyline points="12 7 12 12 15 14" />
            </svg>
            <span>{{ item }}</span>
          </span>
          <button
            type="button"
            class="search-history-row__del"
            aria-label="Arama geçmişinden kaldır"
            @click.stop="removeSearchHistoryItem(item)"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.search-capsule-wrap {
  position: relative;
}

.search-capsule-wrap--hero {
  width: 100%;
  max-width: 680px;
  margin-top: 28px;
  text-align: left;
  z-index: 30;
}

.search-capsule--hero {
  background: var(--surface-elevated);
  border-color: var(--line-strong);
  box-shadow: 0 0 0 0 transparent, var(--shadow-lg);
}

.search-capsule--hero:hover:not(:focus-within) {
  border-color: var(--muted);
}

.search-capsule--hero:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft), var(--shadow-lg);
}

.search-history-popover {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 75;
  padding: 6px;
  border-radius: var(--radius-surface);
  border: 1px solid var(--line-strong);
  background: var(--surface);
  box-shadow: var(--shadow-md);
}

.search-history-popover__head {
  padding: 4px 10px 6px;
}

.search-history-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  min-height: 34px;
  border-radius: var(--radius-control-sm);
  cursor: pointer;
  transition: background 140ms ease;
}

.search-history-row:hover {
  background: var(--surface-2);
}

.search-history-popover.sliding-menu-host > .search-history-row:hover {
  background: transparent;
}

.search-history-row__text {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 0.86rem;
  line-height: 1.25;
  color: var(--ink);
}

.search-history-row__text svg {
  flex-shrink: 0;
  display: block;
}

.search-history-row__del {
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  padding: 0;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  transition: color 160ms var(--ease), background-color 160ms var(--ease);
}

@media (hover: hover) {
  .search-history-row__del:hover {
    color: var(--ink);
    background: var(--surface-2);
  }
}
</style>
