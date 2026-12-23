// Built-in variables and (non-ta) functions for the Pine interpreter.
import { TA_DEFS, istParts, dayKey, daysFromCivil, IST_OFFSET } from './ta.js';

export class PArr { constructor(a = []) { this.a = a; } }
export class PMat { constructor(r = []) { this.r = r; } }
export class PObj { constructor(t) { this.t = t; this.f = Object.create(null); } }      // user-defined type instance
export class GRef { constructor(k, id) { this.k = k; this.id = id; } }                 // handle of a label / line / box / table
export class CPoint { constructor(time, index, price) { this.time = time; this.index = index; this.price = price; } } // chart.point

export const FUNCS = {};
export const VARS = {};

// merge ta defs (stateful)
for (const [k, d] of Object.entries(TA_DEFS)) FUNCS[k] = { ...d, s: true };

const def = (path, p, f, opts = {}) => { FUNCS[path] = { p, f, ...opts }; };
const defv = (path, f) => { FUNCS[path] = { v: true, f }; };
const vr = (name, f) => { VARS[name] = f; };
const isNa = (x) => x === undefined || x === null || x !== x;

// ---------------------------------------------------------------- series variables
vr('open', (rt) => rt.D.o[rt.D.i]);
vr('high', (rt) => rt.D.h[rt.D.i]);
vr('low', (rt) => rt.D.l[rt.D.i]);
vr('close', (rt) => rt.D.c[rt.D.i]);
vr('volume', (rt) => rt.D.v[rt.D.i]);
vr('hl2', (rt) => rt.D.hl2[rt.D.i]);
vr('hlc3', (rt) => rt.D.hlc3[rt.D.i]);
vr('ohlc4', (rt) => rt.D.ohlc4[rt.D.i]);
vr('hlcc4', (rt) => rt.D.hlcc4[rt.D.i]);
vr('time', (rt) => rt.D.tms[rt.D.i]);
vr('time_close', (rt) => rt.D.tms[rt.D.i] + rt.tfSec * 1000);
vr('time_tradingday', (rt) => Math.floor((rt.D.t[rt.D.i] + IST_OFFSET) / 86400) * 86400000 - IST_OFFSET * 1000);
vr('timenow', () => Date.now());
vr('bar_index', (rt) => rt.D.i);
vr('last_bar_index', (rt) => rt.D.n - 1);
vr('last_bar_time', (rt) => rt.D.tms[rt.D.n - 1]);
vr('na', () => NaN);
vr('hour', (rt) => istParts(rt.D.t[rt.D.i]).hour);
vr('minute', (rt) => istParts(rt.D.t[rt.D.i]).minute);
vr('second', (rt) => istParts(rt.D.t[rt.D.i]).second);
vr('dayofweek', (rt) => istParts(rt.D.t[rt.D.i]).dow);
vr('dayofmonth', (rt) => istParts(rt.D.t[rt.D.i]).day);
vr('month', (rt) => istParts(rt.D.t[rt.D.i]).month);
vr('year', (rt) => istParts(rt.D.t[rt.D.i]).year);
vr('weekofyear', (rt) => {
  const p = istParts(rt.D.t[rt.D.i]);
  const jan1 = daysFromCivil(p.year, 1, 1);
  return Math.floor((p.days - jan1) / 7) + 1;
});
['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].forEach((d, k) => {
  vr(`dayofweek.${d}`, () => k + 1);
});
vr('barstate.isfirst', (rt) => rt.D.i === 0);
vr('barstate.islast', (rt) => rt.D.i === rt.D.n - 1);
vr('barstate.isconfirmed', () => true);
vr('barstate.isrealtime', () => false);
vr('barstate.ishistory', () => true);
vr('barstate.isnew', () => true);
vr('barstate.islastconfirmedhistory', (rt) => rt.D.i === rt.D.n - 1);
vr('session.isfirstbar', (rt) => rt.D.i === 0 || dayKey(rt.D.t[rt.D.i]) !== dayKey(rt.D.t[rt.D.i - 1]));
vr('session.isfirstbar_regular', (rt) => VARS['session.isfirstbar'](rt));
vr('session.islastbar', (rt) => rt.D.i === rt.D.n - 1 || dayKey(rt.D.t[rt.D.i]) !== dayKey(rt.D.t[rt.D.i + 1]));
vr('session.islastbar_regular', (rt) => VARS['session.islastbar'](rt));
vr('session.ismarket', () => true);
vr('session.regular', () => 'regular');
vr('syminfo.tickerid', (rt) => rt.symbol);
vr('syminfo.ticker', (rt) => String(rt.symbol).replace(/^.*:/, ''));
vr('syminfo.root', (rt) => String(rt.symbol).replace(/^.*:/, ''));
vr('syminfo.prefix', (rt) => (String(rt.symbol).includes(':') ? String(rt.symbol).split(':')[0] : 'NSE'));
vr('syminfo.mintick', (rt) => rt.S.cfg.mintick);
vr('syminfo.pointvalue', () => 1);
vr('syminfo.currency', () => 'INR');
vr('syminfo.basecurrency', () => NaN);
vr('syminfo.timezone', () => 'Asia/Kolkata');
vr('syminfo.type', () => 'index');
vr('syminfo.session', () => 'regular');
vr('syminfo.description', (rt) => rt.symbol);
vr('timeframe.period', (rt) => rt.tfPeriod);
vr('timeframe.multiplier', (rt) => rt.tfMult);
vr('timeframe.isintraday', (rt) => rt.tfSec < 86400);
vr('timeframe.isminutes', (rt) => rt.tfSec < 86400 && rt.tfSec % 60 === 0);
vr('timeframe.isseconds', (rt) => rt.tfSec < 60);
vr('timeframe.isdaily', (rt) => rt.tfSec === 86400);
vr('timeframe.isweekly', (rt) => rt.tfSec === 7 * 86400);
vr('timeframe.ismonthly', (rt) => rt.tfSec >= 28 * 86400);
vr('timeframe.isdwm', (rt) => rt.tfSec >= 86400);
// math constants
vr('math.pi', () => Math.PI);
vr('math.e', () => Math.E);
vr('math.phi', () => (1 + Math.sqrt(5)) / 2);
vr('math.rphi', () => (Math.sqrt(5) - 1) / 2);
// strategy series
vr('strategy.position_size', (rt) => rt.S.positionSize());
vr('strategy.position_avg_price', (rt) => rt.S.avgPrice());
vr('strategy.equity', (rt) => rt.S.equity(rt.D.c[rt.D.i]));
vr('strategy.netprofit', (rt) => rt.S.netProfit);
vr('strategy.openprofit', (rt) => rt.S.openProfit(rt.D.c[rt.D.i]));
vr('strategy.initial_capital', (rt) => rt.S.cfg.initialCapital);
vr('strategy.opentrades', (rt) => rt.S.open.length);
vr('strategy.closedtrades', (rt) => rt.S.trades.length);
vr('strategy.wintrades', (rt) => rt.S.wins);
vr('strategy.losstrades', (rt) => rt.S.losses);
vr('strategy.grossprofit', (rt) => rt.S.grossProfit);
vr('strategy.grossloss', (rt) => rt.S.grossLoss);
vr('strategy.max_drawdown', (rt) => rt.S.maxDD);
vr('strategy.account_currency', () => 'INR');
vr('strategy.margin_liquidation_price', () => NaN);

// colors
export const COLORS = {
  aqua: '#00BCD4', black: '#363A45', blue: '#2962FF', fuchsia: '#E040FB', gray: '#787B86', green: '#4CAF50',
  lime: '#00E676', maroon: '#880E4F', navy: '#311B92', olive: '#808000', orange: '#FF9800', purple: '#9C27B0',
  red: '#F23645', silver: '#B2B5BE', teal: '#00897B', white: '#FFFFFF', yellow: '#FDD835',
};
for (const [k, c] of Object.entries(COLORS)) vr(`color.${k}`, () => c);

function parseColor(c) {
  if (typeof c !== 'string') return null;
  let m = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})?$/.exec(c);
  if (m) return { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16), a: m[4] ? parseInt(m[4], 16) / 255 : 1 };
  m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(c);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  return null;
}
const rgba = (r, g, b, transp) => `rgba(${r | 0}, ${g | 0}, ${b | 0}, ${(1 - (isNa(transp) ? 0 : transp) / 100).toFixed(2)})`;
def('color.new', ['color', 'transp'], (a) => { const c = parseColor(a[0]); return c ? rgba(c.r, c.g, c.b, a[1]) : a[0]; });
def('color.rgb', ['red', 'green', 'blue', 'transp'], (a) => rgba(a[0], a[1], a[2], a[3]));
def('color.from_gradient', ['value', 'bottom_value', 'top_value', 'bottom_color', 'top_color'], (a) => {
  const t = a[2] === a[1] ? 0 : Math.min(1, Math.max(0, (a[0] - a[1]) / (a[2] - a[1])));
  const c1 = parseColor(a[3]), c2 = parseColor(a[4]);
  if (!c1 || !c2) return a[3];
  return rgba(c1.r + (c2.r - c1.r) * t, c1.g + (c2.g - c1.g) * t, c1.b + (c2.b - c1.b) * t, 0);
});
def('color.r', ['color'], (a) => { const c = parseColor(a[0]); return c ? c.r : NaN; });
def('color.g', ['color'], (a) => { const c = parseColor(a[0]); return c ? c.g : NaN; });
def('color.b', ['color'], (a) => { const c = parseColor(a[0]); return c ? c.b : NaN; });
def('color.t', ['color'], (a) => { const c = parseColor(a[0]); return c ? (1 - c.a) * 100 : NaN; });

// ---------------------------------------------------------------- core helpers
def('na', ['x'], (a) => isNa(a[0]));
def('nz', ['source', 'replacement'], (a) => (isNa(a[0]) ? (a[1] === undefined ? 0 : a[1]) : a[0]));
def('int', ['x'], (a) => (isNa(a[0]) ? NaN : Math.trunc(a[0])));
def('float', ['x'], (a) => (a[0] === undefined ? NaN : a[0]));
def('bool', ['x'], (a) => !!a[0]);
def('string', ['x'], (a) => tostr(a[0]));
def('color', ['x'], (a) => a[0]);
def('iff', ['cond', 'a', 'b'], (a) => (a[0] ? a[1] : a[2]));

// ---------------------------------------------------------------- math
const rnd = (x, p) => {
  if (isNa(x)) return NaN;
  const m = Math.pow(10, p || 0);
  return (Math.sign(x) * Math.round(Math.abs(x) * m)) / m;
};
defv('math.max', (a) => Math.max(...a));
defv('math.min', (a) => Math.min(...a));
defv('math.avg', (a) => a.reduce((s, x) => s + x, 0) / a.length);
def('math.abs', ['x'], (a) => Math.abs(a[0]));
def('math.round', ['x', 'precision'], (a) => rnd(a[0], a[1]));
def('math.floor', ['x'], (a) => Math.floor(a[0]));
def('math.ceil', ['x'], (a) => Math.ceil(a[0]));
def('math.sqrt', ['x'], (a) => Math.sqrt(a[0]));
def('math.pow', ['base', 'exponent'], (a) => Math.pow(a[0], a[1]));
def('math.log', ['x'], (a) => Math.log(a[0]));
def('math.log10', ['x'], (a) => Math.log10(a[0]));
def('math.exp', ['x'], (a) => Math.exp(a[0]));
def('math.sign', ['x'], (a) => (a[0] > 0 ? 1 : a[0] < 0 ? -1 : a[0] === 0 ? 0 : NaN));
def('math.sin', ['x'], (a) => Math.sin(a[0]));
def('math.cos', ['x'], (a) => Math.cos(a[0]));
def('math.tan', ['x'], (a) => Math.tan(a[0]));
def('math.asin', ['x'], (a) => Math.asin(a[0]));
def('math.acos', ['x'], (a) => Math.acos(a[0]));
def('math.atan', ['x'], (a) => Math.atan(a[0]));
def('math.todegrees', ['x'], (a) => (a[0] * 180) / Math.PI);
def('math.toradians', ['x'], (a) => (a[0] * Math.PI) / 180);
def('math.round_to_mintick', ['x'], (a, st, rt) => Math.round(a[0] / rt.S.cfg.mintick) * rt.S.cfg.mintick);
def('math.random', ['min', 'max', 'seed'], (a, st, rt) => {
  const lo = a[0] === undefined ? 0 : a[0];
  const hi = a[1] === undefined ? 1 : a[1];
  rt.rng = (rt.rng * 1664525 + 1013904223) % 4294967296;
  return lo + (rt.rng / 4294967296) * (hi - lo);
});

// ---------------------------------------------------------------- strings
export function tostr(x, fmt) {
  if (x === undefined || x === null) return '';
  if (typeof x === 'number') {
    if (x !== x) return 'NaN';
    if (typeof fmt === 'string') {
      if (fmt === 'mintick' || fmt === 'format.mintick') return x.toFixed(2);
      if (fmt === 'percent') return `${(x * 100).toFixed(2)}%`;
      const m = /\.(#+|0+)/.exec(fmt);
      if (m) return x.toFixed(m[1].length);
      if (/^[#0]+$/.test(fmt)) return x.toFixed(0);
    }
    return Number.isInteger(x) ? String(x) : String(parseFloat(x.toPrecision(10)));
  }
  return String(x);
}
def('str.tostring', ['value', 'format'], (a) => tostr(a[0], a[1]));
def('str.tonumber', ['string'], (a) => { const v = parseFloat(a[0]); return v; });
def('str.length', ['string'], (a) => String(a[0]).length);
def('str.upper', ['string'], (a) => String(a[0]).toUpperCase());
def('str.lower', ['string'], (a) => String(a[0]).toLowerCase());
def('str.contains', ['source', 'str'], (a) => String(a[0]).includes(String(a[1])));
def('str.startswith', ['source', 'str'], (a) => String(a[0]).startsWith(String(a[1])));
def('str.endswith', ['source', 'str'], (a) => String(a[0]).endsWith(String(a[1])));
def('str.pos', ['source', 'str'], (a) => String(a[0]).indexOf(String(a[1])));
def('str.substring', ['source', 'begin_pos', 'end_pos'], (a) => String(a[0]).substring(a[1], a[2] === undefined ? undefined : a[2]));
def('str.trim', ['source'], (a) => String(a[0]).trim());
def('str.repeat', ['source', 'repeat', 'separator'], (a) => Array(Math.max(0, a[1] | 0)).fill(String(a[0])).join(a[2] === undefined ? '' : a[2]));
def('str.replace', ['source', 'target', 'replacement', 'occurrence'], (a) => String(a[0]).replace(String(a[1]), String(a[2])));
def('str.replace_all', ['source', 'target', 'replacement'], (a) => String(a[0]).split(String(a[1])).join(String(a[2])));
def('str.split', ['string', 'separator'], (a) => new PArr(String(a[0]).split(String(a[1]))));
defv('str.format', (a) => String(a[0]).replace(/\{(\d+)(?:,\s*number\s*(?:,\s*([^}]*))?)?\}/g, (m, k, f) => tostr(a[+k + 1], f)));

// ---------------------------------------------------------------- arrays
const arr = (x) => (x instanceof PArr ? x.a : Array.isArray(x) ? x : []);
for (const t of ['float', 'int', 'bool', 'string', 'color']) {
  def(`array.new_${t}`, ['size', 'initial_value'], (a) => new PArr(Array(Math.max(0, a[0] | 0 || 0)).fill(a[1] === undefined ? (t === 'string' ? '' : t === 'bool' ? false : NaN) : a[1])));
}
def('array.new', ['size', 'initial_value'], (a) => new PArr(Array(Math.max(0, a[0] | 0 || 0)).fill(a[1] === undefined ? NaN : a[1])));
defv('array.from', (a) => new PArr(a.slice()));
def('array.push', ['id', 'value'], (a) => { arr(a[0]).push(a[1]); return NaN; });
def('array.pop', ['id'], (a) => { const r = arr(a[0]).pop(); return r === undefined ? NaN : r; });
def('array.shift', ['id'], (a) => { const r = arr(a[0]).shift(); return r === undefined ? NaN : r; });
def('array.unshift', ['id', 'value'], (a) => { arr(a[0]).unshift(a[1]); return NaN; });
def('array.get', ['id', 'index'], (a) => { const x = arr(a[0]); const i = a[1] < 0 ? x.length + a[1] : a[1]; const r = x[i]; return r === undefined ? NaN : r; });
def('array.set', ['id', 'index', 'value'], (a) => { const x = arr(a[0]); const i = a[1] < 0 ? x.length + a[1] : a[1]; if (i >= 0 && i < x.length) x[i] = a[2]; return NaN; });
def('array.size', ['id'], (a) => arr(a[0]).length);
def('array.clear', ['id'], (a) => { arr(a[0]).length = 0; return NaN; });
def('array.first', ['id'], (a) => { const r = arr(a[0])[0]; return r === undefined ? NaN : r; });
def('array.last', ['id'], (a) => { const x = arr(a[0]); const r = x[x.length - 1]; return r === undefined ? NaN : r; });
def('array.sum', ['id'], (a) => arr(a[0]).reduce((s, x) => s + x, 0));
def('array.avg', ['id'], (a) => { const x = arr(a[0]); return x.length ? x.reduce((s, y) => s + y, 0) / x.length : NaN; });
def('array.min', ['id'], (a) => { const x = arr(a[0]); return x.length ? Math.min(...x) : NaN; });
def('array.max', ['id'], (a) => { const x = arr(a[0]); return x.length ? Math.max(...x) : NaN; });
def('array.includes', ['id', 'value'], (a) => arr(a[0]).includes(a[1]));
def('array.indexof', ['id', 'value'], (a) => arr(a[0]).indexOf(a[1]));
def('array.copy', ['id'], (a) => new PArr(arr(a[0]).slice()));
def('array.remove', ['id', 'index'], (a) => { const r = arr(a[0]).splice(a[1], 1)[0]; return r === undefined ? NaN : r; });
def('array.insert', ['id', 'index', 'value'], (a) => { arr(a[0]).splice(a[1], 0, a[2]); return NaN; });
def('array.reverse', ['id'], (a) => { arr(a[0]).reverse(); return NaN; });
def('array.sort', ['id', 'order'], (a) => { const x = arr(a[0]); x.sort((p, q) => p - q); if (a[1] === 'descending') x.reverse(); return NaN; });
def('array.slice', ['id', 'index_from', 'index_to'], (a) => new PArr(arr(a[0]).slice(a[1], a[2])));
def('array.concat', ['id1', 'id2'], (a) => { arr(a[0]).push(...arr(a[1])); return a[0]; });
def('array.join', ['id', 'separator'], (a) => arr(a[0]).join(a[1] === undefined ? ',' : a[1]));
def('array.stdev', ['id'], (a) => {
  const x = arr(a[0]); if (!x.length) return NaN;
  const m = x.reduce((s, y) => s + y, 0) / x.length;
  return Math.sqrt(x.reduce((s, y) => s + (y - m) * (y - m), 0) / x.length);
});
def('array.median', ['id'], (a) => {
  const x = arr(a[0]).slice().sort((p, q) => p - q); if (!x.length) return NaN;
  const n = x.length;
  return n % 2 ? x[(n - 1) / 2] : (x[n / 2 - 1] + x[n / 2]) / 2;
});

def('ticker.new', ['prefix', 'ticker', 'session', 'adjustment'], (a) => `${a[0]}:${a[1]}`);
def('ticker.standard', ['symbol'], (a) => a[0]);
def('ticker.heikinashi', ['symbol'], (a) => 'HA~' + a[0]);
def('ticker.renko', ['symbol', 'style', 'param'], (a) => a[0]);
def('ticker.modify', ['symbol', 'session', 'adjustment'], (a) => a[0]);

// ---------------------------------------------------------------- time
export function parseSession(s) {
  const m = /^(\d{2})(\d{2})-(\d{2})(\d{2})(?::(\d+))?$/.exec(String(s).trim());
  if (!m) return null;
  return { from: +m[1] * 3600 + +m[2] * 60, to: +m[3] * 3600 + +m[4] * 60, days: m[5] ? new Set(m[5].split('').map(Number)) : null };
}
function inSession(sess, t) {
  const p = istParts(t);
  if (sess.days && !sess.days.has(p.dow)) return false;
  return sess.from <= sess.to ? p.sod >= sess.from && p.sod < sess.to : p.sod >= sess.from || p.sod < sess.to;
}
const htfOpen = (tf, t, mainSec) => { // open time (unix s) of the higher-timeframe bar holding t (NSE sessions start 09:15 IST)
  const ts = t + IST_OFFSET, day = Math.floor(ts / 86400), sod = ts - day * 86400;
  if (tf.kind === 'chart') return t;
  if (tf.kind === 'D') { const n = tf.n || 1, d0 = Math.floor(day / n) * n; return d0 * 86400 + 33300 - IST_OFFSET; }
  if (tf.kind === 'W') { const d0 = day - ((day + 3) % 7); return d0 * 86400 + 33300 - IST_OFFSET; }
  if (tf.kind === 'M') { const p = istParts(t); return (daysFromCivil(p.year, p.month, 1)) * 86400 + 33300 - IST_OFFSET; }
  const sec = Math.max(1, tf.sec); return day * 86400 + 33300 + Math.floor((sod - 33300) / sec) * sec - IST_OFFSET;
};
const htfClose = (tf, t, mainSec) => {
  const o = htfOpen(tf, t, mainSec);
  if (tf.kind === 'chart') return o + mainSec;
  if (tf.kind === 'D') return o + 22500 + ((tf.n || 1) - 1) * 86400; // 15:30 close
  if (tf.kind === 'W') return o + 4 * 86400 + 22500;
  if (tf.kind === 'M') { const p = istParts(t); return daysFromCivil(p.month === 12 ? p.year + 1 : p.year, p.month === 12 ? 1 : p.month + 1, 1) * 86400 + 33300 - IST_OFFSET - 63900; }
  return o + Math.max(1, tf.sec);
};
def('time', ['timeframe', 'session', 'timezone', 'bars_back', 'timeframe_bars_back'], (a, st, rt) => {
  if (a[4] === -1) { const tf = parseTf(a[0] === undefined || a[0] === '' ? '' : a[0]); const t = rt.D.t[rt.D.i]; return (tf.kind === 'chart' ? t + rt.tfSec : htfOpen(tf, htfClose(tf, t, rt.tfSec) + 3600, rt.tfSec)) * 1000; }
  if (a[3] === -1) return (rt.D.t[rt.D.i] + rt.tfSec) * 1000;
  if ((a[1] === undefined || a[1] === null || a[1] === '')) {
    if (a[0] === undefined || a[0] === null || a[0] === '') return rt.D.tms[rt.D.i];
    const tf = parseTf(a[0]); if (tf.kind === 'bad' || tf.kind === 'chart') return rt.D.tms[rt.D.i];
    return htfOpen(tf, rt.D.t[rt.D.i], rt.tfSec) * 1000;
  }
  if (st.key !== a[1]) { st.key = a[1]; st.sess = parseSession(a[1]); }
  if (!st.sess) return rt.D.tms[rt.D.i];
  return inSession(st.sess, rt.D.t[rt.D.i]) ? rt.D.tms[rt.D.i] : NaN;
}, { s: true });
def('time_close', ['timeframe', 'session', 'timezone'], (a, st, rt) => {
  const tf = parseTf(a[0] === undefined ? '' : a[0]); if (tf.kind === 'bad') return rt.D.tms[rt.D.i] + rt.tfSec * 1000;
  return htfClose(tf, rt.D.t[rt.D.i], rt.tfSec) * 1000;
});
const dpart = (name, key) => def(name, ['time', 'timezone'], (a, st, rt) => istParts((a[0] === undefined ? rt.D.tms[rt.D.i] : a[0]) / 1000)[key]);
dpart('hour', 'hour'); dpart('minute', 'minute'); dpart('second', 'second'); dpart('dayofweek', 'dow');
dpart('dayofmonth', 'day'); dpart('month', 'month'); dpart('year', 'year');
defv('timestamp', (a) => {
  if (typeof a[0] === 'string' && a.length === 1) return Date.parse(a[0]);
  let x = a;
  if (typeof x[0] === 'string') x = x.slice(1);
  const [y, m, d, h = 0, mi = 0, s = 0] = x;
  return (daysFromCivil(y, m, d) * 86400 + h * 3600 + mi * 60 + s - IST_OFFSET) * 1000;
});
export function parseTf(tf) {
  if (tf === undefined || tf === null || tf === '') return { sec: 0, kind: 'chart' };
  const m = /^(\d*)([SHDWMsdwmh]?)$/.exec(String(tf).trim());
  if (!m) return { sec: 0, kind: 'bad' };
  const n = m[1] === '' ? 1 : parseInt(m[1], 10);
  const u = m[2].toUpperCase();
  if (u === '') return { sec: n * 60, kind: 'min' };
  if (u === 'S') return { sec: n, kind: 'sec' };
  if (u === 'H') return { sec: n * 3600, kind: 'min' };
  if (u === 'D') return { sec: n * 86400, kind: 'D', n };
  if (u === 'W') return { sec: n * 7 * 86400, kind: 'W', n };
  return { sec: n * 30 * 86400, kind: 'M', n };
}
def('timeframe.in_seconds', ['timeframe'], (a, st, rt) => (a[0] === undefined ? rt.tfSec : parseTf(a[0]).sec));
def('timeframe.from_seconds', ['seconds'], (a) => {
  const s = a[0];
  if (s % 604800 === 0) return `${s / 604800}W`;
  if (s % 86400 === 0) return `${s / 86400}D`;
  if (s % 60 === 0) return String(s / 60);
  return `${s}S`;
});
def('timeframe.change', ['timeframe'], (a, st, rt) => {
  const key = bucketKeyFn(parseTf(a[0] === undefined ? '' : a[0]), rt.tfSec)(rt.D.t[rt.D.i]);
  const r = st.k !== undefined && st.k !== key;
  const first = st.k === undefined;
  st.k = key;
  return first ? true : r;
}, { s: true });

export function bucketKeyFn(tf, mainSec) {
  if (tf.kind === 'chart') return (t) => t;
  if (tf.kind === 'D') {
    const n = tf.n || 1;
    return (t) => Math.floor(dayKey(t) / n);
  }
  if (tf.kind === 'W') return (t) => Math.floor((dayKey(t) + 3) / 7);
  if (tf.kind === 'M') return (t) => { const p = istParts(t); return p.year * 12 + p.month; };
  const sec = Math.max(1, tf.sec);
  return (t) => {
    const ts = t + IST_OFFSET;
    const day = Math.floor(ts / 86400);
    const sod = ts - day * 86400;
    return day * 200000 + Math.floor((sod - 33300) / sec) + 100000;
  };
}

// ---------------------------------------------------------------- strategy
const when = (a, k) => a[k] === undefined || !!a[k];
const nzv = (x) => (x === undefined || x === null || x !== x ? null : x);
def('strategy.entry', ['id', 'direction', 'qty', 'limit', 'stop', 'oca_name', 'oca_type', 'comment', 'alert_message', 'disable_alert', 'when'], (a, st, rt) => {
  if (!when(a, 10)) return NaN;
  rt.S.entry(a[0], a[1], a[2], a[3], a[4], a[7], 'entry');
  return NaN;
});
def('strategy.order', ['id', 'direction', 'qty', 'limit', 'stop', 'oca_name', 'oca_type', 'comment', 'alert_message', 'disable_alert', 'when'], (a, st, rt) => {
  if (!when(a, 10)) return NaN;
  rt.S.entry(a[0], a[1], a[2], a[3], a[4], a[7], 'order');
  return NaN;
});
def('strategy.close', ['id', 'comment', 'qty', 'qty_percent', 'alert_message', 'immediately', 'disable_alert', 'when'], (a, st, rt) => {
  if (!when(a, 7)) return NaN;
  rt.S.close(a[0], a[1], a[2], a[3]);
  return NaN;
});
def('strategy.close_all', ['comment', 'alert_message', 'immediately', 'disable_alert', 'when'], (a, st, rt) => {
  if (!when(a, 4)) return NaN;
  rt.S.closeAll(a[0]);
  return NaN;
});
def('strategy.exit', ['id', 'from_entry', 'qty', 'qty_percent', 'profit', 'limit', 'loss', 'stop', 'trail_price', 'trail_points', 'trail_offset', 'oca_name', 'comment', 'comment_profit', 'comment_loss', 'comment_trailing', 'alert_message', 'alert_profit', 'alert_loss', 'alert_trailing', 'disable_alert', 'when'], (a, st, rt) => {
  if (!when(a, 21)) return NaN;
  rt.S.exit(a[0], a[1], {
    qty: nzv(a[2]), qtyPct: nzv(a[3]), profit: nzv(a[4]), limit: nzv(a[5]), loss: nzv(a[6]), stop: nzv(a[7]),
    trailPrice: nzv(a[8]), trailPoints: nzv(a[9]), trailOffset: nzv(a[10]),
    comment: a[12], commentProfit: a[13], commentLoss: a[14], commentTrailing: a[15],
  });
  return NaN;
});
def('strategy.cancel', ['id', 'when'], (a, st, rt) => { if (when(a, 1)) rt.S.cancel(a[0]); return NaN; });
def('strategy.cancel_all', ['when'], (a, st, rt) => { if (when(a, 0)) rt.S.cancelAll(); return NaN; });
const openT = (rt, i) => rt.S.open[i | 0];
const closedT = (rt, i) => rt.S.trades[i | 0];
const sgnQty = (t) => (t.dir === 'long' ? t.qty : -t.qty);
const pick = (t, f) => (t === undefined ? NaN : f(t));
def('strategy.opentrades.entry_price', ['trade_num'], (a, st, rt) => pick(openT(rt, a[0]), (t) => t.price));
def('strategy.opentrades.size', ['trade_num'], (a, st, rt) => pick(openT(rt, a[0]), sgnQty));
def('strategy.opentrades.entry_id', ['trade_num'], (a, st, rt) => pick(openT(rt, a[0]), (t) => t.entryId));
def('strategy.opentrades.entry_bar_index', ['trade_num'], (a, st, rt) => pick(openT(rt, a[0]), (t) => t.bar));
def('strategy.opentrades.entry_time', ['trade_num'], (a, st, rt) => pick(openT(rt, a[0]), (t) => t.time * 1000));
def('strategy.opentrades.profit', ['trade_num'], (a, st, rt) => pick(openT(rt, a[0]), (t) => (t.dir === 'long' ? rt.D.c[rt.D.i] - t.price : t.price - rt.D.c[rt.D.i]) * t.qty));
def('strategy.closedtrades.entry_price', ['trade_num'], (a, st, rt) => pick(closedT(rt, a[0]), (t) => t.entryPrice));
def('strategy.closedtrades.exit_price', ['trade_num'], (a, st, rt) => pick(closedT(rt, a[0]), (t) => t.exitPrice));
def('strategy.closedtrades.size', ['trade_num'], (a, st, rt) => pick(closedT(rt, a[0]), (t) => (t.dir === 'long' ? t.qty : -t.qty)));
def('strategy.closedtrades.profit', ['trade_num'], (a, st, rt) => pick(closedT(rt, a[0]), (t) => t.pnl));
def('strategy.closedtrades.entry_id', ['trade_num'], (a, st, rt) => pick(closedT(rt, a[0]), (t) => t.entryId));
def('strategy.closedtrades.exit_time', ['trade_num'], (a, st, rt) => pick(closedT(rt, a[0]), (t) => t.exitTime * 1000));
def('strategy.closedtrades.entry_time', ['trade_num'], (a, st, rt) => pick(closedT(rt, a[0]), (t) => t.entryTime * 1000));
def('strategy.convert_to_account', ['value'], (a) => a[0]);
def('strategy.convert_to_symbol', ['value'], (a) => a[0]);


// ---- graphic objects (label / line / box / table): recorded per script run, drawn by the chart
const GCAP = 1500;
const colArg = (v) => (typeof v === 'string' ? v : typeof v === 'number' && v !== v ? 'rgba(0,0,0,0)' : null);
const gi = (v) => (v instanceof GRef ? v.id : v);
const gx = (R) => R.gfx || (R.gfx = { label: [], line: [], box: [], table: [] });
const tm = (R, x, loc) => { // bar_index (default) or bar_time -> unix seconds; indexes past the last bar are projected forward
  if (isNa(x)) return NaN; const D = R.D;
  if (loc === 'bar_time') { const t = x > 1e11 ? x / 1000 : x; return t; }
  const i = Math.round(x); if (i < 0) return D.t[0] + i * (R.tfSec || 60);
  return i < D.n ? D.t[i] : D.t[D.n - 1] + (i - D.n + 1) * (R.tfSec || 60);
};
// TradingView keeps only the newest max_labels_count / max_lines_count / max_boxes_count objects (default 50): older ones vanish
const mk = (kind, R, o) => {
  const g = gx(R)[kind]; if (g.length >= 20000) return NaN;
  const q = (R.gq || (R.gq = {}))[kind] || (R.gq[kind] = { live: 0, qi: 0 }), cap = (R.caps && R.caps[kind]) || 50;
  g.push(o); q.live++;
  if (kind !== 'table') while (q.live > cap) { while (q.qi < g.length && g[q.qi].deleted) q.qi++; if (q.qi >= g.length) break; g[q.qi].deleted = true; q.live--; q.qi++; }
  return new GRef(kind, g.length - 1);
};
const upd = (kind, id, patch) => (a, st, R) => { const o = gx(R)[kind][gi(a[0])]; if (o) patch(o, a, R); return NaN; };
const si = (v) => (isNa(v) ? undefined : v);
for (const kind of ['label', 'line', 'box', 'table']) def(kind + '.delete', ['id'], (a, st, R) => { const o = gx(R)[kind][gi(a[0])]; if (o && !o.deleted) { o.deleted = true; const q = R.gq && R.gq[kind]; if (q) q.live--; } return NaN; });
def('label.new', ['x', 'y', 'text', 'xloc', 'yloc', 'color', 'style', 'textcolor', 'size', 'textalign', 'tooltip'], (a, st, R) => {
  const i = R.D.i, yl = a[4] || 'price';
  return mk('label', R, { time: tm(R, a[0], a[3]), y: yl === 'abovebar' ? R.D.h[i] : yl === 'belowbar' ? R.D.l[i] : a[1], yloc: yl, text: a[2] === undefined || isNa(a[2]) ? '' : String(a[2]), color: colArg(a[5]), style: String(a[6] || 'style_label_down').replace(/^style_/, ''), textcolor: typeof a[7] === 'string' ? a[7] : null, size: String(a[8] || 'normal'), xloc: a[3] || 'bar_index' });
});
def('label.set_xy', ['id', 'x', 'y'], (a, s, R) => { const o = gx(R).label[gi(a[0])]; if (o) { o.time = tm(R, a[1], o.xloc); o.y = a[2]; } return NaN; });
def('label.set_x', ['id', 'x'], (a, s, R) => { const o = gx(R).label[gi(a[0])]; if (o) o.time = tm(R, a[1], o.xloc); return NaN; });
def('label.set_y', ['id', 'y'], upd('label', 0, (o, a) => { o.y = a[1]; }));
def('label.set_text', ['id', 'text'], upd('label', 0, (o, a) => { o.text = String(a[1]); }));
def('label.set_color', ['id', 'color'], upd('label', 0, (o, a) => { o.color = colArg(a[1]); }));
def('label.set_textcolor', ['id', 'color'], upd('label', 0, (o, a) => { o.textcolor = colArg(a[1]); }));
def('label.set_style', ['id', 'style'], upd('label', 0, (o, a) => { o.style = String(a[1]).replace(/^style_/, ''); }));
def('label.set_size', ['id', 'size'], upd('label', 0, (o, a) => { o.size = String(a[1]); }));
def('line.new', ['x1', 'y1', 'x2', 'y2', 'xloc', 'extend', 'color', 'style', 'width'], (a, st, R) => mk('line', R, { t1: tm(R, a[0], a[4]), y1: a[1], t2: tm(R, a[2], a[4]), y2: a[3], xloc: a[4] || 'bar_index', extend: a[5] || 'none', color: colArg(a[6]), style: String(a[7] || 'style_solid').replace(/^style_/, ''), width: isNa(a[8]) || a[8] === undefined ? 1 : a[8] }));
def('line.set_xy1', ['id', 'x', 'y'], (a, s, R) => { const o = gx(R).line[gi(a[0])]; if (o) { o.t1 = tm(R, a[1], o.xloc); o.y1 = a[2]; } return NaN; });
def('line.set_xy2', ['id', 'x', 'y'], (a, s, R) => { const o = gx(R).line[gi(a[0])]; if (o) { o.t2 = tm(R, a[1], o.xloc); o.y2 = a[2]; } return NaN; });
def('line.set_x1', ['id', 'x'], (a, s, R) => { const o = gx(R).line[gi(a[0])]; if (o) o.t1 = tm(R, a[1], o.xloc); return NaN; });
def('line.set_x2', ['id', 'x'], (a, s, R) => { const o = gx(R).line[gi(a[0])]; if (o) o.t2 = tm(R, a[1], o.xloc); return NaN; });
def('line.set_y1', ['id', 'y'], upd('line', 0, (o, a) => { o.y1 = a[1]; }));
def('line.set_y2', ['id', 'y'], upd('line', 0, (o, a) => { o.y2 = a[1]; }));
def('line.set_color', ['id', 'color'], upd('line', 0, (o, a) => { o.color = colArg(a[1]); }));
def('line.set_width', ['id', 'width'], upd('line', 0, (o, a) => { o.width = a[1]; }));
def('line.set_style', ['id', 'style'], upd('line', 0, (o, a) => { o.style = String(a[1]).replace(/^style_/, ''); }));
def('line.set_extend', ['id', 'extend'], upd('line', 0, (o, a) => { o.extend = String(a[1]); }));
def('box.new', ['left', 'top', 'right', 'bottom', 'border_color', 'border_width', 'border_style', 'extend', 'xloc', 'bgcolor', 'text', 'text_size', 'text_color'], (a, st, R) => mk('box', R, { t1: tm(R, a[0], a[8]), top: a[1], t2: tm(R, a[2], a[8]), bottom: a[3], xloc: a[8] || 'bar_index', border: colArg(a[4]), bw: isNa(a[5]) || a[5] === undefined ? 1 : a[5], extend: a[7] || 'none', bg: colArg(a[9]), text: a[10] === undefined || isNa(a[10]) ? '' : String(a[10]), textcolor: typeof a[12] === 'string' ? a[12] : null }));
def('box.set_left', ['id', 'x'], (a, s, R) => { const o = gx(R).box[gi(a[0])]; if (o) o.t1 = tm(R, a[1], o.xloc); return NaN; });
def('box.set_right', ['id', 'x'], (a, s, R) => { const o = gx(R).box[gi(a[0])]; if (o) o.t2 = tm(R, a[1], o.xloc); return NaN; });
def('box.set_top', ['id', 'y'], upd('box', 0, (o, a) => { o.top = a[1]; }));
def('box.set_bottom', ['id', 'y'], upd('box', 0, (o, a) => { o.bottom = a[1]; }));
def('box.set_lefttop', ['id', 'x', 'y'], (a, s, R) => { const o = gx(R).box[gi(a[0])]; if (o) { o.t1 = tm(R, a[1], o.xloc); o.top = a[2]; } return NaN; });
def('box.set_rightbottom', ['id', 'x', 'y'], (a, s, R) => { const o = gx(R).box[gi(a[0])]; if (o) { o.t2 = tm(R, a[1], o.xloc); o.bottom = a[2]; } return NaN; });
def('box.set_bgcolor', ['id', 'color'], upd('box', 0, (o, a) => { o.bg = colArg(a[1]); }));
def('box.set_border_color', ['id', 'color'], upd('box', 0, (o, a) => { o.border = colArg(a[1]); }));
def('box.set_text', ['id', 'text'], upd('box', 0, (o, a) => { o.text = String(a[1]); }));
def('table.new', ['position', 'columns', 'rows', 'bgcolor', 'border_color', 'border_width', 'frame_color', 'frame_width'], (a, st, R) => mk('table', R, { position: String(a[0] || 'top_right'), cols: a[1], rows: a[2], bg: typeof a[3] === 'string' ? a[3] : null, border: typeof a[4] === 'string' ? a[4] : null, cells: {} }));
def('table.cell', ['id', 'column', 'row', 'text', 'width', 'height', 'text_color', 'text_halign', 'text_valign', 'text_size', 'bgcolor'], (a, st, R) => {
  const o = gx(R).table[gi(a[0])]; if (!o) return NaN; const k = a[1] + ',' + a[2], c = o.cells[k] || (o.cells[k] = { col: a[1], row: a[2] });
  if (a[3] !== undefined) c.text = isNa(a[3]) ? '' : String(a[3]); if (typeof a[6] === 'string') c.color = a[6]; if (typeof a[10] === 'string') c.bg = a[10]; if (a[7] !== undefined) c.halign = String(a[7]); if (a[9] !== undefined) c.size = String(a[9]); return NaN;
});
const cellSet = (f) => (a, st, R) => { const o = gx(R).table[gi(a[0])]; if (!o) return NaN; const k = a[1] + ',' + a[2], c = o.cells[k] || (o.cells[k] = { col: a[1], row: a[2] }); f(c, a[3]); return NaN; };
def('table.cell_set_text', ['id', 'column', 'row', 'text'], cellSet((c, v) => { c.text = isNa(v) ? '' : String(v); }));
def('table.cell_set_bgcolor', ['id', 'column', 'row', 'color'], cellSet((c, v) => { c.bg = v; }));
def('table.cell_set_text_color', ['id', 'column', 'row', 'color'], cellSet((c, v) => { c.color = v; }));

// ---- more graphic-object API (point forms, getters, extra setters)
const barOf = (R, t) => { const T = R.D.t; let lo = 0, hi = T.length - 1; if (!T.length) return NaN; if (t <= T[0]) return Math.round((t - T[0]) / (R.tfSec || 60)); if (t >= T[hi]) return hi + Math.round((t - T[hi]) / (R.tfSec || 60)); while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T[m] <= t) lo = m; else hi = m - 1; } return lo; };
const ptX = (R, p, loc) => (loc === 'bar_time' ? p.time : p.index);
const ptNum = (R, p, loc) => { const v = ptX(R, p, loc); return v; };
def('chart.point.new', ['time', 'index', 'price'], (a) => new CPoint(a[0], a[1], a[2]));
def('chart.point.from_index', ['index', 'price'], (a) => new CPoint(NaN, a[0], a[1]));
def('chart.point.from_time', ['time', 'price'], (a, s, R) => new CPoint(a[0], barOf(R, a[0] > 1e11 ? a[0] / 1000 : a[0]), a[1]));
def('chart.point.now', ['price'], (a, s, R) => new CPoint(R.D.tms[R.D.i], R.D.i, a[0] === undefined ? R.D.c[R.D.i] : a[0]));
def('chart.point.copy', ['id'], (a) => (a[0] instanceof CPoint ? new CPoint(a[0].time, a[0].index, a[0].price) : NaN));
const ptTime = (R, p, loc) => (loc === 'bar_time' ? tm(R, !isNa(p.time) ? p.time : R.D.tms[Math.max(0, Math.min(R.D.n - 1, Math.round(p.index)))], 'bar_time') : tm(R, !isNa(p.index) ? p.index : barOf(R, p.time > 1e11 ? p.time / 1000 : p.time), 'bar_index'));
def('label.new_pt', ['point', 'text', 'xloc', 'yloc', 'color', 'style', 'textcolor', 'size', 'textalign', 'tooltip'], (a, st, R) => {
  const p = a[0] instanceof CPoint ? a[0] : new CPoint(NaN, R.D.i, R.D.c[R.D.i]); const xl = a[2] || 'bar_index', yl = a[3] || 'price', i = R.D.i;
  return mk('label', R, { time: ptTime(R, p, xl), y: yl === 'abovebar' ? R.D.h[i] : yl === 'belowbar' ? R.D.l[i] : p.price, yloc: yl, text: a[1] === undefined || isNa(a[1]) ? '' : String(a[1]), color: colArg(a[4]), style: String(a[5] || 'style_label_down').replace(/^style_/, ''), textcolor: typeof a[6] === 'string' ? a[6] : null, size: String(a[7] || 'normal'), xloc: xl });
});
def('line.new_pt', ['first_point', 'second_point', 'xloc', 'extend', 'color', 'style', 'width'], (a, st, R) => {
  const p = a[0] instanceof CPoint ? a[0] : new CPoint(NaN, R.D.i, R.D.c[R.D.i]), q = a[1] instanceof CPoint ? a[1] : p, xl = a[2] || 'bar_index';
  return mk('line', R, { t1: ptTime(R, p, xl), y1: p.price, t2: ptTime(R, q, xl), y2: q.price, xloc: xl, extend: a[3] || 'none', color: colArg(a[4]), style: String(a[5] || 'style_solid').replace(/^style_/, ''), width: isNa(a[6]) || a[6] === undefined ? 1 : a[6] });
});
def('box.new_pt', ['top_left', 'bottom_right', 'border_color', 'border_width', 'border_style', 'extend', 'xloc', 'bgcolor', 'text', 'text_size', 'text_color'], (a, st, R) => {
  const p = a[0] instanceof CPoint ? a[0] : new CPoint(NaN, R.D.i, R.D.h[R.D.i]), q = a[1] instanceof CPoint ? a[1] : new CPoint(NaN, R.D.i, R.D.l[R.D.i]), xl = a[6] || 'bar_index';
  return mk('box', R, { t1: ptTime(R, p, xl), top: p.price, t2: ptTime(R, q, xl), bottom: q.price, xloc: xl, border: colArg(a[2]), bw: isNa(a[3]) || a[3] === undefined ? 1 : a[3], extend: a[5] || 'none', bg: colArg(a[7]), text: a[8] === undefined || isNa(a[8]) ? '' : String(a[8]), textcolor: typeof a[10] === 'string' ? a[10] : null, bstyle: String(a[4] || 'style_solid').replace(/^style_/, '') });
});
const gget = (kind, f) => (a, st, R) => { const o = gx(R)[kind][gi(a[0])]; return o ? f(o, R, a) : NaN; };
const xOut = (R, o, t) => (o.xloc === 'bar_time' ? t * 1000 : barOf(R, t));
def('box.get_left', ['id'], gget('box', (o, R) => xOut(R, o, o.t1)));
def('box.get_right', ['id'], gget('box', (o, R) => xOut(R, o, o.t2)));
def('box.get_top', ['id'], gget('box', (o) => o.top));
def('box.get_bottom', ['id'], gget('box', (o) => o.bottom));
def('line.get_x1', ['id'], gget('line', (o, R) => xOut(R, o, o.t1)));
def('line.get_x2', ['id'], gget('line', (o, R) => xOut(R, o, o.t2)));
def('line.get_y1', ['id'], gget('line', (o) => o.y1));
def('line.get_y2', ['id'], gget('line', (o) => o.y2));
def('line.get_price', ['id', 'x'], gget('line', (o, R, a) => { const x = o.xloc === 'bar_time' ? a[1] / 1000 : (a[1] < R.D.n ? R.D.t[Math.max(0, a[1])] : R.D.t[R.D.n - 1] + (a[1] - R.D.n + 1) * (R.tfSec || 60)); const d = o.t2 - o.t1; return d ? o.y1 + ((o.y2 - o.y1) * (x - o.t1)) / d : o.y1; }));
def('label.get_x', ['id'], gget('label', (o, R) => (o.xloc === 'bar_time' ? o.time * 1000 : barOf(R, o.time))));
def('label.get_y', ['id'], gget('label', (o) => o.y));
def('label.get_text', ['id'], gget('label', (o) => o.text));
const setS = (kind, key, tf) => (a, st, R) => { const o = gx(R)[kind][gi(a[0])]; if (o) o[key] = tf ? tf(a[1]) : a[1]; return NaN; };
const stl = (v) => String(v).replace(/^style_/, '');
def('box.set_border_style', ['id', 'style'], setS('box', 'bstyle', stl));
def('box.set_border_width', ['id', 'width'], setS('box', 'bw'));
def('box.set_text_color', ['id', 'color'], setS('box', 'textcolor'));
def('box.set_text_size', ['id', 'size'], setS('box', 'tsize', String));
def('box.set_extend', ['id', 'extend'], setS('box', 'extend', String));
def('box.set_top_left_point', ['id', 'point'], (a, s, R) => { const o = gx(R).box[gi(a[0])], p = a[1]; if (o && p instanceof CPoint) { o.t1 = ptTime(R, p, o.xloc); o.top = p.price; } return NaN; });
def('box.set_bottom_right_point', ['id', 'point'], (a, s, R) => { const o = gx(R).box[gi(a[0])], p = a[1]; if (o && p instanceof CPoint) { o.t2 = ptTime(R, p, o.xloc); o.bottom = p.price; } return NaN; });
def('line.set_first_point', ['id', 'point'], (a, s, R) => { const o = gx(R).line[gi(a[0])], p = a[1]; if (o && p instanceof CPoint) { o.t1 = ptTime(R, p, o.xloc); o.y1 = p.price; } return NaN; });
def('line.set_second_point', ['id', 'point'], (a, s, R) => { const o = gx(R).line[gi(a[0])], p = a[1]; if (o && p instanceof CPoint) { o.t2 = ptTime(R, p, o.xloc); o.y2 = p.price; } return NaN; });
def('label.set_point', ['id', 'point'], (a, s, R) => { const o = gx(R).label[gi(a[0])], p = a[1]; if (o && p instanceof CPoint) { o.time = ptTime(R, p, o.xloc); o.y = p.price; } return NaN; });
def('label.set_tooltip', ['id', 'tooltip'], setS('label', 'tooltip', String));
def('label.set_text_color', ['id', 'color'], setS('label', 'textcolor'));
def('label.set_xloc', ['id', 'x', 'xloc'], (a, s, R) => { const o = gx(R).label[gi(a[0])]; if (o) { o.xloc = a[2]; o.time = tm(R, a[1], a[2]); } return NaN; });
def('table.cell_set_text_size', ['id', 'column', 'row', 'size'], cellSet((c, v) => { c.size = String(v); }));
def('table.cell_set_text_halign', ['id', 'column', 'row', 'align'], cellSet((c, v) => { c.halign = String(v); }));
def('table.set_position', ['id', 'position'], (a, s, R) => { const o = gx(R).table[gi(a[0])]; if (o) o.position = String(a[1]); return NaN; });
vr('label.all', (R) => new PArr(gx(R).label.map((o, i) => (o.deleted ? null : new GRef('label', i))).filter(Boolean)));
vr('line.all', (R) => new PArr(gx(R).line.map((o, i) => (o.deleted ? null : new GRef('line', i))).filter(Boolean)));
vr('box.all', (R) => new PArr(gx(R).box.map((o, i) => (o.deleted ? null : new GRef('box', i))).filter(Boolean)));
vr('chart.fg_color', () => '#B2B5BE');
vr('chart.bg_color', () => '#131722');
vr('chart.is_standard', () => true); vr('chart.is_heikinashi', () => false); vr('chart.is_renko', () => false); vr('chart.is_kagi', () => false); vr('chart.is_linebreak', () => false); vr('chart.is_pnf', () => false); vr('chart.is_range', () => false);
vr('display.none', () => 0); vr('display.pane', () => 1); vr('display.data_window', () => 2); vr('display.price_scale', () => 4); vr('display.status_line', () => 8); vr('display.all', () => 15);
vr('chart.left_visible_bar_time', (R) => R.D.tms[Math.max(0, R.D.n - 300)]);
vr('chart.right_visible_bar_time', (R) => R.D.tms[R.D.n - 1]);
vr('syminfo.country', () => 'IN');
vr('syminfo.volumetype', () => 'tick');
vr('syminfo.timezone', () => 'Asia/Kolkata');
for (const f of ['earnings', 'dividends', 'splits']) def(`request.${f}`, ['ticker', 'field', 'gaps', 'lookahead', 'ignore_invalid_symbol', 'currency'], () => NaN);
def('request.currency_rate', ['from', 'to'], () => 1);
def('request.financial', ['symbol', 'financial_id', 'period', 'gaps'], () => NaN);
for (const t of ['line', 'label', 'box', 'table', 'linefill', 'polyline']) def(`array.new_${t}`, ['size', 'initial_value'], (a) => new PArr(Array(Math.max(0, a[0] | 0 || 0)).fill(a[1] === undefined ? NaN : a[1])));
def('array.fill', ['id', 'value', 'index_from', 'index_to'], (a) => { const x = arr(a[0]); x.fill(a[1], a[2] === undefined ? 0 : a[2], a[3] === undefined ? x.length : a[3]); return NaN; });
def('array.sort_indices', ['id', 'order'], (a) => { const x = arr(a[0]), ix = x.map((_, i) => i); ix.sort((p, q) => x[p] - x[q]); if (a[1] === 'descending') ix.reverse(); return new PArr(ix); });
def('array.every', ['id'], (a) => arr(a[0]).every(Boolean)); def('array.some', ['id'], (a) => arr(a[0]).some(Boolean));
def('array.range', ['id'], (a) => { const x = arr(a[0]); return x.length ? Math.max(...x) - Math.min(...x) : NaN; });
def('array.abs', ['id'], (a) => new PArr(arr(a[0]).map(Math.abs)));
def('array.mode', ['id'], (a) => { const m = new Map(); let b = NaN, c = 0; for (const v of arr(a[0])) { const k = (m.get(v) || 0) + 1; m.set(v, k); if (k > c) { c = k; b = v; } } return b; });
def('array.lastindexof', ['id', 'value'], (a) => arr(a[0]).lastIndexOf(a[1]));
def('array.remove_last', ['id'], (a) => { const r = arr(a[0]).pop(); return r === undefined ? NaN : r; });
def('array.percentile_nearest_rank', ['id', 'percentage'], (a) => { const x = arr(a[0]).slice().sort((p, q) => p - q); if (!x.length) return NaN; return x[Math.max(0, Math.min(x.length - 1, Math.ceil((a[1] / 100) * x.length) - 1))]; });


// ---- matrix (row based; enough for drawing bookkeeping and small tables)
const mat = (x) => (x instanceof PMat ? x.r : []);
def('matrix.new', ['rows', 'columns', 'initial_value'], (a) => { const r = Math.max(0, a[0] | 0 || 0), c = Math.max(0, a[1] | 0 || 0); return new PMat(Array.from({ length: r }, () => Array(c).fill(a[2] === undefined ? NaN : a[2]))); });
def('matrix.rows', ['id'], (a) => mat(a[0]).length);
def('matrix.columns', ['id'], (a) => (mat(a[0])[0] ? mat(a[0])[0].length : 0));
def('matrix.elements_count', ['id'], (a) => mat(a[0]).reduce((s, r) => s + r.length, 0));
def('matrix.add_row', ['id', 'row', 'array_id'], (a) => { const m = mat(a[0]); const row = a[2] instanceof PArr ? a[2].a.slice() : []; if (a[1] === undefined || isNa(a[1]) || a[1] >= m.length) m.push(row); else m.splice(a[1], 0, row); return NaN; });
def('matrix.add_col', ['id', 'column', 'array_id'], (a) => { const m = mat(a[0]), col = a[2] instanceof PArr ? a[2].a : []; m.forEach((r, i) => r.push(col[i] === undefined ? NaN : col[i])); return NaN; });
def('matrix.row', ['id', 'row'], (a) => new PArr((mat(a[0])[a[1]] || []).slice()));
def('matrix.col', ['id', 'column'], (a) => new PArr(mat(a[0]).map((r) => (r[a[1]] === undefined ? NaN : r[a[1]]))));
def('matrix.remove_row', ['id', 'row'], (a) => { const m = mat(a[0]); const i = a[1] === undefined || isNa(a[1]) ? m.length - 1 : a[1]; return new PArr(m.splice(i, 1)[0] || []); });
def('matrix.get', ['id', 'row', 'column'], (a) => { const v = (mat(a[0])[a[1]] || [])[a[2]]; return v === undefined ? NaN : v; });
def('matrix.set', ['id', 'row', 'column', 'value'], (a) => { const r = mat(a[0])[a[1]]; if (r) r[a[2]] = a[3]; return NaN; });
def('matrix.clear', ['id'], (a) => { mat(a[0]).length = 0; return NaN; });
def('matrix.copy', ['id'], (a) => new PMat(mat(a[0]).map((r) => r.slice())));
def('matrix.fill', ['id', 'value'], (a) => { mat(a[0]).forEach((r) => r.fill(a[1])); return NaN; });

// ---- ta.pivot_point_levels(type, anchor, developing) -> [P, R1, S1, R2, S2, R3, S3, R4, S4, R5, S5]
function pivLevels(type, o, h, l, c, curOpen) {
  const N = NaN, r = h - l; let P = N, R = [N, N, N, N, N], S = [N, N, N, N, N];
  const ty = String(type).replace(/^"|"$/g, '');
  if (![o, h, l, c].every((x) => x === x)) return new PArr([N, N, N, N, N, N, N, N, N, N, N]);
  if (ty === 'Fibonacci') { P = (h + l + c) / 3; R = [P + 0.382 * r, P + 0.618 * r, P + r, P + 1.382 * r, P + 1.618 * r]; S = [P - 0.382 * r, P - 0.618 * r, P - r, P - 1.382 * r, P - 1.618 * r]; }
  else if (ty === 'Woodie') { P = (h + l + 2 * curOpen) / 4; R[0] = 2 * P - l; S[0] = 2 * P - h; R[1] = P + r; S[1] = P - r; R[2] = h + 2 * (P - l); S[2] = l - 2 * (h - P); R[3] = R[2] + r; S[3] = S[2] - r; }
  else if (ty === 'Classic') { P = (h + l + c) / 3; R = [2 * P - l, P + r, P + 2 * r, P + 3 * r, P + 4 * r]; S = [2 * P - h, P - r, P - 2 * r, P - 3 * r, P - 4 * r]; }
  else if (ty === 'DM') { const x = o === c ? h + l + 2 * c : c > o ? 2 * h + l + c : h + 2 * l + c; P = x / 4; R[0] = x / 2 - l; S[0] = x / 2 - h; }
  else if (ty === 'Camarilla') { P = (h + l + c) / 3; R = [c + (r * 1.1) / 12, c + (r * 1.1) / 6, c + (r * 1.1) / 4, c + (r * 1.1) / 2, N]; S = [c - (r * 1.1) / 12, c - (r * 1.1) / 6, c - (r * 1.1) / 4, c - (r * 1.1) / 2, N]; R[4] = R[3] + 1.168 * (R[3] - R[2]); S[4] = c - (R[4] - c); }
  else { P = (h + l + c) / 3; R = [2 * P - l, P + r, h + 2 * (P - l), P * 3 + (h - 3 * l), P * 4 + (h - 4 * l)]; S = [2 * P - h, P - r, l - 2 * (h - P), P * 3 - (3 * h - l), P * 4 - (4 * h - l)]; }
  return new PArr([P, R[0], S[0], R[1], S[1], R[2], S[2], R[3], S[3], R[4], S[4]]);
}
def('ta.pivot_point_levels', ['type', 'anchor', 'developing'], (a, st, rt) => {
  const D = rt.D, i = D.i, op = D.o[i], hi = D.h[i], lo = D.l[i], cl = D.c[i];
  if (a[1] === true && st.cur) { st.prev = st.cur; st.cur = null; }
  if (!st.cur) st.cur = { o: op, h: hi, l: lo, c: cl }; else { if (hi > st.cur.h) st.cur.h = hi; if (lo < st.cur.l) st.cur.l = lo; st.cur.c = cl; }
  if (a[2] === true) return pivLevels(a[0], st.cur.o, st.cur.h, st.cur.l, st.cur.c, st.cur.o);
  if (a[1] === true || !st.stat) { const p = st.prev; st.stat = p ? pivLevels(a[0], p.o, p.h, p.l, p.c, st.cur.o) : new PArr(Array(11).fill(NaN)); }
  return st.stat;
}, { s: true });

// namespaces whose members are plain enum constants (value = last path segment)
export const ENUM_ROOTS = new Set([
  'display', 'extend', 'plot', 'location', 'shape', 'size', 'text', 'format', 'barmerge', 'scale', 'xloc', 'yloc',
  'line', 'label', 'hline', 'position', 'font', 'currency', 'session', 'adjustment', 'backadjustment', 'settlement',
  'order', 'alert', 'strategy', 'input', 'dayofweek', 'earnings', 'dividends', 'splits',
]);

// function namespaces/names that are accepted and ignored (drawing, alerts, ...)
export const NOOP_RE = /^(label|line|box|table|linefill|polyline|chart\.point|alert|alertcondition|hline|bgcolor|barcolor|fill|plotcandle|plotbar|plotarrow|log|runtime|strategy\.risk|strategy\.cancel_all_orders|indicator|study|library|max_bars_back|timeframe\.set|plot\.set|label\.set|line\.set)(\.|$)/;
export const NOOP_EXACT = new Set(['alert', 'alertcondition', 'hline', 'bgcolor', 'barcolor', 'fill', 'plotcandle', 'plotbar', 'plotarrow', 'max_bars_back']);

export const LEGACY_VARS = new Set(['tr', 'vwap', 'obv', 'accdist']);
