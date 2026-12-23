import { useEffect, useMemo, useRef, useState } from 'react';
import { compact, fmtDate, inr, num, signedInr } from '../lib/fmt.js';

export function useWidth(ref, fallback = 600) {
  const [w, setW] = useState(fallback);
  useEffect(() => { if (!ref.current) return undefined; const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.floor(e.contentRect.width)))); ro.observe(ref.current); return () => ro.disconnect(); }, [ref]);
  return w;
}
const lin = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);
function niceTicks(lo, hi, n = 5) {
  const span = hi - lo || 1, raw = span / n, p = 10 ** Math.floor(Math.log10(raw)), f = raw / p, step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.abs(v) < 1e-9 ? 0 : v); return out;
}
const pathOf = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');

// ---------- equity curve with drawdown ----------

// smooth monotone-cubic line through points (no overshoot, so it never dips below the real lows)
function smoothPath(p) {
  const n = p.length; if (n < 3) return pathOf(p);
  const dx = [], sl = []; for (let i = 0; i < n - 1; i++) { dx.push(p[i + 1][0] - p[i][0] || 1e-6); sl.push((p[i + 1][1] - p[i][1]) / dx[i]); }
  const m = [sl[0]]; for (let i = 1; i < n - 1; i++) m.push(sl[i - 1] * sl[i] <= 0 ? 0 : (sl[i - 1] + sl[i]) / 2); m.push(sl[n - 2]);
  for (let i = 0; i < n - 1; i++) { if (sl[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; } const a = m[i] / sl[i], b = m[i + 1] / sl[i], h = Math.hypot(a, b); if (h > 3) { m[i] = 3 * a / h * sl[i]; m[i + 1] = 3 * b / h * sl[i]; } }
  let d = `M${p[0][0]} ${p[0][1]}`; for (let i = 0; i < n - 1; i++) { const k = dx[i] / 3; d += `C${p[i][0] + k} ${p[i][1] + m[i] * k} ${p[i + 1][0] - k} ${p[i + 1][1] - m[i + 1] * k} ${p[i + 1][0]} ${p[i + 1][1]}`; }
  return d;
}
export function EquityChart({ curve, height = 300, onlyEquity }) {
  const ref = useRef(null), w = useWidth(ref), [hover, setHover] = useState(null);
  const m = { l: onlyEquity ? 66 : 56, r: 12, t: 12, b: 26 }, h = height;
  const d = useMemo(() => {
    if (!curve?.length) return null;
    const t0 = curve[0].t, t1 = curve[curve.length - 1].t || t0 + 1;
    const ys = curve.map((c) => c.pnl), lo = Math.min(0, ...ys, ...(onlyEquity ? [] : curve.map((c) => c.dd))), hi = Math.max(0, ...ys);
    const pad = (hi - lo) * 0.08 || 1; return { t0, t1, lo: lo - pad, hi: hi + pad };
  }, [curve, onlyEquity]);
  if (!d) return <div className="empty">No trades to draw.</div>;
  const x = lin(d.t0, d.t1, m.l, w - m.r), y = lin(d.lo, d.hi, h - m.b, m.t), zero = y(0);
  const pts = curve.map((c) => [x(c.t), y(c.pnl)]);
  // step line looks more honest for per-trade equity
  const stepPts = []; pts.forEach((p, i) => { if (i) stepPts.push([p[0], pts[i - 1][1]]); stepPts.push(p); });
  // Quantman style: one point per trading day (the day's closing P&L), starting from zero, joined by a smooth line
  const dayPts = (() => { const out = [[x(d.t0), zero]], seen = new Map(); curve.forEach((c) => seen.set(Math.floor((c.t + 19800) / 86400), c)); [...seen.values()].forEach((c) => out.push([x(c.t), y(c.pnl)])); return out; })();
  const lineD = onlyEquity ? smoothPath(dayPts) : pathOf(stepPts), areaPts = onlyEquity ? dayPts : stepPts;
  const dd = curve.map((c) => [x(c.t), y(c.dd)]), ddStep = []; dd.forEach((p, i) => { if (i) ddStep.push([p[0], dd[i - 1][1]]); ddStep.push(p); });
  const last = curve[curve.length - 1].pnl, col = last >= 0 ? 'var(--up)' : 'var(--down)';
  const yt = niceTicks(d.lo, d.hi, onlyEquity ? 9 : 5);
  const nx = Math.min(6, Math.max(2, Math.floor(w / 110))), xt = Array.from({ length: nx }, (_, i) => d.t0 + ((d.t1 - d.t0) * i) / (nx - 1));
  const move = (e) => {
    const r = ref.current.getBoundingClientRect(), px = e.clientX - r.left, t = d.t0 + ((px - m.l) / (w - m.l - m.r)) * (d.t1 - d.t0);
    let lo = 0, hi = curve.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (curve[mid].t <= t) lo = mid; else hi = mid - 1; }
    setHover({ i: lo, px });
  };
  const hv = hover && curve[hover.i];
  return (
    <div className="chart" ref={ref} style={{ position: 'relative' }} onPointerMove={move} onPointerLeave={() => setHover(null)}>
      <svg width={w} height={h} role="img" aria-label="Profit and loss curve">
        <g className="grid">{yt.map((v) => <line key={v} x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} />)}</g>
        {yt.map((v) => <text key={'l' + v} x={m.l - 8} y={y(v) + 4} textAnchor="end">{onlyEquity ? Math.round(v).toLocaleString('en-IN') : compact(v)}</text>)}
        {xt.map((t, i) => <text key={'x' + i} x={x(t)} y={h - 6} textAnchor={i === 0 ? 'start' : i === xt.length - 1 ? 'end' : 'middle'}>{fmtDate(t)}</text>)}
        <defs><clipPath id="eq-up"><rect x={m.l} y={0} width={w - m.l - m.r} height={Math.max(0, zero)} /></clipPath><clipPath id="eq-dn"><rect x={m.l} y={zero} width={w - m.l - m.r} height={Math.max(0, h - zero)} /></clipPath></defs>
        <defs><linearGradient id="eq-gu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#22a35a" stopOpacity=".38" /><stop offset="1" stopColor="#22a35a" stopOpacity=".03" /></linearGradient><linearGradient id="eq-gd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d93a3a" stopOpacity=".03" /><stop offset="1" stopColor="#d93a3a" stopOpacity=".38" /></linearGradient></defs>
        <path d={lineD + `L${areaPts[areaPts.length - 1][0]} ${zero}L${areaPts[0][0]} ${zero}Z`} fill="url(#eq-gu)" clipPath="url(#eq-up)" />
        <path d={lineD + `L${areaPts[areaPts.length - 1][0]} ${zero}L${areaPts[0][0]} ${zero}Z`} fill="url(#eq-gd)" clipPath="url(#eq-dn)" />
        <line x1={m.l} x2={w - m.r} y1={zero} y2={zero} stroke="#22a35a" strokeWidth="1.2" />
        <path d={lineD} fill="none" stroke="#22a35a" strokeWidth="2" strokeLinejoin="round" clipPath="url(#eq-up)" />
        <path d={lineD} fill="none" stroke="#d93a3a" strokeWidth="2" strokeLinejoin="round" clipPath="url(#eq-dn)" />
        {hv && <><line x1={hover.px} x2={hover.px} y1={m.t} y2={h - m.b} stroke="var(--accent)" strokeWidth="1.5" /><circle cx={x(hv.t)} cy={y(hv.pnl)} r="4.5" fill="var(--surface)" stroke={col} strokeWidth="2" /></>}
      </svg>
      {hv && <div className="tip" style={{ left: Math.min(Math.max(hover.px + 12, 4), w - 150), top: 8 }}><b>{fmtDate(hv.t)}</b><br />P&amp;L {signedInr(hv.pnl)}<br /><span style={{ opacity: .75 }}>Drawdown {inr(hv.dd)}</span></div>}
    </div>
  );
}

// ---------- payoff diagram ----------
// curves: [{ key, label, color, dash, pts: [[spot, pnl], ...] }], first curve gets the profit/loss fill
export function PayoffChart({ curves, spot, breakevens = [], height = 340, range, markers = [] }) {
  const ref = useRef(null), w = useWidth(ref), [hv, setHv] = useState(null);
  const m = { l: 64, r: 14, t: 30, b: 28 }, h = height;
  const all = curves.flatMap((c) => c.pts);
  if (!all.length) return null;
  const xs = all.map((p) => p[0]), x0 = range?.[0] ?? Math.min(...xs), x1 = range?.[1] ?? Math.max(...xs);
  const visible = all.filter((p) => p[0] >= x0 && p[0] <= x1), ys = visible.map((p) => p[1]);
  let lo = Math.min(0, ...ys), hi = Math.max(0, ...ys); const pad = (hi - lo) * 0.1 || 1; lo -= pad; hi += pad;
  const x = lin(x0, x1, m.l, w - m.r), y = lin(lo, hi, h - m.b, m.t), zero = y(0);
  const base = curves[0], poly = base.pts.filter((p) => p[0] >= x0 && p[0] <= x1);
  // split the payoff into runs above / below zero so each can be filled with its own colour
  const runs = []; let cur = null;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], sg = p[1] >= 0 ? 1 : -1;
    if (!cur) { cur = { s: sg, pts: [p] }; runs.push(cur); continue; }
    if (cur.s === sg) { cur.pts.push(p); continue; }
    const q = poly[i - 1], t = q[1] / (q[1] - p[1]), zx = [q[0] + t * (p[0] - q[0]), 0];
    cur.pts.push(zx); cur = { s: sg, pts: [zx, p] }; runs.push(cur);
  }
  const yt = niceTicks(lo, hi, 6), xt = niceTicks(x0, x1, Math.max(3, Math.floor(w / 90)));
  const move = (e) => { const r = ref.current.getBoundingClientRect(), px = e.clientX - r.left; if (px < m.l || px > w - m.r) return setHv(null); setHv({ px, s: x0 + ((px - m.l) / (w - m.l - m.r)) * (x1 - x0) }); };
  const at = (c, s) => { const p = c.pts; let lo2 = 0, hi2 = p.length - 1; while (lo2 < hi2) { const mid = (lo2 + hi2) >> 1; if (p[mid][0] < s) lo2 = mid + 1; else hi2 = mid; } return p[lo2]?.[1]; };
  return (
    <div className="chart" ref={ref} style={{ position: 'relative' }} onPointerMove={move} onPointerLeave={() => setHv(null)}>
      <div className="payoff-read num">{hv ? <><b>Nifty {num(hv.s, 0)}</b>{curves.map((c) => { const v = at(c, hv.s); return <span key={c.key}><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: c.color, marginRight: 5 }} />{c.label} <b className={v >= 0 ? 'up' : 'down'}>{signedInr(v)}</b></span>; })}</> : <span className="faint">Move over the chart to read profit or loss at any price. Green is profit, red is loss.</span>}</div>
      <svg width={w} height={h} role="img" aria-label="Strategy payoff chart">
        <g className="grid">{yt.map((v) => <line key={v} x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} />)}</g>
        {yt.map((v) => <text key={'y' + v} x={m.l - 8} y={y(v) + 4} textAnchor="end">{compact(v)}</text>)}
        {xt.map((v) => <text key={'x' + v} x={x(v)} y={h - 8} textAnchor="middle">{num(v, 0)}</text>)}
        {runs.map((r, i) => r.pts.length > 1 && <path key={i} d={pathOf(r.pts.map((p) => [x(p[0]), y(p[1])])) + `L${x(r.pts[r.pts.length - 1][0])} ${zero}L${x(r.pts[0][0])} ${zero}Z`} fill={r.s > 0 ? '#16a34a' : '#dc2626'} opacity=".20" />)}
        <line x1={m.l} x2={w - m.r} y1={zero} y2={zero} stroke="var(--ink-3)" />
        {[...curves].reverse().map((c) => <path key={c.key} d={pathOf(c.pts.filter((p) => p[0] >= x0 && p[0] <= x1).map((p) => [x(p[0]), y(p[1])]))} fill="none" stroke={c.color} strokeWidth={c.w || 2.2} strokeDasharray={c.dash} strokeLinejoin="round" />)}
        {breakevens.filter((b) => b >= x0 && b <= x1).map((b, i) => { const bx = x(b), nearSpot = spot >= x0 && spot <= x1 && Math.abs(bx - x(spot)) < 64, yy = h - m.b - 24 - (nearSpot ? 22 : 0) - (i % 2 ? 0 : 0); return <g key={b}><line x1={bx} x2={bx} y1={zero} y2={yy} stroke="var(--ink-3)" strokeDasharray="2 3" /><circle cx={bx} cy={zero} r="4" fill="var(--surface)" stroke="var(--ink)" strokeWidth="1.8" /><rect x={bx - 31} y={yy - 2} width="62" height="17" rx="8.5" fill="var(--surface)" stroke="var(--line)" /><text x={bx} y={yy + 10} textAnchor="middle" style={{ fill: 'var(--ink)', fontWeight: 650, fontSize: 11 }}>BE {num(b, 0)}</text></g>; })}
        {markers.filter((k) => k.v >= x0 && k.v <= x1).map((k) => <g key={k.label}><line x1={x(k.v)} x2={x(k.v)} y1={m.t} y2={h - m.b} stroke="var(--ink-3)" strokeDasharray="2 4" /><text x={x(k.v)} y={m.t + 9} textAnchor="middle">{k.label}</text></g>)}
        {spot >= x0 && spot <= x1 && <g><line x1={x(spot)} x2={x(spot)} y1={m.t} y2={h - m.b} stroke="var(--accent)" strokeWidth="2.2" /><rect x={x(spot) - 32} y={4} width="64" height="18" rx="6" fill="var(--accent)" /><text x={x(spot)} y={17} textAnchor="middle" style={{ fill: '#fff', fontWeight: 700, fontSize: 11.5 }}>{num(spot, 0)}</text></g>}
        {hv && <line x1={hv.px} x2={hv.px} y1={m.t} y2={h - m.b} stroke="var(--ink)" strokeOpacity=".5" />}
      </svg>
    </div>
  );
}

// ---------- open interest bars ----------
export function OiChart({ rows, atm, spot, metric = 'oi', height = 330, summary }) {
  const ref = useRef(null), w = useWidth(ref), [hv, setHv] = useState(null);
  const m = { l: 48, r: 10, t: 14, b: 40 }, h = height, CALL = 'var(--call)', PUT = 'var(--put)';
  const data = rows.filter((r) => r.CE && r.PE).map((r) => ({ k: r.strike, ce: r.CE[metric] || 0, pe: r.PE[metric] || 0 }));
  if (!data.length) return null;
  const max = Math.max(...data.map((d) => Math.max(Math.abs(d.ce), Math.abs(d.pe))), 1), min = metric === 'oiChange' ? Math.min(0, ...data.flatMap((d) => [d.ce, d.pe])) : 0;
  const y = lin(min, max, h - m.b, m.t), bw = (w - m.l - m.r) / data.length, g = Math.max(1, bw * 0.14), yt = niceTicks(min, max, 4), z = y(0);
  const every = Math.max(1, Math.ceil(52 / bw));
  // true position of the spot between strikes
  const step = data.length > 1 ? data[1].k - data[0].k : 1, spotX = spot != null ? m.l + ((spot - data[0].k) / step + 0.5) * bw : null;
  const set = (i) => setHv(i);
  const d = hv != null ? data[hv] : null, hx = hv != null ? m.l + (hv + 0.5) * bw : 0;
  const tw = 150, tl = Math.min(Math.max(hx - tw / 2, 4), w - tw - 4);
  const totals = data.reduce((a, r) => ({ ce: a.ce + r.ce, pe: a.pe + r.pe }), { ce: 0, pe: 0 });
  return (
    <div className="chart" ref={ref} style={{ position: 'relative' }} onPointerLeave={() => setHv(null)}>
      <svg width={w} height={h} role="img" aria-label="Open interest by strike" style={{ touchAction: 'pan-y' }}>
        <g className="grid">{yt.map((v) => <line key={v} x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} />)}</g>
        {yt.map((v) => <text key={v} x={m.l - 6} y={y(v) + 4} textAnchor="end">{compact(v)}</text>)}
        {hv != null && <rect x={m.l + hv * bw} y={m.t} width={bw} height={h - m.t - m.b} fill="var(--accent)" opacity=".10" />}
        {data.map((r, i) => { const x0 = m.l + i * bw, bwi = (bw - g * 2) / 2, on = hv === i; return (
          <g key={r.k} onPointerMove={() => set(i)} onPointerDown={() => set(i)}>
            <rect x={x0} y={m.t} width={bw} height={h - m.t - m.b} fill="transparent" />
            <rect x={x0 + g} y={Math.min(y(r.ce), z)} width={bwi} height={Math.max(1, Math.abs(y(r.ce) - z))} rx="2" fill={CALL} opacity={on || hv == null ? 1 : .55} />
            <rect x={x0 + g + bwi} y={Math.min(y(r.pe), z)} width={bwi} height={Math.max(1, Math.abs(y(r.pe) - z))} rx="2" fill={PUT} opacity={on || hv == null ? 1 : .55} />
            {i % every === 0 && hv !== i && <text x={x0 + bw / 2} y={h - 22} textAnchor="middle">{r.k}</text>}
          </g>); })}
        {spotX != null && spotX > m.l && spotX < w - m.r && <><line x1={spotX} x2={spotX} y1={m.t} y2={h - m.b} stroke="var(--accent)" strokeWidth="1.6" strokeDasharray="4 3" /><text x={Math.min(Math.max(spotX, 34), w - 34)} y={h - 4} textAnchor="middle" style={{ fill: 'var(--accent)', fontWeight: 700 }}>Spot {num(spot, 0)}</text></>}
        {hv != null && <g><rect x={hx - 26} y={h - m.b + 6} width="52" height="18" rx="9" fill="var(--ink)" /><text x={hx} y={h - m.b + 19} textAnchor="middle" style={{ fill: 'var(--surface)', fontWeight: 700 }}>{d.k}</text></g>}
      </svg>
      <div className="legend" style={{ marginTop: 6 }}><span><i style={{ background: CALL }} />Calls (resistance)</span><span><i style={{ background: PUT }} />Puts (support)</span>{metric === 'oi' && <span className="faint">Total calls {compact(totals.ce)} · puts {compact(totals.pe)} · PCR {totals.ce ? num(totals.pe / totals.ce, 2) : '-'}{summary?.maxPain ? ` · max pain ${num(summary.maxPain, 0)}` : ''}</span>}</div>
      {d && <div className="tip" style={{ left: tl, top: 2, width: tw, pointerEvents: 'none' }}><b>Strike {num(d.k, 0)}</b><br /><span style={{ color: CALL }}>Calls</span> {compact(d.ce)}<br /><span style={{ color: PUT }}>Puts</span> {compact(d.pe)}<br /><span className="faint">PCR {d.ce ? num(d.pe / d.ce, 2) : '-'}</span></div>}
    </div>
  );
}

// ---------- month heatmap ----------
export function MonthHeat({ months }) {
  const years = [...new Set(months.map((m) => m.month.slice(0, 4)))].sort(), map = new Map(months.map((m) => [m.month, m.pnl]));
  const maxAbs = Math.max(1, ...months.map((m) => Math.abs(m.pnl)));
  const mn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return (
    <div role="table" aria-label="Monthly profit and loss">
      <div className="heat">
        {years.map((y) => [<div key={y} style={{ alignSelf: 'center' }}>{y}</div>, ...mn.map((_, i) => { const k = `${y}-${String(i + 1).padStart(2, '0')}`, v = map.get(k); const a = v == null ? 0 : Math.min(1, Math.abs(v) / maxAbs); return <div key={k} className="cell" title={v == null ? `${mn[i]} ${y}: no trades` : `${mn[i]} ${y}: ${signedInr(v)}`} style={v == null ? undefined : { background: `color-mix(in srgb, ${v >= 0 ? 'var(--up)' : 'var(--down)'} ${Math.round(18 + a * 72)}%, var(--surface))` }} />; })])}
        <div />{mn.map((x) => <div key={x} style={{ textAlign: 'center' }}>{x}</div>)}
      </div>
    </div>
  );
}

// ---------- hit/miss + profit/loss bars (Quantman-style analytics row) ----------
export function HitMiss({ row, label }) {
  const t = row.hit + row.miss || 1, pt = row.profit - row.loss || 1;
  return (
    <div className="hm">
      {label && <div className="hm-l">{label}</div>}
      <div className="hm-top"><span>Hit {row.hit}</span><span>Miss {row.miss}</span></div>
      <div className="bar2"><i style={{ width: `${(row.hit / t) * 100}%`, background: '#2f9aa8' }} /><i style={{ width: `${(row.miss / t) * 100}%`, background: '#f0b23e' }} /></div>
      <div className="bar2" style={{ marginTop: 4 }}><i style={{ width: `${(row.profit / pt) * 100}%`, background: '#3fa65b' }} /><i style={{ width: `${(-row.loss / pt) * 100}%`, background: '#d93a3a' }} /></div>
      <div className="hm-top num"><span>{inr(row.profit)}</span><span>{row.loss ? '- ' + inr(Math.abs(row.loss)) : inr(0)}</span></div>
    </div>
  );
}

export function Sparkline({ values, width = 120, height = 34, up }) {
  if (!values?.length) return <svg width={width} height={height} />;
  const lo = Math.min(...values), hi = Math.max(...values), x = lin(0, values.length - 1, 1, width - 1), y = lin(lo, hi, height - 3, 3);
  const col = up == null ? (values[values.length - 1] >= values[0] ? 'var(--up)' : 'var(--down)') : up ? 'var(--up)' : 'var(--down)';
  return <svg width={width} height={height} aria-hidden="true"><path d={pathOf(values.map((v, i) => [x(i), y(v)]))} fill="none" stroke={col} strokeWidth="1.8" strokeLinejoin="round" /></svg>;
}
