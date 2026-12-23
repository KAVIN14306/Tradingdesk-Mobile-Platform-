// Expiry calendar built from the rules in config.js.
import { EXPIRY_RULES, HOLIDAYS, INDICES } from '../config.js';

const holidaySet = new Set(HOLIDAYS);
export const ymd = (d) => d.toISOString().slice(0, 10);
const utc = (s) => new Date(s + 'T00:00:00Z');
export function isTradingDay(s) { const d = utc(s).getUTCDay(); return d !== 0 && d !== 6 && !holidaySet.has(s); }
function addDays(s, n) { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return ymd(d); }
function ruleFor(key, dateStr) {
  const rules = EXPIRY_RULES[key] || EXPIRY_RULES.STOCK;
  let r = rules[0];
  for (const x of rules) if (x.from <= dateStr) r = x;
  return r;
}
function lastDow(year, month, dow) {
  const d = new Date(Date.UTC(year, month + 1, 0));
  while (d.getUTCDay() !== dow) d.setUTCDate(d.getUTCDate() - 1);
  return ymd(d);
}
// If the nominal expiry is a holiday the exchange moves it to the previous trading day.
function adjust(s, isTrading = isTradingDay) { while (!isTrading(s)) s = addDays(s, -1); return s; }

// Weekly expiry on/after dateStr for the underlying (monthly-only underlyings return the monthly expiry).
function nominalWeekly(key, dateStr, isTrading) {
  const r = ruleFor(key, dateStr);
  if (r.kind === 'monthly') return monthlyOnOrAfter(key, dateStr, 0, isTrading);
  let d = dateStr;
  for (let i = 0; i < 40; i++) {
    const cand = utc(d);
    const diff = (r.dow - cand.getUTCDay() + 7) % 7;
    const e = adjust(addDays(d, diff), isTrading);
    if (e >= dateStr) return e;
    d = addDays(d, 1);
  }
  return dateStr;
}
function monthlyOnOrAfter(key, dateStr, skip = 0, isTrading) {
  let y = Number(dateStr.slice(0, 4)), m = Number(dateStr.slice(5, 7)) - 1, found = 0;
  for (let i = 0; i < 40; i++) {
    const r = ruleFor(key, dateStr);
    const e = adjust(lastDow(y, m, r.dow), isTrading);
    if (e >= dateStr) { if (found === skip) return e; found++; }
    m++; if (m > 11) { m = 0; y++; }
  }
  return dateStr;
}
const keyOf = (u) => (EXPIRY_RULES[u] ? u : 'STOCK');

// kind: CURRENT_WEEK | NEXT_WEEK | CURRENT_MONTH | NEXT_MONTH
export function expiryFor(underlying, dateStr, kind = 'CURRENT_WEEK', isTrading = isTradingDay) {
  const key = keyOf(underlying);
  const r = ruleFor(key, dateStr);
  if (kind === 'CURRENT_MONTH') return monthlyOnOrAfter(key, dateStr, 0, isTrading);
  if (kind === 'NEXT_MONTH') return monthlyOnOrAfter(key, dateStr, 1, isTrading);
  if (r.kind === 'monthly') return monthlyOnOrAfter(key, dateStr, kind === 'NEXT_WEEK' ? 1 : 0, isTrading);
  const first = nominalWeekly(key, dateStr, isTrading);
  if (kind === 'NEXT_WEEK') return nominalWeekly(key, addDays(first, 1), isTrading);
  return first;
}
// Upcoming expiries list (weekly + monthly merged) for the option chain selector.
export function upcomingExpiries(underlying, dateStr, count = 8) {
  const key = keyOf(underlying), out = [];
  let cursor = dateStr;
  const r = ruleFor(key, dateStr);
  if (r.kind === 'weekly') {
    for (let i = 0; i < count; i++) { const e = nominalWeekly(key, cursor); out.push(e); cursor = addDays(e, 1); }
  }
  // append next few monthlies not already present
  for (let i = 0; i < 4; i++) { const e = monthlyOnOrAfter(key, dateStr, i, isTradingDay); if (!out.includes(e)) out.push(e); }
  return out.sort().slice(0, count + 3);
}
export const lotSize = (underlying) => INDICES[underlying]?.lot ?? 1;
// expiry timestamp (epoch sec) = 15:30 IST on expiry date
export const expiryTs = (expiryDate) => Date.parse(expiryDate + 'T15:30:00+05:30') / 1000;
export const YEAR_SEC = 365 * 24 * 3600;
export function yearsTo(expiryDate, ts) { return Math.max(0, (expiryTs(expiryDate) - ts) / YEAR_SEC); }
export function fmtExpiry(s) {
  const d = utc(s); const m = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][d.getUTCMonth()];
  return `${String(d.getUTCDate()).padStart(2, '0')}${m}${String(d.getUTCFullYear()).slice(2)}`;
}
export function parseAngelExpiry(s) { // '28NOV2024' -> '2024-11-28'
  const m = /^(\d{2})([A-Z]{3})(\d{4})$/.exec(s || ''); if (!m) return null;
  const mi = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'].indexOf(m[2]);
  return `${m[3]}-${String(mi + 1).padStart(2, '0')}-${m[1]}`;
}
