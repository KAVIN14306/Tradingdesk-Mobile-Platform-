import express from 'express';
import { INDICES, INTERVALS, DEFAULT_COSTS } from '../config.js';
import * as I from '../data/instruments.js';
import { giftStatus } from '../data/gift.js';
import * as M from '../data/market.js';
import * as IndexVolume from '../data/indexvolume.js';
import * as Live from '../engine/live.js';
import { dhan } from '../data/dhan.js';
import { angel } from '../data/angel.js';
import { scope, feedChoice, setFeedChoice } from '../data/brokers.js';
import * as IPP from '../lib/ippool.js';
import { fetchFrom } from '../lib/net.js';
import { readDoc } from '../lib/store.js';
import { demo } from '../data/demo.js';
import { requireAuth, requireAdmin, userDoc, saveUserDoc, verifyPassword } from './auth.js';
import { describeIndicators, computeAll, resample } from '../lib/indicators.js';
import { buildChain, expiriesFor } from '../lib/optionchain.js';
import { expiryFor, yearsTo, lotSize } from '../lib/expiry.js';
import * as BS from '../lib/bs.js';
import { buildResult, rowsToTxns } from '../engine/metrics.js';
import { runBacktest, validateStrategy, INTERVAL_OPTIONS } from '../engine/backtest.js';
import { runPineBacktest, parseStrategyMeta } from '../engine/pinebridge.js';
import { runPineStrategy } from '../engine/pine/index.js';
import { PINE_SAMPLES, PINE_INDICATOR_SAMPLES } from '../engine/pine/samples.js';
import * as Forward from '../engine/forward.js';
import * as Algo from '../engine/algo.js';
import { combineRuns } from '../engine/portfolio.js';
import * as Paper from '../engine/paper.js';
import { writeRun, readRun, deleteRun, uid } from '../lib/store.js';
import { OPS } from '../engine/rules.js';
import { istDate } from '../lib/indicators.js';

export const api = express.Router();
api.use(requireAuth);
api.use((req, res, next) => M.asUser(req.user?.role === 'admin' ? null : req.user?.id, next)); // users who chose their own Angel One feed get their own prices
const wrap = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((e) => { if (process.env.DEBUG) console.error(e); res.status(e.status || 400).json({ error: e.message || 'Something went wrong.', details: e.details }); });
const depsFor = () => { const s = M.settings(); return { getCandles: M.getCandles, getOi: M.getOi, sourceName: s.mode === 'angel' ? 'Angel One' : s.mode === 'dhan' ? 'Dhan' : 'demo', capital: s.capital, costs: s.costs, slippagePct: s.slippagePct }; };

// ---------------- market ----------------
const OVERVIEW = ['NIFTY', 'BANKNIFTY', 'SENSEX', 'GIFTNIFTY', 'INDIAVIX', 'FINNIFTY', 'MIDCPNIFTY'];
api.get('/market/status', wrap(async (req, res) => {
  const s = M.settings();
  const own = M.ownFeed(), live = M.isLive();
  res.json({ ...M.marketStatus(), mode: M.dataSource(), wsConnected: (own || M.liveSrc()).status.wsConnected, instruments: I.state, gift: live ? giftStatus() : null, clock: !live ? demo.clockInfo() : null, ownFeed: !!own });
}));
api.get('/market/overview', wrap(async (req, res) => {
  const list = OVERVIEW.map((k) => { let inst = I.indexInst(k); if (k === 'GIFTNIFTY' && M.isLive()) inst = I.state.giftId ? I.get(I.state.giftId) : I.get('EXT:GIFTNIFTY'); return { k, inst }; });
  const q = await M.getQuotes(list.map((x) => x.inst).filter(Boolean));
  res.json(list.map(({ k, inst }) => ({ key: k, name: INDICES[k].name, id: inst?.id || null, ...(inst && q[inst.id] ? q[inst.id] : { unavailable: true }) })));
}));
api.get('/market/quotes', wrap(async (req, res) => {
  const insts = String(req.query.ids || '').split(',').filter(Boolean).slice(0, 200).map((i) => I.get(i)).filter(Boolean);
  const q = await M.getQuotes(insts);
  res.json(Object.fromEntries(insts.map((i) => [i.id, { ...q[i.id], symbol: i.symbol, name: i.name, exch: i.exch, type: i.type }])));
}));
api.get('/market/search', wrap(async (req, res) => {
  // option shorthand: "NIFTY 25000 CE", "banknifty 55000", "reliance 1500 pe"
  const om = /^\s*([A-Za-z&-]+)\s+(\d+(?:\.\d+)?)\s*(CE|PE|C|P)?\s*$/i.exec(String(req.query.q || ''));
  if (om) {
    const name = om[1].toUpperCase(), key = Object.values(INDICES).find((x) => x.key === name || x.optName === name || x.name?.toUpperCase().replace(/\s+/g, '') === name)?.key ?? name;
    const u = I.underlyingInst(key);
    if (u && I.isOptionable(u)) {
      const types = om[3] ? [om[3].toUpperCase().startsWith('C') ? 'CE' : 'PE'] : ['CE', 'PE'], out = [];
      for (const ex of expiriesFor(key).slice(0, 3)) for (const t of types) { const c = I.optionContract(key, ex, Number(om[2]), t); if (c) out.push({ id: c.id, symbol: c.symbol, name: `${name} ${om[2]} ${t} ${ex}`, exch: c.exch, type: 'OPT', lot: c.lot, expiry: ex, strike: Number(om[2]) }); }
      if (out.length) return res.json(out);
    }
  }
  const out = I.search(req.query.q, { exch: req.query.exch || undefined, type: req.query.type || undefined, limit: 40 });
  res.json(out.map((i) => ({ id: i.id, symbol: i.symbol, name: i.name, exch: i.exch, type: i.type, lot: i.lot, expiry: i.expiry, strike: i.strike })));
}));
api.get('/market/stream', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders?.();
  const c = M.addClient(res, String(req.query.ids || '').split(',').filter(Boolean).slice(0, 200));
  res.write(': connected\n\n');
  for (const id of c.ids) { const l = M.latestFor(c, id); if (l) res.write(`event: tick\ndata: ${JSON.stringify({ [id]: l })}\n\n`); }
  req.on('close', () => M.removeClient(c));
});
// Angel's index candles carry no volume: fill it from the member stocks (or the future), preferring bars the server watched live.
async function fillIndexVolume(inst, all, fetchIv, interval, derived, now) {
  let volumeFrom = null, volumePending = false, volCover = null, volProgress = null;
  if (inst.type === 'INDEX' && M.isLive() && all.length && !all.some((c) => c.v > 0)) {
    const vm = new Map();
    if (M.indexVolumeMode() === 'tv') {
      try {
        const r = IndexVolume.candleVolume(inst.key, fetchIv, all[0].t - 3600, now, M.getCandles);
        if (r.bars) { let b = r.bars; if (derived) b = resample(b, interval, 60); for (const x of b) vm.set(x.t, x.v); volumeFrom = `${r.matched}/${r.total} index stocks`; volumePending = r.pending; volCover = r.coverFrom; volProgress = r.progress; } else { volumePending = r.pending; volProgress = r.progress; if (r.pending) volumeFrom = 'index stocks (building history)'; }
      } catch { /* fall through to the future */ }
    }
    if (!vm.size) {
      try {
        const fut = I.nearFuture(inst, istDate(now));
        if (fut) { let fc = await M.getCandles(fut, fetchIv, all[0].t - 3600, now); if (derived) fc = resample(fc, interval, 60); for (const c of fc) vm.set(c.t, c.v); volumeFrom = fut.symbol + ' future'; }
      } catch { /* volume stays empty */ }
    }
    // bars the server watched live (cumulative volume ticks) are exact and instant: prefer them over the slower history sum
    try { const lv = M.liveBarVolumes(inst.id, fetchIv, all[all.length - 1].t - 86400, now), lvd = derived ? resample([...lv].map(([t, v]) => ({ t, o: 0, h: 0, l: 0, c: 0, v })), interval, 60) : [...lv].map(([t, v]) => ({ t, v })); for (const x of lvd) if (x.v > 0 && (!(vm.get(x.t) > 0) || x.t >= all[all.length - 1].t - interval * 60 * 3)) vm.set(x.t, x.v); if (lvd.length && !volumeFrom) volumeFrom = 'index stocks (live)'; } catch { /* history sum stays */ }
    if (vm.size) all = all.map((c) => ({ ...c, v: vm.get(c.t) ?? 0 }));
  }
  return { all, volumeFrom, volumePending, volCover, volProgress };
}
// How far back "All" goes per interval. Angel One returns whatever it has; empty older chunks are cached, so this scan is paid once.
const MAX_BACK_DAYS = { 1: 1460, 3: 2190, 5: 2190, 10: 2190, 15: 3650, 30: 3650, 60: 3650, 120: 3650, 240: 3650, 1440: 9125 };
api.get('/market/candles', wrap(async (req, res) => {
  const inst = I.get(String(req.query.id)); if (!inst) throw new Error('Instrument not found.');
  const interval = Number(req.query.interval) || 5; const derived = interval === 120 || interval === 240; if (!INTERVALS[interval] && !derived) throw new Error('Unsupported interval.');
  const fetchIv = derived ? 60 : interval;
  const wantAll = String(req.query.count) === 'all', MAXC = 250000;
  const count = wantAll ? MAXC : Math.min(5000, Number(req.query.count) || 400), perDay = interval >= 1440 ? 1 : Math.max(1, Math.floor(375 / interval));
  const now = M.now(), days = wantAll ? (MAX_BACK_DAYS[interval] || 3650) : Math.ceil(count / perDay) * (interval >= 1440 ? 1.5 : 1.45) + 4, defs = req.query.ind ? JSON.parse(String(req.query.ind)).slice(0, 12) : [];
  const warm = defs.length && !wantAll ? Math.ceil(300 / perDay) * 1.5 : 0;
  let all = await M.getCandles(inst, fetchIv, now - (days + warm) * 86400, now);
  if (derived) all = resample(all, interval, 60);
  // Angel's index candles carry no volume. Fill it in so the volume pane and the Markets page are never empty:
  //   'tv' (default): sum of every member stock's volume per bar, like TradingView (built in the background the first time)
  //   'future'      : the near-month future's volume. Also the fallback while the constituent build is still running.
  let volumeFrom = null, volumePending = false, volCover = null, volProgress = null;
  ({ all, volumeFrom, volumePending, volCover, volProgress } = await fillIndexVolume(inst, all, fetchIv, interval, derived, now));
  const ind = computeAll(defs, all, interval), start = Math.max(0, all.length - count);
  const cut = (a) => a.slice(start).map((v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : null));
  const out = {}; for (const [id, o] of Object.entries(ind)) { out[id] = {}; for (const [k, v] of Object.entries(o)) out[id][k] = cut(v); }
  res.json({ id: inst.id, symbol: inst.symbol, interval, volumeFrom, volumePending, volumeCoverFrom: volCover, volumeProgress: volProgress, all: wantAll, candles: all.slice(start), indicators: out });
}));
api.get('/market/catalog', wrap(async (req, res) => {
  res.json({
    indicators: describeIndicators(), intervals: INTERVAL_OPTIONS, ops: OPS,
    underlyings: Object.values(INDICES).filter((k) => !k.noOptions).map((k) => ({ key: k.key, name: k.name, lot: I.lotFor(k.key), step: k.step })),
    expiryKinds: [{ v: 'CURRENT_WEEK', l: 'Current week' }, { v: 'NEXT_WEEK', l: 'Next week' }, { v: 'CURRENT_MONTH', l: 'Current month' }, { v: 'NEXT_MONTH', l: 'Next month' }],
  });
}));
api.get('/market/underlyings', wrap(async (req, res) => {
  const q = String(req.query.q || '').toUpperCase();
  const idx = Object.values(INDICES).filter((k) => !k.noOptions).map((k) => ({ key: k.key, name: k.name, type: 'INDEX', lot: I.lotFor(k.key) }));
  const stocks = I.search(q, { exch: 'NSE', type: 'EQ', limit: 25 }).map((s) => ({ key: s.name, name: s.symbol.replace(/-EQ$/, ''), type: 'STOCK', lot: I.lotFor(s.name) }));
  res.json([...idx.filter((x) => !q || x.name.toUpperCase().includes(q) || x.key.includes(q)), ...(q ? stocks : stocks.slice(0, 8))]);
}));
api.get('/market/expiries', wrap(async (req, res) => res.json({ expiries: expiriesFor(String(req.query.underlying || 'NIFTY')) })));
api.get('/market/chain', wrap(async (req, res) => res.json(await buildChain(String(req.query.underlying || 'NIFTY'), req.query.expiry ? String(req.query.expiry) : null, { range: Math.min(40, Number(req.query.range) || 14) }))));

// Price a strategy's legs for the payoff builder. legs: [{type:'CE'|'PE'|'FUT', strike, expiry, side:1|-1, lots, premium?}]
api.post('/strategy/legs', wrap(async (req, res) => {
  const { underlying = 'NIFTY', legs = [] } = req.body || {};
  const u = I.underlyingInst(underlying); if (!u) throw new Error('Unknown underlying.');
  const t = M.now(), spot = (await M.getQuotes([u]))[u.id]?.ltp; if (!spot) throw new Error('No price for the underlying right now.');
  const lot = I.lotFor(underlying), step = I.stepFor(underlying, spot);
  const defs = legs.map((l) => (l.type === 'FUT' ? null : I.optionContract(underlying, l.expiry, Number(l.strike), l.type)));
  const q = defs.filter(Boolean).length ? await M.getQuotes(defs.filter(Boolean)) : {};
  const out = legs.map((l, i) => {
    const c = defs[i], x = c && q[c.id], T = l.type === 'FUT' ? 0 : yearsTo(l.expiry, t);
    if (l.type === 'FUT') return { ...l, strike: spot, premium: 0, iv: null, T: 0, lot, qty: (Number(l.lots) || 1) * lot };
    const ltp = x?.ltp ?? null, iv = ltp ? BS.impliedVol(l.type, spot, Number(l.strike), T, ltp) : NaN;
    return { ...l, strike: Number(l.strike), premium: l.premium != null && l.premium !== '' ? Number(l.premium) : ltp, ltp, iv: Number.isFinite(iv) ? iv : null, T, lot, qty: (Number(l.lots) || 1) * lot, instId: c?.id || null, id: c?.id };
  });
  res.json({ spot, step, lot, time: t, legs: out, simulated: !M.isLive() });
}));

// ---------------- saved Pine scripts (custom indicators and strategies) ----------------
// kind 'indicator': { src, inputs, style, vis }. kind 'strategy': { src, cfg }. Kept per user on the server, so they follow the login to any browser.
const scriptsOf = (uid) => { const d = userDoc(uid); if (!Array.isArray(d.scripts)) d.scripts = []; return d.scripts; };
api.get('/scripts', wrap(async (req, res) => res.json({ scripts: scriptsOf(req.user.id) })));
api.post('/scripts', wrap(async (req, res) => {
  const b = req.body || {}, list = scriptsOf(req.user.id), kind = b.kind === 'strategy' ? 'strategy' : 'indicator', src = String(b.src || '');
  if (!src.trim()) throw new Error('There is no script to save.');
  if (src.length > 400000) throw new Error('This script is too large to save (limit 400 KB).');
  const name = String(b.name || '').trim().slice(0, 80) || (kind === 'strategy' ? 'Untitled strategy' : 'Untitled indicator'), now = Date.now();
  const clean = (o) => { try { const t = JSON.stringify(o ?? null); return t && t.length < 200000 ? JSON.parse(t) : null; } catch { return null; } };
  const fields = { kind, name, src, inputs: clean(b.inputs) || {}, style: clean(b.style) || {}, vis: clean(b.vis) || {}, cfg: kind === 'strategy' ? clean(b.cfg) : undefined };
  let item = b.id ? list.find((x) => x.id === b.id) : null;
  if (item) Object.assign(item, fields, { updatedAt: now });
  else { item = { id: uid('sc_'), createdAt: now, updatedAt: now, ...fields }; list.unshift(item); if (list.length > 300) list.length = 300; }
  saveUserDoc(req.user.id); res.json(item);
}));
api.delete('/scripts/:id', wrap(async (req, res) => { const d = userDoc(req.user.id); d.scripts = scriptsOf(req.user.id).filter((x) => x.id !== req.params.id); saveUserDoc(req.user.id); res.json({ ok: true }); }));

// ---------------- portfolio: several saved backtests combined ----------------
const portfoliosOf = (uid) => { const d = userDoc(uid); if (!Array.isArray(d.portfolios)) d.portfolios = []; return d.portfolios; };
function loadMembers(userId, items) {
  if (!Array.isArray(items) || !items.length) throw new Error('Pick at least one backtest.');
  if (items.length > 20) throw new Error('A portfolio can combine up to 20 backtests.');
  const mine = new Map(userDoc(userId).runs.map((r) => [r.id, r])), seen = new Set(), out = [];
  for (const it of items) {
    const id = String(it?.id || ''); if (seen.has(id)) continue; seen.add(id);
    const meta = mine.get(id); if (!meta) throw new Error('One of the selected backtests no longer exists.');
    const run = readRun(id); if (!run?.result) throw new Error(`"${meta.name}" has no stored result.`);
    out.push({ id, name: meta.name, kind: run.kind, weight: Number(it.weight) || 1, result: run.result });
  }
  return out;
}
api.post('/portfolio/combine', wrap(async (req, res) => {
  const { items, capital } = req.body || {};
  res.json(combineRuns(loadMembers(req.user.id, items), { capital: Number(capital) || undefined }));
}));
api.get('/portfolios', wrap(async (req, res) => res.json({ portfolios: portfoliosOf(req.user.id) })));
api.post('/portfolios', wrap(async (req, res) => {
  const b = req.body || {}, list = portfoliosOf(req.user.id), name = String(b.name || '').trim().slice(0, 80) || 'My portfolio';
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 20).map((x) => ({ id: String(x.id), weight: Number(x.weight) > 0 ? Number(x.weight) : 1 }));
  if (!items.length) throw new Error('Pick at least one backtest to save.');
  const capital = Number(b.capital) > 0 ? Number(b.capital) : null; let item = b.id ? list.find((x) => x.id === b.id) : null;
  if (item) Object.assign(item, { name, items, capital, updatedAt: Date.now() }); else { item = { id: uid('pf_'), name, items, capital, createdAt: Date.now(), updatedAt: Date.now() }; list.unshift(item); if (list.length > 50) list.length = 50; }
  saveUserDoc(req.user.id); res.json(item);
}));
api.delete('/portfolios/:id', wrap(async (req, res) => { const d = userDoc(req.user.id); d.portfolios = portfoliosOf(req.user.id).filter((x) => x.id !== req.params.id); saveUserDoc(req.user.id); res.json({ ok: true }); }));

// ---------------- saved strategies ----------------
api.get('/strategies', wrap(async (req, res) => { const d = userDoc(req.user.id); res.json({ strategies: d.strategies, folders: d.folders }); }));
api.post('/strategies', wrap(async (req, res) => {
  const d = userDoc(req.user.id), { name, folder, def, id } = req.body || {};
  if (!def) throw new Error('Nothing to save.');
  const now = Date.now();
  if (id) { const s = d.strategies.find((x) => x.id === id); if (!s) throw new Error('Strategy not found.'); Object.assign(s, { name: name || s.name, folder: folder || s.folder, def, updatedAt: now }); saveUserDoc(req.user.id); return res.json(s); }
  const s = { id: uid('s_'), name: name || 'Untitled strategy', folder: folder || 'Default', def, createdAt: now, updatedAt: now };
  d.strategies.unshift(s); if (s.folder && !d.folders.includes(s.folder)) d.folders.push(s.folder); saveUserDoc(req.user.id); res.json(s);
}));
api.delete('/strategies/:id', wrap(async (req, res) => { const d = userDoc(req.user.id); d.strategies = d.strategies.filter((x) => x.id !== req.params.id); saveUserDoc(req.user.id); res.json({ ok: true }); }));
api.post('/folders', wrap(async (req, res) => { const d = userDoc(req.user.id), n = String(req.body?.name || '').trim().slice(0, 40); if (n && !d.folders.includes(n)) d.folders.push(n); saveUserDoc(req.user.id); res.json({ folders: d.folders }); }));

// ---------------- backtests ----------------
function saveRun(userId, { name, folder, kind, def, result, id }) {
  const d = userDoc(userId), runId = id || uid('r_'), s = result.summary;
  const brief = { id: runId, name, folder: folder || 'Default', kind, createdAt: Date.now(), underlying: result.meta.underlying, interval: result.meta.interval, from: result.meta.from, to: result.meta.to, net: s.net, trades: s.trades, winRate: s.winRate, maxDrawdown: s.maxDrawdown, status: 'Completed', mode: result.meta.mode };
  const i = d.runs.findIndex((r) => r.id === runId); if (i >= 0) d.runs[i] = { ...d.runs[i], ...brief, createdAt: d.runs[i].createdAt }; else d.runs.unshift(brief);
  if (d.runs.length > 200) { const old = d.runs.pop(); deleteRun(old.id); }
  if (folder && !d.folders.includes(folder)) d.folders.push(folder);
  writeRun(runId, { def, result, kind, name, folder: brief.folder }); saveUserDoc(userId); return runId;
}
api.post('/backtests/validate', wrap(async (req, res) => res.json({ errors: validateStrategy(req.body?.def) })));
api.post('/backtests', wrap(async (req, res) => {
  const { name, folder, def } = req.body || {};
  const result = await runBacktest(def, depsFor());
  const id = saveRun(req.user.id, { name: name || `${def.underlying} run`, folder, kind: 'indicator', def, result });
  res.json({ id, result, def });
}));
api.get('/backtests', wrap(async (req, res) => { const d = userDoc(req.user.id); res.json({ runs: d.runs, folders: d.folders }); }));
api.get('/backtests/:id', wrap(async (req, res) => {
  const d = userDoc(req.user.id); if (!d.runs.some((r) => r.id === req.params.id)) { const e = new Error('Run not found.'); e.status = 404; throw e; }
  const run = readRun(req.params.id); if (!run) { const e = new Error('Run data is missing.'); e.status = 404; throw e; } res.json({ id: req.params.id, ...run });
}));
api.patch('/backtests/:id', wrap(async (req, res) => {
  const d = userDoc(req.user.id), r = d.runs.find((x) => x.id === req.params.id); if (!r) throw new Error('Run not found.');
  if (req.body.name) r.name = String(req.body.name).slice(0, 80); if (req.body.folder) { r.folder = req.body.folder; if (!d.folders.includes(r.folder)) d.folders.push(r.folder); }
  saveUserDoc(req.user.id); res.json(r);
}));
api.delete('/backtests/:id', wrap(async (req, res) => { const d = userDoc(req.user.id); d.runs = d.runs.filter((r) => r.id !== req.params.id); deleteRun(req.params.id); saveUserDoc(req.user.id); res.json({ ok: true }); }));
api.post('/backtests/:id/filter', wrap(async (req, res) => { // weekday / DTE / case filters, not saved
  const d = userDoc(req.user.id); if (!d.runs.some((x) => x.id === req.params.id)) throw new Error('Run not found.');
  const run = readRun(req.params.id), { weekdays, dte, caseName } = req.body || {}, S = run.result.summary;
  const rows = run.result.transactions.filter((t) => (!weekdays?.length || weekdays.includes(new Date((t.entryTs + 19800) * 1000).getUTCDay())) && (!dte?.length || dte.includes(t.dte)) && (!caseName || t.case === caseName));
  const result = buildResult(rowsToTxns(rows), { capital: S.capital, from: S.from, to: S.to, underlying: run.result.meta.underlying });
  res.json({ result: { ...result, meta: run.result.meta } });
}));
api.post('/backtests/:id/rerun', wrap(async (req, res) => { // e.g. change slippage and recalculate
  const d = userDoc(req.user.id), r = d.runs.find((x) => x.id === req.params.id); if (!r) throw new Error('Run not found.');
  const run = readRun(req.params.id); const patch = req.body || {};
  let result;
  if (run.kind === 'pine') { const cfg = { ...run.def, ...patch }; result = await runPineBacktest(cfg, depsFor()); run.def = cfg; }
  else { const def = { ...run.def, ...patch }; result = await runBacktest(def, depsFor()); run.def = def; }
  saveRun(req.user.id, { id: r.id, name: r.name, folder: r.folder, kind: run.kind, def: run.def, result });
  res.json({ id: r.id, result, def: run.def, kind: run.kind });
}));

// ---------------- TradingView / Pine ----------------
api.get('/pine/indicator-samples', wrap(async (req, res) => res.json(PINE_INDICATOR_SAMPLES)));
// Run a Pine indicator on recent candles of any instrument and return the plots and markers to draw.
api.post('/pine/indicator', wrap(async (req, res) => {
  const { source, id, interval = 5, count = 500, inputs = {} } = req.body || {};
  if (!String(source || '').trim()) throw new Error('Paste your Pine Script indicator first.');
  const inst = I.get(String(id || 'NSE:99926000')); if (!inst) throw new Error('Instrument not found.');
  const iv = Number(interval) || 5, derived = iv === 120 || iv === 240; if (!INTERVALS[iv] && !derived) throw new Error('Unsupported interval.');
  const wantAll = String(count) === 'all', n = wantAll ? 80000 : Math.min(5000, Math.max(50, Number(count) || 500)), perDay = iv >= 1440 ? 1 : Math.floor(375 / iv), now = M.now();
  // TradingView runs a script over the symbol's whole history, so EMA/RMA smoothing has converged and higher-timeframe lookups
  // (previous day / week / month for CPR, pivots, ATR) have data. Run on extra history before the visible window and trim afterwards.
  const usesHtf = /request\.security|time(?:_close)?\s*\(|timeframe\.change|ta\.pivot_point_levels/.test(String(source)), warm = Math.max(iv >= 1440 ? 300 : 1000, usesHtf && iv < 1440 ? 85 * perDay : 0);
  const days = wantAll ? (MAX_BACK_DAYS[iv] || 3650) : Math.ceil((n + warm) / perDay) * (iv >= 1440 ? 1.5 : 1.45) + 4;
  let all = await M.getCandles(inst, derived ? 60 : iv, now - days * 86400, now);
  if (derived) all = resample(all, iv, 60); // 2h and 4h are built from 1h candles from the 9:15 open
  if (inst.type === 'INDEX' && /\bvolume\b|ta\.(vwap|obv|mfi|accdist|pvt|nvi|pvi|wad|iii|wvad)|hlcc4|ohlc4/.test(String(source)) && /volume|ta\.(vwap|obv|mfi|accdist|pvt|nvi|pvi|wad|iii|wvad)/.test(String(source))) ({ all } = await fillIndexVolume(inst, all, derived ? 60 : iv, iv, derived, now)); // an index has no volume of its own; volume-based scripts need the stock-sum volume TradingView shows
  if (all.length < 5) throw new Error('No price data was returned for that instrument.');
  const r = runPineStrategy(String(source), all, { inputs, initialCapital: 100000 });
  if (!r.ok) { const e = new Error(r.error || 'The script could not be run.'); e.pine = true; throw e; }
  const start = Math.max(0, all.length - n), t0 = all[start].t, keep = (a) => a.filter((x) => x.time >= t0);
  res.json({ id: inst.id, symbol: inst.symbol, interval: iv, candles: all.slice(start), meta: r.meta, plots: r.plots.map((p) => { let c = null; p.data.forEach((x) => { if (x.time < t0 && x.color) c = x.color; }); const d = keep(p.data); if (c && d.length && !d[0].color) d[0] = { ...d[0], color: c }; return { ...p, data: d }; }), hlines: r.hlines, fills: r.fills.map((f) => { let c = null; f.changes.forEach((x) => { if (x.time < t0) c = x; }); const ch = keep(f.changes); if (c && (!ch.length || ch[0].time > t0)) ch.unshift({ ...c, time: t0 }); return { a: f.a, b: f.b, title: f.title, color: f.color, changes: ch }; }), bgcolors: r.bgcolors.map((o) => ({ ...o, data: keep(o.data) })), barcolors: r.barcolors.map((o) => ({ ...o, data: keep(o.data) })), pcandles: (r.pcandles || []).map((o) => ({ ...o, data: keep(o.data) })), markers: keep(r.markers), graphics: r.graphics, warnings: r.warnings, unsupported: r.unsupported, inputValues: r.inputValues || {} });
}));
api.get('/pine/samples', wrap(async (req, res) => res.json(PINE_SAMPLES)));
api.post('/pine/parse', wrap(async (req, res) => res.json(parseStrategyMeta(String(req.body?.source || '')))));
api.post('/pine/run', wrap(async (req, res) => {
  const cfg = req.body?.config || {}, result = await runPineBacktest(cfg, depsFor());
  const id = saveRun(req.user.id, { name: req.body?.name || result.pineMeta?.title || 'TradingView strategy', folder: req.body?.folder, kind: 'pine', def: cfg, result });
  res.json({ id, result, def: cfg });
}));

// ---------------- forward tests ----------------
api.post('/forward', wrap(async (req, res) => {
  let { def, name, runId } = req.body || {};
  if (!def && runId) { const run = readRun(runId); if (!run || run.kind === 'pine') throw new Error('Only indicator strategies can be deployed to forward testing.'); def = run.def; name = name || run.name; }
  const errs = validateStrategy({ ...def, range: def?.range || { from: '2020-01-01', to: '2099-01-01' } }); if (errs.length) throw new Error(errs[0]);
  const id = Forward.deployForward(req.user.id, name, def); res.json({ id });
}));
api.get('/forward', wrap(async (req, res) => res.json({ tests: Forward.listForward(req.user.id) })));
api.get('/forward/:id', wrap(async (req, res) => { const f = Forward.getForward(req.params.id, req.user.id); if (!f) { const e = new Error('Forward test not found.'); e.status = 404; throw e; } res.json(f.snapshot(true)); }));
api.post('/forward/:id/status', wrap(async (req, res) => { if (!['running', 'paused', 'stopped'].includes(req.body?.status) || !Forward.setStatus(req.params.id, req.user.id, req.body.status)) throw new Error('Could not change the status.'); res.json({ ok: true }); }));
api.delete('/forward/:id', wrap(async (req, res) => { Forward.removeForward(req.params.id, req.user.id); res.json({ ok: true }); }));

// ---------------- algo automation ----------------
api.post('/algo', wrap(async (req, res) => {
  const { name, runId, def, real, risk, schedule } = req.body || {};
  let d = def;
  if (!d && runId) { const run = readRun(runId); if (!run || run.kind === 'pine') throw new Error('Only indicator strategies can be deployed as algos.'); d = run.def; }
  if (!d) throw new Error('Provide a strategy definition or a saved run.');
  const errs = validateStrategy({ ...d, range: d.range || { from: '2020-01-01', to: '2099-01-01' } }); if (errs.length) throw new Error(errs[0]);
  const id = Algo.deployAlgo(req.user.id, { name: name || `${d.underlying || 'NIFTY'} algo`, def: d, real: !!real, risk, schedule });
  res.json({ id });
}));
api.get('/algo', wrap(async (req, res) => res.json({ algos: Algo.listAlgos(req.user.id) })));
api.get('/algo/:id', wrap(async (req, res) => { const a = Algo.getAlgo(req.params.id, req.user.id); if (!a) { const e = new Error('Algo not found.'); e.status = 404; throw e; } res.json(a.snapshot(true)); }));
api.post('/algo/:id/status', wrap(async (req, res) => { if (!['running', 'paused', 'stopped'].includes(req.body?.status) || !Algo.setStatus(req.params.id, req.user.id, req.body.status)) throw new Error('Could not change status.'); res.json({ ok: true }); }));
api.delete('/algo/:id', wrap(async (req, res) => { Algo.removeAlgo(req.params.id, req.user.id); res.json({ ok: true }); }));
api.post('/algo/killall', wrap(async (req, res) => { for (const a of Algo.listAlgos(req.user.id)) Algo.setStatus(a.id, req.user.id, 'stopped'); res.json({ ok: true }); }));

// ---------------- paper / real trading ----------------
// The mode switch decides which engine answers: paper (virtual money, the default) or live.js (Angel One, real money).
const eng = (req) => (Live.isReal(req.user.id) ? Live : Paper);
api.get('/trade/mode', wrap(async (req, res) => res.json(Live.modeInfo(req.user.id, req.user))));
api.post('/trade/mode', wrap(async (req, res) => {
  const want = req.body?.mode === 'real' ? 'real' : 'paper';
  if (want === 'paper') { Live.disable(req.user.id); return res.json(Live.modeInfo(req.user.id, req.user)); }
  const info = Live.modeInfo(req.user.id, req.user);
  if (!info.canGoReal) throw new Error(info.reason);
  if (String(req.body?.confirm || '').trim().toUpperCase() !== 'REAL') throw new Error('Type REAL to confirm.');
  if (!(await verifyPassword(req.user.id, req.body?.password))) { const e = new Error('Wrong password.'); e.status = 401; throw e; }
  await Live.enable(req.user.id);
  res.json(Live.modeInfo(req.user.id, req.user));
}));
// Funds shown next to every order: what the account has free, and what an order (or a basket of legs) needs.
// Buyers pay the premium. For sellers the number is an estimate (exchange margin depends on the whole portfolio), so hedged spreads usually need less.
const fundsCache = new Map();
async function fundsFor(req) {
  const key = req.user.id + (Live.isReal(req.user.id) ? ':real' : ':paper'), hit = fundsCache.get(key);
  if (hit && Date.now() - hit.t < 8000) return hit.v;
  const sn = await eng(req).snapshot(req.user.id);
  const v = { available: sn.available ?? null, equity: sn.equity ?? null, margin: sn.margin ?? null, real: !!Live.isReal(req.user.id), broker: sn.broker || (Live.isReal(req.user.id) ? 'broker' : 'paper'), brokerError: sn.brokerError || null };
  fundsCache.set(key, { t: Date.now(), v }); return v;
}
api.get('/trade/funds', wrap(async (req, res) => res.json(await fundsFor(req))));
api.post('/trade/required', wrap(async (req, res) => {
  const items = (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 24), lines = [];
  let premium = 0, margin = 0;
  for (const it of items) {
    const inst = I.get(it.instId), qty = Math.abs(Number(it.qty)) || 0, side = it.side === 'SELL' ? 'SELL' : 'BUY';
    if (!inst || !qty) continue;
    let price = Number(it.price) || 0;
    if (!price) { const q = (await M.getQuotes([inst]))[inst.id]; price = side === 'BUY' ? (q?.ask || q?.ltp || 0) : (q?.bid || q?.ltp || 0); }
    if (!price) continue;
    const need = Paper.marginFor(inst, side, qty, price);
    if (side === 'BUY') premium += need; else margin += need;
    lines.push({ instId: inst.id, symbol: inst.symbol, side, qty, price: Math.round(price * 100) / 100, need: Math.round(need) });
  }
  const f = await fundsFor(req).catch(() => ({ available: null })), required = Math.round(premium + margin);
  res.json({ required, premium: Math.round(premium), margin: Math.round(margin), available: f.available, shortfall: f.available != null && required > f.available ? Math.round(required - f.available) : 0, real: !!f.real, broker: f.broker, approx: margin > 0, lines });
}));
api.get('/paper', wrap(async (req, res) => res.json(await eng(req).snapshot(req.user.id))));
api.post('/paper/order', wrap(async (req, res) => { const E = eng(req), o = await E.placeOrder(req.user.id, req.body || {}); res.json({ order: o, ...(await E.snapshot(req.user.id)) }); }));
api.post('/paper/basket', wrap(async (req, res) => { const E = eng(req), out = []; for (const l of req.body?.orders || []) out.push(await E.placeOrder(req.user.id, { ...l, type: 'MARKET' })); res.json({ orders: out, ...(await E.snapshot(req.user.id)) }); }));
api.delete('/paper/order/:id', wrap(async (req, res) => { const E = eng(req); await E.cancelOrder(req.user.id, req.params.id); res.json(await E.snapshot(req.user.id)); }));
api.post('/paper/squareoff', wrap(async (req, res) => { const E = eng(req); await E.squareOff(req.user.id, req.body?.instId); res.json(await E.snapshot(req.user.id)); }));
api.post('/paper/bracket', wrap(async (req, res) => { const E = eng(req); E.setBracket(req.user.id, req.body?.instId, req.body?.sl, req.body?.tp); res.json(await E.snapshot(req.user.id)); }));
api.post('/paper/reset', wrap(async (req, res) => { const E = eng(req); E.reset(req.user.id, req.body?.capital); res.json(await E.snapshot(req.user.id)); }));

// ---------------- watchlist ----------------
api.get('/watchlist', wrap(async (req, res) => {
  const ids = userDoc(req.user.id).watchlist, insts = ids.map((i) => I.get(i)).filter(Boolean);
  res.json({ ids, items: insts.map((i) => ({ id: i.id, symbol: i.symbol, name: i.name, exch: i.exch, type: i.type })) });
}));
api.put('/watchlist', wrap(async (req, res) => { const d = userDoc(req.user.id); d.watchlist = [...new Set((req.body?.ids || []).map(String))].slice(0, 100); saveUserDoc(req.user.id); res.json({ ids: d.watchlist }); }));

// ---------------- settings ----------------
const publicSettings = (user) => {
  const s = M.settings(), sc = scope(user), dc = sc.dhanConfig(), mine = IPP.ipOf(user.id);
  return {
    mode: s.mode, demoClock: s.demoClock, capital: s.capital, costs: { ...DEFAULT_COSTS, ...(s.costs || {}) }, slippagePct: s.slippagePct, indexVolume: s.indexVolume === 'future' ? 'future' : 'tv', realMaxOrderValue: Live.maxOrderValue(),
    execBroker: sc.exec(), dataSource: M.dataSource(),
    dhan: { configured: sc.hasDhan(), clientId: sc.dhanClient(), method: dc?.method || null, autoRenew: sc.dhan.autoRenew, expiresAt: sc.dhan.expiresAt, apiKeySaved: !!dc?.apiKey, connected: sc.dhan.status.connected, error: sc.dhan.status.error, instruments: sc.dhan.status.masterCount },
    angel: { configured: sc.hasAngel(), clientCode: sc.angelClient(), connected: sc.angel.status.connected, wsConnected: sc.admin ? sc.angel.status.wsConnected : undefined, error: sc.angel.status.error },
    dataFeed: { live: s.mode !== 'demo', source: s.mode, connected: !!M.liveSrc().status.connected },
    feed: sc.admin ? null : { source: feedChoice(user.id), canUseOwn: sc.hasAngel(), canUseOwnDhan: sc.hasDhan(), ownDhanConnected: !!sc.dhan.status.connected, ownConnected: !!sc.angel.status.connected, ownWs: !!sc.angel.status.wsConnected, ownError: sc.angel.status.error || null },
    myIp: sc.admin ? null : { assigned: !!mine, publicIp: mine?.publicIp || null },
    instruments: I.state,
  };
};
api.get('/settings', wrap(async (req, res) => { if (req.user.role !== 'admin') IPP.assign(req.user.id); res.json({ ...publicSettings(req.user), isAdmin: req.user.role === 'admin' }); }));
api.put('/settings', wrap(async (req, res) => {
  const s = M.settings(), b = req.body || {};
  if (b.capital != null) s.capital = Math.max(10000, Number(b.capital) || 500000);
  if (b.slippagePct != null) s.slippagePct = Math.max(0, Math.min(5, Number(b.slippagePct) || 0));
  if (b.costs) s.costs = { ...s.costs, ...Object.fromEntries(Object.entries(b.costs).map(([k, v]) => [k, k === 'enabled' ? !!v : Number(v) || 0])) };
  if (b.indexVolume === 'tv' || b.indexVolume === 'future') s.indexVolume = b.indexVolume;
  if (b.realMaxOrderValue != null && req.user.role === 'admin') s.realMaxOrderValue = Math.max(1000, Math.min(50000000, Number(b.realMaxOrderValue) || Live.DEFAULT_MAX_ORDER_VALUE));
  if (b.demoClock && req.user.role === 'admin') { s.demoClock = { mode: b.demoClock.mode, speed: Number(b.demoClock.speed) || 60 }; demo.configure(s.demoClock); }
  M.saveSettings(); res.json(publicSettings(req.user));
}));
api.post('/settings/angel', wrap(async (req, res) => {
  const sc = scope(req.user);
  const { apiKey, clientCode, pin, totpSecret } = req.body || {};
  if (![apiKey, clientCode, pin, totpSecret].every((x) => typeof x === 'string' && x.trim())) throw new Error('Enter the API key, client code, PIN and TOTP secret.');
  sc.setAngel({ apiKey: apiKey.trim(), clientCode: clientCode.trim(), pin: pin.trim(), totpSecret: totpSecret.trim() });
  const r = await sc.angel.testConnection(); res.json({ ok: true, sample: r.sample, ...publicSettings(req.user) });
}));
api.post('/settings/dhan', wrap(async (req, res) => {
  const sc = scope(req.user), { dhan } = sc;
  // method: 'token' (paste a 24-hour access token), 'totp' (PIN + TOTP secret: renewed automatically every day),
  // 'apikey' (API key + secret: a daily browser login is needed, see /settings/dhan/consent-*).
  const b = req.body || {}, prev = sc.dhanConfig() || {}, clientId = String(b.clientId || prev.clientId || '').trim();
  if (!clientId) throw new Error('Enter your Dhan client id.');
  const cfg = { clientId, method: b.method, apiKey: prev.apiKey, apiSecret: prev.apiSecret, pin: prev.pin, totpSecret: prev.totpSecret, accessToken: prev.accessToken, expiresAt: prev.expiresAt };
  const str = (x) => (typeof x === 'string' && x.trim() ? x.trim() : null);
  if (b.method === 'token') { const t = str(b.accessToken); if (!t) throw new Error('Paste your Dhan access token.'); Object.assign(cfg, { accessToken: t, expiresAt: null }); sc.setDhan(cfg); }
  else if (b.method === 'totp') {
    const pin = str(b.pin) || prev.pin, sec = str(b.totpSecret) || prev.totpSecret;
    if (!pin || !sec) throw new Error('Enter your Dhan PIN and TOTP secret.');
    Object.assign(cfg, { pin, totpSecret: sec }); sc.setDhan(cfg); dhan.configure(cfg);
    try { await dhan.renewByTotp(); } catch (e) { throw new Error(`Saved, but Dhan did not issue a token: ${e.message}`); }
  } else if (b.method === 'apikey') {
    const k = str(b.apiKey) || prev.apiKey, sec = str(b.apiSecret) || prev.apiSecret;
    if (!k || !sec) throw new Error('Enter your Dhan API key and secret.');
    Object.assign(cfg, { apiKey: k, apiSecret: sec }); sc.setDhan(cfg); dhan.configure(cfg);
  } else throw new Error('Choose how TradingDesk should get the Dhan token.');
  let r = null; try { r = await dhan.testConnection(); } catch (e) { if (b.method === 'token') throw new Error(`Saved, but Dhan did not accept the token: ${e.message}`); }
  let master = null; if (dhan.creds) { try { await dhan.loadMaster({ force: true }); } catch (e) { master = e.message; } }
  res.json({ ok: true, available: r?.available ?? null, masterWarning: master, ...publicSettings(req.user) });
}));
api.post('/settings/dhan/consent-url', wrap(async (req, res) => { res.json(await scope(req.user).dhan.consentUrl()); }));
api.post('/settings/dhan/consent-finish', wrap(async (req, res) => {
  const sc = scope(req.user), { dhan } = sc;
  // Accepts the bare tokenId or the whole redirect URL the browser ended on (the tokenId is its tokenId= parameter).
  const raw = String(req.body?.tokenId || '').trim(); let tokenId = raw;
  const m = /[?&]tokenId=([^&\s#]+)/.exec(raw); if (m) tokenId = decodeURIComponent(m[1]);
  if (!tokenId || /\s/.test(tokenId)) throw new Error('Paste the tokenId (or the full redirect link) from Dhan after you log in.');
  const cfg = sc.dhanConfig() || {}; sc.setDhan({ ...cfg, method: 'apikey' }); dhan.configure({ ...cfg, method: 'apikey' });
  await dhan.consentFinish(tokenId); let master = null; try { await dhan.loadMaster({ force: true }); } catch (e) { master = e.message; }
  res.json({ ok: true, masterWarning: master, ...publicSettings(req.user) });
}));
api.post('/settings/exec-broker', wrap(async (req, res) => {
  const sc = scope(req.user);
  const b = req.body?.broker === 'dhan' ? 'dhan' : 'angel';
  if (sc.exec() === 'none') throw new Error('The order broker is inactive while market data is the simulator. Switch Market data to Angel One or Dhan first.');
  if (b === 'dhan' && !sc.hasDhan()) throw new Error('Add your Dhan client id and access token first.');
  sc.setExec(b); if (sc.admin) Live.disableAll?.(); else Live.disable(req.user.id); res.json(publicSettings(req.user));
}));
api.post('/settings/mode', requireAdmin, wrap(async (req, res) => {
  const mode = ['angel', 'dhan'].includes(req.body?.mode) ? req.body.mode : 'demo', s = M.settings();
  let warning = null;
  if (mode === 'angel') { if (!M.hasAngelCredentials()) throw new Error('Add your Angel One credentials first.'); ({ warning } = await M.activateLive('angel')); }
  else if (mode === 'dhan') { if (!M.hasDhanCredentials()) throw new Error('Save your Dhan login first (Order broker section below), then switch Market data to Dhan.'); ({ warning } = await M.activateLive('dhan')); }
  else M.activateDemo();
  s.mode = mode; if (mode !== 'demo') s.execBroker = mode; // the matching order broker turns on by itself; it can be changed by hand afterwards
  Live.disableAll?.(); M.saveSettings(); res.json({ ...publicSettings(req.user), warning });
}));
// A user picks where their prices come from: the admin's shared feed, or their own Angel One login (their own websocket).
api.post('/settings/feed', wrap(async (req, res) => {
  if (req.user.role === 'admin') throw new Error('The admin runs the shared feed. Use Simulator / Angel One above to change it.');
  const choice = ['own', 'own-dhan'].includes(req.body?.source) ? req.body.source : 'shared', sc = scope(req.user);
  if (choice === 'own') {
    if (!sc.hasAngel()) throw new Error('Save your own Angel One login first, then switch to your own feed.');
    await M.startOwnFeed(sc.angel);
  }
  if (choice === 'own-dhan') {
    if (!sc.hasDhan()) throw new Error('Save your own Dhan login first (Order broker section), then switch to your own Dhan feed.');
    await M.startOwnFeed(sc.dhan);
  }
  setFeedChoice(req.user.id, choice);
  // the order broker follows the data source (it can be changed by hand afterwards)
  sc.setExec(choice === 'own-dhan' ? 'dhan' : choice === 'own' ? 'angel' : (M.settings().mode === 'dhan' ? 'dhan' : 'angel')); Live.disable(req.user.id); res.json(publicSettings(req.user));
}));
let lastMasterRefresh = 0; // the instrument list is shared, so anyone may refresh it, but not more than once every 5 minutes
api.post('/settings/refresh-instruments', wrap(async (req, res) => {
  if (!M.isLive()) throw new Error(req.user.role === 'admin' ? 'Switch to live data first.' : 'The shared live feed is off right now, so there is nothing to refresh yet.');
  if (req.user.role !== 'admin' && Date.now() - lastMasterRefresh < 300000) throw new Error('The instrument list was refreshed a moment ago. Try again in a few minutes.');
  lastMasterRefresh = Date.now(); await I.loadMaster({ force: true }); res.json(publicSettings(req.user));
}));

// ---------------- static IPs (one per user) ----------------
// A user's broker calls leave the server from their own static IP. They whitelist its PUBLIC address in their broker's API settings.
api.get('/settings/ip', wrap(async (req, res) => { const e = req.user.role === 'admin' ? null : IPP.assign(req.user.id); res.json({ admin: req.user.role === 'admin', assigned: !!e, publicIp: e?.publicIp || null, assignedAt: e?.assignedAt || null }); }));
api.post('/settings/ip/check', wrap(async (req, res) => {
  const sc = scope(req.user), e = sc.admin ? null : IPP.ipOf(req.user.id);
  if (!sc.admin && !e) throw new Error('No static IP is assigned to your account yet.');
  const r = await fetchFrom(sc.localIp)('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(10000) }).catch((x) => { throw new Error(x.message || 'Could not check the IP.'); });
  const seen = (await r.json().catch(() => ({}))).ip || null;
  res.json({ seen, expected: e?.publicIp || null, match: sc.admin ? true : seen === e.publicIp });
}));
const poolView = () => { const names = new Map((readDoc('users', { users: [] }).users).map((u) => [u.id, u.username])); return IPP.listPool().map((e) => ({ ...e, username: e.userId ? names.get(e.userId) || '(removed)' : null })); };
const assignWaiting = () => { for (const u of readDoc('users', { users: [] }).users) if (u.role !== 'admin' && (u.status || 'active') === 'active') IPP.assign(u.id); };
api.get('/ip-pool', requireAdmin, wrap(async (req, res) => res.json({ pool: poolView() })));
api.post('/ip-pool', requireAdmin, wrap(async (req, res) => { const r = IPP.addEntries(req.body?.text); assignWaiting(); res.json({ ...r, pool: poolView() }); }));
api.delete('/ip-pool/:id', requireAdmin, wrap(async (req, res) => { IPP.removeEntry(req.params.id); res.json({ pool: poolView() }); }));
