/**
 * Restricts filterable select inputs tagged with `.select-digits-only` (year/day)
 * to digits and `.select-letters-only` (month) to letters/spaces.
 */
export function initGlobalSelectInputFilters() {
  if (typeof document === 'undefined') return;

  document.addEventListener(
    'keydown',
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) return;
      if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;

      if (target.closest('.select-digits-only')) {
        if (!/^\d$/.test(event.key)) {
          event.preventDefault();
        }
      } else if (target.closest('.select-letters-only')) {
        if (!/^[\p{L}\s]$/u.test(event.key)) {
          event.preventDefault();
        }
      }
    },
    true
  );

  document.addEventListener(
    'input',
    (event) => {
      const target = event.target;
      if (!(target instanceof HTMLInputElement)) return;

      if (target.closest('.select-digits-only')) {
        const cleaned = target.value.replace(/\D+/g, '');
        if (cleaned !== target.value) {
          target.value = cleaned;
        }
      } else if (target.closest('.select-letters-only')) {
        const cleaned = target.value.replace(/[^\p{L}\s]+/gu, '');
        if (cleaned !== target.value) {
          target.value = cleaned;
        }
      }
    },
    true
  );
}
