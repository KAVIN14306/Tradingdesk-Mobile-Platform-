import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sheet, Seg, Check, Field, Num } from './ui.jsx';
import { GROUPS, TEXT_KINDS, TOOLS, TOOLS_LIST, drawOne, handleAt, hitTest, newDrawing } from '../lib/drawings-core.js';

// ---------- icons (24px stroke glyphs) ----------
const ICON = {
  cursor: 'M6 3l12 8-5.5 1.5L10 18z', crosshair: 'M12 3v18M3 12h18', eraser: 'M4 16l8-9 7 6-5 6H8zM10 20h10', zoom: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5M11 8v6M8 11h6',
  trend: 'M5 19L19 5M5 17.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3M19 3.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3', ray: 'M5 18L21 6M5 16.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3', info: 'M4 19L15 8M15 4h6v6h-6z', extended: 'M2 21L22 3M12 12h.01',
  angle: 'M4 19h16M4 19L16 7M10 19a6 6 0 00-1.8-4.2', hline: 'M3 12h18M8 9v6', hray: 'M7 12h14M4.5 12a1.5 1.5 0 103 0 1.5 1.5 0 10-3 0', vline: 'M12 3v18M9 8h6', cross: 'M12 3v18M3 12h18M9 9h6v6H9z', arrow: 'M5 19L19 5M10 5h9v9',
  channel: 'M4 15L18 5M4 21L18 11M4 15v6M18 5v6', fib: 'M3 4h18M3 9h18M3 14h18M3 20h18', fibext: 'M3 6h18M3 12h12M3 18h18M15 12l5-6', fibchan: 'M4 18L20 8M4 12L16 4M8 21L20 13', fibtime: 'M5 4v16M9 4v16M13 4v16M20 4v16',
  pitchfork: 'M4 19L20 7M4 19L9 6M4 19L16 20M9 6L20 7M16 20L20 7', gannbox: 'M4 4h16v16H4zM4 4l16 16M4 20L20 4M4 12h16M12 4v16', gannfan: 'M4 20L20 4M4 20L20 10M4 20L20 16M4 20L14 4M4 20L8 4', gannsq: 'M4 4h16v16H4zM4 4l16 16M12 4v16M4 12h16M8 4v16M16 4v16',
  xabcd: 'M3 17L8 5l5 11 5-8 3 8', cypher: 'M3 14L9 5l5 12 7-9', abcd: 'M4 18L9 8l6 8 5-10', hs: 'M2 17l4-5 3 3 3-9 3 9 3-3 4 5', triangle: 'M4 5l16 5M4 19l16-9M4 5l5 14',
  long: 'M4 4h16v8H4zM4 12h16v8H4zM9 9l3-3 3 3', short: 'M4 4h16v8H4zM4 12h16v8H4zM9 15l3 3 3-3', prange: 'M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4', drange: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4', measure: 'M3 17L17 3l4 4L7 21zM8 12l2 2M11 9l2 2M14 6l2 2',
  rect: 'M4 6h16v12H4z', ellipse: 'M12 5c5 0 9 3 9 7s-4 7-9 7-9-3-9-7 4-7 9-7z', tri: 'M12 4l9 16H3z', brush: 'M4 20c3-1 4-4 6-4s2 3 4 1 2-8 6-12',
  text: 'M5 6V4h14v2M12 4v16M9 20h6', note: 'M4 4h16v13H9l-5 4z', flag: 'M6 21V4M6 4h12l-3 4 3 4H6', plabel: 'M3 12l5-5h13v10H8z',
  magnet: 'M6 4v8a6 6 0 0012 0V4h-4v8a2 2 0 01-4 0V4zM6 8h4M14 8h4', lock: 'M7 11V8a5 5 0 0110 0v3M5 11h14v10H5z', unlock: 'M7 11V8a5 5 0 019.5-2M5 11h14v10H5z', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 100 6 3 3 0 000-6', eyeoff: 'M3 3l18 18M10.6 6.1A9.8 9.8 0 0112 5c6 0 10 7 10 7a17 17 0 01-3.2 3.9M6.5 7.5C3.8 9.3 2 12 2 12s4 7 10 7a9.6 9.6 0 004.2-1', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6', stay: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z', gear: 'M12 9a3 3 0 100 6 3 3 0 000-6zM19 12l2-1-1-3-2 .5-1.5-1.5.5-2-3-1-1 2h-2l-1-2-3 1 .5 2L6 8.5 4 8l-1 3 2 1v0l-2 1 1 3 2-.5L7.5 17l-.5 2 3 1 1-2h2l1 2 3-1-.5-2 1.5-1.5 2 .5 1-3z', copy: 'M8 8h12v12H8zM4 16V4h12', camera: 'M3 8h4l2-3h6l2 3h4v12H3zM12 11a3.5 3.5 0 100 7 3.5 3.5 0 000-7',
};
export const Ico = ({ n, size = 20 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[n] || ICON.trend} /></svg>;

const clone = (o) => JSON.parse(JSON.stringify(o));
const strip = (list) => JSON.stringify(list, (k, v) => (k === '_h' ? undefined : v));
const loadList = (id) => { try { const l = JSON.parse(localStorage.getItem('sd_draw_' + id) || '[]'); return Array.isArray(l) ? l.filter((d) => TOOLS[d.kind]) : []; } catch { return []; } };
const fmtP = (p) => (Number.isFinite(p) ? p.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-');

// ---------- hook: owns drawings, tools, pointer handling and the paint loop ----------
export function useDrawings({ chart, series, bars, tf, instId, hostRef, dark, hooks, onSnap }) {
  const S = useRef({ list: [], sel: null, draft: null, tool: 'cursor', magnet: 'off', keep: false, hideAll: false, lockAll: false, rev: 0, undo: [], redo: [], zoom: null, edit: null, groupTool: {} });
  const [, force] = useState(0); const bump = useCallback(() => { S.current.rev++; force((n) => n + 1); }, []);
  const canvasRef = useRef(null); const A = useRef({}); A.current = { chart, series, bars, tf, dark, hooks, onSnap };
  const step = () => (A.current.tf >= 1440 ? 86400 : A.current.tf * 60);
  const idxOf = useCallback((t) => { const b = A.current.bars.current || []; const n = b.length, st = step(); if (!n) return 0; if (t <= b[0].time) return (t - b[0].time) / st; if (t >= b[n - 1].time) return n - 1 + (t - b[n - 1].time) / st; let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m].time <= t) lo = m; else hi = m; } return lo + (t - b[lo].time) / (b[lo + 1].time - b[lo].time); }, []);
  const timeOf = useCallback((x) => { const b = A.current.bars.current || []; const n = b.length, st = step(); if (!n) return 0; if (x <= 0) return b[0].time + x * st; if (x >= n - 1) return b[n - 1].time + (x - n + 1) * st; const i = Math.floor(x); return b[i].time + (x - i) * (b[i + 1].time - b[i].time); }, []);

  const save = useCallback(() => { try { localStorage.setItem('sd_draw_' + instId, strip(S.current.list)); } catch { /* storage full */ } }, [instId]);
  const snap = useCallback(() => { const s = S.current; A.current.onSnap?.(); s.undo.push(strip(s.list)); if (s.undo.length > 60) s.undo.shift(); s.redo = []; }, []);
  useEffect(() => { const s = S.current; s.list = loadList(instId); s.sel = null; s.draft = null; s.undo = []; s.redo = []; bump(); }, [instId, bump]);

  const act = useMemo(() => ({
    setTool: (id) => { const s = S.current; s.tool = id; s.draft = null; s.zoom = null; if (TOOLS[id]) s.groupTool[TOOLS[id].group] = id; if (id !== 'cursor') s.sel = null; bump(); },
    setMagnet: (m) => { S.current.magnet = m; bump(); }, toggleKeep: () => { S.current.keep = !S.current.keep; bump(); },
    toggleHide: () => { S.current.hideAll = !S.current.hideAll; bump(); }, toggleLock: () => { S.current.lockAll = !S.current.lockAll; bump(); },
    select: (id) => { S.current.sel = id; bump(); },
    update: (id, patch, pts) => { const d = S.current.list.find((x) => x.id === id); if (!d) return; if (patch) d.s = { ...d.s, ...patch }; if (pts) d.pts = pts; save(); bump(); },
    patchFlags: (id, patch) => { const d = S.current.list.find((x) => x.id === id); if (d) { Object.assign(d, patch); save(); bump(); } },
    remove: (id) => { const s = S.current; snap(); s.list = s.list.filter((d) => d.id !== id); if (s.sel === id) s.sel = null; save(); bump(); },
    clone: (id) => { const s = S.current, d = s.list.find((x) => x.id === id); if (!d) return; snap(); const c = { ...clone({ ...d, _h: undefined }), id: d.id + 'c' + Date.now().toString(36), pts: d.pts.map((p) => ({ t: timeOf(idxOf(p.t) + 4), p: p.p })) }; s.list.push(c); s.sel = c.id; save(); bump(); },
    clearAll: () => { const s = S.current; if (!s.list.length) return; snap(); s.list = []; s.sel = null; save(); bump(); },
    undo: () => { const s = S.current; if (!s.undo.length) return; s.redo.push(strip(s.list)); s.list = JSON.parse(s.undo.pop()); s.sel = null; save(); bump(); },
    redo: () => { const s = S.current; if (!s.redo.length) return; s.undo.push(strip(s.list)); s.list = JSON.parse(s.redo.pop()); s.sel = null; save(); bump(); },
    openSettings: (id) => { const s = S.current, d = s.list.find((x) => x.id === id); if (d) { s.sel = id; s.edit = { id, backup: clone({ ...d, _h: undefined }) }; bump(); } },
    closeSettings: (cancel) => { const s = S.current; if (s.edit && cancel) { const i = s.list.findIndex((d) => d.id === s.edit.id); if (i >= 0) s.list[i] = s.edit.backup; save(); } s.edit = null; bump(); },
    resetZoom: () => { const a = A.current; try { a.series.applyOptions({ autoscaleInfoProvider: (orig) => orig() }); a.series.priceScale().applyOptions({ autoScale: true }); } catch { /* chart gone */ } },
  }), [bump, save, snap, idxOf, timeOf]);

  // pointer handling on the chart host
  useEffect(() => {
    const host = hostRef.current; if (!host || !chart || !series) return undefined;
    const ts = chart.timeScale();
    const local = (e) => { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const pw = () => Math.max(0, host.clientWidth - (chart.priceScale('right').width() || 0) - (chart.priceScale('left').width?.() || 0)); // ts.width() is 0 while the time axis is hidden (indicator panes)
    const plot = () => ({ W: pw(), H: host.clientHeight - ts.height() });
    const inPlot = (p) => { const { W, H } = plot(); return p.x >= 0 && p.x < W && p.y >= 0 && p.y < H; };
    const toPoint = (pos, magnet = true) => {
      const idx = ts.coordinateToLogical(pos.x), price = series.coordinateToPrice(pos.y); if (idx == null || price == null) return null;
      let t = timeOf(idx), p = price; const s = S.current;
      if (magnet && s.magnet !== 'off') { const bar = (A.current.bars.current || [])[Math.round(idx)]; if (bar) { t = bar.time; let best = p, bd = Infinity; for (const v of [bar.open, bar.high, bar.low, bar.close]) { const dd = Math.abs(series.priceToCoordinate(v) - pos.y); if (dd < bd) { bd = dd; best = v; } } if (s.magnet === 'strong' || bd <= 26) p = best; } }
      return { t, p };
    };
    const findHit = (pos) => {
      const s = S.current; if (s.hideAll) return null;
      const sel = s.list.find((d) => d.id === s.sel);
      if (sel && !sel.hidden) { const h = handleAt(sel, pos.x, pos.y); if (h >= 0) return { d: sel, handle: h }; }
      for (let i = s.list.length - 1; i >= 0; i--) { const d = s.list[i]; if (!d.hidden && hitTest(d, pos.x, pos.y)) return { d, handle: -1 }; }
      return null;
    };
    const commit = () => {
      const s = S.current, dr = s.draft; if (!dr) return; const tool = TOOLS[dr.tool];
      if (dr.pts.length < (tool.freehand ? 2 : tool.pts)) return;
      snap(); const d = newDrawing(tool.id, dr.pts); s.list.push(d); s.sel = d.id; s.draft = null; if (!s.keep) s.tool = 'cursor';
      if (TEXT_KINDS.has(d.kind)) s.edit = { id: d.id, backup: clone({ ...d, _h: undefined }), isNew: true };
      save(); bump();
    };
    let drag = null;
    const onDown = (e) => {
      if (e.button !== 0 || e.target.closest?.('.tv-float, .tv-fly, .tv-left, .overlay')) return;
      const pos = local(e); if (!inPlot(pos)) return; const s = S.current;
      if (s.tool === 'cursor') {
        const hit = findHit(pos);
        if (!hit) { if (s.sel) { s.sel = null; bump(); } return; }
        e.stopPropagation(); e.preventDefault(); s.sel = hit.d.id;
        if (hit.d.locked || s.lockAll) { bump(); return; }
        const raw = toPoint(pos, false); drag = { d: hit.d, handle: hit.handle, i0: ts.coordinateToLogical(pos.x), p0: raw?.p, orig: hit.d.pts.map((p) => ({ i: idxOf(p.t), p: p.p })), moved: false, snapped: false }; bump(); return;
      }
      e.stopPropagation(); e.preventDefault();
      if (s.tool === 'eraser') { const hit = findHit(pos); if (hit) act.remove(hit.d.id); return; }
      if (s.tool === 'zoom') { s.zoom = { x0: pos.x, y0: pos.y, x1: pos.x, y1: pos.y }; bump(); return; }
      const tool = TOOLS[s.tool]; if (!tool) return; const pt = toPoint(pos); if (!pt) return;
      if (tool.freehand) { s.draft = { tool: tool.id, pts: [pt], free: true }; bump(); return; }
      if (!s.draft) s.draft = { tool: tool.id, pts: [pt], preview: pt, down: pos }; else { s.draft.pts.push(pt); s.draft.preview = pt; }
      if (s.draft.pts.length >= tool.pts) commit(); else bump();
    };
    const onMove = (e) => {
      const s = S.current, pos = local(e);
      if (drag) {
        const d = drag.d; if (!drag.moved) { snap(); drag.moved = true; }
        const pt = toPoint(pos, drag.handle >= 0); if (!pt) return;
        if (drag.handle >= 0) {
          if (d.kind === 'long' || d.kind === 'short') { if (drag.handle === 0) d.pts[0] = pt; else if (drag.handle === 1) { d.pts[1] = pt; d.pts[2] = { t: pt.t, p: d.pts[2].p }; } else d.pts[2] = { t: d.pts[1].t, p: pt.p }; }
          else d.pts[drag.handle] = pt;
        } else { const i1 = ts.coordinateToLogical(pos.x), raw = toPoint(pos, false); if (i1 == null || !raw) return; const di = i1 - drag.i0, dp = raw.p - drag.p0; d.pts = drag.orig.map((o) => ({ t: timeOf(o.i + di), p: o.p + dp })); }
        bump(); return;
      }
      if (s.zoom) { s.zoom.x1 = pos.x; s.zoom.y1 = pos.y; bump(); return; }
      if (s.draft) {
        if (s.draft.free) { const pt = toPoint(pos, false); const last = s.draft.pts[s.draft.pts.length - 1]; if (pt && (Math.abs(pt.t - last.t) > 0 || Math.abs(pt.p - last.p) > 0)) { s.draft.pts.push(pt); bump(); } return; }
        const pt = toPoint(pos); if (pt) { s.draft.preview = pt; bump(); }
      }
    };
    const onUp = (e) => {
      const s = S.current, pos = local(e);
      if (drag) { if (drag.moved) save(); drag = null; bump(); return; }
      if (s.zoom) {
        const z = s.zoom; s.zoom = null;
        if (Math.abs(z.x1 - z.x0) > 12 && Math.abs(z.y1 - z.y0) > 12) {
          const i0 = ts.coordinateToLogical(Math.min(z.x0, z.x1)), i1 = ts.coordinateToLogical(Math.max(z.x0, z.x1)), pa = series.coordinateToPrice(Math.min(z.y0, z.y1)), pb = series.coordinateToPrice(Math.max(z.y0, z.y1));
          if (i0 != null && i1 != null && pa != null && pb != null) { ts.setVisibleLogicalRange({ from: i0, to: i1 }); series.applyOptions({ autoscaleInfoProvider: () => ({ priceRange: { minValue: Math.min(pa, pb), maxValue: Math.max(pa, pb) } }) }); }
        }
        s.tool = 'cursor'; bump(); return;
      }
      const dr = s.draft; if (!dr) return;
      if (dr.free) { commit(); return; }
      if (dr.pts.length === 1 && TOOLS[dr.tool].pts === 2 && dr.down && Math.hypot(pos.x - dr.down.x, pos.y - dr.down.y) > 8) { const pt = toPoint(pos); if (pt) { dr.pts.push(pt); commit(); } }
    };
    const onDbl = (e) => { if (e.target.closest?.('.overlay, .tv-float')) return; const pos = local(e); if (!inPlot(pos)) return; const hit = findHit(pos); if (hit) { e.stopPropagation(); act.openSettings(hit.d.id); } };
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase(); if (['input', 'textarea', 'select'].includes(tag) || e.target?.isContentEditable) return; const s = S.current;
      if ((e.key === 'Delete' || e.key === 'Backspace') && s.sel) { e.preventDefault(); const d = s.list.find((x) => x.id === s.sel); if (d && !d.locked) act.remove(s.sel); }
      else if (e.key === 'Escape') { if (s.edit) return; s.draft = null; s.zoom = null; if (s.tool !== 'cursor') s.tool = 'cursor'; else s.sel = null; bump(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); const h = A.current.hooks?.current; if (e.shiftKey) (h?.redo || act.redo)(); else (h?.undo || act.undo)(); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); (A.current.hooks?.current?.redo || act.redo)(); }
    };
    host.addEventListener('pointerdown', onDown, true); window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); host.addEventListener('dblclick', onDbl, true); window.addEventListener('keydown', onKey);

    // paint loop: redraws only when the view or the drawings changed
    const canvas = canvasRef.current; let raf = 0, last = '';
    const paint = () => {
      const s = S.current, W = pw(), H = host.clientHeight - ts.height(), dpr = window.devicePixelRatio || 1, w = host.clientWidth, h = host.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; }
      const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
      const surf = { ctx, W, H, dark: A.current.dark, X: (t) => ts.logicalToCoordinate(idxOf(t)), XI: (i) => ts.logicalToCoordinate(i), Y: (p) => series.priceToCoordinate(p), I: idxOf, fmt: fmtP };
      if (!s.hideAll) for (const d of s.list) if (!d.hidden) drawOne(surf, d, { selected: d.id === s.sel && s.tool === 'cursor' });
      const dr = s.draft;
      if (dr && dr.pts.length) {
        const tool = TOOLS[dr.tool], pts = dr.free ? dr.pts : [...dr.pts, ...(dr.preview ? [dr.preview] : [])];
        if (pts.length >= (dr.free ? 2 : Math.min(2, tool.pts)) || tool.pts === 1) { const tmp = newDrawing(dr.tool, pts); tmp.s = clone(tool.style); ctx.globalAlpha = 0.9; drawOne(surf, tmp, { selected: true }); ctx.globalAlpha = 1; }
        else { const x = surf.X(pts[0].t), y = surf.Y(pts[0].p); ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fillStyle = '#2962ff'; ctx.fill(); }
      }
      if (s.zoom) { const z = s.zoom; ctx.fillStyle = 'rgba(41,98,255,.15)'; ctx.strokeStyle = '#2962ff'; ctx.lineWidth = 1; ctx.fillRect(Math.min(z.x0, z.x1), Math.min(z.y0, z.y1), Math.abs(z.x1 - z.x0), Math.abs(z.y1 - z.y0)); ctx.strokeRect(Math.min(z.x0, z.x1), Math.min(z.y0, z.y1), Math.abs(z.x1 - z.x0), Math.abs(z.y1 - z.y0)); }
      ctx.restore();
    };
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const vr = ts.getVisibleLogicalRange(), sig = [host.clientWidth, host.clientHeight, vr?.from, vr?.to, series.priceToCoordinate(1000), series.priceToCoordinate(30000), S.current.rev, A.current.dark, A.current.bars.current?.length].join('|');
      if (sig !== last) { last = sig; try { paint(); } catch { /* a bad drawing must never break the chart */ } }
    };
    loop();
    return () => { cancelAnimationFrame(raf); host.removeEventListener('pointerdown', onDown, true); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); host.removeEventListener('dblclick', onDbl, true); window.removeEventListener('keydown', onKey); };
  }, [chart, series, hostRef, act, bump, idxOf, timeOf, save, snap]);

  const s = S.current;
  return { s, act, canvasRef, sel: s.list.find((d) => d.id === s.sel) || null, canUndo: s.undo.length > 0, canRedo: s.redo.length > 0 };
}

// ---------- left toolbar ----------
export function DrawToolbar({ kit, hideInd, setHideInd }) {
  const { s, act } = kit; const [open, setOpen] = useState(null); const [pos, setPos] = useState({ top: 0, left: 50 });
  const flyAt = (e) => { const r = e.currentTarget.closest('.tv-grp')?.getBoundingClientRect(); if (r) setPos({ top: Math.max(8, Math.min(r.top, window.innerHeight - 320)), left: r.right + 6 }); };
  useEffect(() => { if (!open) return undefined; const f = (e) => { if (!e.target.closest?.('.tv-left, .tv-fly')) setOpen(null); }; window.addEventListener('pointerdown', f); return () => window.removeEventListener('pointerdown', f); }, [open]);
  const anyHidden = s.hideAll || hideInd; // per-drawing hide is separate: it lives on each drawing's own bar / objects list
  const showAll = () => { if (s.hideAll) act.toggleHide(); setHideInd(false); };
  const pick = (id) => { act.setTool(id); setOpen(null); };
  return (
    <div className="tv-left" role="toolbar" aria-label="Drawing tools" aria-orientation="vertical">
      <button className={'tv-btn' + (s.tool === 'cursor' ? ' on' : '')} title="Cursor (Esc)" onClick={() => pick('cursor')}><Ico n="cursor" /></button>
      <div className="tv-sep" />
      {GROUPS.map((g) => { const tools = TOOLS_LIST.filter((t) => t.group === g.id), face = TOOLS[s.groupTool[g.id]] || tools[0], active = TOOLS[s.tool]?.group === g.id; return (
        <div key={g.id} className="tv-grp">
          <button className={'tv-btn' + (active ? ' on' : '')} title={`${g.name}: ${face.name}`} onClick={() => (s.tool === face.id ? pick('cursor') : pick(face.id))} onContextMenu={(e) => { e.preventDefault(); flyAt(e); setOpen(open === g.id ? null : g.id); }}><Ico n={face.id} /></button>
          <button className="tv-caret" aria-label={`${g.name} tools`} onClick={(e) => { flyAt(e); setOpen(open === g.id ? null : g.id); }}>›</button>
          {open === g.id && <div className="tv-fly" role="menu" style={{ position: 'fixed', top: pos.top, left: pos.left }}><div className="tv-fly-h">{g.name}</div>{tools.map((t) => <button key={t.id} role="menuitem" className={s.tool === t.id ? 'on' : ''} onClick={() => pick(t.id)}><Ico n={t.id} size={18} /><span>{t.name}</span></button>)}</div>}
        </div>); })}
      <div className="tv-sep" />
      <button className={'tv-btn' + (s.tool === 'zoom' ? ' on' : '')} title="Zoom in: drag a box on the chart" onClick={() => pick(s.tool === 'zoom' ? 'cursor' : 'zoom')}><Ico n="zoom" /></button>
      <button className={'tv-btn' + (s.tool === 'eraser' ? ' on' : '')} title="Eraser: click a drawing to remove it" onClick={() => pick(s.tool === 'eraser' ? 'cursor' : 'eraser')}><Ico n="eraser" /></button>
      <div className="tv-sep" />
      <div className="tv-grp"><button className={'tv-btn' + (s.magnet !== 'off' ? ' on' : '')} title={`Magnet: ${s.magnet}`} onClick={(e) => { flyAt(e); setOpen(open === 'mag' ? null : 'mag'); }}><Ico n="magnet" /></button>
        {open === 'mag' && <div className="tv-fly" role="menu" style={{ position: 'fixed', top: pos.top, left: pos.left }}><div className="tv-fly-h">Magnet</div>{[['off', 'Off'], ['weak', 'Weak: snap to OHLC when close'], ['strong', 'Strong: always snap to OHLC']].map(([v, l]) => <button key={v} className={s.magnet === v ? 'on' : ''} onClick={() => { act.setMagnet(v); setOpen(null); }}><span>{l}</span></button>)}</div>}</div>
      <button className={'tv-btn' + (s.keep ? ' on' : '')} title="Stay in drawing mode after each drawing" onClick={act.toggleKeep}><Ico n="stay" /></button>
      <button className={'tv-btn' + (s.lockAll ? ' on' : '')} title={s.lockAll ? 'Unlock all drawings' : 'Lock all drawings'} onClick={act.toggleLock}><Ico n={s.lockAll ? 'lock' : 'unlock'} /></button>
      <div className="tv-grp"><button className={'tv-btn' + (anyHidden ? ' on' : '')} title={anyHidden ? 'Show all (click to unhide)' : 'Hide'} onClick={(e) => { if (anyHidden) { showAll(); setOpen(null); return; } flyAt(e); setOpen(open === 'hide' ? null : 'hide'); }}><Ico n={anyHidden ? 'eyeoff' : 'eye'} /></button>
        {open === 'hide' && <div className="tv-fly tv-hide" role="menu" style={{ position: 'fixed', top: pos.top, left: pos.left }}><div className="tv-fly-h">Hide</div>
          {[['Hide drawings', s.hideAll && !hideInd, () => { if (s.hideAll && !hideInd) { showAll(); return; } if (!s.hideAll) act.toggleHide(); setHideInd(false); }], ['Hide indicators', hideInd && !s.hideAll, () => { if (hideInd && !s.hideAll) { showAll(); return; } if (s.hideAll) act.toggleHide(); setHideInd(true); }], ['Hide all', s.hideAll && hideInd, () => { if (!s.hideAll) act.toggleHide(); setHideInd(true); }], ['Show all', !anyHidden, showAll]].map(([l, on, fn]) => <button key={l} role="menuitemradio" aria-checked={on} className={on ? 'on' : ''} onClick={() => { fn(); setOpen(null); }}><span className="tv-radio" />{l}</button>)}</div>}</div>
      <button className="tv-btn danger" title="Remove all drawings" onClick={() => { if (!s.list.length || window.confirm(`Remove all ${s.list.length} drawings on this chart?`)) act.clearAll(); }}><Ico n="trash" /></button>
    </div>
  );
}

// ---------- overlay: canvas + floating style bar + settings ----------
export function DrawOverlay({ kit }) {
  const { s, act, sel } = kit;
  const hint = s.draft ? `${TOOLS[s.draft.tool].name}: click point ${s.draft.pts.length + 1} of ${TOOLS[s.draft.tool].pts || 'free'}` : s.tool !== 'cursor' && TOOLS[s.tool] ? `${TOOLS[s.tool].name}: ${TOOLS[s.tool].pts === 1 ? 'click on the chart' : TOOLS[s.tool].freehand ? 'press and drag' : 'click or drag to place points'}. Esc cancels.` : s.tool === 'zoom' ? 'Drag a box to zoom in' : s.tool === 'eraser' ? 'Click a drawing to remove it' : '';
  return (
    <>
      <canvas ref={kit.canvasRef} className="tv-canvas" />
      {hint && <div className="tv-hint">{hint}</div>}
      {sel && s.tool === 'cursor' && !s.edit && <FloatBar d={sel} act={act} locked={s.lockAll} />}
      {s.edit && sel && <DrawSettings key={s.edit.id} d={sel} act={act} isNew={s.edit.isNew} />}
    </>
  );
}

function FloatBar({ d, act, locked }) {
  const st = d.s, tool = TOOLS[d.kind], canFill = 'fill' in st || 'fillColor' in st;
  return (
    <div className="tv-float" role="toolbar" aria-label="Selected drawing">
      <span className="tv-name">{tool.name}</span>
      <label className="tv-col" title="Line colour"><input type="color" value={/^#[0-9a-f]{6}$/i.test(st.color) ? st.color : '#2962ff'} onChange={(e) => act.update(d.id, { color: e.target.value, ...(canFill && st.fillColor ? { fillColor: e.target.value } : {}) })} /></label>
      <select className="tv-sel" value={String(st.width)} onChange={(e) => act.update(d.id, { width: Number(e.target.value) })} title="Thickness" aria-label="Thickness">{[1, 1.5, 2, 3, 4, 6].map((w) => <option key={w} value={w}>{w}px</option>)}</select>
      <select className="tv-sel" value={st.dash} onChange={(e) => act.update(d.id, { dash: e.target.value })} title="Line style" aria-label="Line style"><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option></select>
      <button className="tv-ib" title="Settings (double-click the drawing)" onClick={() => act.openSettings(d.id)}><Ico n="gear" size={17} /></button>
      <button className="tv-ib" title="Duplicate" onClick={() => act.clone(d.id)}><Ico n="copy" size={17} /></button>
      <button className={'tv-ib' + (d.locked ? ' on' : '')} title={d.locked ? 'Unlock' : 'Lock'} onClick={() => act.patchFlags(d.id, { locked: !d.locked })}><Ico n={d.locked ? 'lock' : 'unlock'} size={17} /></button>
      <button className={'tv-ib' + (d.hidden ? ' on' : '')} title={d.hidden ? 'Show this drawing' : 'Hide this drawing'} onClick={() => act.patchFlags(d.id, { hidden: !d.hidden })}><Ico n={d.hidden ? 'eye' : 'eyeoff'} size={17} /></button>
      <button className="tv-ib danger" title="Delete (Del)" disabled={d.locked || locked} onClick={() => act.remove(d.id)}><Ico n="trash" size={17} /></button>
    </div>
  );
}

const toLocalInput = (t) => new Date(t * 1000).toISOString().slice(0, 16);
const fromLocalInput = (v) => Math.floor(Date.parse(v + ':00Z') / 1000);
const Color = ({ value, onChange, label }) => <label className="tv-colorfield"><span>{label}</span><input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#2962ff'} onChange={(e) => onChange(e.target.value)} /></label>;
const LineStyle = ({ st, up }) => <div className="grid g3 keep"><Color label="Colour" value={st.color} onChange={(v) => up({ color: v })} /><Field label="Thickness"><select className="select sm" value={String(st.width)} onChange={(e) => up({ width: Number(e.target.value) })}>{[1, 1.5, 2, 3, 4, 6].map((w) => <option key={w} value={w}>{w}px</option>)}</select></Field><Field label="Style"><select className="select sm" value={st.dash} onChange={(e) => up({ dash: e.target.value })}><option value="solid">Solid</option><option value="dashed">Dashed</option><option value="dotted">Dotted</option></select></Field></div>;
const POINT_NAMES = { long: ['Entry', 'Target', 'Stop'], short: ['Entry', 'Target', 'Stop'], xabcd: ['X', 'A', 'B', 'C', 'D'], cypher: ['X', 'A', 'B', 'C', 'D'], abcd: ['A', 'B', 'C', 'D'], hs: ['Start', 'Left shoulder', 'Neckline L', 'Head', 'Neckline R', 'Right shoulder', 'End'], pitchfork: ['Pivot', 'B', 'C'], channel: ['Start', 'End', 'Width'] };

function DrawSettings({ d, act, isNew }) {
  const [tab, setTab] = useState('style'); const st = d.s, up = (p) => act.update(d.id, p), k = d.kind, tool = TOOLS[k];
  const hasExt = ['trend', 'ray', 'info', 'extended', 'channel', 'fib', 'fibext', 'fibchan', 'angle'].includes(k), hasFill = 'fill' in st, levels = st.levels, angles = st.angles;
  const setLevel = (i, p) => up({ levels: levels.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  return (
    <Sheet title={`${tool.name} settings`} onClose={() => act.closeSettings(!isNew ? true : false)} wide
      foot={<><button className="btn ghost" onClick={() => act.closeSettings(true)}>{isNew ? 'Discard' : 'Cancel'}</button><button className="btn" onClick={() => act.closeSettings(false)}>Ok</button></>}>
      <Seg value={tab} onChange={setTab} options={[{ v: 'style', l: 'Style' }, { v: 'coords', l: 'Coordinates' }]} className="mb" />
      {tab === 'style' && <div className="col gap-l">
        {TEXT_KINDS.has(k) ? <>
          <Field label={k === 'plabel' ? 'Extra text (the price is added automatically)' : 'Text'}><textarea className="input" rows={3} value={st.text || ''} onChange={(e) => up({ text: e.target.value })} autoFocus placeholder="Type here" /></Field>
          <div className="grid g3 keep"><Color label="Text colour" value={st.color} onChange={(v) => up({ color: v })} /><Field label="Font size"><Num value={st.fontSize} min={8} max={60} onChange={(v) => v !== '' && up({ fontSize: v })} /></Field><Check checked={st.bold} onChange={(v) => up({ bold: v })}>Bold</Check></div>
          {'bg' in st && <div className="grid g2 keep"><Check checked={st.bg} onChange={(v) => up({ bg: v })}>Background</Check>{st.bg && <Color label="Background colour" value={st.bgColor} onChange={(v) => up({ bgColor: v })} />}</div>}
        </> : <>
          {k !== 'long' && k !== 'short' && <LineStyle st={st} up={up} />}
          {hasExt && <div className="row wrap" style={{ gap: 18 }}><Check checked={st.extL} onChange={(v) => up({ extL: v })}>Extend left</Check><Check checked={st.extR} onChange={(v) => up({ extR: v })}>Extend right</Check></div>}
          {(k === 'trend' || k === 'ray' || k === 'extended') && <Check checked={st.showLabel} onChange={(v) => up({ showLabel: v })}>Show price change, % and bars</Check>}
          {(k === 'hline' || k === 'hray') && <Check checked={st.showPrice} onChange={(v) => up({ showPrice: v })}>Show price label</Check>}
          {k === 'channel' && <Check checked={st.midline} onChange={(v) => up({ midline: v })}>Middle line</Check>}
          {hasFill && <div className="grid g2 keep"><Check checked={st.fill} onChange={(v) => up({ fill: v })}>Fill</Check>{st.fill && 'fillColor' in st && <Color label="Fill colour" value={st.fillColor} onChange={(v) => up({ fillColor: v })} />}{st.fill && <Field label={`Fill opacity ${Math.round((st.fillOpacity ?? 0.15) * 100)}%`}><input type="range" className="range" min={0.03} max={0.6} step={0.01} value={st.fillOpacity ?? 0.15} onChange={(e) => up({ fillOpacity: Number(e.target.value) })} /></Field>}</div>}
          {k === 'pitchfork' && <div className="grid g3 keep"><Color label="Median" value={st.median} onChange={(v) => up({ median: v })} /><Color label="Upper" value={st.upper} onChange={(v) => up({ upper: v })} /><Color label="Lower" value={st.lower} onChange={(v) => up({ lower: v })} /></div>}
          {levels && ['fib', 'fibext', 'fibchan'].includes(k) && <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}><div className="k-label" style={{ margin: 0 }}>Labels</div><select className="tv-sel" aria-label="Label horizontal alignment" value={st.lh || 'right'} onChange={(e) => up({ lh: e.target.value })}><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select><select className="tv-sel" aria-label="Label vertical alignment" value={st.lv || 'middle'} onChange={(e) => up({ lv: e.target.value })}><option value="top">Top</option><option value="middle">Middle</option><option value="bottom">Bottom</option></select></div>}
          {levels && <div><div className="k-label">Levels</div>
            <div className="row wrap" style={{ gap: 16, marginBottom: 8 }}>{'showLevels' in st && <Check checked={st.showLevels} onChange={(v) => up({ showLevels: v })}>Show levels</Check>}{'showPrices' in st && <Check checked={st.showPrices} onChange={(v) => up({ showPrices: v })}>Show prices</Check>}{'bg' in st && <Check checked={st.bg} onChange={(v) => up({ bg: v })}>Background</Check>}{'trendLine' in st && <Check checked={st.trendLine} onChange={(v) => up({ trendLine: v })}>Trend line</Check>}{'reverse' in st && <Check checked={st.reverse} onChange={(v) => up({ reverse: v })}>Reverse</Check>}{'diagonals' in st && <Check checked={st.diagonals} onChange={(v) => up({ diagonals: v })}>Diagonals</Check>}</div>
            <div className="tv-levels">{levels.map((l, i) => <div key={i} className="tv-level"><input type="checkbox" checked={l.on} onChange={(e) => setLevel(i, { on: e.target.checked })} aria-label={`Level ${l.v}`} /><input className="input sm num" type="number" step="0.001" value={l.v} onChange={(e) => setLevel(i, { v: Number(e.target.value) })} /><input type="color" value={l.color} onChange={(e) => setLevel(i, { color: e.target.value })} aria-label="Level colour" /></div>)}</div>
            <button className="btn xs ghost" style={{ marginTop: 8 }} onClick={() => up({ levels: [...levels, { v: 1.5, color: '#787b86', on: true }] })}>Add level</button></div>}
          {angles && <div><div className="k-label">Angles</div><div className="row wrap" style={{ gap: 16, marginBottom: 8 }}><Check checked={st.showLevels} onChange={(v) => up({ showLevels: v })}>Show labels</Check><Check checked={st.bg} onChange={(v) => up({ bg: v })}>Background</Check></div><div className="tv-levels">{angles.map((g, i) => <div key={i} className="tv-level"><input type="checkbox" checked={g.on} onChange={(e) => up({ angles: angles.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)) })} aria-label={g.name} /><span className="num" style={{ minWidth: 40 }}>{g.name}</span><input type="color" value={g.color} onChange={(e) => up({ angles: angles.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)) })} aria-label="Angle colour" /></div>)}</div></div>}
          {k === 'gannsq' && <Field label="Divisions"><Num value={st.divisions} min={2} max={16} onChange={(v) => v !== '' && up({ divisions: v })} /></Field>}
          {['xabcd', 'cypher', 'abcd', 'hs'].includes(k) && <div className="row wrap" style={{ gap: 18 }}><Check checked={st.labels} onChange={(v) => up({ labels: v })}>Point labels</Check>{'ratios' in st && <Check checked={st.ratios} onChange={(v) => up({ ratios: v })}>Ratios</Check>}</div>}
          {(k === 'long' || k === 'short') && <>
            <div className="grid g3 keep"><Color label="Entry line" value={st.color} onChange={(v) => up({ color: v })} /><Color label="Target" value={st.targetColor} onChange={(v) => up({ targetColor: v })} /><Color label="Stop" value={st.stopColor} onChange={(v) => up({ stopColor: v })} /></div>
            <div className="grid g2 keep"><Field label="Account size (₹)"><Num value={st.account} min={1000} onChange={(v) => v !== '' && up({ account: v })} /></Field><Field label="Risk per trade (%)"><Num value={st.risk} min={0.1} max={100} step={0.1} onChange={(v) => v !== '' && up({ risk: v })} /></Field></div>
            <p className="help">Quantity is worked out from the risk amount and the distance to the stop. Drag the three handles to move entry, target and stop.</p></>}
        </>}
      </div>}
      {tab === 'coords' && <div className="col">
        {d.pts.map((p, i) => <div key={i} className="grid g3 keep" style={{ alignItems: 'end' }}><b style={{ paddingBottom: 10 }}>{POINT_NAMES[k]?.[i] || `Point ${i + 1}`}</b>
          <Field label="Price"><Num value={Math.round(p.p * 100) / 100} onChange={(v) => v !== '' && act.update(d.id, null, d.pts.map((q, j) => (j === i ? { ...q, p: v } : q)))} /></Field>
          <Field label="Time (IST)"><input className="input sm" type="datetime-local" value={toLocalInput(p.t)} onChange={(e) => { const t = fromLocalInput(e.target.value); if (Number.isFinite(t)) act.update(d.id, null, d.pts.map((q, j) => (j === i ? { ...q, t } : q))); }} /></Field></div>)}
        <p className="help">Edit the exact price and time of each anchor point.</p></div>}
    </Sheet>
  );
}

// ---------- object tree ----------
export function ObjectsPanel({ kit, onClose }) {
  const { s, act } = kit;
  return (
    <aside className="tv-objects" aria-label="Object tree">
      <div className="row between" style={{ marginBottom: 8 }}><b>Object tree</b><button className="btn xs ghost icon" onClick={onClose} aria-label="Close">×</button></div>
      {!s.list.length && <p className="help">No drawings yet. Pick a tool on the left and click the chart.</p>}
      <div className="col gap-s">{[...s.list].reverse().map((d) => <div key={d.id} className={'tv-obj' + (d.id === s.sel ? ' on' : '')} onClick={() => act.select(d.id)}>
        <Ico n={d.kind} size={16} /><span className="grow">{TOOLS[d.kind].name}</span>
        <button className="tv-ib" title={d.hidden ? 'Show' : 'Hide'} onClick={(e) => { e.stopPropagation(); act.patchFlags(d.id, { hidden: !d.hidden }); }}><Ico n={d.hidden ? 'eyeoff' : 'eye'} size={15} /></button>
        <button className="tv-ib" title={d.locked ? 'Unlock' : 'Lock'} onClick={(e) => { e.stopPropagation(); act.patchFlags(d.id, { locked: !d.locked }); }}><Ico n={d.locked ? 'lock' : 'unlock'} size={15} /></button>
        <button className="tv-ib" title="Settings" onClick={(e) => { e.stopPropagation(); act.openSettings(d.id); }}><Ico n="gear" size={15} /></button>
        <button className="tv-ib danger" title="Delete" onClick={(e) => { e.stopPropagation(); act.remove(d.id); }}><Ico n="trash" size={15} /></button></div>)}</div>
    </aside>
  );
}
