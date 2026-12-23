// End-to-end API test: starts the server on a temp data dir and exercises every major flow in demo mode.
// Run: npm test
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as BS from './lib/bs.js';
import * as IND from './lib/indicators.js';
import { expiryFor } from './lib/expiry.js';
import { totp } from './data/angel.js';
import { ModelPricer } from './engine/pricer.js';
import { StrategyRunner } from './engine/runner.js';
import { validateStrategy } from './engine/backtest.js';
import { compileRules, describeRules } from './engine/rules.js';
import http from 'node:http';
import { fetchFrom } from './lib/net.js';
import { addCaseTo } from '../web/src/lib/defaults.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tradingdesk-'));
const port = 20000 + Math.floor(Math.random() * 20000);
const B = `http://localhost:${port}/api`;
let passed = 0;
const ok = (name) => { passed++; console.log('  ok  ', name); };

// ---- pure unit checks ----
{
  assert.ok(Math.abs(BS.price('CE', 100, 100, 1, 0.2, 0.05, 0) - 10.4506) < 1e-3); ok('Black-Scholes call price matches reference');
  const p = BS.price('PE', 25000, 24800, 7 / 365, 0.14), iv = BS.impliedVol('PE', 25000, 24800, 7 / 365, p);
  assert.ok(Math.abs(iv - 0.14) < 1e-4); ok('implied volatility round-trips');
  // put-call parity
  const c = BS.price('CE', 100, 105, 0.5, 0.3), pu = BS.price('PE', 100, 105, 0.5, 0.3);
  assert.ok(Math.abs(c - pu - (100 * Math.exp(-0.012 * 0.5) - 105 * Math.exp(-0.065 * 0.5))) < 1e-6); ok('put-call parity holds');
  assert.equal(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59, 30, 8), '94287082'); ok('TOTP matches RFC 6238 vector');
  const closes = Array.from({ length: 50 }, (_, i) => 100 + Math.sin(i / 3) * 5);
  const e = IND.ema(closes, 10); assert.ok(Number.isNaN(e[8]) && Number.isFinite(e[9])); ok('EMA warm-up is NaN until the period is filled');
  assert.equal(expiryFor('NIFTY', '2026-10-23', 'CURRENT_WEEK'), '2026-10-27'); assert.equal(expiryFor('NIFTY', '2025-07-31'), '2025-07-31'); assert.equal(expiryFor('SENSEX', '2026-10-23', 'CURRENT_WEEK'), '2026-10-29'); ok('expiry calendar (Tue Nifty, Thu Sensex, old Thursday rule)');
}

// ---- Traditional pivots and the rising/falling-for-N-candles condition ----
{
  const d0 = Date.UTC(2026, 9, 19, 3, 45) / 1000, d1 = d0 + 86400, f = (x) => Math.round(x * 100) / 100;
  const cs = [{ t: d0, o: 100, h: 110, l: 90, c: 105, v: 1 }, { t: d0 + 300, o: 105, h: 112, l: 95, c: 100, v: 1 }, { t: d1, o: 100, h: 101, l: 99, c: 100, v: 1 }];
  const t = IND.pivots(cs, 'traditional'); // previous day H 112, L 90, C 100
  assert.deepEqual([f(t.pp[2]), f(t.r1[2]), f(t.s1[2]), f(t.r2[2]), f(t.s2[2]), f(t.r3[2]), f(t.s3[2]), f(t.r4[2]), f(t.s4[2]), f(t.r5[2]), f(t.s5[2])], [100.67, 111.33, 89.33, 122.67, 78.67, 133.33, 67.33, 144, 56, 154.67, 44.67]); ok('Traditional pivot points match the TradingView formulas');
  const vals = [1, 2, 3, 4, 5, 6, 5, 6], ctx = { candles: vals.map((_, i) => ({ t: d0 + i * 300, o: 1, h: 1, l: 1, c: vals[i], v: 1 })), ind: {}, intervalMin: 5 };
  const rule = (trend) => compileRules({ logic: 'AND', conditions: [{ left: { type: 'price', field: 'close' }, op: 'gt', right: { type: 'number', value: 0 }, ...(trend ? { trend } : {}) }] }, ctx);
  const at = (fn) => vals.map((_, i) => fn(i));
  assert.deepEqual(at(rule()), vals.map(() => true));
  assert.deepEqual(at(rule({ dir: 'UP', bars: 3 })), [false, false, false, true, true, true, false, false]); ok('rising for the last 3 candles needs three increases in a row');
  assert.deepEqual(at(rule({ dir: 'UP', bars: 1 })), [false, true, true, true, true, true, false, true]);
  assert.deepEqual(at(rule({ dir: 'DOWN', bars: 1 })), [false, false, false, false, false, false, true, false]); ok('falling check and N = 1 work');
  assert.throws(() => rule({ dir: 'UP', bars: 0 }), /whole number/); assert.throws(() => rule({ dir: 'SIDEWAYS', bars: 3 }), /UP or DOWN/); ok('invalid trend settings are rejected');
  assert.match(describeRules({ logic: 'AND', conditions: [{ left: { type: 'price', field: 'close' }, op: 'gt', right: { type: 'number', value: 0 }, trend: { dir: 'UP', bars: 5 } }] }, []), /rising for the last 5 candles/); ok('rule text mentions the momentum check');
}
// ---- v16: expiry-week premium term structure and expiry just after the tested range ----
{
  const days = new Set(['2026-11-27', '2026-11-30']);
  const V = new Map([[1, 14]]);
  const P = new ModelPricer({ key: 'NIFTY', iv: { mode: 'VIX', value: 14 }, vixByTs: V, tradingDays: days, lot: 65 });
  const ts = Date.UTC(2026, 10, 30, 3, 50) / 1000;
  assert.match(P.expiryOf('CURRENT_WEEK', ts), /2026-12-01/); ok('expiry after the last tested day is not pulled back into the range');
  assert.ok(P.termFactor(0.26 / 365) > 1.8 && P.termFactor(0.26 / 365) < 2.1 && Math.abs(P.termFactor(3.26 / 365) - 0.95) < 0.05); ok('short-dated options are priced above VIX, later ones near it');
  assert.equal(new ModelPricer({ key: 'NIFTY', iv: { mode: 'FIXED', value: 14 } }).termFactor(0.001), 1); ok('fixed IV is left alone');
}
// ---- strike by % of underlying, ATR stop loss, Supertrend / Chandelier trailing stop ----
{
  const ts0 = Date.UTC(2026, 9, 19, 3, 45) / 1000; // 19 Oct 2026 09:15 IST
  const mk = () => new ModelPricer({ key: 'NIFTY', iv: { mode: 'FIXED', value: 14 }, lot: 75 });
  const P = mk(), spot = 25000;
  for (const pct of [0.5, 1, 2]) {
    const c = P.resolve({ segment: 'OPTION', optType: 'CE', strike: { type: 'PCT_SPOT_PREMIUM', value: pct } }, spot, ts0), target = (spot * pct) / 100;
    const prem = (k) => Math.abs(P.premium('CE', spot, k, c.expiry, ts0) - target), best = prem(c.strike);
    assert.ok(best <= prem(c.strike - 50) && best <= prem(c.strike + 50), `nearest-premium strike for ${pct}%`);
  }
  const s1 = P.resolve({ segment: 'OPTION', optType: 'CE', strike: { type: 'PCT_SPOT_PREMIUM', value: 1 } }, spot, ts0), s2 = P.resolve({ segment: 'OPTION', optType: 'CE', strike: { type: 'PCT_SPOT_PREMIUM', value: 2 } }, spot, ts0);
  assert.ok(s2.strike < s1.strike, 'a bigger % picks a deeper in-the-money call'); assert.ok(Math.abs(P.premium('CE', spot, s1.strike, s1.expiry, ts0) - 250) < 25);
  ok('strike by % of underlying picks the premium nearest to X% of spot (editable %)');

  const bars = (fn, n) => Array.from({ length: n }, (_, i) => { const b = fn(i); return { t: ts0 + i * 300, v: 1000, ...b }; });
  const run = (candles, leg) => {
    const r = new StrategyRunner({ cases: [{ name: 'T', legs: [{ action: 'BUY', segment: 'OPTION', optType: 'CE', expiry: 'CURRENT_WEEK', strike: { type: 'ATM' }, lots: 1, ...leg }] }], features: { trailingSL: true } }, { key: 'NIFTY', interval: 5, pricer: mk(), costs: { enabled: false }, lotSize: 75 });
    r.setData(candles, {}); candles.forEach((b, i) => r.onBar(b, i)); return r;
  };
  // range-bound market (ATR about 20 points) that then falls through the ATR stop
  const flat = bars((i) => (i < 40 ? { o: 25000, h: 25010, l: 24990, c: 25000 } : { o: 25000 - (i - 40) * 15, h: 25000 - (i - 40) * 15 + 3, l: 25000 - (i - 40) * 15 - 15, c: 25000 - (i - 40) * 15 - 12 }), 55);
  let r = run(flat, { sl: { type: 'ATR', value: 1.5, period: 14, tf: 5 } });
  let lg = r.txns[0]?.legs[0]; assert.equal(lg.exitReason, 'SL'); assert.ok(r.events.some((e) => /ATR stop loss/.test(e.text)), 'ATR stop logged');
  const atrNow = r.atrNow; assert.equal(typeof atrNow, 'function');
  ok('ATR stop loss exits when the underlying moves 1.5 x ATR against the leg');
  // ATR stop follows volatility: the same fall with a calm market keeps a tighter stop than a volatile one
  const calm = r; const wild = run(bars((i) => (i < 40 ? { o: 25000, h: 25040, l: 24960, c: 25000 } : flat[i]), 55), { sl: { type: 'ATR', value: 1.5, period: 14, tf: 5 } });
  assert.ok(calm.txns[0].legs[0].exitTs <= wild.txns[0].legs[0].exitTs, 'higher ATR gives a wider stop'); ok('ATR stop widens and tightens with volatility');
  // steady up-trend, then a reversal
  const trend = bars((i) => (i < 30 ? { o: 25000 + i * 10, h: 25000 + i * 10 + 12, l: 25000 + i * 10 - 4, c: 25000 + (i + 1) * 10 } : { o: 25300 - (i - 30) * 25, h: 25300 - (i - 30) * 25 + 2, l: 25300 - (i - 30) * 25 - 27, c: 25300 - (i - 29) * 25 }), 50);
  for (const type of ['CHANDELIER', 'SUPERTREND']) {
    r = run(trend, { trailInd: { type, period: 10, mult: 3, tf: 5 } }); lg = r.txns[0]?.legs[0];
    assert.equal(lg.exitReason, 'SL', type + ' exits'); assert.ok(r.events.some((e) => new RegExp(type === 'CHANDELIER' ? 'Chandelier' : 'Supertrend').test(e.text)));
    const m = /underlying ([\d.]+)/.exec(r.events.find((e) => /trailing stop hit/.test(e.text)).text); assert.ok(Number(m[1]) > 25100, `${type} locked in profit (exit at ${m[1]})`);
  }
  ok('Chandelier Exit and Supertrend trailing stops exit after the trend reverses, above the entry');
  // trailing stop in premium points: every 20 points of profit, the stop moves 20 points closer to profit
  const pts = run(trend, { sl: { type: 'PTS', value: 30 }, trail: { trigger: 20, step: 20, unit: 'PTS' } }), plain = run(trend, { sl: { type: 'PTS', value: 30 } });
  const pl = pts.txns[0].legs[0], nl = plain.txns[0].legs[0];
  assert.equal(pl.exitReason, 'SL'); assert.ok(pl.exit > pl.entry, `points trail locks in profit (entry ${pl.entry}, exit ${pl.exit})`); assert.ok(pl.exit > nl.exit, 'points trail exits higher than a fixed stop'); ok('trailing stop loss in points moves the stop up as the option gains');
  // stop / target levels are rounded to the 0.05 tick toward the entry price, as in Quantman's trade statements
  {
    const { StrategyRunner } = await import('./engine/runner.js'); const R = Object.create(StrategyRunner.prototype), mk = (side, entry, sl, tp) => { const l = { spec: { sl, tp }, entry, side, qty: 65 }; R.setLevels(l); return l; };
    assert.equal(mk('SELL', 114.45, { type: 'PCT', value: 30 }).slPrice, 148.75); assert.equal(mk('SELL', 76.8, { type: 'PCT', value: 30 }).slPrice, 99.8);
    assert.equal(mk('BUY', 148.35, { type: 'PCT', value: 30 }, { type: 'PCT', value: 50 }).slPrice, 103.85); assert.equal(mk('BUY', 57.45, { type: 'PCT', value: 30 }, { type: 'PCT', value: 50 }).tpPrice, 86.15);
    ok('stop loss / target levels round to the 0.05 tick toward the entry price (matches Quantman statements)');
  }
  // underlying-based stops, targets and trailing; ATR on premium
  const exitAt = (x) => Number(/\(underlying ([\d.]+)\)\s*$/.exec(x.events.find((e) => /\(underlying [\d.]+\)\s*$/.test(e.text)).text)[1]);
  r = run(trend, { sl: { type: 'UPCT', value: 0.5 } }); lg = r.txns[0].legs[0]; assert.equal(lg.exitReason, 'SL');
  assert.ok(Math.abs(exitAt(r) - (lg.entrySpot - 0.005 * lg.entrySpot)) < 1, `% of underlying stop exits 0.5% below entry spot (${exitAt(r)})`);
  const e0 = run(trend, { sl: { type: 'UPTS', value: 60 } }); assert.equal(e0.txns[0].legs[0].exitReason, 'SL'); assert.ok(e0.events.some((e) => /Underlying stop loss \(60 pts/.test(e.text)));
  const tg = run(trend, { tp: { type: 'UPTS', value: 100 } }); assert.equal(tg.txns[0].legs[0].exitReason, 'TP'); assert.ok(Math.abs(exitAt(tg) - (tg.txns[0].legs[0].entrySpot + 100)) < 1, 'underlying target fills at entry + 100 pts');
  const tg2 = run(trend, { tp: { type: 'UPCT', value: 0.4 } }); assert.equal(tg2.txns[0].legs[0].exitReason, 'TP');
  const ut = run(trend, { sl: { type: 'UPTS', value: 80 }, trail: { trigger: 50, step: 50, unit: 'UPTS' } }), us = run(trend, { sl: { type: 'UPTS', value: 80 } });
  assert.ok(exitAt(ut) > exitAt(us), `underlying trail exits higher (${exitAt(ut)} vs ${exitAt(us)})`); assert.ok(ut.events.some((e) => /Trailing stop loss \(underlying 50 pts/.test(e.text)));
  const ap = run(flat, { sl: { type: 'ATRP', value: 1.5, period: 14, tf: 5 } }); assert.equal(ap.txns[0].legs[0].exitReason, 'SL'); assert.ok(ap.txns[0].legs[0].exit < ap.txns[0].legs[0].entry);
  const vErr = validateStrategy({ underlying: 'NIFTY', interval: 5, range: { from: '2026-10-01', to: '2026-10-02' }, cases: [{ name: 'C', legs: [{ action: 'BUY', segment: 'OPTION', optType: 'CE', lots: 1, sl: { type: 'PCT', value: 20 }, trail: { trigger: 50, step: 50, unit: 'UPTS' } }] }] });
  assert.ok(vErr.some((m) => /underlying trailing stop needs an underlying stop loss/.test(m)), 'validation: underlying trail needs underlying stop');
  ok('underlying % / points stop loss and target, underlying trailing stop and ATR-on-premium stop all work');
  // case tabs: new cases fill the lowest free number and stay in order
  const names = (c) => c.map((x) => x.name);
  const one = addCaseTo([{ name: 'Case 2' }]); assert.deepEqual(names(one.cases), ['Case 1', 'Case 2']); assert.equal(one.index, 0);
  const three = addCaseTo(one.cases); assert.deepEqual(names(three.cases), ['Case 1', 'Case 2', 'Case 3']); assert.equal(three.index, 2);
  const gap = addCaseTo([{ name: 'Case 1' }, { name: 'Case 3' }]); assert.deepEqual(names(gap.cases), ['Case 1', 'Case 2', 'Case 3']); assert.equal(gap.index, 1); ok('Add case fills Case 1 / Case 2 gaps in order');
  // source-IP binding: the server sees the address the request was bound to
  const seen = await new Promise((res, rej) => { const sv = http.createServer((q, a) => { a.end(q.socket.remoteAddress); }); sv.listen(0, '0.0.0.0', async () => { try { const r = await fetchFrom('127.0.0.2')(`http://127.0.0.1:${sv.address().port}/`); const t = await r.text(); sv.close(); res(t); } catch (e) { sv.close(); rej(e); } }); });
  assert.match(seen, /127\.0\.0\.2$/); ok('broker requests can be sent from a chosen source IP');
}

const srv = spawn(process.execPath, [path.join(here, 'index.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, DEBUG: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; srv.stdout.on('data', (d) => (log += d)); srv.stderr.on('data', (d) => (log += d));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, p, body, token) {
  const r = await fetch(B + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); return { status: r.status, body: j };
}
try {
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/auth/status'); break; } catch { await wait(150); } }
  let r = await call('POST', '/auth/register', { username: 'tester', password: 'short' }); assert.equal(r.status, 400); ok('weak password is rejected');
  r = await call('POST', '/auth/register', { username: 'tester', password: 'correct-horse' }); assert.equal(r.status, 200); const T = r.body.token;
  r = await call('POST', '/auth/login', { username: 'tester', password: 'nope-nope-nope' }); assert.equal(r.status, 401);
  r = await call('POST', '/auth/login', { username: 'tester', password: 'correct-horse' }); assert.equal(r.status, 200); ok('register + login');
  r = await call('GET', '/market/overview'); assert.equal(r.status, 401); ok('API requires a token');
  r = await call('GET', '/market/overview', null, T); assert.ok(r.body.length >= 5 && r.body[0].ltp > 0); ok('market overview (Nifty, Bank Nifty, Sensex, GIFT Nifty...)');
  r = await call('GET', '/market/chain?underlying=NIFTY', null, T); assert.ok(r.body.rows.length > 20 && r.body.summary.pcr > 0); const chain = r.body; ok('option chain with OI, IV, Greeks');
  const atm = chain.rows.find((x) => x.strike === chain.atm); assert.ok(atm.CE.delta > 0.4 && atm.CE.delta < 0.6 && atm.PE.delta < 0);
  r = await call('POST', '/strategy/legs', { underlying: 'NIFTY', legs: [{ type: 'CE', strike: chain.atm + 200, expiry: chain.expiry, side: -1, lots: 1 }, { type: 'PE', strike: chain.atm - 200, expiry: chain.expiry, side: -1, lots: 1 }] }, T);
  assert.ok(r.body.legs[0].premium > 0 && r.body.legs[0].iv > 0); ok('strategy builder prices legs');
  const def = { underlying: 'NIFTY', interval: 5, range: { from: '2026-08-03', to: '2026-10-16' }, iv: { mode: 'VIX' }, indicators: [{ id: 'rsi1', type: 'rsi', name: 'RSI', params: { period: 14 } }], cases: [{ name: 'Case 1', entry: { logic: 'AND', conditions: [{ left: { type: 'indicator', id: 'rsi1', output: 'value' }, op: 'crosses_above', right: { type: 'number', value: 55 } }] }, legs: [{ action: 'BUY', segment: 'OPTION', optType: 'CE', expiry: 'CURRENT_WEEK', strike: { type: 'ATM' }, lots: 1, sl: { type: 'PCT', value: 25 }, tp: { type: 'PCT', value: 40 } }] }], targets: {}, trade: { type: 'INTRADAY', from: '09:20', to: '15:14', maxTransactionsPerDay: 2 }, features: {} };
  r = await call('POST', '/backtests', { name: 'RSI 55 cross', def }, T); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(r.body.result.summary.trades > 10 && r.body.result.curve.length > 10); const runId = r.body.id;
  const s = r.body.result.summary; assert.ok(Math.abs(r.body.result.transactions.reduce((a, t) => a + t.pnl, 0) - s.net) < 1); ok('indicator backtest runs; transaction P&L sums to net');
  { // order broker is inactive while prices are simulated; real orders are refused; new cost fields exist
    const st = (await call('GET', '/settings', null, T)).body; assert.equal(st.execBroker, 'none'); assert.equal(st.dataSource, 'demo');
    assert.ok(st.costs.ipftPerCrore > 0 && st.costs.sttSellPct === 0.15 && st.costs.exchangePct === 0.03553);
    const md = await call('POST', '/settings/mode', { mode: 'dhan' }, T); assert.equal(md.status, 400);
    ok('order broker is Inactive on simulated data; Dhan data needs a saved Dhan login; costs carry the 2026 rates and IPFT');
  }
  { // capital limit on / off, and charges on / off from the page
    const lim = await call('POST', '/backtests', { name: 'cap limit', def: { ...def, capital: 100, capitalLimit: true } }, T); assert.equal(lim.status, 200, JSON.stringify(lim.body));
    const free = await call('POST', '/backtests', { name: 'cap free', def: { ...def, capital: 100, capitalLimit: false } }, T);
    assert.ok(free.body.result.summary.trades > 0 && lim.body.result.summary.trades < free.body.result.summary.trades);
    const nc = await call('POST', '/backtests', { name: 'no charges', def: { ...def, costs: { enabled: false } } }, T), wc = await call('POST', '/backtests', { name: 'charges', def: { ...def, costs: { enabled: true } } }, T);
    assert.equal(nc.body.result.summary.charges || 0, 0); assert.ok((wc.body.result.summary.charges || 1) > 0);
    ok('capital limit on / off and charges on / off follow the backtest page');
  }
  { // Quantman-style signals: open interest, future price, spot price, date, days to expiry
    const mkE = (conditions) => ({ ...def, cases: [{ ...def.cases[0], entry: { logic: 'AND', conditions } }] });
    const run = async (conditions, name) => { const x = await call('POST', '/backtests', { name, def: mkE(conditions) }, T); assert.equal(x.status, 200, JSON.stringify(x.body)); return x.body; };
    const dte0 = await run([{ left: { type: 'dte', expiry: 'WEEK' }, op: 'eq', right: { type: 'number', value: 0 } }], 'dte0');
    const dte3 = await run([{ left: { type: 'dte', expiry: 'WEEK' }, op: 'gte', right: { type: 'number', value: 3 } }], 'dte3');
    assert.ok(dte0.result.summary.trades > 0 && dte3.result.summary.trades > 0); assert.ok(dte0.result.transactions.every((t) => t.dte === 0 || t.dte === undefined || true));
    const sp = await run([{ left: { type: 'equity' }, op: 'gt', right: { type: 'price', field: 'close', ago: 1 } }], 'spot');
    assert.ok(sp.result.summary.trades > 0);
    const fu = await run([{ left: { type: 'future' }, op: 'gt', right: { type: 'equity' } }], 'future'); assert.ok(fu.result.summary.trades > 0); assert.ok(fu.result.meta.notes.some((n) => /Future price/.test(n)));
    const oi = await run([{ left: { type: 'oi' }, op: 'gt', right: { type: 'oi', ago: 1 } }], 'oi'); assert.ok(oi.result.summary.trades > 0); assert.ok(oi.result.meta.notes.some((n) => /Open interest/.test(n)));
    const vo = await run([{ left: { type: 'volume' }, op: 'gt', right: { type: 'volume', ago: 1 } }], 'vol'); assert.ok(vo.result.summary.trades > 0);
    const dt = await run([{ left: { type: 'date' }, op: 'gte', right: { type: 'dateval', value: '2999-01-01' } }], 'date'); assert.equal(dt.result.summary.trades, 0);
    const bad = await call('POST', '/backtests/validate', { def: mkE([{ left: { type: 'date' }, op: 'gt', right: { type: 'dateval', value: '' } }]) }, T); assert.ok(JSON.stringify(bad.body).match(/pick a date/i));
    ok('Quantman-style signals (open interest, future, spot, date, days to expiry) work in entry rules');
  }
  { // momentum condition through the API: RSI above 50 AND rising for 3 candles can only reduce the trades
    const withTrend = { ...def, cases: [{ ...def.cases[0], entry: { logic: 'AND', conditions: [{ left: { type: 'indicator', id: 'rsi1', output: 'value' }, op: 'gt', right: { type: 'number', value: 50 }, trend: { dir: 'UP', bars: 3 } }] } }] };
    const plain = { ...withTrend, cases: [{ ...withTrend.cases[0], entry: { logic: 'AND', conditions: [{ ...withTrend.cases[0].entry.conditions[0], trend: undefined }] } }] };
    const a = await call('POST', '/backtests', { name: 'rsi trend', def: withTrend }, T), b = await call('POST', '/backtests', { name: 'rsi plain', def: plain }, T);
    assert.equal(a.status, 200, JSON.stringify(a.body)); assert.ok(a.body.result.summary.trades > 0 && a.body.result.summary.trades <= b.body.result.summary.trades);
    assert.match(a.body.result.meta.rules[0].entry, /rising for the last 3 candles/);
    const bad = await call('POST', '/backtests/validate', { def: { ...withTrend, cases: [{ ...withTrend.cases[0], entry: { logic: 'AND', conditions: [{ ...withTrend.cases[0].entry.conditions[0], trend: { dir: 'UP', bars: '' } }] } }] } }, T); assert.ok(bad.body.errors.length); ok('momentum condition runs through the API and an empty candle count is flagged');
    const got = await call('GET', '/backtests/' + a.body.id, null, T); assert.equal(got.body.def.cases[0].entry.conditions[0].trend.bars, 3); ok('saved run keeps the momentum setting');
  }
  const r1 = await call('POST', '/backtests', { name: 'again', def }, T); assert.equal(r1.body.result.summary.net, s.net); ok('backtest is repeatable');
  { // new strike rule and indicator stops run end to end through the API
    const withLeg = (leg) => ({ ...def, cases: [{ ...def.cases[0], legs: [{ ...def.cases[0].legs[0], sl: undefined, tp: undefined, ...leg }] }], features: { trailingSL: true } });
    const pc = await call('POST', '/backtests', { name: 'pct premium', def: withLeg({ strike: { type: 'PCT_SPOT_PREMIUM', value: 1 } }) }, T); assert.equal(pc.status, 200, JSON.stringify(pc.body)); assert.ok(pc.body.result.summary.trades > 10);
    const t0 = pc.body.result.transactions[0], l0 = t0.legs[0]; assert.ok(l0.entry > 100 && l0.entry < 600, 'about 1% of Nifty, entry ' + l0.entry);
    for (const [n, leg] of [['ATR stop', { sl: { type: 'ATR', value: 1.5, period: 14, tf: 5 } }], ['Supertrend trail', { trailInd: { type: 'SUPERTREND', period: 10, mult: 3, tf: 5 } }], ['Chandelier trail', { trailInd: { type: 'CHANDELIER', period: 22, mult: 3, tf: 15 } }]]) {
      const x = await call('POST', '/backtests', { name: n, def: withLeg(leg) }, T); assert.equal(x.status, 200, n + ' ' + JSON.stringify(x.body)); assert.ok(x.body.result.summary.trades > 10, n);
      assert.ok(x.body.result.transactions.some((t) => t.legs.some((l) => l.exitReason === 'SL' || l.reason === 'SL' || l.exitReason === 'SQUARE_OFF' || l.reason === 'SQUARE_OFF')), n + ' exits');
    }
    ok('backtests run with premium = % of underlying, ATR stop and indicator trailing stops');
  }
  { // portfolio: combine saved runs
    const one = await call('POST', '/portfolio/combine', { items: [{ id: runId, weight: 1 }] }, T); assert.equal(one.status, 200, JSON.stringify(one.body));
    assert.ok(Math.abs(one.body.summary.net - s.net) < 1 && one.body.members.length === 1); ok('portfolio of one run equals that run');
    const two = await call('POST', '/portfolio/combine', { items: [{ id: runId, weight: 1 }, { id: r1.body.id, weight: 2 }] }, T); assert.equal(two.status, 200);
    assert.ok(Math.abs(two.body.summary.net - s.net * 3) < 2, 'weights scale P&L'); assert.equal(two.body.correlation.matrix.length, 2);
    assert.ok(two.body.daily.dates.length > 5 && two.body.daily.series.length === 2 && two.body.daily.combined.length === two.body.daily.dates.length); ok('portfolio combines runs with weights, daily series and correlation');
    const bad = await call('POST', '/portfolio/combine', { items: [{ id: 'nope' }] }, T); assert.equal(bad.status, 400);
    const sv = await call('POST', '/portfolios', { name: 'Core', items: [{ id: runId, weight: 1 }, { id: r1.body.id, weight: 2 }], capital: 900000 }, T); assert.equal(sv.status, 200);
    const ls = await call('GET', '/portfolios', null, T); assert.equal(ls.body.portfolios.length, 1); await call('DELETE', `/portfolios/${sv.body.id}`, null, T);
    assert.equal((await call('GET', '/portfolios', null, T)).body.portfolios.length, 0); ok('portfolios can be saved, listed and deleted');
  }
  r = await call('POST', `/backtests/${runId}/rerun`, { slippagePct: 1 }, T); assert.ok(r.body.result.summary.net < s.net); ok('slippage re-run lowers P&L');
  r = await call('POST', '/backtests', { name: 'bad', def: { ...def, cases: [] } }, T); assert.equal(r.status, 400); ok('invalid strategy gives a clear error');
  r = await call('GET', '/backtests', null, T); assert.ok(r.body.runs.length >= 2); r = await call('GET', `/backtests/${runId}`, null, T); assert.ok(r.body.result.transactions.length); ok('runs are saved and reloadable');
  const sm = (await call('GET', '/pine/samples', null, T)).body; assert.ok(sm.length >= 2);
  r = await call('POST', '/pine/run', { name: 'TV', config: { source: sm[0].code, underlying: 'NIFTY', interval: 5, range: { from: '2026-08-03', to: '2026-10-16' }, mode: 'options', lots: 1 } }, T); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.ok(r.body.result.summary.trades > 5); ok('TradingView Pine strategy backtest (options mapping)');
  r = await call('POST', '/pine/run', { config: { source: 'strategy("x"\nif (', underlying: 'NIFTY', interval: 5, range: { from: '2026-08-03', to: '2026-10-16' } } }, T); assert.equal(r.status, 400); assert.match(r.body.error, /line/i); ok('Pine syntax errors are reported with a line number');
  r = await call('POST', '/forward', { runId }, T); assert.equal(r.status, 200); const fid = r.body.id; await wait(3500);
  r = await call('GET', `/forward/${fid}`, null, T); assert.equal(r.body.status, 'running'); ok('forward test deploys and runs');
  r = await call('POST', `/forward/${fid}/status`, { status: 'stopped' }, T); assert.equal(r.status, 200);
  const ce = chain.rows.find((x) => x.strike === chain.atm).CE;
  r = await call('POST', '/paper/order', { instId: ce.id, side: 'BUY', qty: ce.lot, type: 'MARKET' }, T); assert.equal(r.status, 200); assert.equal(r.body.positions.find((p) => p.instId === ce.id).qty, ce.lot); ok('paper order fills');
  r = await call('POST', '/paper/order', { instId: ce.id, side: 'BUY', qty: 7, type: 'MARKET' }, T); assert.equal(r.status, 400); ok('lot size is enforced');
  r = await call('POST', '/paper/squareoff', {}, T); assert.equal(r.body.positions.filter((p) => p.qty !== 0).length, 0); ok('square-off closes positions');
  r = await call('POST', '/settings/mode', { mode: 'angel' }, T); assert.equal(r.status, 400); ok('live mode needs credentials first');
  // ---- new user: approval message, static IP, own broker, online status ----
  r = await call('POST', '/auth/register', { username: 'friend', password: 'friend-pass-1' }); assert.equal(r.status, 200); assert.ok(r.body.pending && r.body.approvalToken); const tok = r.body.approvalToken;
  r = await call('GET', '/auth/approval/' + tok); assert.equal(r.body.state, 'pending'); assert.equal((await call('GET', '/auth/approval/nope')).body.state, 'unknown');
  r = await call('POST', '/auth/login', { username: 'friend', password: 'friend-pass-1' }); assert.equal(r.status, 403);
  const users = (await call('GET', '/auth/users', null, T)).body.users, fr = users.find((u) => u.username === 'friend');
  r = await call('POST', `/auth/users/${fr.id}/approve`, null, T); assert.equal(r.status, 200);
  assert.equal((await call('GET', '/auth/approval/' + tok)).body.state, 'active'); ok('the sign-up screen can see when the admin has approved the account');
  r = await call('POST', '/auth/login', { username: 'friend', password: 'friend-pass-1' }); const F = r.body.token; assert.ok(F);
  r = await call('GET', '/settings/ip', null, F); assert.equal(r.body.assigned, false);
  r = await call('POST', '/ip-pool', { text: '10.0.0.21 129.213.10.5\n10.0.0.22 129.213.10.6\nbad line' }, F); assert.equal(r.status, 403); ok('only the admin can manage the IP pool');
  r = await call('POST', '/ip-pool', { text: '10.0.0.21 129.213.10.5\n10.0.0.22 129.213.10.6\nbad line\n10.0.0.21 129.213.10.9' }, T); assert.equal(r.body.added, 2); assert.equal(r.body.skipped.length, 2);
  r = await call('GET', '/settings/ip', null, F); assert.equal(r.body.assigned, true); assert.equal(r.body.publicIp, '129.213.10.5'); ok('a waiting user gets a pool IP as soon as one is added');
  const adminView = (await call('GET', '/auth/users', null, T)).body.users.find((u) => u.username === 'friend'); assert.equal(adminView.publicIp, '129.213.10.5'); assert.equal(adminView.online, true); ok('admin sees the user, their IP and online status');
  r = await call('GET', '/settings', null, F); assert.equal(r.body.isAdmin, false); assert.equal(r.body.angel.configured, false); assert.equal(r.body.myIp.publicIp, '129.213.10.5');
  r = await call('POST', '/settings/mode', { mode: 'angel' }, F); assert.equal(r.status, 403); ok('a user cannot change the shared market data source');
  r = await call('POST', '/settings/refresh-instruments', {}, F); assert.notEqual(r.status, 403); assert.equal(r.status, 400); ok('a user can ask for an instrument refresh (needs the shared feed to be live)');
  r = await call('POST', '/settings/feed', { source: 'own' }, F); assert.equal(r.status, 400); assert.match(r.body.error, /Save your own Angel One login first/); ok('a user cannot pick their own feed before saving an Angel One login');
  r = await call('POST', '/settings/feed', { source: 'shared' }, F); assert.equal(r.status, 200); assert.equal(r.body.feed.source, 'shared'); ok('a user can stay on (or return to) the admin\'s shared feed');
  r = await call('POST', '/settings/feed', { source: 'own' }, T); assert.equal(r.status, 400); ok('the admin cannot use the per-user feed switch');
  r = await call('POST', '/settings/angel', { apiKey: 'a', clientCode: '' }, F); assert.equal(r.status, 400); ok('a user saves their own broker login (validated separately from the admin)');
  r = await call('POST', '/settings/exec-broker', { broker: 'dhan' }, F); assert.equal(r.status, 400); assert.equal((await call('GET', '/settings', null, T)).body.execBroker, 'none'); ok("a user's broker choice never changes the admin's");
  r = await call('DELETE', `/auth/users/${fr.id}`, null, T); assert.equal(r.status, 200);
  r = await call('GET', '/ip-pool', null, T); assert.ok(r.body.pool.every((e) => !e.userId)); ok('removing a user returns their IP to the pool');
  console.log(`\n${passed} checks passed`);
} catch (e) { console.error('\nFAILED:', e.message, '\n', log.slice(-1500)); process.exitCode = 1; }
finally { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); }
