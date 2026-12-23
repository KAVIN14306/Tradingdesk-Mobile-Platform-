// Extra series for entry / exit conditions that need more than the underlying's own candles:
//   future = last price of the near-month future, oi = its open interest.
// Real data is used where the exchange master still lists a future that traded at that time (Angel One only lists contracts that
// have not expired). Where a candle has no real future price, the price is modelled as spot plus cost of carry; open interest is
// never invented for real data, so those candles are left empty (the condition is simply false there).
import * as I from '../data/instruments.js';
import { expiryFor } from '../lib/expiry.js';
import { istDate } from '../lib/indicators.js';

const CARRY = 0.065; // annual cost of carry used for the modelled future price
export const operandTypes = (g, out = new Set()) => { for (const c of g?.conditions || []) { if (c.conditions) operandTypes(c, out); else { if (c.left?.type) out.add(c.left.type); if (c.right?.type) out.add(c.right.type); } } return out; };
export function needsExtras(def) {
  const t = new Set(); for (const c of def.cases || []) { operandTypes(c.entry, t); operandTypes(c.exit, t); }
  return { future: t.has('future'), oi: t.has('oi') };
}
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

export async function buildExtras(def, { key, inst, candles, interval, deps }) {
  const need = needsExtras(def), out = { future: null, oi: null, notes: [] };
  if (!need.future && !need.oi) return out;
  const n = candles.length, fut = new Float64Array(n).fill(NaN), oi = new Float64Array(n).fill(NaN);
  const list = I.futuresOf?.(inst) || [], real = deps.sourceName !== 'demo';
  let realFut = 0, modFut = 0, realOi = 0;
  // which listed contract was the near-month one on each day
  const byContract = new Map();
  if (real) for (let i = 0; i < n; i++) { const d = istDate(candles[i].t), c = list.find((x) => x.expiry >= d); if (c) { let e = byContract.get(c.expiry); if (!e) byContract.set(c.expiry, (e = { c, idx: [] })); e.idx.push(i); } }
  for (const { c, idx } of byContract.values()) {
    const from = candles[idx[0]].t, to = candles[idx.at(-1)].t + interval * 60;
    const fc = new Map(); try { for (const r of await deps.getCandles(c.inst, interval, from, to)) fc.set(r.t, r.c); } catch { /* model below */ }
    let om = new Map(); if (need.oi && deps.getOi) { try { for (const r of await deps.getOi(c.inst, interval, from, to)) om.set(r.t, r.oi); } catch { /* none */ } }
    for (const i of idx) { const t = candles[i].t; if (fc.has(t)) { fut[i] = fc.get(t); realFut++; } if (om.has(t)) { oi[i] = om.get(t); realOi++; } }
  }
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(fut[i])) { const d = istDate(candles[i].t), ex = expiryFor(key, d, 'CURRENT_MONTH'); fut[i] = candles[i].c * (1 + CARRY * Math.max(0, days(d, ex)) / 365); modFut++; }
    if (!real && need.oi) oi[i] = 8e6 + 2e6 * Math.sin(i / 150) + 5e5 * Math.sin(i / 17); // simulated market only
  }
  if (need.future) { out.future = fut; out.notes.push(modFut ? `Future price: ${realFut} candles use the real near-month future, ${modFut} are modelled as spot plus cost of carry (${CARRY * 100}% a year) because that contract is no longer listed.` : 'Future price: real near-month future prices.'); }
  if (need.oi) {
    out.oi = oi;
    out.notes.push(!real ? 'Open interest is simulated because the built-in market is on.' : realOi ? `Open interest: real for ${realOi} of ${n} candles. Angel One lists open interest only for futures that have not expired, so older candles have none and conditions on open interest are false there.` : 'Open interest: no history was available for this period, so conditions on open interest are never true.');
  }
  return out;
}
