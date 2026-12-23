import { isoDate } from './fmt.js';
const rid = () => Math.random().toString(36).slice(2, 8);
export const newLeg = (o = {}) => ({ id: rid(), action: 'SELL', segment: 'OPTION', optType: 'CE', expiry: 'CURRENT_WEEK', strike: { type: 'ATM', steps: 1, value: 100 }, lots: 1, sl: { type: 'PCT', value: '' }, tp: { type: 'PCT', value: '' }, trail: { trigger: '', step: '' }, reentry: { on: 'NONE', count: 1 }, ...o });
// Case names are "Case 1", "Case 2"... Adding fills the lowest free number and keeps the tabs in number order.
const caseNo = (c) => { const m = /^Case (\d+)$/.exec(c?.name || ''); return m ? Number(m[1]) : null; };
export function addCaseTo(cases) {
  const used = new Set(cases.map(caseNo).filter((x) => x != null)); let n = 1; while (used.has(n)) n++;
  const fresh = newCase(n); let at = cases.findIndex((c) => caseNo(c) != null && caseNo(c) > n); if (at < 0) at = cases.length;
  return { cases: [...cases.slice(0, at), fresh, ...cases.slice(at)], index: at };
}
export const newCase = (n = 1) => ({ name: `Case ${n}`, entry: { logic: 'AND', conditions: [] }, exit: { logic: 'AND', conditions: [] }, legs: [newLeg({ action: 'BUY' })], moveSlToCost: false });
export function newDef() {
  const to = new Date(), from = new Date(); from.setMonth(from.getMonth() - 4);
  return { underlying: 'NIFTY', interval: 5, range: { from: isoDate(from), to: isoDate(to) }, indicators: [], cases: [newCase(1)], features: { trailingSL: false, reEntry: false, reExecute: false }, reExecute: { count: 1 }, targets: { txn: { sl: { unit: 'PCT', value: '' }, tp: { unit: 'PCT', value: '' } }, daily: { sl: { value: '' }, tp: { value: '' } } }, trade: { type: 'INTRADAY', from: '09:20', to: '15:14', maxTransactionsPerDay: 1, exitDaysBeforeExpiry: 0 }, iv: { mode: 'VIX', value: 14, skew: 0.8 }, capital: 500000, slippagePct: 0, capitalLimit: false, minuteChecks: true, costs: { enabled: true } };
}
// Make any saved strategy safe to open in the form: the server stores a trimmed copy (empty fields are dropped, legs have no id), so fill every field the form reads.
export function hydrateDef(src) {
  const base = newDef(), d = src || {}, t = d.targets || {};
  const leg = (l) => { const n = newLeg(); return { ...n, ...l, id: rid(), strike: { ...n.strike, ...(l.strike || {}) }, sl: l.sl ? { ...n.sl, ...l.sl } : n.sl, tp: l.tp ? { ...n.tp, ...l.tp } : n.tp, trail: l.trail ? { ...n.trail, ...l.trail } : n.trail, reentry: { ...n.reentry, ...(l.reentry || {}) } }; };
  const kase = (c, i) => ({ ...newCase(i + 1), ...c, entry: c.entry || { logic: 'AND', conditions: [] }, exit: c.exit || { logic: 'AND', conditions: [] }, legs: (c.legs?.length ? c.legs : [newLeg({ action: 'BUY' })]).map(leg), moveSlToCost: !!c.moveSlToCost });
  return {
    ...base, ...d, range: d.range || base.range, indicators: d.indicators || [], cases: (d.cases?.length ? d.cases : [newCase(1)]).map(kase),
    features: { ...base.features, ...(d.features || {}) }, reExecute: { ...base.reExecute, ...(d.reExecute || {}) },
    targets: { txn: { sl: { ...base.targets.txn.sl, ...(t.txn?.sl || {}) }, tp: { ...base.targets.txn.tp, ...(t.txn?.tp || {}) } }, daily: { sl: { ...base.targets.daily.sl, ...(t.daily?.sl || {}) }, tp: { ...base.targets.daily.tp, ...(t.daily?.tp || {}) } } },
    trade: { ...base.trade, ...(d.trade || {}) }, iv: { ...base.iv, ...(d.iv || {}) }, costs: { ...base.costs, ...(d.costs || {}) },
  };
}
// one-click leg sets for the backtest builder. s = strike distance in steps
const o = (action, optType, type, steps = 0) => newLeg({ action, optType, strike: { type, steps } });
export const LEG_TEMPLATES = [
  { id: 'buy_ce', name: 'Buy call', note: 'Bullish', legs: () => [o('BUY', 'CE', 'ATM')] },
  { id: 'buy_pe', name: 'Buy put', note: 'Bearish', legs: () => [o('BUY', 'PE', 'ATM')] },
  { id: 'short_straddle', name: 'Short straddle', note: 'Sideways, sells premium', legs: () => [o('SELL', 'CE', 'ATM'), o('SELL', 'PE', 'ATM')] },
  { id: 'long_straddle', name: 'Long straddle', note: 'Big move either way', legs: () => [o('BUY', 'CE', 'ATM'), o('BUY', 'PE', 'ATM')] },
  { id: 'short_strangle', name: 'Short strangle', note: 'Sideways, wider range', legs: (s = 2) => [o('SELL', 'CE', 'OTM', s), o('SELL', 'PE', 'OTM', s)] },
  { id: 'long_strangle', name: 'Long strangle', note: 'Big move, cheaper', legs: (s = 2) => [o('BUY', 'CE', 'OTM', s), o('BUY', 'PE', 'OTM', s)] },
  { id: 'iron_condor', name: 'Iron condor', note: 'Sideways, defined risk', legs: (s = 2) => [o('SELL', 'CE', 'OTM', s), o('SELL', 'PE', 'OTM', s), o('BUY', 'CE', 'OTM', s + 2), o('BUY', 'PE', 'OTM', s + 2)] },
  { id: 'iron_fly', name: 'Iron butterfly', note: 'Pinned near spot', legs: (s = 2) => [o('SELL', 'CE', 'ATM'), o('SELL', 'PE', 'ATM'), o('BUY', 'CE', 'OTM', s), o('BUY', 'PE', 'OTM', s)] },
  { id: 'bull_call', name: 'Bull call spread', note: 'Mildly bullish', legs: (s = 2) => [o('BUY', 'CE', 'ATM'), o('SELL', 'CE', 'OTM', s)] },
  { id: 'bear_put', name: 'Bear put spread', note: 'Mildly bearish', legs: (s = 2) => [o('BUY', 'PE', 'ATM'), o('SELL', 'PE', 'OTM', s)] },
  { id: 'bull_put', name: 'Bull put spread', note: 'Credit, bullish', legs: (s = 2) => [o('SELL', 'PE', 'ATM'), o('BUY', 'PE', 'OTM', s)] },
  { id: 'bear_call', name: 'Bear call spread', note: 'Credit, bearish', legs: (s = 2) => [o('SELL', 'CE', 'ATM'), o('BUY', 'CE', 'OTM', s)] },
];
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? undefined : Number(v));
// Prepare for the server: strip empty strings and ui-only fields
export function cleanDef(d) {
  const leg = (l) => ({ ...l, id: undefined, lots: num(l.lots) || 1, sl: num(l.sl?.value) ? { type: l.sl.type, value: num(l.sl.value), ...(l.sl.type === 'ATR' || l.sl.type === 'ATRP' ? { period: num(l.sl.period) || 14, tf: num(l.sl.tf) || 5 } : {}) } : undefined, trailInd: l.trailInd?.type ? { type: l.trailInd.type, period: num(l.trailInd.period) || (l.trailInd.type === 'CHANDELIER' ? 22 : 10), mult: num(l.trailInd.mult) || 3, tf: num(l.trailInd.tf) || 5 } : undefined, tp: num(l.tp?.value) ? { type: l.tp.type, value: num(l.tp.value) } : undefined, trail: num(l.trail?.trigger) ? { trigger: num(l.trail.trigger), step: num(l.trail.step), unit: ['PTS', 'UPCT', 'UPTS'].includes(l.trail.unit) ? l.trail.unit : 'PCT' } : undefined, strike: { ...l.strike, steps: num(l.strike?.steps), value: num(l.strike?.value) } });
  return { ...d, cases: d.cases.map((c) => ({ ...c, legs: c.legs.map(leg) })), targets: { txn: { sl: num(d.targets.txn.sl.value) ? { unit: d.targets.txn.sl.unit, value: num(d.targets.txn.sl.value) } : undefined, tp: num(d.targets.txn.tp.value) ? { unit: d.targets.txn.tp.unit, value: num(d.targets.txn.tp.value) } : undefined }, daily: { sl: num(d.targets.daily.sl.value) ? { value: num(d.targets.daily.sl.value) } : undefined, tp: num(d.targets.daily.tp.value) ? { value: num(d.targets.daily.tp.value) } : undefined } }, trade: { ...d.trade, maxTransactionsPerDay: num(d.trade.maxTransactionsPerDay) || 1, exitDaysBeforeExpiry: num(d.trade.exitDaysBeforeExpiry) || 0 }, capital: num(d.capital) || 500000, slippagePct: num(d.slippagePct) || 0 };
}
