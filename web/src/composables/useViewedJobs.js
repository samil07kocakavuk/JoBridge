import { ref } from 'vue';

const STORAGE_KEY = 'jobridge-viewed-jobs';
const viewedJobIds = ref(new Set());
let initialized = false;

function initViewedJobs() {
  if (initialized) return;
  initialized = true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      viewedJobIds.value = new Set(parsed.map((id) => String(id)));
    }
  } catch {
    // Ignore storage errors.
  }
}

export function useViewedJobs() {
  initViewedJobs();

  function markJobViewed(jobId) {
    if (!jobId) return;
    const id = String(jobId);
    if (viewedJobIds.value.has(id)) return;
    const next = new Set(viewedJobIds.value);
    next.add(id);
    viewedJobIds.value = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...next].slice(-300)));
    } catch {
      // Ignore storage errors.
    }
  }

  function isJobViewed(jobId) {
    if (!jobId) return false;
    return viewedJobIds.value.has(String(jobId));
  }

  return {
    markJobViewed,
    isJobViewed
  };
}
