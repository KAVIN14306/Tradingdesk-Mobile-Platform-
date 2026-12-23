import { useCallback, useEffect, useState } from 'react';
import { del, get, post } from './api.js';

// Saved Pine scripts (custom indicators and strategies), stored on the server per user.
let cache = null; const subs = new Set();
const push = (l) => { cache = l; subs.forEach((f) => f(l)); };
export const loadScripts = () => get('/scripts').then((r) => { push(r.scripts || []); return r.scripts || []; });
export async function saveScript(body) { const it = await post('/scripts', body); await loadScripts(); return it; }
export async function removeScript(id) { await del('/scripts/' + encodeURIComponent(id)); await loadScripts(); }
export function useScripts() {
  const [list, setList] = useState(cache);
  useEffect(() => { subs.add(setList); if (!cache) loadScripts().catch(() => setList([])); else setList(cache); return () => { subs.delete(setList); }; }, []);
  const reload = useCallback(() => loadScripts().catch(() => {}), []);
  return { list, reload };
}
