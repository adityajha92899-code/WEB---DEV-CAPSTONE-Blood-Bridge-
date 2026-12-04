import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }) {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [toast, setToast] = useState('');
  const [live, setLive] = useState(false);
  const [tick, setTick] = useState(0);
  const [notes, setNotes] = useState({ list: [], unread: 0 });
  const timer = useRef();

  const say = useCallback((msg) => {
    setToast(msg);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(''), 3500);
  }, []);

  const loadNotes = useCallback(async () => {
    try { const d = await api.get('/notifications'); setNotes({ list: d.notifications, unread: d.unread }); } catch { /* ignore */ }
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const d = await api.get('/auth/me');
      setUser(d.user);
      return d.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const uid = user?.id;
  useEffect(() => {
    if (!uid) { setNotes({ list: [], unread: 0 }); return undefined; }
    loadNotes();
    const es = new EventSource('/api/events');
    es.addEventListener('notification', (e) => {
      const n = JSON.parse(e.data);
      setNotes((s) => ({ list: [n, ...s.list].slice(0, 30), unread: s.unread + 1 }));
      setTick((t) => t + 1);
      say(n.title);
      if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification(n.title, { body: n.body });
    });
    es.addEventListener('refresh', () => setTick((t) => t + 1));
    es.onopen = () => { setLive(true); setTick((t) => t + 1); };
    es.onerror = () => setLive(false);
    return () => { es.close(); setLive(false); };
  }, [uid, loadNotes, say]);

  const actions = {
    async login(email, password) { const d = await api.post('/auth/login', { email, password }); setUser(d.user); },
    async register(payload) { const d = await api.post('/auth/register', payload); setUser(d.user); },
    async logout() { await api.post('/auth/logout').catch(() => {}); setUser(null); },
    async saveProfile(payload) { const d = await api.put('/profile', payload); setUser(d.user); say('Profile saved'); },
    async setAvailable(available) { const d = await api.post('/profile/availability', { available }); setUser(d.user); setTick((t) => t + 1); },
    async markRead() { await api.post('/notifications/read'); setNotes((s) => ({ list: s.list.map((n) => ({ ...n, readAt: n.readAt || new Date().toISOString() })), unread: 0 })); },
    async resendVerification() { const d = await api.post('/auth/resend-verification'); say(d.message || 'Verification email sent'); },
    async verifyEmail(token) { const d = await api.post('/auth/verify-email', { token }); await refreshMe(); return d; },
    forgotPassword: (email) => api.post('/auth/forgot-password', { email }),
    resetPassword: (token, password) => api.post('/auth/reset-password', { token, password }),
    refresh: () => setTick((t) => t + 1),
  };

  return <Ctx.Provider value={{ user, booting, actions, toast, say, tick, notes, live }}>{children}</Ctx.Provider>;
}
