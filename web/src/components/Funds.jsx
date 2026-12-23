import { useEffect, useState } from 'react';
import { get, post } from '../lib/api.js';
import { inr } from '../lib/fmt.js';
import { useDebounced } from './ui.jsx';

// What the account has free and what an order (or a set of legs) needs. items: [{ instId, side:'BUY'|'SELL', qty, price? }]
// Buyers pay the premium; for sellers the amount is an estimate because the exchange margin depends on the whole portfolio.
export function FundsBox({ items, compact = false }) {
  const key = JSON.stringify((items || []).map((i) => [i.instId, i.side, i.qty, i.price || 0])), dk = useDebounced(key, 350);
  const [r, setR] = useState(null), [err, setErr] = useState(false);
  useEffect(() => {
    let on = true; const list = JSON.parse(dk);
    if (!list.length) { setR(null); return undefined; }
    post('/trade/required', { items: list.map(([instId, side, qty, price]) => ({ instId, side, qty, price: price || undefined })) }).then((x) => { if (on) { setR(x); setErr(false); } }).catch(() => on && setErr(true));
    return () => { on = false; };
  }, [dk]);
  if (!items?.length) return null;
  if (!r) return <div className="help">{err ? 'Could not read the account balance right now.' : 'Checking balance...'}</div>;
  const short = r.shortfall > 0, buyOnly = r.margin === 0;
  return (
    <div className="funds-box" role="group" aria-label="Funds">
      <div className="fb-row"><span>Available balance</span><b className="num">{r.available != null ? inr(r.available) : 'Not available'}</b></div>
      <div className="fb-row"><span>{buyOnly ? 'Required (premium)' : r.premium ? 'Required (premium + margin, approx.)' : 'Required margin (approx.)'}</span><b className={'num' + (short ? ' bad' : '')}>{inr(r.required)}</b></div>
      {short && <div className="fb-warn">Short by {inr(r.shortfall)}. Add funds or reduce the quantity.</div>}
      {!compact && r.approx && <div className="help" style={{ marginTop: 4 }}>Margin for sold options is an estimate. Your broker's final margin depends on your other positions, and a hedged spread usually needs less.</div>}
    </div>
  );
}

// Small "Available" chip for the top bar. Refreshes while the tab is visible.
export function FundsChip() {
  const [f, setF] = useState(null);
  useEffect(() => {
    let on = true, t = null;
    const load = () => { if (document.hidden) return; get('/trade/funds').then((x) => on && setF(x)).catch(() => {}); };
    load(); t = setInterval(load, 20000); document.addEventListener('visibilitychange', load);
    return () => { on = false; clearInterval(t); document.removeEventListener('visibilitychange', load); };
  }, []);
  if (!f || f.available == null) return null;
  return <span className="funds-chip" title={f.real ? `Free funds in your ${f.broker} account` : 'Free virtual funds in your paper account'}><span className="muted">{f.real ? 'Funds' : 'Paper funds'}</span> <b className="num">{inr(f.available)}</b></span>;
}
