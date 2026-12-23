import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { get, post } from '../lib/api.js';
import { INTERVAL_LABEL, useCatalog } from '../lib/catalog.js';
import { isoDate } from '../lib/fmt.js';
import Icon from '../components/Icon.jsx';
import Search from '../components/Search.jsx';
import { SaveScriptButton, SavedList } from '../components/SavedScripts.jsx';
import { useScripts } from '../lib/scripts.js';
import { Check, DateInput, Field, Loading, Notice, Num, Select, Seg, Spinner, useDebounced, useToast } from '../components/ui.jsx';

const PineIndicator = lazy(() => import('./PineIndicator.jsx'));

const range = () => { const to = new Date(), from = new Date(); from.setMonth(from.getMonth() - 6); return { from: isoDate(from), to: isoDate(to) }; };
const DEFAULT = { underlying: 'NIFTY', interval: 5, range: range(), lots: 1, mode: 'underlying', expiry: 'CURRENT_WEEK', strike: { type: 'ATM' }, slippagePoints: 0, processOrdersOnClose: false, chargesOn: true, iv: { mode: 'VIX', value: 14, skew: 0.8 }, map: { long: { action: 'BUY', optType: 'CE' }, short: { action: 'BUY', optType: 'PE' } }, inputs: {} };

function InputField({ i, value, onChange }) {
  const label = i.title || i.name, v = value ?? i.default;
  if (i.type === 'bool') return <Check checked={!!v} onChange={onChange}>{label}</Check>;
  if (i.options?.length) return <Field label={label}><Select value={String(v)} onChange={onChange} options={i.options.map((o) => ({ v: String(o), l: String(o) }))} /></Field>;
  if (i.type === 'int' || i.type === 'float') return <Field label={label}><Num value={v} onChange={(x) => onChange(x === '' ? i.default : Number(x))} min={i.min} max={i.max} step={i.step ?? (i.type === 'int' ? 1 : 0.1)} /></Field>;
  return <Field label={label}><input className="input" value={v ?? ''} onChange={(e) => onChange(e.target.value)} /></Field>;
}

function StrategyTab() {
  const nav = useNavigate(), toast = useToast(), cat = useCatalog();
  const [src, setSrc] = useState(''), [cfg, setCfg] = useState(DEFAULT), [name, setName] = useState(''), [meta, setMeta] = useState(null), [samples, setSamples] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [uname, setUname] = useState('Nifty 50');
  const taRef = useRef(null), dsrc = useDebounced(src, 600), [cur, setCur] = useState(null), [sp, setSp] = useSearchParams(), { list: saved } = useScripts();
  const openSaved = (s) => { setSrc(s.src); setName(s.name); setCur({ id: s.id, name: s.name }); setErr(''); setCfg((c) => ({ ...DEFAULT, ...c, ...(s.cfg || {}), range: s.cfg?.range || c.range })); };
  useEffect(() => { const id = sp.get('load'); if (!id || !saved) return; const s = saved.find((x) => x.id === id && x.kind === 'strategy'); if (s) openSaved(s); const n = new URLSearchParams(sp); n.delete('load'); setSp(n, { replace: true }); }, [saved, sp]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { get('/pine/samples').then(setSamples).catch(() => {}); try { const s = JSON.parse(sessionStorage.getItem('sd_pine_seed') || 'null'); if (s?.cfg) { sessionStorage.removeItem('sd_pine_seed'); const { source, ...rest } = s.cfg; setSrc(source || ''); setCfg({ ...DEFAULT, ...rest }); setName(s.name || ''); } } catch { /* ignore */ } }, []);
  useEffect(() => { if (!dsrc.trim()) { setMeta(null); return; } post('/pine/parse', { source: dsrc }).then(setMeta).catch(() => {}); }, [dsrc]);
  const set = (p) => setCfg((c) => ({ ...c, ...p }));
  const load = (s) => { setSrc(s.code); setName(s.name); setCfg((c) => ({ ...c, inputs: {} })); };
  const onFile = (e) => { const f = e.target.files?.[0]; if (!f) return; f.text().then((t) => { setSrc(t); setName(f.name.replace(/\.[^.]+$/, '')); }); e.target.value = ''; };
  const run = async () => {
    setBusy(true); setErr('');
    try { const r = await post('/pine/run', { name: name || meta?.title, config: { ...cfg, source: src } }); nav('/backtest/' + r.id); }
    catch (e) { setErr(e.message); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    setBusy(false);
  };
  const lineCount = src ? src.split('\n').length : 0;
  return (
    <div>
      <div className="page-head"><div><h1>TradingView strategy</h1><p className="sub">Paste a Pine Script strategy exactly as it is in TradingView. It runs on historical candles here, and every trade it takes is turned into the same report as your rule-based backtests.</p></div></div>
      {err && <div className="mb"><Notice kind="bad"><b>Could not run the script.</b> {err}</Notice></div>}
      <div className="grid split mb">
        <section className="panel">
          <div className="head"><h3>Pine Script</h3><div className="row gap-s wrap"><SaveScriptButton kind="strategy" current={cur} defaultName={name || meta?.title} disabled={!src.trim()} build={() => ({ src, cfg: { ...cfg, source: undefined } })} onSaved={(it) => setCur({ id: it.id, name: it.name })} /><label className="btn sm ghost" style={{ cursor: 'pointer' }}><Icon n="upload" size={14} />Open file<input type="file" accept=".pine,.txt" hidden onChange={onFile} /></label>{src && <button className="btn sm ghost" onClick={() => { setSrc(''); setMeta(null); }}>Clear</button>}</div></div>
          <textarea ref={taRef} className="input code" spellCheck={false} value={src} onChange={(e) => setSrc(e.target.value)} placeholder={'//@version=6\nstrategy("My strategy", overlay=true)\n// paste your script here'} aria-label="Pine Script source" style={{ width: '100%', minHeight: 420, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: 12.5, lineHeight: 1.55, resize: 'vertical', whiteSpace: 'pre', overflow: 'auto', padding: 12, height: 'auto' }} />
          <div className="row between wrap" style={{ marginTop: 8 }}><span className="help">{lineCount ? `${lineCount} lines` : 'Supports Pine v4, v5 and v6 strategies: ta.*, strategy.entry/exit/close, inputs, security calls and more.'}</span>
            {meta && !meta.errors?.length && <span className="pill up"><span className="dot" />Parsed: {meta.title} (v{meta.version || '?'})</span>}</div>
          {meta?.errors?.length > 0 && <div style={{ marginTop: 8 }}><Notice kind="bad">{meta.errors[0].message || String(meta.errors[0])}</Notice></div>}
          {meta && meta.kind && meta.kind !== 'strategy' && <div style={{ marginTop: 8 }}><Notice kind="warn">This looks like an indicator, not a strategy. Only scripts that call <code>strategy()</code> and place orders can be backtested.</Notice></div>}
          <div style={{ marginTop: 14 }}><div className="muted mb">Saved strategies</div><SavedList kind="strategy" activeId={cur?.id} onOpen={openSaved} empty="Nothing saved yet. Use Save above to keep a strategy." /></div>
          {!!samples.length && <div style={{ marginTop: 14 }}><div className="muted mb">No script handy? Try an example</div><div className="chips">{samples.map((s) => <button key={s.id} className="chip" title={s.description} onClick={() => load(s)}><Icon n="tv" size={13} /> {s.name}</button>)}</div></div>}
        </section>

        <div className="col" style={{ gap: 14 }}>
          <section className="panel"><div className="head"><h3>Market and period</h3></div>
            <Field label="Underlying" className="mb"><Search mode="underlying" small placeholder={uname} onPick={(it) => { set({ underlying: it.key }); setUname(it.name); }} /></Field>
            <div className="grid g2 mb"><Field label="Candle interval"><Select value={cfg.interval} onChange={(v) => set({ interval: Number(v) })} options={(cat?.intervals || [1, 3, 5, 15, 30, 60]).map((i) => ({ v: i, l: INTERVAL_LABEL[i] }))} /></Field>
              <Field label="Lots"><Num value={cfg.lots} onChange={(v) => set({ lots: v })} min={1} /></Field></div>
            <div className="grid g2"><Field label="From"><DateInput value={cfg.range.from} onChange={(v) => set({ range: { ...cfg.range, from: v } })} /></Field><Field label="To"><DateInput value={cfg.range.to} onChange={(v) => set({ range: { ...cfg.range, to: v } })} /></Field></div>
          </section>

          <section className="panel"><div className="head"><h3>How to trade the signals</h3></div>
            <Seg full value={cfg.mode} onChange={(v) => set({ mode: v })} options={[{ v: 'underlying', l: 'On the index or stock' }, { v: 'options', l: 'As option trades' }]} />
            {cfg.mode === 'underlying' ? <p className="help" style={{ marginTop: 8 }}>Profit is points moved times lot size times lots, like trading the future. Fast, and closest to what TradingView itself shows.</p> : <>
              <p className="help" style={{ margin: '8px 0' }}>Each long or short signal opens an option position instead. Premiums are modelled, so treat results as an estimate.</p>
              <div className="grid g2 mb"><Field label="Long signal"><Select value={cfg.map.long.action + ':' + (cfg.map.long.optType || '')} onChange={(v) => { const [a, o] = v.split(':'); set({ map: { ...cfg.map, long: { action: a, optType: o || 'CE' } } }); }} options={[{ v: 'BUY:CE', l: 'Buy call' }, { v: 'SELL:PE', l: 'Sell put' }, { v: 'SKIP:', l: 'Ignore' }]} /></Field>
                <Field label="Short signal"><Select value={cfg.map.short.action + ':' + (cfg.map.short.optType || '')} onChange={(v) => { const [a, o] = v.split(':'); set({ map: { ...cfg.map, short: { action: a, optType: o || 'PE' } } }); }} options={[{ v: 'BUY:PE', l: 'Buy put' }, { v: 'SELL:CE', l: 'Sell call' }, { v: 'SKIP:', l: 'Ignore' }]} /></Field></div>
              <div className="grid g2"><Field label="Expiry"><Select value={cfg.expiry} onChange={(v) => set({ expiry: v })} options={(cat?.expiryKinds || [{ v: 'CURRENT_WEEK', l: 'Current week' }]).map((k) => ({ v: k.v, l: k.l }))} /></Field>
                <Field label="Strike"><Select value={cfg.strike.type + (cfg.strike.steps || '')} onChange={(v) => set({ strike: v === 'ATM' ? { type: 'ATM' } : { type: 'ITM', steps: Number(v.slice(3)) } })} options={[{ v: 'ATM', l: 'At the money' }, { v: 'ITM1', l: '1 step in the money' }, { v: 'ITM2', l: '2 steps in the money' }]} /></Field></div></>}
          </section>

          <section className="panel"><div className="head"><h3>Costs</h3></div>
            <div className="grid g2 mb"><Field label="Slippage (points)"><Num value={cfg.slippagePoints} onChange={(v) => set({ slippagePoints: v })} min={0} step={0.05} /></Field></div>
            <div className="col" style={{ gap: 8 }}><Check checked={cfg.chargesOn} onChange={(v) => set({ chargesOn: v })}>Include brokerage, STT and other charges</Check><Check checked={cfg.processOrdersOnClose} onChange={(v) => set({ processOrdersOnClose: v })}>Fill orders at the bar close (process_orders_on_close)</Check></div></section>
        </div>
      </div>

      {!!meta?.inputs?.length && <section className="panel mb"><div className="head"><h3>Script inputs</h3><button className="btn ghost sm" onClick={() => set({ inputs: {} })}>Reset to defaults</button></div>
        <p className="help mb">These were read from your script. Change them here to test other settings without editing the code.</p>
        <div className="grid g3">{meta.inputs.filter((i) => i.type !== 'source' || true).map((i) => <InputField key={i.name} i={i} value={cfg.inputs[i.name]} onChange={(v) => set({ inputs: { ...cfg.inputs, [i.name]: v } })} />)}</div></section>}

      <div className="fixed-bar">
        <input className="input" style={{ maxWidth: 320 }} placeholder="Name this run (optional)" aria-label="Run name" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn up" style={{ minWidth: 160 }} onClick={run} disabled={busy || !src.trim()}>{busy ? <><Spinner /> Running</> : <><Icon n="play" size={16} />Run backtest</>}</button>
      </div>
    </div>
  );
}

export default function TradingView() {
  const [sp, setSp] = useSearchParams(), tab = sp.get('tab') === 'indicator' ? 'indicator' : 'strategy';
  return (
    <div>
      <div className="mb"><Seg value={tab} onChange={(v) => setSp(v === 'indicator' ? { tab: 'indicator' } : {})} options={[{ v: 'strategy', l: 'Strategy (backtest)' }, { v: 'indicator', l: 'Indicator (chart)' }]} /></div>
      {tab === 'strategy' ? <StrategyTab /> : <Suspense fallback={<Loading />}><PineIndicator /></Suspense>}
    </div>
  );
}
