// Backtest orchestration: fetch candles, compute indicators, run the StrategyRunner bar by bar, build the report.
import { INDICES, DEFAULT_COSTS } from '../config.js';
import * as I from '../data/instruments.js';
import { computeAll, istDate, dailyBars } from '../lib/indicators.js';
import { StrategyRunner } from './runner.js';
import { ModelPricer } from './pricer.js';
import { buildResult } from './metrics.js';
import { describeRules } from './rules.js';
import { buildExtras } from './extras.js';

export const INTERVAL_OPTIONS = [1, 3, 5, 10, 15, 30, 60, 120, 240, 1440];
// 2h, 4h and daily strategy candles: orders are timed on 5 minute bars, while indicators are calculated on the bigger candles
// (and only update once each bigger candle has closed). Returns the definition the engine actually runs.
export function prepareDef(def) {
  const iv = Number(def.interval) || 5;
  if (iv <= 60) return def;
  return { ...def, interval: 5, htf: iv, indicators: (def.indicators || []).map((d) => ({ ...d, interval: d.interval || iv })) };
}
const inst1 = (key) => I.underlyingInst(key);
const dayStartTs = (s) => Date.parse(s + 'T00:00:00+05:30') / 1000;

export function validateStrategy(def) {
  const errs = [];
  if (!def || typeof def !== 'object') return ['Strategy is empty'];
  if (!I.underlyingInst(def.underlying || 'NIFTY')) errs.push(`Underlying "${def.underlying}" was not found. Pick an index or an F&O stock.`);
  if (!INTERVAL_OPTIONS.includes(Number(def.interval || 5))) errs.push('Candle interval must be 1, 3, 5, 10, 15, 30 minutes, 1, 2 or 4 hours, or 1 day.');
  if (!def.range?.from || !def.range?.to) errs.push('Choose a start and end date.');
  else if (def.range.from > def.range.to) errs.push('The start date is after the end date.');
  if (!def.cases?.length) errs.push('Add at least one case.');
  (def.cases || []).forEach((c, i) => {
    if (!c.legs?.length) errs.push(`Case ${i + 1}: add at least one leg.`);
    (c.legs || []).forEach((l, j) => {
      if (!(Number(l.lots) >= 1)) errs.push(`Case ${i + 1}, leg ${j + 1}: lots must be at least 1.`);
      const SLT = ['PCT', 'PTS', 'RS', 'ATRP', 'UPCT', 'UPTS', 'ATR'], TPT = ['PCT', 'PTS', 'RS', 'UPCT', 'UPTS'], where = `Case ${i + 1}, leg ${j + 1}`;
      if (l.sl?.type && !SLT.includes(l.sl.type)) errs.push(`${where}: unknown stop loss type.`);
      if (l.tp?.type && !TPT.includes(l.tp.type)) errs.push(`${where}: unknown target type.`);
      if (['UPCT', 'UPTS'].includes(l.trail?.unit) && Number(l.trail.trigger) > 0 && !(['UPCT', 'UPTS', 'ATR'].includes(l.sl?.type) && Number(l.sl.value) > 0)) errs.push(`${where}: an underlying trailing stop needs an underlying stop loss (% of underlying, underlying points or ATR on underlying).`);
      if (l.segment === 'OPTION' && !['CE', 'PE'].includes(l.optType)) errs.push(`Case ${i + 1}, leg ${j + 1}: choose CE or PE.`);
    });
  });
  const ids = new Set((def.indicators || []).map((x) => x.id));
  const scan = (g, where) => (g?.conditions || []).forEach((c) => {
    if (c.conditions) return scan(c, where);
    if (c.trend?.dir) { const n = Number(c.trend.bars); if (!['UP', 'DOWN'].includes(String(c.trend.dir).toUpperCase())) errs.push(`${where}: momentum direction must be rising or falling.`); if (!Number.isInteger(n) || n < 1 || n > 50) errs.push(`${where}: enter how many candles to check for momentum (a whole number from 1 to 50).`); }
    for (const side of ['left', 'right']) { const o = c[side]; if (o?.type === 'dateval' && !/^\d{4}-\d{2}-\d{2}$/.test(String(o.value || ''))) errs.push(`${where}: pick a date.`); if (o?.type === 'dte' && !['WEEK', 'MONTH'].includes(o.expiry)) errs.push(`${where}: choose weekly or monthly expiry.`); if (o?.type === 'indicator' && !ids.has(o.id)) errs.push(`${where}: uses an indicator that was removed.`); if (o?.type === 'number' && !Number.isFinite(Number(o.value))) errs.push(`${where}: a number value is empty.`); }
  });
  (def.cases || []).forEach((c, i) => { scan(c.entry, `Case ${i + 1} entry`); scan(c.exit, `Case ${i + 1} exit`); });
  return errs;
}

export async function loadSeries(def, deps, { forwardWarm = false } = {}) {
  const key = def.underlying || 'NIFTY', inst = I.underlyingInst(key), interval = Number(def.interval) || 5;
  const barsPerDay = Math.max(1, Math.floor(375 / interval));
  const warmDays = Math.min(500, Math.max(def.htf ? (def.htf >= 1440 ? 330 : 160) : 8, Math.ceil((forwardWarm ? 900 : 700) / barsPerDay) * 1.6));
  const from = dayStartTs(def.range.from) - warmDays * 86400, to = dayStartTs(def.range.to) + 86400 - 1;
  const candles = await deps.getCandles(inst, interval, from, to);
  return { key, inst, interval, candles, firstIdx: candles.findIndex((c) => c.t >= dayStartTs(def.range.from)) };
}

export async function makePricer(def, deps, key, candles, interval, vixInterval = interval) {
  const ivDef = def.iv || { mode: INDICES[key] ? 'VIX' : 'REALIZED', value: 14, skew: 0.8 };
  const notes = []; let vixByTs = null, mode = ivDef.mode;
  if (mode === 'VIX') {
    try {
      const vix = I.indexInst('INDIAVIX');
      const vc = await deps.getCandles(vix, vixInterval, candles[0].t, candles.at(-1).t + interval * 60);
      if (vc.length > candles.length * 0.5) vixByTs = new Map(vc.map((c) => [c.t, c.c]));
      else { mode = 'REALIZED'; notes.push('India VIX history was incomplete, so option prices use realised volatility instead.'); }
    } catch (e) { mode = 'REALIZED'; notes.push(`India VIX history was not available (${e.message}); option prices use realised volatility instead.`); }
  }
  const tradingDays = new Set(candles.map((c) => istDate(c.t)));
  const pricer = new ModelPricer({ key, iv: { ...ivDef, mode }, vixByTs, tradingDays, candles, lot: I.lotFor(key) });
  return { pricer, ivMode: mode, notes };
}

export async function runBacktest(def0, deps, onProgress) {
  const errs = validateStrategy(def0); const def = prepareDef(def0); if (errs.length) { const e = new Error(errs[0]); e.details = errs; throw e; }
  const t0 = Date.now();
  const { key, candles, interval, firstIdx } = await loadSeries(def, deps);
  if (firstIdx < 0 || candles.length - firstIdx < 5) throw new Error('No price data was returned for that period. Try a shorter range or check your data connection.');
  if (candles.length > 700000) throw new Error('That range has too many candles. Use a larger interval or a shorter range.');
  const ind = computeAll(def.indicators, candles, interval);
  // Quantman style risk checks: stop loss / target are replayed on 1-minute candles even when the strategy candle is 5 minutes
  let mins = null; const minNotes = [];
  const spanDays = (dayStartTs(def.range.to) - dayStartTs(def.range.from)) / 86400, wantMin = def.minuteChecks !== false && interval <= 60 && spanDays <= 1900;
  if (def.minuteChecks !== false && interval <= 60 && !wantMin) minNotes.push('The range is longer than about 5 years, so stop loss and target are checked on strategy candles, not every minute.');
  // 1-minute index candles and the 1-minute VIX are fetched side by side (both are cached on disk after the first run)
  const getMins = async () => {
    if (!wantMin) return null;
    try { const m1 = interval === 1 ? candles : await deps.getCandles(inst1(key), 1, dayStartTs(def.range.from), dayStartTs(def.range.to) + 86400 - 1); if (m1 && m1.length > 100) return m1; minNotes.push('1-minute candles were not available, so stop loss and target are checked on strategy candles.'); }
    catch (e) { minNotes.push(`1-minute candles were not available (${e.message}), so stop loss and target are checked on strategy candles.`); }
    return null;
  };
  const tLoad = Date.now();
  const [m1, pr, ex] = await Promise.all([getMins(), makePricer(def, deps, key, candles, interval, wantMin ? 1 : interval), buildExtras(def, { key, inst: I.underlyingInst(key), candles, interval, deps })]);
  mins = m1; const { pricer, ivMode, notes } = pr; const loadSec = ((Date.now() - tLoad) / 1000).toFixed(1);
  const costs = { ...DEFAULT_COSTS, ...(deps.costs || {}), ...(def.costs || {}) }; // rates from Settings, on/off from the page
  const capital = Number(def.capital) || deps.capital || 500000;
  const runner = new StrategyRunner(def, { key, interval, pricer, costs, slippagePct: def.slippagePct ?? deps.slippagePct ?? 0, lotSize: I.lotFor(key), capital, capitalLimit: !!def.capitalLimit, minuteChecks: !!mins });
  const extra = ex;
  runner.setData(candles, ind, extra);
  const n = candles.length;
  let mj = 0; if (mins) while (mj < mins.length && mins[mj].t < candles[firstIdx].t) mj++;
  for (let i = firstIdx; i < n; i++) {
    if (mins) {
      const b = candles[i], end = b.t + interval * 60, a0 = mj, open0 = new Set(runner.cases.filter((c) => c.open).map((c) => c.open));
      while (mj < mins.length && mins[mj].t < end) mj++;
      for (let k = a0; k < mj; k++) runner.minuteRisk(mins[k]);
      runner.onBar(b, i);
      for (const c of runner.cases) if (c.open && !open0.has(c.open)) for (let k = a0; k < mj; k++) runner.minuteRisk(mins[k]);
    } else runner.onBar(candles[i], i);
    if (onProgress && i % 2000 === 0) onProgress((i - firstIdx) / (n - firstIdx));
  }
  const last = candles[n - 1]; runner.finalize(last.c, last.t + interval * 60);
  const result = buildResult(runner.txns, { capital, from: candles[firstIdx].t, to: last.t, underlying: INDICES[key]?.name || key });
  const days = new Set(candles.slice(firstIdx).map((c) => istDate(c.t))).size;
  result.meta = {
    underlying: key, interval: Number(def0.interval) || interval, execInterval: interval, from: def.range.from, to: def.range.to, bars: n - firstIdx, days, ivMode, runMs: Date.now() - t0, pricing: 'model', dataSource: deps.sourceName || 'demo',
    notes: [
      'Option premiums are modelled with Black-Scholes from the underlying candles; real option price history is not used.',
      ...(mins ? ['Stop loss, target and trailing are checked on every 1-minute candle (open, high, low, close at :14, :29, :44, :59 seconds), like Quantman.'] : []), ...minNotes, `Loading 1-minute data took ${loadSec} s (it is saved on disk, so the next run of the same dates skips it).`,
      ...notes, ...extra.notes,
      ...(deps.sourceName === 'demo' ? ['Prices come from the built-in simulated market. Connect Angel One in Settings to use real index and stock candles.'] : []),
    ],
    rules: (def.cases || []).map((c) => ({ name: c.name, entry: describeRules(c.entry, def.indicators), exit: describeRules(c.exit, def.indicators) })),
  };
  return result;
}
