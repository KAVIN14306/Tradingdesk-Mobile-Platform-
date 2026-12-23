// Black-Scholes pricing, Greeks, implied volatility, payoff helpers.
import { RISK_FREE, DIV_YIELD } from '../config.js';

const SQRT2PI = Math.sqrt(2 * Math.PI);
export const pdf = (x) => Math.exp(-0.5 * x * x) / SQRT2PI;
export function cdf(x) {
  // Abramowitz-Stegun 7.1.26 via erf, accuracy ~1e-7
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}

// type: 'CE' | 'PE'. T in years. sigma as decimal (0.14).
export function price(type, S, K, T, sigma, r = RISK_FREE, q = DIV_YIELD) {
  if (T <= 0 || sigma <= 0) return type === 'CE' ? Math.max(0, S - K) : Math.max(0, K - S);
  const sq = sigma * Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r - q + 0.5 * sigma * sigma) * T) / sq;
  const d2 = d1 - sq;
  const df = Math.exp(-r * T), dq = Math.exp(-q * T);
  return type === 'CE' ? S * dq * cdf(d1) - K * df * cdf(d2) : K * df * cdf(-d2) - S * dq * cdf(-d1);
}

// Greeks: theta per calendar day, vega per 1 vol point (1%), rho per 1%.
export function greeks(type, S, K, T, sigma, r = RISK_FREE, q = DIV_YIELD) {
  if (T <= 0 || sigma <= 0) {
    const itm = type === 'CE' ? S > K : S < K;
    return { delta: itm ? (type === 'CE' ? 1 : -1) : 0, gamma: 0, theta: 0, vega: 0, rho: 0 };
  }
  const sq = sigma * Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r - q + 0.5 * sigma * sigma) * T) / sq;
  const d2 = d1 - sq;
  const df = Math.exp(-r * T), dq = Math.exp(-q * T);
  const nd1 = pdf(d1);
  const gamma = (dq * nd1) / (S * sq);
  const vega = (S * dq * nd1 * Math.sqrt(T)) / 100;
  let delta, theta, rho;
  if (type === 'CE') {
    delta = dq * cdf(d1);
    theta = (-(S * dq * nd1 * sigma) / (2 * Math.sqrt(T)) - r * K * df * cdf(d2) + q * S * dq * cdf(d1)) / 365;
    rho = (K * T * df * cdf(d2)) / 100;
  } else {
    delta = -dq * cdf(-d1);
    theta = (-(S * dq * nd1 * sigma) / (2 * Math.sqrt(T)) + r * K * df * cdf(-d2) - q * S * dq * cdf(-d1)) / 365;
    rho = (-K * T * df * cdf(-d2)) / 100;
  }
  return { delta, gamma, theta, vega, rho };
}

export function impliedVol(type, S, K, T, mkt, r = RISK_FREE, q = DIV_YIELD) {
  if (T <= 0 || mkt <= 0) return NaN;
  const intrinsic = type === 'CE' ? Math.max(0, S * Math.exp(-q * T) - K * Math.exp(-r * T)) : Math.max(0, K * Math.exp(-r * T) - S * Math.exp(-q * T));
  if (mkt < intrinsic - 1e-6) return NaN;
  let lo = 0.01, hi = 3;
  if (price(type, S, K, T, hi, r, q) < mkt) return NaN;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (price(type, S, K, T, mid, r, q) > mkt) hi = mid; else lo = mid;
    if (hi - lo < 1e-5) break;
  }
  return (lo + hi) / 2;
}

// Smile used by the model when no market IV is available. m = ln(K/S).
export function smileIv(atmIv, S, K, skew = 0.8) {
  const m = Math.log(K / S);
  return Math.max(0.03, atmIv * (1 + skew * (-3 * m + 25 * m * m)));
}

// ---- Strategy payoff helpers (legs: {type:'CE'|'PE'|'FUT', strike, side:+1|-1, qty, premium, iv?, expiryT?}) ----
export function legExpiryValue(leg, S) {
  if (leg.type === 'FUT') return S - leg.strike; // strike = entry price for futures
  return leg.type === 'CE' ? Math.max(0, S - leg.strike) : Math.max(0, leg.strike - S);
}
export function payoffAtExpiry(legs, S) {
  let v = 0;
  for (const l of legs) v += l.side * l.qty * (legExpiryValue(l, S) - (l.type === 'FUT' ? 0 : l.premium));
  return v;
}
// value now (T+0 style): daysForward moves time; ivShift adds vol points (decimal)
export function payoffAtTime(legs, S, daysForward = 0, ivShift = 0) {
  let v = 0;
  for (const l of legs) {
    if (l.type === 'FUT') { v += l.side * l.qty * (S - l.strike); continue; }
    const T = Math.max(0, (l.T ?? 0) - daysForward / 365);
    const iv = Math.max(0.01, (l.iv ?? 0.15) + ivShift);
    v += l.side * l.qty * (price(l.type, S, l.strike, T, iv) - l.premium);
  }
  return v;
}
export function strategyGreeks(legs, S, ivShift = 0) {
  const g = { delta: 0, gamma: 0, theta: 0, vega: 0 };
  for (const l of legs) {
    if (l.type === 'FUT') { g.delta += l.side * l.qty; continue; }
    const x = greeks(l.type, S, l.strike, l.T ?? 0, Math.max(0.01, (l.iv ?? 0.15) + ivShift));
    g.delta += l.side * l.qty * x.delta; g.gamma += l.side * l.qty * x.gamma;
    g.theta += l.side * l.qty * x.theta; g.vega += l.side * l.qty * x.vega;
  }
  return g;
}
// Sample payoff, find breakevens / max profit / max loss / probability of profit (lognormal, risk-neutral).
export function analyseStrategy(legs, S, opts = {}) {
  const lo = opts.lo ?? S * 0.85, hi = opts.hi ?? S * 1.15, n = opts.n ?? 600;
  const xs = [], ys = [];
  for (let i = 0; i <= n; i++) { const x = lo + ((hi - lo) * i) / n; xs.push(x); ys.push(payoffAtExpiry(legs, x)); }
  const be = [];
  for (let i = 1; i < xs.length; i++) {
    if ((ys[i - 1] < 0 && ys[i] >= 0) || (ys[i - 1] > 0 && ys[i] <= 0)) {
      const t = ys[i - 1] / (ys[i - 1] - ys[i]);
      be.push(xs[i - 1] + t * (xs[i] - xs[i - 1]));
    }
  }
  // unbounded detection: slope at the far ends
  const slopeHi = (ys[n] - ys[n - 5]) / (xs[n] - xs[n - 5]), slopeLo = (ys[5] - ys[0]) / (xs[5] - xs[0]);
  const maxP = Math.max(...ys), minP = Math.min(...ys);
  const unboundedProfit = slopeHi > 1e-6 || slopeLo < -1e-6;
  const unboundedLoss = slopeHi < -1e-6 || slopeLo > 1e-6;
  // probability of profit with representative ATM iv and shortest T
  const T = Math.max(1 / 365, Math.min(...legs.filter((l) => l.T != null).map((l) => l.T)) || 7 / 365);
  const iv = opts.iv ?? (legs.find((l) => l.iv)?.iv || 0.15);
  const mu = (RISK_FREE - DIV_YIELD - 0.5 * iv * iv) * T, sd = iv * Math.sqrt(T);
  let pop = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1];
    if ((ys[i] + ys[i + 1]) / 2 > 0) pop += cdf((Math.log(b / S) - mu) / sd) - cdf((Math.log(a / S) - mu) / sd);
  }
  if (xs[0] > 0 && ys[0] > 0) pop += cdf((Math.log(xs[0] / S) - mu) / sd);
  if (ys[n] > 0) pop += 1 - cdf((Math.log(xs[n] / S) - mu) / sd);
  return { breakevens: be, maxProfit: unboundedProfit ? Infinity : maxP, maxLoss: unboundedLoss ? -Infinity : minP, pop: Math.max(0, Math.min(1, pop)) };
}
