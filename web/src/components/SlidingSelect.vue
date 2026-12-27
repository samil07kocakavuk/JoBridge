<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useLocale } from '../composables/useLocale';

let nextSelectId = 0;

const props = defineProps({
  modelValue: { type: [String, Number, Boolean], default: '' },
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: 'Seçin' },
  disabled: { type: Boolean, default: false },
  compact: { type: Boolean, default: false },
  searchable: { type: Boolean, default: false },
  clearable: { type: Boolean, default: false },
  searchPlaceholder: { type: String, default: 'Ara…' },
  ariaLabel: { type: String, default: '' }
});

const emit = defineEmits(['update:modelValue', 'change', 'search']);

const selectId = `sliding-select-${++nextSelectId}`;
const { locale } = useLocale();
const open = ref(false);
const query = ref('');
const highlightedIndex = ref(-1);
const triggerRef = ref(null);
const popoverRef = ref(null);
const searchRef = ref(null);
const optionRefs = ref([]);
const popoverStyle = ref({});

const normalizedOptions = computed(() =>
  (props.options ?? []).map((opt) =>
    typeof opt === 'object' && opt !== null
      ? { label: String(opt.label ?? opt.value ?? ''), value: opt.value, disabled: Boolean(opt.disabled) }
      : { label: String(opt), value: opt, disabled: false }
  )
);

const filteredOptions = computed(() => {
  const loc = locale.value === 'tr' ? 'tr-TR' : undefined;
  const q = query.value.trim().toLocaleLowerCase(loc);
  if (!props.searchable || !q) return normalizedOptions.value;
  return normalizedOptions.value.filter((opt) => opt.label.toLocaleLowerCase(loc).includes(q));
});

const selectedOption = computed(
  () => normalizedOptions.value.find((opt) => opt.value === props.modelValue) ?? null
);

const displayLabel = computed(() => selectedOption.value?.label || props.placeholder);
const isPlaceholder = computed(() => !selectedOption.value || selectedOption.value.value === '');

function firstEnabledIndex(list) {
  return list.findIndex((opt) => !opt.disabled);
}

function lastEnabledIndex(list) {
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (!list[i].disabled) return i;
  }
  return -1;
}

function findNextEnabledIndex(start, delta) {
  const list = filteredOptions.value;
  if (!list.length) return -1;
  let index = start;
  for (let step = 0; step < list.length; step += 1) {
    index = (index + delta + list.length) % list.length;
    if (!list[index].disabled) return index;
  }
  return -1;
}

function scrollHighlightedIntoView(index) {
  const el = optionRefs.value[index];
  el?.scrollIntoView?.({ block: 'nearest' });
}

function setHighlight(index, focusOption = false) {
  highlightedIndex.value = index;
  if (index < 0) return;
  scrollHighlightedIntoView(index);
  if (focusOption && !props.searchable) {
    optionRefs.value[index]?.focus?.({ preventScroll: true });
  }
}

function updatePosition() {
  const trigger = triggerRef.value;
  if (!trigger) return;
  const rect = trigger.getBoundingClientRect();
  const margin = 8;
  const maxPopH = 280;
  const spaceBelow = window.innerHeight - rect.bottom - margin;
  const openAbove = spaceBelow < 180 && rect.top > spaceBelow;
  const minW = Math.max(rect.width, 160);
  const maxW = Math.max(minW, Math.min(Math.max(rect.width, 520), window.innerWidth - margin * 2));
  const popW = popoverRef.value ? Math.min(Math.max(popoverRef.value.offsetWidth, minW), maxW) : minW;
  const clampedLeft = Math.max(margin, Math.min(rect.left, window.innerWidth - popW - margin));

  if (openAbove) {
    popoverStyle.value = {
      position: 'fixed',
      left: `${clampedLeft}px`,
      bottom: `${window.innerHeight - rect.top + 6}px`,
      minWidth: `${minW}px`,
      maxWidth: `calc(100vw - ${margin * 2}px)`,
      maxHeight: `${Math.min(maxPopH, rect.top - margin)}px`
    };
  } else {
    popoverStyle.value = {
      position: 'fixed',
      left: `${clampedLeft}px`,
      top: `${rect.bottom + 6}px`,
      minWidth: `${minW}px`,
      maxWidth: `calc(100vw - ${margin * 2}px)`,
      maxHeight: `${Math.min(maxPopH, spaceBelow)}px`
    };
  }
}

async function openMenu(initialKey = null) {
  if (props.disabled) return;
  open.value = true;
  query.value = '';
  optionRefs.value = [];
  await nextTick();
  updatePosition();

  const list = filteredOptions.value;
  let initialIdx = list.findIndex((opt) => !opt.disabled && opt.value === props.modelValue);
  if (initialKey === 'ArrowDown' || initialKey === 'Home') {
    initialIdx = firstEnabledIndex(list);
  } else if (initialKey === 'ArrowUp' || initialKey === 'End') {
    initialIdx = lastEnabledIndex(list);
  } else if (initialIdx < 0) {
    initialIdx = firstEnabledIndex(list);
  }

  if (props.searchable) {
    highlightedIndex.value = initialIdx;
    await nextTick();
    searchRef.value?.focus();
    if (initialIdx >= 0) scrollHighlightedIntoView(initialIdx);
  } else {
    await nextTick();
    setHighlight(initialIdx, true);
  }
  await nextTick();
  updatePosition();
}

function closeMenu(restoreFocus = false) {
  open.value = false;
  query.value = '';
  highlightedIndex.value = -1;
  if (restoreFocus) {
    nextTick(() => triggerRef.value?.focus());
  }
}

function toggle() {
  if (open.value) closeMenu();
  else void openMenu();
}

async function choose(option) {
  if (!option || option.disabled) return;
  emit('update:modelValue', option.value);
  await nextTick();
  emit('change', option.value);
  closeMenu(true);
}

async function clearValue() {
  if (props.disabled) return;
  emit('update:modelValue', '');
  await nextTick();
  emit('change', '');
  closeMenu(false);
}

function handleTriggerKeydown(event) {
  if (props.disabled) return;
  if (!open.value && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    void openMenu(event.key);
  }
}

function handleOutside(event) {
  if (!open.value) return;
  const target = event.target;
  if (triggerRef.value?.contains(target) || popoverRef.value?.contains(target)) return;
  closeMenu();
}

function handleKeydown(event) {
  if (!open.value) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeMenu(true);
    return;
  }
  if (event.key === 'Tab') {
    closeMenu(false);
    return;
  }
  const list = filteredOptions.value;
  if (!list.length) return;

  if (event.key === 'ArrowDown') {
    event.preventDefault();
    const start = highlightedIndex.value < 0 ? -1 : highlightedIndex.value;
    setHighlight(findNextEnabledIndex(start, 1), true);
    return;
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault();
    const start = highlightedIndex.value < 0 ? 0 : highlightedIndex.value;
    setHighlight(findNextEnabledIndex(start, -1), true);
    return;
  }
  if (event.key === 'Home') {
    if (props.searchable && document.activeElement === searchRef.value) return;
    event.preventDefault();
    setHighlight(firstEnabledIndex(list), true);
    return;
  }
  if (event.key === 'End') {
    if (props.searchable && document.activeElement === searchRef.value) return;
    event.preventDefault();
    setHighlight(lastEnabledIndex(list), true);
    return;
  }
  if (event.key === 'Enter') {
    const targetIdx = highlightedIndex.value >= 0 ? highlightedIndex.value : firstEnabledIndex(list);
    if (
      targetIdx >= 0 &&
      (document.activeElement === searchRef.value ||
        document.activeElement === triggerRef.value ||
        popoverRef.value?.contains(document.activeElement))
    ) {
      event.preventDefault();
      void choose(list[targetIdx]);
    }
  }
}

function handleViewportChange(event) {
  if (!open.value) return;
  if (event?.type === 'scroll' && popoverRef.value?.contains(event.target)) return;
  updatePosition();
}

watch(query, (nextQuery) => {
  if (!open.value) return;
  emit('search', nextQuery);
  highlightedIndex.value = firstEnabledIndex(filteredOptions.value);
});

watch(filteredOptions, async (list) => {
  if (!open.value) return;
  optionRefs.value = [];
  if (!list.length) {
    highlightedIndex.value = -1;
  } else if (query.value.trim()) {
    highlightedIndex.value = firstEnabledIndex(list);
  } else if (highlightedIndex.value < 0 || highlightedIndex.value >= list.length || list[highlightedIndex.value]?.disabled) {
    highlightedIndex.value = firstEnabledIndex(list);
  }
  await nextTick();
  updatePosition();
});

watch(open, (isOpen) => {
  if (typeof document === 'undefined') return;
  if (isOpen) {
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('click', handleOutside);
    window.addEventListener('keydown', handleKeydown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
  } else {
    document.removeEventListener('mousedown', handleOutside);
    document.removeEventListener('click', handleOutside);
    window.removeEventListener('keydown', handleKeydown);
    window.removeEventListener('resize', handleViewportChange);
    window.removeEventListener('scroll', handleViewportChange, true);
  }
});

onBeforeUnmount(() => {
  open.value = false;
  if (typeof document === 'undefined') return;
  document.removeEventListener('mousedown', handleOutside);
  document.removeEventListener('click', handleOutside);
  window.removeEventListener('keydown', handleKeydown);
  window.removeEventListener('resize', handleViewportChange);
  window.removeEventListener('scroll', handleViewportChange, true);
});
</script>

<template>
  <div class="sliding-select__control">
    <button
      ref="triggerRef"
      type="button"
      class="sliding-select__trigger"
      :class="{
        'is-open': open,
        'is-compact': compact,
        'is-placeholder': isPlaceholder,
        'has-clear': clearable && !isPlaceholder && !disabled
      }"
      :disabled="disabled"
      :aria-label="ariaLabel || displayLabel"
      :aria-expanded="open"
      :aria-controls="open ? `${selectId}-listbox` : undefined"
      aria-haspopup="listbox"
      @click="toggle"
      @keydown="handleTriggerKeydown"
    >
      <span class="sliding-select__value">{{ displayLabel }}</span>
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="sliding-select__chevron"
        aria-hidden="true"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
    </button>
    <button
      v-if="clearable && !isPlaceholder && !disabled"
      type="button"
      class="sliding-select__clear"
      aria-label="Temizle"
      title="Temizle"
      @click.stop="clearValue"
    >
      ×
    </button>
  </div>

  <Teleport to="body">
    <Transition name="sliding-select-pop">
      <div
        v-if="open"
        ref="popoverRef"
        class="sliding-select__popover"
        :style="popoverStyle"
        @mousedown.stop
      >
        <div v-if="searchable" class="sliding-select__search">
          <label for="sliding-select-search" class="sr-only">Ara</label>
          <input
            id="sliding-select-search"
            ref="searchRef"
            v-model="query"
            type="search"
            class="sliding-select__search-input"
            :placeholder="searchPlaceholder"
            :aria-controls="`${selectId}-listbox`"
            :aria-activedescendant="highlightedIndex >= 0 ? `${selectId}-opt-${highlightedIndex}` : undefined"
            @keydown.esc.stop.prevent="closeMenu(true)"
          />
        </div>
        <div
          :id="`${selectId}-listbox`"
          v-sliding-menu="{ selector: '.sliding-select__option', radius: '10px' }"
          class="sliding-select__list"
          role="listbox"
          :aria-label="ariaLabel || placeholder"
        >
          <p v-if="!filteredOptions.length" class="sliding-select__empty">Sonuç bulunamadı</p>
          <button
            v-for="(option, idx) in filteredOptions"
            :id="`${selectId}-opt-${idx}`"
            :key="String(option.value)"
            :ref="(el) => { if (el) optionRefs[idx] = el; }"
            type="button"
            role="option"
            :disabled="option.disabled"
            :aria-selected="option.value === modelValue"
            class="sliding-select__option"
            :class="{ 'is-selected': option.value === modelValue, 'is-highlighted': idx === highlightedIndex }"
            @mouseenter="highlightedIndex = idx"
            @click="choose(option)"
          >
            <span class="sliding-select__option-label">{{ option.label }}</span>
            <svg
              v-if="option.value === modelValue"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.4"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="m5 12 4 4 10-10" />
            </svg>
          </button>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
