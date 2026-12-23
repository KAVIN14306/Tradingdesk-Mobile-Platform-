// Combine several saved backtests into one portfolio.
// Each member run keeps its own trades; a weight (lot multiplier) scales its P&L. The combined result is rebuilt with the same
// metrics code as a single backtest, so every number means exactly what it means on the results page.
import { buildResult, rowsToTxns } from './metrics.js';
import { istDate } from '../lib/indicators.js';

const r2 = (x) => Math.round(x * 100) / 100;
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

function pearson(a, b) {
  const n = a.length; if (n < 3) return null;
  const ma = mean(a), mb = mean(b); let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  return saa > 0 && sbb > 0 ? r2(sab / Math.sqrt(saa * sbb)) : null;
}
function maxDrawdown(vals) { let pk = 0, c = 0, dd = 0; for (const v of vals) { c += v; if (c > pk) pk = c; dd = Math.max(dd, pk - c); } return dd; }

// scale a stored transaction row by the member weight
function scaleRow(r, w, tag) {
  const k = (x) => (typeof x === 'number' ? x * w : x);
  return { ...r, strategy: tag, gross: k(r.gross), charges: k(r.charges), pnl: k(r.pnl), minPnl: k(r.minPnl), maxPnl: k(r.maxPnl),
    legs: (r.legs || []).map((l) => ({ ...l, pnl: k(l.pnl) })) };
}

// members: [{ id, name, kind, weight, result }]
export function combineRuns(members, { capital } = {}) {
  if (!members.length) throw new Error('Pick at least one backtest.');
  const all = [], per = [], dayMap = new Map(), perDay = [];
  let from = null, to = null, capSum = 0;
  members.forEach((m, idx) => {
    const w = Number.isFinite(m.weight) && m.weight > 0 ? m.weight : 1, S = m.result?.summary || {}, rows = m.result?.transactions || [];
    const mine = rows.map((r) => scaleRow(r, w, m.name));
    all.push(...mine);
    const byDay = new Map();
    for (const r of mine) { const d = istDate(r.exitTs); byDay.set(d, (byDay.get(d) || 0) + r.pnl); dayMap.set(d, true); }
    perDay.push(byDay);
    const cap = (S.capital || 500000) * w; capSum += cap;
    if (S.from != null && (from == null || S.from < from)) from = S.from;
    if (S.to != null && (to == null || S.to > to)) to = S.to;
    const net = mine.reduce((a, r) => a + r.pnl, 0), wins = mine.filter((r) => r.pnl > 0).length;
    per.push({ id: m.id, name: m.name, kind: m.kind, weight: w, trades: mine.length, net: r2(net), winRate: mine.length ? r2((wins / mine.length) * 100) : 0,
      maxDrawdown: r2(maxDrawdown([...byDay.entries()].sort().map((e) => e[1]))), capital: r2(cap), idx });
  });
  const cap = Number.isFinite(capital) && capital > 0 ? capital : capSum;
  const txns = rowsToTxns(all.map((r) => ({ ...r, legs: r.legs || [] }))).map((t, i) => ({ ...t, id: i + 1 }));
  // keep the strategy tag on rebuilt rows (rowsToTxns drops unknown fields)
  const res = buildResult(txns, { capital: cap, from: typeof from === 'number' ? from : undefined, to: typeof to === 'number' ? to : undefined, underlying: 'Portfolio' });
  const tagByKey = new Map(all.map((r) => [r.entryTs + '|' + r.exitTs + '|' + r.pnl.toFixed(4), r.strategy]));
  res.transactions = res.transactions.map((r) => ({ ...r, strategy: tagByKey.get(r.entryTs + '|' + r.exitTs + '|' + r.pnl.toFixed(4)) || '' }));

  const dates = [...dayMap.keys()].sort();
  const series = per.map((p, i) => { let c = 0; return { id: p.id, name: p.name, values: dates.map((d) => (c += perDay[i].get(d) || 0, r2(c))) }; });
  let cc = 0, pk = 0; const comb = [], dd = [];
  for (const d of dates) { cc += perDay.reduce((a, m) => a + (m.get(d) || 0), 0); pk = Math.max(pk, cc); comb.push(r2(cc)); dd.push(r2(cc - pk)); }

  // correlation of daily P&L (days a strategy did not trade count as 0)
  const vec = perDay.map((m) => dates.map((d) => m.get(d) || 0));
  const matrix = vec.map((a) => vec.map((b) => pearson(a, b)));
  // contribution and diversification
  const net = res.summary.net, sumDD = per.reduce((a, p) => a + p.maxDrawdown, 0);
  per.forEach((p) => { p.contribPct = net ? r2((p.net / net) * 100) : 0; });
  const diversification = { sumIndividualDrawdown: r2(sumDD), combinedDrawdown: res.summary.maxDrawdown, reducedPct: sumDD > 0 ? r2((1 - res.summary.maxDrawdown / sumDD) * 100) : 0 };
  const dayPnl = dates.map((d) => perDay.reduce((a, m) => a + (m.get(d) || 0), 0));
  const profitDays = dayPnl.filter((x) => x > 0).length;
  return {
    summary: { ...res.summary, members: per.length, profitDaysPct: dates.length ? r2((profitDays / dates.length) * 100) : 0, calmar: res.summary.maxDrawdown ? r2(res.summary.net / res.summary.maxDrawdown) : null },
    curve: res.curve, dailyPnl: res.dailyPnl, months: res.breakdown.months, years: res.breakdown.years, transactions: res.transactions,
    members: per, daily: { dates, series, combined: comb, drawdown: dd }, correlation: { ids: per.map((p) => p.id), names: per.map((p) => p.name), matrix }, diversification,
  };
}
