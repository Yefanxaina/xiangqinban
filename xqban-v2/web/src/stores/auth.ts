import { defineStore } from 'pinia';
import { api, setTokenGetter } from '../api/client';

export type Role = 'elder' | 'family' | 'village' | 'agent' | 'doctor' | 'nurse' | 'town';
export interface User { id: string; name: string; role: Role; org?: string }

const KEY = 'xqban.v2.token';

export const useAuth = defineStore('auth', {
  state: () => ({
    token: sessionStorage.getItem(KEY) as string | null,
    user: null as User | null,
  }),
  actions: {
    async login(phone: string) {
      const data = await api.post<{ token: string; user: User }>('/auth/login', { phone });
      if (!['village', 'agent', 'town'].includes(data.user.role)) {
        throw new Error('此账号请使用对应的小程序工作台');
      }
      this.token = data.token;
      this.user = data.user;
      sessionStorage.setItem(KEY, data.token);
      setTokenGetter(() => this.token);
    },
    logout() {
      this.token = null;
      this.user = null;
      sessionStorage.removeItem(KEY);
    },
    async restore() {
      setTokenGetter(() => this.token);
      if (!this.token) return;
      try {
        const user = await api.get<User>('/auth/whoami');
        if (!['village', 'agent', 'town'].includes(user.role)) throw new Error('角色不允许进入工单工作台');
        this.user = user;
      } catch {
        this.logout();
      }
    },
  },
});
