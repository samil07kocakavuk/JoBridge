const MANAGED_ATTR = 'data-autogrow-bound';

function isManagedTextarea(el) {
  return (
    el instanceof HTMLTextAreaElement &&
    !el.classList.contains('composer-input') &&
    el.dataset.noAutogrow !== 'true'
  );
}

function measureBaseMinHeight(el) {
  const existing = Number(el.dataset.autogrowMin || 0);
  if (existing > 0) return existing;

  const cs = window.getComputedStyle(el);
  const lineH = Number.parseFloat(cs.lineHeight) || 21;
  const padT = Number.parseFloat(cs.paddingTop) || 9;
  const padB = Number.parseFloat(cs.paddingBottom) || 9;
  const borderT = Number.parseFloat(cs.borderTopWidth) || 0;
  const borderB = Number.parseFloat(cs.borderBottomWidth) || 0;
  const rows = Math.max(2, Number.parseInt(el.getAttribute('rows') || '3', 10) || 3);
  const minH = Math.max(44, Math.ceil(rows * lineH + padT + padB + borderT + borderB));
  el.dataset.autogrowMin = String(minH);
  return minH;
}

export function syncTextareaHeight(el) {
  if (!isManagedTextarea(el) || !el.isConnected) return;
  const minH = measureBaseMinHeight(el);
  const maxH = Number(el.dataset.autogrowMax || 260);
  const prevTransition = el.style.transition;
  const prevHeight = el.style.height;

  el.style.transition = 'none';
  el.style.height = 'auto';
  const measured = el.scrollHeight;
  const nextHeight = Math.min(Math.max(measured, minH), maxH);
  el.style.height = prevHeight || `${nextHeight}px`;
  void el.offsetHeight;
  el.style.transition = prevTransition || '';
  el.style.height = `${nextHeight}px`;
  el.style.overflowY = measured > maxH ? 'auto' : 'hidden';
}

function bindTextarea(el) {
  if (!isManagedTextarea(el) || el.getAttribute(MANAGED_ATTR) === 'true') return;
  el.setAttribute(MANAGED_ATTR, 'true');
  el.style.resize = 'none';
  window.requestAnimationFrame(() => syncTextareaHeight(el));
}

function scanTree(root) {
  if (!(root instanceof Element || root instanceof Document)) return;
  if (root instanceof HTMLTextAreaElement) {
    bindTextarea(root);
    return;
  }
  root.querySelectorAll?.('textarea')?.forEach(bindTextarea);
}

let globalInitialized = false;

export function initGlobalAutoGrowTextareas() {
  if (globalInitialized || typeof document === 'undefined') return;
  globalInitialized = true;

  scanTree(document);

  document.addEventListener(
    'input',
    (event) => {
      if (isManagedTextarea(event.target)) {
        syncTextareaHeight(event.target);
      }
    },
    true
  );

  document.addEventListener(
    'focusin',
    (event) => {
      if (isManagedTextarea(event.target)) {
        syncTextareaHeight(event.target);
      }
    },
    true
  );

  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      mutation.addedNodes.forEach((node) => scanTree(node));
    }
  });
  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true
  });
}
