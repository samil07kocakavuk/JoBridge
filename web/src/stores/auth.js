import { defineStore } from 'pinia';
import { login as loginRequest, register as registerRequest, loginWithGoogleToken, me } from '../api';
import { clearToken, getStoredUser, getToken, setStoredUser, setToken } from '../api/client';
import { clearGoogleHint, setGoogleHint, syncGoogleHintFromSession } from '../composables/useGoogleHint';

const SAVED_ACCOUNTS_KEY = 'jobridge-saved-accounts';

function loadSavedAccounts() {
  try {
    const raw = localStorage.getItem(SAVED_ACCOUNTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => item && item.id && item.email && item.token) : [];
  } catch {
    return [];
  }
}

function persistSavedAccounts(list) {
  try {
    localStorage.setItem(SAVED_ACCOUNTS_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    // Storage quota or private mode.
  }
}

function upsertAccount(list, { user, token, rememberMe = true, photoUrl } = {}) {
  const id = user?.id ?? user?.sub;
  if (!id || !user?.email || !token) return list;
  const existing = list.find(
    (item) => item.id === id || item.email.toLowerCase() === user.email.toLowerCase()
  );
  const resolvedPhoto =
    photoUrl !== undefined
      ? String(photoUrl || '')
      : (user.photoUrl || user.picture || existing?.photoUrl || '');
  const entry = {
    id,
    email: user.email,
    name: user.name || user.email,
    role: user.role,
    isAcademic: Boolean(user.isAcademic),
    photoUrl: resolvedPhoto,
    token,
    rememberMe: Boolean(rememberMe)
  };
  const next = list.filter((item) => item.id !== id && item.email.toLowerCase() !== entry.email.toLowerCase());
  next.unshift(entry);
  return next.slice(0, 8);
}

export const useAuthStore = defineStore('auth', {
  state: () => {
    const token = getToken();
    const user = getStoredUser();
    let savedAccounts = loadSavedAccounts();
    if (token && user?.id && user?.email) {
      savedAccounts = upsertAccount(savedAccounts, { user, token, rememberMe: true });
      persistSavedAccounts(savedAccounts);
    }
    return {
      token,
      user,
      savedAccounts
    };
  },

  getters: {
    isAuthenticated: (state) => Boolean(state.token),
    isCandidate: (state) => state.user?.role === 'candidate',
    isEmployer: (state) => state.user?.role === 'employer',
    isAdmin: (state) => state.user?.role === 'admin',
    isAcademic: (state) => Boolean(state.user?.isAcademic)
  },

  actions: {
    saveCurrentAccount(rememberMe = true, photoUrl) {
      if (!this.token || !this.user) return;
      this.savedAccounts = upsertAccount(this.savedAccounts, {
        user: this.user,
        token: this.token,
        rememberMe,
        photoUrl
      });
      persistSavedAccounts(this.savedAccounts);
    },

    setCurrentAccountPhoto(photoUrl) {
      if (!this.token || !this.user) return;
      this.saveCurrentAccount(true, photoUrl || '');
    },

    removeSavedAccount(accountId) {
      this.savedAccounts = this.savedAccounts.filter((item) => item.id !== accountId);
      persistSavedAccounts(this.savedAccounts);
    },

    setSession(data, options = {}) {
      if (this.token && this.user) {
        this.saveCurrentAccount(true);
      }
      const remember = options.rememberMe ?? data.rememberMe ?? true;
      this.token = data.token;
      this.user = { ...data.user, id: data.user?.id ?? data.user?.sub };
      setToken(data.token, remember);
      setStoredUser(this.user, remember);
      this.saveCurrentAccount(remember, data.googleHint?.picture);
      if (data.googleHint) {
        setGoogleHint(data.googleHint);
      } else {
        syncGoogleHintFromSession(this.user);
      }
    },

    async switchAccount(accountId) {
      const target = this.savedAccounts.find((item) => item.id === accountId);
      if (!target) return { ok: false, missing: true };
      const prevToken = this.token;
      const prevUser = this.user;

      this.token = target.token;
      this.user = {
        id: target.id,
        email: target.email,
        name: target.name,
        role: target.role,
        isAcademic: Boolean(target.isAcademic)
      };
      setToken(target.token, target.rememberMe !== false);
      setStoredUser(this.user, target.rememberMe !== false);

      try {
        await this.refreshMe();
        return { ok: true, user: this.user };
      } catch (error) {
        this.removeSavedAccount(target.id);
        this.token = prevToken;
        this.user = prevUser;
        if (prevToken) {
          setToken(prevToken, true);
          if (prevUser) setStoredUser(prevUser, true);
        } else {
          clearToken();
        }
        return { ok: false, expired: error?.status === 401, email: target.email, error };
      }
    },

    async login(email, password, rememberMe = true) {
      const data = await loginRequest(email, password, rememberMe);
      this.setSession(data, { rememberMe });
    },

    async register(payload) {
      const data = await registerRequest(payload);
      this.setSession(data);
    },

    async completeExternalLogin(token, googleHint = null) {
      if (this.token && this.user) {
        this.saveCurrentAccount(true);
      }
      const prevToken = this.token;
      const prevUser = this.user;
      this.token = token;
      setToken(token, true);
      try {
        await this.refreshMe();
        if (googleHint) {
          setGoogleHint(googleHint);
          if (googleHint.picture) this.setCurrentAccountPhoto(googleHint.picture);
        }
      } catch (error) {
        this.token = prevToken;
        this.user = prevUser;
        if (prevToken) {
          setToken(prevToken, true);
          if (prevUser) setStoredUser(prevUser, true);
        } else {
          clearToken();
        }
        throw error;
      }
    },

    async completeGoogleTokenLogin({ credential, role = 'candidate' }) {
      const data = await loginWithGoogleToken({ credential, role });
      this.setSession(data);
      return data;
    },

    setUser(nextUser) {
      if (!nextUser) return;
      this.user = { ...nextUser, id: nextUser.id ?? nextUser.sub };
      setStoredUser(this.user);
      this.saveCurrentAccount(true);
      syncGoogleHintFromSession(this.user);
    },

    async refreshMe() {
      const requestToken = this.token;
      const user = await me();
      if (!requestToken || this.token !== requestToken) return this.user;
      // JWT uses `sub`; the UI contract uses `id`.
      this.user = { ...user, id: user.id ?? user.sub };
      setStoredUser(this.user);
      this.saveCurrentAccount(true);
      syncGoogleHintFromSession(this.user);
      return this.user;
    },

    async syncFromStorage() {
      const nextToken = getToken();
      const nextUser = getStoredUser();
      const tokenChanged = nextToken !== this.token;
      const userChanged = nextUser?.id !== this.user?.id || nextUser?.role !== this.user?.role;

      if (!nextToken) {
        const hadUser = Boolean(this.user);
        this.token = '';
        this.user = null;
        return { changed: tokenChanged || hadUser, roleChanged: false, authenticated: false };
      }

      const prevRole = this.user?.role;
      this.token = nextToken;
      if (tokenChanged || userChanged) {
        this.user = nextUser && nextUser.id ? nextUser : this.user;
        try {
          await this.refreshMe();
        } catch {
          return { changed: true, roleChanged: false, authenticated: Boolean(this.token) };
        }
        return {
          changed: true,
          roleChanged: prevRole !== this.user?.role,
          authenticated: Boolean(this.token)
        };
      }

      return { changed: false, roleChanged: false, authenticated: true };
    },

    logout({ clearHint = false } = {}) {
      const hadUser = Boolean(this.user);
      const hadToken = Boolean(this.token);
      const deletedEmail = String(this.user?.email || '').trim().toLowerCase();
      if (this.user?.id) {
        this.removeSavedAccount(this.user.id);
      }
      if (clearHint) {
        clearGoogleHint();
        try {
          const remembered = String(localStorage.getItem('jobridge_remembered_email') || '').trim().toLowerCase();
          if (remembered && remembered === deletedEmail) {
            localStorage.removeItem('jobridge_remembered_email');
          }
        } catch {
          // ignore storage errors
        }
        if (typeof window !== 'undefined') {
          window.google?.accounts?.id?.disableAutoSelect?.();
        }
      }
      this.token = '';
      this.user = null;
      clearToken();
      return { changed: hadToken || hadUser };
    }
  }
});
