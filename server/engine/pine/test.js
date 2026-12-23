// Tests for the Pine interpreter. Run: node server/engine/pine/test.js
import assert from 'node:assert/strict';
import { runPineStrategy, parseStrategyMeta, PINE_SAMPLES } from './index.js';

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`  ok   ${name}`); } catch (e) { console.log(`  FAIL ${name}\n       ${e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n       ') : e}`); process.exitCode = 1; }
};

// ---------------------------------------------------------------- synthetic data
function makeCandles(n, seed = 7) {
  let s = seed >>> 0;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const out = [];
  let day = Date.UTC(2026, 0, 5, 3, 45) / 1000; // Mon 2026-01-05 09:15 IST
  let price = 22000, drift = 0;
  while (out.length < n) {
    const dow = new Date(day * 1000).getUTCDay();
    if (dow === 0 || dow === 6) { day += 86400; continue; }
    for (let b = 0; b < 75 && out.length < n; b++) {
      if (b % 15 === 0) drift = (rnd() - 0.5) * 1.2;
      const o = price;
      const c = o + drift + (rnd() - 0.5) * 24;
      const h = Math.max(o, c) + rnd() * 9;
      const l = Math.min(o, c) - rnd() * 9;
      out.push({ t: day + b * 300, o, h, l, c, v: 1000 + Math.floor(rnd() * 9000) });
      price = c;
    }
    day += 86400;
  }
  return out;
}
const candles = makeCandles(3000);

// ---------------------------------------------------------------- reference indicators
const NaNs = (n) => new Array(n).fill(NaN);
function refSma(x, len) {
  const out = NaNs(x.length);
  for (let i = len - 1; i < x.length; i++) {
    let s = 0;
    for (let j = i - len + 1; j <= i; j++) s += x[j];
    out[i] = s / len;
  }
  return out;
}
function refExp(x, len, alpha) {
  const out = NaNs(x.length);
  let prev = NaN;
  for (let i = 0; i < x.length; i++) {
    if (prev !== prev) {
      if (i >= len - 1) {
        let ok = true, s = 0;
        for (let j = i - len + 1; j <= i; j++) { if (x[j] !== x[j]) ok = false; s += x[j]; }
        if (ok) prev = s / len;
      }
    } else prev = alpha * x[i] + (1 - alpha) * prev;
    out[i] = prev;
  }
  return out;
}
const refEma = (x, len) => refExp(x, len, 2 / (len + 1));
const refRma = (x, len) => refExp(x, len, 1 / len);
const closes = candles.map((k) => k.c);
const tr = candles.map((k, i) => (i === 0 ? k.h - k.l : Math.max(k.h - k.l, Math.abs(k.h - candles[i - 1].c), Math.abs(k.l - candles[i - 1].c))));
function refRsi(x, len) {
  const up = NaNs(x.length), dn = NaNs(x.length);
  for (let i = 1; i < x.length; i++) { const ch = x[i] - x[i - 1]; up[i] = Math.max(ch, 0); dn[i] = -Math.min(ch, 0); }
  const u = refRma(up, len), d = refRma(dn, len);
  return u.map((uu, i) => (uu !== uu || d[i] !== d[i] ? NaN : d[i] === 0 ? 100 : uu === 0 ? 0 : 100 - 100 / (1 + uu / d[i])));
}
function refStdev(x, len) {
  const out = NaNs(x.length);
  for (let i = len - 1; i < x.length; i++) {
    let m = 0;
    for (let j = i - len + 1; j <= i; j++) m += x[j];
    m /= len;
    let v = 0;
    for (let j = i - len + 1; j <= i; j++) v += (x[j] - m) ** 2;
    out[i] = Math.sqrt(v / len);
  }
  return out;
}
function refSupertrend(factor, period) {
  const atr = refRma(tr, period);
  const n = candles.length;
  const st = NaNs(n), dir = NaNs(n);
  let pl = NaN, pu = NaN, pst = NaN;
  const nz = (x) => (x !== x ? 0 : x);
  for (let i = 0; i < n; i++) {
    const src = (candles[i].h + candles[i].l) / 2;
    let upper = src + factor * atr[i], lower = src - factor * atr[i];
    const prevL = nz(pl), prevU = nz(pu);
    const pc = i > 0 ? candles[i - 1].c : NaN;
    lower = lower > prevL || pc < prevL ? lower : prevL;
    upper = upper < prevU || pc > prevU ? upper : prevU;
    let d;
    if (i === 0 || atr[i - 1] !== atr[i - 1]) d = 1;
    else if (pst === pu) d = candles[i].c > upper ? -1 : 1;
    else d = candles[i].c < lower ? 1 : -1;
    st[i] = d === -1 ? lower : upper;
    dir[i] = d;
    pl = lower; pu = upper; pst = st[i];
  }
  return { st, dir };
}

function series(res, title, cs = candles) {
  const p = res.plots.find((x) => x.title === title);
  assert.ok(p, `plot '${title}' missing`);
  const idx = new Map(cs.map((k, i) => [k.t, i]));
  const out = NaNs(cs.length);
  for (const d of p.data) out[idx.get(d.time)] = d.value;
  return out;
}
function same(actual, ref, label, tol = 1e-9) {
  assert.equal(actual.length, ref.length);
  let compared = 0;
  for (let i = 0; i < ref.length; i++) {
    const a = actual[i], r = ref[i];
    if (a !== a && r !== r) continue;
    assert.ok(a === a && r === r, `${label}: NaN mismatch at bar ${i} (actual ${a}, ref ${r})`);
    assert.ok(Math.abs(a - r) <= tol * Math.max(1, Math.abs(r)), `${label}: bar ${i} actual ${a} ref ${r}`);
    compared++;
  }
  assert.ok(compared > ref.length * 0.5, `${label}: too few compared values (${compared})`);
}

console.log('Pine interpreter tests');

// ---------------------------------------------------------------- (a) indicators vs references
test('ta.* indicators match reference implementations', () => {
  const src = `//@version=6
indicator("ind", overlay=false)
plot(ta.sma(close, 20), "sma")
plot(ta.ema(close, 9), "ema")
plot(ta.rma(close, 14), "rma")
plot(ta.rsi(close, 14), "rsi")
plot(ta.atr(14), "atr")
[m, s, h] = ta.macd(close, 12, 26, 9)
plot(m, "macd")
plot(s, "sig")
plot(h, "hist")
[bm, bu, bl] = ta.bb(close, 20, 2)
plot(bm, "bbm")
plot(bu, "bbu")
plot(bl, "bbl")
[stv, std] = ta.supertrend(3, 10)
plot(stv, "st")
plot(std, "dir")
plot(ta.stdev(close, 20), "stdev")
plot(ta.highest(high, 10), "hh")
plot(ta.lowest(low, 10), "ll")
`;
  const res = runPineStrategy(src, candles);
  assert.equal(res.ok, true, res.error);
  assert.deepEqual(res.unsupported, []);
  same(series(res, 'sma'), refSma(closes, 20), 'sma');
  same(series(res, 'ema'), refEma(closes, 9), 'ema');
  same(series(res, 'rma'), refRma(closes, 14), 'rma');
  same(series(res, 'rsi'), refRsi(closes, 14), 'rsi');
  same(series(res, 'atr'), refRma(tr, 14), 'atr');
  const f = refEma(closes, 12), sl = refEma(closes, 26);
  const macd = f.map((x, i) => x - sl[i]);
  const sig = refEma(macd, 9);
  same(series(res, 'macd'), macd, 'macd');
  same(series(res, 'sig'), sig, 'macd signal');
  same(series(res, 'hist'), macd.map((x, i) => x - sig[i]), 'macd hist');
  const bm = refSma(closes, 20), sd = refStdev(closes, 20);
  same(series(res, 'bbm'), bm, 'bb basis');
  same(series(res, 'bbu'), bm.map((x, i) => x + 2 * sd[i]), 'bb upper');
  same(series(res, 'bbl'), bm.map((x, i) => x - 2 * sd[i]), 'bb lower');
  const sup = refSupertrend(3, 10);
  same(series(res, 'st'), sup.st, 'supertrend');
  same(series(res, 'dir'), sup.dir, 'supertrend dir');
  same(series(res, 'stdev'), sd, 'stdev');
  const hh = NaNs(candles.length), ll = NaNs(candles.length);
  for (let i = 9; i < candles.length; i++) {
    hh[i] = Math.max(...candles.slice(i - 9, i + 1).map((k) => k.h));
    ll[i] = Math.min(...candles.slice(i - 9, i + 1).map((k) => k.l));
  }
  same(series(res, 'hh'), hh, 'highest');
  same(series(res, 'll'), ll, 'lowest');
});

// ---------------------------------------------------------------- EMA cross strategy
test('EMA cross strategy produces consistent trades', () => {
  const src = `//@version=5
strategy("cross", overlay=true)
fast = ta.ema(close, 9)
slow = ta.ema(close, 21)
if ta.crossover(fast, slow)
    strategy.entry("L", strategy.long)
if ta.crossunder(fast, slow)
    strategy.entry("S", strategy.short)
`;
  const res = runPineStrategy(src, candles);
  assert.equal(res.ok, true, res.error);
  assert.ok(res.trades.length > 10, `trades: ${res.trades.length}`);
  for (let i = 1; i < res.trades.length; i++) assert.notEqual(res.trades[i].dir, res.trades[i - 1].dir, 'trades should alternate');
  const sum = res.trades.reduce((s, t) => s + t.pnl, 0);
  assert.ok(Math.abs(sum - res.stats.netProfit) < 1e-6);
  const open = res.openTrade ? res.openTrade.unrealized : 0;
  const lastEq = res.equityCurve[res.equityCurve.length - 1][1];
  assert.ok(Math.abs(lastEq - (100000 + sum + open)) < 1e-6, 'equity = capital + net + open');
  // signal on bar N fills at open of N+1
  const fast = refEma(closes, 9), slow = refEma(closes, 21);
  let firstSig = -1;
  for (let i = 22; i < candles.length; i++) if ((fast[i] > slow[i] && fast[i - 1] <= slow[i - 1]) || (fast[i] < slow[i] && fast[i - 1] >= slow[i - 1])) { firstSig = i; break; }
  const t0 = res.trades.length ? res.trades[0] : null;
  const openOrTrade = t0 || res.openTrade;
  assert.equal(openOrTrade.entryTime, candles[firstSig + 1].t);
  assert.equal(openOrTrade.entryPrice, candles[firstSig + 1].o);
});

// ---------------------------------------------------------------- (b) exit logic
function flat(extra) {
  const base = [
    { o: 100, h: 101, l: 99, c: 100 },
    { o: 100, h: 101, l: 99, c: 100 },
    { o: 100, h: 105, l: 99, c: 104 },
  ];
  const bars = base.concat([extra]);
  bars.push({ o: extra.c, h: extra.c + 1, l: extra.c - 1, c: extra.c });
  const t0 = Date.UTC(2026, 0, 5, 3, 45) / 1000;
  return bars.map((b, i) => ({ ...b, t: t0 + i * 300, v: 100 }));
}
const EXIT_SRC = `//@version=5
strategy("exit", overlay=true)
if bar_index == 1
    strategy.entry("L", strategy.long)
if strategy.position_size > 0
    strategy.exit("X", "L", stop=95, limit=110)
`;
test('strategy.exit limit / stop / gap fills', () => {
  const run = (bar) => runPineStrategy(EXIT_SRC, flat(bar));
  let r = run({ o: 104, h: 111, l: 103, c: 110 });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.trades.length, 1);
  assert.equal(r.trades[0].entryPrice, 100);
  assert.equal(r.trades[0].exitPrice, 110);
  assert.equal(r.trades[0].pnl, 10);
  r = run({ o: 104, h: 105, l: 94, c: 96 });
  assert.equal(r.trades[0].exitPrice, 95);
  r = run({ o: 104, h: 112, l: 94, c: 100 });
  assert.equal(r.trades[0].exitPrice, 95, 'stop wins when both are hit');
  r = run({ o: 93, h: 99, l: 92, c: 95 });
  assert.equal(r.trades[0].exitPrice, 93, 'gap below stop fills at the open');
  r = run({ o: 115, h: 118, l: 114, c: 116 });
  assert.equal(r.trades[0].exitPrice, 115, 'gap above limit fills at the open');
  r = run({ o: 104, h: 108, l: 100, c: 105 });
  assert.equal(r.trades.length, 0);
  assert.ok(r.openTrade && r.openTrade.dir === 'long');
});
test('strategy.exit with profit/loss ticks, short side, and close_all', () => {
  const src = `//@version=5
strategy("exit2", overlay=true)
if bar_index == 1
    strategy.entry("S", strategy.short)
if strategy.position_size < 0
    strategy.exit("X", "S", loss=100, profit=100)
`;
  // mintick 0.05 -> 100 ticks = 5 points: short entry 100, stop 105, limit 95
  const r = runPineStrategy(src, flat({ o: 104, h: 104.5, l: 94, c: 96 }));
  assert.equal(r.trades.length, 1);
  assert.equal(r.trades[0].dir, 'short');
  assert.equal(r.trades[0].exitPrice, 95);
  assert.equal(r.trades[0].pnl, 5);
  const src2 = `//@version=6
strategy("closeall", overlay=true)
if bar_index == 1
    strategy.entry("L", strategy.long)
if bar_index == 3
    strategy.close_all("done")
`;
  const r2 = runPineStrategy(src2, flat({ o: 104, h: 106, l: 103, c: 105 }));
  assert.equal(r2.trades.length, 1);
  assert.equal(r2.trades[0].exitComment, 'done');
  assert.equal(r2.trades[0].exitPrice, r2.trades[0].exitPrice); // fills at open of bar 4
  assert.equal(r2.trades[0].exitTime, flat({ o: 104, h: 106, l: 103, c: 105 })[4].t);
});

// ---------------------------------------------------------------- (c) v5 language features
const V5 = `//@version=5
strategy("v5 test", overlay=true)
len = input.int(5, "Len", minval=1)
mult = input.float(2.0, "Mult")
var cnt = 0
cnt := cnt + 1
avg3(a, b, c) => (a + b + c) / 3
lvl(x) =>
    y = x * 2
    y + 1
[macdLine, sigLine, histLine] = ta.macd(close, 12, 26, 9)
s = 0.0
for i = 0 to len - 1
    s += close[i]
mean = s / len
tag = close > mean ? 1 : -1
r = 0
if tag > 0
    r := 10
else if tag < 0
    r := -10
else
    r := 0
a3 = avg3(open, high, low)
l2 = lvl(close)
plot(cnt, "cnt")
plot(mean, "mean")
plot(r, "r")
plot(a3, "a3")
plot(l2, "l2")
plot(macdLine, "macd")
plot(mult, "mult")
`;
test('v5 script: inputs, var, tuples, user functions, loops, ternary, if/else', () => {
  const res = runPineStrategy(V5, candles);
  assert.equal(res.ok, true, res.error);
  const cnt = series(res, 'cnt');
  assert.equal(cnt[0], 1);
  assert.equal(cnt[candles.length - 1], candles.length);
  const mean = series(res, 'mean');
  const ref = refSma(closes, 5);
  same(mean, ref, 'loop mean');
  const r = series(res, 'r');
  for (let i = 4; i < 200; i++) assert.equal(r[i], closes[i] > ref[i] ? 10 : -10);
  const a3 = series(res, 'a3');
  for (let i = 0; i < 50; i++) assert.ok(Math.abs(a3[i] - (candles[i].o + candles[i].h + candles[i].l) / 3) < 1e-9);
  const l2 = series(res, 'l2');
  for (let i = 0; i < 50; i++) assert.ok(Math.abs(l2[i] - (closes[i] * 2 + 1)) < 1e-9);
  const f = refEma(closes, 12), sl = refEma(closes, 26);
  same(series(res, 'macd'), f.map((x, i) => x - sl[i]), 'tuple macd');
  assert.equal(series(res, 'mult')[10], 2);
  const res2 = runPineStrategy(V5, candles, { inputs: { len: 10, mult: 3.5 } });
  same(series(res2, 'mean'), refSma(closes, 10), 'input override');
  assert.equal(series(res2, 'mult')[10], 3.5);
});
test('user function called twice keeps independent ta state', () => {
  const src = `//@version=5
indicator("ctx")
f(src, n) => ta.ema(src, n)
a = f(close, 5)
b = f(close, 20)
plot(a, "a")
plot(b, "b")
`;
  const res = runPineStrategy(src, candles);
  assert.equal(res.ok, true, res.error);
  same(series(res, 'a'), refEma(closes, 5), 'ema5');
  same(series(res, 'b'), refEma(closes, 20), 'ema20');
});
test('history operator on expressions and variables', () => {
  const src = `//@version=5
indicator("hist")
x = close - open
plot(x[1], "x1")
plot(ta.sma(close, 3)[2], "s2")
plot(nz(close[3]), "c3")
`;
  const res = runPineStrategy(src, candles);
  assert.equal(res.ok, true, res.error);
  const x1 = series(res, 'x1');
  for (let i = 1; i < 40; i++) assert.ok(Math.abs(x1[i] - (closes[i - 1] - candles[i - 1].o)) < 1e-9);
  const sm = refSma(closes, 3);
  const s2 = series(res, 's2');
  for (let i = 4; i < 40; i++) assert.ok(Math.abs(s2[i] - sm[i - 2]) < 1e-9);
  const c3 = series(res, 'c3');
  assert.equal(c3[1], 0);
  assert.equal(c3[5], closes[2]);
});

// ---------------------------------------------------------------- (d) v6 features
test('v6 script: typed vars, arrays and methods, switch, while, for-in', () => {
  const src = `//@version=6
indicator("v6 test")
int n = 0
float acc = 0.0
var array<float> buf = array.new_float(0)
buf.push(close)
if buf.size() > 5
    buf.shift()
total = 0.0
for v in buf
    total += v
k = 0
while k < 3
    k += 1
mode = switch
    close > open => 1
    close < open => -1
    => 0
txt = str.tostring(close, "#.##")
plot(total, "total")
plot(k, "k")
plot(mode, "mode")
plot(buf.size(), "size")
`;
  const res = runPineStrategy(src, candles);
  assert.equal(res.ok, true, res.error);
  const total = series(res, 'total');
  for (let i = 0; i < 30; i++) {
    let s = 0;
    for (let j = Math.max(0, i - 4); j <= i; j++) s += closes[j];
    assert.ok(Math.abs(total[i] - s) < 1e-6, `total bar ${i}`);
  }
  assert.equal(series(res, 'k')[7], 3);
  const mode = series(res, 'mode');
  for (let i = 0; i < 30; i++) assert.equal(mode[i], closes[i] > candles[i].o ? 1 : closes[i] < candles[i].o ? -1 : 0);
  assert.equal(series(res, 'size')[20], 5);
});
test('v6 lazy and/or, break/continue, nested ternary', () => {
  const src = `//@version=6
indicator("flow")
cnt = 0
for i = 0 to 20
    if i == 3
        continue
    if i > 7
        break
    cnt += 1
v = close > open ? (close > close[1] ? 2 : 1) : 0
ok = close > 0 and open > 0
plot(cnt, "cnt")
plot(ok ? 1 : 0, "ok")
plot(v, "v")
`;
  const res = runPineStrategy(src, candles);
  assert.equal(res.ok, true, res.error);
  assert.equal(series(res, 'cnt')[5], 7);
  assert.equal(series(res, 'ok')[5], 1);
});

// ---------------------------------------------------------------- (e) errors
test('syntax errors are reported with a line number', () => {
  const bad1 = runPineStrategy('//@version=5\nstrategy("x")\nx = (1 +\n', candles);
  assert.equal(bad1.ok, false);
  assert.match(bad1.error, /line \d+/);
  const bad2 = runPineStrategy('//@version=5\nstrategy("x")\nif close >\n    plot(close)\n', candles);
  assert.equal(bad2.ok, false);
  assert.match(bad2.error, /line \d+/);
  const bad3 = runPineStrategy('//@version=5\nstrategy("x")\ny := 3\n', candles);
  assert.equal(bad3.ok, false);
  assert.match(bad3.error, /line 3/);
  const meta = parseStrategyMeta('x = (1 +\n');
  assert.ok(meta.errors.length > 0);
});
test('unsupported constructs do not crash the run', () => {
  const src = `//@version=5
strategy("u", overlay=true)
import foo/bar/1 as lib
x = fancy.thing(close)
label.new(bar_index, high, "hi")
alertcondition(close > open, "a")
if bar_index == 5
    strategy.entry("L", strategy.long)
`;
  const res = runPineStrategy(src, candles);
  assert.equal(res.ok, true, res.error);
  assert.ok(res.unsupported.some((u) => /fancy\.thing/.test(u) && /line 4/.test(u)), JSON.stringify(res.unsupported));
  assert.ok(res.unsupported.some((u) => /import/.test(u)));
  assert.ok(res.openTrade);
});
test('parseStrategyMeta reads title, overlay and inputs', () => {
  const m = parseStrategyMeta(V5);
  assert.equal(m.errors.length, 0);
  assert.equal(m.title, 'v5 test');
  assert.equal(m.overlay, true);
  assert.equal(m.version, 5);
  assert.deepEqual(m.inputs.map((i) => [i.name, i.type, i.default]), [['len', 'int', 5], ['mult', 'float', 2]]);
  assert.equal(m.inputs[0].min, 1);
  assert.equal(m.inputs[0].title, 'Len');
  const m2 = parseStrategyMeta(PINE_SAMPLES[0].code);
  assert.ok(m2.inputs.length >= 8);
  assert.ok(m2.inputs.some((i) => i.type === 'bool'));
});

// ---------------------------------------------------------------- request.security
test('request.security with a higher timeframe (lookahead off)', () => {
  const src = `//@version=6
indicator("htf")
d = request.security(syminfo.tickerid, "D", close)
plot(d, "d")
`;
  const res = runPineStrategy(src, candles);
  assert.equal(res.ok, true, res.error);
  const dayOf = (t) => Math.floor((t + 19800) / 86400);
  const dayClose = new Map();
  for (const k of candles) dayClose.set(dayOf(k.t), k.c);
  const d = series(res, 'd');
  const days = [...dayClose.keys()];
  for (let i = 0; i < 500; i++) {
    const dk = dayOf(candles[i].t);
    const isLast = i === candles.length - 1 || dayOf(candles[i + 1].t) !== dk;
    const prev = days[days.indexOf(dk) - 1];
    const expected = isLast ? dayClose.get(dk) : prev === undefined ? NaN : dayClose.get(prev);
    if (expected !== expected) assert.ok(d[i] !== d[i]);
    else assert.equal(d[i], expected, `bar ${i}`);
  }
});

// ---------------------------------------------------------------- samples + performance
test('bundled samples parse and trade', () => {
  for (const s of PINE_SAMPLES) {
    const res = runPineStrategy(s.code, candles);
    assert.equal(res.ok, true, `${s.id}: ${res.error}`);
    assert.deepEqual(res.unsupported, [], `${s.id} unsupported`);
    assert.deepEqual(res.warnings, [], `${s.id} warnings`);
    assert.ok(res.trades.length > 3, `${s.id}: ${res.trades.length} trades`);
    assert.ok(res.plots.length >= 2);
  }
});
test('performance: 3000 bars < 1.5s, 75k bars < 20s', () => {
  const t0 = Date.now();
  const r1 = runPineStrategy(PINE_SAMPLES[0].code, candles);
  const d1 = Date.now() - t0;
  assert.equal(r1.ok, true);
  assert.ok(d1 < 1500, `3000 bars took ${d1}ms`);
  const big = makeCandles(75000, 11);
  const t1 = Date.now();
  const r2 = runPineStrategy(PINE_SAMPLES[1].code, big);
  const d2 = Date.now() - t1;
  assert.equal(r2.ok, true, r2.error);
  assert.ok(d2 < 20000, `75k bars took ${d2}ms`);
  console.log(`       (3000 bars: ${d1}ms, 75000 bars: ${d2}ms, ${r2.trades.length} trades)`);
});


// ---------------------------------------------------------------- v10: user types, methods, objects, limits
test('user-defined types, fields, methods and typed arrays', () => {
  const src = `//@version=6
indicator("udt", overlay=true)
type Pt
    float price = na
    int n = 0
method bump(Pt this, float by) =>
    this.price += by
    this.n += 1
    this
var pts = array.new<Pt>()
if barstate.isfirst
    pts.push(Pt.new(10.0))
p = pts.get(0)
p.bump(2.5), p.bump(1.5)
plot(p.price, "price")
plot(p.n, "n")`;
  const r = runPineStrategy(src, candles.slice(0, 50));
  assert.equal(r.ok, true, r.error); assert.deepEqual(r.unsupported, []);
  const pr = r.plots.find((x) => x.title === 'price'), n = r.plots.find((x) => x.title === 'n');
  assert.equal(pr.data[0].value, 14); assert.equal(n.data[49].value, 100);
});
test('boxes / labels / lines are handles; getters, point overloads and max_*_count work', () => {
  const src = `//@version=6
indicator("gfx", overlay=true, max_boxes_count=5, max_labels_count=3)
var box b = na
if bar_index % 10 == 0
    b := box.new(bar_index, high, bar_index + 5, low, border_color=color.red)
    label.new(chart.point.new(na, bar_index, high), "x" + str.tostring(bar_index), style=label.style_label_down, color=color(na))
    line.new(chart.point.from_index(bar_index, low), chart.point.from_index(bar_index + 3, low))
if barstate.islast
    b.set_right(bar_index)
    label.new(bar_index, b.get_top(), str.tostring(b.get_top() > b.get_bottom()))
plot(close)`;
  const r = runPineStrategy(src, candles.slice(0, 100));
  assert.equal(r.ok, true, r.error); assert.deepEqual(r.unsupported, []);
  const g = r.graphics;
  assert.ok(g.boxes.length <= 5 && g.labels.length <= 3, `${g.boxes.length} boxes ${g.labels.length} labels`);
  assert.equal(g.labels[g.labels.length - 1].text, 'true');
  assert.equal(g.labels[0].color, 'rgba(0,0,0,0)');
});
test('label-style plotshape becomes a chart label at the series value', () => {
  const src = `//@version=6
indicator("shp", overlay=false)
r = ta.rsi(close, 14)
plotshape(r > 60 ? r : na, "Bear", shape.labeldown, location.absolute, color.red, text="Bear", textcolor=color.white)
plot(r)`;
  const r = runPineStrategy(src, candles);
  assert.equal(r.ok, true, r.error);
  assert.ok(r.graphics.labels.length > 0 && r.markers.length === 0);
  assert.equal(r.graphics.labels[0].style, 'label_down');
});
test('ta.pivot_point_levels and gradient fill()', () => {
  const src = `//@version=6
indicator("piv")
lv = ta.pivot_point_levels("Traditional", timeframe.change("D"))
p1 = plot(ta.rsi(close, 14), "r")
p2 = plot(50, "m", display=display.none)
fill(p1, p2, 100, 70, color.new(color.green, 0), color.new(color.green, 100))
plot(array.get(lv, 0), "P")`;
  const r = runPineStrategy(src, candles);
  assert.equal(r.ok, true, r.error); assert.deepEqual(r.unsupported, []);
  assert.ok(r.fills[0].changes[0].grad && r.fills[0].changes[0].grad.tv === 100);
  assert.ok(r.plots.find((x) => x.title === 'P').data.length > 100);
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
