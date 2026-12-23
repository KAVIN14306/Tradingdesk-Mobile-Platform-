// One shared Server-Sent-Events connection for every live price on the page.
// The server pushes a tick the instant Angel One's websocket delivers it; this module hands it to the screens
// that asked for that instrument with no timer in between (a screen repaints at most once per animation frame).
const subs = new Set();
const cache = new Map(); // last tick per instrument, replayed to a screen that subscribes later
let es = null, key = '', timer = null;

function connect() {
  timer = null;
  const all = new Set(); subs.forEach((s) => s.ids.forEach((i) => all.add(i)));
  const k = [...all].sort().join(',');
  if (es && k === key) return;
  if (es) { es.close(); es = null; }
  key = k; if (!k) return;
  const token = localStorage.getItem('sd_token') || '';
  es = new EventSource(`/api/market/stream?ids=${encodeURIComponent(k)}&token=${encodeURIComponent(token)}`);
  es.addEventListener('tick', (e) => {
    let d; try { d = JSON.parse(e.data); } catch { return; }
    for (const id in d) cache.set(id, d[id]);
    subs.forEach((s) => { let out = null; for (const id in d) if (s.ids.has(id)) (out || (out = {}))[id] = d[id]; if (out) s.cb(out); });
  });
}
const schedule = () => { if (!timer) timer = setTimeout(connect, 40); };

export function subscribe(ids, cb) {
  const s = { ids: new Set(ids.filter(Boolean)), cb };
  subs.add(s); schedule();
  const seed = {}; let any = false; s.ids.forEach((id) => { if (cache.has(id)) { seed[id] = cache.get(id); any = true; } });
  if (any) queueMicrotask(() => cb(seed));
  return () => { subs.delete(s); schedule(); };
}
