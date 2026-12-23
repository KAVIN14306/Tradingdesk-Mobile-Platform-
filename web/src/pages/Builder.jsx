import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get, post } from '../lib/api.js';
import * as BS from '../lib/bs.js';
import { fmtExpiry, inr, num, signedInr, tone } from '../lib/fmt.js';
import { PayoffChart } from '../components/charts.jsx';
import Icon from '../components/Icon.jsx';
import { FundsBox } from '../components/Funds.jsx';
import Search from '../components/Search.jsx';
import { Field, Notice, Num, Select, Seg, Spinner, useDebounced, useLocal, usePoll, useQuotes, useToast } from '../components/ui.jsx';
import { newDef, newCase, newLeg } from '../lib/defaults.js';

const rid = () => Math.random().toString(36).slice(2, 8);
const T = (type, off, side, lots = 1) => ({ type, off, side, lots });
const TEMPLATES = [
  { id: 'long_straddle', name: 'Long straddle', legs: () => [T('CE', 0, 1), T('PE', 0, 1)] },
  { id: 'short_straddle', name: 'Short straddle', legs: () => [T('CE', 0, -1), T('PE', 0, -1)] },
  { id: 'long_strangle', name: 'Long strangle', legs: (w) => [T('CE', w, 1), T('PE', -w, 1)] },
  { id: 'short_strangle', name: 'Short strangle', legs: (w) => [T('CE', w, -1), T('PE', -w, -1)] },
  { id: 'iron_condor', name: 'Iron condor', legs: (w) => [T('PE', -w, -1), T('PE', -2 * w, 1), T('CE', w, -1), T('CE', 2 * w, 1)] },
  { id: 'iron_fly', name: 'Iron butterfly', legs: (w) => [T('CE', 0, -1), T('PE', 0, -1), T('CE', w, 1), T('PE', -w, 1)] },
  { id: 'bull_call', name: 'Bull call spread', legs: (w) => [T('CE', 0, 1), T('CE', w, -1)] },
  { id: 'bear_put', name: 'Bear put spread', legs: (w) => [T('PE', 0, 1), T('PE', -w, -1)] },
  { id: 'bull_put', name: 'Bull put spread', legs: (w) => [T('PE', 0, -1), T('PE', -w, 1)] },
  { id: 'bear_call', name: 'Bear call spread', legs: (w) => [T('CE', 0, -1), T('CE', w, 1)] },
  { id: 'call_fly', name: 'Call butterfly', legs: (w) => [T('CE', -w, 1), T('CE', 0, -2), T('CE', w, 1)] },
  { id: 'long_call', name: 'Long call', legs: () => [T('CE', 0, 1)] },
  { id: 'long_put', name: 'Long put', legs: () => [T('PE', 0, 1)] },
];

function LegRow({ l, step, expiries, onChange, onRemove, priced }) {
  // a price typed by hand belongs to that strike: changing strike, expiry or CE/PE goes back to the live price of the new contract
  const set = (p) => onChange({ ...l, ...p, ...(('strike' in p || 'expiry' in p || 'type' in p) && !('premium' in p) ? { premium: null } : {}) });
  return (
    <div className="leg">
      <button className={'side-btn ' + (l.side > 0 ? 'BUY' : 'SELL')} onClick={() => set({ side: -l.side })} aria-label="Toggle buy or sell">{l.side > 0 ? 'Buy' : 'Sell'}</button>
      <Select className="sm" value={l.type} onChange={(v) => set({ type: v })} options={['CE', 'PE', 'FUT']} aria-label="Option type" />
      {l.type === 'FUT' ? <span className="muted full">At spot</span> : <div className="stepper"><button onClick={() => set({ strike: l.strike - step })} aria-label="Lower strike">-</button><input className="num" value={l.strike} onChange={(e) => set({ strike: Number(e.target.value) || l.strike })} aria-label="Strike" /><button onClick={() => set({ strike: l.strike + step })} aria-label="Higher strike">+</button></div>}
      {l.type === 'FUT' ? <span /> : <Select className="sm" value={l.expiry} onChange={(v) => set({ expiry: v })} options={expiries.map((e) => ({ v: e, l: fmtExpiry(e) }))} aria-label="Expiry" />}
      <Num className="sm" value={l.lots} onChange={(v) => set({ lots: v })} min={1} aria-label="Lots" />
      <div className="num" style={{ textAlign: 'right' }}>{l.type === 'FUT' ? '' : <Num className="sm" step={0.05} min={0} value={l.premium ?? (priced?.ltp != null ? Math.round(priced.ltp * 100) / 100 : '')} placeholder="Price" onChange={(v) => set({ premium: v === '' ? null : v })} aria-label="Premium" />}</div>
      <button className="btn ghost xs icon" onClick={onRemove} aria-label="Remove leg"><Icon n="trash" size={14} /></button>
    </div>
  );
}

export default function Builder() {
  const nav = useNavigate(); const toast = useToast();
  const [u, setU] = useLocal('sd_b_u', { key: 'NIFTY', name: 'Nifty 50' }); const [legs, setLegs] = useState([]); const [width, setWidth] = useState(2); const [days, setDays] = useState(0); const [ivShift, setIvShift] = useState(0); const [rangePct, setRangePct] = useState(7); const [playing, setPlaying] = useState(false); const [busy, setBusy] = useState(false);
  const [priced, setPriced] = useState(null); const [err, setErr] = useState(''); const seeded = useRef(false);
  const { data: ex } = usePoll(() => get(`/market/expiries?underlying=${encodeURIComponent(u.key)}`), 0, [u.key]); const expiries = ex?.expiries || [];
  const { data: ovr } = usePoll(() => get('/market/overview'), 0, []);
  const uid = ovr?.find((x) => x.key === u.key)?.id; const liveSpot = useQuotes(uid ? [uid] : [])[uid]?.ltp;
  const legKey = JSON.stringify(legs.map((l) => [l.type, l.strike, l.expiry, l.side, l.lots, l.premium])); const dk = useDebounced(legKey, 350);
  // price the legs against live (or simulated) quotes
  useEffect(() => {
    if (!legs.length) { setPriced(null); return undefined; } let on = true; setErr('');
    post('/strategy/legs', { underlying: u.key, legs: legs.map((l) => ({ type: l.type, strike: l.strike, expiry: l.expiry, side: l.side, lots: l.lots })) }).then((r) => on && setPriced(r)).catch((e) => on && setErr(e.message));
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dk, u.key]);
  // seed from the option chain or a previous page
  useEffect(() => {
    if (seeded.current || !ex) return; seeded.current = true;
    try { const s = JSON.parse(sessionStorage.getItem('sd_builder_seed') || 'null'); if (s) { sessionStorage.removeItem('sd_builder_seed'); if (s.underlying !== u.key) setU({ key: s.underlying, name: s.underlying }); setLegs(s.legs.map((l) => ({ ...l, id: rid() }))); } } catch { /* ignore */ }
  }, [ex, u.key, setU]);
  const spot = priced?.spot ?? liveSpot, step = priced?.step || 50, atm = spot ? Math.round(spot / step) * step : 0;
  const applyTemplate = async (t) => {
    let s = spot, st = step; if (!s) { try { const r = await post('/strategy/legs', { underlying: u.key, legs: [] }); s = r.spot; st = r.step; } catch (e) { return toast(e.message, 'bad'); } }
    const a = Math.round(s / st) * st, exp = expiries[0];
    setLegs(t.legs(width).map((x) => ({ id: rid(), type: x.type, strike: a + x.off * st, expiry: exp, side: x.side, lots: x.lots })));
  };
  // economics
  const model = useMemo(() => {
    if (!priced || !priced.legs.length || legs.length !== priced.legs.length) return null;
    const atmIv = priced.legs.find((l) => l.iv)?.iv || 0.15;
    const ls = priced.legs.map((p, i) => { const l = legs[i], prem = l.premium != null ? l.premium : p.ltp ?? 0; return { type: l.type, strike: p.strike, side: l.side, qty: p.qty, premium: prem, iv: p.iv ?? atmIv, T: p.T, expiry: l.expiry }; });
    const maxT = Math.max(...ls.map((l) => l.T || 0)) * 365, minT = Math.min(...ls.filter((l) => l.type !== 'FUT').map((l) => l.T)) * 365;
    return { ls, maxT, minT: Number.isFinite(minT) ? minT : 0, spot: priced.spot };
  }, [priced, legs]);
  useEffect(() => { if (model) setDays((d) => Math.min(d, Math.floor(model.minT * 10) / 10)); }, [model]);
  useEffect(() => { if (!playing || !model) return undefined; const t = setInterval(() => setDays((d) => { const n = d + model.minT / 40; if (n >= model.minT) { setPlaying(false); return model.minT; } return n; }), 80); return () => clearInterval(t); }, [playing, model]);
  const view = useMemo(() => {
    if (!model) return null;
    const S0 = model.spot, lo = S0 * (1 - rangePct / 100), hi = S0 * (1 + rangePct / 100), n = 260, xs = Array.from({ length: n + 1 }, (_, i) => lo + ((hi - lo) * i) / n);
    const exp = xs.map((x) => [x, BS.payoffAtExpiry(model.ls, x)]), t0 = xs.map((x) => [x, BS.payoffAtTime(model.ls, x, 0, ivShift / 100)]), tx = days > 0 ? xs.map((x) => [x, BS.payoffAtTime(model.ls, x, days, ivShift / 100)]) : null;
    const an = BS.analyseStrategy(model.ls, S0, { lo: S0 * 0.7, hi: S0 * 1.3, n: 1200 });
    const g = BS.strategyGreeks(model.ls, S0, ivShift / 100);
    const net = model.ls.reduce((a, l) => a - l.side * l.qty * (l.type === 'FUT' ? 0 : l.premium), 0);
    return { range: [lo, hi], exp, t0, tx, an, g, net, now: BS.payoffAtTime(model.ls, S0, days, ivShift / 100) };
  }, [model, rangePct, days, ivShift]);
  const curves = view ? [{ key: 'exp', label: 'At expiry', color: 'var(--ink)', pts: view.exp, w: 2.4 }, ...(view.tx ? [{ key: 'tx', label: `After ${num(days, 1)} days`, color: '#2f6bff', pts: view.tx, w: 2 }] : []), { key: 't0', label: 'Today', color: 'var(--accent)', pts: view.t0, dash: '6 5', w: 2 }] : [];
  const basket = async () => { setBusy(true); try { const orders = priced.legs.map((p, i) => legs[i].type === 'FUT' ? null : ({ instId: p.instId, side: legs[i].side > 0 ? 'BUY' : 'SELL', qty: p.qty })).filter(Boolean); await post('/paper/basket', { orders }); toast('Placed in your paper account'); nav('/paper'); } catch (e) { toast(e.message, 'bad'); } finally { setBusy(false); } };
  const toBacktest = () => {
    const d = newDef(); d.underlying = u.key; d.trade = { ...d.trade, type: 'INTRADAY' };
    const c = newCase(1); c.legs = legs.filter((l) => l.type !== 'FUT').map((l) => { const diff = Math.round((l.strike - atm) / step), otm = l.type === 'CE' ? diff : -diff; return newLeg({ action: l.side > 0 ? 'BUY' : 'SELL', optType: l.type, strike: otm === 0 ? { type: 'ATM', steps: 1 } : { type: otm > 0 ? 'OTM' : 'ITM', steps: Math.abs(otm) }, lots: l.lots }); });
    d.cases = [c]; sessionStorage.setItem('sd_backtest_seed', JSON.stringify({ def: d, name: `${u.name} custom strategy` })); nav('/backtest');
  };
  const an = view?.an;
  return (
    <div>
      <div className="page-head"><div><h1>Strategy builder</h1><p className="sub">Pick a template or add legs one by one. Drag the sliders to see how time and volatility change the payoff.</p></div>
        <div className="row wrap"><div style={{ width: 'min(260px, 100%)' }}><Search mode="underlying" small placeholder={`Underlying: ${u.name}`} onPick={(it) => { setU({ key: it.key, name: it.name }); setLegs([]); setPriced(null); }} /></div></div></div>
      <section className="panel mb">
        <div className="row between wrap"><div className="chips">{TEMPLATES.map((t) => <button key={t.id} className="chip" onClick={() => applyTemplate(t)}>{t.name}</button>)}</div><label className="row gap-s muted">Strike gap<Num className="sm" style={{ width: 64 }} value={width} onChange={setWidth} min={1} max={20} /><span>steps</span></label></div>
      </section>
      <div className="split">
        <div className="col">
          <section className="panel">
            <div className="row between mb"><div><h3>Payoff</h3><span className="muted">{u.name} {spot ? <b className="num">{num(spot, 2)}</b> : ''}</span></div>
              {view && <div className="row"><button className="btn ghost sm" title="Animates the days passing until expiry so you can watch the Today curve settle onto the At-expiry line (theta decay)" onClick={() => { if (days >= model.minT - 0.01) setDays(0); setPlaying(!playing); }}><Icon n={playing ? 'pause' : 'play'} size={15} />{playing ? 'Pause' : 'Time decay'}</button></div>}</div>
            {!legs.length ? <div className="empty"><h3>No legs yet</h3><div>Choose a template above, or add a leg below.</div></div> : !view ? <div className="skeleton" style={{ height: 320 }} /> : <PayoffChart curves={curves} spot={model.spot} breakevens={an.breakevens} range={view.range} height={340} />}
            {view && <div className="legend mt"><span><i style={{ background: 'var(--ink)' }} />At expiry</span><span><i style={{ background: 'var(--accent)' }} />Today</span>{view.tx && <span><i style={{ background: '#2f6bff' }} />After {num(days, 1)} days</span>}<span className="faint">Green fill is profit, red is loss</span></div>}
            {view && <div className="grid g3 mt" style={{ gap: 18 }}>
              <label className="f"><span className="row between"><span>Days passed</span><b className="num">{num(days, 1)} of {num(model.minT, 1)}</b></span><input className="range" type="range" min="0" max={Math.max(0.1, model.minT)} step="0.1" value={days} onChange={(e) => { setPlaying(false); setDays(Number(e.target.value)); }} /></label>
              <label className="f"><span className="row between"><span>Volatility change</span><b className="num">{ivShift > 0 ? '+' : ''}{ivShift} pts</b></span><input className="range" type="range" min="-10" max="10" step="1" value={ivShift} onChange={(e) => setIvShift(Number(e.target.value))} /></label>
              <label className="f"><span className="row between"><span>Chart range</span><b className="num">+/- {rangePct}%</b></span><input className="range" type="range" min="2" max="20" step="1" value={rangePct} onChange={(e) => setRangePct(Number(e.target.value))} /></label>
            </div>}
          </section>
          <section className="panel">
            <div className="row between mb"><h3>Legs</h3><button className="btn sm ghost" onClick={() => expiries[0] && setLegs([...legs, { id: rid(), type: 'CE', strike: atm || 25000, expiry: expiries[0], side: 1, lots: 1 }])}><Icon n="plus" size={16} />Add leg</button></div>
            {legs.length > 0 && <div className="leg hide-m" style={{ borderBottom: '1px solid var(--line)', color: 'var(--ink-3)', fontSize: 12, fontWeight: 600 }}><span>Action</span><span>Type</span><span>Strike</span><span>Expiry</span><span>Lots</span><span style={{ textAlign: 'right' }}>Price</span><span /></div>}
            {legs.map((l, i) => <LegRow key={l.id} l={l} step={step} expiries={expiries} priced={priced?.legs?.[i]} onChange={(n) => setLegs(legs.map((x) => (x.id === l.id ? n : x)))} onRemove={() => setLegs(legs.filter((x) => x.id !== l.id))} />)}
            {err && <div className="mt"><Notice kind="bad">{err}</Notice></div>}
            {legs.length === 0 && <div className="muted">Each leg is one option you buy or sell. Prices are filled from {priced?.simulated === false ? 'live quotes' : 'the simulated chain'}; type a price to override it.</div>}
          </section>
        </div>
        <aside className="col" style={{ position: 'sticky', top: 'calc(var(--tape) + 14px)' }}>
          <section className="panel">
            <h3 className="mb">At a glance</h3>
            {!view ? <div className="skeleton" style={{ height: 200 }} /> : <div className="col">
              <div className="stat-pair"><div><div className="muted">Max profit</div><b className="num up" style={{ fontSize: 19 }}>{an.maxProfit === Infinity ? 'Unlimited' : signedInr(an.maxProfit)}</b></div><div><div className="muted">Max loss</div><b className="num down" style={{ fontSize: 19 }}>{an.maxLoss === -Infinity ? 'Unlimited' : signedInr(an.maxLoss)}</b></div></div>
              <div className="stat-pair"><div><div className="muted">Chance of profit</div><b className="num" style={{ fontSize: 19 }}>{num(an.pop * 100, 0)}%</b></div><div><div className="muted">{view.net >= 0 ? 'Net credit' : 'Net debit'}</div><b className="num" style={{ fontSize: 19 }}>{inr(Math.abs(view.net))}</b></div></div>
              <div><div className="muted">Breakeven{an.breakevens.length === 1 ? '' : 's'}</div><b className="num">{an.breakevens.length ? an.breakevens.map((b) => num(b, 0)).join(',  ') : 'None in range'}</b></div>
              {an.maxProfit !== Infinity && an.maxLoss !== -Infinity && an.maxLoss < 0 && <div><div className="muted">Reward to risk</div><b className="num">{num(an.maxProfit / -an.maxLoss, 2)}</b></div>}
              <hr className="divider" style={{ margin: '4px 0' }} />
              <div className="grid g4 keep" style={{ gap: 8 }}>{[['Delta', view.g.delta, 1], ['Gamma', view.g.gamma, 3], ['Theta', view.g.theta, 0], ['Vega', view.g.vega, 0]].map(([k, v, d]) => <div key={k}><div className="muted" style={{ fontSize: 12 }}>{k}</div><b className={'num ' + (k === 'Theta' ? tone(v) : '')}>{num(v, d)}</b></div>)}</div>
              <div className="stat-pair"><div><div className="muted">Value now</div><b className={'num ' + tone(view.now)}>{signedInr(view.now)}</b></div><div className="help" style={{ maxWidth: '22ch', textAlign: 'right' }}>Profit or loss if the market sat at the current price after the chosen days</div></div>
              <FundsBox items={(priced?.legs || []).map((p, n) => (p.instId && legs[n] ? { instId: p.instId, side: legs[n].side > 0 ? 'BUY' : 'SELL', qty: p.qty, price: legs[n].premium != null && legs[n].premium !== '' ? Number(legs[n].premium) : p.ltp || 0 } : null)).filter(Boolean)} />
            </div>}
          </section>
          <section className="panel col">
            <button className="btn" onClick={toBacktest} disabled={!legs.length}><Icon n="flask" size={17} />Backtest this strategy</button>
            <button className="btn ghost" onClick={basket} disabled={!legs.length || busy}>{busy ? <Spinner /> : <Icon n="wallet" size={17} />}Place in paper account</button>
            <p className="help">Margin for short options is approximate in the paper account. Chance of profit assumes a log-normal market and the implied volatility shown.</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
