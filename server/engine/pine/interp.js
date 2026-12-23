// Pine Script interpreter: compiles the AST into JS closures and runs them bar by bar.
//
// Series semantics: every variable lives in a Slot { st: { cur, hist[] } }. hist[bar] is the value
// the variable had on that bar, so x[n] is hist[bar-n]. Functions called from several places keep
// separate state per call-site context (R.ctx) so that ta.* calls inside user functions behave
// like independent series.
import { PineError } from './lexer.js';
import {
  FUNCS, VARS, ENUM_ROOTS, NOOP_RE, NOOP_EXACT, LEGACY_VARS, PArr, PMat, PObj, GRef, CPoint, tostr, parseTf, bucketKeyFn,
} from './builtins.js';
import { TA_VARS, buildFrame } from './ta.js';
import { Strategy } from './strategy.js';

// ---------------------------------------------------------------- helpers
const truthy = (x) => x === true || (x !== false && x !== undefined && x !== null && x === x && x !== 0 && x !== '');
const num = (x) => (typeof x === 'number' ? x : x === true ? 1 : x === false ? 0 : NaN);
const add = (a, b) => (typeof a === 'string' || typeof b === 'string' ? tostr(a) + tostr(b) : num(a) + num(b));
const eq = (a, b) => {
  if (typeof a === 'boolean' && typeof b === 'number') a = a ? 1 : 0;
  else if (typeof b === 'boolean' && typeof a === 'number') b = b ? 1 : 0;
  return a === b;
};
const lt = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a < b : num(a) < num(b));
const gt = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a > b : num(a) > num(b));
const le = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a <= b : num(a) <= num(b));
const ge = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a >= b : num(a) >= num(b));
const isArr = (x) => x instanceof PArr || Array.isArray(x);
const arrOf = (x) => (x instanceof PArr ? x.a : Array.isArray(x) ? x : []);

function pathOf(n) {
  if (n.type === 'Ident') return n.name;
  if (n.type === 'Member') {
    const p = pathOf(n.obj);
    return p ? `${p}.${n.name}` : null;
  }
  return null;
}
const unwrap = (n) => { while (n && n.type === 'Paren') n = n.e; return n; };

const FAST_SERIES = {
  open: 'o', high: 'h', low: 'l', close: 'c', volume: 'v', hl2: 'hl2', hlc3: 'hlc3', ohlc4: 'ohlc4',
  hlcc4: 'hlcc4', time: 'tms', bar_index: 'bix',
};

// ---------------------------------------------------------------- constant evaluation (meta)
class NotConst extends Error {}
// top-level `NAME = 'literal'` constants, so input.string(defval = NAME, options = [NAME, ...]) resolve like TradingView
let CONSTS = new Map();
export function constEval(n) {
  switch (n.type) {
    case 'Num': case 'Str': case 'Bool': case 'Color': return n.value;
    case 'Paren': return constEval(n.e);
    case 'Unary': {
      const v = constEval(n.e);
      if (n.op === '-') return -v;
      if (n.op === '+') return +v;
      if (n.op === 'not') return !v;
      break;
    }
    case 'Binary': {
      const a = constEval(n.l), b = constEval(n.r);
      switch (n.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return a / b;
        default: break;
      }
      break;
    }
    case 'Array': return n.items.map(constEval);
    case 'Member': { const p = pathOf(n); if (p) return p.split('.').pop(); break; }
    case 'Ident': return CONSTS.has(n.name) ? CONSTS.get(n.name) : n.name;
    default: break;
  }
  throw new NotConst();
}

// ---------------------------------------------------------------- inputs
const NUM_SIG = ['defval', 'title', 'minval', 'maxval', 'step', 'options', 'tooltip', 'inline', 'group', 'confirm'];
const INPUT_SIGS = {
  input: ['defval', 'title', 'type', 'minval', 'maxval', 'step', 'options', 'tooltip', 'inline', 'group', 'confirm'],
  'input.int': NUM_SIG,
  'input.float': NUM_SIG,
  'input.bool': ['defval', 'title', 'tooltip', 'inline', 'group', 'confirm'],
  'input.string': ['defval', 'title', 'options', 'tooltip', 'inline', 'group', 'confirm'],
  'input.source': ['defval', 'title', 'tooltip', 'inline', 'group'],
  'input.timeframe': ['defval', 'title', 'options', 'tooltip', 'inline', 'group', 'confirm'],
  'input.session': ['defval', 'title', 'options', 'tooltip', 'inline', 'group', 'confirm'],
  'input.symbol': ['defval', 'title', 'options', 'tooltip', 'inline', 'group', 'confirm'],
  'input.color': ['defval', 'title', 'tooltip', 'inline', 'group', 'confirm'],
  'input.price': ['defval', 'title', 'tooltip', 'inline', 'group', 'confirm'],
  'input.time': ['defval', 'title', 'tooltip', 'inline', 'group', 'confirm'],
};
const INPUT_TYPES = {
  'input.int': 'int', 'input.float': 'float', 'input.price': 'float', 'input.bool': 'bool', 'input.string': 'string',
  'input.source': 'source', 'input.timeframe': 'string', 'input.session': 'string', 'input.symbol': 'string',
  'input.color': 'color', 'input.time': 'int',
};
const LEGACY_INPUT_TYPES = {
  integer: 'int', int: 'int', float: 'float', bool: 'bool', string: 'string', source: 'source', resolution: 'string',
  timeframe: 'string', session: 'string', symbol: 'string', color: 'string', price: 'float', time: 'int',
};
const STRATEGY_SIG = [
  'title', 'shorttitle', 'overlay', 'format', 'precision', 'scale', 'pyramiding', 'calc_on_order_fills',
  'calc_on_every_tick', 'max_bars_back', 'backtest_fill_limits_assumption', 'default_qty_type', 'default_qty_value',
  'initial_capital', 'currency', 'slippage', 'commission_type', 'commission_value', 'process_orders_on_close',
  'close_entries_rule', 'margin_long', 'margin_short',
];
const INDICATOR_SIG = ['title', 'shorttitle', 'overlay', 'format', 'precision', 'scale', 'max_bars_back'];

function inputPath(call) {
  const p = pathOf(call.callee);
  if (!p) return null;
  return p === 'input' || p.startsWith('input.') ? p : null;
}
const isInputCall = (n) => { n = unwrap(n); return n && n.type === 'Call' && inputPath(n) !== null; };

function inputArgs(call) {
  const p = inputPath(call);
  const sig = INPUT_SIGS[p] || INPUT_SIGS.input;
  const named = {};
  let pos = 0;
  for (const a of call.args) {
    if (a.name) named[a.name] = a.value;
    else if (pos < sig.length) named[sig[pos++]] = a.value;
  }
  return named;
}

const COLOR_HEX = { aqua: '#00BCD4', black: '#363A45', blue: '#2962FF', fuchsia: '#E040FB', gray: '#787B86', green: '#4CAF50', lime: '#00E676', maroon: '#880E4F', navy: '#311B92', olive: '#808000', orange: '#FF9800', purple: '#9C27B0', red: '#F23645', silver: '#B2B5BE', teal: '#00897B', white: '#FFFFFF', yellow: '#FDD835' };
export function analyzeInput(call, name) {
  call = unwrap(call);
  const p = inputPath(call);
  const named = inputArgs(call);
  const get = (k) => {
    if (!named[k]) return undefined;
    try { return constEval(named[k]); } catch (e) { return undefined; }
  };
  let type = INPUT_TYPES[p];
  if (!type && p === 'input') {
    const t = get('type');
    if (typeof t === 'string' && LEGACY_INPUT_TYPES[t]) type = LEGACY_INPUT_TYPES[t];
  }
  let dv = get('defval');
  if (!type) {
    const dn = named.defval && unwrap(named.defval);
    if (dn && dn.type === 'Num') type = dn.isInt ? 'int' : 'float';
    else if (dn && dn.type === 'Unary' && unwrap(dn.e).type === 'Num') type = unwrap(dn.e).isInt ? 'int' : 'float';
    else if (typeof dv === 'boolean') type = 'bool';
    else if (dn && dn.type === 'Str') type = 'string';
    else if (dn && (dn.type === 'Ident' || dn.type === 'Member')) type = 'source';
    else type = 'float';
  }
  if ((type === 'int' || type === 'float') && typeof dv !== 'number') dv = undefined;
  if (type === 'source' && typeof dv !== 'string') dv = 'close';
  const out = { name, type, default: dv };
  const title = get('title'); if (typeof title === 'string') out.title = title;
  const mn = get('minval'); if (typeof mn === 'number') out.min = mn;
  const mx = get('maxval'); if (typeof mx === 'number') out.max = mx;
  const sp = get('step'); if (typeof sp === 'number') out.step = sp;
  const op = get('options'); if (Array.isArray(op)) out.options = op;
  const gr = get('group'); if (typeof gr === 'string') out.group = gr;
  const tt = get('tooltip'); if (typeof tt === 'string') out.tooltip = tt;
  const il = get('inline'); if (typeof il === 'string') out.inline = il;
  if (type === 'color') { const nm = typeof dv === 'string' ? dv.replace(/^color\./, '') : ''; out.default = COLOR_HEX[nm] || (typeof dv === 'string' && /^(#|rgb)/i.test(dv) ? dv : undefined); }
  return out;
}

function coerceInput(type, v) {
  switch (type) {
    case 'int': { const x = Math.trunc(Number(v)); return x === x ? x : NaN; }
    case 'float': return Number(v);
    case 'bool': return v === true || v === 'true' || v === 1;
    case 'source': return String(v);
    default: return String(v);
  }
}

export function analyzeMeta(ast, version) {
  const meta = { version: version || null, kind: 'indicator', title: 'Untitled', overlay: false, inputs: [], settings: {} };
  CONSTS = new Map();
  for (const s of ast.body) if (s.type === 'Decl' && s.init) { const u = unwrap(s.init); if (['Str', 'Num', 'Bool', 'Color'].includes(u.type)) CONSTS.set(s.name, u.value); else if (u.type === 'Unary' && u.op === '-' && unwrap(u.e).type === 'Num') CONSTS.set(s.name, -unwrap(u.e).value); }
  for (const s of ast.body) {
    if (s.type === 'Call' && s.callee.type === 'Ident' && ['strategy', 'indicator', 'study'].includes(s.callee.name)) {
      meta.kind = s.callee.name === 'strategy' ? 'strategy' : 'indicator';
      const names = s.callee.name === 'strategy' ? STRATEGY_SIG : INDICATOR_SIG;
      let pos = 0;
      for (const a of s.args) {
        const key = a.name || names[pos++];
        if (!key) continue;
        try { meta.settings[key] = constEval(a.value); } catch (e) { /* non-constant setting */ }
      }
      if (typeof meta.settings.title === 'string') meta.title = meta.settings.title;
      meta.overlay = meta.settings.overlay === true;
    } else if (s.type === 'Decl' && isInputCall(s.init)) {
      meta.inputs.push(analyzeInput(s.init, s.name));
    }
  }
  return meta;
}

// ---------------------------------------------------------------- runtime pieces
class Slot {
  constructor(name) {
    this.name = name;
    this.st = { cur: NaN, hist: [], inited: false };
    this.stores = null;
  }
  useStore(ctx) {
    const m = this.stores || (this.stores = new Map());
    let s = m.get(ctx);
    if (!s) { s = { cur: NaN, hist: [], inited: false }; m.set(ctx, s); }
    this.st = s;
  }
}
class Scope {
  constructor(parent) { this.parent = parent; this.vars = new Map(); }
}

function detectTf(candles) {
  const d = [];
  for (let i = 1; i < candles.length && d.length < 600; i++) {
    const x = candles[i].t - candles[i - 1].t;
    if (x > 0) d.push(x);
  }
  d.sort((a, b) => a - b);
  const sec = d.length ? d[Math.floor(d.length / 2)] : 300;
  if (sec >= 7 * 86400) return { tfSec: sec, tfPeriod: `${Math.round(sec / (7 * 86400))}W`, tfMult: Math.round(sec / (7 * 86400)) };
  if (sec >= 86400) return { tfSec: sec, tfPeriod: sec === 86400 ? 'D' : `${Math.round(sec / 86400)}D`, tfMult: Math.round(sec / 86400) };
  if (sec % 60 === 0) return { tfSec: sec, tfPeriod: String(sec / 60), tfMult: sec / 60 };
  return { tfSec: sec, tfPeriod: `${sec}S`, tfMult: sec };
}

function haBars(bars) {
  let po = NaN, pc = NaN;
  return bars.map((b) => { const c = (b.o + b.h + b.l + b.c) / 4, o = po !== po ? (b.o + b.c) / 2 : (po + pc) / 2; po = o; pc = c; return { t: b.t, o, h: Math.max(b.h, o, c), l: Math.min(b.l, o, c), c, v: b.v }; });
}
function buildHtf(R, tf, ha) {
  const keyFn = bucketKeyFn(tf, R.tfSec);
  const c = R.candles, n = c.length;
  const idx = new Int32Array(n), last = new Uint8Array(n);
  const htf = [];
  let prevKey = null;
  for (let i = 0; i < n; i++) {
    const k = keyFn(c[i].t);
    if (k !== prevKey) {
      htf.push({ t: c[i].t, o: c[i].o, h: c[i].h, l: c[i].l, c: c[i].c, v: c[i].v || 0 });
      prevKey = k;
    } else {
      const b = htf[htf.length - 1];
      if (c[i].h > b.h) b.h = c[i].h;
      if (c[i].l < b.l) b.l = c[i].l;
      b.c = c[i].c;
      b.v += c[i].v || 0;
    }
    idx[i] = htf.length - 1;
  }
  for (let i = 0; i < n; i++) last[i] = i === n - 1 || idx[i + 1] !== idx[i] ? 1 : 0;
  return { D2: buildFrame(ha ? haBars(htf) : htf), idx, last, vals: [], computed: -1 };
}

const PLOT_SIG = ['series', 'title', 'color', 'linewidth', 'style', 'trackprice', 'histbase', 'offset', 'join', 'editable', 'show_last', 'display', 'format', 'precision', 'force_overlay'];
const SHAPE_SIG = ['series', 'title', 'style', 'location', 'color', 'offset', 'text', 'textcolor', 'editable', 'size', 'show_last', 'display', 'format', 'precision', 'force_overlay'];
const CHAR_SIG = ['series', 'title', 'char', 'location', 'color', 'offset', 'text', 'textcolor', 'editable', 'size', 'show_last', 'display', 'format', 'precision', 'force_overlay'];
const SECURITY_SIG = ['symbol', 'timeframe', 'expression', 'gaps', 'lookahead', 'ignore_invalid_symbol', 'currency'];
const MARKER_CAP = 20000;
const LOCATIONS = { abovebar: 'aboveBar', belowbar: 'belowBar', top: 'top', bottom: 'bottom', absolute: 'absolute' };

// ---------------------------------------------------------------- compiler
class Compiler {
  constructor(R, version, meta, opts) {
    this.R = R;
    this.version = version || 0;
    this.meta = meta;
    this.opts = opts;
    this.globalScope = new Scope(null);
    this.scope = this.globalScope;
    this.curFn = null;
    this.funcs = new Map();
    this.methods = new Map(); this.types = new Map(); this.enums = new Map();
    this.varSlots = [];
    this.plots = [];
    this.hlines = []; this.fills = []; this.bgcolors = []; this.barcolors = []; this.candles = [];
    this.markers = [];
    this.cid = 0;
  }

  warn(msg) { const w = this.R.warnings; if (!w.includes(msg)) w.push(msg); }
  unsup(what, line) {
    const m = line ? `line ${line}: ${what}` : what;
    const u = this.R.unsupported;
    if (!u.includes(m)) u.push(m);
  }

  lookup(name) {
    for (let s = this.scope; s; s = s.parent) {
      const v = s.vars.get(name);
      if (v) return v;
    }
    return null;
  }
  declare(name) {
    let slot = this.scope.vars.get(name);
    if (slot) return slot;
    slot = new Slot(name);
    this.scope.vars.set(name, slot);
    if (this.curFn) this.curFn.slots.push(slot);
    return slot;
  }
  stateGetter() {
    const R = this.R;
    const st0 = {};
    let map = null;
    return () => {
      const c = R.ctx;
      if (c === '') return st0;
      if (!map) map = new Map();
      let s = map.get(c);
      if (!s) { s = {}; map.set(c, s); }
      return s;
    };
  }

  // ---- program / statements
  compileProgram(ast) {
    const R = this.R;
    for (const s of ast.body) {
      if (s.type === 'FuncDef') this.declareFunc(s);
      else if (s.type === 'TypeDef') this.types.set(s.name, { name: s.name, fields: s.fields.map((f) => ({ name: f.name, def: f.def ? this.compile(f.def) : null })) });
      else if (s.type === 'EnumDef') this.enums.set(s.name, new Map(s.items.map((it) => [it.name, it.title && it.title.type === 'Str' ? it.title.value : `${s.name}.${it.name}`])));
    }
    const stmts = ast.body.map((s) => this.compile(s));
    const n = stmts.length;
    return () => {
      for (let i = 0; i < n; i++) { stmts[i](); R.flow = 0; }
    };
  }

  declareFunc(n) {
    const fn = { name: n.name, params: n.params, slots: [], paramSlots: [], defCl: [], body: null, node: n };
    this.funcs.set(n.name, fn);
    if (n.isMethod) { const l = this.methods.get(n.name) || []; l.push(fn); this.methods.set(n.name, l); }
  }

  compileFunc(n) {
    let fn = n.isMethod ? (this.methods.get(n.name) || []).find((f) => f.node === n) : this.funcs.get(n.name);
    if (!fn || fn.node !== n && !n.isMethod) { this.declareFunc(n); fn = n.isMethod ? this.methods.get(n.name).find((f) => f.node === n) : this.funcs.get(n.name); }
    const savedScope = this.scope, savedFn = this.curFn;
    this.curFn = fn;
    this.scope = new Scope(this.globalScope);
    fn.paramSlots = n.params.map((p) => this.declare(p.name));
    fn.defCl = n.params.map((p) => (p.def ? this.compile(p.def) : null));
    fn.body = this.compileBlock(n.body, false);
    this.scope = savedScope;
    this.curFn = savedFn;
    return () => NaN;
  }

  compileBlock(n, newScope = true) {
    const R = this.R;
    const saved = this.scope;
    if (newScope) this.scope = new Scope(saved);
    const stmts = n.body.map((s) => this.compile(s));
    this.scope = saved;
    const len = stmts.length;
    if (len === 1) return stmts[0];
    return () => {
      let v = NaN;
      for (let i = 0; i < len; i++) {
        v = stmts[i]();
        if (R.flow) return v;
      }
      return v;
    };
  }

  compile(n) {
    const R = this.R;
    switch (n.type) {
      case 'Num': { const v = n.value; return () => v; }
      case 'Str': { const v = n.value; return () => v; }
      case 'Bool': { const v = n.value; return () => v; }
      case 'Color': { const v = n.value.toUpperCase(); return () => v; }
      case 'Paren': return this.compile(n.e);
      case 'Ident': return this.compileIdent(n);
      case 'Member': return this.compileMember(n);
      case 'Index': return this.compileIndex(n);
      case 'Call': return this.compileCall(n);
      case 'Unary': {
        const e = this.compile(n.e);
        if (n.op === '-') return () => { const x = e(); return typeof x === 'number' ? -x : -num(x); };
        if (n.op === '+') return () => num(e());
        return () => !truthy(e());
      }
      case 'Binary': return this.makeBinary(n.op, this.compile(n.l), this.compile(n.r));
      case 'Ternary': {
        const c = this.compile(n.cond), a = this.compile(n.a), b = this.compile(n.b);
        return () => (truthy(c()) ? a() : b());
      }
      case 'Array': {
        const items = n.items.map((x) => this.compile(x));
        return () => { const out = new Array(items.length); for (let i = 0; i < items.length; i++) out[i] = items[i](); return out; };
      }
      case 'If': {
        const c = this.compile(n.cond), th = this.compileBlock(n.then), el = n.else ? this.compileBlock(n.else) : null;
        return () => {
          if (truthy(c())) return th();
          if (el) return el();
          return NaN;
        };
      }
      case 'For': return this.compileFor(n);
      case 'ForIn': return this.compileForIn(n);
      case 'While': {
        const c = this.compile(n.cond), body = this.compileBlock(n.body);
        const line = n.line;
        return () => {
          let v = NaN, guard = 0;
          while (truthy(c())) {
            if (++guard > 1e6) throw new PineError('while loop exceeded 1,000,000 iterations', line);
            v = body();
            if (R.flow === 1) { R.flow = 0; break; }
            if (R.flow === 2) R.flow = 0;
          }
          return v;
        };
      }
      case 'Switch': return this.compileSwitch(n);
      case 'Block': return this.compileBlock(n);
      case 'Decl': return this.compileDecl(n);
      case 'TupleDecl': return this.compileTupleDecl(n);
      case 'Assign': return this.compileAssign(n);
      case 'FuncDef': return this.compileFunc(n);
      case 'TypeDef': case 'EnumDef': return () => NaN;
      case 'Seq': { const items = n.items.map((x) => this.compile(x)); return () => { let v = NaN; for (let i = 0; i < items.length; i++) v = items[i](); return v; }; }
      case 'AssignMember': return this.compileAssignMember(n);
      case 'Break': return () => { R.flow = 1; return NaN; };
      case 'Continue': return () => { R.flow = 2; return NaN; };
      case 'Unsupported':
        this.unsup(n.what, n.line);
        return () => NaN;
      default:
        throw new PineError(`unsupported syntax node ${n.type}`, n.line);
    }
  }

  makeBinary(op, l, r) {
    switch (op) {
      case 'and':
        if (this.version >= 6) return () => truthy(l()) && truthy(r());
        return () => { const a = truthy(l()), b = truthy(r()); return a && b; };
      case 'or':
        if (this.version >= 6) return () => truthy(l()) || truthy(r());
        return () => { const a = truthy(l()), b = truthy(r()); return a || b; };
      case '+': return () => { const a = l(), b = r(); return typeof a === 'number' && typeof b === 'number' ? a + b : add(a, b); };
      case '-': return () => { const a = l(), b = r(); return typeof a === 'number' && typeof b === 'number' ? a - b : num(a) - num(b); };
      case '*': return () => { const a = l(), b = r(); return typeof a === 'number' && typeof b === 'number' ? a * b : num(a) * num(b); };
      case '/': return () => { const a = l(), b = r(); return typeof a === 'number' && typeof b === 'number' ? a / b : num(a) / num(b); };
      case '%': return () => { const a = l(), b = r(); return typeof a === 'number' && typeof b === 'number' ? a % b : num(a) % num(b); };
      case '==': return () => eq(l(), r());
      case '!=': return () => !eq(l(), r());
      case '<': return () => { const a = l(), b = r(); return typeof a === 'number' && typeof b === 'number' ? a < b : lt(a, b); };
      case '>': return () => { const a = l(), b = r(); return typeof a === 'number' && typeof b === 'number' ? a > b : gt(a, b); };
      case '<=': return () => { const a = l(), b = r(); return typeof a === 'number' && typeof b === 'number' ? a <= b : le(a, b); };
      case '>=': return () => { const a = l(), b = r(); return typeof a === 'number' && typeof b === 'number' ? a >= b : ge(a, b); };
      default: throw new PineError(`unknown operator ${op}`);
    }
  }

  compileFor(n) {
    const R = this.R;
    const from = this.compile(n.from), to = this.compile(n.to), step = n.step ? this.compile(n.step) : null;
    const saved = this.scope;
    this.scope = new Scope(saved);
    const slot = this.declare(n.name);
    const body = this.compileBlock(n.body);
    this.scope = saved;
    const line = n.line;
    return () => {
      const a = num(from()), b = num(to());
      let s = step ? num(step()) : a <= b ? 1 : -1;
      if (!(s !== 0) || s !== s) s = a <= b ? 1 : -1;
      let v = NaN, guard = 0;
      for (let k = a; s > 0 ? k <= b : k >= b; k += s) {
        if (++guard > 5e6) throw new PineError('for loop exceeded 5,000,000 iterations', line);
        slot.st.cur = k;
        v = body();
        if (R.flow === 1) { R.flow = 0; break; }
        if (R.flow === 2) R.flow = 0;
      }
      return v;
    };
  }

  compileForIn(n) {
    const R = this.R;
    const iter = this.compile(n.iter);
    const saved = this.scope;
    this.scope = new Scope(saved);
    const islot = n.idx ? this.declare(n.idx) : null;
    const slot = this.declare(n.name);
    const body = this.compileBlock(n.body);
    this.scope = saved;
    return () => {
      const arr = arrOf(iter());
      let v = NaN;
      for (let j = 0; j < arr.length; j++) {
        if (islot) islot.st.cur = j;
        slot.st.cur = arr[j];
        v = body();
        if (R.flow === 1) { R.flow = 0; break; }
        if (R.flow === 2) R.flow = 0;
      }
      return v;
    };
  }

  compileSwitch(n) {
    const subject = n.subject ? this.compile(n.subject) : null;
    const cases = n.cases.map((c) => ({ test: this.compile(c.test), body: this.compileBlock(c.body) }));
    const def = n.def ? this.compileBlock(n.def) : null;
    return () => {
      const sv = subject ? subject() : undefined;
      for (let i = 0; i < cases.length; i++) {
        const t = cases[i].test();
        if (subject ? eq(t, sv) : truthy(t)) return cases[i].body();
      }
      return def ? def() : NaN;
    };
  }

  compileDecl(n) {
    const R = this.R;
    const init = isInputCall(n.init) ? this.compileInput(unwrap(n.init), n.name) : this.compile(n.init);
    const slot = this.declare(n.name);
    if (n.isVar) {
      if (!this.curFn) this.varSlots.push(slot);
      return () => {
        const st = slot.st;
        if (!st.inited) {
          st.inited = true;
          const v = init();
          st.cur = v;
          st.hist[R.D.i] = v;
        }
        return st.cur;
      };
    }
    return () => {
      const v = init();
      const st = slot.st;
      st.cur = v;
      st.hist[R.D.i] = v;
      return v;
    };
  }

  compileTupleDecl(n) {
    const R = this.R;
    const init = this.compile(n.init);
    const slots = n.names.map((nm) => this.declare(nm));
    return () => {
      const v = init();
      const a = Array.isArray(v) ? v : v instanceof PArr ? v.a : [];
      const bar = R.D.i;
      for (let k = 0; k < slots.length; k++) {
        const x = a[k] === undefined ? NaN : a[k];
        const st = slots[k].st;
        st.cur = x;
        st.hist[bar] = x;
      }
      return v;
    };
  }

  compileAssign(n) {
    const R = this.R;
    const slot = this.lookup(n.name);
    if (!slot) throw new PineError(`undeclared variable '${n.name}'`, n.line);
    let val = this.compile(n.value);
    if (n.op !== ':=') val = this.makeBinary(n.op[0], () => slot.st.cur, val);
    return () => {
      const v = val();
      const st = slot.st;
      st.cur = v;
      st.hist[R.D.i] = v;
      return v;
    };
  }

  // ---- identifiers / members / index
  compileIdent(n) {
    const R = this.R;
    const name = n.name;
    const slot = this.lookup(name);
    if (slot) return () => slot.st.cur;
    if (FAST_SERIES[name]) {
      const key = FAST_SERIES[name];
      return () => { const D = R.D; return D[key][D.i]; };
    }
    if (VARS[name]) { const f = VARS[name]; return () => f(R); }
    if (LEGACY_VARS.has(name) && FUNCS[`ta.${name}`]) return this.builtinNoArgs(`ta.${name}`, n.line);
    this.unsup(`unknown identifier '${name}'`, n.line);
    return () => NaN;
  }

  builtinNoArgs(path, line) {
    const R = this.R;
    const def = FUNCS[path];
    const sg = this.stateGetter();
    const a = [];
    return () => def.f(a, def.s ? sg() : undefined, R);
  }

  compileMember(n) {
    const R = this.R;
    const path = pathOf(n);
    if (!path) return this.fieldGet(n);
    const root = path.split('.')[0];
    if (this.enums.has(root) && this.enums.get(root).has(n.name) && path === `${root}.${n.name}`) { const v = this.enums.get(root).get(n.name); return () => v; }
    if (this.lookup(root)) return this.fieldGet(n);
    if (VARS[path]) { const f = VARS[path]; return () => f(R); }
    if (TA_VARS.has(path) && FUNCS[path]) return this.builtinNoArgs(path, n.line);
    if (ENUM_ROOTS.has(root)) { const v = path.split('.').pop(); return () => v; }
    this.unsup(`unknown variable '${path}'`, n.line);
    return () => NaN;
  }

  fieldGet(n) {
    const obj = this.compile(n.obj), name = n.name;
    return () => { const o = obj(); if (o instanceof PObj) { const v = o.f[name]; return v === undefined ? NaN : v; } return NaN; };
  }

  compileAssignMember(n) {
    const t = n.target, obj = this.compile(t.obj), name = t.name;
    let val = this.compile(n.value);
    if (n.op !== ':=') { const cur = () => { const o = obj(); return o instanceof PObj && o.f[name] !== undefined ? o.f[name] : NaN; }; val = this.makeBinary(n.op[0], cur, val); }
    return () => { const o = obj(); const v = val(); if (o instanceof PObj) o.f[name] = v; return v; };
  }

  compileIndex(n) {
    const R = this.R;
    const base = unwrap(n.base);
    const off = this.compile(n.idx);
    if (base.type === 'Ident') {
      const slot = this.lookup(base.name);
      if (slot) {
        return () => {
          const k = off();
          if (k === 0) return slot.st.cur;
          const v = slot.st.hist[R.D.i - k];
          return v === undefined ? NaN : v;
        };
      }
      if (FAST_SERIES[base.name]) {
        const key = FAST_SERIES[base.name];
        return () => {
          const D = R.D;
          const v = D[key][D.i - off()];
          return v === undefined ? NaN : v;
        };
      }
    }
    const b = this.compile(base);
    const sg = this.stateGetter();
    return () => {
      const s = sg();
      const h = s.h || (s.h = []);
      const v = b();
      const i = R.D.i;
      h[i] = v;
      const k = off();
      if (k === 0) return v;
      const x = h[i - k];
      return x === undefined ? NaN : x;
    };
  }

  // ---- calls
  makeArgs(call, names) {
    const cl = [];
    let pos = 0;
    for (const a of call.args) {
      if (a.name) {
        if (!names) continue;
        const idx = names.indexOf(a.name);
        if (idx >= 0) cl[idx] = this.compile(a.value);
      } else {
        cl[pos++] = this.compile(a.value);
      }
    }
    const len = names ? Math.max(cl.length, names.length) : cl.length;
    const buf = new Array(len);
    const m = cl.length;
    const fill = () => {
      for (let j = 0; j < m; j++) buf[j] = cl[j] ? cl[j]() : undefined;
      return buf;
    };
    return { cl, buf, fill };
  }

  resolveLegacy(name) {
    if (FUNCS[name]) return name;
    for (const pre of ['ta.', 'math.', 'str.']) if (FUNCS[pre + name]) return pre + name;
    if (name === 'security') return 'request.security';
    if (name === 'tostring') return 'str.tostring';
    if (name === 'tonumber') return 'str.tonumber';
    return null;
  }

  compileCall(n) {
    const R = this.R;
    const c = n.callee;
    let path = pathOf(c);
    // user-defined function
    if (c.type === 'Ident' && this.funcs.has(c.name) && !this.methods.has(c.name)) return this.userCall(n, this.funcs.get(c.name));
    if (c.type === 'Ident' && this.methods.has(c.name)) return this.userCall(n, this.methods.get(c.name)[0]);
    // Type.new(...)
    if (c.type === 'Member' && c.name === 'new' && c.obj.type === 'Ident' && this.types.has(c.obj.name)) return this.typeNew(n, this.types.get(c.obj.name));
    // method style call: value.method(args)
    if (c.type === 'Member') {
      const bp = pathOf(c.obj);
      if (!bp || this.lookup(bp.split('.')[0])) return this.methodCall(n);
    }
    // overloads taking chart.point objects
    if (path === 'label.new' || path === 'line.new' || path === 'box.new') {
      const pos = n.args.filter((a) => !a.name), nm = new Set(n.args.filter((a) => a.name).map((a) => a.name));
      const f0 = pos[0] && unwrap(pos[0].value), isPt = (x) => x && x.type === 'Call' && (pathOf(x.callee) || '').startsWith('chart.point');
      let pt = false;
      if (path === 'label.new') pt = nm.has('point') || (!nm.has('x') && !nm.has('y') && (isPt(f0) || (pos.length >= 2 && unwrap(pos[1].value).type === 'Str' && f0 && f0.type !== 'Num' && f0.type !== 'Call' && f0.type !== 'Binary')));
      else if (path === 'line.new') pt = nm.has('first_point') || (!['x1', 'y1', 'x2', 'y2'].some((k) => nm.has(k)) && (isPt(f0) || pos.length <= 2));
      else pt = nm.has('top_left') || (!['left', 'top', 'right', 'bottom'].some((k) => nm.has(k)) && (isPt(f0) || pos.length <= 2));
      if (pt) path = path + '_pt';
    }
    if (!path) { this.unsup('call of a non-function expression', n.line); return () => NaN; }
    if (c.type === 'Ident' && ['indicator', 'study', 'strategy', 'library'].includes(path)) return () => NaN;
    switch (path) {
      case 'plot': return this.plotCall(n, 'plot');
      case 'plotshape': return this.plotCall(n, 'shape');
      case 'hline': return this.hlineCall(n);
      case 'fill': return this.fillCall(n);
      case 'bgcolor': return this.bgCall(n, 'bg');
      case 'barcolor': return this.bgCall(n, 'bar');
      case 'plotchar': return this.plotCall(n, 'char');
      case 'plotcandle': return this.candleCall(n, 'candle');
      case 'plotbar': return this.candleCall(n, 'bar');
      case 'request.security': case 'security': return this.securityCall(n);
      default: break;
    }
    if (path === 'input' || path.startsWith('input.')) return this.compileInput(n, null);
    let def = FUNCS[path];
    if (!def && c.type === 'Ident') {
      const rp = this.resolveLegacy(path);
      if (rp === 'request.security') return this.securityCall(n);
      if (rp) { path = rp; def = FUNCS[rp]; }
    }
    if (!def) {
      if (path.startsWith('strategy.risk')) { this.warn('strategy.risk.* calls are ignored'); return () => NaN; }
      if (NOOP_EXACT.has(path) || NOOP_RE.test(path)) return () => NaN;
      this.unsup(`${path}() is not supported`, n.line);
      return () => NaN;
    }
    const args = this.makeArgs(n, def.v ? null : def.p);
    const f = def.f;
    if (def.s) {
      const sg = this.stateGetter();
      return () => f(args.fill(), sg(), R);
    }
    return () => f(args.fill(), undefined, R);
  }

  makeInvoker(fn) {
    const R = this.R, cid = ++this.cid, cache = new Map();
    return (vals) => {
      const np = fn.params.length;
      const parent = R.ctx;
      let ctx = cache.get(parent);
      if (ctx === undefined) { ctx = parent === '' ? String(cid) : `${cid}/${parent}`; cache.set(parent, ctx); }
      R.ctx = ctx;
      const slots = fn.slots;
      for (let j = 0; j < slots.length; j++) slots[j].useStore(ctx);
      const bar = R.D.i;
      for (let j = 0; j < np; j++) {
        const st = fn.paramSlots[j].st;
        st.cur = vals[j];
        st.hist[bar] = vals[j];
      }
      const v = fn.body();
      R.flow = 0;
      R.ctx = parent;
      return v;
    };
  }

  userCall(n, fn) {
    const argCl = [];
    let pos = 0;
    for (const a of n.args) {
      if (a.name) {
        const idx = fn.params.findIndex((p) => p.name === a.name);
        if (idx >= 0) argCl[idx] = this.compile(a.value);
      } else argCl[pos++] = this.compile(a.value);
    }
    const np = fn.params.length, inv = this.makeInvoker(fn);
    return () => {
      const vals = new Array(np);
      for (let j = 0; j < np; j++) vals[j] = argCl[j] ? argCl[j]() : fn.defCl[j] ? fn.defCl[j]() : NaN;
      return inv(vals);
    };
  }

  typeNew(n, ty) {
    const fields = ty.fields, nf = fields.length, cl = new Array(nf);
    let pos = 0;
    for (const a of n.args) {
      if (a.name) { const k = fields.findIndex((f) => f.name === a.name); if (k >= 0) cl[k] = this.compile(a.value); }
      else if (pos < nf) cl[pos++] = this.compile(a.value);
    }
    return () => {
      const o = new PObj(ty.name);
      for (let k = 0; k < nf; k++) o.f[fields[k].name] = cl[k] ? cl[k]() : fields[k].def ? fields[k].def() : NaN;
      return o;
    };
  }

  // value.method(args): built-in array / label / line / box / table / string methods, user-defined methods, obj.copy()
  methodCall(n) {
    const R = this.R, c = n.callee, name = c.name;
    const recv = this.compile(c.obj);
    const pos = [], named = [];
    for (const a of n.args) { if (a.name) named.push({ name: a.name, cl: this.compile(a.value) }); else pos.push(this.compile(a.value)); }
    const invs = new Map();
    const typeOf = (r) => (r instanceof PObj ? r.t : r instanceof PArr ? 'array' : r instanceof PMat ? 'matrix' : r instanceof GRef ? r.k : typeof r === 'string' ? 'string' : 'x');
    return () => {
      const r = recv();
      const um = this.methods.get(name);
      let fn = null;
      if (um) {
        const tn = typeOf(r), PRIM = ['float', 'int', 'bool', 'string', 'color'], prim = typeof r === 'number' || typeof r === 'boolean' || typeof r === 'string';
        const want = typeof r === 'number' ? ['float', 'int'] : typeof r === 'boolean' ? ['bool'] : ['string', 'color'];
        fn = um.find((f) => f.params[0] && f.params[0].ptype === tn) || (prim ? um.find((f) => f.params[0] && want.includes(f.params[0].ptype)) || um.find((f) => !f.params[0] || !f.params[0].ptype || PRIM.includes(f.params[0].ptype)) : null);
      }
      if (fn) {
        let inv = invs.get(fn); if (!inv) { inv = this.makeInvoker(fn); invs.set(fn, inv); }
        const np = fn.params.length, vals = new Array(np), got = new Array(np);
        vals[0] = r; got[0] = true;
        for (let j = 0; j < pos.length && j + 1 < np; j++) { vals[j + 1] = pos[j](); got[j + 1] = true; }
        for (const q of named) { const k = fn.params.findIndex((p) => p.name === q.name); if (k > 0) { vals[k] = q.cl(); got[k] = true; } }
        for (let j = 1; j < np; j++) if (!got[j]) vals[j] = fn.defCl[j] ? fn.defCl[j]() : NaN;
        return inv(vals);
      }
      if (r instanceof PObj && name === 'copy') { const o = new PObj(r.t); Object.assign(o.f, r.f); return o; }
      let def = null;
      if (r instanceof PArr || Array.isArray(r)) def = FUNCS[`array.${name}`];
      else if (r instanceof PMat) def = FUNCS[`matrix.${name}`];
      else if (r instanceof GRef) def = FUNCS[`${r.k}.${name}`];
      else if (typeof r === 'string') def = FUNCS[`str.${name}`];
      else if (r instanceof CPoint && name === 'copy') return new CPoint(r.time, r.index, r.price);
      if (!def) { if (!(r !== r) && r !== undefined) this.unsup(`method '${name}()' is not supported`, n.line); return NaN; }
      const a = [r];
      for (let j = 0; j < pos.length; j++) a[j + 1] = pos[j]();
      for (const q of named) { const k = def.p ? def.p.indexOf(q.name) : -1; if (k >= 0) a[k] = q.cl(); }
      return def.f(a, undefined, R);
    };
  }

  compileInput(call, declName) {
    const R = this.R;
    const info = analyzeInput(call, declName);
    const inputs = this.opts.inputs || {};
    let override;
    if (declName !== null && Object.prototype.hasOwnProperty.call(inputs, declName)) override = inputs[declName];
    else if (info.title && Object.prototype.hasOwnProperty.call(inputs, info.title)) override = inputs[info.title];
    let val = info.default;
    if (override !== undefined) val = coerceInput(info.type, override);
    if (info.type === 'source') {
      const nm = String(val);
      if (FAST_SERIES[nm]) { const key = FAST_SERIES[nm]; return () => { const D = R.D; return D[key][D.i]; }; }
      if (VARS[nm]) { const f = VARS[nm]; return () => f(R); }
      return () => NaN;
    }
    const rec = (v) => { if (declName !== null && R.inputValues && !(declName in R.inputValues) && (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')) R.inputValues[declName] = v; };
    if (val === undefined) {
      const named = inputArgs(call);
      if (named.defval) { const f = this.compile(named.defval); return () => { const v = f(); rec(v); return v; }; }
      return () => NaN;
    }
    rec(val);
    return () => val;
  }

  // ---- plots
  plotCall(n, kind) {
    const R = this.R;
    const names = kind === 'plot' ? PLOT_SIG : kind === 'shape' ? SHAPE_SIG : CHAR_SIG;
    const args = this.makeArgs(n, names);
    const self = this;
    let plotObj = null;
    return () => {
      const a = args.fill();
      const D = R.D;
      const i = D.i;
      if (kind === 'plot') {
        const v = a[0];
        const x = typeof v === 'number' ? v : v === true ? 1 : v === false ? 0 : NaN;
        const colArg = a[2], hasCol = typeof colArg === 'string' ? colArg : (typeof colArg === 'number' && colArg !== colArg ? 'rgba(0,0,0,0)' : null);
        if (!plotObj) {
          const dm = typeof a[11] === 'number' ? a[11] : 15, disp = a[11] === undefined || typeof a[11] === 'number' ? 'all' : String(a[11]).replace(/^display\./, '');
          plotObj = {
            id: self.plots.length,
            title: typeof a[1] === 'string' && a[1] ? a[1] : `Plot ${self.plots.length + 1}`,
            color: hasCol,
            pane: self.meta.overlay ? 'overlay' : 'separate',
            style: String(a[4] === undefined ? 'line' : a[4]).replace(/^(plot\.)?style_/, ''),
            linewidth: typeof a[3] === 'number' && a[3] === a[3] ? a[3] : 1,
            offset: typeof a[7] === 'number' && a[7] === a[7] ? a[7] : 0,
            histbase: typeof a[6] === 'number' && a[6] === a[6] ? a[6] : 0,
            trackprice: a[5] === true,
            hidden: !(dm & 5) || disp === 'none' || disp === 'data_window' || disp === 'status_line', noScale: !(dm & 4), scaleOnly: !(dm & 1) && !!(dm & 4),
            handle: 'plot#' + self.plots.length,
            data: [],
          };
          self.plots.push(plotObj);
        }
        if (x !== x) return plotObj.handle;
        const n = D.t.length, j = i + plotObj.offset;
        if (j < 0) return plotObj.handle;
        const tm = j < n ? D.t[j] : D.t[n - 1] + (j - n + 1) * (n > 1 ? D.t[n - 1] - D.t[n - 2] : 60);
        const pt = { time: tm, value: x };
        if (hasCol && hasCol !== plotObj.lastCol) { pt.color = hasCol; plotObj.lastCol = hasCol; if (!plotObj.color) plotObj.color = hasCol; }
        plotObj.data.push(pt);
        return plotObj.handle;
      }
      if (!truthy(a[0]) || self.markers.length >= MARKER_CAP) return NaN;
      const loc = String(a[3] === undefined ? 'abovebar' : a[3]).toLowerCase();
      const shp = kind === 'shape' ? String(a[2] === undefined ? 'xcross' : a[2]).replace(/^shape_/, '') : '';
      if (/^label(up|down)$/.test(shp) && (loc === 'absolute' ? typeof a[0] === 'number' : loc === 'abovebar' || loc === 'belowbar')) {
        // label-style shapes are drawn as TradingView-like text labels (box + pointer) instead of chart markers
        const g = R.gfx || (R.gfx = { label: [], line: [], box: [], table: [] });
        if (g.label.length < 3000) g.label.push({ time: D.t[i], y: loc === 'absolute' ? a[0] : loc === 'abovebar' ? D.h[i] : D.l[i], yloc: 'price', text: a[6] === undefined || a[6] !== a[6] ? '' : String(a[6]), color: typeof a[4] === 'string' ? a[4] : '#2962FF', style: shp === 'labelup' ? 'label_up' : 'label_down', textcolor: typeof a[7] === 'string' ? a[7] : '#FFFFFF', size: String(a[9] === undefined ? 'small' : a[9]), xloc: 'bar_time' });
        return NaN;
      }
      self.markers.push({
        time: D.t[i],
        position: LOCATIONS[loc] || 'aboveBar',
        shape: kind === 'char' ? String(a[2] === undefined ? 'circle' : a[2]) : String(a[2] === undefined ? 'xcross' : a[2]).replace(/^shape_/, ''),
        text: a[6] === undefined ? (kind === 'char' && typeof a[2] === 'string' ? a[2] : '') : String(a[6]),
        color: typeof a[4] === 'string' ? a[4] : null,
      });
      return NaN;
    };
  }

  // hline(price, title, color, linestyle, linewidth, editable, display)
  hlineCall(n) {
    const args = this.makeArgs(n, ['price', 'title', 'color', 'linestyle', 'linewidth', 'editable', 'display']); const self = this; let o = null;
    return () => {
      const a = args.fill();
      if (!o) {
        const disp = a[6] === undefined ? 'all' : String(a[6]).replace(/^display\./, '');
        o = { id: self.hlines.length, handle: 'hline#' + self.hlines.length, price: typeof a[0] === 'number' ? a[0] : NaN, title: typeof a[1] === 'string' ? a[1] : '', color: typeof a[2] === 'string' ? a[2] : null, linestyle: String(a[3] === undefined ? 'dashed' : a[3]).replace(/^(hline\.)?style_/, ''), linewidth: typeof a[4] === 'number' ? a[4] : 1, hidden: disp === 'none' };
        self.hlines.push(o);
      }
      return o.handle;
    };
  }

  // fill(plot1, plot2, color, title, ...) or the gradient form fill(plot1, plot2, top_value, bottom_value, top_color, bottom_color, title, ...)
  fillCall(n) {
    const args = this.makeArgs(n, ['plot1', 'plot2', 'color', 'title', 'editable', 'show_last', 'fillgaps', 'display', 'top_value', 'bottom_value', 'top_color', 'bottom_color']); const self = this, R = this.R; let o = null;
    return () => {
      const a = args.fill(), D = R.D;
      if (typeof a[0] !== 'string' || typeof a[1] !== 'string') return NaN;
      const grad = typeof a[2] === 'number' && a[2] === a[2] || (a[8] !== undefined && a[10] !== undefined);
      if (!o) {
        o = { a: a[0], b: a[1], title: typeof (grad ? a[6] : a[3]) === 'string' ? (grad ? a[6] : a[3]) : '', color: null, changes: [] };
        if (grad) o.grad = {};
        self.fills.push(o);
      }
      if (grad) {
        const tv = typeof a[2] === 'number' ? a[2] : a[8], bv = typeof a[2] === 'number' ? a[3] : a[9], tc = typeof a[2] === 'number' ? a[4] : a[10], bc = typeof a[2] === 'number' ? a[5] : a[11];
        if (typeof tc === 'string' && typeof bv === 'number' && tv === tv) { const g = o.grad; if (!g.top || g.top !== tc || g.bot !== bc || g.tv !== tv || g.bv !== bv) { Object.assign(g, { top: tc, bot: typeof bc === 'string' ? bc : 'rgba(0,0,0,0)', tv, bv }); o.changes.push({ time: D.t[D.i], grad: { top: g.top, bot: g.bot, tv, bv } }); if (!o.color) o.color = tc; } }
        return NaN;
      }
      const c = typeof a[2] === 'string' ? a[2] : (typeof a[2] === 'number' && a[2] !== a[2] ? 'rgba(0,0,0,0)' : null);
      if (c && c !== o.last) { if (!o.color) o.color = c; o.changes.push({ time: D.t[D.i], color: c }); o.last = c; }
      return NaN;
    };
  }

  // plotcandle(open, high, low, close, title, color, wickcolor, editable, show_last, bordercolor, display, ...) / plotbar(open, high, low, close, title, color, editable, show_last, display, ...)
  candleCall(n, kind) {
    const names = kind === 'candle' ? ['open', 'high', 'low', 'close', 'title', 'color', 'wickcolor', 'editable', 'show_last', 'bordercolor', 'display', 'format', 'precision', 'force_overlay'] : ['open', 'high', 'low', 'close', 'title', 'color', 'editable', 'show_last', 'display', 'format', 'precision', 'force_overlay'];
    const args = this.makeArgs(n, names), self = this, R = this.R, di = kind === 'candle' ? 10 : 8; let o = null;
    const col = (c) => (typeof c === 'string' ? c : typeof c === 'number' && c !== c ? 'rgba(0,0,0,0)' : null);
    return () => {
      const a = args.fill(), D = R.D, i = D.i;
      if (!o) { const dm = typeof a[di] === 'number' ? a[di] : 15; o = { title: typeof a[4] === 'string' && a[4] ? a[4] : `Candles ${self.candles.length + 1}`, kind, pane: self.meta.overlay ? 'overlay' : 'separate', hidden: !(dm & 1), data: [] }; self.candles.push(o); }
      const [op, hi, lo, cl] = [a[0], a[1], a[2], a[3]]; if (![op, hi, lo, cl].every((x) => typeof x === 'number' && x === x) || o.data.length > 20000) return NaN;
      const row = { time: D.t[i], o: op, h: hi, l: lo, c: cl }, c = col(a[5]); if (c) row.color = c;
      if (kind === 'candle') { const w = col(a[6]), b = col(a[9]); if (w) row.wick = w; if (b) row.border = b; }
      o.data.push(row); return NaN;
    };
  }

  // bgcolor(color, offset, editable, show_last, title, display) / barcolor(color, offset, editable, show_last, title, display)
  bgCall(n, kind) {
    const args = this.makeArgs(n, ['color', 'offset', 'editable', 'show_last', 'title', 'display']); const self = this, R = this.R; let o = null;
    const list = kind === 'bg' ? this.bgcolors : this.barcolors;
    return () => {
      const a = args.fill(), D = R.D; if (!o) { o = { title: typeof a[4] === 'string' ? a[4] : kind, data: [] }; list.push(o); }
      if (typeof a[0] !== 'string' || o.data.length > 20000) return NaN;
      const off = typeof a[1] === 'number' && a[1] === a[1] ? a[1] : 0, j = D.i + off; if (j < 0 || j >= D.t.length) return NaN;
      o.data.push({ time: D.t[j], color: a[0] }); return NaN;
    };
  }

  // ---- request.security
  securityCall(n) {
    const R = this.R;
    const args = n.args;
    const named = {};
    let pos = 0;
    for (const a of args) {
      if (a.name) named[a.name] = a.value;
      else if (pos < SECURITY_SIG.length) named[SECURITY_SIG[pos++]] = a.value;
    }
    if (!named.expression) { this.unsup('request.security without expression', n.line); return () => NaN; }
    const sym = named.symbol ? this.compile(named.symbol) : null;
    const tfc = named.timeframe ? this.compile(named.timeframe) : null;
    const expr = this.compile(named.expression);
    const look = named.lookahead ? this.compile(named.lookahead) : null;
    const sg = this.stateGetter();
    const warn = (m) => this.warn(m);
    return () => {
      const s = sg();
      if (!s.init) {
        s.init = true;
        s.direct = true;
        const symv = sym ? sym() : null;
        const tfs = tfc ? tfc() : '';
        if (typeof symv === 'string' && symv.startsWith('HA~')) { // ticker.heikinashi(): the same bars, Heikin-Ashi transformed
          const tf0 = parseTf(tfs), same = tf0.kind === 'chart' || tf0.kind === 'bad' || tf0.sec <= R.tfSec;
          s.direct = false; s.lookahead = look ? (look() === 'lookahead_on' || look() === true) : false;
          if (same) { const n0 = R.candles.length, idx = new Int32Array(n0), last = new Uint8Array(n0).fill(1); for (let q = 0; q < n0; q++) idx[q] = q; s.h = { D2: buildFrame(haBars(R.candles)), idx, last, vals: [], computed: -1 }; } else s.h = buildHtf(R, tf0, true);
        } else {
        if (symv && typeof symv === 'string' && R.symbol && symv !== R.symbol && !/^(syminfo|NSE:NIFTY)/.test(symv)) {
          warn(`request.security: other symbols are not supported (${symv}); using chart symbol`);
        }
        const tf = parseTf(tfs);
        if (tf.kind === 'bad') warn(`request.security: unsupported timeframe '${tfs}'; evaluated on chart timeframe`);
        else if (tf.kind === 'chart' || tf.sec === R.tfSec) { /* same timeframe: exactly what TradingView does */ }
        else if (tf.sec < R.tfSec) warn(`request.security: timeframe '${tfs}' is lower than the chart timeframe; evaluated on chart timeframe`);
        else { s.direct = false; s.h = buildHtf(R, tf); s.lookahead = look ? (look() === 'lookahead_on' || look() === true) : false; }
        }
      }
      if (s.direct) return expr();
      const h = s.h;
      const i = R.D.i;
      const k = h.idx[i];
      const need = s.lookahead ? k : h.last[i] ? k : k - 1;
      if (need < 0) return NaN;
      if (need > h.computed) {
        const saved = R.D;
        R.D = h.D2;
        for (let j = h.computed + 1; j <= need; j++) {
          h.D2.i = j;
          h.vals[j] = expr();
        }
        R.D = saved;
        h.computed = need;
      }
      const v = h.vals[need];
      return v === undefined ? NaN : v;
    };
  }
}

// ---------------------------------------------------------------- execute
export function execute(ast, version, candles, opts) {
  const warnings = [];
  const unsupported = [];
  const meta = analyzeMeta(ast, version);
  const D = buildFrame(candles);
  const { tfSec, tfPeriod, tfMult } = detectTf(candles);
  const set = meta.settings;
  const pick = (a, b, c) => (a !== undefined ? a : b !== undefined ? b : c);
  const qtyTypes = ['fixed', 'cash', 'percent_of_equity'];
  const commType = typeof set.commission_type === 'string' ? set.commission_type : 'percent';
  const commVal = typeof set.commission_value === 'number' ? set.commission_value : 0;
  const mintick = opts.mintick || 0.05;
  let commissionPct = 0, commissionPerContract = 0, commissionPerOrder = 0;
  if (commType === 'percent') commissionPct = commVal;
  else if (commType === 'cash_per_order') commissionPerOrder = commVal;
  else if (commType === 'cash_per_contract') commissionPerContract = commVal;
  if (opts.commissionPct !== undefined) { commissionPct = opts.commissionPct; commissionPerContract = 0; commissionPerOrder = 0; }
  const S = new Strategy({
    initialCapital: pick(opts.initialCapital, typeof set.initial_capital === 'number' ? set.initial_capital : undefined, 100000),
    qtyType: qtyTypes.includes(set.default_qty_type) ? set.default_qty_type : 'fixed',
    qtyValue: typeof set.default_qty_value === 'number' ? set.default_qty_value : pick(opts.defaultQty, undefined, 1),
    pyramiding: pick(opts.pyramiding, typeof set.pyramiding === 'number' ? set.pyramiding : undefined, 1),
    commissionPct,
    commissionPerContract,
    commissionPerOrder,
    slippage: pick(opts.slippagePoints, typeof set.slippage === 'number' ? set.slippage * mintick : undefined, 0),
    mintick,
    onClose: pick(opts.processOrdersOnClose, set.process_orders_on_close === true ? true : undefined, false),
    qtyOverride: opts.qty === undefined || opts.qty === null ? null : opts.qty,
  });
  const R = {
    D, S, candles, symbol: opts.symbol || 'NSE:NIFTY', tfSec, tfPeriod, tfMult, rng: 123456789, ctx: '', flow: 0,
    warnings, unsupported, version: version || 0, inputValues: {},
    caps: { label: Math.min(500, Math.max(1, set.max_labels_count || 50)), line: Math.min(500, Math.max(1, set.max_lines_count || 50)), box: Math.min(500, Math.max(1, set.max_boxes_count || 50)) },
  };
  if (meta.kind !== 'strategy') warnings.push('script is an indicator, not a strategy: no trades will be produced');
  const cmp = new Compiler(R, version, meta, opts);
  const prog = cmp.compileProgram(ast);
  const n = candles.length;
  const varSlots = cmp.varSlots;
  for (let i = 0; i < n; i++) {
    D.i = i;
    S.beginBar(D, i);
    R.flow = 0;
    R.ctx = '';
    prog();
    for (let k = 0; k < varSlots.length; k++) varSlots[k].st.hist[i] = varSlots[k].st.cur;
    S.endBar(D, i);
  }
  return { meta, S, gfx: R.gfx, hlines: cmp.hlines, fills: cmp.fills, bgcolors: cmp.bgcolors, barcolors: cmp.barcolors, pcandles: cmp.candles, plots: cmp.plots, markers: cmp.markers, warnings, unsupported, inputValues: R.inputValues };
}
