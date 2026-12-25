<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useJobSearchHistory } from '../composables/useJobSearchHistory';
import { useLocale } from '../composables/useLocale';

let nextSearchBarId = 0;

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

const listboxId = `smart-search-history-${++nextSearchBarId}`;
const { locale } = useLocale();
const localQuery = ref('');
const searchFocus = ref(false);
const activeHistoryIndex = ref(-1);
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
  const loc = locale.value === 'tr' ? 'tr-TR' : undefined;
  const q = queryValue.value.trim().toLocaleLowerCase(loc);
  if (!q) return searchHistory.value;
  return searchHistory.value.filter((item) => item.toLocaleLowerCase(loc).includes(q));
});

watch(filteredHistory, (items) => {
  if (!items.length || activeHistoryIndex.value >= items.length) {
    activeHistoryIndex.value = -1;
  }
});

function closeSuggestions() {
  searchFocus.value = false;
  activeHistoryIndex.value = -1;
}

function submitSearch() {
  closeSuggestions();
  const clean = queryValue.value.trim();
  if (clean) saveSearchHistory(clean);
  emit('search', clean);
}

function selectSuggestion(item) {
  queryValue.value = item;
  closeSuggestions();
  saveSearchHistory(item);
  emit('search', item);
}

function onInputFocus() {
  searchFocus.value = true;
}

function onInputBlur(event) {
  const nextTarget = event?.relatedTarget;
  if (nextTarget && searchCapsuleRef.value?.contains(nextTarget)) return;
  closeSuggestions();
}

function onInputKeydown(event) {
  const list = filteredHistory.value;
  if (event.key === 'Escape') {
    if (searchFocus.value) {
      event.preventDefault();
      closeSuggestions();
    }
    return;
  }
  if (!list.length) return;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    searchFocus.value = true;
    activeHistoryIndex.value = (activeHistoryIndex.value + 1) % list.length;
    return;
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault();
    searchFocus.value = true;
    activeHistoryIndex.value =
      activeHistoryIndex.value <= 0 ? list.length - 1 : activeHistoryIndex.value - 1;
    return;
  }
  if (event.key === 'Home' && searchFocus.value) {
    event.preventDefault();
    activeHistoryIndex.value = 0;
    return;
  }
  if (event.key === 'End' && searchFocus.value) {
    event.preventDefault();
    activeHistoryIndex.value = list.length - 1;
    return;
  }
  if (event.key === 'Enter' && searchFocus.value && activeHistoryIndex.value >= 0) {
    const chosen = list[activeHistoryIndex.value];
    if (chosen !== undefined) {
      event.preventDefault();
      selectSuggestion(chosen);
    }
  }
}

function handleDocumentMouseDown(event) {
  if (searchFocus.value && searchCapsuleRef.value && !searchCapsuleRef.value.contains(event.target)) {
    closeSuggestions();
  }
}

function handleDocumentKeydown(event) {
  if (event.key === 'Escape' && searchFocus.value) {
    event.preventDefault();
    closeSuggestions();
  }
}

onMounted(() => {
  document.addEventListener('mousedown', handleDocumentMouseDown);
  document.addEventListener('keydown', handleDocumentKeydown);
});

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', handleDocumentMouseDown);
  document.removeEventListener('keydown', handleDocumentKeydown);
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
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="Boolean(searchFocus && filteredHistory.length)"
          :aria-controls="listboxId"
          :aria-activedescendant="activeHistoryIndex >= 0 ? `${listboxId}-opt-${activeHistoryIndex}` : undefined"
          :aria-label="ariaLabel"
          :placeholder="placeholder"
          @focus="onInputFocus"
          @blur="onInputBlur"
          @keydown="onInputKeydown"
        />
      </label>

      <button type="submit" class="btn btn--primary search-capsule__submit" :disabled="disabled">
        {{ buttonLabel }}
      </button>
    </form>

    <Transition name="jf-pop">
      <div
        v-if="searchFocus && filteredHistory.length"
        :id="listboxId"
        v-sliding-menu="{ selector: '.search-history-row', radius: '10px' }"
        class="search-history-popover"
        role="listbox"
        aria-label="Son aramalar"
        @mousedown.prevent
        @keydown.escape.prevent="closeSuggestions"
      >
        <div class="search-history-popover__head">
          <span class="small muted">Son aramalar</span>
        </div>
        <div
          v-for="(item, index) in filteredHistory"
          :key="item"
          class="search-history-row"
          :class="{ 'is-active': index === activeHistoryIndex }"
        >
          <button
            :id="`${listboxId}-opt-${index}`"
            type="button"
            role="option"
            :aria-selected="index === activeHistoryIndex"
            class="search-history-row__btn"
            @mouseenter="activeHistoryIndex = index"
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
          </button>
          <button
            type="button"
            class="search-history-row__del"
            :aria-label="`${item} aramasını geçmişten kaldır`"
            @click="removeSearchHistoryItem(item)"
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
  gap: 6px;
  padding: 2px 6px 2px 2px;
  min-height: 34px;
  border-radius: var(--radius-control-sm);
  transition: background 140ms ease;
}

.search-history-row:hover,
.search-history-row.is-active {
  background: var(--surface-2);
}

.search-history-popover.sliding-menu-host > .search-history-row:hover {
  background: transparent;
}

.search-history-popover.sliding-menu-host > .search-history-row.is-active {
  background: var(--surface-2);
}

.search-history-row__btn {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  padding: 5px 8px;
  border: 0;
  border-radius: var(--radius-control-sm);
  background: transparent;
  text-align: left;
  cursor: pointer;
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

.search-history-row__text span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
