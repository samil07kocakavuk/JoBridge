import { defineStore } from 'pinia';
import { login as loginRequest, register as registerRequest, me } from '../api';
import { clearToken, getStoredUser, getToken, setStoredUser, setToken } from '../api/client';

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
    setSession(data) {
      this.token = data.token;
      this.user = data.user;
      setToken(data.token);
      setStoredUser(data.user);
    },

    async login(email, password) {
      const data = await loginRequest(email, password);
      this.setSession(data);
    },

    async register(payload) {
      const data = await registerRequest(payload);
      this.setSession(data);
    },

    async completeExternalLogin(token) {
      this.token = token;
      setToken(token);
      await this.refreshMe();
    },

    async refreshMe() {
      const user = await me();
      // JWT uses `sub`; the UI contract uses `id`.
      this.user = { ...user, id: user.id ?? user.sub };
      setStoredUser(this.user);
    },

    logout() {
      this.token = '';
      this.user = null;
      clearToken();
    }
  }
});
