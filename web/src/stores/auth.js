import { defineStore } from 'pinia';
import { login as loginRequest, register as registerRequest, loginWithGoogleToken, me } from '../api';
import { clearToken, getStoredUser, getToken, setStoredUser, setToken } from '../api/client';
import { setGoogleHint, syncGoogleHintFromSession } from '../composables/useGoogleHint';

export const useAuthStore = defineStore('auth', {
  state: () => ({
    token: getToken(),
    user: getStoredUser()
  }),

  getters: {
    isAuthenticated: (state) => Boolean(state.token),
    isCandidate: (state) => state.user?.role === 'candidate',
    isEmployer: (state) => state.user?.role === 'employer',
    isAdmin: (state) => state.user?.role === 'admin'
  },

  actions: {
    setSession(data, options = {}) {
      const remember = options.rememberMe ?? data.rememberMe ?? true;
      this.token = data.token;
      this.user = data.user;
      setToken(data.token, remember);
      setStoredUser(data.user, remember);
      if (data.googleHint) {
        setGoogleHint(data.googleHint);
      } else {
        syncGoogleHintFromSession(data.user);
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
      this.token = token;
      setToken(token);
      if (googleHint) setGoogleHint(googleHint);
      await this.refreshMe();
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
      syncGoogleHintFromSession(this.user);
    },

    async refreshMe() {
      const user = await me();
      // JWT uses `sub`; the UI contract uses `id`.
      this.user = { ...user, id: user.id ?? user.sub };
      setStoredUser(this.user);
      syncGoogleHintFromSession(this.user);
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

    logout() {
      const hadUser = Boolean(this.user);
      const hadToken = Boolean(this.token);
      this.token = '';
      this.user = null;
      clearToken();
      return { changed: hadToken || hadUser };
    }
  }
});
