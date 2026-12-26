import { nextTick, onBeforeUnmount, reactive, ref } from 'vue';

/**
 * Shared square/circle image cropper state, drag/resize/zoom handlers,
 * ResizeObserver re-measurement, object-URL lifecycle, and canvas export.
 */
export function useImageCrop(options = {}) {
  const {
    maxFileSizeBytes = 3 * 1024 * 1024,
    allowedTypes = ['image/jpeg', 'image/png', 'image/webp'],
    invalidTypeMessage = 'JPG, PNG veya WEBP yükle',
    fileTooLargeMessage = 'Dosya en fazla 3 MB olabilir',
    minCropSize = 64,
    defaultCropRatio = 0.72,
    outputSize = 512,
    outputMimeType = 'image/jpeg',
    outputQuality = 0.92,
    outputFilename = 'cropped-image.jpg',
    onError = null
  } = options;

  const cropImgRef = ref(null);
  const cropPreviewUrl = ref('');
  const cropLocalObjectUrl = ref('');
  const pendingOriginalFile = ref(null);
  const cropHasLocalChanges = ref(false);
  const photoDragOver = ref(false);
  const cropError = ref(false);
  const cropBounds = reactive({ width: 0, height: 0 });
  const crop = reactive({ x: 0, y: 0, size: 160 });

  let cropDragState = null;
  let resizeObserver = null;

  function reportError(message) {
    if (typeof onError === 'function') onError(message);
  }

  function revokeLocalObjectUrl() {
    if (cropLocalObjectUrl.value) {
      URL.revokeObjectURL(cropLocalObjectUrl.value);
      cropLocalObjectUrl.value = '';
    }
  }

  function clampCrop(nextX, nextY, nextSize) {
    const maxW = cropBounds.width || 280;
    const maxH = cropBounds.height || 280;
    const minDim = Math.min(maxW, maxH);
    const minSize = Math.min(minCropSize, Math.max(24, minDim));
    const maxSize = Math.max(minSize, minDim);
    const size = Math.min(Math.max(nextSize, minSize), maxSize);
    const x = Math.min(Math.max(0, nextX), Math.max(0, maxW - size));
    const y = Math.min(Math.max(0, nextY), Math.max(0, maxH - size));
    crop.size = size;
    crop.x = x;
    crop.y = y;
  }

  function measureImageBounds({ resetToDefault = false } = {}) {
    const img = cropImgRef.value;
    if (!img) return;
    const width = img.offsetWidth || img.clientWidth;
    const height = img.offsetHeight || img.clientHeight;
    if (!width || !height) return;

    const prevWidth = cropBounds.width;
    const prevHeight = cropBounds.height;
    cropBounds.width = width;
    cropBounds.height = height;

    if (resetToDefault || !prevWidth || !prevHeight) {
      const defaultSize = Math.max(
        Math.min(minCropSize, Math.min(width, height)),
        Math.round(Math.min(width, height) * defaultCropRatio)
      );
      clampCrop(
        Math.round((width - defaultSize) / 2),
        Math.round((height - defaultSize) / 2),
        defaultSize
      );
      return;
    }

    const scaleX = width / prevWidth;
    const scaleY = height / prevHeight;
    const scaleSize = Math.min(scaleX, scaleY);
    clampCrop(crop.x * scaleX, crop.y * scaleY, crop.size * scaleSize);
  }

  function onCropImageLoad() {
    cropError.value = false;
    measureImageBounds({ resetToDefault: true });
  }

  function onCropImageError() {
    cropError.value = true;
    cropBounds.width = 0;
    cropBounds.height = 0;
  }

  function bindImgRef(el) {
    cropImgRef.value = el || null;
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    if (!el) {
      stopCropPointer();
      return;
    }
    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(() => {
        measureImageBounds({ resetToDefault: false });
      });
      resizeObserver.observe(el);
    }
    if (el.complete && el.naturalWidth > 0) {
      onCropImageLoad();
    }
  }

  function onCropPointerMove(event) {
    if (!cropDragState) return;
    const dx = event.clientX - cropDragState.startX;
    const dy = event.clientY - cropDragState.startY;
    if (cropDragState.mode === 'move') {
      clampCrop(cropDragState.origX + dx, cropDragState.origY + dy, cropDragState.origSize);
    } else if (cropDragState.mode === 'resize') {
      const delta = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
      clampCrop(cropDragState.origX, cropDragState.origY, cropDragState.origSize + delta);
    }
  }

  function stopCropPointer() {
    cropDragState = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', onCropPointerMove);
      window.removeEventListener('pointerup', stopCropPointer);
      window.removeEventListener('pointercancel', stopCropPointer);
    }
  }

  function startCropDrag(event) {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    if (!cropBounds.width || !cropBounds.height) {
      measureImageBounds({ resetToDefault: false });
    }
    stopCropPointer();
    cropDragState = {
      mode: 'move',
      startX: event.clientX,
      startY: event.clientY,
      origX: crop.x,
      origY: crop.y,
      origSize: crop.size
    };
    try {
      event.currentTarget?.setPointerCapture?.(event.pointerId);
    } catch {
      // Ignore pointer capture failures on synthetic/unsupported events
    }
    window.addEventListener('pointermove', onCropPointerMove);
    window.addEventListener('pointerup', stopCropPointer);
    window.addEventListener('pointercancel', stopCropPointer);
  }

  function startCropResize(event) {
    if (event.button !== undefined && event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    if (!cropBounds.width || !cropBounds.height) {
      measureImageBounds({ resetToDefault: false });
    }
    stopCropPointer();
    cropDragState = {
      mode: 'resize',
      startX: event.clientX,
      startY: event.clientY,
      origX: crop.x,
      origY: crop.y,
      origSize: crop.size
    };
    try {
      event.currentTarget?.setPointerCapture?.(event.pointerId);
    } catch {
      // Ignore pointer capture failures on synthetic/unsupported events
    }
    window.addEventListener('pointermove', onCropPointerMove);
    window.addEventListener('pointerup', stopCropPointer);
    window.addEventListener('pointercancel', stopCropPointer);
  }

  function setCropSizeCentered(nextSize) {
    const prevSize = crop.size;
    clampCrop(crop.x, crop.y, nextSize);
    const diff = crop.size - prevSize;
    if (diff !== 0) {
      clampCrop(crop.x - diff / 2, crop.y - diff / 2, crop.size);
    }
  }

  function onCropWheel(event) {
    if (!cropPreviewUrl.value || cropError.value) return;
    event.preventDefault();
    const delta = event.deltaY < 0 ? 12 : -12;
    setCropSizeCentered(crop.size + delta);
  }

  function onCropSliderInput(event) {
    if (!cropBounds.width || !cropBounds.height) {
      measureImageBounds({ resetToDefault: false });
    }
    const nextSize = Number(event.target.value);
    if (!Number.isFinite(nextSize)) return;
    setCropSizeCentered(nextSize);
  }

  function loadSelectedFile(file) {
    if (!file) return false;
    if (!allowedTypes.includes(file.type)) {
      reportError(invalidTypeMessage);
      return false;
    }
    if (file.size > maxFileSizeBytes) {
      reportError(fileTooLargeMessage);
      return false;
    }
    revokeLocalObjectUrl();
    const objectUrl = URL.createObjectURL(file);
    pendingOriginalFile.value = file;
    cropLocalObjectUrl.value = objectUrl;
    cropPreviewUrl.value = objectUrl;
    cropHasLocalChanges.value = true;
    cropError.value = false;
    cropBounds.width = 0;
    cropBounds.height = 0;
    return true;
  }

  function onDragOver() {
    photoDragOver.value = true;
  }

  function onDragLeave() {
    photoDragOver.value = false;
  }

  function onDrop(event) {
    photoDragOver.value = false;
    const file = event.dataTransfer?.files?.[0];
    if (file) loadSelectedFile(file);
  }

  function reset(fallbackUrl = '') {
    stopCropPointer();
    revokeLocalObjectUrl();
    pendingOriginalFile.value = null;
    cropPreviewUrl.value = fallbackUrl || '';
    cropHasLocalChanges.value = false;
    photoDragOver.value = false;
    cropError.value = false;
    cropBounds.width = 0;
    cropBounds.height = 0;
    nextTick(() => {
      if (cropImgRef.value?.complete && cropImgRef.value?.naturalWidth > 0) {
        onCropImageLoad();
      }
    });
  }

  async function exportCroppedFile(overrides = {}) {
    const img = cropImgRef.value;
    if (!img || !cropPreviewUrl.value || cropError.value || !img.naturalWidth) {
      throw new Error('Görsel kırpma için hazır değil');
    }

    const displayW = cropBounds.width || img.clientWidth || 1;
    const displayH = cropBounds.height || img.clientHeight || 1;
    const scaleX = img.naturalWidth / displayW;
    const scaleY = img.naturalHeight / displayH;
    const sx = Math.max(0, Math.round(crop.x * scaleX));
    const sy = Math.max(0, Math.round(crop.y * scaleY));
    const sWidth = Math.max(1, Math.min(img.naturalWidth - sx, Math.round(crop.size * scaleX)));
    const sHeight = Math.max(1, Math.min(img.naturalHeight - sy, Math.round(crop.size * scaleY)));

    const targetSize = overrides.outputSize || outputSize;
    const mime = overrides.outputMimeType || outputMimeType;
    const quality = overrides.outputQuality ?? outputQuality;
    const filename = overrides.outputFilename || outputFilename;

    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Görsel kırpılamadı');
    ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, targetSize, targetSize);

    const blob = await new Promise((resolve) => {
      try {
        canvas.toBlob(resolve, mime, mime === 'image/png' ? undefined : quality);
      } catch {
        resolve(null);
      }
    });
    if (!blob) throw new Error('Görsel kırpılamadı');
    return new File([blob], filename, { type: mime });
  }

  onBeforeUnmount(() => {
    stopCropPointer();
    revokeLocalObjectUrl();
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
  });

  return {
    cropImgRef,
    cropPreviewUrl,
    cropLocalObjectUrl,
    pendingOriginalFile,
    cropHasLocalChanges,
    photoDragOver,
    cropError,
    cropBounds,
    crop,
    bindImgRef,
    clampCrop,
    onCropImageLoad,
    onCropImageError,
    startCropDrag,
    startCropResize,
    onCropWheel,
    onCropSliderInput,
    loadSelectedFile,
    onDragOver,
    onDragLeave,
    onDrop,
    reset,
    exportCroppedFile
  };
}
