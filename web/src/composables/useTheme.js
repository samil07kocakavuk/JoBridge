import { nextTick, ref } from 'vue';

const STORAGE_KEY = 'jobridge-theme';
const theme = ref('light');
let initialized = false;
let fallbackTimer = null;

function applyTheme(next) {
  theme.value = next;
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('dark', next === 'dark');
    root.setAttribute('data-theme', next);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', next === 'dark' ? '#090D16' : '#2563EB');
    }
  }
}

function getTransitionOrigin(event) {
  if (typeof window === 'undefined') return { x: 0, y: 0 };
  if (event && (event.clientX || event.clientY)) {
    return { x: event.clientX, y: event.clientY };
  }
  const rect = event?.currentTarget?.getBoundingClientRect?.();
  if (rect && (rect.width || rect.height)) {
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
}

function applyThemeWithFallback(next) {
  if (typeof document === 'undefined') {
    applyTheme(next);
    return;
  }
  const root = document.documentElement;
  root.classList.add('is-theme-switching');
  applyTheme(next);
  if (fallbackTimer) window.clearTimeout(fallbackTimer);
  fallbackTimer = window.setTimeout(() => {
    root.classList.remove('is-theme-switching');
    fallbackTimer = null;
  }, 300);
}

export function initTheme() {
  if (initialized) return;
  initialized = true;
  let saved = null;
  try {
    saved = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    saved = null;
  }
  if (saved === 'dark' || saved === 'light') {
    applyTheme(saved);
    return;
  }
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(prefersDark ? 'dark' : 'light');
}

export function useTheme() {
  initTheme();

  function setTheme(next, event = null) {
    const targetTheme = next === 'dark' ? 'dark' : 'light';
    if (targetTheme === theme.value) return;

    try {
      window.localStorage.setItem(STORAGE_KEY, targetTheme);
    } catch {
      // Ignore storage failures in private browsing.
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (
      typeof document === 'undefined' ||
      reducedMotion ||
      typeof document.startViewTransition !== 'function'
    ) {
      applyThemeWithFallback(targetTheme);
      return;
    }

    const { x, y } = getTransitionOrigin(event);
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = document.startViewTransition(async () => {
      applyTheme(targetTheme);
      await nextTick();
    });

    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${endRadius}px at ${x}px ${y}px)`
            ]
          },
          {
            duration: 420,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)'
          }
        );
      })
      .catch(() => {});
  }

  function toggleTheme(event = null) {
    setTheme(theme.value === 'dark' ? 'light' : 'dark', event);
  }

  return {
    theme,
    setTheme,
    toggleTheme
  };
}
