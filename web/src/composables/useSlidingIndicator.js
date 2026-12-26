import { nextTick, onBeforeUnmount, ref, watch } from 'vue';

export function useSlidingIndicator(containerRef, activeSource) {
  const indicatorStyle = ref({
    opacity: '0',
    width: '0px',
    height: '0px',
    transform: 'translate3d(0px, 0px, 0px)'
  });

  let observer = null;
  let ready = false;

  function measure() {
    const container = containerRef.value;
    if (!container) {
      indicatorStyle.value = { ...indicatorStyle.value, opacity: '0' };
      return;
    }
    const activeEl = container.querySelector('.is-active');
    if (!activeEl) {
      indicatorStyle.value = { ...indicatorStyle.value, opacity: '0' };
      return;
    }
    const x = activeEl.offsetLeft;
    const y = activeEl.offsetTop;
    const w = activeEl.offsetWidth;
    const h = activeEl.offsetHeight;
    indicatorStyle.value = {
      opacity: w > 0 ? '1' : '0',
      width: `${w}px`,
      height: `${h}px`,
      transform: `translate3d(${x}px, ${y}px, 0)`,
      transition: ready ? undefined : 'none'
    };
    if (w > 0 && !ready) {
      requestAnimationFrame(() => {
        ready = true;
      });
    }
  }

  function bindObserver(el) {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (!el || typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(() => measure());
    observer.observe(el);
    el.querySelectorAll('button, [role="tab"]').forEach((child) => observer.observe(child));
  }

  watch(
    containerRef,
    async (el) => {
      ready = false;
      await nextTick();
      bindObserver(el);
      measure();
    },
    { immediate: true }
  );

  watch(
    activeSource,
    async () => {
      await nextTick();
      measure();
    },
    { flush: 'post' }
  );

  if (typeof window !== 'undefined') {
    window.addEventListener('resize', measure, { passive: true });
  }

  onBeforeUnmount(() => {
    if (observer) observer.disconnect();
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', measure);
    }
  });

  return { indicatorStyle, updateIndicator: measure };
}
