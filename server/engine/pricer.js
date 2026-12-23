// Contract selection and Black-Scholes marking used when no real option history is available.
// ("Model pricing": premiums are computed from the underlying's candles plus an implied-vol assumption.)
import { INDICES, RISK_FREE, DIV_YIELD } from '../config.js';
import * as BS from '../lib/bs.js';
import { expiryFor, yearsTo, fmtExpiry, isTradingDay } from '../lib/expiry.js';
import { istDate, dailyBars } from '../lib/indicators.js';
import { stepFor } from '../data/instruments.js';

const tick = (x) => Math.max(0.05, Math.round(x * 20) / 20);

export class ModelPricer {
  // opts: { key, iv: {mode:'VIX'|'FIXED'|'REALIZED', value, skew}, vixByTs?: Map, tradingDays?:Set<string>, candles }
  constructor(opts) {
    this.key = opts.key; this.iv = opts.iv || { mode: 'FIXED', value: 14 }; this.skew = this.iv.skew ?? 0.8;
    this.vixByTs = opts.vixByTs || null; this.tradingDays = opts.tradingDays || null; if (this.tradingDays?.size) { const d = [...this.tradingDays].sort(); this.tdMin = d[0]; this.tdMax = d.at(-1); }
    this.lot = opts.lot ?? INDICES[opts.key]?.lot ?? 1;
    this.stockFactor = INDICES[opts.key] ? 1 : 1.7;
    this.dayIv = new Map(); this.lastVix = null;
    if (this.iv.mode === 'REALIZED' && opts.candles) this.buildRealized(opts.candles);
  }
  // Days with data decide holidays inside the tested range. Outside it (for example the expiry date just after the last tested day) the exchange calendar decides, so an expiry is never moved back to the last day of the range.
  isTrading = (s) => (this.tradingDays && this.tdMin && s >= this.tdMin && s <= this.tdMax ? this.tradingDays.has(s) : isTradingDay(s));
  buildRealized(candles) {
    const { map, order } = dailyBars(candles), closes = order.map((d) => map.get(d).c);
    order.forEach((d, i) => {
      const lo = Math.max(1, i - 19); let m = 0, n = 0; const rs = [];
      for (let k = lo; k <= i - 1; k++) rs.push(Math.log(closes[k] / closes[k - 1]));
      n = rs.length; if (n < 5) { this.dayIv.set(this.dateOfDay(d), (this.iv.value || 14) / 100); return; }
      m = rs.reduce((a, b) => a + b, 0) / n; const v = rs.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1);
      this.dayIv.set(this.dateOfDay(d, candles), Math.min(0.6, Math.max(0.09, Math.sqrt(v * 252) * 1.12)));
    });
  }
  dateOfDay(d) { return new Date(d * 86400 * 1000).toISOString().slice(0, 10); }
  atmIv(ts) {
    if (this.iv.mode === 'VIX' && this.vixByTs) {
      const m0 = ts - (ts % 60), v = this.vixByTs.get(ts) ?? this.vixByTs.get(m0) ?? this.vixByTs.get(m0 - 60) ?? this.lastVix;
      if (v) { this.lastVix = v; return (v / 100) * this.stockFactor; }
    }
    if (this.iv.mode === 'REALIZED') { const v = this.dayIv.get(istDate(ts)); if (v) return v * (INDICES[this.key] ? 1 : 1.2); }
    return ((this.iv.value || 14) / 100) * (INDICES[this.key] ? 1 : 1.0);
  }
  expiryOf(kind, ts) { return expiryFor(this.key, istDate(ts), kind, this.isTrading); }
  // Real option prices carry a term structure against India VIX: options in expiry week cost much more than VIX implies (about 1.8x at 9:20 on expiry day and 5-6x in its last minutes, 1.25x the day before) and later weeks sit near 0.95x. Applied in VIX mode only, fitted on Quantman NIFTY runs.
  // Implied vol also drifts about 5% below VIX from open to close (the Quantman exits at 15:15 sit about 4-5% under the entries).
  termFactor(T, ts) {
    if (this.iv.mode !== 'VIX' || !this.vixByTs || this.iv.term === false) return 1;
    const d = T * 365, sod = ts == null ? 0 : (((ts + 19800) % 86400) - 33300) / 22500, intra = 1 - 0.09 * Math.min(1, Math.max(0, sod));
    return Math.min(7, 0.95 + 1.05 * Math.exp(-d / 0.9) + 3.5 * Math.exp(-d / 0.0735)) * intra;
  }
  premium(optType, spot, strike, expiry, ts) {
    const T = yearsTo(expiry, ts);
    if (T <= 0) return Math.max(0, optType === 'CE' ? spot - strike : strike - spot);
    const iv = BS.smileIv(this.atmIv(ts) * this.termFactor(T, ts), spot, strike, this.skew);
    return tick(BS.price(optType, spot, strike, T, iv));
  }
  delta(optType, spot, strike, expiry, ts) {
    const T = yearsTo(expiry, ts); if (T <= 0) return 0;
    return BS.greeks(optType, spot, strike, T, BS.smileIv(this.atmIv(ts) * this.termFactor(T, ts), spot, strike, this.skew)).delta;
  }
  future(spot, ts, expiry) { const T = yearsTo(expiry, ts); return Math.round(spot * Math.exp((RISK_FREE - DIV_YIELD) * T) * 20) / 20; }

  // pick contract for a leg definition
  resolve(leg, spot, ts) {
    const date = istDate(ts);
    if (leg.segment === 'SPOT') return { kind: 'SPOT', label: `${this.key} SPOT`, lot: 1 };
    if (leg.segment === 'FUTURE') { const expiry = expiryFor(this.key, date, leg.expiry === 'NEXT_MONTH' ? 'NEXT_MONTH' : 'CURRENT_MONTH', this.isTrading); return { kind: 'FUT', expiry, label: `${this.key} ${fmtExpiry(expiry)} FUT`, lot: this.lot }; }
    const expiry = this.expiryOf(leg.expiry || 'CURRENT_WEEK', ts);
    const step = stepFor(this.key, spot), atm = Math.round(spot / step) * step, ot = leg.optType === 'PE' ? 'PE' : 'CE';
    const sel = leg.strike || { type: 'ATM' }, n = Number(sel.steps) || 0;
    const dir = ot === 'CE' ? 1 : -1; // +1 = higher strikes are OTM
    let strike = atm;
    switch (sel.type) {
      case 'ITM': strike = atm - dir * n * step; break;
      case 'OTM': strike = atm + dir * n * step; break;
      case 'FIXED': strike = Number(sel.value); break;
      case 'PCT_OTM': strike = Math.round((spot * (1 + (dir * Number(sel.value || 0)) / 100)) / step) * step; break;
      case 'PREMIUM_NEAREST': case 'PREMIUM_GTE': case 'PREMIUM_LTE': case 'PCT_SPOT_PREMIUM': {
        // PCT_SPOT_PREMIUM: the target premium is `value` % of the underlying (1% of 25000 = 250). Every strike (ITM, ATM, OTM) is compared, nearest premium wins.
        const target = sel.type === 'PCT_SPOT_PREMIUM' ? (spot * Number(sel.value || 0)) / 100 : Number(sel.value || 0); let best = null;
        for (let k = -60; k <= 60; k++) {
          const s = atm + k * step, p = this.premium(ot, spot, s, expiry, ts), diff = Math.abs(p - target);
          if (sel.type === 'PREMIUM_GTE' && p < target) continue; if (sel.type === 'PREMIUM_LTE' && p > target) continue;
          if (!best || diff < best.diff) best = { s, diff };
        }
        strike = best ? best.s : atm; break;
      }
      case 'DELTA': {
        const target = Math.abs(Number(sel.value || 0.3)); let best = null;
        for (let k = -60; k <= 60; k++) { const s = atm + k * step, d = Math.abs(this.delta(ot, spot, s, expiry, ts)), diff = Math.abs(d - target); if (!best || diff < best.diff) best = { s, diff }; }
        strike = best ? best.s : atm; break;
      }
      default: strike = atm;
    }
    return { kind: 'OPT', optType: ot, strike, expiry, label: `${this.key} ${fmtExpiry(expiry)} ${strike} ${ot}`, lot: this.lot };
  }
  mark(c, spot, ts) {
    if (c.kind === 'SPOT') return spot;
    if (c.kind === 'FUT') return this.future(spot, ts, c.expiry);
    return this.premium(c.optType, spot, c.strike, c.expiry, ts);
  }
  // used by the runner to know if a contract has expired at ts
  isExpired(c, ts) { return c.expiry ? yearsTo(c.expiry, ts) <= 0 : false; }
}
