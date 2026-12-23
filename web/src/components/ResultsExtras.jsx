import { useEffect, useMemo, useRef, useState } from 'react';
import { INTERVAL_LABEL } from '../lib/catalog.js';
import { inr, signedInr, tone } from '../lib/fmt.js';
import { Seg, Sheet } from './ui.jsx';
import Icon from './Icon.jsx';

// ---------- DTE filter: checkbox dropdown (Quantman style) ----------
export function DteMenu({ value, onChange, max = 7 }) {
  const [open, setOpen] = useState(false), ref = useRef(null);
  const opts = useMemo(() => Array.from({ length: Math.max(7, max) + 1 }, (_, i) => i), [max]);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const all = value.length === opts.length;
  const toggle = (d) => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d].sort((a, b) => a - b));
  return (
    <div className="dte" ref={ref}>
      <button type="button" className={'btn ghost sm dte-btn' + (value.length ? ' on' : '')} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(!open)}>
        DTE{value.length ? ` (${value.length})` : ''}<Icon n="chevd" size={14} />
      </button>
      {open && (
        <div className="dte-menu" role="listbox" aria-label="Days to expiry" aria-multiselectable="true">
          <label className="dte-row"><input type="checkbox" checked={all} onChange={() => onChange(all ? [] : opts)} /><span>Select all</span></label>
          {opts.map((d) => <label key={d} className="dte-row"><input type="checkbox" checked={value.includes(d)} onChange={() => toggle(d)} /><span>{d === 0 ? 'Expiry' : `${d} DTE`}</span></label>)}
        </div>
      )}
    </div>
  );
}

// ---------- readable text for a saved strategy ----------
const EXPIRY = { CURRENT_WEEK: 'Current week', NEXT_WEEK: 'Next week', CURRENT_MONTH: 'Current month', NEXT_MONTH: 'Next month' };
const strikeText = (s = {}) => {
  switch (s.type) {
    case 'ITM': return `ITM ${s.steps ?? 1}`;
    case 'OTM': return `OTM ${s.steps ?? 1}`;
    case 'PCT_OTM': return `${s.value}% OTM`;
    case 'PCT_SPOT_PREMIUM': return `premium ${s.value}% of underlying`;
    case 'PREMIUM_NEAREST': return `premium near ₹${s.value}`;
    case 'PREMIUM_GTE': return `premium at least ₹${s.value}`;
    case 'PREMIUM_LTE': return `premium at most ₹${s.value}`;
    case 'DELTA': return `delta near ${s.value}`;
    case 'FIXED': return `strike ${s.value}`;
    default: return 'ATM';
  }
};
const slText = (sl, what) => {
  if (!sl?.value) return '';
  const u = sl.type === 'ATR' ? ` x ATR on underlying (${sl.period || 14}, ${sl.tf || 5} min)` : sl.type === 'ATRP' ? ` x ATR on premium (${sl.period || 14}, ${sl.tf || 5} min)` : sl.type === 'RS' ? ' ₹' : sl.type === 'PTS' ? ' premium points' : sl.type === 'UPTS' ? ' underlying points' : sl.type === 'UPCT' ? '% of underlying' : '% of premium';
  return ` ${what} ${sl.value}${u}`;
};
export const legText = (l, i) => {
  const seg = l.segment === 'SPOT' ? 'Spot' : l.segment === 'FUTURE' ? `${EXPIRY[l.expiry] || 'Current month'} future` : `${EXPIRY[l.expiry] || l.expiry} option ${l.optType}`;
  const strike = l.segment === 'OPTION' ? ` ${strikeText(l.strike)}` : '';
  const tu = { PTS: ' premium points', UPTS: ' underlying points', UPCT: '% of underlying', PCT: '%' }[l.trail?.unit || 'PCT'] || '%';
  const trail = l.trail?.trigger ? `, trail SL by ${l.trail.step || '?'}${tu} for every ${l.trail.trigger}${tu}` : '';
  const ind = l.trailInd?.type ? `, ${l.trailInd.type === 'CHANDELIER' ? 'Chandelier' : 'Supertrend'} trailing stop (${l.trailInd.period || ''}, ${l.trailInd.mult || ''})` : '';
  const re = l.reentry?.on && l.reentry.on !== 'NONE' ? `, re-entry ${l.reentry.on.toLowerCase().replace('_', ' ')} x${l.reentry.count || 1}` : '';
  return `Leg${i + 1}: ${l.action === 'BUY' ? 'Buy' : 'Sell'} ${seg}${strike} ${l.lots || 1} lot${(l.lots || 1) > 1 ? 's' : ''}${slText(l.sl, 'with stoploss')}${slText(l.tp, 'target')}${trail}${ind}${re}`;
};
const indText = (d) => {
  const p = d.params || {}, bits = Object.entries(p).map(([k, v]) => `${k} ${Array.isArray(v) ? v.join('/') : v}`);
  return { name: d.name || d.type, type: d.type, interval: d.interval ? INTERVAL_LABEL[d.interval] || d.interval + ' min' : null, params: bits.join(', ') };
};

const Row = ({ k, children }) => <div className="vd-row"><span className="k">{k}</span><span className="v">{children}</span></div>;
const Sec = ({ title, children }) => <section className="vd-sec"><h4>{title}</h4>{children}</section>;

// ---------- View details modal ----------
export function DetailsModal({ run, meta, onClose }) {
  const d = run.def || {}, rules = meta?.rules || [], t = d.trade || {}, tg = d.targets || {}, f = d.features || {};
  const inds = (d.indicators || []).map(indText);
  const adv = [];
  if (f.trailingSL) adv.push('Trailing stop loss');
  if (f.reEntry) adv.push('Re-entry');
  if (f.reExecute) adv.push(`Re-execute (up to ${d.reExecute?.count || 1} times)`);
  (d.cases || []).forEach((c) => { if (c.moveSlToCost) adv.push(`${c.name}: move SL to cost`); });
  if (tg.txn?.sl) adv.push(`Per-trade stoploss ${tg.txn.sl.value} ${tg.txn.sl.unit === 'PCT' ? '%' : tg.txn.sl.unit === 'RS' ? '₹' : 'points'}`);
  if (tg.txn?.tp) adv.push(`Per-trade target ${tg.txn.tp.value} ${tg.txn.tp.unit === 'PCT' ? '%' : tg.txn.tp.unit === 'RS' ? '₹' : 'points'}`);
  if (tg.daily?.sl) adv.push(`Daily max loss ${inr(tg.daily.sl.value)}`);
  if (tg.daily?.tp) adv.push(`Daily target ${inr(tg.daily.tp.value)}`);
  const expiries = [...new Set((d.cases || []).flatMap((c) => (c.legs || []).filter((l) => l.segment !== 'SPOT').map((l) => EXPIRY[l.expiry] || l.expiry)))];
  return (
    <Sheet title="Run details" onClose={onClose} wide>
      <div className="vd">
        <Sec title="Run">
          <Row k="Run type">{run.kind === 'pine' ? 'TradingView' : 'Historic'}</Row>
          <Row k="Start date">{meta?.from || d.range?.from}</Row><Row k="End date">{meta?.to || d.range?.to}</Row>
          <Row k="Run name">{run.name}</Row>
          <Row k="Candle type">{INTERVAL_LABEL[d.interval] || (d.interval ? d.interval + ' min' : '-')} candle size</Row>
        </Sec>
        <Sec title="Instrument details"><Row k="Instrument">{d.underlying || meta?.underlying}</Row><Row k="Capital">{inr(d.capital)}</Row><Row k="Slippage">{d.slippagePct || 0}%</Row><Row k="Capital limit">{d.capitalLimit ? 'On' : 'Off (fixed lots)'}</Row></Sec>
        {inds.length > 0 && <Sec title="Indicators"><div className="tablewrap"><table className="t"><thead><tr><th>Name</th><th>Type</th><th>Settings</th><th>Candles</th></tr></thead>
          <tbody>{inds.map((x, i) => <tr key={i}><td><b>{x.name}</b></td><td>{x.type}</td><td>{x.params || '-'}</td><td>{x.interval || 'Same as strategy'}</td></tr>)}</tbody></table></div></Sec>}
        {(d.cases || []).map((c, ci) => (
          <Sec key={ci} title={`Condition ${ci + 1}: ${c.name}`}>
            <Row k="Entry when">{(rules[ci]?.entry && rules[ci].entry !== 'Empty') ? rules[ci].entry : <span className="faint">At the start of the trading window</span>}</Row>
            <Row k="Exit when">{(rules[ci]?.exit && rules[ci].exit !== 'Empty') ? rules[ci].exit : <span className="faint">At the end of the trading window</span>}</Row>
            <Row k="Legs"><span className="vd-legs">{(c.legs || []).map((l, i) => <span key={i}>{legText(l, i)}</span>)}</span></Row>
          </Sec>
        ))}
        <Sec title="Advanced options">{adv.length ? <ul className="vd-list">{adv.map((a, i) => <li key={i}>{a}</li>)}</ul> : <span className="faint">None switched on</span>}</Sec>
        <Sec title="Expiry and timing">
          <Row k="Expiry">{expiries.length ? expiries.join(', ') : 'Not used'}</Row>
          <Row k="Strategy type">{t.type === 'POSITIONAL' ? 'Positional' : 'Intraday'}</Row>
          <Row k="Trade during">{t.from || '09:15'} to {t.to || '15:14'}</Row>
          <Row k="Max transactions per day">{t.maxTransactionsPerDay || 1}</Row>
          {!!t.exitDaysBeforeExpiry && <Row k="Exit before expiry">{t.exitDaysBeforeExpiry} day(s)</Row>}
          <Row k="IV model">{d.iv?.mode === 'FIXED' ? `Fixed ${d.iv.value}%` : 'India VIX based'}</Row>
          <Row k="Charges">{d.costs?.enabled === false ? 'Off' : 'Included'}</Row>
        </Sec>
      </div>
    </Sheet>
  );
}

// ---------- Day-wise P&L calendar ----------
const MN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function DayCalendar({ days }) {
  const { months, maxAbs } = useMemo(() => {
    const by = new Map(); let mx = 1;
    for (const x of days || []) { const k = x.date.slice(0, 7); if (!by.has(k)) by.set(k, new Map()); by.get(k).set(x.date, x.pnl); mx = Math.max(mx, Math.abs(x.pnl)); }
    const keys = [...by.keys()].sort();
    return { maxAbs: mx, months: keys.map((k) => ({ key: k, map: by.get(k) })) };
  }, [days]);
  if (!months.length) return <div className="faint">No trading days to show.</div>;
  const shade = (v) => (v == null ? undefined : { background: `color-mix(in srgb, ${v >= 0 ? 'var(--up)' : 'var(--down)'} ${Math.round(18 + 72 * Math.min(1, Math.abs(v) / maxAbs))}%, var(--surface))` });
  return (
    <div>
      <div className="dcal">
        {months.map((m) => {
          const [y, mo] = m.key.split('-').map(Number), first = new Date(Date.UTC(y, mo - 1, 1)), len = new Date(Date.UTC(y, mo, 0)).getUTCDate(), lead = (first.getUTCDay() + 6) % 7;
          const total = [...m.map.values()].reduce((a, b) => a + b, 0);
          return (
            <div key={m.key} className="dcal-m">
              <div className="dcal-h"><b>{MN[mo - 1]} {y}</b><span className={'num ' + tone(total)}>{signedInr(total)}</span></div>
              <div className="dcal-g" role="grid" aria-label={`${MN[mo - 1]} ${y} daily profit and loss`}>
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w, i) => <i key={'w' + i} className="dcal-w">{w}</i>)}
                {Array.from({ length: lead }, (_, i) => <i key={'l' + i} />)}
                {Array.from({ length: len }, (_, i) => {
                  const date = `${m.key}-${String(i + 1).padStart(2, '0')}`, v = m.map.get(date);
                  return <i key={date} className={'dcal-c' + (v == null ? '' : ' has')} style={shade(v)} title={v == null ? date : `${date}: ${signedInr(v)}`}>{i + 1}</i>;
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="dcal-scale" aria-hidden="true"><span>Loss {inr(maxAbs)}</span><i /><span>Profit {inr(maxAbs)}</span></div>
    </div>
  );
}

// ---------- P&L by day / month / year (used by Portfolio) ----------
export function PnlPeriods({ days }) {
  const [kind, setKind] = useState('day');
  const rows = useMemo(() => {
    const len = kind === 'day' ? 10 : kind === 'month' ? 7 : 4, m = new Map();
    for (const x of days || []) { const k = x.date.slice(0, len), r = m.get(k) || { key: k, pnl: 0, days: 0, win: 0 }; r.pnl += x.pnl; r.days++; if (x.pnl > 0) r.win++; m.set(k, r); }
    return [...m.values()].sort((a, b) => b.key.localeCompare(a.key));
  }, [days, kind]);
  return (
    <section className="panel mb">
      <div className="row between wrap mb"><h3>P&amp;L by day, month and year</h3><Seg value={kind} onChange={setKind} options={[{ v: 'day', l: 'Day' }, { v: 'month', l: 'Month' }, { v: 'year', l: 'Year' }]} /></div>
      {kind === 'day' && <div className="mb"><DayCalendar days={days} /></div>}
      <div className="tablewrap" style={{ maxHeight: 320, overflowY: 'auto' }}><table className="t">
        <thead><tr><th>{kind === 'day' ? 'Date' : kind === 'month' ? 'Month' : 'Year'}</th>{kind !== 'day' && <th className="r">Trading days</th>}{kind !== 'day' && <th className="r">Profit days</th>}<th className="r">Net P&amp;L</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key}><td>{r.key}</td>{kind !== 'day' && <td className="r num">{r.days}</td>}{kind !== 'day' && <td className="r num">{r.win}</td>}<td className={'r num ' + tone(r.pnl)} style={{ fontWeight: 600 }}>{signedInr(r.pnl)}</td></tr>)}</tbody></table></div>
    </section>
  );
}
