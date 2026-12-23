import { buildPine } from '../lib/pineSeries.js';
import PineFills from './PineFills.jsx';
import PineGfx from './PineGfx.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createChart, CrosshairMode } from 'lightweight-charts';
import { num } from '../lib/fmt.js';
import { COLORS } from '../lib/catalog.js';
import { Ico } from './drawings.jsx';

export const IST = 19800;
// Add one plot to a chart in the shape the user picked in Style: line / step line / histogram / area.
export function addPlot(chart, kind, o) {
  const base = { priceLineVisible: false, lastValueVisible: o.lastValue !== false, title: o.title || '', priceFormat: o.priceFormat };
  if (kind === 'histogram') return chart.addHistogramSeries({ ...base, color: o.color, base: 0 });
  if (kind === 'area') return chart.addAreaSeries({ ...base, lineColor: o.color, topColor: o.color + '55', bottomColor: o.color + '08', lineWidth: o.width, lineStyle: o.ls });
  return chart.addLineSeries({ ...base, color: o.color, lineWidth: o.width, lineStyle: o.ls, lineType: kind === 'step' ? 1 : 0 });
}
// TradingView-like default colours per indicator output
const DEF = { bb: { upper: '#f23645', middle: '#2962ff', basis: '#2962ff', lower: '#089981' }, keltner: { upper: '#f23645', middle: '#2962ff', lower: '#089981' }, donchian: { upper: '#2962ff', middle: '#ff6d00', lower: '#2962ff' }, rsi: { value: '#7e57c2', rsi: '#7e57c2', ma: '#ffd600' }, macd: { macd: '#2962ff', signal: '#ff6d00', histogram: '#26a69a' }, stoch: { k: '#2962ff', d: '#ff6d00' }, supertrend: { up: '#4caf50', down: '#f23645', line: '#26a69a' }, ema: { value: '#ff9800' }, sma: { value: '#2962ff' } };
const RSI_C = { value: '#7e57c2', ma: '#fdd835', bbUpper: '#089981', bbLower: '#089981', bull: '#089981', bear: '#f23645', hUpper: '#787b86', hMid: 'rgba(120,123,134,0.55)', hLower: '#787b86', fill: 'rgba(126,87,194,0.12)', obFill: '#089981', osFill: '#f23645' };
DEF.rsi = RSI_C;
export const PLOT_LABEL = { rsi: { value: 'RSI', ma: 'RSI-based MA', bbUpper: 'Upper Bollinger Band', bbLower: 'Lower Bollinger Band', bull: 'Regular Bullish', bear: 'Regular Bearish', hUpper: 'RSI Upper Band', hMid: 'RSI Middle Band', hLower: 'RSI Lower Band', fill: 'RSI Background Fill', obFill: 'Overbought Gradient Fill', osFill: 'Oversold Gradient Fill' }, supertrend: { up: 'Uptrend', down: 'Downtrend' } };
export const plotLabel = (type, k) => PLOT_LABEL[type]?.[k] || k;
// extra per-plot defaults (levels for horizontal lines, dashes, widths)
export const PLOT_DEF = { rsi: { hUpper: { width: 1, ls: 2, value: 70 }, hMid: { width: 1, ls: 2, value: 50 }, hLower: { width: 1, ls: 2, value: 30 }, bull: { width: 2 }, bear: { width: 2 }, value: { width: 2 }, ma: { width: 2 } } };
export const plotDef = (type, k) => PLOT_DEF[type]?.[k] || {};
export const LEVEL_KEYS = ['hUpper', 'hMid', 'hLower'];
export const plotColor = (type, k, n) => DEF[type]?.[k] || COLORS[n % COLORS.length];
export const PLOT_TYPES = [{ v: 'line', l: 'Line' }, { v: 'step', l: 'Step line' }, { v: 'histogram', l: 'Histogram' }, { v: 'area', l: 'Area' }];

const Eye = ({ off }) => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{off ? <path d="M3 3l18 18M10.6 6.1A10 10 0 0122 12a15 15 0 01-3.2 3.9M6.6 6.7A15 15 0 002 12s3.5 7 10 7a9.7 9.7 0 004.2-.9" /> : <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>}</svg>;
const Bin = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg>;
const Dots = () => <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>;

function More({ items }) {
  const [open, setOpen] = useState(false); const ref = useRef(null);
  useEffect(() => { if (!open) return undefined; const f = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); }; document.addEventListener('pointerdown', f); return () => document.removeEventListener('pointerdown', f); }, [open]);
  return (
    <span className="tv-more" ref={ref}>
      <button title="More" aria-label="More" aria-expanded={open} onClick={() => setOpen(!open)}><Dots /></button>
      {open && <div className="tv-menu" role="menu">{items.filter(Boolean).map((it) => <button key={it.l} role="menuitem" disabled={it.off} onClick={() => { setOpen(false); it.run(); }}>{it.l}</button>)}</div>}
    </span>
  );
}

// One line of the on-chart legend: name, values, and the eye / settings / delete / more toolbar (as in TradingView).
export function LegendRow({ d, keys, valueAt, act, extra, canUp, canDown }) {
  const col = (k, n) => d.style?.[k]?.color || plotColor(d.type, k, n);
  const ins = d.statusInputs ? Object.values(d.params || {}).join(', ') : '';
  return (
    <div className={'tv-leg' + (d.hidden ? ' off' : '')}>
      <span className="nm" onDoubleClick={act.settings} title="Double-click for settings">{d.name}{ins && <span className="faint"> ({ins})</span>}</span>
      {d.status !== false && !d.hidden && <span className="vals num">{keys.filter((k) => !(d.type === 'rsi' && ['bull', 'bear', 'bbUpper', 'bbLower'].includes(k))).map((k, n) => { if (d.style?.[k]?.on === false) return null; const v = valueAt(k); return v == null ? null : <span key={k} style={{ color: col(k, n) }}>{num(v, d.precision ?? 2)}</span>; })}</span>}
      <span className="acts">
        <button title={d.hidden ? 'Show' : 'Hide'} aria-label={d.hidden ? 'Show' : 'Hide'} onClick={act.toggle}><Eye off={d.hidden} /></button>
        <button title="Settings" aria-label="Settings" onClick={act.settings}><Ico n="gear" size={16} /></button>
        <button title="Remove" aria-label={`Remove ${d.name}`} onClick={act.remove}><Bin /></button>
        <More items={[{ l: 'Settings…', run: act.settings }, { l: 'Duplicate', run: act.dup }, extra && { l: 'Move pane up', run: act.up, off: !canUp }, extra && { l: 'Move pane down', run: act.down, off: !canDown }, { l: d.hidden ? 'Show' : 'Hide', run: act.toggle }, { l: 'Remove', run: act.remove }]} />
      </span>
    </div>
  );
}

// One oscillator pane (its own chart, like a TradingView pane). Panes share the time range and crosshair with the main chart.
export function OscPane({ d, data, t, dark, height, onSplit, onReset, isLast, reg, mainChart, keys, plot, act, canUp, canDown }) {
  const box = useRef(null), chartRef = useRef(null), [hv, setHv] = useState(null), [fillSer, setFillSer] = useState(null);
  const idx = useMemo(() => { const m = new Map(); (data?.candles || []).forEach((c, i) => m.set(c.t + IST, i)); return m; }, [data?.candles]);
  // create once per pane
  useEffect(() => {
    const el = box.current; if (!el || !mainChart) return undefined;
    const chart = createChart(el, { height, width: el.clientWidth, localization: { locale: 'en-IN' }, layout: { background: { color: t.bg }, textColor: t.text, fontFamily: 'Inter Variable, Inter, system-ui, sans-serif', attributionLogo: !!isLast }, grid: { vertLines: { color: t.grid }, horzLines: { color: t.grid } }, rightPriceScale: { borderColor: t.line, minimumWidth: 72, scaleMargins: { top: 0.14, bottom: 0.1 } }, timeScale: { borderColor: t.line, timeVisible: true, secondsVisible: false, visible: isLast, rightOffset: 6 }, crosshair: { mode: CrosshairMode.Normal }, kineticScroll: { mouse: true, touch: true } });
    const rec = { chart, series: [], d: d.id, ready: false }; reg.current.set(d.id, rec); chartRef.current = chart;
    const same = (a, b) => a && b && Math.abs(a.from - b.from) < 1e-6 && Math.abs(a.to - b.to) < 1e-6;
    const everyone = () => [mainChart, ...[...reg.current.values()].map((r) => r.chart)].filter((c) => c && c !== chart);
    const onRange = (r) => { if (!r || !rec.ready || rec.lock) return; for (const c of everyone()) { try { if (!same(c.timeScale().getVisibleLogicalRange(), r)) c.timeScale().setVisibleLogicalRange(r); } catch { /* chart gone */ } } };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRange);
    let busy = false;
    const onXh = (pt) => {
      setHv(pt?.time ?? null); if (busy) return; busy = true;
      try {
        for (const c of everyone()) {
          const rec2 = [...reg.current.values()].find((r) => r.chart === c), s = rec2 ? rec2.series[0] : api2(c);
          if (!s) continue; try { if (pt?.time) c.setCrosshairPosition(NaN, pt.time, s); else c.clearCrosshairPosition(); } catch { /* pane has no data yet */ }
        }
      } finally { busy = false; }
    };
    const api2 = () => mainChart.__candle; chart.subscribeCrosshairMove(onXh);
    const onMain = (pt) => setHv(pt?.time ?? null); mainChart.subscribeCrosshairMove(onMain);
    const r0 = mainChart.timeScale().getVisibleLogicalRange(); if (r0) chart.timeScale().setVisibleLogicalRange(r0);
    const ro = new ResizeObserver(() => chart.applyOptions({ width: el.clientWidth })); ro.observe(el);
    return () => { ro.disconnect(); try { chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange); chart.unsubscribeCrosshairMove(onXh); mainChart.unsubscribeCrosshairMove(onMain); } catch { /* gone */ } reg.current.delete(d.id); chart.remove(); chartRef.current = null; };
  }, [d.id, mainChart]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { chartRef.current?.applyOptions({ height }); }, [height]);
  useEffect(() => { chartRef.current?.applyOptions({ timeScale: { visible: isLast }, layout: { attributionLogo: !!isLast } }); }, [isLast]);
  useEffect(() => { chartRef.current?.applyOptions({ layout: { background: { color: t.bg }, textColor: t.text }, grid: { vertLines: { color: t.grid }, horzLines: { color: t.grid } }, rightPriceScale: { borderColor: t.line }, timeScale: { borderColor: t.line } }); }, [dark, t.bg, t.text, t.grid, t.line]);
  // series
  useEffect(() => {
    const rec = reg.current.get(d.id), chart = chartRef.current; if (!rec || !chart) return;
    rec.lock = true; clearTimeout(rec.lt); rec.lt = setTimeout(() => { try { const rr = mainChart?.timeScale().getVisibleLogicalRange(); if (rr) chart.timeScale().setVisibleLogicalRange(rr); } catch { /* gone */ } rec.lock = false; }, 120); // rebuilding empties the pane: its default range must not leak to the main chart
    rec.series.forEach((s) => { try { chart.removeSeries(s); } catch { /* gone */ } }); rec.series = [];
    const out = data?.indicators?.[d.id]; if (!out || d.hidden || !plot.visible) return;
    const off = Number(d.offset) || 0, pf = d.precision != null ? { type: 'price', precision: d.precision, minMove: Math.pow(10, -d.precision) } : undefined;
    const times = data.candles.map((c) => c.t + IST);
    if (d.type === 'pine') { // Pine scripts: plots keep their style / colours / offsets; fills are drawn by <PineFills/>
      const res = data.pine?.[d.id], cn = data.candles, stp = cn.length > 1 ? cn[cn.length - 1].t - cn[cn.length - 2].t : 0;
      buildPine(chart, d, res, { IST, labels: d.labels !== false, priceFormat: pf, t0: cn[0]?.t, step: stp, times, paneMarkers: true, tEnd: cn.length ? cn[cn.length - 1].t + IST : null }).forEach((s) => rec.series.push(s)); setFillSer(rec.series[rec.series.length > 1 ? 1 : 0] || null);
      const r = mainChart?.timeScale().getVisibleLogicalRange(); if (r) chart.timeScale().setVisibleLogicalRange(r);
      if (!rec.ready && !rec.t) rec.t = setTimeout(() => { try { const r2 = mainChart?.timeScale().getVisibleLogicalRange(); if (r2) chart.timeScale().setVisibleLogicalRange(r2); } catch { /* gone */ } rec.ready = true; }, 250);
      return;
    }
    const sty = (k, n) => ({ on: true, color: plotColor(d.type, k, n), width: 2, ls: 0, type: 'line', ...plotDef(d.type, k), ...(d.style?.[k] || {}) });
    let main = null;
    if (d.type === 'rsi') {
      const f = sty('fill', 0), lv = Object.fromEntries(LEVEL_KEYS.map((k) => [k, sty(k, 0)]));
      if (f.on && lv.hUpper.on !== false) { // band fill between the lower and upper levels
        const up = Number(lv.hUpper.value ?? 70), lo = Number(lv.hLower.value ?? 30);
        const bs = chart.addBaselineSeries({ baseValue: { type: 'price', price: lo }, topFillColor1: f.color, topFillColor2: f.color, topLineColor: 'rgba(0,0,0,0)', bottomFillColor1: 'rgba(0,0,0,0)', bottomFillColor2: 'rgba(0,0,0,0)', bottomLineColor: 'rgba(0,0,0,0)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: () => ({ priceRange: { minValue: lo, maxValue: up } }) });
        bs.setData(times.map((time) => ({ time, value: up }))); rec.series.push(bs);
      }
    }
    if (d.type === 'rsi' && out.value) { // overbought / oversold gradient fills (strong at the extreme, fading to the level)
      const lv = (k) => sty(k, 0), up = Number(lv('hUpper').value ?? 70), lo = Number(lv('hLower').value ?? 30), T = 'rgba(0,0,0,0)', pts = out.value.map((v, i) => (Number.isFinite(v) && times[i] != null ? { time: times[i], value: v } : times[i] != null ? { time: times[i] } : null)).filter(Boolean);
      const mk = (o) => { const s = chart.addBaselineSeries({ topLineColor: T, bottomLineColor: T, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: () => null, ...o }); s.setData(pts); rec.series.push(s); };
      const ob = sty('obFill', 0), os = sty('osFill', 1), al = (c, a) => { const m = /^#([0-9a-f]{6})$/i.exec(c); return m ? `rgba(${parseInt(m[1].slice(0, 2), 16)},${parseInt(m[1].slice(2, 4), 16)},${parseInt(m[1].slice(4), 16)},${a})` : c; };
      if (ob.on) mk({ baseValue: { type: 'price', price: up }, topFillColor1: al(ob.color, 0.55), topFillColor2: al(ob.color, 0), bottomFillColor1: T, bottomFillColor2: T });
      if (os.on) mk({ baseValue: { type: 'price', price: lo }, bottomFillColor1: al(os.color, 0), bottomFillColor2: al(os.color, 0.55), topFillColor1: T, topFillColor2: T });
    }
    keys.forEach((k, n) => {
      if (LEVEL_KEYS.includes(k) || ['fill', 'obFill', 'osFill'].includes(k)) return;
      const arr = out[k]; if (!arr) return; const st = { ...sty(k, n), type: d.type === 'macd' && k === 'histogram' ? 'histogram' : (d.style?.[k]?.type || 'line') }; if (!st.on) return;
      const divK = d.type === 'rsi' && (k === 'bull' || k === 'bear');
      const sig = divK ? out[k + 'Sig'] : null, none = 'rgba(255,255,255,0)';
      // lightweight-charts colours the segment that STARTS at a point, so a divergence line (previous pivot -> this pivot) takes its colour from the previous pivot
      const piv = divK ? arr.map((v, i) => (v != null && Number.isFinite(v) ? i : -1)).filter((i) => i >= 0) : [], nextOf = new Map(piv.map((i, q) => [i, piv[q + 1]]));
      const pts = []; arr.forEach((v, i) => { const j = i + off; if (j >= 0 && j < data.candles.length) { const ok = v != null && Number.isFinite(v); const nx = nextOf.get(i); pts.push(ok ? (divK ? { time: times[j], value: v, color: nx != null && sig && sig[nx] != null && Number.isFinite(sig[nx]) ? st.color : none } : { time: times[j], value: v }) : { time: times[j] }); } });
      const s = addPlot(chart, st.type, { color: st.color, width: st.width, ls: st.ls, lastValue: d.labels !== false && st.type !== 'histogram' && !divK && (d.type !== 'rsi' || k === 'value' || k === 'ma'), title: '', priceFormat: pf });
      s.setData(st.type === 'histogram' && d.type === 'macd' ? pts.map((p) => ({ ...p, color: p.value >= 0 ? t.up + 'aa' : t.down + 'aa' })) : pts); rec.series.push(s);
      if (divK && sig) { const mk = []; sig.forEach((v, i) => { const j = i + off; if (v != null && Number.isFinite(v) && j >= 0 && j < times.length) mk.push({ time: times[j], position: k === 'bull' ? 'belowBar' : 'aboveBar', color: st.color, shape: k === 'bull' ? 'arrowUp' : 'arrowDown', text: k === 'bull' ? 'Bull' : 'Bear' }); }); s.setMarkers(mk); }
      if (d.type === 'rsi' && k === 'value') main = s;
    });
    if (main) for (const k of LEVEL_KEYS) { const h = sty(k, 0); if (h.on === false) continue; main.createPriceLine({ price: Number(h.value), color: h.color, lineWidth: h.width, lineStyle: h.ls, axisLabelVisible: false, title: '' }); }
    const r = mainChart?.timeScale().getVisibleLogicalRange(); if (r) chart.timeScale().setVisibleLogicalRange(r);
    if (!rec.ready && !rec.t) rec.t = setTimeout(() => { rec.ready = true; }, 150); // a fresh pane must not push its empty default range back to the main chart
  }, [data, d, keys.join('|'), dark]); // eslint-disable-line react-hooks/exhaustive-deps
  const valueAt = (k) => { const arr = data?.indicators?.[d.id]?.[k]; if (!arr) return null; const i = hv != null && idx.has(hv) ? idx.get(hv) - (Number(d.offset) || 0) : arr.length - 1 - (Number(d.offset) || 0); const v = arr[Math.max(0, Math.min(arr.length - 1, i))]; return v ?? null; };
  return (
    <div className="tv-pane">
      <div className="tv-split" onPointerDown={onSplit} onDoubleClick={onReset} role="separator" aria-orientation="horizontal" aria-label="Drag to resize the pane" title="Drag to resize · double-click to reset"><i /></div>
      <div className="tv-pane-leg"><LegendRow d={d} keys={keys} valueAt={valueAt} act={act} extra canUp={canUp} canDown={canDown} /></div>
      <div style={{ position: 'relative' }}><div ref={box} style={{ width: '100%' }} />{d.type === 'pine' && !d.hidden && <PineFills chart={chartRef.current} series={fillSer} res={data?.pine?.[d.id]} cand={data?.candles} hostRef={box} />}{d.type === 'pine' && !d.hidden && d.popts?.gfx !== false && <PineGfx chart={chartRef.current} series={fillSer} gfx={data?.pine?.[d.id]?.graphics} cand={data?.candles} hostRef={box} />}</div>
    </div>
  );
}
