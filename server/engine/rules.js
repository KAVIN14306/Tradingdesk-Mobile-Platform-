// Rule engine: compiles Quantman-style condition groups into fast (i) => boolean closures.
//
// group    = { logic: 'AND'|'OR', not?: boolean, conditions: [condition | group] }
// condition= { left: operand, op: 'gt'|'lt'|'gte'|'lte'|'eq'|'neq'|'crosses_above'|'crosses_below', right: operand }
// operand  = { type:'indicator', id, output, ago? } | { type:'price', field, ago? } | { type:'number', value }
//          | { type:'clock' }  (minute of day of the signal)  | { type:'time', value:'09:30' }  | { type:'weekday' } (1=Mon..5=Fri)
//          | { type:'oi' } open interest of the near-month future | { type:'future' } its last price | { type:'equity' } underlying spot price
//          | { type:'date' } the candle's date (yyyymmdd) | { type:'dateval', value:'2026-12-31' } a fixed date | { type:'dte', expiry:'WEEK'|'MONTH' } days to expiry
//   any operand may carry { mult, add } -> value * mult + add
import { minuteOfDay } from '../lib/indicators.js';

export const OPS = {
  gt: 'is above', lt: 'is below', gte: 'is above or equal to', lte: 'is below or equal to', eq: 'equals', neq: 'is not equal to',
  crosses_above: 'crosses above', crosses_below: 'crosses below',
};
const PRICE_FIELDS = ['open', 'high', 'low', 'close', 'volume', 'hl2', 'hlc3', 'ohlc4'];

export function isEmptyGroup(g) { return !g || !Array.isArray(g.conditions) || g.conditions.length === 0; }

function priceOf(k, f) {
  switch (f) {
    case 'open': return k.o; case 'high': return k.h; case 'low': return k.l; case 'volume': return k.v;
    case 'hl2': return (k.h + k.l) / 2; case 'hlc3': return (k.h + k.l + k.c) / 3; case 'ohlc4': return (k.o + k.h + k.l + k.c) / 4;
    default: return k.c;
  }
}
const dateNum = (t) => { const d = new Date((t + 19800) * 1000); return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate(); };
const toMin = (s) => { const [h, m] = String(s).split(':').map(Number); return h * 60 + (m || 0); };

// ctx = { candles, ind, intervalMin } - mutated by the caller (live runner swaps arrays in place)
function compileOperand(o, ctx) {
  if (!o) throw new Error('Condition is missing a value on one side');
  const ago = Math.max(0, Number(o.ago) || 0), mult = o.mult == null || o.mult === '' ? 1 : Number(o.mult), add = Number(o.add) || 0;
  const wrap = (f) => (mult === 1 && add === 0 ? f : (i) => f(i) * mult + add);
  switch (o.type) {
    case 'number': { const v = Number(o.value); if (!Number.isFinite(v)) throw new Error('A number value is empty'); return wrap(() => v); }
    case 'price': { if (!PRICE_FIELDS.includes(o.field)) throw new Error(`Unknown price field "${o.field}"`); return wrap((i) => (i - ago >= 0 ? priceOf(ctx.candles[i - ago], o.field) : NaN)); }
    case 'indicator': {
      if (!o.id) throw new Error('Pick an indicator for the condition');
      return wrap((i) => { const s = ctx.ind[o.id]?.[o.output || 'value']; return s && i - ago >= 0 ? s[i - ago] : NaN; });
    }
    case 'clock': return wrap((i) => minuteOfDay(ctx.candles[i].t) + ctx.intervalMin);
    case 'time': { const v = toMin(o.value); return wrap(() => v); }
    case 'oi': return wrap((i) => (i - ago >= 0 && ctx.extra?.oi ? ctx.extra.oi[i - ago] : NaN));
    case 'future': return wrap((i) => (i - ago >= 0 && ctx.extra?.future ? ctx.extra.future[i - ago] : NaN));
    case 'volume': return wrap((i) => (i - ago >= 0 ? ctx.candles[i - ago].v : NaN));
    case 'equity': return wrap((i) => (i - ago >= 0 ? ctx.candles[i - ago].c : NaN));
    case 'date': return wrap((i) => dateNum(ctx.candles[i].t));
    case 'dateval': { const v = Number(String(o.value || '').replace(/-/g, '')); if (!Number.isFinite(v) || v < 19000101) throw new Error('Pick a date for the date condition'); return wrap(() => v); }
    case 'dte': return wrap((i) => (ctx.dte ? ctx.dte(ctx.candles[i].t, o.expiry === 'MONTH' ? 'CURRENT_MONTH' : 'CURRENT_WEEK') : NaN));
    case 'weekday': return wrap((i) => { const d = new Date((ctx.candles[i].t + 19800) * 1000).getUTCDay(); return d; });
    default: throw new Error(`Unknown operand type "${o.type}"`);
  }
}
// Optional momentum check on the left value: it must have risen (or fallen) on each of the last N candles, ending at the current one.
// N is entered by the user; N = 5 means l(i) > l(i-1) > ... > l(i-5), i.e. five increases in a row.
function trendOf(c) {
  const t = c.trend; if (!t || !t.dir) return null;
  const dir = String(t.dir).toUpperCase(), bars = Number(t.bars);
  if (dir !== 'UP' && dir !== 'DOWN') throw new Error(`Trend direction must be UP or DOWN, got "${t.dir}"`);
  if (!Number.isInteger(bars) || bars < 1 || bars > 50) throw new Error('Trend candles must be a whole number from 1 to 50.');
  return { up: dir === 'UP', bars };
}
function compileCondition(c, ctx) {
  const l = compileOperand(c.left, ctx), base = compileBase(c, l, compileOperand(c.right, ctx)), tr = trendOf(c);
  if (!tr) return base;
  return (i) => {
    if (i < tr.bars || !base(i)) return false;
    for (let k = 0; k < tr.bars; k++) { const a = l(i - k), b = l(i - k - 1); if (!(tr.up ? a > b : a < b)) return false; }
    return true;
  };
}
function compileBase(c, l, r) {
  switch (c.op) {
    case 'gt': return (i) => { const a = l(i), b = r(i); return a > b; };
    case 'lt': return (i) => { const a = l(i), b = r(i); return a < b; };
    case 'gte': return (i) => { const a = l(i), b = r(i); return a >= b; };
    case 'lte': return (i) => { const a = l(i), b = r(i); return a <= b; };
    case 'eq': return (i) => { const a = l(i), b = r(i); return Math.abs(a - b) < 1e-9; };
    case 'neq': return (i) => { const a = l(i), b = r(i); return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) >= 1e-9; };
    case 'crosses_above': return (i) => { if (i < 1) return false; const a0 = l(i - 1), b0 = r(i - 1), a1 = l(i), b1 = r(i); return a0 <= b0 && a1 > b1; };
    case 'crosses_below': return (i) => { if (i < 1) return false; const a0 = l(i - 1), b0 = r(i - 1), a1 = l(i), b1 = r(i); return a0 >= b0 && a1 < b1; };
    default: throw new Error(`Unknown operator "${c.op}"`);
  }
}
export function compileRules(group, ctx) {
  if (isEmptyGroup(group)) return null;
  const fs = group.conditions.map((c) => (c.conditions ? compileRules(c, ctx) : compileCondition(c, ctx))).filter(Boolean);
  if (!fs.length) return null;
  const and = (group.logic || 'AND').toUpperCase() !== 'OR';
  const f = and ? (i) => { for (let k = 0; k < fs.length; k++) if (!fs[k](i)) return false; return true; } : (i) => { for (let k = 0; k < fs.length; k++) if (fs[k](i)) return true; return false; };
  return group.not ? (i) => !f(i) : f;
}

const OPERAND_TEXT = (o, defs) => {
  if (!o) return '?';
  const m = (s) => (o.mult && Number(o.mult) !== 1 ? `${s} x ${o.mult}` : s) + (o.add ? ` ${o.add > 0 ? '+' : '-'} ${Math.abs(o.add)}` : '');
  if (o.type === 'number') return m(String(o.value));
  if (o.type === 'price') return m(`${o.field}${o.ago ? `[${o.ago}]` : ''}`);
  if (o.type === 'indicator') { const d = defs?.find((x) => x.id === o.id); return m(`${d?.name || o.id}${o.output && o.output !== 'value' ? '.' + o.output : ''}${o.ago ? `[${o.ago}]` : ''}`); }
  if (o.type === 'clock') return 'time now';
  if (o.type === 'time') return m(o.value);
  if (o.type === 'weekday') return 'weekday';
  if (o.type === 'oi') return m(`open interest${o.ago ? `[${o.ago}]` : ''}`);
  if (o.type === 'future') return m(`future price${o.ago ? `[${o.ago}]` : ''}`);
  if (o.type === 'equity') return m(`spot price${o.ago ? `[${o.ago}]` : ''}`);
  if (o.type === 'volume') return m(`volume${o.ago ? `[${o.ago}]` : ''}`);
  if (o.type === 'date') return 'date';
  if (o.type === 'dateval') return String(o.value);
  if (o.type === 'dte') return `days to ${o.expiry === 'MONTH' ? 'monthly' : 'weekly'} expiry`;
  return '?';
};
// Human readable summary of a rule group (used in results headers)
export function describeRules(g, defs) {
  if (isEmptyGroup(g)) return 'Empty';
  const parts = g.conditions.map((c) => (c.conditions ? `(${describeRules(c, defs)})` : `${OPERAND_TEXT(c.left, defs)} ${OPS[c.op] || c.op} ${OPERAND_TEXT(c.right, defs)}${c.trend?.dir ? ` and ${OPERAND_TEXT(c.left, defs)} ${String(c.trend.dir).toUpperCase() === 'DOWN' ? 'falling' : 'rising'} for the last ${c.trend.bars} candles` : ''}`));
  return (g.not ? 'NOT ' : '') + parts.join(` ${g.logic || 'AND'} `);
}
