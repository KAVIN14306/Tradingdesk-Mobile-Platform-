import { useMemo, useState } from 'react';
import { compact, num } from '../lib/fmt.js';

// Sum of open interest over 7 strikes: ITM3, ITM2, ITM1, ATM, OTM1, OTM2, OTM3 (the same strikes for calls and puts).
// Calls are ITM below the ATM strike, puts are ITM above it.
// OI difference D = (COI - POI) / ((COI + POI) / 2) * 100. Positive = call OI dominance, negative = put OI dominance.
// Bands are starting values, not validated trading levels. Edit BANDS to tune them (percent, absolute value of D).
const BANDS = { balanced: 2, weak: 5, moderate: 10 };
const N = 3;

export function oiBalance(rows, atm) {
  if (!rows?.length) return null;
  let i = rows.findIndex((r) => r.strike === atm);
  if (i < 0) i = rows.reduce((b, r, k) => (Math.abs(r.strike - atm) < Math.abs(rows[b].strike - atm) ? k : b), 0); // atm not listed: use the nearest strike
  const pick = rows.slice(Math.max(0, i - N), i + N + 1);
  const tag = (r, k, itmBelow) => { const d = pick.indexOf(r) - Math.min(N, i); return d === 0 ? 'ATM' : (d < 0) === itmBelow ? 'ITM' + Math.abs(d) : 'OTM' + Math.abs(d); };
  const lines = pick.map((r) => ({ strike: r.strike, ceTag: tag(r, 'CE', true), peTag: tag(r, 'PE', false), ce: r.CE?.oi || 0, pe: r.PE?.oi || 0, ceChg: r.CE?.oiChange || 0, peChg: r.PE?.oiChange || 0 }));
  const sum = (f) => lines.reduce((a, l) => a + l[f], 0);
  const ce = sum('ce'), pe = sum('pe'), ceChg = sum('ceChg'), peChg = sum('peChg');
  const d = ce + pe ? ((ce - pe) / ((ce + pe) / 2)) * 100 : 0;
  const a = Math.abs(d), side = d > 0 ? 'call' : 'put';
  const view = !(ce + pe) ? 'none' : a < BANDS.balanced ? 'balanced' : (a < BANDS.weak ? 'weak ' : a < BANDS.moderate ? 'moderate ' : 'strong ') + side;
  return { lines, ce, pe, ceChg, peChg, ratio: ce ? pe / ce : null, view, d, complete: lines.length === N * 2 + 1 };
}

const LEVEL = { weak: 'Weak', moderate: 'Moderate', strong: 'Strong' };
function verdict(view) {
  if (view === 'none') return ['No data', '', 'Open interest is not available for these strikes yet.'];
  if (view === 'balanced') return ['Balanced', '', 'Call and put OI are within 2% of each other, so neither side is clearly ahead.'];
  const [lvl, side] = view.split(' ');
  return [LEVEL[lvl] + ' ' + (side === 'call' ? 'Call' : 'Put') + ' OI dominance', side === 'call' ? 'down' : 'up',
    side === 'call' ? 'Call OI is higher, which usually means call writers are capping the levels above.' : 'Put OI is higher, which usually means put writers are defending the levels below.'];
}

export default function OiBalance({ rows, atm, perLot = 1 }) {
  const [open, setOpen] = useState(false);
  const b = useMemo(() => oiBalance(rows, atm), [rows, atm]);
  if (!b) return null;
  const [label, tn, why] = verdict(b.view);
  const q = (v) => compact(v / perLot);
  const share = b.ce + b.pe ? (b.ce / (b.ce + b.pe)) * 100 : 50;
  return (
    <section className={'panel oib mb oib-' + (b.view)} aria-label="Combined open interest of 7 strikes around the ATM">
      <div className="head">
        <h3>OI balance, 7 strikes around ATM</h3>
        <span className={'oib-verdict ' + tn} role="status">{label}</span>
      </div>
      <div className="oib-grid">
        <div className="oib-side"><span className="muted">Call OI total</span><b className="num" style={{ color: 'var(--call)' }}>{q(b.ce)}</b><small className={'num ' + (b.ceChg > 0 ? 'up' : b.ceChg < 0 ? 'down' : '')}>{b.ceChg > 0 ? '+' : ''}{q(b.ceChg)} today</small></div>
        <div className="oib-mid"><div className="oib-bar" aria-hidden="true"><i className="c" style={{ width: share + '%' }} /><i className="p" style={{ width: 100 - share + '%' }} /></div><small className="muted num">OI difference {b.d > 0 ? '+' : ''}{num(b.d, 1)}%{b.ratio != null ? ' · Put / Call ' + num(b.ratio, 2) : ''}</small></div>
        <div className="oib-side r"><span className="muted">Put OI total</span><b className="num" style={{ color: 'var(--put)' }}>{q(b.pe)}</b><small className={'num ' + (b.peChg > 0 ? 'up' : b.peChg < 0 ? 'down' : '')}>{b.peChg > 0 ? '+' : ''}{q(b.peChg)} today</small></div>
      </div>
      <p className="oib-why">{why} This measures positioning, not a trade signal: call dominance is not automatically bearish and put dominance is not automatically bullish.{!b.complete && ' Fewer than 7 strikes are loaded around the ATM, so the totals cover what is available.'}</p>
      <button type="button" className="btn ghost xs" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide strike details' : 'Show strike details'}</button>
      {open && (
        <div className="oib-table"><table className="t"><thead><tr><th>Strike</th><th>Call</th><th className="num">Call OI</th><th>Put</th><th className="num">Put OI</th></tr></thead>
          <tbody>{b.lines.map((l) => <tr key={l.strike} className={l.ceTag === 'ATM' ? 'atm' : ''}><td className="num"><b>{l.strike}</b></td><td>{l.ceTag}</td><td className="num">{q(l.ce)}</td><td>{l.peTag}</td><td className="num">{q(l.pe)}</td></tr>)}
            <tr className="oib-total"><td><b>Total</b></td><td /><td className="num"><b>{q(b.ce)}</b></td><td /><td className="num"><b>{q(b.pe)}</b></td></tr></tbody></table></div>
      )}
    </section>
  );
}
