const DEFAULT_OPTIONS = {
  selector: '[data-sliding-item]',
  activeSelector: '',
  radius: '10px',
  insetX: 0,
  insetY: 0,
  toneAttr: 'data-sliding-tone',
  surface: ''
};

function normalizeOptions(value) {
  if (!value) return { ...DEFAULT_OPTIONS };
  if (typeof value === 'string') return { ...DEFAULT_OPTIONS, selector: value };
  return { ...DEFAULT_OPTIONS, ...value };
}

function isHoverCapable(event) {
  if (event?.pointerType === 'touch') return false;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(hover: hover)').matches;
  }
  return true;
}

const HOST_STATE = new WeakMap();

function ensureHostSetup(el, rawOptions) {
  const existing = HOST_STATE.get(el);
  if (existing) {
    existing.options = normalizeOptions(rawOptions);
    if (!existing.pill.isConnected || existing.pill.parentElement !== el) {
      el.prepend(existing.pill);
    }
    if (existing.visible && existing.activeItem && existing.activeItem.isConnected) {
      const overActive = Boolean(
        existing.options.activeSelector &&
          existing.activeItem.matches(existing.options.activeSelector)
      );
      existing.pill.dataset.overActive = overActive ? 'true' : '';
    } else if (existing.visible && !existing.activeItem?.isConnected) {
      existing.visible = false;
      existing.activeItem = null;
      existing.pill.classList.remove('is-visible');
    }
    return existing;
  }

  const computed = typeof window !== 'undefined' ? window.getComputedStyle(el) : null;
  if (computed && computed.position === 'static') {
    el.style.position = 'relative';
  }
  el.classList.add('sliding-menu-host');

  const pill = document.createElement('span');
  pill.className = 'sliding-hover-pill';
  pill.setAttribute('aria-hidden', 'true');
  el.prepend(pill);

  const state = {
    pill,
    options: normalizeOptions(rawOptions),
    visible: false,
    activeItem: null,
    onPointerOver: null,
    onPointerLeave: null,
    onScroll: null
  };

  const hidePill = () => {
    if (!state.visible) return;
    state.visible = false;
    state.activeItem = null;
    pill.classList.remove('is-visible');
  };

  const updatePillFor = (item, instant = false) => {
    const opts = state.options;
    const hostRect = el.getBoundingClientRect();
    const itemRect = item.getBoundingClientRect();
    if (!itemRect.width || !itemRect.height) return;

    const x = itemRect.left - hostRect.left - el.clientLeft + el.scrollLeft + opts.insetX;
    const y = itemRect.top - hostRect.top - el.clientTop + el.scrollTop + opts.insetY;
    const width = Math.max(0, itemRect.width - opts.insetX * 2);
    const height = Math.max(0, itemRect.height - opts.insetY * 2);

    const tone = opts.toneAttr ? item.getAttribute(opts.toneAttr) || '' : '';
    const radius = item.dataset?.slidingRadius || opts.radius;
    const overActive = Boolean(opts.activeSelector && item.matches(opts.activeSelector));

    if (instant || !state.visible) {
      pill.style.transition = 'none';
    }

    pill.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    pill.style.width = `${width.toFixed(1)}px`;
    pill.style.height = `${height.toFixed(1)}px`;
    pill.style.borderRadius = radius;
    pill.dataset.tone = tone;
    pill.dataset.overActive = overActive ? 'true' : '';
    if (opts.surface) {
      pill.style.setProperty('--sliding-pill-bg', opts.surface);
    } else {
      pill.style.removeProperty('--sliding-pill-bg');
    }

    if (instant || !state.visible) {
      void pill.offsetHeight;
      pill.style.transition = '';
    }

    state.visible = true;
    state.activeItem = item;
    pill.classList.add('is-visible');
  };

  state.onPointerOver = (event) => {
    if (!isHoverCapable(event)) return;
    const target = event.target?.closest?.(state.options.selector);
    if (!target || !el.contains(target)) {
      // Do not hide while gliding across flex/grid gaps inside the host container; pointerleave handles exit.
      if (event.target !== el) {
        hidePill();
      }
      return;
    }
    if (target.disabled || target.getAttribute('aria-disabled') === 'true') {
      hidePill();
      return;
    }
    if (state.visible && state.activeItem === target) return;
    updatePillFor(target, !state.visible);
  };

  state.onPointerLeave = () => {
    hidePill();
  };

  state.onScroll = () => {
    hidePill();
  };

  el.addEventListener('pointerover', state.onPointerOver);
  el.addEventListener('pointerleave', state.onPointerLeave);
  el.addEventListener('scroll', state.onScroll, { passive: true });
  HOST_STATE.set(el, state);
  return state;
}

function teardownHost(el) {
  const state = HOST_STATE.get(el);
  if (!state) return;
  el.removeEventListener('pointerover', state.onPointerOver);
  el.removeEventListener('pointerleave', state.onPointerLeave);
  el.removeEventListener('scroll', state.onScroll);
  state.pill.remove();
  el.classList.remove('sliding-menu-host');
  HOST_STATE.delete(el);
}

export const slidingMenuDirective = {
  mounted(el, binding) {
    ensureHostSetup(el, binding.value);
  },
  updated(el, binding) {
    ensureHostSetup(el, binding.value);
  },
  beforeUnmount(el) {
    teardownHost(el);
  }
};

let globalDropdownInitialized = false;

export function initGlobalSlidingDropdowns() {
  if (globalDropdownInitialized || typeof document === 'undefined') return;
  globalDropdownInitialized = true;

  document.addEventListener(
    'pointerover',
    (event) => {
      if (!isHoverCapable(event)) return;
      const item = event.target?.closest?.('.el-select-dropdown__item');
      if (!item || item.classList.contains('is-disabled')) return;
      const host = item.closest('.el-vl__window') || item.closest('.el-select-dropdown__list');
      if (!host) return;

      const state = ensureHostSetup(host, {
        selector: '.el-select-dropdown__item:not(.is-disabled)',
        radius: '10px',
        insetX: 4,
        insetY: 0
      });
      state.onPointerOver(event);
    },
    true
  );
}
