import { ref } from 'vue';

const STORAGE_KEY = 'jobridge-unit-system';
const unitSystem = ref('metric');
let initialized = false;

export function initUnitSystem() {
  if (initialized) return;
  initialized = true;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'metric' || saved === 'imperial') {
      unitSystem.value = saved;
    }
  } catch {
    // Ignore storage restrictions.
  }
}

export function useUnitSystem() {
  initUnitSystem();

  function setUnitSystem(next) {
    if (next !== 'metric' && next !== 'imperial') return;
    unitSystem.value = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage restrictions.
    }
  }

  function formatDistanceKm(km) {
    if (!Number.isFinite(km)) return '';
    if (unitSystem.value === 'imperial') {
      const miles = km * 0.621371;
      return `${Math.round(miles)} mi`;
    }
    return `${Math.round(km)} km`;
  }

  return {
    unitSystem,
    setUnitSystem,
    formatDistanceKm
  };
}
