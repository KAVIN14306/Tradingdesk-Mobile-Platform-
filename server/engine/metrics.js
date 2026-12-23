// Turn a list of closed transactions into the statistics and breakdowns shown on the results page.
import { istDate } from '../lib/indicators.js';
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dowOf = (ts) => new Date((ts + 19800) * 1000).getUTCDay();
const r2 = (x) => Math.round(x * 100) / 100;

export function legType(l) {
  const side = l.side === 'BUY' ? 'Long' : 'Short', k = l.contract.kind;
  if (k === 'OPT') return `${l.contract.optType === 'CE' ? 'Call' : 'Put'} Option ${side}`;
  if (k === 'FUT') return `Future ${side}`;
  return `Spot ${side}`;
}
function hitMiss(map, key, pnl) {
  const o = map.get(key) || { key, hit: 0, miss: 0, profit: 0, loss: 0 };
  if (pnl > 0) { o.hit++; o.profit += pnl; } else { o.miss++; o.loss += pnl; }
  map.set(key, o);
}
const roundRow = (o) => ({ ...o, profit: r2(o.profit), loss: r2(o.loss) });

export function buildResult(txns, { capital = 500000, from, to, underlying = '' } = {}) {
  const T = [...txns].sort((a, b) => a.exitTs - b.exitTs || a.id - b.id);
  const n = T.length, pnls = T.map((t) => t.pnl);
  const wins = pnls.filter((p) => p > 0), losses = pnls.filter((p) => p <= 0);
  const net = pnls.reduce((a, b) => a + b, 0), gross = T.reduce((a, t) => a + t.gross, 0), charges = T.reduce((a, t) => a + (t.charges || 0), 0);
  // equity curve + drawdown
  let cum = 0, peak = 0, maxDD = 0, ddStart = null, ddDays = 0, curDays = 0, peakDay = null;
  const curve = [{ t: from ?? (T[0]?.entryTs || 0), pnl: 0, dd: 0 }];
  const byDay = new Map();
  for (const t of T) {
    cum += t.pnl; const d = istDate(t.exitTs); byDay.set(d, (byDay.get(d) || 0) + t.pnl);
    if (cum > peak) { peak = cum; peakDay = d; ddStart = null; curDays = 0; }
    const dd = peak - cum; if (dd > maxDD) maxDD = dd;
    curve.push({ t: t.exitTs, pnl: r2(cum), dd: r2(-dd) });
  }
  // drawdown duration in trading days (days with activity) of the longest underwater stretch
  { const days = [...byDay.keys()].sort(); let c = 0, pk = 0, run = 0, longest = 0;
    for (const d of days) { c += byDay.get(d); if (c >= pk) { pk = c; run = 0; } else { run++; longest = Math.max(longest, run); } }
    ddDays = longest; }
  const dailyPnl = [...byDay.entries()].sort().map(([date, pnl]) => ({ date, pnl: r2(pnl) }));
  const dp = dailyPnl.map((x) => x.pnl / capital), mean = dp.length ? dp.reduce((a, b) => a + b, 0) / dp.length : 0;
  const sd = dp.length > 1 ? Math.sqrt(dp.reduce((a, b) => a + (b - mean) ** 2, 0) / (dp.length - 1)) : 0;
  // streaks
  let ws = 0, ls = 0, cw = 0, cl = 0;
  for (const p of pnls) { if (p > 0) { cw++; cl = 0; } else { cl++; cw = 0; } ws = Math.max(ws, cw); ls = Math.max(ls, cl); }
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const avgProfit = wins.length ? sum(wins) / wins.length : 0, avgLoss = losses.length ? sum(losses) / losses.length : 0;
  const grossProfit = sum(wins), grossLoss = Math.abs(sum(losses));
  const summary = {
    net: r2(net), gross: r2(gross), charges: r2(charges), trades: n, wins: wins.length, losses: losses.length,
    winRate: n ? r2((wins.length / n) * 100) : 0, winLossRatio: `${wins.length}:${losses.length}`,
    avgProfit: r2(avgProfit), avgLoss: r2(avgLoss), maxProfit: r2(Math.max(0, ...pnls)), maxLoss: r2(Math.min(0, ...pnls)),
    maxDrawdown: r2(maxDD), maxDrawdownPct: r2((maxDD / capital) * 100), drawdownDays: ddDays, winStreak: ws, lossStreak: ls,
    profitFactor: grossLoss ? r2(grossProfit / grossLoss) : grossProfit ? null : 0, expectancy: n ? r2(net / n) : 0,
    riskPerTradePct: r2((Math.abs(avgLoss) / capital) * 100), returnPct: r2((net / capital) * 100),
    sharpe: sd ? r2((mean / sd) * Math.sqrt(252)) : 0, tradingDays: byDay.size, bestDay: dailyPnl.length ? Math.max(...dailyPnl.map((x) => x.pnl)) : 0, worstDay: dailyPnl.length ? Math.min(...dailyPnl.map((x) => x.pnl)) : 0,
    capital, from, to,
  };
  // breakdowns
  const inst = new Map(), type = new Map(), dowE = new Map(), dowX = new Map(), year = new Map(), months = new Map();
  for (const t of T) {
    hitMiss(inst, underlying || 'Underlying', t.pnl);
    for (const l of t.legs) hitMiss(type, legType(l), l.pnl);
    hitMiss(dowE, DOW[dowOf(t.entryTs)], t.pnl); hitMiss(dowX, DOW[dowOf(t.exitTs)], t.pnl);
    const d = istDate(t.exitTs); hitMiss(year, d.slice(0, 4), t.pnl); months.set(d.slice(0, 7), (months.get(d.slice(0, 7)) || 0) + t.pnl);
  }
  const order = (m) => DOW.slice(1).concat(DOW[0]).map((d) => m.get(d)).filter(Boolean).map(roundRow);
  const rows = T.map((t) => ({
    id: t.id, case: t.caseName, entryTs: t.entryTs, exitTs: t.exitTs, entrySpot: r2(t.entrySpot), exitSpot: r2(t.exitSpot), reason: t.exitReason, pnl: r2(t.pnl), gross: r2(t.gross), charges: r2(t.charges || 0),
    minPnl: r2(t.minPnl || 0), maxPnl: r2(t.maxPnl || 0),
    dte: (() => { const ex = t.legs.map((l) => l.contract.expiry).filter(Boolean).sort()[0]; return ex ? Math.round((Date.parse(ex) - Date.parse(istDate(t.entryTs))) / 86400000) : null; })(),
    legs: t.legs.map((l) => ({ label: l.contract.label, kind: l.contract.kind, optType: l.contract.optType, expiry: l.contract.expiry, side: l.side, type: legType(l), qty: l.qty, lots: l.lots, entry: r2(l.entry), exit: r2(l.exit), pnl: r2(l.pnl), reason: l.exitReason, entryTs: l.entryTs, exitTs: l.exitTs })),
  }));
  return {
    summary, curve, dailyPnl,
    breakdown: { instruments: [...inst.values()].map(roundRow), tradeTypes: [...type.values()].map(roundRow), weekdayEntry: order(dowE), weekdayExit: order(dowX), years: [...year.values()].sort((a, b) => a.key.localeCompare(b.key)).map(roundRow), months: [...months.entries()].sort().map(([k, v]) => ({ month: k, pnl: r2(v) })) },
    transactions: rows,
  };
}

// Rebuild raw transactions from stored result rows (used by the weekday / DTE filters on the results page)
export function rowsToTxns(rows) {
  return rows.map((r) => ({ id: r.id, caseName: r.case, entryTs: r.entryTs, exitTs: r.exitTs, entrySpot: r.entrySpot, exitSpot: r.exitSpot, exitReason: r.reason, gross: r.gross, charges: r.charges, pnl: r.pnl, minPnl: r.minPnl, maxPnl: r.maxPnl,
    legs: r.legs.map((l) => ({ side: l.side, contract: { kind: l.kind, optType: l.optType, label: l.label, expiry: l.expiry }, qty: l.qty, lots: l.lots, entry: l.entry, exit: l.exit, pnl: l.pnl, exitReason: l.reason, entryTs: l.entryTs, exitTs: l.exitTs })) }));
}
