import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, get, post, setToken, getToken } from './lib/api.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null); const [ready, setReady] = useState(false);
  const [theme, setThemeState] = useState(() => { try { return localStorage.getItem('sd_theme') || 'system'; } catch { return 'system'; } });
  useEffect(() => {
    const root = document.documentElement, mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => root.setAttribute('data-theme', theme === 'system' ? (mq.matches ? 'dark' : 'light') : theme);
    apply(); mq.addEventListener('change', apply); return () => mq.removeEventListener('change', apply);
  }, [theme]);
  const resolve = (t) => (t === 'system' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t);
  const setTheme = (t) => { document.documentElement.setAttribute('data-theme', resolve(t)); setThemeState(t); try { localStorage.setItem('sd_theme', t); } catch { /* ignore */ } };
  const toggleTheme = () => setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  const isDark = resolve(theme) === 'dark';
  useEffect(() => {
    const out = () => setUser(null); window.addEventListener('sd:logout', out);
    if (getToken()) get('/auth/me').then((r) => setUser(r.user)).catch(() => {}).finally(() => setReady(true)); else setReady(true);
    return () => window.removeEventListener('sd:logout', out);
  }, []);
  const login = useCallback(async (mode, username, password) => { const r = await post('/auth/' + mode, { username, password }); if (r.pending) return r; setToken(r.token); setUser(r.user); return r; }, []);
  const logout = useCallback(() => { setToken(''); setUser(null); }, []);
  return <Ctx.Provider value={{ user, ready, login, logout, theme, setTheme, toggleTheme, isDark }}>{children}</Ctx.Provider>;
}
