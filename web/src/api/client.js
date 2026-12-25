export const TOKEN_KEY = 'auth_token';
export const USER_KEY = 'auth_user';

function readFromStorages(key) {
  return sessionStorage.getItem(key) ?? localStorage.getItem(key);
}

function resolveTargetStorage(remember) {
  if (remember === true) return localStorage;
  if (remember === false) return sessionStorage;
  return sessionStorage.getItem(TOKEN_KEY) ? sessionStorage : localStorage;
}

export function getToken() {
  return readFromStorages(TOKEN_KEY) || '';
}

export function setToken(token, remember = true) {
  const target = remember ? localStorage : sessionStorage;
  const other = remember ? sessionStorage : localStorage;
  other.removeItem(TOKEN_KEY);
  other.removeItem(USER_KEY);
  target.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
}

export function getStoredUser() {
  try {
    return JSON.parse(readFromStorages(USER_KEY) || 'null');
  } catch {
    return null;
  }
}

export function setStoredUser(user, remember) {
  const target = resolveTargetStorage(remember);
  if (remember !== undefined) {
    const other = remember ? sessionStorage : localStorage;
    other.removeItem(USER_KEY);
  }
  target.setItem(USER_KEY, JSON.stringify(user));
}

export async function apiFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let body = options.body;
  if (body && !(body instanceof FormData) && typeof body === 'object') {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }

  const response = await fetch(`/api${path}`, { ...options, headers, body });
  if (response.status === 204) return null;

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || `HTTP ${response.status}`);
    error.status = response.status;
    error.payload = payload;
    error.code = payload?.error?.code || '';
    // A stale 401 must not delete a newer session (logout/login race).
    if (response.status === 401 && token && getToken() === token) {
      clearToken();
      window.dispatchEvent(new CustomEvent('auth:unauthorized'));
    } else if (
      response.status === 403 &&
      payload?.error?.code === 'EMAIL_VERIFICATION_REQUIRED'
    ) {
      window.dispatchEvent(
        new CustomEvent('auth:email-verification-required', {
          detail: {
            path,
            message: payload?.error?.message || '',
            code: payload?.error?.code
          }
        })
      );
    }
    throw error;
  }

  return payload?.data ?? payload;
}
