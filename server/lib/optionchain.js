// Option chain builder shared by the UI, the strategy builder and the forward-test pricer.
import { INDICES, RISK_FREE } from '../config.js';
import * as BS from './bs.js';
import { expiryFor, upcomingExpiries, yearsTo } from './expiry.js';
import { istDate } from './indicators.js';
import * as I from '../data/instruments.js';
import * as M from '../data/market.js';
import { demo } from '../data/demo.js';

const baseline = new Map(); // `${id}|${date}` -> first OI seen today (live mode)
const cache = new Map();

export function expiriesFor(key) {
  const t = M.now(), today = istDate(t);
  if (M.isLive()) { const e = I.expiriesFromMaster(key); if (e) return e.filter((x) => x >= today).slice(0, 14); }
  return upcomingExpiries(key, today, 8);
}

export async function buildChain(key, expiry, { range = 14 } = {}) {
  const u = I.underlyingInst(key); if (!u) throw new Error(`Unknown underlying "${key}"`);
  if (!I.isOptionable(u)) throw new Error(`${u.symbol} has no listed options`);
  const t = M.now(), today = istDate(t);
  const exps = expiriesFor(key); expiry = expiry && exps.includes(expiry) ? expiry : exps[0];
  const ck = `${key}|${expiry}|${range}`, hit = cache.get(ck);
  if (hit && Date.now() - hit.at < 900) return hit.v;
  const uq = (await M.getQuotes([u]))[u.id]; if (!uq) throw new Error('No price for ' + u.symbol);
  const spot = uq.ltp, step = I.stepFor(key, spot);
  let atm = Math.round(spot / step) * step;
  let strikes = M.isLive() ? I.strikesFromMaster(key, expiry) : null;
  if (strikes) { const ai = strikes.reduce((b, s, i) => (Math.abs(s - atm) < Math.abs(strikes[b] - atm) ? i : b), 0); strikes = strikes.slice(Math.max(0, ai - range), ai + range + 1); }
  else { strikes = []; for (let k = -range; k <= range; k++) strikes.push(atm + k * step); }
  // The ATM must be a strike that is actually in the chain (listed strikes can differ from spot rounded to the step, e.g. some stocks)
  if (strikes.length && !strikes.includes(atm)) atm = strikes.reduce((b, x) => (Math.abs(x - spot) < Math.abs(b - spot) ? x : b), strikes[0]);
  const contracts = [];
  for (const s of strikes) for (const ot of ['CE', 'PE']) { const c = I.optionContract(key, expiry, s, ot); if (c) contracts.push(c); }
  const quotes = await M.getQuotes(contracts);
  const T = yearsTo(expiry, t);
  const rows = strikes.map((s) => {
    const row = { strike: s };
    for (const ot of ['CE', 'PE']) {
      const c = I.optionContract(key, expiry, s, ot), q = c && quotes[c.id];
      if (!q) { row[ot] = null; continue; }
      const iv = BS.impliedVol(ot, spot, s, T, q.ltp);
      const g = Number.isFinite(iv) ? BS.greeks(ot, spot, s, T, iv) : { delta: NaN, gamma: NaN, theta: NaN, vega: NaN };
      let oiChange = q.oiChange;
      if (M.isLive() && q.oi != null) { const bk = `${c.id}|${today}`; if (!baseline.has(bk)) baseline.set(bk, q.oi); oiChange = q.oi - baseline.get(bk); }
      row[ot] = { id: c.id, symbol: c.symbol, ltp: q.ltp, change: q.change, changePct: q.changePct, bid: q.bid, ask: q.ask, open: q.open, high: q.high, low: q.low, volume: q.volume, oi: q.oi ?? 0, oiChange: oiChange ?? 0, iv: Number.isFinite(iv) ? iv * 100 : null, delta: g.delta, gamma: g.gamma, theta: g.theta, vega: g.vega, lot: c.lot };
    }
    return row;
  });
  // summary
  let ceOi = 0, peOi = 0, ceVol = 0, peVol = 0, ceChg = 0, peChg = 0, maxCe = null, maxPe = null;
  for (const r of rows) {
    if (r.CE) { ceOi += r.CE.oi; ceVol += r.CE.volume || 0; ceChg += r.CE.oiChange; if (!maxCe || r.CE.oi > maxCe.oi) maxCe = { strike: r.strike, oi: r.CE.oi }; }
    if (r.PE) { peOi += r.PE.oi; peVol += r.PE.volume || 0; peChg += r.PE.oiChange; if (!maxPe || r.PE.oi > maxPe.oi) maxPe = { strike: r.strike, oi: r.PE.oi }; }
  }
  let maxPain = null, best = Infinity;
  for (const k of strikes) { let pay = 0; for (const r of rows) { if (r.CE) pay += r.CE.oi * Math.max(0, k - r.strike); if (r.PE) pay += r.PE.oi * Math.max(0, r.strike - k); } if (pay < best) { best = pay; maxPain = k; } }
  const atmRow = rows.find((r) => r.strike === atm), straddle = atmRow?.CE && atmRow?.PE ? atmRow.CE.ltp + atmRow.PE.ltp : null;
  const atmIv = atmRow ? [atmRow.CE?.iv, atmRow.PE?.iv].filter((x) => x != null).reduce((a, b, _, arr) => a + b / arr.length, 0) : null;
  const out = {
    underlying: { key, id: u.id, symbol: u.symbol, spot, change: uq.change, changePct: uq.changePct }, expiry, expiries: exps, daysToExpiry: T * 365, step, atm, lot: I.lotFor(key), rows,
    summary: { ceOi, peOi, pcr: ceOi ? peOi / ceOi : null, pcrVolume: ceVol ? peVol / ceVol : null, ceOiChange: ceChg, peOiChange: peChg, maxPain, resistance: maxCe, support: maxPe, straddle, atmIv, impliedMove: straddle, impliedMovePct: straddle ? (straddle / spot) * 100 : null },
    oiChangeBasis: M.isLive() ? 'Change since this server first saw the contract today' : 'Simulated', time: t, simulated: !M.isLive(),
  };
  cache.set(ck, { at: Date.now(), v: out }); return out;
}

// Convenience for the strategy builder: price a set of contracts right now
export async function priceLegs(key, legs) {
  const t = M.now(), spot = (await M.getQuotes([I.underlyingInst(key)]))[I.underlyingInst(key).id].ltp;
  const insts = legs.map((l) => (l.type === 'FUT' ? null : I.optionContract(key, l.expiry, l.strike, l.type)));
  const q = await M.getQuotes(insts.filter(Boolean));
  return { spot, t, prices: legs.map((l, i) => { const c = insts[i]; if (!c) return { ltp: spot, iv: null }; const x = q[c.id]; const T = yearsTo(l.expiry, t); return { ltp: x?.ltp ?? null, iv: x ? BS.impliedVol(l.type, spot, l.strike, T, x.ltp) : null, id: c.id, lot: c.lot, T }; }) };
}
