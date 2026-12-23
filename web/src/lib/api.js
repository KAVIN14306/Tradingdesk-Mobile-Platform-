const KEY = 'sd_token';
export const getToken = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
export const setToken = (t) => { try { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); } catch { /* storage blocked */ } };

export async function api(path, { method = 'GET', body, signal } = {}) {
  const res = await fetch('/api' + path, { method, signal, headers: { 'Content-Type': 'application/json', ...(getToken() ? { Authorization: 'Bearer ' + getToken() } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (res.status === 401 && getToken()) { setToken(''); window.dispatchEvent(new Event('sd:logout')); }
  if (!res.ok) { const e = new Error(j.error || `Request failed (${res.status})`); e.details = j.details; e.status = res.status; throw e; }
  return j;
}
export const get = (p) => api(p);
export const post = (p, body = {}) => api(p, { method: 'POST', body });
export const put = (p, body = {}) => api(p, { method: 'PUT', body });
export const del = (p) => api(p, { method: 'DELETE' });
export const patch = (p, body = {}) => api(p, { method: 'PATCH', body });
