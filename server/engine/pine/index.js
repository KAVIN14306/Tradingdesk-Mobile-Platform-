// Public API of the Pine strategy interpreter.
//   parseStrategyMeta(source)            -> { version, title, overlay, inputs, errors }
//   runPineStrategy(source, candles, o)  -> { ok, error?, meta, trades, openTrade, plots, markers, warnings, unsupported, ... }
import { tokenize, PineError } from './lexer.js';
import { parse } from './parser.js';
import { analyzeMeta, execute } from './interp.js';

export { PINE_SAMPLES } from './samples.js';

function front(source) {
  const { tokens, version } = tokenize(source);
  const ast = parse(tokens);
  return { ast, version };
}

export function parseStrategyMeta(source) {
  try {
    const { ast, version } = front(source);
    const m = analyzeMeta(ast, version);
    return {
      version: m.version,
      title: m.title,
      overlay: m.overlay,
      kind: m.kind,
      inputs: m.inputs,
      errors: [],
    };
  } catch (e) {
    return { version: null, title: '', overlay: false, kind: 'unknown', inputs: [], errors: [e.message] };
  }
}

// graphic objects: drop deleted / non-finite ones before they are sent to the browser
function cleanGfx(g) {
  const out = { labels: [], lines: [], boxes: [], tables: [] }; if (!g) return out;
  const ok = (...v) => v.every((x) => typeof x === 'number' && Number.isFinite(x));
  out.labels = g.label.filter((o) => !o.deleted && ok(o.time, o.y)).slice(-500);
  out.lines = g.line.filter((o) => !o.deleted && ok(o.t1, o.y1, o.t2, o.y2)).slice(-500);
  out.boxes = g.box.filter((o) => !o.deleted && ok(o.t1, o.top, o.t2, o.bottom)).slice(-500);
  out.tables = g.table.filter((o) => !o.deleted).slice(-4).map((o) => ({ ...o, cells: Object.values(o.cells) }));
  return out;
}
const fail = (error) => ({
  ok: false, error, meta: null, trades: [], openTrade: null, openTrades: [], plots: [], markers: [], graphics: null,
  warnings: [], unsupported: [], equityCurve: [], stats: null,
});

export function runPineStrategy(source, candles, opts = {}) {
  if (!Array.isArray(candles) || candles.length < 2) return fail('need at least 2 candles');
  let parsed;
  try {
    parsed = front(source);
  } catch (e) {
    return fail(e instanceof PineError ? e.message : `syntax error: ${e.message}`);
  }
  try {
    const r = execute(parsed.ast, parsed.version, candles, opts);
    const S = r.S;
    const trades = S.trades.map((t) => ({
      id: t.id, dir: t.dir, entryTime: t.entryTime, entryPrice: t.entryPrice, exitTime: t.exitTime, exitPrice: t.exitPrice,
      qty: t.qty, pnlPoints: t.pnlPoints, pnl: t.pnl, entryId: t.entryId, entryComment: t.entryComment,
      exitComment: t.exitComment, barsHeld: t.barsHeld,
    }));
    const last = candles[candles.length - 1];
    const openTrades = S.open.map((t) => ({
      id: t.id, dir: t.dir, entryTime: t.time, entryPrice: t.price, qty: t.qty, entryId: t.entryId, entryComment: t.comment,
      unrealizedPoints: t.dir === 'long' ? last.c - t.price : t.price - last.c,
      unrealized: (t.dir === 'long' ? last.c - t.price : t.price - last.c) * t.qty,
    }));
    return {
      ok: true,
      meta: { version: r.meta.version, title: r.meta.title, overlay: r.meta.overlay, kind: r.meta.kind, inputs: r.meta.inputs },
      trades,
      openTrade: openTrades[0] || null,
      openTrades,
      plots: r.plots,
      hlines: r.hlines || [], fills: r.fills || [], bgcolors: r.bgcolors || [], barcolors: r.barcolors || [], pcandles: r.pcandles || [],
      markers: r.markers,
      graphics: cleanGfx(r.gfx),
      warnings: r.warnings,
      unsupported: r.unsupported,
      inputValues: r.inputValues,
      equityCurve: S.equityCurve,
      stats: S.stats(),
    };
  } catch (e) {
    if (e instanceof PineError) return fail(e.message);
    return fail(`runtime error: ${e && e.message ? e.message : e}`);
  }
}
