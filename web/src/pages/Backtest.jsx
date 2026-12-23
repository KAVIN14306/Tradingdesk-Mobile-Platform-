import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get, post } from '../lib/api.js';
import { cleanDef, hydrateDef, LEG_TEMPLATES, addCaseTo, newCase, newDef, newLeg } from '../lib/defaults.js';
import { INTERVAL_LABEL, useCatalog } from '../lib/catalog.js';
import Icon from '../components/Icon.jsx';
import IndicatorSheet from '../components/IndicatorSheet.jsx';
import RuleSheet from '../components/RuleBuilder.jsx';
import Search from '../components/Search.jsx';
import { durationText } from '../lib/fmt.js';
import { Check, DateInput, Field, Notice, Num, Select, Seg, Sheet, Spinner, Switch, useToast, usePoll } from '../components/ui.jsx';

const OPS = { gt: 'is above', lt: 'is below', gte: 'is at or above', lte: 'is at or below', eq: 'equals', neq: 'is not', crosses_above: 'crosses above', crosses_below: 'crosses below' };
const opText = (o, inds) => {
  if (!o) return '?'; const m = (s) => (o.mult && Number(o.mult) !== 1 ? `${s} x ${o.mult}` : s) + (o.add ? ` ${o.add > 0 ? '+' : '-'} ${Math.abs(o.add)}` : '') + (o.ago ? ` (${o.ago} bars ago)` : '');
  if (o.type === 'number') return String(o.value); if (o.type === 'price') return m(o.field);
  if (o.type === 'indicator') { const d = inds.find((x) => x.id === o.id); return m(`${d?.name || '?'}${o.output && o.output !== 'value' ? ' ' + o.output : ''}`); }
  if (o.type === 'clock') return 'time now'; if (o.type === 'time') return o.value; return 'weekday';
};
export const describeGroup = (g, inds) => (!g?.conditions?.length ? '' : g.conditions.map((c) => (c.conditions ? `(${describeGroup(c, inds)})` : `${opText(c.left, inds)} ${OPS[c.op]} ${opText(c.right, inds)}`)).join(` ${g.logic === 'OR' ? 'or' : 'and'} `));

const STRIKES = [{ v: 'ATM', l: 'ATM' }, { v: 'ITM', l: 'ITM by steps' }, { v: 'OTM', l: 'OTM by steps' }, { v: 'PCT_OTM', l: '% out of the money' }, { v: 'PCT_SPOT_PREMIUM', l: 'Premium = % of underlying' }, { v: 'PREMIUM_NEAREST', l: 'Premium closest to' }, { v: 'PREMIUM_GTE', l: 'Premium at least' }, { v: 'PREMIUM_LTE', l: 'Premium at most' }, { v: 'DELTA', l: 'Delta closest to' }, { v: 'FIXED', l: 'Fixed strike' }];
const hasSteps = (t) => t === 'ITM' || t === 'OTM'; const hasValue = (t) => ['PCT_OTM', 'PCT_SPOT_PREMIUM', 'PREMIUM_NEAREST', 'PREMIUM_GTE', 'PREMIUM_LTE', 'DELTA', 'FIXED'].includes(t);
const SL_UNIT = [{ v: 'PCT', l: '% of premium' }, { v: 'PTS', l: 'Premium points' }, { v: 'RS', l: '₹ amount' }, { v: 'ATRP', l: 'ATR on premium (x ATR)' }, { v: 'UPCT', l: '% of underlying' }, { v: 'UPTS', l: 'Underlying points' }, { v: 'ATR', l: 'ATR on underlying (x ATR)' }];
const TRAIL_UNIT = [{ v: 'PCT', l: '% of premium' }, { v: 'PTS', l: 'Premium points' }, { v: 'UPCT', l: '% of underlying' }, { v: 'UPTS', l: 'Underlying points' }];
const isAtr = (t) => t === 'ATR' || t === 'ATRP';
const slHint = (t) => ({ PCT: 'Stop at this % of the option price below the entry price.', PTS: 'Stop this many option-premium points from the entry price.', RS: 'Stop when the leg loses this many rupees.', ATRP: 'Stop = entry premium minus N x ATR of the option premium (re-measured on every candle).', UPCT: 'Stop when the underlying moves this % against the leg from its entry price.', UPTS: 'Stop when the underlying moves this many points against the leg from its entry price.', ATR: '' }[t] || '');
const tpHint = (t) => ({ UPCT: 'Book profit when the underlying moves this % in favour of the leg.', UPTS: 'Book profit when the underlying moves this many points in favour of the leg.' }[t] || '');
const trailHint = (u) => ({ PTS: 'Premium points. Every X points the option gains, the stop moves Y points closer to profit.', PCT: 'Every X% the option gains, the stop moves Y% closer to profit.', UPCT: 'Every X% the underlying moves in favour, the stop moves Y% (of the underlying) closer to profit. Needs an underlying stop loss.', UPTS: 'Every X underlying points in favour, the stop moves Y points closer to profit. Example: Nifty up 50, stop up 30. Needs an underlying stop loss.' }[u] || '');
const TFS = [1, 3, 5, 10, 15, 30, 60].map((m) => ({ v: m, l: m + ' min' }));
const UNIT = [{ v: 'PCT', l: '% of premium' }, { v: 'PTS', l: 'Premium points' }, { v: 'RS', l: '₹ amount' }, { v: 'UPCT', l: '% of underlying move' }, { v: 'UPTS', l: 'Underlying points' }];

function LegCard({ l, onChange, onRemove, features, expiryKinds, isFut }) {
  const set = (p) => onChange({ ...l, ...p }), st = l.strike || { type: 'ATM' };
  const buy = l.action === 'BUY', opt = l.segment === 'OPTION';
  return (
    <div className="card-leg">
      <div className="row between wrap" style={{ marginBottom: 10 }}>
        <div className="row wrap gap-s">
          <button className={'side-btn ' + l.action} onClick={() => set({ action: buy ? 'SELL' : 'BUY' })} aria-label="Toggle buy or sell">{buy ? 'Buy' : 'Sell'}</button>
          <Select className="sm" style={{ width: 118 }} value={l.segment} onChange={(v) => set({ segment: v })} options={[{ v: 'OPTION', l: 'Option' }, { v: 'FUTURE', l: 'Future' }, { v: 'SPOT', l: 'Spot' }]} aria-label="Segment" />
          {opt && <Seg value={l.optType} onChange={(v) => set({ optType: v })} options={['CE', 'PE']} />}
          <label className="row gap-s muted">Lots<Num className="sm" style={{ width: 62 }} value={l.lots} onChange={(v) => set({ lots: v })} min={1} /></label>
        </div>
        <button className="btn ghost xs icon" onClick={onRemove} aria-label="Remove leg"><Icon n="trash" size={14} /></button>
      </div>
      <div className="grid g3" style={{ gap: 10 }}>
        {l.segment !== 'SPOT' && <Field label="Expiry"><Select className="sm" value={l.expiry} onChange={(v) => set({ expiry: v })} options={l.segment === 'FUTURE' ? [{ v: 'CURRENT_MONTH', l: 'Current month' }, { v: 'NEXT_MONTH', l: 'Next month' }] : expiryKinds} /></Field>}
        {opt && <Field label="Strike"><Select className="sm" value={st.type} onChange={(v) => set({ strike: { ...st, type: v, ...(v === 'PCT_SPOT_PREMIUM' ? { value: 1 } : {}) } })} options={STRIKES} /></Field>}
        {opt && hasSteps(st.type) && <Field label="Steps from ATM"><Num className="sm" value={st.steps ?? 1} onChange={(v) => set({ strike: { ...st, steps: v } })} min={1} max={60} /></Field>}
        {opt && hasValue(st.type) && <Field label={st.type === 'FIXED' ? 'Strike price' : st.type === 'DELTA' ? 'Delta (0 to 1)' : st.type === 'PCT_OTM' ? 'Percent' : st.type === 'PCT_SPOT_PREMIUM' ? 'Premium as % of underlying' : 'Premium (₹)'}><Num className="sm" value={st.value ?? ''} onChange={(v) => set({ strike: { ...st, value: v } })} /></Field>}
      </div>
      {opt && st.type === 'PCT_SPOT_PREMIUM' && <p className="faint" style={{ fontSize: 12.5, margin: '8px 0 0' }}>The premium to look for is this % of the underlying price, for example 1% of Nifty at 25,000 is ₹250. Every strike (ITM, ATM or OTM) is compared and the one with the premium nearest to that value is picked. Change the % any time.</p>}
      <div className="leg-risk" style={{ marginTop: 10 }}>
        <Field label="Stop loss on this leg"><div className="row gap-s wrap"><Select className="sm wide" value={l.sl?.type || 'PCT'} onChange={(v) => set({ sl: { ...l.sl, type: v } })} options={SL_UNIT} /><Num className="sm" style={{ flex: '0 1 120px' }} value={l.sl?.value ?? ''} placeholder={isAtr(l.sl?.type) ? 'x ATR e.g. 1.5' : 'No stop loss'} onChange={(v) => set({ sl: { ...l.sl, type: l.sl?.type || 'PCT', value: v } })} /></div>{slHint(l.sl?.type) && <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>{slHint(l.sl?.type)}</div>}</Field>
        <Field label="Target on this leg"><div className="row gap-s wrap"><Select className="sm wide" value={l.tp?.type || 'PCT'} onChange={(v) => set({ tp: { ...l.tp, type: v } })} options={UNIT} /><Num className="sm" style={{ flex: '0 1 120px' }} value={l.tp?.value ?? ''} placeholder="No target" onChange={(v) => set({ tp: { ...l.tp, type: l.tp?.type || 'PCT', value: v } })} /></div>{tpHint(l.tp?.type) && <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>{tpHint(l.tp?.type)}</div>}</Field>
        {features.trailingSL && !l.trailInd?.type && <Field label="Trailing stop loss: every X move, shift the stop by Y"><div className="row gap-s wrap"><Select className="sm wide" value={l.trail?.unit || 'PCT'} onChange={(v) => set({ trail: { ...l.trail, unit: v } })} options={TRAIL_UNIT} /><Num className="sm" style={{ flex: '0 1 100px' }} value={l.trail?.trigger ?? ''} placeholder="Every" onChange={(v) => set({ trail: { ...l.trail, trigger: v } })} /><Num className="sm" style={{ flex: '0 1 100px' }} value={l.trail?.step ?? ''} placeholder="Move by" onChange={(v) => set({ trail: { ...l.trail, step: v } })} /></div><div className="faint" style={{ fontSize: 12, marginTop: 4 }}>{trailHint(l.trail?.unit || 'PCT')}</div></Field>}
        {isAtr(l.sl?.type) && <Field label={l.sl.type === 'ATRP' ? 'ATR settings (on option premium)' : 'ATR settings (on underlying)'}><div className="row gap-s wrap"><Num className="sm" style={{ width: 84 }} value={l.sl?.period ?? 14} min={1} max={100} onChange={(v) => set({ sl: { ...l.sl, period: v } })} /><span className="faint">period</span><Select className="sm" style={{ width: 110 }} value={l.sl?.tf ?? 5} onChange={(v) => set({ sl: { ...l.sl, tf: Number(v) } })} options={TFS} /><span className="faint">chart</span></div><p className="faint" style={{ fontSize: 12.5, margin: '6px 0 0' }}>{l.sl.type === 'ATRP' ? `Stop = entry premium ${l.action === 'BUY' ? 'minus' : 'plus'} ${l.sl?.value || 'N'} x ATR of the option premium.` : `Stop = entry price of the underlying ${l.optType === 'PE' === (l.action === 'BUY') ? 'plus' : 'minus'} ${l.sl?.value || 'N'} x ATR.`} It is re-measured on every candle, so it widens and tightens with volatility.</p></Field>}
        {features.trailingSL && <Field label="Indicator trailing stop (on the underlying)"><Select className="sm" value={l.trailInd?.type || ''} onChange={(v) => set({ trailInd: v ? { type: v, period: v === 'CHANDELIER' ? 22 : 10, mult: 3, tf: 5 } : undefined })} options={[{ v: '', l: 'Off: use % steps' }, { v: 'SUPERTREND', l: 'Supertrend' }, { v: 'CHANDELIER', l: 'Chandelier Exit' }]} />{l.trailInd?.type && <div className="row gap-s wrap" style={{ marginTop: 8 }}><Num className="sm" style={{ width: 84 }} value={l.trailInd.period ?? ''} min={1} max={100} onChange={(v) => set({ trailInd: { ...l.trailInd, period: v } })} /><span className="faint">period</span><Num className="sm" style={{ width: 84 }} value={l.trailInd.mult ?? ''} min={0.1} step={0.1} onChange={(v) => set({ trailInd: { ...l.trailInd, mult: v } })} /><span className="faint">multiplier</span><Select className="sm" style={{ width: 110 }} value={l.trailInd.tf ?? 5} onChange={(v) => set({ trailInd: { ...l.trailInd, tf: Number(v) } })} options={TFS} /></div>}{l.trailInd?.type && <p className="faint" style={{ fontSize: 12.5, margin: '6px 0 0' }}>{l.trailInd.type === 'CHANDELIER' ? 'Stop = best price since entry minus multiplier x ATR. It only moves in your favour.' : 'Stop follows the Supertrend line while it is on the protective side of price. It only moves in your favour.'}</p>}</Field>}
        {features.reEntry && <Field label="Re-enter this leg"><div className="row gap-s"><Select className="sm" value={l.reentry?.on || 'NONE'} onChange={(v) => set({ reentry: { ...l.reentry, on: v } })} options={[{ v: 'NONE', l: 'Never' }, { v: 'SL', l: 'After stop loss' }, { v: 'TP', l: 'After target' }, { v: 'ANY', l: 'After either' }]} /><Num className="sm" style={{ width: 70 }} value={l.reentry?.count ?? 1} min={1} max={10} onChange={(v) => set({ reentry: { ...l.reentry, count: v } })} /></div></Field>}
      </div>
    </div>
  );
}

export default function Backtest() {
  const nav = useNavigate(); const toast = useToast(); const cat = useCatalog();
  const [def, setDef] = useState(newDef); const [name, setName] = useState(''); const [folder, setFolder] = useState('Default'); const [mode, setMode] = useState('backtest'); const [ci, setCi] = useState(0);
  const [sheet, setSheet] = useState(null); const [busy, setBusy] = useState(false); const [errs, setErrs] = useState([]); const [uname, setUname] = useState('Nifty 50'); const [saved, setSaved] = useState(null); const [newFolder, setNewFolder] = useState('');
  const { data: fl } = usePoll(() => get('/backtests'), 0, []); const folders = fl?.folders || ['Default'];
  const cfg = useRef(null), seeded = useRef(false);
  const fromSettings = (d, s) => ({ ...d, capital: s.capital, slippagePct: s.slippagePct, costs: { ...d.costs, enabled: s.costs?.enabled !== false } });
  useEffect(() => { get('/settings').then((s) => { cfg.current = s; if (!seeded.current) setDef((d) => fromSettings(d, s)); }).catch(() => {}); }, []);
  useEffect(() => { try { const s = JSON.parse(sessionStorage.getItem('sd_backtest_seed') || 'null'); if (s) { seeded.current = true; sessionStorage.removeItem('sd_backtest_seed'); setDef(hydrateDef(s.def)); setCi(0); if (s.name) setName(s.name); setUname(s.def.underlying); } } catch { /* ignore */ } }, []);
  const c = def.cases[Math.min(ci, def.cases.length - 1)], inds = def.indicators, set = (p) => setDef((d) => ({ ...d, ...p }));
  const setCase = (p) => setDef((d) => ({ ...d, cases: d.cases.map((x, i) => (i === ci ? { ...x, ...p } : x)) }));
  const expiryKinds = cat?.expiryKinds?.map((k) => ({ v: k.v, l: k.l })) || [{ v: 'CURRENT_WEEK', l: 'Current week' }];
  const upd = (path, v) => setDef((d) => { const n = structuredClone(d); let o = n; const ks = path.split('.'); ks.slice(0, -1).forEach((k) => (o = o[k])); o[ks.at(-1)] = v; return n; });
  const addTemplate = (t) => { setCase({ legs: t.legs() }); setSheet(null); toast(`${t.name} legs added`); };
  const run = async () => {
    setBusy(true); setErrs([]);
    try {
      const body = cleanDef(def); if (mode === 'live') {
        const r = await post('/forward', { def: body, name: name || `${uname} forward test` }); toast('Forward test started'); nav('/forward/' + r.id);
      } else {
        const r = await post('/backtests', { name: name || `${uname} ${def.cases[0].name}`, folder, def: body }); nav('/backtest/' + r.id);
      }
    } catch (e) { setErrs(e.details?.length ? e.details : [e.message]); window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); } finally { setBusy(false); }
  };
  const saveStrategy = async () => { try { await post('/strategies', { name: name || `${uname} strategy`, folder, def: cleanDef(def) }); toast('Strategy saved'); } catch (e) { toast(e.message, 'bad'); } };
  const loadSaved = async () => { const r = await get('/strategies'); setSaved(r.strategies); setSheet('load'); };
  const feat = def.features;
  return (
    <div style={{ maxWidth: 980, margin: '0 auto' }}>
      <div className="page-head"><div><h1>{mode === 'live' ? 'Forward test a strategy' : 'Backtest a strategy'}</h1><p className="sub">{mode === 'live' ? 'Runs your rules on live prices with virtual money, starting now. Same engine as the backtest, so the results are comparable.' : 'Define when to enter and exit, which options to trade, and how to manage risk. We replay it on history and show the P&L curve.'}</p></div>
        <div className="row wrap"><button className="btn ghost sm" onClick={() => nav('/runs')}><Icon n="list" size={16} />Saved runs</button><button className="btn ghost sm" onClick={loadSaved}><Icon n="folder" size={16} />Open saved</button><Seg value={mode} onChange={setMode} options={[{ v: 'backtest', l: 'Backtest' }, { v: 'live', l: 'Live' }]} /></div></div>

      <section className="panel mb">
        <div className="grid g3" style={{ gridTemplateColumns: 'minmax(330px, 1.5fr) minmax(200px, 1fr) minmax(140px, .6fr)' }}>
          {mode === 'backtest' ? <Field label={<>Backtest duration <b style={{ marginLeft: 6 }}>({durationText(def.range.from, def.range.to) || '-'})</b></>}><div className="row gap-s" style={{ flexWrap: 'nowrap' }}><DateInput value={def.range.from} max={def.range.to} onChange={(v) => upd('range.from', v)} aria-label="From" /><span className="muted">to</span><DateInput value={def.range.to} min={def.range.from} onChange={(v) => upd('range.to', v)} aria-label="To" /></div></Field> : <Field label="Forward test"><div className="input" style={{ display: 'flex', alignItems: 'center', color: 'var(--ink-2)' }}>Starts now, runs until you stop it</div></Field>}
          <Field label="Run name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="For example, 9:20 short straddle" /></Field>
          <Field label="Folder"><div className="row gap-s"><Select value={folder} onChange={setFolder} options={folders} />{newFolder === null ? null : null}<button className="btn ghost icon" aria-label="New folder" onClick={() => { const n = prompt('New folder name'); if (n) { post('/folders', { name: n }).then((r) => { setFolder(n); toast('Folder created'); }); } }}><Icon n="plus" size={16} /></button></div></Field>
        </div>
      </section>

      <section className="panel mb">
        <div className="grid g3">
          <Field label="Backtest capital (₹)" hint="Starts from Settings. Change it here for this run only."><Num value={def.capital} min={10000} step={5000} onChange={(v) => set({ capital: v })} /></Field>
          <Field label="Slippage per fill (%)" hint="Starts from Settings."><Num value={def.slippagePct} min={0} max={5} step={0.05} onChange={(v) => set({ slippagePct: v })} /></Field>
          <Field label="Charges"><Switch checked={def.costs.enabled} onChange={(v) => upd('costs.enabled', v)} label="Brokerage, taxes and fees" /></Field>
        </div>
        <div className="row wrap gap-l mt"><Switch checked={!!def.capitalLimit} onChange={(v) => set({ capitalLimit: v })} label="Limit trades to my capital" /><span className="faint" style={{ fontSize: 12 }}>{def.capitalLimit ? 'On: a trade is skipped when the money it needs is more than your capital plus profit so far.' : 'Off: lots are traded exactly as set and capital never blocks a trade, so P&L is simply lots times price moves.'}</span></div>
      </section>

      <section className="panel mb">
        <div className="grid g3">
          <Field label="Underlying"><Search mode="underlying" placeholder={uname} onPick={(it) => { set({ underlying: it.key }); setUname(it.name); }} /></Field>
          <Field label="Strategy candle size" hint={def.interval > 60 ? "Orders are timed on 5 minute bars. Indicators use these bigger candles and update when each one closes." : undefined}><Select value={def.interval} onChange={(v) => set({ interval: Number(v) })} options={(cat?.intervals || [1, 3, 5, 15]).map((i) => ({ v: i, l: INTERVAL_LABEL[i] }))} /></Field>
          {def.interval <= 60 && <Field label="Stop loss and target check" hint={def.minuteChecks === false ? "Checked once per strategy candle (when it closes)." : "Checked on every 1 minute candle, so exits can land between strategy candles with seconds, like Quantman."}><Switch checked={def.minuteChecks !== false} onChange={(v) => set({ minuteChecks: v })} label="Every minute" /></Field>}
        </div>
      </section>

      <section className="panel mb">
        <div className="head"><h3>Indicators</h3><button className="btn sm" onClick={() => setSheet({ k: 'ind' })}><Icon n="plus" size={16} />Add indicator</button></div>
        <div className="col">
          <div className="ind-card"><b>Current candle</b><div className="tags"><span className="tag">Name <b>Current</b></span><span className="tag">Candle interval <b>{INTERVAL_LABEL[def.interval]}</b></span><span className="tag">Fields <b>Open, High, Low, Close, Volume</b></span></div></div>
          {inds.map((d) => (
            <div className="ind-card" key={d.id}><b>{d.name}</b><div className="tags"><span className="tag">Candle interval <b>{INTERVAL_LABEL[d.interval || def.interval]}</b></span>{Object.entries(d.params || {}).filter(([k]) => k !== 'source' || d.params[k] !== 'close').map(([k, v]) => <span className="tag" key={k}>{k} <b>{String(v)}</b></span>)}</div>
              <button className="btn ghost sm" onClick={() => setSheet({ k: 'ind', v: d })}><Icon n="edit" size={14} />Edit</button><button className="btn ghost sm icon" aria-label={`Delete ${d.name}`} onClick={() => set({ indicators: inds.filter((x) => x.id !== d.id) })}><Icon n="trash" size={14} /></button></div>))}
          {!inds.length && <div className="help">Add RSI, MACD, EMA, Supertrend, VWAP, CPR, Bollinger Bands, opening range and more. Then use them in the entry and exit rules below.</div>}
        </div>
      </section>

      <section className="panel mb">
        <div className="row between wrap"><div className="row wrap gap-l"><span className="section-title">Features</span><Check checked={feat.trailingSL} onChange={(v) => upd('features.trailingSL', v)}>Trailing stop loss</Check><Check checked={feat.reEntry} onChange={(v) => upd('features.reEntry', v)}>Re-entry</Check><Check checked={feat.reExecute} onChange={(v) => upd('features.reExecute', v)}>Re-execute</Check>{feat.reExecute && <label className="row gap-s muted">extra runs a day<Num className="sm" style={{ width: 60 }} value={def.reExecute.count} min={1} max={10} onChange={(v) => upd('reExecute.count', v)} /></label>}</div><button className="btn ghost sm" onClick={() => setSheet({ k: 'more' })}><Icon n="sliders" size={16} />Pricing and costs</button></div>
        <p className="help" style={{ marginTop: 8 }}>Trailing stop loss and re-entry add fields to each leg. Re-execute lets the whole case run again after it exits, up to the extra runs allowed per day.</p>
      </section>

      <section className="panel mb">
        <div className="row between wrap mb"><div className="case-tabs">{def.cases.map((x, i) => <button key={i} className={'chip' + (i === ci ? ' on' : '')} onClick={() => setCi(i)}>{x.name}</button>)}<button className="btn sm" onClick={() => { const r = addCaseTo(def.cases); setDef((d) => ({ ...d, cases: r.cases })); setCi(r.index); }}><Icon n="plus" size={15} />Add case</button></div>
          <div className="row gap-s"><button className="btn ghost sm" onClick={() => setSheet('tpl')}><Icon n="list" size={15} />Start from a template</button>{def.cases.length > 1 && <button className="btn ghost sm icon" aria-label="Delete case" onClick={() => { setDef((d) => ({ ...d, cases: d.cases.filter((_, i) => i !== ci) })); setCi(Math.max(0, ci - 1)); }}><Icon n="trash" size={15} /></button>}</div></div>
        <div className="col">
          <div className="when entry"><div style={{ minWidth: 0 }}><b className="up">Entry when</b><div className="txt">{describeGroup(c.entry, inds) || 'Not set, so it enters at the start of the trading window each day'}</div></div><button className="btn sm ghost" style={{ background: 'var(--surface)' }} onClick={() => setSheet({ k: 'rules', w: 'entry' })}><Icon n="edit" size={14} />Edit</button></div>
          <div className="when exit"><div style={{ minWidth: 0 }}><b className="down">Exit when</b><div className="txt">{describeGroup(c.exit, inds) || 'Not set, so it exits at the end of the trading window (or on stop loss, target)'}</div></div><button className="btn sm ghost" style={{ background: 'var(--surface)' }} onClick={() => setSheet({ k: 'rules', w: 'exit' })}><Icon n="edit" size={14} />Edit</button></div>
          <h4 style={{ marginTop: 6 }}>Legs</h4>
          {c.legs.map((l) => <LegCard key={l.id} l={l} features={feat} expiryKinds={expiryKinds} onChange={(n) => setCase({ legs: c.legs.map((x) => (x.id === l.id ? n : x)) })} onRemove={() => setCase({ legs: c.legs.filter((x) => x.id !== l.id) })} />)}
          <div className="row between wrap"><button className="btn sm" onClick={() => setCase({ legs: [...c.legs, newLeg({ action: 'BUY' })] })}><Icon n="plus" size={15} />Add leg</button><Check checked={c.moveSlToCost} onChange={(v) => setCase({ moveSlToCost: v })}>When one leg hits its stop loss, move the others' stop to cost</Check></div>
        </div>
      </section>

      <div className="grid g2 mb">
        <section className="panel"><div className="head"><h3>Transaction targets</h3></div><p className="help mb">Applies to the whole position of a case: all legs together.</p>
          {['sl', 'tp'].map((k) => <Field key={k} label={k === 'sl' ? 'Stop loss' : 'Take profit'} className="mb"><div className="unit-seg"><Seg value={def.targets.txn[k].unit} onChange={(v) => upd(`targets.txn.${k}.unit`, v)} options={UNIT} /><Num value={def.targets.txn[k].value} placeholder={k === 'sl' ? 'No stop loss' : 'No take profit'} onChange={(v) => upd(`targets.txn.${k}.value`, v)} /></div></Field>)}
          <p className="help"><b>% of premium</b>: percent of the money the position puts at stake when it opens (for a sold option, the premium received; for a bought one, the premium paid). <b>₹ amount</b>: total rupees of loss or profit for the whole position. <b>Points</b>: net move in option price points per unit. Leave blank for none.</p></section>
        <section className="panel"><div className="head"><h3>Daily targets</h3></div><p className="help mb">Stops all trading for the day once total P&amp;L reaches either level.</p>
          {['sl', 'tp'].map((k) => <Field key={k} label={(k === 'sl' ? 'Stop loss' : 'Take profit') + ' (₹ per day)'} className="mb"><Num value={def.targets.daily[k].value} placeholder="None" onChange={(v) => upd(`targets.daily.${k}.value`, v)} /></Field>)}</section>
      </div>

      <section className="panel mb">
        <div className="head"><h3>Trading window</h3></div>
        <div className="grid g3">
          <Field label="Trade type"><Seg full value={def.trade.type} onChange={(v) => upd('trade.type', v)} options={[{ v: 'INTRADAY', l: 'Intraday' }, { v: 'POSITIONAL', l: 'Positional' }]} /></Field>
          <Field label={def.trade.type === 'INTRADAY' ? 'Trade between' : 'Enter between, exit by'}><div className="row gap-s"><input className="input" type="time" value={def.trade.from} onChange={(e) => upd('trade.from', e.target.value)} aria-label="From time" /><input className="input" type="time" value={def.trade.to} onChange={(e) => upd('trade.to', e.target.value)} aria-label="To time" /></div></Field>
          <Field label="Max transactions per day"><Num value={def.trade.maxTransactionsPerDay} min={1} max={50} onChange={(v) => upd('trade.maxTransactionsPerDay', v)} /></Field>
          {def.trade.type === 'POSITIONAL' && <Field label="Exit days before expiry" hint="0 holds until the expiry day."><Num value={def.trade.exitDaysBeforeExpiry} min={0} max={30} onChange={(v) => upd('trade.exitDaysBeforeExpiry', v)} /></Field>}
        </div>
        <p className="help mt">Intraday positions close at the end time. Entries happen only inside this window.</p>
      </section>

      {errs.length > 0 && <div className="mb"><Notice kind="bad"><div className="col gap-s">{errs.map((e, i) => <div key={i}>{e}</div>)}</div></Notice></div>}
      <div className="action-bar">
        <button className="btn outline-info" onClick={saveStrategy}>Save strategy</button>
        <button className="btn up" style={{ minWidth: 180 }} onClick={run} disabled={busy}>{busy ? <><Spinner />Running</> : mode === 'live' ? 'Start forward test' : 'Run backtest'}</button>
      </div>

      {sheet?.k === 'ind' && <IndicatorSheet value={sheet.v || null} existing={inds} baseInterval={def.interval} onClose={() => setSheet(null)} onSave={(d) => { set({ indicators: sheet.v ? inds.map((x) => (x.id === d.id ? d : x)) : [...inds, d] }); setSheet(null); }} />}
      {sheet?.k === 'rules' && <RuleSheet title={sheet.w === 'entry' ? 'Entry when' : 'Exit when'} group={c[sheet.w]} inds={inds} hint={sheet.w === 'entry' ? 'Checked at the close of every candle inside the trading window. The position opens when the rules are true.' : 'Checked at the close of every candle while a position is open. Stop loss, target and the end of the window also close it.'} onClose={() => setSheet(null)} onSave={(g) => { setCase({ [sheet.w]: g }); setSheet(null); }} />}
      {sheet === 'tpl' && <Sheet title="Start from a template" onClose={() => setSheet(null)}><div className="grid g2">{LEG_TEMPLATES.map((t) => <button key={t.id} className="tile" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => addTemplate(t)}><b>{t.name}</b><div className="s">{t.note}</div></button>)}</div><p className="help mt">This replaces the legs of the selected case. Wing distances are 2 strikes by default.</p></Sheet>}
      {sheet?.k === 'more' && (
        <Sheet title="Pricing and costs" onClose={() => setSheet(null)} foot={<button className="btn" onClick={() => setSheet(null)}>Done</button>}>
          <div className="col gap-l">
            <Notice>Option premiums are modelled with Black-Scholes from the underlying's candles, because exchanges do not provide history for expired option contracts. The volatility setting below drives those prices.</Notice>
            <Field label="Volatility used for option prices"><Select value={def.iv.mode} onChange={(v) => upd('iv.mode', v)} options={[{ v: 'VIX', l: 'India VIX history (recommended)' }, { v: 'REALIZED', l: 'Realised volatility of the underlying' }, { v: 'FIXED', l: 'A fixed value' }]} /></Field>
            {def.iv.mode === 'FIXED' && <Field label="Implied volatility (%)"><Num value={def.iv.value} min={3} max={150} onChange={(v) => upd('iv.value', v)} /></Field>}
            <Field label="Volatility skew" hint="0 gives flat volatility. Higher values make out-of-the-money puts richer than calls, like the real market."><Num value={def.iv.skew} min={0} max={3} step={0.1} onChange={(v) => upd('iv.skew', v)} /></Field>
            <p className="help">Capital, slippage and charges are set on the main Backtest page.</p>
          </div>
        </Sheet>
      )}
      {sheet === 'load' && <Sheet title="Saved strategies" onClose={() => setSheet(null)}>{!saved?.length ? <div className="empty"><h3>Nothing saved yet</h3>Use Save strategy to keep a setup for later.</div> : <div className="col">{saved.map((s) => <button key={s.id} className="tile" style={{ textAlign: 'left', cursor: 'pointer' }} onClick={() => { { const h = hydrateDef(s.def); setDef(cfg.current ? fromSettings(h, cfg.current) : h); window.scrollTo({ top: 0 }); } setName(s.name); setUname(s.def.underlying); setCi(0); setSheet(null); }}><b>{s.name}</b><div className="s">{s.def.underlying}, {s.def.cases.length} case{s.def.cases.length > 1 ? 's' : ''}, folder {s.folder}</div></button>)}</div>}</Sheet>}
    </div>
  );
}
