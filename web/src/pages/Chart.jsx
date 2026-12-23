import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { createChart, CrosshairMode, LineStyle } from 'lightweight-charts';
import { DrawOverlay, DrawToolbar, Ico, ObjectsPanel, useDrawings } from '../components/drawings.jsx';
import { get, post } from '../lib/api.js';
import { getIndDefault } from '../components/tvkit.jsx';
import { buildPine } from '../lib/pineSeries.js';
import PineFills from '../components/PineFills.jsx';
import PineGfx from '../components/PineGfx.jsx';
import PineSettings from '../components/PineSettings.jsx';
import { num, pct, tone } from '../lib/fmt.js';
import { COLORS } from '../lib/catalog.js';
import Icon from '../components/Icon.jsx';
import IndicatorSheet from '../components/IndicatorSheet.jsx';
import { LegendRow, OscPane, addPlot, plotColor } from '../components/Panes.jsx';
import IndicatorSettings, { visibleOnTf } from '../components/IndicatorSettings.jsx';
import OrderTicket from '../components/OrderTicket.jsx';
import Search from '../components/Search.jsx';
import OptionPicker from '../components/OptionPicker.jsx';
import { Check, Field, Seg, Sheet, useLocal, useQuotes, usePoll, useToast } from '../components/ui.jsx';

const TFS = [{ v: 1, l: '1m' }, { v: 3, l: '3m' }, { v: 5, l: '5m' }, { v: 15, l: '15m' }, { v: 30, l: '30m' }, { v: 60, l: '1h' }, { v: 120, l: '2h' }, { v: 240, l: '4h' }, { v: 1440, l: '1D' }];
const HIDE_OUT = ['bullSig', 'bearSig', 'direction', 'forming', 'ratio', 'gapPct', 'width', 'percentB', 'open', 'high', 'low', 'close'];
const isOv = (d) => (d.type === 'pine' ? d.pane === 'overlay' : !!OVERLAY[d.type]);
const plotKeys = (d, out) => (d.type === 'pine' ? (d.plots || []).map((p) => p.title) : OVERLAY[d.type] ? OVERLAY[d.type] : d.type === 'rsi' ? ['value', 'ma', 'bbUpper', 'bbLower', 'bull', 'bear', 'hUpper', 'hMid', 'hLower', 'fill', 'obFill', 'osFill'].filter((k) => !(['bbUpper', 'bbLower'].includes(k) && !out?.bbUpper?.some?.(Number.isFinite))) : Object.keys(out || {}).filter((k) => !HIDE_OUT.includes(k)));
const OVERLAY = { supertrend: ['up', 'down'], bb: ['upper', 'middle', 'lower'], pivots: ['pp', 'r1', 's1', 'r2', 's2'], cpr: ['pivot', 'bc', 'tc'], orb: ['high', 'low'], daystats: ['prevHigh', 'prevLow', 'prevClose'], keltner: ['upper', 'middle', 'lower'], donchian: ['upper', 'lower'], ichimoku: ['tenkan', 'kijun', 'spanA', 'spanB'], psar: ['sar'], vwap: ['value'], sma: ['value'], ema: ['value'], wma: ['value'], hma: ['value'], dema: ['value'], tema: ['value'], vwma: ['value'], linreg: ['value'], donmid: ['value'] };
const IST = 19800;
function PineDlg({ d, res, onClose, onSave }) {
  const [meta, setMeta] = useState(null);
  useEffect(() => { post('/pine/parse', { source: d.src }).then(setMeta).catch(() => {}); }, [d.src]);
  return <PineSettings title={d.name} meta={meta} resolved={res?.inputValues} data={res} state={{ inputs: d.inputs || {}, styles: d.style || {}, vis: d.vis || {}, opts: d.popts || { precision: 'default', labels: true, status: true, statusInputs: false, shapes: true, hidden: false } }} onClose={onClose}
    onApply={(st) => onSave({ ...d, labels: st.opts.labels !== false, inputs: st.inputs, style: st.styles, vis: st.vis, popts: st.opts, hidden: !!st.opts.hidden })} />;
}
// Chart colours do not depend on the platform theme: the chart has its own Light / Dark switch (Auto follows the platform).
const PAL = { light: { bg: '#ffffff', text: '#424a5a', grid: '#e6e9ef', up: '#0a9a68', down: '#d6354a', line: '#d5d9e2', accent: '#5b3fe0' }, dark: { bg: '#151a22', text: '#b0b8c6', grid: '#202833', up: '#25cf96', down: '#ff6272', line: '#2b3441', accent: '#9078ff' } };
const theme = (cfg = {}, dark = false) => { const p = PAL[dark ? 'dark' : 'light']; return { ...p, up: cfg.up || p.up, down: cfg.down || p.down }; };
const TYPES = [{ v: 'candles', l: 'Candles' }, { v: 'hollow', l: 'Hollow candles' }, { v: 'bars', l: 'Bars' }, { v: 'line', l: 'Line' }, { v: 'area', l: 'Area' }, { v: 'heikin', l: 'Heikin Ashi' }];
const heikin = (cs) => { let po, pc; return cs.map((c, i) => { const close = (c.open + c.high + c.low + c.close) / 4, open = i ? (po + pc) / 2 : (c.open + c.close) / 2; po = open; pc = close; return { time: c.time, open, close, high: Math.max(c.high, open, close), low: Math.min(c.low, open, close) }; }); };
const NONE = 'rgba(0,0,0,0)';

export default function Chart() {
  const { id: rawId } = useParams(); const nav = useNavigate(); const id = rawId ? decodeURIComponent(rawId) : 'NSE:99926000';
  const [tf, setTf] = useLocal('sd_chart_tf', 5); const [inds, setIndsRaw] = useLocal('sd_chart_inds', [{ id: 'ema1', type: 'ema', name: 'EMA 21', params: { period: 21, source: 'close' } }]);
  const [setI, setSet] = useState(null);
  const [more, setMore] = useState(1); const [full, setFull] = useLocal('sd_chart_all', false); const [leg, setLeg] = useState(null); const [scaleMode, setScaleMode] = useState('auto'); const [ctype, setCtype] = useLocal('sd_chart_type', 'candles'); const [ccfg, setCcfg] = useLocal('sd_chart_cfg', { up: '', down: '', grid: true, vol: true, crosshair: 'normal', last: true }); const [csheet, setCsheet] = useState(false); const [objs, setObjs] = useState(false); const toast = useToast(); const [ready, setReady] = useState(null); const barsRef = useRef([]); const hostRef = useRef(null); const [pdark, setDark] = useState(document.documentElement.getAttribute('data-theme') === 'dark'); const [cth, setCth] = useLocal('sd_chart_theme', 'auto'); const dark = cth === 'auto' ? pdark : cth === 'dark'; const panelRef = useRef(null); const [sheet, setSheet] = useState(null); const [ticket, setTicket] = useState(null); const [picker, setPicker] = useState(false); const [clickMode, setClickMode] = useState(false); const { data: pap } = usePoll(() => get('/paper'), 3000, []);
  const mainRef = useRef(null), api = useRef({}), reg = useRef(new Map()); const [ph, setPh] = useLocal('sd_pane_h', {});
  useEffect(() => { const mo = new MutationObserver(() => setDark(document.documentElement.getAttribute('data-theme') === 'dark')); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => mo.disconnect(); }, []);
  // one undo/redo history for drawings AND indicators (like TradingView)
  const hist = useRef({ undo: [], redo: [] }), hooks = useRef({}), [, hv] = useState(0);
  // Add a saved Pine indicator ("My scripts") to this chart: run it once to learn its pane and plots, then store it like any other Pine entry.
  const addScript = async (sc) => {
    const r = await post('/pine/indicator', { source: sc.src, id, interval: tf, count: 300, inputs: sc.inputs || {} });
    const pl = r?.plots || [], plots = pl.map((p) => ({ title: p.title })), ov = pl.length ? pl.every((p) => p.pane !== 'separate') : true;
    setInds([...inds, { id: 'pine' + Date.now().toString(36), type: 'pine', name: sc.name || r?.meta?.title || 'Pine indicator', src: sc.src, inputs: sc.inputs || {}, pane: ov ? 'overlay' : 'separate', plots, style: sc.style || {}, vis: sc.vis || {} }]);
    setSheet(null);
  };
  const setInds = (v) => { const h = hist.current; h.undo.push({ k: 'ind', v: inds }); if (h.undo.length > 100) h.undo.shift(); h.redo = []; setIndsRaw(v); hv((n) => n + 1); };
  const [hideInd, setHideInd] = useState(false), [hideC, setHideC] = useState(false), [tbOpen, setTbOpen] = useLocal('sd_tb_open', true);
  const kit = useDrawings({ chart: ready?.main, series: ready?.candle, bars: barsRef, tf, instId: id, hostRef, dark, hooks, onSnap: () => { const h = hist.current; h.undo.push({ k: 'draw' }); if (h.undo.length > 100) h.undo.shift(); h.redo = []; hv((n) => n + 1); } });
  hooks.current.undo = () => { const h = hist.current, e = h.undo.pop(); if (!e) return; if (e.k === 'draw') { kit.act.undo(); h.redo.push(e); } else { h.redo.push({ k: 'ind', v: inds }); setIndsRaw(e.v); } hv((n) => n + 1); };
  hooks.current.redo = () => { const h = hist.current, e = h.redo.pop(); if (!e) return; if (e.k === 'draw') { kit.act.redo(); h.undo.push(e); } else { h.undo.push({ k: 'ind', v: inds }); setIndsRaw(e.v); } hv((n) => n + 1); };
  useEffect(() => { hist.current = { undo: [], redo: [] }; hv((n) => n + 1); }, [id]);
  const keepRange = useRef(null);
  const toggleTb = () => { try { keepRange.current = ready?.main.timeScale().getVisibleLogicalRange(); } catch { keepRange.current = null; } setTbOpen(!tbOpen); };
  useEffect(() => { const f = () => setVh((v) => v + 1); const t = setTimeout(f, 60), t2 = setTimeout(() => { const r = keepRange.current; if (r && ready?.main) { try { ready.main.timeScale().setVisibleLogicalRange(r); } catch { /* gone */ } } keepRange.current = null; }, 260); return () => { clearTimeout(t); clearTimeout(t2); }; }, [tbOpen]); // eslint-disable-line
  const key = JSON.stringify(inds);
  const pendRef = useRef(false);
  const { data: rawData0, error } = usePoll(() => get(`/market/candles?id=${encodeURIComponent(id)}&interval=${tf}&count=${full ? 'all' : Math.min(5000, (tf >= 1440 ? 700 : 600) * more)}&ind=${encodeURIComponent(JSON.stringify(inds.filter((i) => i.type !== 'pine').map((i) => ({ id: i.id, type: i.type, params: i.params, interval: i.interval, live: i.waitClose === false }))))}`), full ? 30000 : pendRef.current ? 4000 : 3000, [id, tf, key, more, full]);
  const data0 = rawData0 && rawData0.id === id ? rawData0 : null; // never show the previous instrument's candles under the new instrument's title and price
  pendRef.current = !!data0?.volumePending;
  // Pine indicators added from the TradingView tab: run server-side, then aligned to the candles by time
  const pineKey = JSON.stringify(inds.filter((i) => i.type === 'pine').map((i) => [i.id, i.src, i.inputs])), nCand = data0?.candles?.length || 0;
  const [pineRes, setPineRes] = useState({});
  useEffect(() => {
    const ps = inds.filter((i) => i.type === 'pine'); if (!ps.length) return; let dead = false;
    let busy = false; const run = () => { if (busy) return; busy = true; Promise.allSettled(ps.map((i) => post('/pine/indicator', { source: i.src, id, interval: tf, count: full ? 'all' : Math.max(300, nCand), inputs: i.inputs || {} }).then((r) => { if (!dead) setPineRes((m) => ({ ...m, [i.id]: r })); }).catch((e) => { if (!dead) setPineRes((m) => ({ ...m, [i.id]: { error: e.message } })); }))).finally(() => { busy = false; }); };
    run(); const t = setInterval(run, 15000); return () => { dead = true; clearInterval(t); };
  }, [pineKey, id, tf, full, nCand > 0]); // eslint-disable-line
  const data = useMemo(() => {
    if (!data0) return data0; const ps = inds.filter((i) => i.type === 'pine'); if (!ps.length) return data0;
    const ind = { ...data0.indicators }, tIdx = new Map(data0.candles.map((c, k) => [c.t, k]));
    ps.forEach((i) => { const r = pineRes[i.id]; const o = {}; (r?.plots || []).forEach((pl) => { const a = new Array(data0.candles.length).fill(null); pl.data.forEach((d) => { const k = tIdx.get(d.time); if (k != null) a[k] = d.value; }); o[pl.title] = a; }); ind[i.id] = o; });
    const mk = []; ps.forEach((i) => { if (!i.hidden && visibleOnTf(i.vis, tf)) (pineRes[i.id]?.markers || []).forEach((m) => { if (i.pane !== 'separate') mk.push(m); }); });
    const gf = { labels: [], lines: [], boxes: [], tables: [] }; ps.forEach((i) => { const g = pineRes[i.id]?.graphics; if (g && i.pane !== 'separate' && !i.hidden && visibleOnTf(i.vis, tf) && i.popts?.gfx !== false) for (const k of Object.keys(gf)) gf[k].push(...(g[k] || [])); });
    const pineAll = {}, barColors = new Map(); ps.forEach((i) => { const r = pineRes[i.id]; if (r && !r.error) { pineAll[i.id] = r; if (!i.hidden && visibleOnTf(i.vis, tf)) (r.barcolors || []).forEach((o) => o.data.forEach((b) => barColors.set(b.time, b.color))); } });
    return { ...data0, indicators: ind, pine: pineAll, barColors: barColors.size ? barColors : null, pineMarkers: mk, pineGfx: gf.labels.length + gf.lines.length + gf.boxes.length + gf.tables.length ? gf : null };
  }, [data0, pineRes, pineKey, tf]); // eslint-disable-line
  const { data: cat } = usePoll(() => get('/market/catalog'), 0, []);
  const q = useQuotes([id])[id];
  useEffect(() => { setMore(1); }, [id, tf]);
  const shown = hideInd ? [] : inds, oscInds = shown.filter((i) => !isOv(i)), ovInds = shown.filter(isOv);
  const actFor = (i) => ({
    toggle: () => setInds(inds.map((x) => (x.id === i.id ? { ...x, hidden: !x.hidden } : x))), settings: () => setSet(i), remove: () => setInds(inds.filter((x) => x.id !== i.id)),
    dup: () => { let n = 1; while (inds.some((x) => x.id === i.type + n)) n++; setInds([...inds, { ...i, id: i.type + n }]); },
    up: () => move(i.id, -1), down: () => move(i.id, 1),
  });
  const move = (iid, dir) => { const osc = inds.filter((x) => !isOv(x)), k = osc.findIndex((x) => x.id === iid), o = osc[k + dir]; if (!o) return; const a = inds.findIndex((x) => x.id === iid), b = inds.findIndex((x) => x.id === o.id), n = [...inds]; [n[a], n[b]] = [n[b], n[a]]; setInds(n); };
  const idxOf = useMemo(() => { const m = new Map(); (data?.candles || []).forEach((c, i) => m.set(c.t + IST, i)); return m; }, [data?.candles]);
  const ovValue = (d) => (k) => { const arr = data?.indicators?.[d.id]?.[k]; if (!arr) return null; const o = Number(d.offset) || 0, i = leg?.t != null && idxOf.has(leg.t) ? idxOf.get(leg.t) - o : arr.length - 1 - o; return arr[Math.max(0, Math.min(arr.length - 1, i))] ?? null; };
  const th = theme(ccfg, dark);
  useEffect(() => { api.current.main?.applyOptions({ layout: { attributionLogo: oscInds.length === 0 }, timeScale: { visible: oscInds.length === 0 } }); }, [oscInds.length, ready]);
  // build charts once
  useEffect(() => {
    const t = theme({}, dark); const opts = (h) => ({ height: h, localization: { locale: 'en-IN' }, layout: { background: { color: t.bg }, textColor: t.text, fontFamily: 'Inter Variable, Inter, system-ui, sans-serif', attributionLogo: false }, grid: { vertLines: { color: t.grid }, horzLines: { color: t.grid } }, rightPriceScale: { borderColor: t.line, autoScale: true, minimumWidth: 72, scaleMargins: { top: 0.08, bottom: 0.2 } }, timeScale: { borderColor: t.line, timeVisible: true, secondsVisible: false }, crosshair: { mode: CrosshairMode.Normal }, kineticScroll: { mouse: true, touch: true }, handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: true }, handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: { time: true, price: true }, axisDoubleClickReset: { time: true, price: true } } });
    const main = createChart(mainRef.current, { ...opts(540), width: mainRef.current.clientWidth });
    const candle = main.addCandlestickSeries({ upColor: t.up, downColor: t.down, borderVisible: false, wickUpColor: t.up, wickDownColor: t.down });
    const vol = main.addHistogramSeries({ priceFormat: { type: 'volume' }, priceScaleId: 'vol', color: t.line }); main.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    const barS = main.addBarSeries({ visible: false, upColor: t.up, downColor: t.down, thinBars: false }), lineS = main.addLineSeries({ visible: false, color: t.accent, lineWidth: 2, priceLineVisible: false, lastValueVisible: false }), areaS = main.addAreaSeries({ visible: false, lineColor: t.accent, topColor: t.accent + '55', bottomColor: t.accent + '05', lineWidth: 2, priceLineVisible: false, lastValueVisible: false });
    const same = (x, y) => x && y && Math.abs(x.from - y.from) < 1e-6 && Math.abs(x.to - y.to) < 1e-6;
    main.__candle = candle;
    main.timeScale().subscribeVisibleLogicalRangeChange((r) => { if (!r) return; if (r.from < 5 && api.current.canMore) api.current.loadMore?.(); for (const p of reg.current.values()) { try { if (!same(p.chart.timeScale().getVisibleLogicalRange(), r)) p.chart.timeScale().setVisibleLogicalRange(r); } catch { /* pane gone */ } } });
    let xh = false;
    main.subscribeCrosshairMove((pt) => { if (xh) return; xh = true; try { for (const p of reg.current.values()) { const sr = p.series[0]; if (!sr) continue; try { if (pt?.time) p.chart.setCrosshairPosition(NaN, pt.time, sr); else p.chart.clearCrosshairPosition(); } catch { /* pane has no data yet */ } } } finally { xh = false; } });
    api.current = { main, candle, vol, barS, lineS, areaS, lines: [], sync: true }; setReady({ main, candle });
    const ro = new ResizeObserver(() => { main.applyOptions({ width: mainRef.current.clientWidth }); }); ro.observe(mainRef.current);
    return () => { ro.disconnect(); main.remove(); api.current = {}; };
  }, []);
  useEffect(() => { api.current.canMore = !full && !!data && data.candles.length >= Math.min(5000, (tf >= 1440 ? 700 : 600) * more) - 2 && more < 8; api.current.loadMore = () => { api.current.canMore = false; setMore((m) => Math.min(8, m * 2)); }; }, [data, more, tf, full]);
  // click on chart to place an order at that price
  const lastIdRef = useRef({ id, label: '' }); lastIdRef.current = { id, label: data?.symbol || id, clickMode };
  useEffect(() => {
    const a = api.current; if (!a.main) return undefined;
    const h = (param) => { const L = lastIdRef.current; if (!L.clickMode || !param.point) return; const px = a.candle.coordinateToPrice(param.point.y); if (px == null) return; const tick = 0.05, price = Math.round(px / tick) * tick; setClickMode(false); setTicket({ inst: { id: L.id, symbol: L.label }, side: 'BUY', type: 'LIMIT', price: price.toFixed(2) }); };
    const cm = (param) => {
      const c = a.candle; if (!c) return; const d = param.seriesData?.get(c), v = param.seriesData?.get(a.vol);
      if (!d) { setLeg(null); return; } setLeg({ o: d.open, h: d.high, l: d.low, c: d.close, v: v?.value, t: param.time });
    };
    a.main.subscribeClick(h); a.main.subscribeCrosshairMove(cm);
    return () => { try { a.main.unsubscribeClick(h); a.main.unsubscribeCrosshairMove(cm); } catch { /* chart gone */ } };
  }, []);
  // draw open position / SL / target lines
  useEffect(() => {
    const a = api.current; if (!a.candle) return; (a.plines || []).forEach((l) => { try { a.candle.removePriceLine(l); } catch { /* gone */ } }); a.plines = [];
    const p = pap?.positions?.find((x) => x.instId === id && x.qty); if (!p) return;
    const pl = (p.ltp - p.avg) * p.qty, line = (price, title, color, st) => a.plines.push(a.candle.createPriceLine({ price, color, lineWidth: 1.5, lineStyle: st, axisLabelVisible: true, title }));
    line(p.avg, `${p.qty > 0 ? 'LONG' : 'SHORT'} ${Math.abs(p.qty)} | P&L ${pl >= 0 ? '+' : ''}${Math.round(pl)}`, pl >= 0 ? '#16a34a' : '#dc2626', LineStyle.Solid);
    if (p.sl) line(p.sl, 'SL', '#dc2626', LineStyle.Dashed); if (p.tp) line(p.tp, 'Target', '#16a34a', LineStyle.Dashed);
    (pap.orders || []).filter((o) => o.instId === id && o.status === 'OPEN' && o.price).forEach((o) => line(Number(o.price), `${o.side} ${o.qty} limit`, '#d97706', LineStyle.Dotted));
  }, [pap, id, data]);
  const setScale = (m) => {
    const a = api.current; if (!a.candle) return; setScaleMode(m);
    a.candle.priceScale().applyOptions({ mode: m === 'log' ? 1 : m === 'pct' ? 2 : 0, autoScale: true });
  };
  const resetView = () => { const a = api.current; if (!a.main) return; kit.act.resetZoom(); a.candle.priceScale().applyOptions({ autoScale: true }); a.main.timeScale().scrollToRealTime(); const n = data?.candles?.length || 0; if (n) a.main.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 130), to: n + 6 }); };
  const goFull = () => { try { if (document.fullscreenElement) document.exitFullscreen(); else rootRef.current?.requestFullscreen(); } catch { /* unsupported */ } };
  // fixed-height stack: main chart takes whatever the indicator panes leave (TradingView behaviour)
  const [vh, setVh] = useState(0);
  const rootRef = useRef(null), stageRef = useRef(null); const [stk, setStk] = useState(560);
  const MIN_PANE = 60, MIN_MAIN = 120, PH0 = Math.round(Math.max(110, Math.min(180, stk * 0.32)));
  const paneH = (i) => ph[i.id] || PH0;
  const mainH = () => Math.max(MIN_MAIN + 40, stk - oscInds.reduce((n, i) => n + paneH(i), 0));
  // fit the whole stack (price + indicator panes + time axis) to the visible screen, so nothing needs scrolling
  useEffect(() => { const el = stageRef.current; if (!el) return; const r = el.getBoundingClientRect(), inPanel = document.fullscreenElement === rootRef.current, top = r.top + (inPanel ? rootRef.current.scrollTop : window.scrollY) - (inPanel ? 0 : 0); setStk(Math.round(Math.max(340, Math.min(1100, window.innerHeight - (inPanel ? r.top + rootRef.current.scrollTop : top) - 24)))); }, [vh, ready, !!data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const f = () => setVh((v) => v + 1); document.addEventListener('fullscreenchange', f); window.addEventListener('resize', f); return () => { document.removeEventListener('fullscreenchange', f); window.removeEventListener('resize', f); }; }, []);
  useEffect(() => { const a = api.current; if (!a.main) return; a.main.applyOptions({ height: mainH() }); }, [oscInds.length, ph, vh, ready, stk]); // eslint-disable-line react-hooks/exhaustive-deps
  // keep every pane's right price scale the same width so plot areas line up exactly (TradingView behaviour)
  useEffect(() => {
    const id = setInterval(() => {
      const m = api.current.main; if (!m) return; const cs = [m, ...[...reg.current.values()].map((r) => r.chart)];
      try { const w = Math.max(...cs.map((c) => c.priceScale('right').width() || 0)); if (w > 0) for (const c of cs) { const cur = c.__mw || 0; if (cur !== w) { c.applyOptions({ rightPriceScale: { minimumWidth: w } }); c.__mw = w; } } } catch { /* chart disposed */ }
    }, 500);
    return () => clearInterval(id);
  }, []);
  const split = (idx, e) => {
    e.preventDefault(); const y0 = e.clientY, ph0 = { ...ph }, d = oscInds[idx], up = idx > 0 ? oscInds[idx - 1] : null;
    const hp = paneH(d), hu = up ? paneH(up) : mainH(), minUp = up ? MIN_PANE : MIN_MAIN;
    const mv = (ev) => {
      const dy = ev.clientY - y0; let np = Math.round(hp - dy); np = Math.max(MIN_PANE, Math.min(hp + (hu - minUp), np));
      const delta = np - hp; const n = { ...ph0, [d.id]: np }; if (up) n[up.id] = hu - delta; setPh(n);
    };
    const end = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', end); document.body.classList.remove('resizing'); };
    document.body.classList.add('resizing'); window.addEventListener('pointermove', mv); window.addEventListener('pointerup', end);
  };
  const splitReset = (idx) => { const n = { ...ph }; delete n[oscInds[idx].id]; setPh(n); };
  // push data
  useEffect(() => {
    const a = api.current; if (!data || !a.candle) return;
    const t = theme(ccfg, dark), cs = data.candles.map((c) => ({ time: c.t + IST, open: c.o, high: c.h, low: c.l, close: c.c })); barsRef.current = cs;
    const keepKey = a.fitKey === id + tf, olderLoaded = keepKey && a.firstT != null && cs[0] && cs[0].time < a.firstT, vr = olderLoaded ? a.main.timeScale().getVisibleRange() : null; a.firstT = cs[0]?.time;
    a.candle.setData(((arr) => (data.barColors && !hideInd ? arr.map((b) => { const c = data.barColors.get(b.time - IST); return c ? { ...b, color: c, wickColor: c, borderColor: c } : b; }) : arr))(ctype === 'heikin' ? heikin(cs) : cs)); a.barS.setData(cs); a.lineS.setData(cs.map((c) => ({ time: c.time, value: c.close }))); a.areaS.setData(cs.map((c) => ({ time: c.time, value: c.close }))); a.vc = { up: t.up + '55', down: t.down + '55' }; a.vol.setData(data.candles.map((c, k) => ({ time: c.t + IST, value: k === data.candles.length - 1 ? liveVol(c) : c.v, color: c.c >= c.o ? t.up + '55' : t.down + '55' })));
    a.lines.forEach((l) => { try { a.main.removeSeries(l); } catch { /* gone */ } }); a.lines = [];
    shown.forEach((d) => {
      const out = data.indicators[d.id]; if (!out || d.hidden || !isOv(d) || !visibleOnTf(d.vis, tf)) return;
      const off = Number(d.offset) || 0, pf = d.precision != null ? { type: 'price', precision: d.precision, minMove: Math.pow(10, -d.precision) } : undefined;
      if (d.type === 'pine') return; // Pine series are rebuilt by their own effect, so a candle refresh does not redraw them
      if (d.type === 'supertrend' && out.up && out.down) {
        // one coloured line (green while up, red while down): lightweight-charts joins series across gaps, so per-point colours are the way to keep up/down apart
        const su = { on: true, color: plotColor('supertrend', 'up', 0), width: 2, ls: 0, type: 'line', ...(d.style?.up || {}) }, sd = { on: true, color: plotColor('supertrend', 'down', 1), width: 2, ls: 0, type: 'line', ...(d.style?.down || {}) };
        if (!su.on && !sd.on) return;
        const pts = []; let lastC = su.color;
        out.up.forEach((u, i) => { const j = i + off; if (j < 0 || j >= data.candles.length) return; const tm = data.candles[j].t + IST, dv = out.down[i];
          if (u != null && Number.isFinite(u) && su.on) { pts.push({ time: tm, value: u, color: su.color }); lastC = su.color; }
          else if (dv != null && Number.isFinite(dv) && sd.on) { pts.push({ time: tm, value: dv, color: sd.color }); lastC = sd.color; }
          else pts.push({ time: tm }); });
        const sr = addPlot(a.main, su.type, { color: lastC, width: su.width, ls: su.ls, lastValue: d.labels !== false, priceFormat: pf }); sr.setData(pts); a.lines.push(sr); return;
      }
      plotKeys(d, out).forEach((k, n) => {
        const arr = out[k]; if (!arr) return; const sty = { on: true, color: plotColor(d.type, k, n), width: 2, ls: ['pivots', 'daystats', 'cpr', 'orb'].includes(d.type) ? 2 : 0, type: 'line', ...(d.style?.[k] || {}) }; if (!sty.on) return;
        const pts = []; arr.forEach((v, i) => { const j = i + off; if (j >= 0 && j < data.candles.length) pts.push(v != null && Number.isFinite(v) ? { time: data.candles[j].t + IST, value: v } : { time: data.candles[j].t + IST }); });
        const sr = addPlot(a.main, sty.type, { color: sty.color, width: sty.width, ls: sty.ls, lastValue: d.labels !== false, priceFormat: pf }); sr.setData(pts); a.lines.push(sr);
      });
    });
    try {
      const SH = (x) => { const v = String(x).toLowerCase(); return v.includes('up') ? 'arrowUp' : v.includes('down') ? 'arrowDown' : v.includes('square') ? 'square' : 'circle'; };
      const mk = hideInd ? [] : (data.pineMarkers || []).map((m) => ({ time: m.time + IST, position: m.position === 'belowBar' ? 'belowBar' : m.position === 'inBar' ? 'inBar' : 'aboveBar', shape: SH(m.shape), color: /^(#|rgb)/i.test(m.color) ? m.color.replace(/(\d)\.00\)/, '$1)') : '#2563eb', text: m.text || '' })).sort((x, y) => x.time - y.time);
      a.candle.setMarkers(mk);
    } catch { /* markers are optional */ }
    if (!a.fitted || a.fitKey !== id + tf) { /* initial view: last ~120 bars */ { const n = cs.length; a.main.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 130), to: n + 6 }); } a.main.timeScale().applyOptions({ rightOffset: 6 }); a.fitted = true; a.fitKey = id + tf; } else if (vr) { try { a.main.timeScale().setVisibleRange(vr); } catch { /* ignore */ } }
  }, [data, inds, id, tf, ctype, hideInd]);
  // Pine overlay series: rebuilt only when the script result, the bars or the settings change (not on every candle refresh)
  const lastCandleT = data?.candles?.[data.candles.length - 1]?.t, firstCandleT = data?.candles?.[0]?.t, nBars = data?.candles?.length;
  useEffect(() => {
    const a = api.current; if (!data || !a.candle) return;
    (a.plines || []).forEach((l) => { try { a.main.removeSeries(l); } catch { /* gone */ } }); a.plines = [];
    shown.forEach((d) => {
      const out = data.indicators[d.id]; if (d.type !== 'pine' || !out || d.hidden || !isOv(d) || !visibleOnTf(d.vis, tf)) return;
      const pf = d.precision != null ? { type: 'price', precision: d.precision, minMove: Math.pow(10, -d.precision) } : undefined, cn = data.candles;
      buildPine(a.main, d, data.pine?.[d.id], { IST, labels: d.labels !== false, priceFormat: pf, cands: cn.map((c) => c.t + IST), t0: cn[0]?.t, tEnd: cn.length ? cn[cn.length - 1].t + IST : null, step: cn.length > 1 ? cn[cn.length - 1].t - cn[cn.length - 2].t : 0 }).forEach((x) => a.plines.push(x));
    });
  }, [data?.pine, pineKey, inds, id, tf, hideInd, nBars, firstCandleT, lastCandleT, !!data]); // eslint-disable-line
  // chart type, colours and options
  useEffect(() => {
    const a = api.current; if (!a.candle) return; const t = theme(ccfg, dark), hollow = ctype === 'hollow', hid = ['bars', 'line', 'area'].includes(ctype) || hideC, g = ccfg.grid !== false ? t.grid : NONE;
    a.candle.applyOptions({ upColor: hid || hollow ? NONE : t.up, downColor: hid ? NONE : t.down, borderVisible: hollow, borderUpColor: t.up, borderDownColor: t.down, wickUpColor: hid ? NONE : t.up, wickDownColor: hid ? NONE : t.down, lastValueVisible: ccfg.last !== false && !hideC, priceLineVisible: ccfg.last !== false && !hideC });
    a.barS.applyOptions({ visible: ctype === 'bars' && !hideC, upColor: t.up, downColor: t.down }); a.lineS.applyOptions({ visible: ctype === 'line' && !hideC, color: t.accent }); a.areaS.applyOptions({ visible: ctype === 'area' && !hideC, lineColor: t.accent, topColor: t.accent + '55', bottomColor: t.accent + '05' });
    a.vol.applyOptions({ visible: ccfg.vol !== false && !hideC });
    const o = { layout: { background: { color: t.bg }, textColor: t.text }, grid: { vertLines: { color: g }, horzLines: { color: g } }, rightPriceScale: { borderColor: t.line }, timeScale: { borderColor: t.line }, crosshair: { mode: ccfg.crosshair === 'magnet' ? CrosshairMode.Magnet : CrosshairMode.Normal } };
    a.main.applyOptions(o); for (const p of reg.current.values()) p.chart.applyOptions({ crosshair: o.crosshair });
    a.vc = { up: t.up + '55', down: t.down + '55' };
    if (a.vol && data) a.vol.setData(data.candles.map((c, k) => ({ time: c.t + IST, value: k === data.candles.length - 1 ? liveVol(c) : c.v, color: c.c >= c.o ? t.up + '55' : t.down + '55' })));
  }, [ctype, ccfg, dark, ready, hideC]); // eslint-disable-line react-hooks/exhaustive-deps
  // live tick into last candle
  const liveRef = useRef(null);
  // Live volume: the quote carries the day's cumulative traded volume (for an index, the sum of its stocks, kept live on the server).
  // Every tick adds the increase to the forming bar, so the volume bar grows with each trade instead of waiting for a candle refresh.
  const lvRef = useRef({ t: null, bar: 0, cum: null });
  const liveVol = (c) => { const L = lvRef.current; if (L.t !== c.t) { L.t = c.t; L.bar = c.v || 0; } else L.bar = Math.max(L.bar, c.v || 0); return L.bar; };
  useEffect(() => { lvRef.current = { t: null, bar: 0, cum: null }; }, [id, tf]);
  useEffect(() => { const l = data?.candles?.[data.candles.length - 1]; liveRef.current = l ? { t: l.t, o: l.o, h: l.h, l: l.l, c: l.c } : null; }, [data]);
  useEffect(() => {
    const a = api.current, lb = liveRef.current; if (!q || q.ltp == null || !lb || !a.candle) return;
    const step = tf >= 1440 ? 86400 : tf * 60, ts = q.ts || 0;
    if (ts && ts >= lb.t + step && tf < 1440) { const nt = Math.floor(ts / step) * step; liveRef.current = { t: nt, o: q.ltp, h: q.ltp, l: q.ltp, c: q.ltp }; }
    else if (!ts || ts >= lb.t) { lb.h = Math.max(lb.h, q.ltp); lb.l = Math.min(lb.l, q.ltp); lb.c = q.ltp; }
    else return;
    const b = liveRef.current, bar = { time: b.t + IST, open: b.o, high: b.h, low: b.l, close: b.c };
    if (a.vol && q.volume > 0) {
      const L = lvRef.current, lc = data?.candles?.[data.candles.length - 1]; if (lc && lc.t === b.t && L.t !== b.t) liveVol(lc);
      const d = L.cum == null ? 0 : q.volume - L.cum;
      if (L.t !== b.t) { L.t = b.t; L.bar = d > 0 ? d : 0; } else if (d > 0) L.bar += d;
      L.cum = q.volume;
      try { a.vol.update({ time: bar.time, value: L.bar, color: (b.c >= b.o ? a.vc?.up : a.vc?.down) || '#888888' }); } catch { /* time ordering during reload */ }
    }
    try { if (ctype !== 'heikin') a.candle.update(bar); a.barS.update(bar); a.lineS.update({ time: bar.time, value: bar.close }); a.areaS.update({ time: bar.time, value: bar.close }); } catch { /* time ordering during reload */ }
  }, [q, tf, ctype]);
  const label = data?.symbol || id;
  const snapshot = () => {
    try {
      const a = api.current, shot = a.main.takeScreenshot(), ov = kit.canvasRef.current;
      if (ov) shot.getContext('2d').drawImage(ov, 0, 0, shot.width, shot.height);
      shot.toBlob((b) => { const u = URL.createObjectURL(b), l = document.createElement('a'); l.href = u; l.download = `${label}-${tf}m-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '')}.png`; l.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); toast('Chart image saved'); });
    } catch { toast('Could not save the chart image in this browser.'); }
  };
  const lastBar = data?.candles?.[data.candles.length - 1];
  return (
    <div ref={rootRef} className="chart-root">
      <div className="page-head">
        <div className="row wrap gap-l"><div><h1>{label}</h1><div className="row" style={{ alignItems: 'baseline' }}><span className="num" style={{ fontFamily: 'var(--display)', fontSize: 26, fontWeight: 650 }}>{q ? num(q.ltp) : lastBar ? num(lastBar.c) : '-'}</span>{q && <span className={'num ' + tone(q.changePct)} style={{ fontWeight: 650 }}>{pct(q.changePct)}</span>}{q?.volume > 0 && <span className="faint num" style={{ fontSize: 13 }}>Vol {num(q.volume, 0)}</span>}</div></div></div>
        <div style={{ width: 'min(320px, 100%)' }}><Search small onPick={(it) => nav(`/chart/${encodeURIComponent(it.id)}`)} placeholder="Change instrument" /></div>
      </div>
      <section className={'panel flush chart-panel tv ctheme-' + (dark ? 'dark' : 'light')} ref={panelRef}>
        <div className="tv-top" role="toolbar" aria-label="Chart toolbar">
          <Seg value={tf} onChange={setTf} options={TFS} />
          <select className="select sm tv-type" value={ctype} onChange={(e) => setCtype(e.target.value)} aria-label="Chart type">{TYPES.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</select>
          <button className="btn sm soft" onClick={() => setSheet({})}><Icon n="plus" size={16} />Indicators</button>
          <span className="tv-vsep" />
          <button className="tv-ib" title="Undo (Ctrl+Z)" disabled={!hist.current.undo.length} onClick={hooks.current.undo}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 8H4V3M4 8a9 9 0 11-1 6" /></svg></button>
          <button className="tv-ib" title="Redo (Ctrl+Shift+Z)" disabled={!hist.current.redo.length} onClick={hooks.current.redo}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M15 8h5V3M20 8a9 9 0 10 1 6" /></svg></button>
          <span className="tv-vsep" />
          <Seg value={scaleMode} onChange={setScale} options={[{ v: 'auto', l: 'Auto' }, { v: 'log', l: 'Log' }, { v: 'pct', l: '%' }]} />
          <button className={'btn xs ' + (full ? '' : 'ghost')} aria-pressed={full} onClick={() => setFull(!full)} title="Load every candle Angel One has for this instrument and timeframe (first load can take a while, then it is cached)">All data</button>
          <button className="btn xs ghost" onClick={resetView} title="Fit the price scale, clear zoom and jump to the latest bar">Reset</button>
          <span className="grow" />
          {!label.includes('VIX') && <span className="tv-trade">
            <button className="btn sm up" onClick={() => setTicket({ inst: { id, symbol: label }, side: 'BUY' })}>Buy</button>
            <button className="btn sm down" onClick={() => setTicket({ inst: { id, symbol: label }, side: 'SELL' })}>Sell</button>
            <button className={'btn sm ' + (clickMode ? 'info' : 'ghost')} onClick={() => setClickMode((v) => !v)} title="Then click a price on the chart to place a limit order there">{clickMode ? 'Click chart...' : 'Order at price'}</button>
            <button className="btn sm ghost" onClick={() => setPicker(true)}>Options</button></span>}
          <span className="tv-vsep" />
          <button className={'tv-ib' + (objs ? ' on' : '')} title="Object tree: list, hide, lock and delete drawings" onClick={() => setObjs((v) => !v)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6h16M4 12h16M4 18h10" /></svg></button>
          <button className="tv-ib" title={dark ? 'Chart theme: dark. Click for a white chart' : 'Chart theme: white. Click for a dark chart'} aria-label="Switch chart theme" onClick={() => setCth(dark ? 'light' : 'dark')}>{dark ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg> : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>}</button>
          <button className="tv-ib" title="Chart settings" onClick={() => setCsheet(true)}><Ico n="gear" size={18} /></button>
          <button className="tv-ib" title="Save chart as an image" onClick={snapshot}><Ico n="camera" size={18} /></button>
          <button className="tv-ib" title="Full screen chart" onClick={goFull}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg></button>
        </div>
        {/* indicator legends now live inside the chart panes */}
        {error && !data && <div className="notice bad" style={{ margin: 12 }}>{error.message}</div>}
        {error && data && <div className="faint" style={{ margin: '6px 14px', fontSize: 12 }}>Showing the last loaded candles while the data source catches up.</div>}
        <div className={'tv-body' + (tbOpen ? '' : ' tb-closed')}>
          {tbOpen && <DrawToolbar kit={kit} hideInd={hideInd} setHideInd={setHideInd} />}
          <button className="tv-collapse" title={tbOpen ? 'Close drawing toolbar' : 'Open drawing toolbar'} aria-label={tbOpen ? 'Close drawing toolbar' : 'Open drawing toolbar'} onClick={toggleTb}>{tbOpen ? '‹' : '›'}</button>
          <div className="tv-stage" ref={stageRef}>
            <div ref={hostRef} className={'tv-host tool-' + (kit.s.tool === 'cursor' ? 'cursor' : 'draw')} style={{ position: 'relative' }}>
              <div className="chart-legend num" aria-live="off"><button className={'tv-ib sm' + (hideC ? ' on' : '')} style={{ pointerEvents: 'auto' }} title={hideC ? 'Show chart candles' : 'Hide chart candles'} aria-label={hideC ? 'Show chart candles' : 'Hide chart candles'} onClick={() => setHideC(!hideC)}><Ico n={hideC ? 'eyeoff' : 'eye'} size={15} /></button>{leg ? <><b>{label}</b><span>O {num(leg.o)}</span><span>H {num(leg.h)}</span><span>L {num(leg.l)}</span><span>C <b className={leg.c >= leg.o ? 'up' : 'down'}>{num(leg.c)}</b></span><span className={leg.c >= leg.o ? 'up' : 'down'}>{pct(((leg.c - leg.o) / (leg.o || 1)) * 100)}</span>{leg.v > 0 && <span>Vol {num(leg.v, 0)}</span>}</> : <><b>{label}</b>{data?.candles?.length ? <span className="faint">{data.volumeFrom ? `Volume: ${data.volumeFrom}${data.volumePending ? ` · loading older volume ${Math.round((data.volumeProgress || 0) * 100)}%` : data.volumeCoverFrom && data.candles[0] && data.volumeCoverFrom > data.candles[0].t + 86400 ? ' · from ' + new Date((data.volumeCoverFrom + 19800) * 1000).toISOString().slice(0, 10) : ''}` : data.volumePending ? 'Building index volume from its stocks...' : data.candles.some((c) => c.v > 0) ? '' : 'No volume reported for this instrument'}</span> : null}</>}</div>
              <div className="tv-ovl">{ovInds.map((d) => <LegendRow key={d.id} d={d} keys={plotKeys(d, data?.indicators?.[d.id])} valueAt={ovValue(d)} act={actFor(d)} />)}</div>
              <div ref={mainRef} style={{ width: '100%' }} />
              {!hideInd && shown.filter((i) => i.type === 'pine' && isOv(i) && data?.pine?.[i.id]).map((i) => <PineFills key={i.id} chart={ready?.main} series={ready?.candle} res={data.pine[i.id]} cand={data?.candles} hostRef={hostRef} />)}
              {!hideInd && <PineGfx chart={ready?.main} series={ready?.candle} gfx={data?.pineGfx} cand={data?.candles} hostRef={hostRef} />}
              <DrawOverlay kit={kit} />
            </div>
            {oscInds.map((d, n) => <OscPane key={d.id} d={d} data={data} t={th} dark={dark} height={paneH(d)} onSplit={(e) => split(n, e)} onReset={() => splitReset(n)} isLast={n === oscInds.length - 1} reg={reg} mainChart={ready?.main} keys={plotKeys(d, data?.indicators?.[d.id])} plot={{ visible: visibleOnTf(d.vis, tf) }} act={actFor(d)} canUp={n > 0} canDown={n < oscInds.length - 1} />)}
          </div>
          {objs && <ObjectsPanel kit={kit} onClose={() => setObjs(false)} />}
        </div>
      </section>
      <p className="help mt">Times are IST. Pick a tool on the left, then click the chart (or drag). Click a drawing to select it, drag its handles to adjust, double-click for full settings. Delete removes it, Esc cancels, Ctrl+Z undoes. Drawings are saved per instrument in this browser.</p>
      {csheet && <Sheet title="Chart settings" onClose={() => setCsheet(false)} foot={<button className="btn" onClick={() => setCsheet(false)}>Done</button>}>
        <div className="col gap-l">
          <div className="grid g2 keep"><Field label="Up candle colour"><input type="color" className="input" style={{ padding: 3 }} value={ccfg.up || theme({}, dark).up} onChange={(e) => setCcfg({ ...ccfg, up: e.target.value })} /></Field><Field label="Down candle colour"><input type="color" className="input" style={{ padding: 3 }} value={ccfg.down || theme({}, dark).down} onChange={(e) => setCcfg({ ...ccfg, down: e.target.value })} /></Field></div>
          <div className="col gap-s"><Check checked={ccfg.grid !== false} onChange={(v) => setCcfg({ ...ccfg, grid: v })}>Grid lines</Check><Check checked={ccfg.vol !== false} onChange={(v) => setCcfg({ ...ccfg, vol: v })}>Volume bars</Check><Check checked={ccfg.last !== false} onChange={(v) => setCcfg({ ...ccfg, last: v })}>Last price line and label</Check></div>
          <Field label="Chart theme" hint="Independent of the platform theme. Auto follows the platform."><Seg value={cth} onChange={setCth} options={[{ v: 'auto', l: 'Auto' }, { v: 'light', l: 'White' }, { v: 'dark', l: 'Dark' }]} /></Field>
          <Field label="Crosshair"><Seg value={ccfg.crosshair || 'normal'} onChange={(v) => setCcfg({ ...ccfg, crosshair: v })} options={[{ v: 'normal', l: 'Free' }, { v: 'magnet', l: 'Snap to candles' }]} /></Field>
          <button className="btn ghost" onClick={() => setCcfg({ up: '', down: '', grid: true, vol: true, crosshair: 'normal', last: true })}>Reset to defaults</button>
        </div></Sheet>}
      {setI?.type === 'pine' && <PineDlg d={setI} res={pineRes[setI.id]} onClose={() => setSet(null)} onSave={(d) => { setInds(inds.map((x) => (x.id === d.id ? d : x))); setSet(null); }} />}
      {setI && setI.type !== 'pine' && <IndicatorSettings value={setI} baseInterval={tf} plots={plotKeys(setI, data?.indicators?.[setI.id])} defaultColors={Object.fromEntries(plotKeys(setI, data?.indicators?.[setI.id]).map((k, n) => [k, plotColor(setI.type, k, n)]))} onClose={() => setSet(null)} onSave={(d) => { setInds(inds.map((x) => (x.id === d.id ? d : x))); setSet(null); }} />}
      {sheet && <IndicatorSheet value={sheet.id ? sheet : null} existing={inds} baseInterval={tf} allowTf={false} onAddScript={addScript} onOpenStrategy={(x) => nav('/tradingview?load=' + encodeURIComponent(x.id))} onNewScript={() => nav('/tradingview?tab=indicator')} onClose={() => setSheet(null)} onSave={(d) => { setInds(sheet.id ? inds.map((x) => (x.id === d.id ? d : x)) : [...inds, (() => { const df = getIndDefault(d.type); if (!df) return d; const { params: _p, ...rest } = df; return { ...d, ...rest }; })()]); setSheet(null); }} />}
      {picker && <OptionPicker start={/BANK/i.test(label) ? 'BANKNIFTY' : /SENSEX/i.test(label) ? 'SENSEX' : /FIN/i.test(label) ? 'FINNIFTY' : 'NIFTY'} onClose={() => setPicker(false)} onPick={(o) => { setPicker(false); setTicket({ inst: { id: o.id, symbol: o.symbol, lot: o.lot }, side: o.side }); }} />}
      {ticket && <OrderTicket inst={ticket.inst} side={ticket.side} type0={ticket.type} price0={ticket.price} onClose={() => setTicket(null)} onDone={() => setTicket(null)} />}
    </div>
  );
}
