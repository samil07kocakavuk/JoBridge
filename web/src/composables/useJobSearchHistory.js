import { ref } from 'vue';

const SEARCH_HISTORY_KEY = 'jobridge-job-search-history';

function readStoredHistory() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SEARCH_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string' && item.trim()) : [];
  } catch {
    return [];
  }
}

const searchHistory = ref(readStoredHistory());

function persistHistory(next) {
  searchHistory.value = next;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors.
  }
}

export function useJobSearchHistory() {
  function saveSearchHistory(query) {
    const clean = String(query ?? '').trim();
    if (!clean) return;
    const next = [clean, ...searchHistory.value.filter((q) => q.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
    persistHistory(next);
  }

  function removeSearchHistoryItem(query) {
    persistHistory(searchHistory.value.filter((q) => q !== query));
  }

  return {
    searchHistory,
    saveSearchHistory,
    removeSearchHistoryItem
  };
}
