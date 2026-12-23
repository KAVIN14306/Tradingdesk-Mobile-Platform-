// Builds lightweight-charts series for the plots / hlines of a Pine script result (/pine/indicator).
// Honours plot.style_*, linewidth, per-bar colours, offsets (already applied on the server) and display options.
const T0 = 'rgba(0,0,0,0)';
export const SCRIPT_TYPE = { line: 'line', linebr: 'linebr', stepline: 'step', stepline_diamond: 'stepdiamond', histogram: 'histogram', columns: 'columns', area: 'area', areabr: 'areabr', circles: 'circles', cross: 'cross' };
const KIND = { line: 'line', linebr: 'line', step: 'step', stepbr: 'step', stepdiamond: 'step', histogram: 'histogram', columns: 'histogram', area: 'area', areabr: 'area', circles: 'dots', cross: 'dots' };
const STYLE = { line: 'line', linebr: 'linebr', stepline: 'step', stepline_diamond: 'step', histogram: 'histogram', columns: 'histogram', area: 'area', areabr: 'area', circles: 'dots', cross: 'dots' };

// forward-fill the per-bar colour changes the server sends
function coloured(p, def, user) {
  const multi = p.data.filter((x) => x.color).length > 1; let c = multi || !user ? (p.color || def) : def; return p.data.map((x) => { if (x.color) c = x.color; return { time: x.time, value: x.value, color: c }; });
}
export const plotRows = (res) => res?.plots || [];
const SHP = (sh) => { const x = String(sh).toLowerCase(); return x.includes('up') ? 'arrowUp' : x.includes('down') ? 'arrowDown' : x.includes('square') ? 'square' : 'circle'; };
export const toMarkers = (list, IST) => (list || []).map((m) => ({ time: m.time + IST, position: m.position === 'belowBar' ? 'belowBar' : m.position === 'inBar' ? 'inBar' : 'aboveBar', shape: SHP(m.shape), color: /^(#|rgb)/i.test(m.color || '') ? m.color.replace(/(\d)\.00\)/, '$1)') : '#2563eb', text: m.text || '' })).sort((a, b) => a.time - b.time);

export function buildPine(chart, d, res, o) {
  const out = [], real = []; if (!res?.plots) return out; const IST = o.IST;
  if (o.times) { // pane: make its time scale cover every candle so logical ranges stay in step with the main chart
    const pad = chart.addLineSeries({ color: T0, lineWidth: 1, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false, autoscaleInfoProvider: () => null }); pad.setData(o.times.map((time) => ({ time }))); out.push(pad);
  }
  const user = d.style || {};
  const ix = o.times || o.cands, pos = ix ? new Map(ix.map((t, k) => [t, k])) : null;
  res.plots.forEach((p, n) => {
    const u = user[p.title] || {}; if (p.hidden || u.on === false || !p.data.length) return;
    const tk = u.type || SCRIPT_TYPE[p.style] || 'line', kind = KIND[tk] || 'line', brk = tk === 'linebr' || tk === 'stepbr' || tk === 'areabr';
    const def = u.color || p.color || '#2962ff', width = u.width || p.linewidth || 1, ls = u.ls || 0;
    const rows = coloured(p, def, !!u.color).map((x) => ({ ...x, time: x.time + IST }));
    const fresh = o.tEnd == null || (rows.length && rows[rows.length - 1].time >= o.tEnd - 1); // TradingView shows a scale label only for a plot that has a value on the last bar
    const base = { priceLineVisible: !!u.priceLine, lastValueVisible: o.labels !== false && kind !== 'histogram' && fresh, title: '', priceFormat: o.priceFormat };
    const mkLine = (data, tag = true) => { const s = chart.addLineSeries({ ...base, lastValueVisible: base.lastValueVisible && tag, color: def, lineWidth: width, lineStyle: ls, lineType: kind === 'step' ? 1 : 0, lineVisible: kind !== 'dots', pointMarkersVisible: kind === 'dots' || tk === 'stepdiamond', pointMarkersRadius: tk === 'cross' ? 3.5 : 2.5 }); s.setData(data); out.push(s); real.push(s); return s; };
    if (p.scaleOnly) { // display.price_scale only: no line in the pane, just the value tag on the price scale
      const s = chart.addLineSeries({ priceLineVisible: false, lastValueVisible: o.labels !== false && fresh, title: '', color: rows[rows.length - 1]?.color || def, lineVisible: false, crosshairMarkerVisible: false, priceFormat: o.priceFormat, autoscaleInfoProvider: () => null }); s.setData(rows); out.push(s); return;
    }
    if (kind === 'histogram') { const s = chart.addHistogramSeries({ ...base, color: def, base: p.histbase || 0 }); s.setData(rows); out.push(s); real.push(s); return; }
    if (kind === 'area') { const s = chart.addAreaSeries({ ...base, lineColor: def, topColor: def.length === 7 ? def + '55' : def, bottomColor: T0, lineWidth: width }); s.setData(rows); out.push(s); return; }
    if (brk) {
      // "line with breaks": a gap where the plot has no value. One series with whitespace points at the missing bars
      // (a break exists only where a real chart bar is missing, so overnight gaps do not cut a continuous line).
      const gapAfter = (a, b) => { if (pos) { const ia = pos.get(a.time), ib = pos.get(b.time); return ia != null && ib != null ? (ib - ia > 1 ? ix[ia + 1] : null) : (o.step && b.time - a.time > o.step * 1.5 ? a.time + o.step : null); } return o.step && b.time - a.time > o.step * 1.5 ? a.time + o.step : null; };
      const data = []; rows.forEach((r, i) => { if (i) { const g = gapAfter(rows[i - 1], r); if (g != null) data.push({ time: g }); } data.push(r); });
      mkLine(data); return;
    }
    mkLine(rows);
  });
  // plotcandle() / plotbar(): real OHLC bars with per-bar body / wick / border colours (Heikin Ashi, custom candles)
  (res.pcandles || []).forEach((pc) => {
    if (pc.hidden || !pc.data.length || user[pc.title]?.on === false) return;
    const T = (c) => c || undefined, s = chart.addCandlestickSeries({ upColor: '#26a69a', downColor: '#ef5350', borderVisible: true, wickVisible: true, priceLineVisible: false, lastValueVisible: false, title: '', priceFormat: o.priceFormat });
    s.setData(pc.data.map((x) => ({ time: x.time + IST, open: x.o, high: x.h, low: x.l, close: x.c, color: T(x.color), wickColor: T(x.wick || x.color), borderColor: T(x.border || x.color) }))); out.push(s); real.push(s);
  });
  if (o.paneMarkers && res.markers?.length && real[0]) { try { real[0].setMarkers(toMarkers(res.markers, IST)); } catch { /* ignore */ } }
  // horizontal lines: price lines hosted on an invisible one-point series
  const hl = (res.hlines || []).filter((h) => !h.hidden && Number.isFinite(h.price));
  if (hl.length && o.t0 != null) {
    let host = real[0]; if (!host) { host = chart.addLineSeries({ color: T0, lineWidth: 1, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false }); host.setData([{ time: o.t0 + IST, value: hl[0].price }]); out.push(host); }
    hl.forEach((h) => host.createPriceLine({ price: h.price, color: h.color || '#787b86', lineWidth: h.linewidth || 1, lineStyle: h.linestyle === 'solid' ? 0 : h.linestyle === 'dotted' ? 1 : 2, axisLabelVisible: false, title: '' }));
  }
  return out;
}
