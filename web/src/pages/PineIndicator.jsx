import { useEffect, useMemo, useRef, useState } from 'react';
import { createChart, CrosshairMode } from 'lightweight-charts';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { SaveScriptButton, SavedList } from '../components/SavedScripts.jsx';
import { useScripts } from '../lib/scripts.js';
import { get, post } from '../lib/api.js';
import Icon from '../components/Icon.jsx';
import PineSettings, { plotDefault } from '../components/PineSettings.jsx';
import { buildPine, toMarkers } from '../lib/pineSeries.js';
import PineFills from '../components/PineFills.jsx';
import PineGfx from '../components/PineGfx.jsx';
import { visibleOnTf } from '../components/tvkit.jsx';
import { Ico } from '../components/drawings.jsx';
import Search from '../components/Search.jsx';
import { Check, Empty, Field, Notice, Num, Select, Seg, Spinner, useDebounced, useLocal } from '../components/ui.jsx';

const IST = 19800;
const TFS = [{ v: 1, l: '1m' }, { v: 3, l: '3m' }, { v: 5, l: '5m' }, { v: 15, l: '15m' }, { v: 30, l: '30m' }, { v: 60, l: '1h' }, { v: 120, l: '2h' }, { v: 240, l: '4h' }, { v: 1440, l: '1D' }];
const FALLBACK = ['#2563eb', '#f59e0b', '#7c3aed', '#0d9488', '#db2777', '#65a30d'];
const PAL = { light: { bg: '#ffffff', text: '#424a5a', grid: '#e6e9ef', up: '#0a9a68', down: '#d6354a', line: '#d5d9e2' }, dark: { bg: '#151a22', text: '#b0b8c6', grid: '#202833', up: '#25cf96', down: '#ff6272', line: '#2b3441' } };
const css = (dark) => PAL[dark ? 'dark' : 'light'];
const platformDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
const SHAPES = (sh) => { const x = String(sh).toLowerCase(); return x.includes('up') ? 'arrowUp' : x.includes('down') ? 'arrowDown' : x.includes('square') ? 'square' : 'circle'; };
const col = (c, i) => (typeof c === 'string' && /^(#|rgb)/i.test(c) ? c.replace(/(\d)\.00\)/, '$1)') : FALLBACK[i % FALLBACK.length]);
const PANE_NOISE = ['script is an indicator, not a strategy'];

function IndicatorChart({ data, styles = {}, opts: po = {}, show = true, tf = 5, dark = false }) {
  const pf = po.precision != null && po.precision !== 'default' ? { type: 'price', precision: Number(po.precision), minMove: Math.pow(10, -Number(po.precision)) } : undefined;
  const mainRef = useRef(null), subRef = useRef(null), hostRef = useRef(null), apiRef = useRef({});
  const [ready, setReady] = useState(null);
  const sub = useMemo(() => data.plots.filter((p) => p.pane === 'separate'), [data]);
  const ovp = useMemo(() => data.plots.filter((p) => p.pane !== 'separate'), [data]);
  const mainRes = useMemo(() => ({ ...data, plots: ovp, hlines: ovp.length || !sub.length ? data.hlines : [] }), [data, ovp, sub]);
  const subRes = useMemo(() => ({ ...data, plots: sub, hlines: ovp.length ? [] : data.hlines }), [data, ovp, sub]);
  useEffect(() => {
    const t = css(dark), opts = (h) => ({ height: h, localization: { locale: 'en-IN' }, layout: { background: { color: t.bg }, textColor: t.text, fontFamily: 'Inter Variable, system-ui', attributionLogo: false }, grid: { vertLines: { color: t.grid }, horzLines: { color: t.grid } }, rightPriceScale: { borderColor: t.line, minimumWidth: 72 }, timeScale: { borderColor: t.line, timeVisible: true, secondsVisible: false, rightOffset: 8 }, crosshair: { mode: CrosshairMode.Normal } });
    const main = createChart(mainRef.current, { ...opts(sub.length ? 400 : 460), width: mainRef.current.clientWidth });
    if (sub.length) main.applyOptions({ timeScale: { visible: false } });
    const candle = main.addCandlestickSeries({ upColor: t.up, downColor: t.down, borderVisible: false, wickUpColor: t.up, wickDownColor: t.down });
    const bc = new Map(); (data.barcolors || []).forEach((o) => o.data.forEach((b) => bc.set(b.time, b.color)));
    candle.setData(data.candles.map((c) => { const k = show ? bc.get(c.t) : null; return { time: c.t + IST, open: c.o, high: c.h, low: c.l, close: c.c, ...(k ? { color: k, wickColor: k, borderColor: k } : {}) }; }));
    const step = data.candles.length > 1 ? data.candles[data.candles.length - 1].t - data.candles[data.candles.length - 2].t : 0, t0 = data.candles[0]?.t;
    const user = show ? styles : Object.fromEntries(data.plots.map((p) => [p.title, { on: false }]));
    const o = { IST, labels: po.labels !== false, priceFormat: pf, t0, step, cands: data.candles.map((c) => c.t + IST), tEnd: data.candles.length ? data.candles[data.candles.length - 1].t + IST : null };
    const mainSer = show ? buildPine(main, { style: user }, mainRes, o) : [];
    const paneOnly = sub.length > 0 && !ovp.length, mk = toMarkers(data.markers, IST);
    candle.setMarkers(show && po.shapes !== false && !paneOnly ? mk : []);
    main.timeScale().fitContent();
    let subChart = null, subSeries = null;
    if (subRef.current && sub.length) {
      subChart = createChart(subRef.current, { ...opts(220), width: subRef.current.clientWidth });
      const ss = show ? buildPine(subChart, { style: user }, subRes, { ...o, times: data.candles.map((c) => c.t + IST) }) : [];
      subSeries = ss[1] || ss[0] || null;
      if (paneOnly && show && po.shapes !== false && subSeries) { try { subSeries.setMarkers(mk); } catch { /* ignore */ } }
      subChart.timeScale().fitContent();
      const same = (a, b) => a && b && Math.abs(a.from - b.from) < 1e-6 && Math.abs(a.to - b.to) < 1e-6;
      const follow = (dst) => (r) => { if (r && !same(dst.timeScale().getVisibleLogicalRange(), r)) dst.timeScale().setVisibleLogicalRange(r); };
      main.timeScale().subscribeVisibleLogicalRangeChange(follow(subChart));
      subChart.timeScale().subscribeVisibleLogicalRangeChange(follow(main));
      let xh = false;
      main.subscribeCrosshairMove((pt) => { if (xh || !subSeries) return; xh = true; try { if (pt?.time) subChart.setCrosshairPosition(NaN, pt.time, subSeries); else subChart.clearCrosshairPosition(); } catch { /* pane has no data yet */ } finally { xh = false; } });
    }
    apiRef.current = { main, subChart, subSeries };
    setReady({ main, candle, subChart, subSeries });
    const ro = new ResizeObserver(() => { main.applyOptions({ width: mainRef.current.clientWidth }); if (subChart && subRef.current) subChart.applyOptions({ width: subRef.current.clientWidth }); }); ro.observe(mainRef.current);
    return () => { ro.disconnect(); setReady(null); main.remove(); subChart?.remove(); };
  }, [data, sub, styles, po, show, mainRes, subRes, dark]);
  return (
    <div>
      <div ref={hostRef} style={{ position: 'relative', width: '100%' }}>
        <div ref={mainRef} style={{ width: '100%' }} />
        {show && ready && <PineFills chart={ready.main} series={ready.candle} res={mainRes} cand={data.candles} hostRef={hostRef} />}
        {show && ready && (ovp.length > 0 || !sub.length) && <PineGfx chart={ready.main} series={ready.candle} gfx={data.graphics} cand={data.candles} hostRef={hostRef} />}
      </div>
      {sub.length > 0 && <div style={{ position: 'relative', width: '100%', borderTop: '1px solid var(--line)' }}>
        <div ref={subRef} style={{ width: '100%' }} />
        {show && ready?.subSeries && <PineFills chart={ready.subChart} series={ready.subSeries} res={subRes} cand={data.candles} hostRef={subRef} />}
        {show && ready?.subSeries && !ovp.length && <PineGfx chart={ready.subChart} series={ready.subSeries} gfx={data.graphics} cand={data.candles} hostRef={subRef} />}
      </div>}
    </div>
  );
}

export default function PineIndicator() {
  const [src, setSrc] = useLocal('sd_pine_ind_src', ''), [inst, setInst] = useLocal('sd_pine_ind_inst', { id: 'NSE:99926000', name: 'Nifty 50' }), [tf, setTf] = useLocal('sd_pine_ind_tf', 5), [count, setCount] = useLocal('sd_pine_ind_count', 500);
  const [styles, setStyles] = useState({}), [vis, setVis] = useState({}), [popts, setPopts] = useState({ precision: 'default', labels: true, status: true, statusInputs: false, shapes: true, hidden: false }), [dlg, setDlg] = useState(false);
  const [inputs, setInputs] = useState({}), [meta, setMeta] = useState(null), [samples, setSamples] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [data, setData] = useState(null);
  const dsrc = useDebounced(src, 600), nav = useNavigate(), [cur, setCur] = useState(null), [sp, setSp] = useSearchParams(), { list: saved } = useScripts();
  const [cth, setCth] = useLocal('sd_chart_theme', 'auto'), [pd, setPd] = useState(platformDark());
  useEffect(() => { const mo = new MutationObserver(() => setPd(platformDark())); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); return () => mo.disconnect(); }, []);
  const dark = cth === 'auto' ? pd : cth === 'dark';
  // "Add to chart": run once to learn the plots, store it as a chart indicator and open the main Charts page
  const toChart = async () => {
    setBusy(true); setErr('');
    try {
      const r = await post('/pine/indicator', { source: src, id: inst.id, interval: tf, count: 300, inputs });
      const plots = r.plots || [], ov = plots.length ? plots.every((p) => p.pane !== 'separate') : true;
      const style = {}; Object.entries(styles || {}).forEach(([k, v]) => { style[k] = v; }); // only what you changed; everything else keeps the script's own look
      let cur = []; try { cur = JSON.parse(localStorage.getItem('sd_chart_inds') || '[]'); } catch { cur = []; }
      const nid = 'pine' + Date.now().toString(36);
      cur = [...cur, { id: nid, type: 'pine', name: r.meta?.title || meta?.title || 'Pine indicator', src, inputs, pane: ov ? 'overlay' : 'separate', plots: plots.map((p) => ({ title: p.title })), style, vis }];
      localStorage.setItem('sd_chart_inds', JSON.stringify(cur)); localStorage.setItem('sd_chart_tf', JSON.stringify(tf));
      nav('/chart/' + encodeURIComponent(inst.id));
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  useEffect(() => { get('/pine/indicator-samples').then(setSamples).catch(() => {}); }, []);
  useEffect(() => { if (!dsrc.trim()) { setMeta(null); return; } post('/pine/parse', { source: dsrc }).then(setMeta).catch(() => {}); }, [dsrc]);
  const run = async (override) => {
    setBusy(true); setErr('');
    try { setData(await post('/pine/indicator', { source: src, id: inst.id, interval: tf, count, inputs: override ?? inputs })); }
    catch (e) { setErr(e.message); setData(null); }
    setBusy(false);
  };
  const apply = (st) => { setInputs(st.inputs); setStyles(st.styles); setVis(st.vis); setPopts(st.opts); setDlg(false); if (data) run(st.inputs); };
  const onFile = (e) => { const f = e.target.files?.[0]; if (!f) return; f.text().then((t) => { setSrc(t); setInputs({}); setData(null); setErr(''); }); e.target.value = ''; };
  const load = (s) => { setSrc(s.code); setInputs({}); setData(null); setErr(''); setCur(null); };
  const openSaved = (s) => { setSrc(s.src); setInputs(s.inputs || {}); setStyles(s.style || {}); setVis(s.vis || {}); setData(null); setErr(''); setCur({ id: s.id, name: s.name }); };
  useEffect(() => { const id = sp.get('load'); if (!id || !saved) return; const s = saved.find((x) => x.id === id && x.kind === 'indicator'); if (s) openSaved(s); const n = new URLSearchParams(sp); n.delete('load'); setSp(n, { replace: true }); }, [saved, sp]); // eslint-disable-line react-hooks/exhaustive-deps
  const warnings = (data?.warnings || []).filter((w) => !PANE_NOISE.some((n) => w.includes(n)));
  const isStrategy = meta?.kind === 'strategy';
  return (
    <div>
      <div className="page-head"><div><h1>TradingView indicator</h1><p className="sub">Paste a Pine Script indicator and see it drawn on a price chart of any index or stock, with its inputs editable on the side.</p></div></div>
      {err && <div className="mb"><Notice kind="bad"><b>Could not run the script.</b> {err}</Notice></div>}
      <div className="grid split mb">
        <section className="panel">
          <div className="head"><h3>Pine Script</h3><div className="row gap-s wrap"><SaveScriptButton kind="indicator" current={cur} defaultName={meta?.title} disabled={!src.trim()} build={() => ({ src, inputs, style: styles, vis })} onSaved={(it) => setCur({ id: it.id, name: it.name })} /><label className="btn sm ghost" style={{ cursor: 'pointer' }}><Icon n="upload" size={14} />Open file<input type="file" accept=".pine,.txt" hidden onChange={onFile} /></label>{src && <button className="btn sm ghost" onClick={() => { setSrc(''); setMeta(null); setData(null); }}>Clear</button>}</div></div>
          <textarea className="input code" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} placeholder={'//@version=6\nindicator("My indicator", overlay=true)\n// paste your script here'} aria-label="Pine Script indicator source" style={{ width: '100%', minHeight: 360, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 12.5, lineHeight: 1.55, resize: 'vertical', whiteSpace: 'pre', overflow: 'auto', padding: 12, height: 'auto' }} />
          <div className="row between wrap" style={{ marginTop: 8 }}><span className="help">{src ? `${src.split('\n').length} lines` : 'Supports Pine v4, v5 and v6: ta.*, plot, plotshape, plotchar, inputs, request.security.'}</span>{meta && !meta.errors?.length && <span className="pill up"><span className="dot" />{meta.title} (v{meta.version || '?'})</span>}</div>
          {meta?.errors?.length > 0 && <div style={{ marginTop: 8 }}><Notice kind="bad">{meta.errors[0].message || String(meta.errors[0])}</Notice></div>}
          {isStrategy && <div style={{ marginTop: 8 }}><Notice kind="warn">This is a strategy. It will be drawn here without its trades; use the Strategy tab to backtest it.</Notice></div>}
          <div style={{ marginTop: 14 }}><div className="muted mb">Saved indicators</div><SavedList kind="indicator" activeId={cur?.id} onOpen={openSaved} empty="Nothing saved yet. Use Save above to keep an indicator; it will then show in the Indicators menu on the Charts page." /></div>
          {!!samples.length && <div style={{ marginTop: 14 }}><div className="muted mb">No script handy? Try an example</div><div className="chips">{samples.map((s) => <button key={s.id} className="chip" title={s.description} onClick={() => load(s)}><Icon n="tv" size={13} /> {s.name}</button>)}</div></div>}
        </section>
        <div className="col" style={{ gap: 14 }}>
          <section className="panel"><div className="head"><h3>Chart</h3></div>
            <Field label="Instrument" className="mb"><Search small placeholder={inst.name} onPick={(it) => setInst({ id: it.id, name: it.symbol || it.name })} /></Field>
            <div className="mb"><div className="muted mb">Candle interval</div><Seg full value={tf} onChange={setTf} options={TFS} /></div>
            <Field label="Number of candles"><Select value={count} onChange={(v) => setCount(v === 'all' ? 'all' : Number(v))} options={[200, 500, 1000, 2000, 5000, 'all'].map((n) => ({ v: n, l: n === 'all' ? 'All (full Angel One history)' : String(n) }))} /></Field>
          </section>
          {!!meta && !meta.errors?.length && <section className="panel">
            <div className="head"><h3>Indicator settings</h3><button className="btn sm" onClick={() => setDlg(true)}><Ico n="gear" size={15} /> Settings</button></div>
            <p className="help" style={{ margin: 0 }}>{meta.inputs?.length ? `${meta.inputs.length} inputs` : 'No inputs'}. Inputs, colours and line styles, and the timeframes it shows on, are set in a TradingView-style dialog. Changes are applied when you press Ok.</p>
          </section>}
          <button className="btn amber block" onClick={toChart} disabled={busy || !src.trim()}>{busy ? <><Spinner /> Adding</> : <><Icon n="play" size={16} />Add to chart</>}</button>
          <button className="btn block" onClick={() => run()} disabled={busy || !src.trim()}>{data ? 'Redraw preview here' : 'Preview here'}</button>
        </div>
      </div>
      {dlg && <PineSettings title={meta?.title || 'Indicator'} meta={meta} resolved={data?.inputValues} data={data} state={{ inputs, styles, vis, opts: popts }} onApply={apply} onClose={() => setDlg(false)} />}
      {data ? <section className="panel flush">
        <div className="head" style={{ padding: '14px 16px 0' }}><h3>{data.meta?.title || 'Indicator'} <span className="faint">on {inst.name}, {TFS.find((t) => t.v === data.interval)?.l}</span></h3><div className="row gap-s wrap"><button className="btn xs ghost" onClick={() => setCth(dark ? 'light' : 'dark')} title="Switch the chart between a white and a dark theme (independent of the platform theme)" aria-label="Switch chart theme">{dark ? 'White chart' : 'Dark chart'}</button><button className="btn xs ghost" onClick={() => setPopts({ ...popts, hidden: !popts.hidden })} aria-label={popts.hidden ? 'Show' : 'Hide'}>{popts.hidden ? 'Show' : 'Hide'}</button><button className="btn xs ghost" onClick={() => setDlg(true)} aria-label="Settings"><Ico n="gear" size={14} /></button>{data.plots.filter((p) => !p.hidden).map((p, i) => <span key={i} className="tag"><b style={{ color: col(p.color, i) }}>●</b> {p.title}</span>)}{data.markers.length > 0 && <span className="tag">{data.markers.length} markers</span>}</div></div>
        <div className={'ctheme-' + (dark ? 'dark' : 'light')}><IndicatorChart data={data} styles={styles} opts={popts} show={!popts.hidden && visibleOnTf(vis, tf)} tf={tf} dark={dark} /></div>
        {(warnings.length > 0 || data.unsupported?.length > 0) && <div style={{ padding: 14 }}><Notice kind="warn">{[...warnings.slice(0, 4), ...(data.unsupported?.length ? ['Not supported and skipped: ' + data.unsupported.slice(0, 8).join(', ')] : [])].join(' · ')}</Notice></div>}
      </section> : !busy && <Empty title="Nothing drawn yet">Paste or pick a script, choose the instrument and press "Add to chart".</Empty>}
    </div>
  );
}
