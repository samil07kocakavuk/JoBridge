<script setup>
import { useLocale } from '../composables/useLocale';
import { computed, ref, unref } from 'vue';

const props = defineProps({
  cropper: { type: Object, required: true },
  alt: { type: String, default: 'Görsel kırpma önizleme' },
  emptyText: { type: String, default: 'Görseli buraya sürükle veya seç' },
  emptyHint: { type: String, default: 'JPG, PNG, WEBP · maks 3 MB' },
  sliderLabel: { type: String, default: 'Daire boyutu' },
  shape: { type: String, default: 'circle' },
  accept: { type: String, default: 'image/jpeg,image/png,image/webp' },
  flipId: { type: String, default: '' },
  disabled: { type: Boolean, default: false }
});

const fileInputRef = ref(null);
const sliderId = `crop-slider-${Math.random().toString(36).slice(2, 8)}`;

const previewUrl = computed(() => unref(props.cropper.cropPreviewUrl));
const hasError = computed(() => unref(props.cropper.cropError));
const dragOver = computed(() => unref(props.cropper.photoDragOver));
const bounds = computed(() => props.cropper.cropBounds);
const cropRect = computed(() => props.cropper.crop);

const maxSliderSize = computed(() => {
  const minDim = Math.min(bounds.value.width || 240, bounds.value.height || 240);
  return Math.max(64, Math.floor(minDim));
});

function openFilePicker() {
  if (props.disabled) return;
  fileInputRef.value?.click();
}

function onFileChange(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (file) {
    props.cropper.loadSelectedFile(file);
  }
}

function onDragOver() {
  props.cropper.onDragOver?.();
}

function onDragLeave() {
  props.cropper.onDragLeave?.();
}

defineExpose({ openFilePicker });

const { t } = useLocale();
</script>

<template>
  <div class="photo-editor">
    <label for="image-cropper-file" class="sr-only">Fotoğraf seç</label>
    <input
      id="image-cropper-file"
      ref="fileInputRef"
      type="file"
      :accept="accept"
      hidden
      @change="onFileChange"
    />

    <div
      class="photo-editor__stage"
      :class="{ 'is-drag-over': dragOver }"
      @dragover.prevent="onDragOver"
      @dragleave.prevent="onDragLeave"
      @drop.prevent="cropper.onDrop"
    >
      <div
        v-if="previewUrl && !hasError"
        :data-flip-id="flipId || undefined"
        class="photo-editor__canvas-wrap"
        @wheel="cropper.onCropWheel"
      >
        <img
          :ref="cropper.bindImgRef"
          :src="previewUrl"
          :alt="alt"
          crossorigin="anonymous"
          class="photo-editor__img"
          draggable="false"
          @load="cropper.onCropImageLoad"
          @error="cropper.onCropImageError"
        />
        <div
          class="crop-circle"
          :class="{ 'crop-circle--square': shape === 'square' }"
          :style="{
            left: `${cropRect.x}px`,
            top: `${cropRect.y}px`,
            width: `${cropRect.size}px`,
            height: `${cropRect.size}px`
          }"
          @pointerdown="cropper.startCropDrag"
        >
          <span
            class="crop-circle__resize"
            :title="t('ui.boyutu_ayarla_1kh0')"
            @pointerdown.stop="cropper.startCropResize"
          ></span>
        </div>
      </div>

      <button
        v-else
        type="button"
        class="photo-editor__empty"
        :disabled="disabled"
        @click="openFilePicker"
      >
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
        <span>{{ hasError ? 'Görsel yüklenemedi. Yeni bir dosya seçin.' : emptyText }}</span>
        <small>{{ emptyHint }}</small>
      </button>
    </div>

    <div class="photo-editor__controls">
      <slot name="controls-top" :open-file-picker="openFilePicker"></slot>

      <div v-if="previewUrl && !hasError" class="field">
        <label :for="sliderId" class="field__label">{{ sliderLabel }}</label>
        <input
          :id="sliderId"
          type="range"
          class="crop-slider"
          :min="Math.min(64, maxSliderSize)"
          :max="maxSliderSize"
          step="1"
          :value="Math.round(cropRect.size)"
          @input="cropper.onCropSliderInput"
          @change="cropper.onCropSliderInput"
        />
      </div>

      <slot name="controls-bottom" :open-file-picker="openFilePicker"></slot>
    </div>
  </div>
</template>

<style scoped>
.photo-editor {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
  gap: 18px;
  align-items: stretch;
  padding-right: 40px;
  min-width: 0;
}

@media (max-width: 680px) {
  .photo-editor {
    grid-template-columns: 1fr;
    padding-right: 0;
  }
}

.photo-editor__stage {
  position: relative;
  min-width: 0;
  min-height: 220px;
  border-radius: var(--radius-sm);
  border: 1.5px dashed var(--line-strong);
  background: var(--surface-2);
  display: grid;
  place-items: center;
  overflow: hidden;
  transition: border-color 150ms ease, background 150ms ease;
}

.photo-editor__stage.is-drag-over {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.photo-editor__canvas-wrap {
  position: relative;
  display: inline-block;
  max-width: 100%;
  max-height: 300px;
  overflow: hidden;
  user-select: none;
  touch-action: none;
}

.photo-editor__img {
  display: block;
  max-width: 100%;
  max-height: 300px;
  width: auto;
  height: auto;
  object-fit: contain;
}

.crop-circle {
  position: absolute;
  border-radius: 50%;
  border: 2px solid #ffffff;
  box-shadow: 0 0 0 9999px rgba(9, 13, 22, 0.64);
  cursor: grab;
  touch-action: none;
}

.crop-circle:active {
  cursor: grabbing;
}

.crop-circle--square {
  border-radius: 14px;
}

.crop-circle__resize {
  position: absolute;
  right: 8%;
  bottom: 8%;
  z-index: 3;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--accent);
  border: 2px solid #ffffff;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.35);
  cursor: nwse-resize;
  touch-action: none;
}

.crop-circle--square .crop-circle__resize {
  right: -5px;
  bottom: -5px;
}

.photo-editor__empty {
  width: 100%;
  height: 100%;
  min-height: 220px;
  border: 0;
  background: transparent;
  color: var(--ink-2);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 20px;
  cursor: pointer;
  text-align: center;
  font: inherit;
}

.photo-editor__empty:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.photo-editor__empty small {
  color: var(--muted);
}

.photo-editor__controls {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 12px;
  min-width: 0;
}

.crop-slider {
  width: 100%;
  accent-color: var(--accent);
}
</style>
