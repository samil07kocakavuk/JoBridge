export function shouldAllowAuthenticatedLoginRoute(to, fallbackHash = '') {
  if (!to || to.name !== 'login') return false;
  if (to.query?.mode === 'add') return true;
  if (typeof to.query?.google_error === 'string' && to.query.google_error.trim()) return true;
  const hash =
    (typeof to.hash === 'string' && to.hash) ||
    fallbackHash ||
    (typeof window !== 'undefined' ? window.location.hash : '');
  return typeof hash === 'string' && hash.includes('google_token=');
}
