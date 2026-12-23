import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { subscribe as subscribeFeed } from '../lib/liveFeed.js';
import Icon from './Icon.jsx';
import { isoToDmy, dmyToIso } from '../lib/fmt.js';

// ---------- toasts ----------
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [items, set] = useState([]);
  const push = useCallback((text, kind = '') => { const id = Math.random(); set((a) => [...a, { id, text, kind }]); setTimeout(() => set((a) => a.filter((x) => x.id !== id)), kind === 'bad' ? 6000 : 3200); }, []);
  return <ToastCtx.Provider value={push}>{children}<div className="toasts" role="status" aria-live="polite">{items.map((t) => <div key={t.id} className={'toast ' + t.kind}>{t.text}</div>)}</div></ToastCtx.Provider>;
}

// ---------- sheet ----------
export function Sheet({ title, onClose, children, foot, wide }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { window.removeEventListener('keydown', k); document.body.style.overflow = o; }; }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'sheet' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sh-head"><h3>{title}</h3><button className="btn ghost sm icon" onClick={onClose} aria-label="Close"><Icon n="x" size={16} /></button></div>
        <div className="sh-body">{children}</div>
        {foot && <div className="sh-foot">{foot}</div>}
      </div>
    </div>
  );
}

// ---------- small controls ----------
export function Seg({ value, onChange, options, full, className = '' }) {
  return <div className={'seg ' + (full ? 'full ' : '') + className} role="tablist">{options.map((o) => { const v = typeof o === 'object' ? o.v : o, l = typeof o === 'object' ? o.l : o; return <button key={String(v)} role="tab" aria-selected={value === v} className={value === v ? 'on ' + (o.tone || '') : ''} onClick={() => onChange(v)}>{l}</button>; })}</div>;
}
export function Select({ value, onChange, options, className = '', ...rest }) {
  return <select className={'select ' + className} value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...rest}>{options.map((o) => { const v = typeof o === 'object' ? o.v : o, l = typeof o === 'object' ? o.l : o; return <option key={String(v)} value={v}>{l}</option>; })}</select>;
}
const decs = (n) => { const m = /(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(String(n)); return Math.max(0, (m && m[1] ? m[1].length : 0) - (m && m[2] ? Number(m[2]) : 0)); };
// Number box with up / down arrows (like TradingView): click or hold the arrows, or press the Up / Down keys (Shift = 10x, Alt = 0.1x).
export function Num({ value, onChange, min, max, step, className = '', placeholder, style, ...rest }) {
  const [txt, setTxt] = useState(value ?? '');
  useEffect(() => { setTxt(value ?? ''); }, [value]);
  const live = useRef({}); live.current = { txt, min, max, step, onChange, value };
  const hold = useRef(null);
  const bump = (dir, mult = 1) => {
    const { txt: t, min: lo, max: hi, step: st, onChange: cb, value: v0 } = live.current;
    const cur = t === '' || t === '-' || !Number.isFinite(Number(t)) ? (Number.isFinite(Number(v0)) && v0 !== '' && v0 != null ? Number(v0) : (lo != null ? lo - (st || 1) * dir : 0)) : Number(t);
    const base = st || (decs(cur) > 0 ? Math.pow(10, -Math.min(decs(cur), 2)) : 1), inc = base * mult, d = Math.max(decs(base), decs(inc), decs(cur));
    let n = Math.round((cur + dir * inc) * Math.pow(10, d)) / Math.pow(10, d);
    if (lo != null) n = Math.max(lo, n); if (hi != null) n = Math.min(hi, n);
    live.current.txt = String(n); setTxt(n); cb(n);
  };
  const stop = () => { clearTimeout(hold.current); clearInterval(hold.current); hold.current = null; };
  useEffect(() => stop, []);
  const press = (dir) => (e) => { e.preventDefault(); stop(); bump(dir, e.shiftKey ? 10 : e.altKey ? 0.1 : 1); hold.current = setTimeout(() => { hold.current = setInterval(() => bump(dir, e.shiftKey ? 10 : 1), 70); }, 380); };
  return <span className="numw" style={style}>
    <input className={'input num ' + className} inputMode="decimal" value={txt} placeholder={placeholder} {...rest}
      onChange={(e) => { const s = e.target.value; setTxt(s); if (s === '' || s === '-') return onChange(''); const n = Number(s); if (Number.isFinite(n)) onChange(n); }}
      onKeyDown={(e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); bump(e.key === 'ArrowUp' ? 1 : -1, e.shiftKey ? 10 : e.altKey ? 0.1 : 1); } rest.onKeyDown?.(e); }}
      onBlur={() => { let n = Number(txt); if (txt === '' || !Number.isFinite(n)) return; if (min != null) n = Math.max(min, n); if (max != null) n = Math.min(max, n); setTxt(n); if (n !== Number(value)) onChange(n); }} />
    <span className="numarr" aria-hidden="false">
      <button type="button" tabIndex={-1} aria-label="Increase" onMouseDown={press(1)} onMouseUp={stop} onMouseLeave={stop} onTouchStart={press(1)} onTouchEnd={stop} onContextMenu={(e) => e.preventDefault()}><svg width="10" height="6" viewBox="0 0 10 6"><path d="M1 5l4-4 4 4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
      <button type="button" tabIndex={-1} aria-label="Decrease" onMouseDown={press(-1)} onMouseUp={stop} onMouseLeave={stop} onTouchStart={press(-1)} onTouchEnd={stop} onContextMenu={(e) => e.preventDefault()}><svg width="10" height="6" viewBox="0 0 10 6"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
    </span>
  </span>;
}
export function Field({ label, children, hint, className = '' }) { return <label className={'f ' + className}><span>{label}</span>{children}{hint && <span className="help">{hint}</span>}</label>; }
export function Check({ checked, onChange, children }) { return <label className="check"><input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />{children}</label>; }
export function Switch({ checked, onChange, label }) { return <label className="row gap-s" style={{ cursor: 'pointer' }}><span className="switch"><input type="checkbox" checked={!!checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} /><span /></span>{label && <span className="muted">{label}</span>}</label>; }
export const Spinner = () => <span className="spin" role="progressbar" aria-label="Loading" />;
export function Empty({ title, children, action }) { return <div className="empty"><h3>{title}</h3><div style={{ maxWidth: 440, margin: '0 auto' }}>{children}</div>{action && <div className="mt">{action}</div>}</div>; }
export function Notice({ kind = '', children }) { return <div className={'notice ' + kind}><Icon n={kind === 'bad' || kind === 'warn' ? 'warn' : 'info'} size={16} /><div>{children}</div></div>; }
export function Loading({ label = 'Loading' }) { return <div className="row" style={{ padding: 28, justifyContent: 'center' }}><Spinner /><span className="muted">{label}</span></div>; }

// ---------- data hooks ----------
export function usePoll(fn, ms, deps = []) {
  const [state, set] = useState({ data: null, error: null, loading: true });
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    let alive = true, timer;
    const run = async () => { try { const d = await ref.current(); if (alive) set({ data: d, error: null, loading: false }); } catch (e) { if (alive) set((s) => ({ ...s, error: e, loading: false })); } if (alive && ms) timer = setTimeout(run, ms); };
    set((s) => ({ ...s, loading: true })); run();
    return () => { alive = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}
// Live quotes: pushed by the server the moment Angel One sends a tick (one shared stream, see lib/liveFeed.js).
// ids: array of instrument ids. Returns { [id]: quote }. State is updated at most once per animation frame.
export function useQuotes(ids) {
  const [q, setQ] = useState({}); const key = (ids || []).filter(Boolean).join(',');
  useEffect(() => {
    if (!key) return undefined;
    let buf = {}, raf = 0;
    const flush = () => { raf = 0; const d = buf; buf = {}; setQ((p) => ({ ...p, ...d })); };
    const off = subscribeFeed(key.split(','), (d) => { Object.assign(buf, d); if (!raf) raf = requestAnimationFrame(flush); });
    return () => { off(); if (raf) cancelAnimationFrame(raf); };
  }, [key]);
  return q;
}
export function useLocal(key, initial) {
  const [v, set] = useState(() => { try { const s = localStorage.getItem(key); return s != null ? JSON.parse(s) : initial; } catch { return initial; } });
  const setter = useCallback((x) => set((p) => { const n = typeof x === 'function' ? x(p) : x; try { localStorage.setItem(key, JSON.stringify(n)); } catch { /* storage blocked */ } return n; }), [key]);
  return [v, setter];
}
export function useDebounced(v, ms = 300) { const [d, set] = useState(v); useEffect(() => { const t = setTimeout(() => set(v), ms); return () => clearTimeout(t); }, [v, ms]); return d; }
export function useMedia(q) { const [m, set] = useState(() => window.matchMedia(q).matches); useEffect(() => { const x = window.matchMedia(q), f = () => set(x.matches); x.addEventListener('change', f); return () => x.removeEventListener('change', f); }, [q]); return m; }
export const useIsMobile = () => useMedia('(max-width: 760px)');

// Date box that shows 14/Aug/2026. Type a date or use the calendar button. value / onChange use 2026-08-14.
export function DateInput({ value, onChange, min, max, className = 'input', ...rest }) {
  const [txt, setTxt] = useState(isoToDmy(value)), pick = useRef(null);
  useEffect(() => setTxt(isoToDmy(value)), [value]);
  const commit = () => { const iso = dmyToIso(txt); if (!iso || (min && iso < min) || (max && iso > max)) { setTxt(isoToDmy(value)); return; } if (iso !== value) onChange(iso); setTxt(isoToDmy(iso)); };
  return (
    <span style={{ position: 'relative', display: 'inline-flex', flex: 1, minWidth: 138 }}>
      <input className={className} style={{ width: '100%', paddingRight: 34 }} inputMode="text" placeholder="14/Aug/2026" value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} {...rest} />
      <button type="button" className="btn ghost sm" aria-label="Pick date from calendar" style={{ position: 'absolute', right: 2, top: '50%', transform: 'translateY(-50%)', padding: '2px 6px' }} onClick={() => { try { pick.current?.showPicker?.(); } catch { pick.current?.focus(); } }}>📅</button>
      <input ref={pick} type="date" tabIndex={-1} aria-hidden="true" value={value || ''} min={min} max={max} onChange={(e) => e.target.value && onChange(e.target.value)} style={{ position: 'absolute', right: 0, bottom: 0, width: 1, height: 1, opacity: 0, pointerEvents: 'none' }} />
    </span>
  );
}
