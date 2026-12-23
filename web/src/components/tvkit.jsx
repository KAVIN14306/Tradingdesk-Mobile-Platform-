import { useEffect, useMemo, useRef, useState } from 'react';
import { Num } from './ui.jsx';

// ---------- colour helpers ----------
const NAMES = { aqua: '#00BCD4', black: '#363A45', blue: '#2962FF', fuchsia: '#E040FB', gray: '#787B86', green: '#4CAF50', lime: '#00E676', maroon: '#880E4F', navy: '#311B92', olive: '#808000', orange: '#FF9800', purple: '#9C27B0', red: '#F23645', silver: '#B2B5BE', teal: '#00897B', white: '#FFFFFF', yellow: '#FDD835' };
export function parseCol(v) {
  if (typeof v !== 'string' || !v) return null;
  const nm = NAMES[v.replace(/^color\./, '').toLowerCase()]; if (nm) v = nm;
  let m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})?$/i.exec(v); if (m) return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16), a: m[4] ? parseInt(m[4], 16) / 255 : 1 };
  m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v); if (m) return { r: parseInt(m[1] + m[1], 16), g: parseInt(m[2] + m[2], 16), b: parseInt(m[3] + m[3], 16), a: 1 };
  m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(v); if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  return null;
}
const h2 = (n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');
export const toHex = ({ r, g, b, a = 1 }) => '#' + h2(r) + h2(g) + h2(b) + (a < 0.995 ? h2(a * 255) : '');
const mix = (c, to, t) => ({ r: c.r + (to - c.r) * t, g: c.g + (to - c.g) * t, b: c.b + (to - c.b) * t, a: 1 });
const HUES = ['#f23645', '#ff9800', '#ffeb3b', '#4caf50', '#089981', '#00bcd4', '#2962ff', '#673ab7', '#9c27b0', '#e91e63'];
const GRAYS = ['#ffffff', '#dbdbdb', '#b2b5be', '#9598a1', '#787b86', '#5d606b', '#434651', '#2a2e39', '#131722', '#000000'];
const PALETTE = [GRAYS, ...[[0.82, 255], [0.65, 255], [0.45, 255], [0.25, 255], [0, 0], [0.25, 0], [0.5, 0]].map(([t, to]) => HUES.map((h) => toHex(t ? mix(parseCol(h), to, t) : parseCol(h))))];

// TradingView-style swatch: click for the palette, a custom colour and an opacity slider.
export function ColorSwatch({ value, onChange, label = 'Colour', alpha = true }) {
  const [open, setOpen] = useState(false); const [pos, setPos] = useState({ top: 0, left: 0 }); const ref = useRef(null), nat = useRef(null);
  const toggle = () => { if (!open && ref.current) { const r = ref.current.getBoundingClientRect(), h = 250; setPos({ top: r.bottom + 6 + h > window.innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6, left: Math.max(8, Math.min(r.right - 244, window.innerWidth - 252)) }); } setOpen(!open); };
  const c = parseCol(value) || null, solid = c ? toHex({ ...c, a: 1 }) : '#2962ff';
  useEffect(() => { if (!open) return undefined; const f = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); }; const k = (e) => e.key === 'Escape' && setOpen(false); document.addEventListener('pointerdown', f); document.addEventListener('keydown', k); return () => { document.removeEventListener('pointerdown', f); document.removeEventListener('keydown', k); }; }, [open]);
  const set = (hex, a = c?.a ?? 1) => { const p = parseCol(hex); if (p) onChange(toHex({ ...p, a })); };
  return (
    <span className="cs" ref={ref}>
      <button type="button" className="cs-btn" aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={toggle}>
        <span className="cs-chk" /><span className="cs-fill" style={{ background: c ? `rgba(${c.r},${c.g},${c.b},${c.a})` : 'transparent' }} />
      </button>
      {open && (
        <div className="cs-pop" role="dialog" aria-label={label} style={{ top: pos.top, left: pos.left }}>
          {PALETTE.map((row, i) => <div className="cs-row" key={i}>{row.map((h) => <button type="button" key={h} className={'cs-dot' + (h.toLowerCase() === solid.toLowerCase() ? ' on' : '')} style={{ background: h }} aria-label={h} onClick={() => set(h)} />)}</div>)}
          <div className="cs-sep" />
          <div className="cs-custom"><button type="button" className="cs-add" aria-label="Custom colour" onClick={() => nat.current?.click()}>+</button><input ref={nat} type="color" value={solid} onChange={(e) => set(e.target.value)} className="cs-native" tabIndex={-1} /><span className="faint num">{(c ? toHex({ ...c, a: 1 }) : '—').toUpperCase()}</span></div>
          {alpha && <div className="cs-op"><span>Opacity</span><input type="range" min="0" max="100" value={Math.round((c?.a ?? 1) * 100)} onChange={(e) => set(solid, Number(e.target.value) / 100)} aria-label="Opacity" /><span className="num">{Math.round((c?.a ?? 1) * 100)}%</span></div>}
        </div>
      )}
    </span>
  );
}

export const Chk = ({ checked, onChange, label, disabled, title }) => <label className={'tvs-chk' + (disabled ? ' dis' : '')} title={title}><input type="checkbox" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>;
export const Info = ({ text }) => (text ? <span className="tvs-info" title={text} aria-label={text} role="img" tabIndex={0}>i</span> : null);

// ---------- Visibility tab (shared) ----------
export const VIS_UNITS = [
  { k: 'ticks', l: 'Ticks', min: 1, max: 1, single: true, off: true }, { k: 'seconds', l: 'Seconds', min: 1, max: 59, off: true },
  { k: 'minutes', l: 'Minutes', min: 1, max: 59 }, { k: 'hours', l: 'Hours', min: 1, max: 24 }, { k: 'days', l: 'Days', min: 1, max: 366 },
  { k: 'weeks', l: 'Weeks', min: 1, max: 52 }, { k: 'months', l: 'Months', min: 1, max: 12 }, { k: 'ranges', l: 'Ranges', min: 1, max: 1, single: true, off: true },
];
export function visibleOnTf(vis, tf) {
  if (!vis) return true;
  const u = tf < 60 ? ['minutes', tf] : tf < 1440 ? ['hours', tf / 60] : tf === 1440 ? ['days', 1] : tf === 10080 ? ['weeks', 1] : ['months', 1];
  const v = vis[u[0]]; if (!v) return true; if (v.on === false) return false;
  return u[1] >= (v.min ?? 1) && u[1] <= (v.max ?? 9999);
}
export function VisibilityTab({ vis, setVis }) {
  const vz = (u) => ({ on: true, min: u.min, max: u.max, ...(vis[u.k] || {}) });
  const setVz = (u, patch) => setVis({ ...vis, [u.k]: { ...vz(u), ...patch } });
  return (
    <>
      {VIS_UNITS.map((u) => { const z = vz(u); return (
        <div className="tvs-vis" key={u.k}>
          <Chk checked={z.on} onChange={(v) => setVz(u, { on: v })} label={u.l} disabled={u.off} />
          {!u.single && <><Num value={z.min} onChange={(v) => setVz(u, { min: Math.max(u.min, Math.min(Number(v) || u.min, z.max)) })} min={u.min} max={u.max} step={1} disabled={!z.on} />
            <input type="range" min={u.min} max={u.max} value={z.max} disabled={!z.on} onChange={(e) => setVz(u, { max: Math.max(z.min, Number(e.target.value)) })} aria-label={`${u.l} maximum`} />
            <Num value={z.max} onChange={(v) => setVz(u, { max: Math.min(u.max, Math.max(Number(v) || u.max, z.min)) })} min={u.min} max={u.max} step={1} disabled={!z.on} /></>}
        </div>); })}
      <p className="faint" style={{ fontSize: 12, margin: '10px 0 0' }}>Ticks, seconds and ranges are greyed out: this platform charts minute, hour and day candles only.</p>
    </>
  );
}

// ---------- dialog shell (title, tabs, scrolling body, "..." menu, Cancel / Ok) ----------
// "Save as default": per-indicator-type default settings kept in this browser
export const getIndDefault = (type) => { try { return JSON.parse(localStorage.getItem('sd_ind_defaults') || '{}')[type] || null; } catch { return null; } };
export const setIndDefault = (type, v) => { try { const m = JSON.parse(localStorage.getItem('sd_ind_defaults') || '{}'); m[type] = v; localStorage.setItem('sd_ind_defaults', JSON.stringify(m)); } catch { /* storage unavailable */ } };
export function TvDialog({ title, tabs, tab, setTab, onOk, onCancel, onReset, onSaveDefault, children }) {
  const [menu, setMenu] = useState(false); const dlg = useRef(null);
  useEffect(() => { dlg.current?.focus(); }, []);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="tvs" role="dialog" aria-modal="true" aria-label={title} ref={dlg} tabIndex={-1} onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'range') onOk(); }}>
        <div className="tvs-head"><h3>{title}</h3><button className="tvs-x" onClick={onCancel} aria-label="Close">×</button></div>
        <div className="tvs-tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        <div className="tvs-body">{children}</div>
        <div className="tvs-foot">
          <span className="tv-more"><button className="btn ghost sm" aria-label="More" onClick={() => setMenu(!menu)}>• • •</button>{menu && <div className="tv-menu up" role="menu"><button role="menuitem" onClick={() => { setMenu(false); onReset(); }}>Reset settings</button>{onSaveDefault && <button role="menuitem" onClick={() => { setMenu(false); onSaveDefault(); }}>Save as default</button>}</div>}</span>
          <span className="grow" /><button className="btn ghost" onClick={onCancel}>Cancel</button><button className="btn" onClick={onOk}>Ok</button>
        </div>
      </div>
    </div>
  );
}
