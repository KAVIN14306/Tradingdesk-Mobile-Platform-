// Drawing engine for the chart page: tool catalog, rendering and hit-testing. Pure JS (no React, no DOM) so it can be
// tested with a fake canvas. A drawing is { id, kind, pts: [{ t, p }], s: style, locked, hidden }, where t is chart time
// (unix seconds + IST offset) and p is price. The overlay (drawings.jsx) turns t/p into pixels through the surface S.

export const FIB_LEVELS = [[0, '#787b86', true], [0.236, '#f23645', true], [0.382, '#ff9800', true], [0.5, '#4caf50', true], [0.618, '#089981', true], [0.786, '#00bcd4', true], [1, '#787b86', true], [1.272, '#9c27b0', false], [1.618, '#2962ff', true], [2.618, '#f23645', false], [3.618, '#9c27b0', false], [4.236, '#e91e63', false]]
  .map(([v, color, on]) => ({ v, color, on }));
export const FIBEXT_LEVELS = [[0, '#787b86', true], [0.382, '#ff9800', true], [0.618, '#089981', true], [1, '#787b86', true], [1.272, '#9c27b0', true], [1.618, '#2962ff', true], [2, '#f23645', false], [2.618, '#e91e63', true]].map(([v, color, on]) => ({ v, color, on }));
export const FIBCH_LEVELS = [[0, '#787b86', true], [0.236, '#f23645', true], [0.382, '#ff9800', true], [0.5, '#4caf50', true], [0.618, '#089981', true], [0.786, '#00bcd4', true], [1, '#787b86', true], [1.618, '#2962ff', false]].map(([v, color, on]) => ({ v, color, on }));
export const GANN_LEVELS = [[0, '#787b86', true], [0.25, '#ff9800', true], [0.382, '#4caf50', true], [0.5, '#089981', true], [0.618, '#00bcd4', true], [0.75, '#2962ff', true], [1, '#787b86', true]].map(([v, color, on]) => ({ v, color, on }));
export const GANN_ANGLES = [[8, 1, '#f23645'], [4, 1, '#ff9800'], [3, 1, '#4caf50'], [2, 1, '#089981'], [1, 1, '#2962ff'], [1, 2, '#089981'], [1, 3, '#4caf50'], [1, 4, '#ff9800'], [1, 8, '#f23645']].map(([a, b, color]) => ({ a, b, color, on: true, name: `${a}x${b}` }));
const FIB_TIME = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89];

const line = (color = '#2962ff', width = 2, extra = {}) => ({ color, width, dash: 'solid', ...extra });
const T = (id, name, group, pts, style, extra = {}) => ({ id, name, group, pts, style, ...extra });
export const TOOLS_LIST = [
  T('trend', 'Trend line', 'lines', 2, line('#2962ff', 2, { extL: false, extR: false, showLabel: false })),
  T('ray', 'Ray', 'lines', 2, line('#2962ff', 2, { extL: false, extR: true })),
  T('info', 'Info line', 'lines', 2, line('#2962ff', 2, { extL: false, extR: false, showLabel: true })),
  T('extended', 'Extended line', 'lines', 2, line('#2962ff', 2, { extL: true, extR: true })),
  T('angle', 'Trend angle', 'lines', 2, line('#2962ff', 2, {})),
  T('hline', 'Horizontal line', 'lines', 1, line('#2962ff', 1.5, { showPrice: true })),
  T('hray', 'Horizontal ray', 'lines', 1, line('#2962ff', 1.5, { showPrice: true })),
  T('vline', 'Vertical line', 'lines', 1, line('#2962ff', 1.5)),
  T('cross', 'Cross line', 'lines', 1, line('#2962ff', 1.5)),
  T('arrow', 'Arrow', 'lines', 2, line('#2962ff', 2.5)),
  T('channel', 'Parallel channel', 'lines', 3, line('#2962ff', 2, { fill: true, fillColor: '#2962ff', fillOpacity: 0.12, extR: false, extL: false, midline: true })),
  T('fib', 'Fib retracement', 'fib', 2, line('#787b86', 1.5, { levels: FIB_LEVELS, lh: 'right', lv: 'middle', showPrices: true, showLevels: true, bg: true, bgOpacity: 0.1, trendLine: true, extR: false, extL: false, reverse: false })),
  T('fibext', 'Trend-based fib extension', 'fib', 3, line('#787b86', 1.5, { levels: FIBEXT_LEVELS, lh: 'right', lv: 'middle', showPrices: true, showLevels: true, bg: true, bgOpacity: 0.1, trendLine: true, extR: false })),
  T('fibchan', 'Fib channel', 'fib', 3, line('#787b86', 1.5, { levels: FIBCH_LEVELS, lh: 'right', lv: 'middle', showLevels: true, bg: true, bgOpacity: 0.08, extR: false })),
  T('fibtime', 'Fib time zones', 'fib', 2, line('#787b86', 1.2, { showLevels: true, bg: false })),
  T('pitchfork', 'Pitchfork', 'fib', 3, line('#f57c00', 2, { fill: true, fillOpacity: 0.1, fillColor: '#f57c00', median: '#f57c00', upper: '#2962ff', lower: '#089981' })),
  T('gannbox', 'Gann box', 'gann', 2, line('#787b86', 1.2, { levels: GANN_LEVELS, bg: true, bgOpacity: 0.08, diagonals: true })),
  T('gannfan', 'Gann fan', 'gann', 2, line('#787b86', 1.4, { angles: GANN_ANGLES, bg: false, showLevels: true })),
  T('gannsq', 'Gann square', 'gann', 2, line('#787b86', 1.2, { divisions: 4, bg: true, bgOpacity: 0.07, diagonals: true, color2: '#2962ff' })),
  T('xabcd', 'XABCD pattern', 'patterns', 5, line('#089981', 2, { fill: true, fillColor: '#089981', fillOpacity: 0.15, labels: true, ratios: true })),
  T('cypher', 'Cypher pattern', 'patterns', 5, line('#9c27b0', 2, { fill: true, fillColor: '#9c27b0', fillOpacity: 0.15, labels: true, ratios: true })),
  T('abcd', 'ABCD pattern', 'patterns', 4, line('#2962ff', 2, { labels: true, ratios: true, fill: false })),
  T('hs', 'Head and shoulders', 'patterns', 7, line('#f23645', 2, { fill: true, fillColor: '#f23645', fillOpacity: 0.12, labels: true })),
  T('triangle', 'Triangle pattern', 'patterns', 4, line('#ff9800', 2, { fill: true, fillColor: '#ff9800', fillOpacity: 0.12 })),
  T('long', 'Long position', 'measure', 2, { color: '#2962ff', width: 1.5, dash: 'solid', targetColor: '#089981', stopColor: '#f23645', fillOpacity: 0.22, account: 100000, risk: 1, lots: 1 }),
  T('short', 'Short position', 'measure', 2, { color: '#2962ff', width: 1.5, dash: 'solid', targetColor: '#089981', stopColor: '#f23645', fillOpacity: 0.22, account: 100000, risk: 1, lots: 1 }),
  T('prange', 'Price range', 'measure', 2, line('#2962ff', 1.5, {})),
  T('drange', 'Date range', 'measure', 2, line('#2962ff', 1.5, {})),
  T('measure', 'Measure', 'measure', 2, line('#2962ff', 1.5, { fillOpacity: 0.15 })),
  T('rect', 'Rectangle', 'shapes', 2, line('#2962ff', 2, { fill: true, fillColor: '#2962ff', fillOpacity: 0.15 })),
  T('ellipse', 'Ellipse', 'shapes', 2, line('#9c27b0', 2, { fill: true, fillColor: '#9c27b0', fillOpacity: 0.15 })),
  T('tri', 'Triangle', 'shapes', 3, line('#ff9800', 2, { fill: true, fillColor: '#ff9800', fillOpacity: 0.15 })),
  T('brush', 'Brush', 'shapes', 0, line('#f23645', 2.5, {}), { freehand: true }),
  T('text', 'Text', 'text', 1, { color: '#d1d4dc', width: 1, dash: 'solid', fontSize: 14, text: 'Text', bold: false, bg: false, bgColor: '#2a2e39', border: false }),
  T('note', 'Note', 'text', 1, { color: '#131722', width: 1, dash: 'solid', fontSize: 13, text: 'Note', bold: false, bg: true, bgColor: '#f5c542', border: true }),
  T('flag', 'Flag mark', 'text', 1, { color: '#f23645', width: 1, dash: 'solid', fontSize: 12, text: '', bold: false }),
  T('plabel', 'Price label', 'text', 1, { color: '#2962ff', width: 1, dash: 'solid', fontSize: 12, text: '', bold: true }),
];
export const TOOLS = Object.fromEntries(TOOLS_LIST.map((t) => [t.id, t]));
export const GROUPS = [
  { id: 'lines', name: 'Trend lines' }, { id: 'fib', name: 'Fib & pitchfork' }, { id: 'gann', name: 'Gann' }, { id: 'patterns', name: 'Patterns' },
  { id: 'measure', name: 'Projection & measure' }, { id: 'shapes', name: 'Shapes' }, { id: 'text', name: 'Text & notes' },
];
export const TEXT_KINDS = new Set(['text', 'note', 'flag', 'plabel']);

const clone = (o) => JSON.parse(JSON.stringify(o));
let seq = 0;
export function newDrawing(toolId, pts) {
  const tool = TOOLS[toolId], d = { id: 'd' + Date.now().toString(36) + (seq++).toString(36), kind: toolId, pts: pts.map((p) => ({ ...p })), s: clone(tool.style), locked: false, hidden: false };
  if ((toolId === 'long' || toolId === 'short') && d.pts.length >= 2) { const [a, b] = d.pts; d.pts[1] = { t: b.t, p: b.p }; d.pts[2] = { t: b.t, p: a.p - (b.p - a.p) / 2 }; }
  return d;
}

// ---------- geometry ----------
export const rgba = (c, a) => {
  if (!/^#/.test(c || '')) return c || 'rgba(0,0,0,0)';
  let h = c.slice(1); if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  const n = parseInt(h, 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const segDist = (px, py, x1, y1, x2, y2) => { const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy; let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy)); };
const inPoly = (px, py, pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a.y > py) !== (b.y > py) && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };
export function hitTest(d, x, y, tol = 6) {
  const h = d._h; if (!h) return false;
  for (const s of h.segs) if (segDist(x, y, s[0], s[1], s[2], s[3]) <= tol) return true;
  for (const r of h.rects) if (x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]) return true;
  for (const p of h.polys) if (inPoly(x, y, p)) return true;
  return false;
}
export function handleAt(d, x, y, r = 8) { const h = d._h; if (!h) return -1; for (let i = h.pts.length - 1; i >= 0; i--) if (Math.hypot(x - h.pts[i].x, y - h.pts[i].y) <= r) return i; return -1; }

// ---------- drawing ----------
const dashOf = (k, w) => (k === 'dashed' ? [Math.max(6, w * 4), Math.max(4, w * 3)] : k === 'dotted' ? [Math.max(1.5, w), Math.max(3, w * 2.5)] : []);
const fmtDur = (sec) => { sec = Math.abs(sec); const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60); return [d ? d + 'd' : '', h ? h + 'h' : '', !d && m ? m + 'm' : ''].filter(Boolean).join(' ') || '0m'; };
const pctOf = (a, b) => (a ? ((b - a) / Math.abs(a)) * 100 : 0);

// S: surface the overlay builds every frame: { ctx, W, H, X(t), Y(p), I(t)->bar index, XI(idx)->px, fmt(p), dark }
export function drawOne(S, d, opts = {}) {
  const { ctx } = S, st = d.s; d._h = { segs: [], rects: [], polys: [], pts: [] };
  const px = d.pts.map((p) => ({ x: S.X(p.t), y: S.Y(p.p) })); if (px.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return;
  d._h.pts = px;
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const stroke = (c = st.color, w = st.width, dash = st.dash) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.setLineDash(dashOf(dash, w)); };
  const rec = (a, b) => d._h.segs.push([a.x, a.y, b.x, b.y]);
  const seg = (a, b, c, w, dash) => { stroke(c, w, dash); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); rec(a, b); };
  // level labels sit OUTSIDE the drawing (left of the start / right of the end), like TradingView; "center" keeps them inside
  const lpos = (x0, x1, y) => { const h = st.lh || 'right', v = st.lv || 'middle', xl = Math.min(x0, x1), xr = Math.max(x0, x1); return [h === 'right' ? xr + 6 : h === 'center' ? (xl + xr) / 2 : xl - 6, v === 'top' ? y - 9 : v === 'bottom' ? y + 9 : y, h === 'left' ? 'right' : h === 'center' ? 'center' : 'left']; };
  const ext = (a, b, l, r) => { const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, f = 6000 / len; return [l ? { x: a.x - dx * f, y: a.y - dy * f } : a, r ? { x: b.x + dx * f, y: b.y + dy * f } : b]; };
  const poly = (pts, color, a) => { if (pts.length < 3) return; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fillStyle = rgba(color, a); ctx.fill(); d._h.polys.push(pts); };
  const label = (text, x, y, o = {}) => {
    ctx.font = `${o.bold ? '700 ' : '500 '}${o.size || 11.5}px Inter Variable, Inter, system-ui, sans-serif`; ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 10, h = (o.size || 11.5) + 8; let bx = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
    bx = Math.max(2, Math.min(S.W - w - 2, bx)); const by = Math.max(2, Math.min(S.H - h - 2, y - h / 2));
    if (o.bg !== false) { ctx.fillStyle = o.bg || rgba(S.dark ? '#1e222d' : '#ffffff', 0.92); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bx, by, w, h, 4) : ctx.rect(bx, by, w, h); ctx.fill(); if (o.border) { ctx.strokeStyle = o.border; ctx.setLineDash([]); ctx.lineWidth = 1; ctx.stroke(); } }
    ctx.fillStyle = o.color || st.color; ctx.textAlign = 'left'; ctx.fillText(text, bx + 5, by + h / 2 + 0.5); return [bx, by, w, h];
  };
  const arrowHead = (a, b, c, size = 9) => { const ang = Math.atan2(b.y - a.y, b.x - a.x); ctx.setLineDash([]); ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - size * Math.cos(ang - 0.4), b.y - size * Math.sin(ang - 0.4)); ctx.lineTo(b.x - size * Math.cos(ang + 0.4), b.y - size * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fill(); };
  const [a, b, c2] = px, pr = d.pts;
  const bars = (i, j) => Math.round(S.I(pr[j].t) - S.I(pr[i].t));
  const hlabelBg = rgba(st.color, 1);

  switch (d.kind) {
    case 'trend': case 'ray': case 'info': case 'extended': case 'angle': {
      if (!b) break; const [p, q] = ext(a, b, st.extL, st.extR); seg(p, q, st.color, st.width, st.dash);
      if (d.kind === 'info' || st.showLabel) { const dp = pr[1].p - pr[0].p; label(`${dp >= 0 ? '+' : ''}${S.fmt(dp)} (${pctOf(pr[0].p, pr[1].p).toFixed(2)}%) · ${bars(0, 1)} bars`, (a.x + b.x) / 2, (a.y + b.y) / 2 - 16, { color: '#fff', bg: hlabelBg }); }
      if (d.kind === 'angle') { const ang = (Math.atan2(a.y - b.y, b.x - a.x) * 180) / Math.PI; seg(a, { x: a.x + Math.max(60, Math.abs(b.x - a.x)), y: a.y }, rgba(st.color, 0.6), 1, 'dashed'); label(`${ang.toFixed(1)}°`, a.x + 12, a.y - 12, { color: '#fff', bg: hlabelBg }); }
      break; }
    case 'hline': case 'hray': { seg({ x: d.kind === 'hray' ? a.x : 0, y: a.y }, { x: S.W, y: a.y }, st.color, st.width, st.dash); if (st.showPrice) label(S.fmt(pr[0].p), S.W - 4, a.y, { align: 'right', color: '#fff', bg: hlabelBg, bold: true }); break; }
    case 'vline': seg({ x: a.x, y: 0 }, { x: a.x, y: S.H }, st.color, st.width, st.dash); break;
    case 'cross': seg({ x: 0, y: a.y }, { x: S.W, y: a.y }, st.color, st.width, st.dash); seg({ x: a.x, y: 0 }, { x: a.x, y: S.H }, st.color, st.width, st.dash); break;
    case 'arrow': if (b) { seg(a, b, st.color, st.width, st.dash); arrowHead(a, b, st.color, 8 + st.width * 2); } break;
    case 'channel': {
      if (!b) break; if (!c2) { seg(a, b, st.color, st.width, st.dash); break; }
      const dxx = b.x - a.x; const off = Math.abs(dxx) < 1e-6 ? 0 : c2.y - (a.y + ((b.y - a.y) * (c2.x - a.x)) / dxx);
      const a2 = { x: a.x, y: a.y + off }, b2 = { x: b.x, y: b.y + off };
      const [p1, q1] = ext(a, b, st.extL, st.extR), [p2, q2] = ext(a2, b2, st.extL, st.extR);
      if (st.fill) poly([p1, q1, q2, p2], st.fillColor || st.color, st.fillOpacity ?? 0.12);
      seg(p1, q1, st.color, st.width, st.dash); seg(p2, q2, st.color, st.width, st.dash);
      if (st.midline) seg({ x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, { x: (q1.x + q2.x) / 2, y: (q1.y + q2.y) / 2 }, rgba(st.color, 0.7), 1, 'dashed');
      break; }
    case 'fib': {
      if (!b) break; const xa = st.extL ? 0 : Math.min(a.x, b.x), xb = st.extR ? S.W : Math.max(a.x, b.x), A = pr[0].p, B = pr[1].p;
      const on = st.levels.filter((l) => l.on).sort((l1, l2) => l1.v - l2.v), py = (v) => S.Y(st.reverse ? A + (B - A) * v : B + (A - B) * v), pp = (v) => (st.reverse ? A + (B - A) * v : B + (A - B) * v);
      if (st.bg) for (let i = 0; i < on.length - 1; i++) { const y1 = py(on[i].v), y2 = py(on[i + 1].v); ctx.fillStyle = rgba(on[i + 1].color, st.bgOpacity ?? 0.1); ctx.fillRect(xa, Math.min(y1, y2), xb - xa, Math.abs(y2 - y1)); d._h.rects.push([xa, Math.min(y1, y2), xb - xa, Math.abs(y2 - y1)]); }
      for (const l of on) { const y = py(l.v); seg({ x: xa, y }, { x: xb, y }, l.color, st.width, st.dash); const t = [st.showLevels ? String(l.v) : '', st.showPrices ? `(${S.fmt(pp(l.v))})` : ''].filter(Boolean).join(' '); if (t) { const [lx, ly, al] = lpos(xa, xb, y); label(t, lx, ly, { align: al, color: l.color, bg: false, size: 11 }); } }
      if (st.trendLine) seg(a, b, rgba(st.color, 0.9), 1, 'dashed'); break; }
    case 'fibext': {
      if (!b) break; const A = pr[0].p, B = pr[1].p; seg(a, b, rgba(st.color, 0.9), 1, 'dashed'); if (!c2) break; seg(b, c2, rgba(st.color, 0.9), 1, 'dashed');
      const C = pr[2].p, xa = Math.min(b.x, c2.x), xb = st.extR ? S.W : Math.max(b.x, c2.x, xa + 120), on = st.levels.filter((l) => l.on).sort((l1, l2) => l1.v - l2.v);
      if (st.bg) for (let i = 0; i < on.length - 1; i++) { const y1 = S.Y(C + (B - A) * on[i].v), y2 = S.Y(C + (B - A) * on[i + 1].v); ctx.fillStyle = rgba(on[i + 1].color, st.bgOpacity ?? 0.1); ctx.fillRect(xa, Math.min(y1, y2), xb - xa, Math.abs(y2 - y1)); d._h.rects.push([xa, Math.min(y1, y2), xb - xa, Math.abs(y2 - y1)]); }
      for (const l of on) { const price = C + (B - A) * l.v, y = S.Y(price); seg({ x: xa, y }, { x: xb, y }, l.color, st.width, st.dash); const t = [st.showLevels ? String(l.v) : '', st.showPrices ? `(${S.fmt(price)})` : ''].filter(Boolean).join(' '); if (t) { const [lx, ly, al] = lpos(xa, xb, y); label(t, lx, ly, { align: al, color: l.color, bg: false, size: 11 }); } }
      break; }
    case 'fibchan': {
      if (!b) break; seg(a, b, rgba(st.color, 0.9), 1, 'dashed'); if (!c2) break;
      const dxx = b.x - a.x, off = Math.abs(dxx) < 1e-6 ? 0 : c2.y - (a.y + ((b.y - a.y) * (c2.x - a.x)) / dxx), on = st.levels.filter((l) => l.on).sort((l1, l2) => l1.v - l2.v);
      const L = (l) => ext({ x: a.x, y: a.y + off * l.v }, { x: b.x, y: b.y + off * l.v }, false, st.extR);
      if (st.bg) for (let i = 0; i < on.length - 1; i++) { const [p1, q1] = L(on[i]), [p2, q2] = L(on[i + 1]); poly([p1, q1, q2, p2], on[i + 1].color, st.bgOpacity ?? 0.08); }
      for (const l of on) { const [p, q] = L(l); seg(p, q, l.color, st.width, st.dash); if (st.showLevels) { const [lx, ly, al] = lpos(p.x, q.x, p.y + (q.y - p.y) * 0); label(String(l.v), st.lh ? lx : p.x - 4, st.lh ? ly : p.y, { align: st.lh ? al : 'right', color: l.color, bg: false, size: 10.5 }); } }
      break; }
    case 'fibtime': {
      if (!b) break; const i0 = S.I(pr[0].t), di = S.I(pr[1].t) - i0; if (!di) break;
      for (const n of FIB_TIME) { const x = S.XI(i0 + di * n); if (x > S.W + 5) break; seg({ x, y: 0 }, { x, y: S.H }, rgba(st.color, 0.75), st.width, st.dash); if (st.showLevels) label(String(n), x + 3, 12, { bg: false, size: 10.5 }); }
      break; }
    case 'pitchfork': {
      if (!b) break; if (!c2) { seg(a, b, st.color, st.width, st.dash); break; }
      const mid = { x: (b.x + c2.x) / 2, y: (b.y + c2.y) / 2 }, dx = mid.x - a.x, dy = mid.y - a.y, f = dx ? Math.max(1, (S.W * 3) / Math.abs(dx)) : 1;
      const far = (o) => ({ x: o.x + dx * f, y: o.y + dy * f });
      if (st.fill) { poly([b, far(b), far(c2), c2], st.fillColor, st.fillOpacity ?? 0.1); }
      seg(a, far(a), st.median || st.color, st.width, st.dash); seg(b, far(b), st.upper || st.color, st.width, st.dash); seg(c2, far(c2), st.lower || st.color, st.width, st.dash);
      seg(b, c2, rgba(st.color, 0.7), 1, 'dashed'); seg(a, b, rgba(st.color, 0.6), 1, 'dashed'); break; }
    case 'gannbox': case 'gannsq': {
      if (!b) break; let x0 = a.x, y0 = a.y, x1 = b.x, y1 = b.y;
      if (d.kind === 'gannsq') { const side = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)); x1 = x0 + Math.sign(x1 - x0 || 1) * side; y1 = y0 + Math.sign(y1 - y0 || 1) * side; }
      const lv = d.kind === 'gannbox' ? st.levels.filter((l) => l.on).sort((l1, l2) => l1.v - l2.v) : Array.from({ length: (st.divisions || 4) + 1 }, (_, i) => ({ v: i / (st.divisions || 4), color: st.color }));
      const X = (v) => x0 + (x1 - x0) * v, Y = (v) => y0 + (y1 - y0) * v;
      if (st.bg) for (let i = 0; i < lv.length - 1; i++) { if (i % 2) continue; const r = [Math.min(X(lv[i].v), X(lv[i + 1].v)), Math.min(Y(lv[i].v), Y(lv[i + 1].v)), Math.abs(X(lv[i + 1].v) - X(lv[i].v)), Math.abs(Y(lv[i + 1].v) - Y(lv[i].v))]; ctx.fillStyle = rgba(lv[i + 1].color, st.bgOpacity ?? 0.08); ctx.fillRect(...r); }
      d._h.rects.push([Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)]);
      for (const l of lv) { seg({ x: X(l.v), y: y0 }, { x: X(l.v), y: y1 }, l.color, st.width, st.dash); seg({ x: x0, y: Y(l.v) }, { x: x1, y: Y(l.v) }, l.color, st.width, st.dash); }
      if (st.diagonals) { const cc = st.color2 || '#2962ff'; seg({ x: x0, y: y0 }, { x: x1, y: y1 }, cc, st.width + 0.4, 'solid'); seg({ x: x0, y: y1 }, { x: x1, y: y0 }, cc, st.width + 0.4, 'solid'); if (d.kind === 'gannbox') { seg({ x: x0, y: y0 }, { x: x1, y: Y(0.5) }, rgba(cc, 0.7), 1, 'dashed'); seg({ x: x0, y: y0 }, { x: X(0.5), y: y1 }, rgba(cc, 0.7), 1, 'dashed'); } }
      d._h.pts = [{ x: x0, y: y0 }, { x: x1, y: y1 }]; break; }
    case 'gannfan': {
      if (!b) break; const dx = b.x - a.x, dy = b.y - a.y; if (!dx) break; const slope = dy / dx;
      const on = st.angles.filter((g) => g.on); on.forEach((g) => { const m = (g.a / g.b), end = { x: a.x + Math.sign(dx) * S.W * 3, y: a.y + slope * m * Math.sign(dx) * S.W * 3 }; seg(a, end, g.color, st.width, st.dash); if (st.showLevels) { const x = a.x + Math.sign(dx) * Math.min(S.W - 30, Math.abs(dx) * 1.6), y = a.y + slope * m * (x - a.x); label(g.name, x, y, { color: g.color, bg: false, size: 10.5 }); } });
      if (st.bg) for (let i = 0; i < on.length - 1; i++) { const m1 = on[i].a / on[i].b, m2 = on[i + 1].a / on[i + 1].b, X2 = a.x + Math.sign(dx) * S.W * 3; poly([a, { x: X2, y: a.y + slope * m1 * (X2 - a.x) }, { x: X2, y: a.y + slope * m2 * (X2 - a.x) }], on[i + 1].color, 0.06); }
      break; }
    case 'xabcd': case 'cypher': case 'abcd': {
      const names = d.kind === 'abcd' ? ['A', 'B', 'C', 'D'] : ['X', 'A', 'B', 'C', 'D'], n = px.length;
      if (st.fill && d.kind !== 'abcd') { if (n >= 3) poly([px[0], px[1], px[2]], st.fillColor, st.fillOpacity); if (n >= 5) poly([px[2], px[3], px[4]], st.fillColor, st.fillOpacity); }
      for (let i = 0; i < n - 1; i++) seg(px[i], px[i + 1], st.color, st.width, st.dash);
      const dash = (i, j) => { if (px[i] && px[j]) seg(px[i], px[j], rgba(st.color, 0.75), 1, 'dashed'); };
      if (d.kind === 'abcd') { dash(0, 2); dash(1, 3); } else { dash(0, 2); dash(1, 3); dash(2, 4); dash(0, 4); }
      const ratio = (i, j, k) => (px[k] && pr[i] && pr[j] ? Math.abs(pr[k].p - pr[j].p) / (Math.abs(pr[j].p - pr[i].p) || 1) : null), mid = (i, j) => ({ x: (px[i].x + px[j].x) / 2, y: (px[i].y + px[j].y) / 2 });
      if (st.ratios) { const o = { color: st.color, bg: false, size: 11 }; const R = d.kind === 'abcd' ? [[0, 1, 2, 1, 2], [1, 2, 3, 2, 3]] : [[0, 1, 2, 1, 2], [1, 2, 3, 2, 3], [2, 3, 4, 3, 4]]; for (const [i, j, k, m1, m2] of R) { const v = ratio(i, j, k); if (v != null) label(v.toFixed(3), mid(m1, m2).x, mid(m1, m2).y - 9, { ...o, align: 'center' }); } if (d.kind !== 'abcd' && px[4]) { const v = Math.abs(pr[4].p - pr[1].p) / (Math.abs(pr[1].p - pr[0].p) || 1); label(v.toFixed(3), mid(1, 4).x, mid(1, 4).y - 9, { ...o, align: 'center' }); } }
      if (st.labels) px.forEach((p, i) => label(names[i], p.x, p.y + (pr[i].p >= (pr[i - 1] ? pr[i - 1].p : pr[i + 1]?.p ?? 0) ? -14 : 14), { color: '#fff', bg: rgba(st.color, 1), align: 'center', bold: true, size: 11 }));
      break; }
    case 'hs': {
      const n = px.length; if (st.fill && n >= 5) { poly([px[2], px[3], px[4]], st.fillColor, st.fillOpacity); if (n >= 3) poly([px[0], px[1], px[2]], st.fillColor, st.fillOpacity * 0.6); if (n >= 7) poly([px[4], px[5], px[6]], st.fillColor, st.fillOpacity * 0.6); }
      for (let i = 0; i < n - 1; i++) seg(px[i], px[i + 1], st.color, st.width, st.dash);
      if (n >= 5) { const [p, q] = ext(px[2], px[4], false, true); seg(p, q, rgba(st.color, 0.85), 1.3, 'dashed'); }
      if (st.labels) [[1, 'Left Shoulder'], [3, 'Head'], [5, 'Right Shoulder']].forEach(([i, t]) => px[i] && label(t, px[i].x, px[i].y - 14, { color: '#fff', bg: rgba(st.color, 1), align: 'center', size: 10.5 }));
      break; }
    case 'triangle': {
      const n = px.length; for (let i = 0; i < n - 1; i++) seg(px[i], px[i + 1], st.color, st.width, st.dash);
      if (n >= 3) { const [p, q] = ext(px[0], px[2], false, n < 4); seg(p, q, st.color, st.width, st.dash); }
      if (n >= 4) { const [p, q] = ext(px[1], px[3], false, true); seg(p, q, st.color, st.width, st.dash); if (st.fill) poly([px[0], px[1], px[2], px[3]], st.fillColor, st.fillOpacity); }
      break; }
    case 'long': case 'short': {
      const [e, tg, sp] = px; if (!tg) break; const stopP = pr[2]?.p ?? pr[0].p, xL = Math.min(e.x, tg.x), xR = Math.max(e.x, tg.x, xL + 30), tgY = tg.y, spY = S.Y(stopP);
      ctx.fillStyle = rgba(st.targetColor, st.fillOpacity); ctx.fillRect(xL, Math.min(e.y, tgY), xR - xL, Math.abs(tgY - e.y)); ctx.fillStyle = rgba(st.stopColor, st.fillOpacity); ctx.fillRect(xL, Math.min(e.y, spY), xR - xL, Math.abs(spY - e.y));
      d._h.rects.push([xL, Math.min(e.y, tgY, spY), xR - xL, Math.abs(Math.max(e.y, tgY, spY) - Math.min(e.y, tgY, spY))]);
      seg({ x: xL, y: e.y }, { x: xR, y: e.y }, st.color, st.width, st.dash); seg({ x: xL, y: tgY }, { x: xR, y: tgY }, st.targetColor, st.width, 'solid'); seg({ x: xL, y: spY }, { x: xR, y: spY }, st.stopColor, st.width, 'solid');
      const entry = pr[0].p, risk = Math.abs(entry - stopP), reward = Math.abs(pr[1].p - entry), rr = risk ? reward / risk : 0, qty = risk ? Math.floor((st.account * (st.risk / 100)) / risk) : 0;
      label(`Target: ${S.fmt(pr[1].p)} (${pctOf(entry, pr[1].p).toFixed(2)}%) · ${S.fmt(reward)} pts`, (xL + xR) / 2, tgY + (tgY < e.y ? -13 : 13), { color: '#fff', bg: rgba(st.targetColor, 1), align: 'center' });
      label(`Stop: ${S.fmt(stopP)} (${pctOf(entry, stopP).toFixed(2)}%) · ${S.fmt(risk)} pts`, (xL + xR) / 2, spY + (spY < e.y ? -13 : 13), { color: '#fff', bg: rgba(st.stopColor, 1), align: 'center' });
      label(`Entry ${S.fmt(entry)} · R:R ${rr.toFixed(2)} · Qty ${qty.toLocaleString('en-IN')}`, (xL + xR) / 2, e.y, { color: '#fff', bg: rgba(st.color, 1), align: 'center' });
      d._h.pts = [e, { x: tg.x, y: tgY }, { x: tg.x, y: spY }]; break; }
    case 'prange': {
      if (!b) break; const xl = Math.min(a.x, b.x), xr = Math.max(a.x, b.x, xl + 90), mx = (xl + xr) / 2, up = b.y <= a.y, c = up ? '#089981' : '#f23645';
      ctx.fillStyle = rgba(c, 0.12); ctx.fillRect(xl, Math.min(a.y, b.y), xr - xl, Math.abs(b.y - a.y)); d._h.rects.push([xl, Math.min(a.y, b.y), xr - xl, Math.abs(b.y - a.y)]);
      seg({ x: xl, y: a.y }, { x: xr, y: a.y }, c, 1, 'dashed'); seg({ x: xl, y: b.y }, { x: xr, y: b.y }, c, 1, 'dashed'); seg({ x: mx, y: a.y }, { x: mx, y: b.y }, c, st.width, 'solid'); arrowHead({ x: mx, y: a.y }, { x: mx, y: b.y }, c);
      const dp = pr[1].p - pr[0].p; label(`${dp >= 0 ? '+' : ''}${S.fmt(dp)} (${pctOf(pr[0].p, pr[1].p).toFixed(2)}%)`, mx, (a.y + b.y) / 2, { color: '#fff', bg: rgba(c, 1), align: 'center' }); break; }
    case 'drange': {
      if (!b) break; const yt = Math.min(a.y, b.y) - 20, yb = Math.max(a.y, b.y, yt + 60), my = (yt + yb) / 2, c = b.x >= a.x ? '#2962ff' : '#f23645';
      ctx.fillStyle = rgba(c, 0.1); ctx.fillRect(Math.min(a.x, b.x), yt, Math.abs(b.x - a.x), yb - yt); d._h.rects.push([Math.min(a.x, b.x), yt, Math.abs(b.x - a.x), yb - yt]);
      seg({ x: a.x, y: yt }, { x: a.x, y: yb }, c, 1, 'dashed'); seg({ x: b.x, y: yt }, { x: b.x, y: yb }, c, 1, 'dashed'); seg({ x: a.x, y: my }, { x: b.x, y: my }, c, st.width, 'solid'); arrowHead({ x: a.x, y: my }, { x: b.x, y: my }, c);
      label(`${bars(0, 1)} bars · ${fmtDur(pr[1].t - pr[0].t)}`, (a.x + b.x) / 2, my - 16, { color: '#fff', bg: rgba(c, 1), align: 'center' }); break; }
    case 'measure': {
      if (!b) break; const up = b.y <= a.y, c = up ? '#089981' : '#f23645', r = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)];
      ctx.fillStyle = rgba(c, st.fillOpacity ?? 0.15); ctx.fillRect(...r); d._h.rects.push(r);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2; seg({ x: a.x, y: my }, { x: b.x, y: my }, c, 1, 'solid'); arrowHead({ x: a.x, y: my }, { x: b.x, y: my }, c, 7); seg({ x: mx, y: a.y }, { x: mx, y: b.y }, c, 1, 'solid'); arrowHead({ x: mx, y: a.y }, { x: mx, y: b.y }, c, 7);
      const dp = pr[1].p - pr[0].p; label(`${dp >= 0 ? '+' : ''}${S.fmt(dp)} (${pctOf(pr[0].p, pr[1].p).toFixed(2)}%) · ${bars(0, 1)} bars · ${fmtDur(pr[1].t - pr[0].t)}`, mx, Math.min(a.y, b.y) - 14, { color: '#fff', bg: rgba(c, 1), align: 'center' }); break; }
    case 'rect': { if (!b) break; const r = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)]; if (st.fill) { ctx.fillStyle = rgba(st.fillColor || st.color, st.fillOpacity ?? 0.15); ctx.fillRect(...r); d._h.rects.push(r); } stroke(); ctx.strokeRect(...r); [[r[0], r[1], r[0] + r[2], r[1]], [r[0], r[1] + r[3], r[0] + r[2], r[1] + r[3]], [r[0], r[1], r[0], r[1] + r[3]], [r[0] + r[2], r[1], r[0] + r[2], r[1] + r[3]]].forEach((s) => d._h.segs.push(s)); break; }
    case 'ellipse': { if (!b) break; const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, rx = Math.abs(b.x - a.x) / 2, ry = Math.abs(b.y - a.y) / 2; ctx.beginPath(); ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2); if (st.fill) { ctx.fillStyle = rgba(st.fillColor || st.color, st.fillOpacity ?? 0.15); ctx.fill(); d._h.rects.push([cx - rx, cy - ry, rx * 2, ry * 2]); } stroke(); ctx.stroke(); for (let i = 0; i < 24; i++) { const t1 = (i / 24) * Math.PI * 2, t2 = ((i + 1) / 24) * Math.PI * 2; d._h.segs.push([cx + rx * Math.cos(t1), cy + ry * Math.sin(t1), cx + rx * Math.cos(t2), cy + ry * Math.sin(t2)]); } break; }
    case 'tri': { const n = px.length; if (n >= 3 && st.fill) poly(px, st.fillColor || st.color, st.fillOpacity ?? 0.15); for (let i = 0; i < n - 1; i++) seg(px[i], px[i + 1], st.color, st.width, st.dash); if (n >= 3) seg(px[2], px[0], st.color, st.width, st.dash); break; }
    case 'brush': { if (px.length < 2) break; stroke(); ctx.beginPath(); px.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke(); for (let i = 0; i < px.length - 1; i++) rec(px[i], px[i + 1]); d._h.pts = []; break; }
    case 'text': case 'note': {
      const txt = st.text || ' ', lines = txt.split('\n'); ctx.font = `${st.bold ? '700 ' : '500 '}${st.fontSize}px Inter Variable, Inter, system-ui, sans-serif`; ctx.textBaseline = 'top';
      const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 14, h = lines.length * (st.fontSize + 4) + 10, x = a.x, y = a.y - h;
      if (st.bg) { ctx.fillStyle = rgba(st.bgColor, 0.95); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, 5) : ctx.rect(x, y, w, h); ctx.fill(); }
      if (st.border) { ctx.strokeStyle = rgba(st.bgColor, 1); ctx.lineWidth = 1; ctx.setLineDash([]); ctx.strokeRect(x, y, w, h); }
      ctx.fillStyle = st.color; ctx.textAlign = 'left'; lines.forEach((l, i) => ctx.fillText(l, x + 7, y + 6 + i * (st.fontSize + 4)));
      if (d.kind === 'note') { ctx.fillStyle = rgba(st.bgColor, 0.95); ctx.beginPath(); ctx.moveTo(x + 10, y + h); ctx.lineTo(a.x, a.y); ctx.lineTo(x + 24, y + h); ctx.fill(); }
      d._h.rects.push([x, y, w, h]); break; }
    case 'flag': { seg(a, { x: a.x, y: a.y - 26 }, st.color, 1.5, 'solid'); ctx.fillStyle = st.color; ctx.beginPath(); ctx.moveTo(a.x, a.y - 26); ctx.lineTo(a.x + 18, a.y - 21); ctx.lineTo(a.x, a.y - 16); ctx.closePath(); ctx.fill(); d._h.rects.push([a.x - 3, a.y - 28, 24, 30]); if (st.text) label(st.text, a.x + 22, a.y - 21, { color: st.color, bg: false }); break; }
    case 'plabel': { const t = S.fmt(pr[0].p) + (st.text ? '  ' + st.text : ''); const r = label(t, a.x + 8, a.y, { color: '#fff', bg: rgba(st.color, 1), bold: true }); d._h.rects.push(r); ctx.fillStyle = rgba(st.color, 1); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(a.x + 8, a.y - 5); ctx.lineTo(a.x + 8, a.y + 5); ctx.fill(); break; }
    default: break;
  }
  if (opts.selected && !opts.noHandles) { ctx.setLineDash([]); for (const p of d._h.pts) { ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fillStyle = S.dark ? '#131722' : '#fff'; ctx.fill(); ctx.strokeStyle = '#2962ff'; ctx.lineWidth = 2; ctx.stroke(); } }
  ctx.restore();
}
