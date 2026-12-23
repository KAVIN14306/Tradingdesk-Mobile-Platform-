// Technical-analysis function library for the Pine interpreter, plus frame
// (OHLCV arrays) construction and IST time helpers.
//
// Every ta function has the signature f(a, st, rt): `a` = positional args,
// `st` = per-call-site state object, `rt` = runtime (rt.D is the current frame).

export const IST_OFFSET = 19800; // seconds

// ---------------------------------------------------------------- time helpers
export function civilFromDays(z) {
  z += 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return { y: m <= 2 ? y + 1 : y, m, d };
}
export function daysFromCivil(y, m, d) {
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}
export function istParts(t) {
  const ts = t + IST_OFFSET;
  const days = Math.floor(ts / 86400);
  const sod = ts - days * 86400;
  const { y, m, d } = civilFromDays(days);
  return {
    days, sod, year: y, month: m, day: d,
    hour: Math.floor(sod / 3600), minute: Math.floor((sod % 3600) / 60), second: sod % 60,
    dow: ((days + 4) % 7 + 7) % 7 + 1, // Pine: Sunday=1 .. Saturday=7
  };
}
export const dayKey = (t) => Math.floor((t + IST_OFFSET) / 86400);

// ---------------------------------------------------------------- frames
export function buildFrame(candles) {
  const n = candles.length;
  const D = {
    n, i: 0,
    t: new Float64Array(n), o: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n),
    c: new Float64Array(n), v: new Float64Array(n),
    hl2: new Float64Array(n), hlc3: new Float64Array(n), ohlc4: new Float64Array(n), hlcc4: new Float64Array(n),
    tr: new Float64Array(n), tms: new Float64Array(n), bix: new Float64Array(n),
  };
  for (let i = 0; i < n; i++) {
    const k = candles[i];
    D.t[i] = k.t; D.o[i] = k.o; D.h[i] = k.h; D.l[i] = k.l; D.c[i] = k.c; D.v[i] = k.v == null ? 0 : k.v;
    D.hl2[i] = (k.h + k.l) / 2;
    D.hlc3[i] = (k.h + k.l + k.c) / 3;
    D.ohlc4[i] = (k.o + k.h + k.l + k.c) / 4;
    D.hlcc4[i] = (k.h + k.l + 2 * k.c) / 4;
    D.tms[i] = k.t * 1000;
    D.bix[i] = i;
    D.tr[i] = i === 0 ? k.h - k.l : Math.max(k.h - k.l, Math.abs(k.h - candles[i - 1].c), Math.abs(k.l - candles[i - 1].c));
  }
  return D;
}

// ---------------------------------------------------------------- windows
export class Win {
  constructor(n) { this.n = n; this.b = new Float64Array(n); this.p = 0; this.c = 0; }
  push(x) { this.b[this.p] = x; this.p++; if (this.p === this.n) this.p = 0; if (this.c < this.n) this.c++; }
  full() { return this.c === this.n; }
  // k = 0 newest
  at(k) { let i = this.p - 1 - k; if (i < 0) i += this.n; return this.b[i]; }
  // chronological index j = 0 oldest of the (full) window
  chron(j) { const i = (this.p + j) % this.n; return this.b[i]; }
}
const toLen = (x) => { const v = Math.trunc(x); return v >= 1 && v < 1e7 ? v : 0; };
function win(st, len, key = 'w') {
  let w = st[key];
  if (!w || w.n !== len) w = st[key] = new Win(len);
  return w;
}
const sub = (st, k) => st[k] || (st[k] = {});
const isNum = (x) => x === x && x !== undefined && x !== null;

// ---- primitive steppers (shared by composite functions)
export function stepSma(st, x, len, key = 'w') {
  const L = toLen(len); if (!L) return NaN;
  const w = win(st, L, key); w.push(x);
  if (!w.full()) return NaN;
  let s = 0; for (let j = 0; j < L; j++) s += w.chron(j);
  return s / L;
}
function stepExp(st, x, len, alpha) {
  const L = toLen(len); if (!L) return NaN;
  const w = win(st, L, 'w'); w.push(x);
  if (!(st.prev === st.prev) || st.prev === undefined) {
    if (!w.full()) { st.prev = NaN; return NaN; }
    let s = 0; for (let j = 0; j < L; j++) s += w.chron(j);
    st.prev = s / L;
  } else {
    st.prev = alpha * x + (1 - alpha) * st.prev;
  }
  return st.prev;
}
export const stepEma = (st, x, len) => stepExp(st, x, len, 2 / (Math.trunc(len) + 1));
export const stepRma = (st, x, len) => stepExp(st, x, len, 1 / Math.trunc(len));
export function stepWma(st, x, len, key = 'w') {
  const L = toLen(len); if (!L) return NaN;
  const w = win(st, L, key); w.push(x);
  if (!w.full()) return NaN;
  let s = 0, d = 0;
  for (let j = 0; j < L; j++) { s += w.chron(j) * (j + 1); d += j + 1; }
  return s / d;
}
function stepHighest(st, x, len, key = 'w') {
  const L = toLen(len); if (!L) return NaN;
  const w = win(st, L, key); w.push(x);
  if (!w.full()) return NaN;
  let m = -Infinity, any = false;
  for (let j = 0; j < L; j++) { const v = w.b[j]; if (v === v) { any = true; if (v > m) m = v; } }
  return any ? m : NaN;
}
function stepLowest(st, x, len, key = 'w') {
  const L = toLen(len); if (!L) return NaN;
  const w = win(st, L, key); w.push(x);
  if (!w.full()) return NaN;
  let m = Infinity, any = false;
  for (let j = 0; j < L; j++) { const v = w.b[j]; if (v === v) { any = true; if (v < m) m = v; } }
  return any ? m : NaN;
}
function stepStdev(st, x, len, biased = true, key = 'w') {
  const L = toLen(len); if (!L) return NaN;
  const w = win(st, L, key); w.push(x);
  if (!w.full()) return NaN;
  let s = 0; for (let j = 0; j < L; j++) s += w.chron(j);
  const mean = s / L;
  let ss = 0; for (let j = 0; j < L; j++) { const d = w.chron(j) - mean; ss += d * d; }
  return Math.sqrt(ss / (biased ? L : L - 1));
}
const sgn = (x) => (x > 0 ? 1 : x < 0 ? -1 : x === 0 ? 0 : NaN);

// ---------------------------------------------------------------- definitions
export const TA_DEFS = {};
const def = (path, p, f) => { TA_DEFS[path] = { p, f }; };

def('ta.sma', ['source', 'length'], (a, st) => stepSma(st, a[0], a[1]));
def('ta.ema', ['source', 'length'], (a, st) => stepEma(st, a[0], a[1]));
def('ta.rma', ['source', 'length'], (a, st) => stepRma(st, a[0], a[1]));
def('ta.wma', ['source', 'length'], (a, st) => stepWma(st, a[0], a[1]));
def('ta.vwma', ['source', 'length'], (a, st, rt) => {
  const v = rt.D.v[rt.D.i];
  const num = stepSma(sub(st, 'n'), a[0] * v, a[1]);
  const den = stepSma(sub(st, 'd'), v, a[1]);
  return den === 0 ? NaN : num / den;
});
def('ta.hma', ['source', 'length'], (a, st) => {
  const len = Math.trunc(a[1]);
  const half = Math.floor(len / 2);
  const x = 2 * stepWma(sub(st, 'a'), a[0], half) - stepWma(sub(st, 'b'), a[0], len);
  return stepWma(sub(st, 'c'), x, Math.round(Math.sqrt(len)));
});
def('ta.swma', ['source'], (a, st) => {
  const w = win(st, 4); w.push(a[0]);
  if (!w.full()) return NaN;
  return (w.at(3) * 1 + w.at(2) * 2 + w.at(1) * 2 + w.at(0) * 1) / 6;
});
def('ta.alma', ['series', 'length', 'offset', 'sigma'], (a, st) => {
  const L = toLen(a[1]); if (!L) return NaN;
  const offset = a[2] === undefined ? 0.85 : a[2];
  const sigma = a[3] === undefined ? 6 : a[3];
  const w = win(st, L); w.push(a[0]);
  if (!w.full()) return NaN;
  const m = Math.floor(offset * (L - 1));
  const s = L / sigma;
  let norm = 0, sum = 0;
  for (let i = 0; i < L; i++) {
    const wt = Math.exp(-((i - m) * (i - m)) / (2 * s * s));
    norm += wt; sum += w.chron(i) * wt;
  }
  return sum / norm;
});
def('ta.rsi', ['source', 'length'], (a, st) => {
  const x = a[0];
  const ch = st.px === undefined ? NaN : x - st.px;
  st.px = x;
  const up = stepRma(sub(st, 'u'), Math.max(ch, 0), a[1]);
  const dn = stepRma(sub(st, 'd'), -Math.min(ch, 0), a[1]);
  if (up !== up || dn !== dn) return NaN;
  if (dn === 0) return 100;
  if (up === 0) return 0;
  return 100 - 100 / (1 + up / dn);
});
def('ta.macd', ['source', 'fastlen', 'slowlen', 'siglen'], (a, st) => {
  const f = stepEma(sub(st, 'f'), a[0], a[1]);
  const s = stepEma(sub(st, 's'), a[0], a[2]);
  const m = f - s;
  const sg = stepEma(sub(st, 'g'), m, a[3]);
  return [m, sg, m - sg];
});
def('ta.bb', ['series', 'length', 'mult'], (a, st) => {
  const basis = stepSma(sub(st, 'a'), a[0], a[1]);
  const dev = a[2] * stepStdev(sub(st, 'b'), a[0], a[1], true);
  return [basis, basis + dev, basis - dev];
});
def('ta.bbw', ['series', 'length', 'mult'], (a, st) => {
  const basis = stepSma(sub(st, 'a'), a[0], a[1]);
  const dev = a[2] * stepStdev(sub(st, 'b'), a[0], a[1], true);
  return basis === 0 ? NaN : (2 * dev) / basis;
});
def('ta.tr', ['handle_na'], (a, st, rt) => (a[0] === false && rt.D.i === 0 ? NaN : rt.D.tr[rt.D.i]));
def('ta.atr', ['length'], (a, st, rt) => stepRma(st, rt.D.tr[rt.D.i], a[0]));
def('ta.stdev', ['source', 'length', 'biased'], (a, st) => stepStdev(st, a[0], a[1], a[2] === undefined ? true : !!a[2]));
def('ta.variance', ['source', 'length', 'biased'], (a, st) => {
  const s = stepStdev(st, a[0], a[1], a[2] === undefined ? true : !!a[2]);
  return s * s;
});
def('ta.dev', ['source', 'length'], (a, st) => {
  const L = toLen(a[1]); if (!L) return NaN;
  const w = win(st, L); w.push(a[0]);
  if (!w.full()) return NaN;
  let s = 0; for (let j = 0; j < L; j++) s += w.chron(j);
  const mean = s / L;
  let d = 0; for (let j = 0; j < L; j++) d += Math.abs(w.chron(j) - mean);
  return d / L;
});
const hiLoArgs = (a, rt, hi) => (a[1] === undefined ? [hi ? rt.D.h[rt.D.i] : rt.D.l[rt.D.i], a[0]] : [a[0], a[1]]);
def('ta.highest', ['source', 'length'], (a, st, rt) => { const [s, l] = hiLoArgs(a, rt, true); return stepHighest(st, s, l); });
def('ta.lowest', ['source', 'length'], (a, st, rt) => { const [s, l] = hiLoArgs(a, rt, false); return stepLowest(st, s, l); });
def('ta.highestbars', ['source', 'length'], (a, st, rt) => {
  const [s, l] = hiLoArgs(a, rt, true);
  const L = toLen(l); if (!L) return NaN;
  const w = win(st, L); w.push(s);
  if (!w.full()) return NaN;
  let best = -Infinity, off = NaN;
  for (let k = 0; k < L; k++) { const v = w.at(k); if (v === v && v > best) { best = v; off = -k; } }
  return off;
});
def('ta.lowestbars', ['source', 'length'], (a, st, rt) => {
  const [s, l] = hiLoArgs(a, rt, false);
  const L = toLen(l); if (!L) return NaN;
  const w = win(st, L); w.push(s);
  if (!w.full()) return NaN;
  let best = Infinity, off = NaN;
  for (let k = 0; k < L; k++) { const v = w.at(k); if (v === v && v < best) { best = v; off = -k; } }
  return off;
});
def('ta.change', ['source', 'length'], (a, st) => {
  const L = a[1] === undefined ? 1 : toLen(a[1]); if (!L) return NaN;
  const w = win(st, L + 1); w.push(a[0]);
  if (!w.full()) return NaN;
  return a[0] - w.at(L);
});
def('ta.mom', ['source', 'length'], (a, st) => TA_DEFS['ta.change'].f(a, st));
def('ta.roc', ['source', 'length'], (a, st) => {
  const L = toLen(a[1]); if (!L) return NaN;
  const w = win(st, L + 1); w.push(a[0]);
  if (!w.full()) return NaN;
  const p = w.at(L);
  return p === 0 ? NaN : (100 * (a[0] - p)) / p;
});
def('ta.cum', ['source'], (a, st) => {
  if (a[0] !== a[0]) return NaN;
  st.s = (st.s || 0) + a[0];
  return st.s;
});
def('ta.crossover', ['source1', 'source2'], (a, st) => {
  const r = st.pa !== undefined && a[0] > a[1] && st.pa <= st.pb;
  st.pa = a[0]; st.pb = a[1];
  return r;
});
def('ta.crossunder', ['source1', 'source2'], (a, st) => {
  const r = st.pa !== undefined && a[0] < a[1] && st.pa >= st.pb;
  st.pa = a[0]; st.pb = a[1];
  return r;
});
def('ta.cross', ['source1', 'source2'], (a, st) => {
  const r = st.pa !== undefined && ((a[0] > a[1] && st.pa <= st.pb) || (a[0] < a[1] && st.pa >= st.pb));
  st.pa = a[0]; st.pb = a[1];
  return r;
});
def('ta.rising', ['source', 'length'], (a, st) => {
  const L = toLen(a[1]); if (!L) return false;
  const w = win(st, L + 1); w.push(a[0]);
  if (!w.full()) return false;
  for (let k = 1; k <= L; k++) if (!(a[0] > w.at(k))) return false;
  return true;
});
def('ta.falling', ['source', 'length'], (a, st) => {
  const L = toLen(a[1]); if (!L) return false;
  const w = win(st, L + 1); w.push(a[0]);
  if (!w.full()) return false;
  for (let k = 1; k <= L; k++) if (!(a[0] < w.at(k))) return false;
  return true;
});
def('ta.barssince', ['condition'], (a, st) => {
  if (a[0]) st.n = 0;
  else if (st.n !== undefined) st.n++;
  return st.n === undefined ? NaN : st.n;
});
def('ta.valuewhen', ['condition', 'source', 'occurrence'], (a, st) => {
  const occ = a[2] === undefined ? 0 : Math.trunc(a[2]);
  const arr = st.arr || (st.arr = []);
  if (a[0]) { arr.unshift(a[1]); if (arr.length > occ + 1) arr.length = occ + 1; }
  return arr[occ] === undefined ? NaN : arr[occ];
});
def('ta.stoch', ['source', 'high', 'low', 'length'], (a, st) => {
  const hh = stepHighest(st, a[1], a[3], 'hw');
  const ll = stepLowest(st, a[2], a[3], 'lw');
  return hh === ll ? NaN : (100 * (a[0] - ll)) / (hh - ll);
});
def('ta.cci', ['source', 'length'], (a, st) => {
  const L = toLen(a[1]); if (!L) return NaN;
  const w = win(st, L); w.push(a[0]);
  if (!w.full()) return NaN;
  let s = 0; for (let j = 0; j < L; j++) s += w.chron(j);
  const mean = s / L;
  let d = 0; for (let j = 0; j < L; j++) d += Math.abs(w.chron(j) - mean);
  d /= L;
  return d === 0 ? NaN : (a[0] - mean) / (0.015 * d);
});
def('ta.mfi', ['series', 'length'], (a, st, rt) => {
  const x = a[0];
  const vol = rt.D.v[rt.D.i];
  const ch = st.px === undefined ? NaN : x - st.px;
  st.px = x;
  const up = stepSma(sub(st, 'u'), vol * (ch <= 0 ? 0 : x), a[1], 'w');
  const lo = stepSma(sub(st, 'l'), vol * (ch >= 0 ? 0 : x), a[1], 'w');
  if (up !== up || lo !== lo) return NaN;
  if (lo === 0) return 100;
  return 100 - 100 / (1 + up / lo);
});
def('ta.obv', [], (a, st, rt) => {
  const D = rt.D, i = D.i;
  const ch = i === 0 ? 0 : D.c[i] - D.c[i - 1];
  st.s = (st.s || 0) + sgn(ch) * D.v[i];
  return st.s;
});
def('ta.accdist', [], (a, st, rt) => {
  const D = rt.D, i = D.i;
  const rng = D.h[i] - D.l[i];
  const mfv = rng === 0 ? 0 : ((D.c[i] - D.l[i]) - (D.h[i] - D.c[i])) / rng * D.v[i];
  st.s = (st.s || 0) + mfv;
  return st.s;
});
def('ta.wpr', ['length'], (a, st, rt) => {
  const D = rt.D, i = D.i;
  const hh = stepHighest(sub(st, 'h'), D.h[i], a[0]);
  const ll = stepLowest(sub(st, 'l'), D.l[i], a[0]);
  return hh === ll ? NaN : (100 * (D.c[i] - hh)) / (hh - ll);
});
function dmiCalc(a, st, rt) {
  const D = rt.D, i = D.i;
  const len = a[0];
  const adxLen = a[1] === undefined ? len : a[1];
  const up = i === 0 ? NaN : D.h[i] - D.h[i - 1];
  const down = i === 0 ? NaN : -(D.l[i] - D.l[i - 1]);
  const plusDM = up !== up ? NaN : up > down && up > 0 ? up : 0;
  const minusDM = down !== down ? NaN : down > up && down > 0 ? down : 0;
  const trr = stepRma(sub(st, 't'), D.tr[i], len);
  let plus = (100 * stepRma(sub(st, 'p'), plusDM, len)) / trr;
  let minus = (100 * stepRma(sub(st, 'm'), minusDM, len)) / trr;
  if (plus === plus) st.lp = plus; else if (st.lp !== undefined) plus = st.lp;
  if (minus === minus) st.lm = minus; else if (st.lm !== undefined) minus = st.lm;
  const sum = plus + minus;
  const adx = 100 * stepRma(sub(st, 'a'), Math.abs(plus - minus) / (sum === 0 ? 1 : sum), adxLen);
  return [plus, minus, adx];
}
def('ta.dmi', ['diLength', 'adxSmoothing'], dmiCalc);
def('ta.adx', ['diLength', 'adxSmoothing'], (a, st, rt) => dmiCalc(a, st, rt)[2]);
def('ta.supertrend', ['factor', 'atrPeriod'], (a, st, rt) => {
  const D = rt.D, i = D.i;
  const factor = a[0];
  const atr = stepRma(sub(st, 'r'), D.tr[i], a[1]);
  const src = D.hl2[i];
  let upper = src + factor * atr;
  let lower = src - factor * atr;
  const prevLower = st.pl === undefined || st.pl !== st.pl ? 0 : st.pl;
  const prevUpper = st.pu === undefined || st.pu !== st.pu ? 0 : st.pu;
  const prevClose = i > 0 ? D.c[i - 1] : NaN;
  lower = lower > prevLower || prevClose < prevLower ? lower : prevLower;
  upper = upper < prevUpper || prevClose > prevUpper ? upper : prevUpper;
  let dir;
  const prevAtr = st.pa;
  const prevST = st.ps === undefined ? NaN : st.ps;
  if (prevAtr === undefined || prevAtr !== prevAtr) dir = 1;
  else if (prevST === prevUpper) dir = D.c[i] > upper ? -1 : 1;
  else dir = D.c[i] < lower ? 1 : -1;
  const stv = dir === -1 ? lower : upper;
  st.pl = lower; st.pu = upper; st.pa = atr; st.ps = stv;
  return [stv, dir];
});
def('ta.vwap', ['source', 'anchor', 'stdev_mult'], (a, st, rt) => {
  const D = rt.D, i = D.i;
  const src = a[0] === undefined ? D.hlc3[i] : a[0];
  const dk = dayKey(D.t[i]);
  const newSession = a[1] !== undefined && a[1] !== null && typeof a[1] !== 'string' ? !!a[1] : dk !== st.dk;
  if (newSession || st.dk === undefined) { st.pv = 0; st.v = 0; st.p2 = 0; }
  st.dk = dk;
  const v = D.v[i];
  st.pv += src * v; st.v += v; st.p2 += src * src * v;
  const vwap = st.v === 0 ? NaN : st.pv / st.v;
  if (a[2] === undefined) return vwap;
  const varc = st.v === 0 ? NaN : Math.max(st.p2 / st.v - vwap * vwap, 0);
  const dev = a[2] * Math.sqrt(varc);
  return [vwap, vwap + dev, vwap - dev];
});
def('ta.kc', ['series', 'length', 'mult', 'useTrueRange'], (a, st, rt) => {
  const D = rt.D, i = D.i;
  const mid = stepEma(sub(st, 'm'), a[0], a[1]);
  const useTR = a[3] === undefined ? true : !!a[3];
  const rng = useTR ? D.tr[i] : D.h[i] - D.l[i];
  const r = stepEma(sub(st, 'r'), rng, a[1]);
  return [mid, mid + r * a[2], mid - r * a[2]];
});
def('ta.tsi', ['source', 'short_length', 'long_length'], (a, st) => {
  const ch = st.px === undefined ? NaN : a[0] - st.px;
  st.px = a[0];
  const num = stepEma(sub(st, 'n2'), stepEma(sub(st, 'n1'), ch, a[2]), a[1]);
  const den = stepEma(sub(st, 'd2'), stepEma(sub(st, 'd1'), Math.abs(ch), a[2]), a[1]);
  return den === 0 ? NaN : num / den;
});
def('ta.cmo', ['series', 'length'], (a, st) => {
  const ch = st.px === undefined ? NaN : a[0] - st.px;
  st.px = a[0];
  const s1 = (() => { const L = toLen(a[1]); if (!L) return NaN; const w = win(st, L, 'u'); w.push(Math.max(ch, 0)); if (!w.full()) return NaN; let s = 0; for (let j = 0; j < L; j++) s += w.b[j]; return s; })();
  const s2 = (() => { const L = toLen(a[1]); if (!L) return NaN; const w = win(st, L, 'd'); w.push(-Math.min(ch, 0)); if (!w.full()) return NaN; let s = 0; for (let j = 0; j < L; j++) s += w.b[j]; return s; })();
  return s1 + s2 === 0 ? NaN : (100 * (s1 - s2)) / (s1 + s2);
});
function pivotArgs(a, rt, hi) {
  if (a[2] === undefined) return [hi ? rt.D.h[rt.D.i] : rt.D.l[rt.D.i], a[0], a[1]];
  return [a[0], a[1], a[2]];
}
def('ta.pivothigh', ['source', 'leftbars', 'rightbars'], (a, st, rt) => {
  const [src, left, right] = pivotArgs(a, rt, true);
  const L = Math.trunc(left), R = Math.trunc(right);
  const w = win(st, L + R + 1); w.push(src);
  if (!w.full()) return NaN;
  const c = w.at(R);
  if (c !== c) return NaN;
  for (let k = 0; k < L + R + 1; k++) { const v = w.at(k); if (v > c) return NaN; }
  return c;
});
def('ta.pivotlow', ['source', 'leftbars', 'rightbars'], (a, st, rt) => {
  const [src, left, right] = pivotArgs(a, rt, false);
  const L = Math.trunc(left), R = Math.trunc(right);
  const w = win(st, L + R + 1); w.push(src);
  if (!w.full()) return NaN;
  const c = w.at(R);
  if (c !== c) return NaN;
  for (let k = 0; k < L + R + 1; k++) { const v = w.at(k); if (v < c) return NaN; }
  return c;
});
def('ta.linreg', ['source', 'length', 'offset'], (a, st) => {
  const L = toLen(a[1]); if (!L) return NaN;
  const off = a[2] === undefined ? 0 : a[2];
  const w = win(st, L); w.push(a[0]);
  if (!w.full()) return NaN;
  let sx = 0, sy = 0, sxy = 0, sxx = 0;
  for (let j = 0; j < L; j++) { const y = w.chron(j); sx += j; sy += y; sxy += j * y; sxx += j * j; }
  const den = L * sxx - sx * sx;
  const slope = den === 0 ? 0 : (L * sxy - sx * sy) / den;
  const icpt = (sy - slope * sx) / L;
  return icpt + slope * (L - 1 - off);
});
def('ta.percentrank', ['source', 'length'], (a, st) => {
  const L = toLen(a[1]); if (!L) return NaN;
  const w = win(st, L + 1); w.push(a[0]);
  if (!w.full()) return NaN;
  let c = 0;
  for (let k = 1; k <= L; k++) if (w.at(k) <= a[0]) c++;
  return (c / L) * 100;
});
def('ta.median', ['source', 'length'], (a, st) => {
  const L = toLen(a[1]); if (!L) return NaN;
  const w = win(st, L); w.push(a[0]);
  if (!w.full()) return NaN;
  const arr = Array.from(w.b).sort((x, y) => x - y);
  return L % 2 ? arr[(L - 1) / 2] : (arr[L / 2 - 1] + arr[L / 2]) / 2;
});
def('ta.correlation', ['source1', 'source2', 'length'], (a, st) => {
  const L = toLen(a[2]); if (!L) return NaN;
  const w1 = win(st, L, 'a'), w2 = win(st, L, 'b');
  w1.push(a[0]); w2.push(a[1]);
  if (!w1.full()) return NaN;
  let m1 = 0, m2 = 0;
  for (let j = 0; j < L; j++) { m1 += w1.chron(j); m2 += w2.chron(j); }
  m1 /= L; m2 /= L;
  let sxy = 0, sxx = 0, syy = 0;
  for (let j = 0; j < L; j++) { const x = w1.chron(j) - m1, y = w2.chron(j) - m2; sxy += x * y; sxx += x * x; syy += y * y; }
  const d = Math.sqrt(sxx * syy);
  return d === 0 ? NaN : sxy / d;
});
def('ta.cmf', ['length'], (a, st, rt) => {
  const D = rt.D, i = D.i;
  const rng = D.h[i] - D.l[i];
  const mfv = rng === 0 ? 0 : ((D.c[i] - D.l[i]) - (D.h[i] - D.c[i])) / rng * D.v[i];
  const s1 = stepSma(sub(st, 'a'), mfv, a[0]);
  const s2 = stepSma(sub(st, 'b'), D.v[i], a[0]);
  return s2 === 0 ? NaN : s1 / s2;
});
def('ta.sar', ['start', 'inc', 'max'], (a, st, rt) => {
  const D = rt.D, i = D.i;
  const start = a[0] === undefined ? 0.02 : a[0];
  const inc = a[1] === undefined ? 0.02 : a[1];
  const max = a[2] === undefined ? 0.2 : a[2];
  if (i === 0) { st.result = NaN; st.maxMin = NaN; st.acc = NaN; st.isBelow = false; return NaN; }
  let first = false;
  if (i === 1) {
    if (D.c[1] > D.c[0]) { st.isBelow = true; st.maxMin = D.h[1]; st.result = D.l[0]; }
    else { st.isBelow = false; st.maxMin = D.l[1]; st.result = D.h[0]; }
    first = true;
    st.acc = start;
  }
  st.result = st.result + st.acc * (st.maxMin - st.result);
  if (st.isBelow) {
    if (st.result > D.l[i]) { first = true; st.isBelow = false; st.result = Math.max(D.h[i], st.maxMin); st.maxMin = D.l[i]; st.acc = start; }
  } else if (st.result < D.h[i]) { first = true; st.isBelow = true; st.result = Math.min(D.l[i], st.maxMin); st.maxMin = D.h[i]; st.acc = start; }
  if (!first) {
    if (st.isBelow) { if (D.h[i] > st.maxMin) { st.maxMin = D.h[i]; st.acc = Math.min(st.acc + inc, max); } }
    else if (D.l[i] < st.maxMin) { st.maxMin = D.l[i]; st.acc = Math.min(st.acc + inc, max); }
  }
  if (st.isBelow) {
    st.result = Math.min(st.result, D.l[i - 1]);
    if (i > 1) st.result = Math.min(st.result, D.l[i - 2]);
  } else {
    st.result = Math.max(st.result, D.h[i - 1]);
    if (i > 1) st.result = Math.max(st.result, D.h[i - 2]);
  }
  return st.result;
});
def('ta.fixnan', ['source'], (a, st) => {
  if (a[0] === a[0] && a[0] !== undefined) st.last = a[0];
  return st.last === undefined ? NaN : st.last;
});
def('math.sum', ['source', 'length'], (a, st) => {
  const L = toLen(a[1]); if (!L) return NaN;
  const w = win(st, L); w.push(a[0]);
  if (!w.full()) return NaN;
  let s = 0; for (let j = 0; j < L; j++) s += w.chron(j);
  return s;
});


def('ta.kcw', ['series', 'length', 'mult', 'useTrueRange'], (a, st, rt) => {
  const D = rt.D, i = D.i, mid = stepEma(sub(st, 'm'), a[0], a[1]);
  const rng = a[3] === false ? D.h[i] - D.l[i] : D.tr[i], r = stepEma(sub(st, 'r'), rng, a[1]);
  return mid === 0 ? NaN : (2 * r * a[2]) / mid;
});
def('ta.range', ['source', 'length'], (a, st) => {
  const L = toLen(a[1]); if (!L) return NaN; const w = win(st, L); w.push(a[0]); if (!w.full()) return NaN;
  let hi = -Infinity, lo = Infinity; for (let j = 0; j < L; j++) { const v = w.b[j]; if (v > hi) hi = v; if (v < lo) lo = v; } return hi - lo;
});
def('ta.mode', ['source', 'length'], (a, st) => {
  const L = toLen(a[1]); if (!L) return NaN; const w = win(st, L); w.push(a[0]); if (!w.full()) return NaN;
  const m = new Map(); for (let j = 0; j < L; j++) m.set(w.b[j], (m.get(w.b[j]) || 0) + 1);
  let best = NaN, bc = 0; for (const [v, c] of m) if (c > bc || (c === bc && v < best)) { best = v; bc = c; } return best;
});
def('ta.cog', ['source', 'length'], (a, st) => {
  const L = toLen(a[1]); if (!L) return NaN; const w = win(st, L); w.push(a[0]); if (!w.full()) return NaN;
  let num = 0, den = 0; for (let k = 0; k < L; k++) { const v = w.at(k); num += v * (k + 1); den += v; } return den === 0 ? NaN : -num / den;
});
def('ta.max', ['source'], (a, st) => { st.m = st.m === undefined || a[0] > st.m ? a[0] : st.m; return st.m; });
def('ta.min', ['source'], (a, st) => { st.m = st.m === undefined || a[0] < st.m ? a[0] : st.m; return st.m; });
def('ta.pvt', [], (a, st, rt) => { const D = rt.D, i = D.i; st.s = (st.s || 0) + (i === 0 || D.c[i - 1] === 0 ? 0 : ((D.c[i] - D.c[i - 1]) / D.c[i - 1]) * D.v[i]); return st.s; });
def('ta.nvi', [], (a, st, rt) => { const D = rt.D, i = D.i; if (st.s === undefined) st.s = 1; else if (D.v[i] < D.v[i - 1]) st.s += st.s * ((D.c[i] - D.c[i - 1]) / D.c[i - 1]); return st.s; });
def('ta.pvi', [], (a, st, rt) => { const D = rt.D, i = D.i; if (st.s === undefined) st.s = 1; else if (D.v[i] > D.v[i - 1]) st.s += st.s * ((D.c[i] - D.c[i - 1]) / D.c[i - 1]); return st.s; });
def('ta.iii', [], (a, st, rt) => { const D = rt.D, i = D.i, r = D.h[i] - D.l[i]; st.s = (st.s || 0) + (r === 0 || D.v[i] === 0 ? 0 : ((2 * D.c[i] - D.h[i] - D.l[i]) / (r * D.v[i]))); return st.s; });
def('ta.wad', [], (a, st, rt) => { const D = rt.D, i = D.i; if (i === 0) { st.s = 0; return 0; } const trh = Math.max(D.h[i], D.c[i - 1]), trl = Math.min(D.l[i], D.c[i - 1]); st.s = (st.s || 0) + (D.c[i] > D.c[i - 1] ? D.c[i] - trl : D.c[i] < D.c[i - 1] ? D.c[i] - trh : 0); return st.s; });

// variable-style ta members that need per-bar state
export const TA_VARS = new Set(['ta.obv', 'ta.accdist', 'ta.vwap', 'ta.tr', 'ta.pvt', 'ta.nvi', 'ta.pvi', 'ta.iii', 'ta.wad']);
export { isNum };
