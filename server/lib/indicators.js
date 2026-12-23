// Indicator library + registry. Every indicator takes (candles, params) and returns
// { outputName: Array<number|NaN> } with the same length as candles.
// The registry also describes parameters, so the UI renders its forms from it.
import { IST_OFFSET_SEC } from '../config.js';

export const istDay = (t) => Math.floor((t + IST_OFFSET_SEC) / 86400);
export const minuteOfDay = (t) => Math.floor(((t + IST_OFFSET_SEC) % 86400) / 60);
export const istDate = (t) => new Date((t + IST_OFFSET_SEC) * 1000).toISOString().slice(0, 10);
const nan = (n) => new Array(n).fill(NaN);

export function source(c, name = 'close') {
  const n = c.length, out = new Array(n);
  for (let i = 0; i < n; i++) {
    const k = c[i];
    out[i] = name === 'open' ? k.o : name === 'high' ? k.h : name === 'low' ? k.l : name === 'volume' ? k.v
      : name === 'hl2' ? (k.h + k.l) / 2 : name === 'hlc3' ? (k.h + k.l + k.c) / 3 : name === 'ohlc4' ? (k.o + k.h + k.l + k.c) / 4 : k.c;
  }
  return out;
}

export function sma(a, p) {
  const n = a.length, out = nan(n);
  let s = 0, cnt = 0;
  for (let i = 0; i < n; i++) {
    if (Number.isFinite(a[i])) { s += a[i]; cnt++; } else { s = 0; cnt = 0; continue; }
    if (cnt > p) s -= a[i - p];
    if (cnt >= p) out[i] = s / p;
  }
  return out;
}
export function ema(a, p) {
  const n = a.length, out = nan(n), k = 2 / (p + 1);
  let prev = NaN, s = 0, cnt = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i];
    if (!Number.isFinite(x)) continue;
    if (Number.isNaN(prev)) { s += x; cnt++; if (cnt === p) { prev = s / p; out[i] = prev; } continue; }
    prev = x * k + prev * (1 - k); out[i] = prev;
  }
  return out;
}
export function rma(a, p) {
  const n = a.length, out = nan(n);
  let prev = NaN, s = 0, cnt = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i];
    if (!Number.isFinite(x)) continue;
    if (Number.isNaN(prev)) { s += x; cnt++; if (cnt === p) { prev = s / p; out[i] = prev; } continue; }
    prev = (prev * (p - 1) + x) / p; out[i] = prev;
  }
  return out;
}
export function wma(a, p) {
  const n = a.length, out = nan(n), den = (p * (p + 1)) / 2;
  for (let i = p - 1; i < n; i++) {
    let s = 0, ok = true;
    for (let j = 0; j < p; j++) { const x = a[i - j]; if (!Number.isFinite(x)) { ok = false; break; } s += x * (p - j); }
    if (ok) out[i] = s / den;
  }
  return out;
}
export function hma(a, p) {
  const h = Math.max(1, Math.floor(p / 2)), sq = Math.max(1, Math.round(Math.sqrt(p)));
  const w1 = wma(a, h), w2 = wma(a, p);
  return wma(w1.map((x, i) => 2 * x - w2[i]), sq);
}
export function stdev(a, p) {
  const n = a.length, out = nan(n);
  for (let i = p - 1; i < n; i++) {
    let s = 0, ok = true;
    for (let j = 0; j < p; j++) { if (!Number.isFinite(a[i - j])) { ok = false; break; } s += a[i - j]; }
    if (!ok) continue;
    const m = s / p; let v = 0;
    for (let j = 0; j < p; j++) v += (a[i - j] - m) ** 2;
    out[i] = Math.sqrt(v / p);
  }
  return out;
}
export function highest(a, p) {
  const n = a.length, out = nan(n);
  for (let i = p - 1; i < n; i++) { let m = -Infinity; for (let j = 0; j < p; j++) m = Math.max(m, a[i - j]); out[i] = m; }
  return out;
}
export function lowest(a, p) {
  const n = a.length, out = nan(n);
  for (let i = p - 1; i < n; i++) { let m = Infinity; for (let j = 0; j < p; j++) m = Math.min(m, a[i - j]); out[i] = m; }
  return out;
}
export function trueRange(c) {
  return c.map((k, i) => (i === 0 ? k.h - k.l : Math.max(k.h - k.l, Math.abs(k.h - c[i - 1].c), Math.abs(k.l - c[i - 1].c))));
}
export function atr(c, p) { return rma(trueRange(c), p); }
export function rsi(a, p) {
  const n = a.length, up = nan(n), dn = nan(n);
  for (let i = 1; i < n; i++) { const d = a[i] - a[i - 1]; up[i] = Math.max(d, 0); dn[i] = Math.max(-d, 0); }
  const ru = rma(up.slice(1), p), rd = rma(dn.slice(1), p);
  const out = nan(n);
  for (let i = 1; i < n; i++) {
    const u = ru[i - 1], d = rd[i - 1];
    if (Number.isFinite(u) && Number.isFinite(d)) out[i] = d === 0 ? 100 : u === 0 ? 0 : 100 - 100 / (1 + u / d);
  }
  return out;
}

export function supertrend(c, p = 10, mult = 2) {
  const n = c.length, a = atr(c, p);
  const line = nan(n), dir = nan(n), up = nan(n), down = nan(n);
  let fu = NaN, fl = NaN, d = 1;
  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(a[i])) continue;
    const hl2 = (c[i].h + c[i].l) / 2;
    const bu = hl2 + mult * a[i], bl = hl2 - mult * a[i];
    const pc = i > 0 ? c[i - 1].c : c[i].c;
    fu = Number.isNaN(fu) || bu < fu || pc > fu ? bu : fu;
    fl = Number.isNaN(fl) || bl > fl || pc < fl ? bl : fl;
    if (d === -1 && c[i].c > fu) d = 1; else if (d === 1 && c[i].c < fl) d = -1;
    line[i] = d === 1 ? fl : fu; dir[i] = d;
    if (d === 1) up[i] = fl; else down[i] = fu;
  }
  return { line, direction: dir, up, down };
}

export function vwap(c, anchor = 'day') {
  const out = nan(c.length);
  let pv = 0, vv = 0, day = -1;
  for (let i = 0; i < c.length; i++) {
    const d = istDay(c[i].t);
    if (d !== day) { day = d; pv = 0; vv = 0; }
    const tp = (c[i].h + c[i].l + c[i].c) / 3, v = c[i].v || 1;
    pv += tp * v; vv += v; out[i] = pv / vv;
  }
  return out;
}

// Daily aggregates keyed by IST day number
export function dailyBars(c) {
  const map = new Map(), order = [];
  for (const k of c) {
    const d = istDay(k.t);
    let b = map.get(d);
    if (!b) { b = { day: d, o: k.o, h: k.h, l: k.l, c: k.c, v: k.v || 0 }; map.set(d, b); order.push(d); }
    else { b.h = Math.max(b.h, k.h); b.l = Math.min(b.l, k.l); b.c = k.c; b.v += k.v || 0; }
  }
  return { map, order };
}
function prevDayOf(c) {
  const { map, order } = dailyBars(c);
  const idx = new Map(order.map((d, i) => [d, i]));
  return c.map((k) => { const i = idx.get(istDay(k.t)); return i > 0 ? map.get(order[i - 1]) : null; });
}

export function pivots(c, kind = 'classic') {
  const prev = prevDayOf(c), n = c.length;
  const o = { pp: nan(n), r1: nan(n), r2: nan(n), r3: nan(n), r4: nan(n), r5: nan(n), s1: nan(n), s2: nan(n), s3: nan(n), s4: nan(n), s5: nan(n) };
  for (let i = 0; i < n; i++) {
    const p = prev[i]; if (!p) continue;
    const H = p.h, L = p.l, C = p.c, R = H - L;
    let pp = (H + L + C) / 3, r1, r2, r3, s1, s2, s3, r4, r5, s4, s5;
    if (kind === 'fibonacci') { r1 = pp + 0.382 * R; r2 = pp + 0.618 * R; r3 = pp + R; s1 = pp - 0.382 * R; s2 = pp - 0.618 * R; s3 = pp - R; }
    else if (kind === 'camarilla') { pp = (H + L + C) / 3; r1 = C + (R * 1.1) / 12; r2 = C + (R * 1.1) / 6; r3 = C + (R * 1.1) / 4; s1 = C - (R * 1.1) / 12; s2 = C - (R * 1.1) / 6; s3 = C - (R * 1.1) / 4; }
    else if (kind === 'traditional') { // same levels as TradingView's "Traditional" pivots, with R4/R5 and S4/S5
      r1 = 2 * pp - L; s1 = 2 * pp - H; r2 = pp + R; s2 = pp - R; r3 = 2 * pp + (H - 2 * L); s3 = 2 * pp - (2 * H - L);
      r4 = 3 * pp + (H - 3 * L); s4 = 3 * pp - (3 * H - L); r5 = 4 * pp + (H - 4 * L); s5 = 4 * pp - (4 * H - L);
    } else { r1 = 2 * pp - L; s1 = 2 * pp - H; r2 = pp + R; s2 = pp - R; r3 = H + 2 * (pp - L); s3 = L - 2 * (H - pp); }
    o.pp[i] = pp; o.r1[i] = r1; o.r2[i] = r2; o.r3[i] = r3; o.s1[i] = s1; o.s2[i] = s2; o.s3[i] = s3;
    if (r4 != null) { o.r4[i] = r4; o.r5[i] = r5; o.s4[i] = s4; o.s5[i] = s5; }
  }
  return o;
}
export function cpr(c) {
  const prev = prevDayOf(c), n = c.length;
  const o = { pivot: nan(n), bc: nan(n), tc: nan(n), width: nan(n), r1: nan(n), s1: nan(n) };
  for (let i = 0; i < n; i++) {
    const p = prev[i]; if (!p) continue;
    const pv = (p.h + p.l + p.c) / 3, bc = (p.h + p.l) / 2, tc = 2 * pv - bc;
    o.pivot[i] = pv; o.bc[i] = Math.min(bc, tc); o.tc[i] = Math.max(bc, tc);
    o.width[i] = (Math.abs(tc - bc) / pv) * 100; o.r1[i] = 2 * pv - p.l; o.s1[i] = 2 * pv - p.h;
  }
  return o;
}
// Opening range: high/low of the first N minutes of each session; values are NaN until the range is complete.
export function orb(c, minutes = 15, interval = 5) {
  const n = c.length, hi = nan(n), lo = nan(n), mid = nan(n), live = nan(n);
  let day = -1, h = -Infinity, l = Infinity;
  for (let i = 0; i < n; i++) {
    const d = istDay(c[i].t);
    if (d !== day) { day = d; h = -Infinity; l = Infinity; }
    const mod = minuteOfDay(c[i].t), start = 9 * 60 + 15;
    if (mod < start + minutes) { h = Math.max(h, c[i].h); l = Math.min(l, c[i].l); live[i] = 1; }
    else if (Number.isFinite(h)) { hi[i] = h; lo[i] = l; mid[i] = (h + l) / 2; live[i] = 0; }
  }
  return { high: hi, low: lo, mid, forming: live };
}
export function dayStats(c) {
  const n = c.length, o = { dayOpen: nan(n), dayHigh: nan(n), dayLow: nan(n), prevHigh: nan(n), prevLow: nan(n), prevClose: nan(n), gapPct: nan(n) };
  const prev = prevDayOf(c); let day = -1, dO = 0, dH = 0, dL = 0;
  for (let i = 0; i < n; i++) {
    const d = istDay(c[i].t);
    if (d !== day) { day = d; dO = c[i].o; dH = c[i].h; dL = c[i].l; } else { dH = Math.max(dH, c[i].h); dL = Math.min(dL, c[i].l); }
    o.dayOpen[i] = dO; o.dayHigh[i] = dH; o.dayLow[i] = dL;
    if (prev[i]) { o.prevHigh[i] = prev[i].h; o.prevLow[i] = prev[i].l; o.prevClose[i] = prev[i].c; o.gapPct[i] = ((dO - prev[i].c) / prev[i].c) * 100; }
  }
  return o;
}
export function bollinger(a, p = 20, m = 2, ma = 'SMA', vol = null) {
  const kind = String(ma || 'SMA').toUpperCase();
  const mid = kind === 'EMA' ? ema(a, p) : kind === 'SMMA' || kind === 'RMA' ? rma(a, p) : kind === 'WMA' ? wma(a, p) : kind === 'VWMA' && vol ? (() => { const pv = a.map((x, i) => x * (vol[i] || 0)), sp = sma(pv, p), sv = sma(vol, p); return sp.map((v, i) => (sv[i] > 0 ? v / sv[i] : NaN)); })() : sma(a, p), sd = stdev(a, p), n = a.length;
  const up = nan(n), lo = nan(n), width = nan(n), pb = nan(n);
  for (let i = 0; i < n; i++) if (Number.isFinite(mid[i]) && Number.isFinite(sd[i])) {
    up[i] = mid[i] + m * sd[i]; lo[i] = mid[i] - m * sd[i]; width[i] = ((up[i] - lo[i]) / mid[i]) * 100; pb[i] = up[i] === lo[i] ? 0.5 : (a[i] - lo[i]) / (up[i] - lo[i]);
  }
  return { upper: up, middle: mid, lower: lo, width, percentB: pb };
}
export function macd(a, f = 12, s = 26, sg = 9) {
  const ef = ema(a, f), es = ema(a, s), n = a.length, line = nan(n);
  for (let i = 0; i < n; i++) if (Number.isFinite(ef[i]) && Number.isFinite(es[i])) line[i] = ef[i] - es[i];
  const signal = ema(line, sg), hist = nan(n);
  for (let i = 0; i < n; i++) if (Number.isFinite(line[i]) && Number.isFinite(signal[i])) hist[i] = line[i] - signal[i];
  return { macd: line, signal, histogram: hist };
}
export function stochastic(c, k = 14, d = 3, smooth = 3) {
  const n = c.length, hh = highest(c.map((x) => x.h), k), ll = lowest(c.map((x) => x.l), k), raw = nan(n);
  for (let i = 0; i < n; i++) if (Number.isFinite(hh[i])) raw[i] = hh[i] === ll[i] ? 50 : ((c[i].c - ll[i]) / (hh[i] - ll[i])) * 100;
  const kk = smooth > 1 ? sma(raw, smooth) : raw;
  return { k: kk, d: sma(kk, d) };
}
export function adx(c, p = 14) {
  const n = c.length, pdm = nan(n), mdm = nan(n);
  for (let i = 1; i < n; i++) {
    const up = c[i].h - c[i - 1].h, dn = c[i - 1].l - c[i].l;
    pdm[i] = up > dn && up > 0 ? up : 0; mdm[i] = dn > up && dn > 0 ? dn : 0;
  }
  const tr = rma(trueRange(c).map((x, i) => (i === 0 ? NaN : x)), p), sp = rma(pdm, p), sm = rma(mdm, p);
  const pdi = nan(n), mdi = nan(n), dx = nan(n);
  for (let i = 0; i < n; i++) if (Number.isFinite(tr[i]) && tr[i] > 0) {
    pdi[i] = (100 * sp[i]) / tr[i]; mdi[i] = (100 * sm[i]) / tr[i];
    const s = pdi[i] + mdi[i]; dx[i] = s === 0 ? 0 : (100 * Math.abs(pdi[i] - mdi[i])) / s;
  }
  return { adx: rma(dx, p), plusDI: pdi, minusDI: mdi };
}
export function cci(c, p = 20) {
  const tp = source(c, 'hlc3'), m = sma(tp, p), out = nan(c.length);
  for (let i = p - 1; i < c.length; i++) {
    let d = 0; for (let j = 0; j < p; j++) d += Math.abs(tp[i - j] - m[i]);
    d /= p; out[i] = d === 0 ? 0 : (tp[i] - m[i]) / (0.015 * d);
  }
  return out;
}
export function mfi(c, p = 14) {
  const tp = source(c, 'hlc3'), n = c.length, out = nan(n);
  for (let i = p; i < n; i++) {
    let pos = 0, neg = 0;
    for (let j = 0; j < p; j++) { const k = i - j, f = tp[k] * (c[k].v || 1); if (tp[k] > tp[k - 1]) pos += f; else if (tp[k] < tp[k - 1]) neg += f; }
    out[i] = neg === 0 ? 100 : 100 - 100 / (1 + pos / neg);
  }
  return out;
}
export function obv(c) {
  const out = nan(c.length); let s = 0;
  for (let i = 0; i < c.length; i++) { if (i > 0) s += c[i].c > c[i - 1].c ? c[i].v : c[i].c < c[i - 1].c ? -c[i].v : 0; out[i] = s; }
  return out;
}
export function williamsR(c, p = 14) {
  const hh = highest(c.map((x) => x.h), p), ll = lowest(c.map((x) => x.l), p);
  return c.map((k, i) => (Number.isFinite(hh[i]) ? (hh[i] === ll[i] ? -50 : ((k.c - hh[i]) / (hh[i] - ll[i])) * 100) : NaN));
}
export function donchian(c, p = 20) {
  const u = highest(c.map((x) => x.h), p), l = lowest(c.map((x) => x.l), p);
  return { upper: u, lower: l, middle: u.map((x, i) => (x + l[i]) / 2) };
}
export function keltner(c, p = 20, m = 2, ap = 10) {
  const mid = ema(source(c, 'close'), p), a = atr(c, ap);
  return { upper: mid.map((x, i) => x + m * a[i]), middle: mid, lower: mid.map((x, i) => x - m * a[i]) };
}
export function ichimoku(c, t = 9, k = 26, b = 52) {
  const mid = (p) => { const h = highest(c.map((x) => x.h), p), l = lowest(c.map((x) => x.l), p); return h.map((x, i) => (x + l[i]) / 2); };
  const tenkan = mid(t), kijun = mid(k), n = c.length;
  const spanA = nan(n), spanB = nan(n), sb = mid(b);
  for (let i = 0; i < n; i++) { spanA[i] = (tenkan[i] + kijun[i]) / 2; spanB[i] = sb[i]; }
  return { tenkan, kijun, spanA, spanB };
}
export function psar(c, step = 0.02, max = 0.2) {
  const n = c.length, out = nan(n), dir = nan(n);
  if (n < 2) return { sar: out, direction: dir };
  let up = c[1].c > c[0].c, af = step, ep = up ? c[0].h : c[0].l, s = up ? c[0].l : c[0].h;
  for (let i = 1; i < n; i++) {
    s = s + af * (ep - s);
    if (up) {
      s = Math.min(s, c[i - 1].l, i > 1 ? c[i - 2].l : c[i - 1].l);
      if (c[i].l < s) { up = false; s = ep; ep = c[i].l; af = step; } else if (c[i].h > ep) { ep = c[i].h; af = Math.min(af + step, max); }
    } else {
      s = Math.max(s, c[i - 1].h, i > 1 ? c[i - 2].h : c[i - 1].h);
      if (c[i].h > s) { up = true; s = ep; ep = c[i].h; af = step; } else if (c[i].l < ep) { ep = c[i].l; af = Math.min(af + step, max); }
    }
    out[i] = s; dir[i] = up ? 1 : -1;
  }
  return { sar: out, direction: dir };
}
export function roc(a, p) { return a.map((x, i) => (i >= p && a[i - p] ? ((x - a[i - p]) / a[i - p]) * 100 : NaN)); }
export function mom(a, p) { return a.map((x, i) => (i >= p ? x - a[i - p] : NaN)); }
export function heikinAshi(c) {
  const n = c.length, o = nan(n), cl = nan(n), h = nan(n), l = nan(n);
  for (let i = 0; i < n; i++) {
    cl[i] = (c[i].o + c[i].h + c[i].l + c[i].c) / 4;
    o[i] = i === 0 ? (c[0].o + c[0].c) / 2 : (o[i - 1] + cl[i - 1]) / 2;
    h[i] = Math.max(c[i].h, o[i], cl[i]); l[i] = Math.min(c[i].l, o[i], cl[i]);
  }
  return { open: o, high: h, low: l, close: cl };
}

// ---- resampling for multi-timeframe indicators ----
// Aligns buckets to the 09:15 session open. Returns bars with t = bucket start and `end` = last base-bar index.
export function resample(c, minutes, baseMinutes = 1) {
  if (minutes >= 1440) {
    const out = [], idx = new Map();
    c.forEach((k, i) => {
      const d = istDay(k.t); let b = idx.get(d);
      if (!b) { b = { t: k.t, o: k.o, h: k.h, l: k.l, c: k.c, v: k.v || 0, first: i, last: i, day: d }; idx.set(d, b); out.push(b); }
      else { b.h = Math.max(b.h, k.h); b.l = Math.min(b.l, k.l); b.c = k.c; b.v += k.v || 0; b.last = i; }
    });
    return out;
  }
  const out = []; let cur = null, curKey = null;
  c.forEach((k, i) => {
    const d = istDay(k.t), off = Math.max(0, minuteOfDay(k.t) - (9 * 60 + 15));
    const key = d * 10000 + Math.floor(off / minutes);
    if (key !== curKey) { cur = { t: k.t, o: k.o, h: k.h, l: k.l, c: k.c, v: k.v || 0, first: i, last: i }; out.push(cur); curKey = key; }
    else { cur.h = Math.max(cur.h, k.h); cur.l = Math.min(cur.l, k.l); cur.c = k.c; cur.v += k.v || 0; cur.last = i; }
  });
  return out;
}
// Map HTF series back to base bars without lookahead: base bar i sees the value of the last HTF bar that has completed
// (its last base bar index < i) plus, optionally, the forming bar values when `live` is true.
export function mapHtf(htfBars, htfSeries, nBase, live = false) {
  const out = nan(nBase); let j = -1;
  for (let i = 0; i < nBase; i++) {
    while (j + 1 < htfBars.length && htfBars[j + 1].last < i) j++;
    let v = j >= 0 ? htfSeries[j] : NaN;
    if (live) { const f = htfBars[j + 1]; if (f && f.first <= i) v = htfSeries[j + 1]; }
    out[i] = v;
  }
  return out;
}

// ---- Registry ----

// ---- additional popular indicators ----
const dema = (a, p) => { const e1 = ema(a, p), e2 = ema(e1, p); return e1.map((v, i) => 2 * v - e2[i]); };
const tema = (a, p) => { const e1 = ema(a, p), e2 = ema(e1, p), e3 = ema(e2, p); return e1.map((v, i) => 3 * v - 3 * e2[i] + e3[i]); };
function vwma(c, p) { const n = c.length, out = nan(n); for (let i = p - 1; i < n; i++) { let pv = 0, v = 0; for (let j = i - p + 1; j <= i; j++) { pv += c[j].c * (c[j].v || 0); v += c[j].v || 0; } out[i] = v > 0 ? pv / v : c[i].c; } return out; }
function stochRsi(c, rp, sp, kp, dp) { const r = rsi(source(c, 'close'), rp), hi = highest(r, sp), lo = lowest(r, sp), raw = r.map((v, i) => (hi[i] - lo[i] > 0 ? ((v - lo[i]) / (hi[i] - lo[i])) * 100 : NaN)), k = sma(raw, kp); return { k, d: sma(k, dp) }; }
function aroon(c, p) { const n = c.length, up = nan(n), dn = nan(n); for (let i = p; i < n; i++) { let hi = -Infinity, lo = Infinity, hiI = i, loI = i; for (let j = i - p; j <= i; j++) { if (c[j].h >= hi) { hi = c[j].h; hiI = j; } if (c[j].l <= lo) { lo = c[j].l; loI = j; } } up[i] = ((p - (i - hiI)) / p) * 100; dn[i] = ((p - (i - loI)) / p) * 100; } return { up, down: dn, osc: up.map((v, i) => v - dn[i]) }; }
function awesome(c, f, s) { const m = source(c, 'hl2'); const a = sma(m, f), b = sma(m, s); return a.map((v, i) => v - b[i]); }
function cmf(c, p) { const n = c.length, out = nan(n), mfv = c.map((k) => (k.h - k.l > 0 ? ((k.c - k.l - (k.h - k.c)) / (k.h - k.l)) * (k.v || 0) : 0)); for (let i = p - 1; i < n; i++) { let a = 0, b = 0; for (let j = i - p + 1; j <= i; j++) { a += mfv[j]; b += c[j].v || 0; } out[i] = b > 0 ? a / b : 0; } return out; }
function trix(a, p) { const e = ema(ema(ema(a, p), p), p); return e.map((v, i) => (i > 0 && e[i - 1] ? ((v - e[i - 1]) / e[i - 1]) * 100 : NaN)); }
function chop(c, p) { const n = c.length, out = nan(n), tr = trueRange(c); for (let i = p; i < n; i++) { let s = 0, hi = -Infinity, lo = Infinity; for (let j = i - p + 1; j <= i; j++) { s += tr[j]; hi = Math.max(hi, c[j].h); lo = Math.min(lo, c[j].l); } out[i] = hi - lo > 0 ? (100 * Math.log10(s / (hi - lo))) / Math.log10(p) : NaN; } return out; }
function linreg(a, p) { const n = a.length, out = nan(n); for (let i = p - 1; i < n; i++) { let sx = 0, sy = 0, sxy = 0, sxx = 0; for (let k = 0; k < p; k++) { const y = a[i - p + 1 + k]; sx += k; sy += y; sxy += k * y; sxx += k * k; } const m = (p * sxy - sx * sy) / (p * sxx - sx * sx), b = (sy - m * sx) / p; out[i] = b + m * (p - 1); } return out; }
function donchianMid(c, p) { const hi = highest(source(c, 'high'), p), lo = lowest(source(c, 'low'), p); return hi.map((v, i) => (v + lo[i]) / 2); }
function adlLine(c) { let s = 0; return c.map((k) => { s += k.h - k.l > 0 ? ((k.c - k.l - (k.h - k.c)) / (k.h - k.l)) * (k.v || 0) : 0; return s; }); }


// ---- RSI with smoothing MA, Bollinger bands and regular bull/bear divergence (mirrors the TradingView "RSI" built-in) ----
function rsiFull(c, p) {
  const r = rsi(source(c, p.source), p.period), n = r.length;
  const t = p.maType || 'SMA', len = Math.max(1, p.maLength || 14);
  let ma = nan(n);
  if (t === 'SMA' || t === 'SMA + Bollinger Bands') ma = sma(r, len);
  else if (t === 'EMA') ma = ema(r, len);
  else if (t === 'SMMA (RMA)') ma = rma(r, len);
  else if (t === 'WMA') ma = wma(r, len);
  else if (t === 'VWMA') { const pv = r.map((x, i) => x * (c[i].v || 0)), vv = c.map((k) => k.v || 0), a = sma(pv, len), b = sma(vv, len); ma = a.map((x, i) => (b[i] ? x / b[i] : NaN)); }
  const bbU = nan(n), bbL = nan(n);
  if (t === 'SMA + Bollinger Bands') { const sd = stdev(r, len); for (let i = 0; i < n; i++) { if (Number.isFinite(ma[i]) && Number.isFinite(sd[i])) { bbU[i] = ma[i] + sd[i] * (p.bbMult || 2); bbL[i] = ma[i] - sd[i] * (p.bbMult || 2); } } }
  const bull = nan(n), bullSig = nan(n), bear = nan(n), bearSig = nan(n);
  if (p.div !== 'Off') {
    const L = p.lbLeft || 5, R = p.lbRight || 5, lo = p.rangeLow ?? 5, hi = p.rangeUp ?? 60;
    let prevL = null, prevH = null; // previous confirmed pivot: { bar (pivot bar), found (detect bar), rsi, price }
    for (let i = L + R; i < n; i++) {
      const pb = i - R, v = r[pb]; if (!Number.isFinite(v)) continue;
      let isLow = true, isHigh = true;
      for (let k = pb - L; k <= pb + R; k++) { if (k === pb) continue; const w = r[k]; if (!Number.isFinite(w)) { isLow = isHigh = false; break; } if (w <= v && k < pb) isLow = false; if (w < v) isLow = false; if (w >= v && k < pb) isHigh = false; if (w > v) isHigh = false; }
      if (isLow) {
        bull[pb] = v;
        if (prevL) { const inRange = (i - prevL.found - 1) >= lo && (i - prevL.found - 1) <= hi; if (v > prevL.rsi && inRange && c[pb].l < prevL.price) bullSig[pb] = v; }
        prevL = { found: i, rsi: v, price: c[pb].l };
      }
      if (isHigh) {
        bear[pb] = v;
        if (prevH) { const inRange = (i - prevH.found - 1) >= lo && (i - prevH.found - 1) <= hi; if (v < prevH.rsi && inRange && c[pb].h > prevH.price) bearSig[pb] = v; }
        prevH = { found: i, rsi: v, price: c[pb].h };
      }
    }
  }
  return { value: r, ma, bbUpper: bbU, bbLower: bbL, bull, bullSig, bear, bearSig };
}

const SRC = { key: 'source', label: 'Source', type: 'source', default: 'close' };
const P = (key, label, def, min = 1, max = 500, step = 1, type = 'int') => ({ key, label, type, default: def, min, max, step });
export const INDICATORS = {
  dema: { label: 'DEMA', group: 'Trend', overlay: true, params: [P('period', 'Period', 21), SRC], outputs: ['value'], calc: (c, p) => ({ value: dema(source(c, p.source), p.period) }) },
  tema: { label: 'TEMA', group: 'Trend', overlay: true, params: [P('period', 'Period', 21), SRC], outputs: ['value'], calc: (c, p) => ({ value: tema(source(c, p.source), p.period) }) },
  vwma: { label: 'Volume weighted MA', group: 'Trend', overlay: true, params: [P('period', 'Period', 20)], outputs: ['value'], calc: (c, p) => ({ value: vwma(c, p.period) }) },
  linreg: { label: 'Linear regression', group: 'Trend', overlay: true, params: [P('period', 'Period', 25), SRC], outputs: ['value'], calc: (c, p) => ({ value: linreg(source(c, p.source), p.period) }) },
  donmid: { label: 'Donchian midline', group: 'Trend', overlay: true, params: [P('period', 'Period', 20)], outputs: ['value'], calc: (c, p) => ({ value: donchianMid(c, p.period) }) },
  stochrsi: { label: 'Stochastic RSI', group: 'Momentum', overlay: false, params: [P('rsi', 'RSI period', 14), P('stoch', 'Stochastic period', 14), P('k', '%K smooth', 3), P('d', '%D smooth', 3)], outputs: ['k', 'd'], calc: (c, p) => stochRsi(c, p.rsi, p.stoch, p.k, p.d) },
  aroon: { label: 'Aroon', group: 'Momentum', overlay: false, params: [P('period', 'Period', 14)], outputs: ['up', 'down', 'osc'], calc: (c, p) => aroon(c, p.period) },
  ao: { label: 'Awesome Oscillator', group: 'Momentum', overlay: false, params: [P('fast', 'Fast', 5), P('slow', 'Slow', 34)], outputs: ['value'], calc: (c, p) => ({ value: awesome(c, p.fast, p.slow) }) },
  trix: { label: 'TRIX', group: 'Momentum', overlay: false, params: [P('period', 'Period', 15), SRC], outputs: ['value'], calc: (c, p) => ({ value: trix(source(c, p.source), p.period) }) },
  chop: { label: 'Choppiness Index', group: 'Volatility', overlay: false, params: [P('period', 'Period', 14)], outputs: ['value'], hint: 'Above 61.8 the market is choppy, below 38.2 it is trending.', calc: (c, p) => ({ value: chop(c, p.period) }) },
  cmf: { label: 'Chaikin Money Flow', group: 'Volume', overlay: false, params: [P('period', 'Period', 20)], outputs: ['value'], calc: (c, p) => ({ value: cmf(c, p.period) }) },
  adl: { label: 'Accumulation / Distribution', group: 'Volume', overlay: false, params: [], outputs: ['value'], calc: (c) => ({ value: adlLine(c) }) },
  sma: { label: 'SMA', group: 'Trend', overlay: true, params: [P('period', 'Period', 20), SRC], outputs: ['value'], calc: (c, p) => ({ value: sma(source(c, p.source), p.period) }) },
  ema: { label: 'EMA', group: 'Trend', overlay: true, params: [P('period', 'Period', 21), SRC], outputs: ['value'], calc: (c, p) => ({ value: ema(source(c, p.source), p.period) }) },
  wma: { label: 'WMA', group: 'Trend', overlay: true, params: [P('period', 'Period', 20), SRC], outputs: ['value'], calc: (c, p) => ({ value: wma(source(c, p.source), p.period) }) },
  hma: { label: 'Hull MA', group: 'Trend', overlay: true, params: [P('period', 'Period', 21), SRC], outputs: ['value'], calc: (c, p) => ({ value: hma(source(c, p.source), p.period) }) },
  supertrend: { label: 'Supertrend', group: 'Trend', overlay: true, params: [P('period', 'ATR period', 10), P('multiplier', 'Multiplier', 2, 0.1, 20, 0.1, 'float')], outputs: ['line', 'direction', 'up', 'down'], calc: (c, p) => supertrend(c, p.period, p.multiplier), hint: 'direction: 1 = uptrend (buy), -1 = downtrend (sell)' },
  vwap: { label: 'VWAP', group: 'Trend', overlay: true, params: [], outputs: ['value'], calc: (c) => ({ value: vwap(c) }), hint: 'Resets every session' },
  psar: { label: 'Parabolic SAR', group: 'Trend', overlay: true, params: [P('step', 'Step', 0.02, 0.001, 1, 0.001, 'float'), P('max', 'Max', 0.2, 0.01, 1, 0.01, 'float')], outputs: ['sar', 'direction'], calc: (c, p) => psar(c, p.step, p.max) },
  ichimoku: { label: 'Ichimoku', group: 'Trend', overlay: true, params: [P('tenkan', 'Tenkan', 9), P('kijun', 'Kijun', 26), P('senkou', 'Senkou B', 52)], outputs: ['tenkan', 'kijun', 'spanA', 'spanB'], calc: (c, p) => ichimoku(c, p.tenkan, p.kijun, p.senkou) },
  adx: { label: 'ADX / DMI', group: 'Trend', overlay: false, params: [P('period', 'Period', 14)], outputs: ['adx', 'plusDI', 'minusDI'], calc: (c, p) => adx(c, p.period) },
  rsi: { label: 'RSI', group: 'Momentum', overlay: false, params: [P('period', 'RSI length', 14), SRC, { key: 'div', label: 'Calculate divergence', type: 'select', default: 'On', options: ['On', 'Off'] }, { key: 'maType', label: 'Smoothing type', type: 'select', default: 'SMA', options: ['None', 'SMA', 'SMA + Bollinger Bands', 'EMA', 'SMMA (RMA)', 'WMA', 'VWMA'] }, P('maLength', 'Smoothing length', 14), P('bbMult', 'BB StdDev', 2, 0.001, 50, 0.5, 'float'), P('lbLeft', 'Pivot lookback left', 5, 1, 50), P('lbRight', 'Pivot lookback right', 5, 1, 50), P('rangeUp', 'Max bars between pivots', 60, 1, 500), P('rangeLow', 'Min bars between pivots', 5, 0, 500)], outputs: ['value', 'ma', 'bbUpper', 'bbLower', 'bull', 'bullSig', 'bear', 'bearSig'], hint: 'Includes the 70/50/30 bands, smoothing MA and regular bullish/bearish divergence.', calc: (c, p) => rsiFull(c, p) },
  macd: { label: 'MACD', group: 'Momentum', overlay: false, params: [P('fast', 'Fast', 12), P('slow', 'Slow', 26), P('signal', 'Signal', 9), SRC], outputs: ['macd', 'signal', 'histogram'], calc: (c, p) => macd(source(c, p.source), p.fast, p.slow, p.signal) },
  stoch: { label: 'Stochastic', group: 'Momentum', overlay: false, params: [P('k', '%K', 14), P('d', '%D', 3), P('smooth', 'Smooth', 3)], outputs: ['k', 'd'], calc: (c, p) => stochastic(c, p.k, p.d, p.smooth) },
  cci: { label: 'CCI', group: 'Momentum', overlay: false, params: [P('period', 'Period', 20)], outputs: ['value'], calc: (c, p) => ({ value: cci(c, p.period) }) },
  mfi: { label: 'MFI', group: 'Momentum', overlay: false, params: [P('period', 'Period', 14)], outputs: ['value'], calc: (c, p) => ({ value: mfi(c, p.period) }) },
  williams: { label: 'Williams %R', group: 'Momentum', overlay: false, params: [P('period', 'Period', 14)], outputs: ['value'], calc: (c, p) => ({ value: williamsR(c, p.period) }) },
  roc: { label: 'Rate of Change', group: 'Momentum', overlay: false, params: [P('period', 'Period', 12), SRC], outputs: ['value'], calc: (c, p) => ({ value: roc(source(c, p.source), p.period) }) },
  mom: { label: 'Momentum', group: 'Momentum', overlay: false, params: [P('period', 'Period', 10), SRC], outputs: ['value'], calc: (c, p) => ({ value: mom(source(c, p.source), p.period) }) },
  bb: { label: 'Bollinger Bands', group: 'Volatility', overlay: true, params: [P('period', 'Length', 20), { key: 'ma', label: 'Basis MA type', type: 'select', default: 'SMA', options: ['SMA', 'EMA', 'SMMA', 'WMA', 'VWMA'] }, SRC, P('mult', 'StdDev', 2, 0.1, 10, 0.1, 'float')], outputs: ['upper', 'middle', 'lower', 'width', 'percentB'], calc: (c, p) => bollinger(source(c, p.source), p.period, p.mult, p.ma, c.map((x) => x.v)) },
  atr: { label: 'ATR', group: 'Volatility', overlay: false, params: [P('period', 'Period', 14)], outputs: ['value'], calc: (c, p) => ({ value: atr(c, p.period) }) },
  keltner: { label: 'Keltner Channel', group: 'Volatility', overlay: true, params: [P('period', 'EMA period', 20), P('mult', 'ATR mult', 2, 0.1, 10, 0.1, 'float'), P('atrPeriod', 'ATR period', 10)], outputs: ['upper', 'middle', 'lower'], calc: (c, p) => keltner(c, p.period, p.mult, p.atrPeriod) },
  donchian: { label: 'Donchian Channel', group: 'Volatility', overlay: true, params: [P('period', 'Period', 20)], outputs: ['upper', 'middle', 'lower'], calc: (c, p) => donchian(c, p.period) },
  obv: { label: 'On-Balance Volume', group: 'Volume', overlay: false, params: [], outputs: ['value'], calc: (c) => ({ value: obv(c) }) },
  volsma: { label: 'Volume SMA', group: 'Volume', overlay: false, params: [P('period', 'Period', 20)], outputs: ['value', 'ratio'], calc: (c, p) => { const v = c.map((k) => k.v || 0), m = sma(v, p.period); return { value: m, ratio: v.map((x, i) => (m[i] ? x / m[i] : NaN)) }; }, hint: 'ratio = volume / average volume' },
  pivots: { label: 'Pivot Points', group: 'Levels', overlay: true, params: [{ key: 'kind', label: 'Type', type: 'select', default: 'traditional', options: ['traditional', 'classic', 'fibonacci', 'camarilla'] }], outputs: ['pp', 'r1', 'r2', 'r3', 'r4', 'r5', 's1', 's2', 's3', 's4', 's5'], calc: (c, p) => pivots(c, p.kind), hint: 'Computed from the previous day. Traditional matches TradingView (R1-R5, S1-S5); classic is the same up to R3/S3' },
  cpr: { label: 'CPR', group: 'Levels', overlay: true, params: [], outputs: ['pivot', 'bc', 'tc', 'width', 'r1', 's1'], calc: (c) => cpr(c), hint: 'width is a % of pivot; narrow CPR (<0.25%) hints at a trending day' },
  orb: { label: 'Opening Range', group: 'Levels', overlay: true, params: [P('minutes', 'Range (minutes)', 15, 5, 120, 5)], outputs: ['high', 'low', 'mid'], calc: (c, p) => orb(c, p.minutes), hint: 'High/low of the first N minutes. Empty until the range completes' },
  daystats: { label: 'Day levels', group: 'Levels', overlay: true, params: [], outputs: ['dayOpen', 'dayHigh', 'dayLow', 'prevHigh', 'prevLow', 'prevClose', 'gapPct'], calc: (c) => dayStats(c) },
  heikin: { label: 'Heikin Ashi', group: 'Candles', overlay: false, params: [], outputs: ['open', 'high', 'low', 'close'], calc: (c) => heikinAshi(c) },
};

// Compute one indicator definition ({id,type,params,interval?}) over base candles (baseMinutes per bar).
export function computeIndicator(def, candles, baseMinutes) {
  const spec = INDICATORS[def.type];
  if (!spec) throw new Error(`Unknown indicator type "${def.type}"`);
  const params = {};
  for (const p of spec.params) params[p.key] = def.params?.[p.key] ?? p.default;
  const tf = Number(def.interval) || baseMinutes;
  if (tf <= baseMinutes || tf % baseMinutes !== 0 && tf < 1440) return spec.calc(candles, params);
  const liveHtf = def.live === true;
  const htf = resample(candles, tf, baseMinutes);
  const res = spec.calc(htf, params), out = {};
  for (const k of Object.keys(res)) out[k] = mapHtf(htf, res[k], candles.length, liveHtf);
  return out;
}
export function computeAll(defs, candles, baseMinutes) {
  const out = {};
  for (const d of defs || []) out[d.id] = computeIndicator(d, candles, baseMinutes);
  return out;
}
export function describeIndicators() {
  return Object.entries(INDICATORS).map(([type, s]) => ({ type, label: s.label, group: s.group, overlay: s.overlay, params: s.params, outputs: s.outputs, hint: s.hint || '' }));
}
