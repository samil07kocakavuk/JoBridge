<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps({
  modelValue: { type: [String, Number, Boolean], default: '' },
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: 'Seçin' },
  disabled: { type: Boolean, default: false },
  compact: { type: Boolean, default: false },
  searchable: { type: Boolean, default: false },
  searchPlaceholder: { type: String, default: 'Ara…' },
  ariaLabel: { type: String, default: '' }
});

const emit = defineEmits(['update:modelValue', 'change']);

const open = ref(false);
const query = ref('');
const triggerRef = ref(null);
const popoverRef = ref(null);
const searchRef = ref(null);
const popoverStyle = ref({});

const normalizedOptions = computed(() =>
  (props.options ?? []).map((opt) =>
    typeof opt === 'object' && opt !== null
      ? { label: String(opt.label ?? opt.value ?? ''), value: opt.value, disabled: Boolean(opt.disabled) }
      : { label: String(opt), value: opt, disabled: false }
  )
);

const filteredOptions = computed(() => {
  const q = query.value.trim().toLocaleLowerCase('tr-TR');
  if (!props.searchable || !q) return normalizedOptions.value;
  return normalizedOptions.value.filter((opt) => opt.label.toLocaleLowerCase('tr-TR').includes(q));
});

const selectedOption = computed(
  () => normalizedOptions.value.find((opt) => opt.value === props.modelValue) ?? null
);

const displayLabel = computed(() => selectedOption.value?.label || props.placeholder);
const isPlaceholder = computed(() => !selectedOption.value || selectedOption.value.value === '');

function updatePosition() {
  const trigger = triggerRef.value;
  if (!trigger) return;
  const rect = trigger.getBoundingClientRect();
  const margin = 8;
  const maxPopH = 280;
  const spaceBelow = window.innerHeight - rect.bottom - margin;
  const openAbove = spaceBelow < 180 && rect.top > spaceBelow;
  const minW = Math.max(rect.width, 160);
  const clampedLeft = Math.min(rect.left, Math.max(margin, window.innerWidth - minW - margin));

  if (openAbove) {
    popoverStyle.value = {
      position: 'fixed',
      left: `${clampedLeft}px`,
      bottom: `${window.innerHeight - rect.top + 6}px`,
      minWidth: `${minW}px`,
      maxWidth: `min(340px, calc(100vw - 16px))`,
      maxHeight: `${Math.min(maxPopH, rect.top - margin)}px`
    };
  } else {
    popoverStyle.value = {
      position: 'fixed',
      left: `${clampedLeft}px`,
      top: `${rect.bottom + 6}px`,
      minWidth: `${minW}px`,
      maxWidth: `min(340px, calc(100vw - 16px))`,
      maxHeight: `${Math.min(maxPopH, spaceBelow)}px`
    };
  }
}

async function openMenu() {
  if (props.disabled) return;
  open.value = true;
  query.value = '';
  await nextTick();
  updatePosition();
  if (props.searchable) {
    await nextTick();
    searchRef.value?.focus();
  }
}

function closeMenu() {
  open.value = false;
  query.value = '';
}

function toggle() {
  if (open.value) closeMenu();
  else openMenu();
}

async function choose(option) {
  if (option.disabled) return;
  emit('update:modelValue', option.value);
  await nextTick();
  emit('change', option.value);
  closeMenu();
}

function handleOutside(event) {
  if (!open.value) return;
  const target = event.target;
  if (triggerRef.value?.contains(target) || popoverRef.value?.contains(target)) return;
  closeMenu();
}

function handleKeydown(event) {
  if (open.value && event.key === 'Escape') {
    event.stopPropagation();
    closeMenu();
    triggerRef.value?.focus();
  }
}

function handleViewportChange(event) {
  if (!open.value) return;
  if (event?.type === 'scroll' && popoverRef.value?.contains(event.target)) return;
  updatePosition();
}

watch(open, (isOpen) => {
  if (typeof document === 'undefined') return;
  if (isOpen) {
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKeydown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
  } else {
    document.removeEventListener('mousedown', handleOutside);
    window.removeEventListener('keydown', handleKeydown);
    window.removeEventListener('resize', handleViewportChange);
    window.removeEventListener('scroll', handleViewportChange, true);
  }
});

onBeforeUnmount(() => {
  if (typeof document === 'undefined') return;
  document.removeEventListener('mousedown', handleOutside);
  window.removeEventListener('keydown', handleKeydown);
  window.removeEventListener('resize', handleViewportChange);
  window.removeEventListener('scroll', handleViewportChange, true);
});
</script>

<template>
  <button
    ref="triggerRef"
    type="button"
    class="sliding-select__trigger"
    :class="{ 'is-open': open, 'is-compact': compact, 'is-placeholder': isPlaceholder }"
    :disabled="disabled"
    :aria-label="ariaLabel || displayLabel"
    :aria-expanded="open"
    aria-haspopup="listbox"
    @click="toggle"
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
          <input
            ref="searchRef"
            v-model="query"
            type="search"
            class="sliding-select__search-input"
            :placeholder="searchPlaceholder"
            @keydown.esc.stop="closeMenu"
          />
        </div>
        <div
          v-sliding-menu="{ selector: '.sliding-select__option', radius: '10px' }"
          class="sliding-select__list"
          role="listbox"
        >
          <p v-if="!filteredOptions.length" class="sliding-select__empty">Sonuç bulunamadı</p>
          <button
            v-for="option in filteredOptions"
            :key="String(option.value)"
            type="button"
            role="option"
            :disabled="option.disabled"
            :aria-selected="option.value === modelValue"
            class="sliding-select__option"
            :class="{ 'is-selected': option.value === modelValue }"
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
