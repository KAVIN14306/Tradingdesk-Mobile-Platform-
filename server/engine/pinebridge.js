// Run a TradingView (Pine Script) strategy on historical candles and turn its trades into a standard backtest report.
// Two modes: 'underlying' (P&L on the index/stock itself) and 'options' (map each Pine trade to an option position).
import { INDICES, DEFAULT_COSTS } from '../config.js';
import * as I from '../data/instruments.js';
import { istDate } from '../lib/indicators.js';
import { expiryTs } from '../lib/expiry.js';
import { runPineStrategy, parseStrategyMeta } from './pine/index.js';
import { StrategyRunner } from './runner.js';
import { buildResult } from './metrics.js';
import { loadSeries, makePricer } from './backtest.js';

export { parseStrategyMeta };

export async function runPineBacktest(cfg, deps) {
  const t0 = Date.now();
  const def = { underlying: cfg.underlying || 'NIFTY', interval: Number(cfg.interval) || 5, range: cfg.range };
  if (!def.range?.from || !def.range?.to) throw new Error('Choose a start and end date.');
  if (!cfg.source || !String(cfg.source).trim()) throw new Error('Paste your Pine Script strategy first.');
  const { key, candles, interval, firstIdx } = await loadSeries(def, deps);
  if (firstIdx < 0 || candles.length - firstIdx < 5) throw new Error('No price data was returned for that period.');
  const lot = I.lotFor(key), lots = Math.max(1, Number(cfg.lots) || 1);
  const capital = Number(cfg.capital) || deps.capital || 500000;
  const pine = runPineStrategy(cfg.source, candles, { inputs: cfg.inputs || {}, initialCapital: capital, defaultQty: 1, commissionPct: 0, slippagePoints: Number(cfg.slippagePoints) || 0, processOrdersOnClose: !!cfg.processOrdersOnClose, pyramiding: cfg.pyramiding });
  if (!pine.ok) { const e = new Error(pine.error || 'The script could not be run.'); e.pine = true; throw e; }
  const startTs = candles[firstIdx].t, lastC = candles.at(-1);
  const trades = [...pine.trades]; if (pine.openTrade) trades.push({ ...pine.openTrade, exitTime: lastC.t, exitPrice: lastC.c, exitComment: 'END_OF_DATA' });
  const inRange = trades.filter((t) => t.entryTime >= startTs);

  const costs = cfg.costs ? { ...DEFAULT_COSTS, ...cfg.costs } : deps.costs || DEFAULT_COSTS;
  const mode = cfg.mode === 'options' ? 'options' : 'underlying';
  let pricer = null, notes = [], ivMode = null;
  if (mode === 'options') ({ pricer, ivMode, notes } = await makePricer({ iv: cfg.iv }, deps, key, candles, interval));
  const runner = new StrategyRunner({ cases: [{ name: 'TradingView', legs: [] }], features: {} }, { key, interval, pricer: pricer || { resolve: (s) => ({ kind: 'SPOT', label: key, lot: 1 }), mark: (c, spot) => spot }, costs: { ...costs, enabled: costs.enabled && cfg.chargesOn !== false }, slippagePct: cfg.slippagePct ?? deps.slippagePct ?? 0, lotSize: lot });
  const map = cfg.map || { long: { action: 'BUY', optType: 'CE' }, short: { action: 'BUY', optType: 'PE' } };
  const candleAt = (ts) => { let lo = 0, hi = candles.length - 1, r = candles[0]; while (lo <= hi) { const m = (lo + hi) >> 1; if (candles[m].t <= ts) { r = candles[m]; lo = m + 1; } else hi = m - 1; } return r; };

  const txns = []; let id = 1;
  for (const t of inRange) {
    const long = t.dir === 'long';
    let spec;
    if (mode === 'underlying') spec = { action: long ? 'BUY' : 'SELL', segment: 'SPOT', lots: lots * lot };
    else { const m = long ? map.long : map.short; if (!m || m.action === 'SKIP') continue; spec = { action: m.action || 'BUY', segment: 'OPTION', optType: m.optType || (long ? 'CE' : 'PE'), expiry: cfg.expiry || 'CURRENT_WEEK', strike: cfg.strike || { type: 'ATM' }, lots }; }
    const leg = runner.openLeg(spec, t.entryPrice, t.entryTime);
    let exitTs = t.exitTime, exitSpot = t.exitPrice, reason = t.exitComment ? String(t.exitComment).slice(0, 24) : 'SIGNAL';
    if (leg.contract.expiry) { const et = expiryTs(leg.contract.expiry); if (exitTs >= et) { const c = candleAt(et - 1); exitTs = et; exitSpot = c.c; reason = 'EXPIRY'; } }
    runner.closeLeg(leg, pricer ? pricer.mark(leg.contract, exitSpot, exitTs) : exitSpot, exitTs, reason);
    const tx = { id: id++, caseName: 'TradingView', entryTs: t.entryTime, entrySpot: t.entryPrice, exitTs, exitSpot, exitReason: reason, legs: [leg], minPnl: 0, maxPnl: 0 };
    tx.gross = leg.pnl; tx.charges = runner.costs.enabled ? runner.charges(tx) : 0; tx.pnl = tx.gross - tx.charges; txns.push(tx);
  }
  const result = buildResult(txns, { capital, from: startTs, to: lastC.t, underlying: INDICES[key]?.name || key });
  result.meta = {
    underlying: key, interval, from: def.range.from, to: def.range.to, bars: candles.length - firstIdx, days: new Set(candles.slice(firstIdx).map((c) => istDate(c.t))).size, mode, ivMode, runMs: Date.now() - t0, pricing: mode === 'options' ? 'model' : 'underlying', dataSource: deps.sourceName || 'demo',
    pine: { title: pine.meta?.title, warnings: pine.warnings, unsupported: pine.unsupported, pineTrades: inRange.length, lotSize: lot, lots },
    notes: [
      mode === 'underlying' ? `P&L is on the underlying itself: ${lots} lot${lots > 1 ? 's' : ''} x ${lot} units, so a 1 point move equals ${lots * lot} rupees.` : 'Each TradingView trade is replayed as an option position; premiums are modelled with Black-Scholes.',
      ...notes,
      ...(pine.warnings || []).slice(0, 5),
    ],
    rules: [{ name: pine.meta?.title || 'TradingView strategy', entry: 'Pine Script signals', exit: 'Pine Script signals' }],
  };
  result.signals = inRange.slice(-400).flatMap((t) => [{ time: t.entryTime, price: t.entryPrice, kind: t.dir === 'long' ? 'buy' : 'sell' }, { time: t.exitTime, price: t.exitPrice, kind: 'exit' }]);
  result.pineMeta = { title: pine.meta?.title, inputs: pine.meta?.inputs || [] };
  return result;
}
