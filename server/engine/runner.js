// StrategyRunner: the single trading brain used by backtests and forward tests.
// Feed it candles in order (onBar) and, for live runs, intrabar prices (onTick). It owns positions, exits, targets.
import { compileRules } from './rules.js';
import { istDate, minuteOfDay, atr as atrOf, supertrend, resample } from '../lib/indicators.js';

const hhmm = (s, d) => { const [h, m] = String(s || d).split(':').map(Number); return h * 60 + (m || 0); };
const U_TYPES = new Set(['ATR', 'ATRP', 'UPCT', 'UPTS']); // stop types that are not a fixed premium level
const U_TRAIL = new Set(['UPCT', 'UPTS']);
const r05 = (x) => Math.max(0, Math.round(x * 20) / 20);
const MARKET_CLOSE = 15 * 60 + 30;

function bisect(f, a, b, iters = 40) { // f(a) is "not breached" (>0), f(b) breached (<=0)
  let lo = a, hi = b;
  for (let i = 0; i < iters; i++) { const mid = (lo + hi) / 2; if (f(mid) > 0) lo = mid; else hi = mid; }
  return hi;
}

export class StrategyRunner {
  constructor(def, env) {
    this.def = def; this.env = env;
    this.interval = env.interval;
    // dte(t, kind): calendar days from the candle's date to the nearest weekly / monthly expiry (0 on expiry day)
    this.ctx = { candles: [], ind: {}, intervalMin: env.interval, extra: null, dte: (t, kind) => { const d = istDate(t), e = env.pricer.expiryOf(kind, t); return e ? Math.round((Date.parse(e) - Date.parse(d)) / 86400000) : NaN; } };
    this.lotSize = env.lotSize || 1;
    this.cases = (def.cases?.length ? def.cases : [{ name: 'Case 1', legs: [] }]).map((c, idx) => ({
      def: c, idx, name: c.name || `Case ${idx + 1}`,
      entry: compileRules(c.entry, this.ctx), exit: compileRules(c.exit, this.ctx), open: null, count: 0,
    }));
    this.txns = []; this.events = []; this.nextId = 1;
    this.day = { date: null, realized: 0, stopped: false };
    const t = def.trade || {};
    this.window = { from: hhmm(t.from, '09:15'), to: hhmm(t.to, '15:14') };
    this.positional = t.type === 'POSITIONAL';
    this.exitDte = Number(t.exitDaysBeforeExpiry) || 0;
    this.maxTxn = Math.max(1, Number(t.maxTransactionsPerDay) || 1) + (def.features?.reExecute ? Number(def.reExecute?.count) || 0 : 0);
    this.targets = def.targets || {};
    this.costs = env.costs || { enabled: false };
    this.slip = (Number(env.slippagePct) || 0) / 100;
    this.features = def.features || {};
    this.subRisk = !!env.minuteChecks; this.entryLag = this.subRisk ? 14 : 0; // entries land 14 s into the minute, like Quantman
  }
  setData(candles, ind, extra = null) { this.ctx.candles = candles; this.ctx.ind = ind; this.ctx.extra = extra; }
  log(ts, type, text, extra) { this.events.push({ ts, type, text, ...extra }); if (this.events.length > 500) this.events.shift(); this.env.onEvent?.(this.events.at(-1)); }

  // ---------- fills ----------
  fill(side, price) { const p = side === 'BUY' ? price * (1 + this.slip) : price * (1 - this.slip); return this.slip ? r05(p) || 0.05 : price; }
  openLeg(spec, spot, ts, c, reLeft = 0) {
    const pricer = this.env.pricer, contract = pricer.resolve(spec, spot, ts), side = spec.action === 'SELL' ? 'SELL' : 'BUY';
    const lots = Math.max(1, Number(spec.lots) || 1);
    const qty = contract.kind === 'SPOT' ? lots : lots * (contract.lot || this.lotSize);
    const mark = pricer.mark(contract, spot, ts), entry = this.fill(side, mark);
    const leg = { spec, contract, side, lots, qty, entry, entryTs: ts, entrySpot: spot, uExt: spot, uLevel: null, open: true, best: entry, trailK: 0, reLeft: reLeft || (spec.reentry?.on && spec.reentry.on !== 'NONE' && this.features.reEntry ? Number(spec.reentry.count) || 0 : 0) };
    this.setLevels(leg);
    return leg;
  }
  setLevels(leg) {
    const { spec, entry, side, qty } = leg, buy = side === 'BUY';
    const lvl = (cfg, adverse) => {
      if (!cfg || !(Number(cfg.value) > 0) || U_TYPES.has(cfg.type)) return null; // underlying stops / ATR-on-premium are evaluated bar by bar (see underlyingStop, premiumAtrStop)
      const v = Number(cfg.value), sign = (buy ? -1 : 1) * (adverse ? 1 : -1); // SL: buy->down, sell->up. TP opposite
      // Quantman rounds every level to the 0.05 tick, always toward the entry price (checked on 110 stop / target fills of its trade statements)
      const tick = (x) => (x > entry ? Math.floor(x * 20 + 1e-6) / 20 : Math.ceil(x * 20 - 1e-6) / 20);
      if (cfg.type === 'PTS') return tick(entry + sign * v);
      if (cfg.type === 'RS') return tick(entry + (sign * v) / qty);
      return tick(entry * (1 + (sign * v) / 100));
    };
    leg.slPrice = lvl(spec.sl, true); leg.tpPrice = lvl(spec.tp, false);
    leg.slPct0 = spec.sl && spec.sl.type === 'PCT' ? Number(spec.sl.value) : null;
    if (leg.slPrice != null && leg.slPrice < 0.05) leg.slPrice = 0.05;
  }
  legPnl(leg, price) { return (leg.side === 'BUY' ? price - leg.entry : leg.entry - price) * leg.qty; }
  closeLeg(leg, price, ts, reason) {
    const exit = leg.open ? this.fill(leg.side === 'BUY' ? 'SELL' : 'BUY', price) : leg.exit;
    leg.open = false; leg.exit = exit; leg.exitTs = ts; leg.exitReason = reason; leg.pnl = this.legPnl(leg, exit);
  }
  txnPnlAt(tx, spot, ts) { let p = 0; for (const l of tx.legs) p += l.open ? this.legPnl(l, this.env.pricer.mark(l.contract, spot, ts)) : l.pnl; return p; }

  // ---------- transactions ----------
  openTxn(c, spot, ts, bar, why) {
    const legs = (c.def.legs || []).map((s) => this.openLeg(s, spot, ts, c));
    if (!legs.length) return;
    const tx = { id: this.nextId++, caseName: c.name, entryTs: ts, entrySpot: spot, legs, why, minPnl: 0, maxPnl: 0 };
    if (this.env.capitalLimit) { // optional capital limit: skip the trade when the money needed is more than capital plus profit so far
      const need = legs.reduce((a, l) => a + (l.side === 'BUY' ? l.entry * l.qty : (l.contract.kind === 'SPOT' ? l.entry : spot) * l.qty * (l.contract.kind === 'SPOT' ? 1 : 0.12)), 0);
      const have = (this.env.capital || 0) + this.txns.reduce((a, t) => a + (t.pnl || 0), 0);
      if (need > have) { c.count++; this.log(ts, 'skip', `${c.name}: skipped, needs about ${Math.round(need)} but only ${Math.round(have)} is available`); return; }
    }
    c.open = tx; c.count++;
    this.log(ts, 'entry', `${c.name}: entered ${legs.map((l) => `${l.side} ${l.contract.label} @ ${l.entry.toFixed(2)}`).join(', ')}`);
    this.env.onEntry?.(tx, c);
  }
  finishTxn(c, ts, spot, reason) {
    const tx = c.open; if (!tx) return;
    for (const l of tx.legs) if (l.open) this.closeLeg(l, this.env.pricer.mark(l.contract, spot, ts), ts, reason);
    tx.exitTs = ts; tx.exitSpot = spot; tx.exitReason = reason;
    tx.gross = tx.legs.reduce((a, l) => a + l.pnl, 0);
    tx.charges = this.costs.enabled ? this.charges(tx) : 0;
    tx.pnl = tx.gross - tx.charges;
    this.day.realized += tx.pnl;
    this.txns.push(tx); c.open = null; c.exitedBar = this.curBar;
    this.log(ts, 'exit', `${c.name}: exited (${reason}) P&L ${tx.pnl.toFixed(2)}`, { pnl: tx.pnl });
    this.env.onTxn?.(tx);
  }
  charges(tx) {
    const k = this.costs; let total = 0;
    for (const l of tx.legs) {
      const kind = l.contract.kind, buyT = (l.side === 'BUY' ? l.entry : l.exit) * l.qty, sellT = (l.side === 'BUY' ? l.exit : l.entry) * l.qty;
      const exercised = kind === 'OPT' && l.side === 'BUY' && l.exitReason === 'EXPIRY' && l.exit > 0.05;
      const sttPct = kind === 'OPT' ? (exercised ? (k.sttExercisePct ?? k.sttSellPct) : k.sttSellPct) : kind === 'FUT' ? 0.05 : 0.025, exPct = kind === 'OPT' ? k.exchangePct : kind === 'FUT' ? 0.00183 : 0.00297;
      const stampPct = kind === 'OPT' ? k.stampBuyPct : kind === 'FUT' ? 0.002 : 0.003;
      const brokerage = k.brokeragePerOrder * 2, ex = ((buyT + sellT) * exPct) / 100, sebi = ((buyT + sellT) * k.sebiPerCrore) / 1e7;
      const ipft = kind === 'OPT' ? ((buyT + sellT) * (k.ipftPerCrore ?? 50)) / 1e7 : 0;
      total += brokerage + ex + sebi + ipft + (sellT * sttPct) / 100 + (buyT * stampPct) / 100 + ((brokerage + ex + sebi) * k.gstPct) / 100;
    }
    return total;
  }
  allOpen() { return this.cases.filter((c) => c.open); }
  unrealized(spot, ts) { let p = 0; for (const c of this.allOpen()) p += this.txnPnlAt(c.open, spot, ts); return p; }
  dayPnlAt(spot, ts) { let p = this.day.realized; for (const c of this.allOpen()) p += this.txnPnlAt(c.open, spot, ts); return p; }

  // ---------- indicator stops (on the underlying price) ----------
  hasUStop(leg) {
    const sl = leg.spec.sl, tp = leg.spec.tp, tr = leg.spec.trail;
    return (['ATR', 'UPCT', 'UPTS'].includes(sl?.type) && Number(sl.value) > 0) || (['UPCT', 'UPTS'].includes(tp?.type) && Number(tp.value) > 0)
      || (U_TRAIL.has(tr?.unit) && Number(tr.trigger) > 0 && this.features.trailingSL) || ['SUPERTREND', 'CHANDELIER'].includes(leg.spec.trailInd?.type);
  }
  // ATR measured on the option's own (synthetic) premium: each underlying bar is re-priced through the model, then ATR is taken
  premiumAtr(leg, tf, period, ts) {
    const k = `p|${this.curBar}|${leg.contract.label}|${tf}|${period}`; this._hc = this._hc || new Map(); if (this._hc.has(k)) return this._hc.get(k);
    const P = this.env.pricer, bars = this.htfBars(tf, period).map((b) => { const h = P.mark(leg.contract, b.h, ts), l = P.mark(leg.contract, b.l, ts); return { t: b.t, o: P.mark(leg.contract, b.o, ts), h: Math.max(h, l), l: Math.min(h, l), c: P.mark(leg.contract, b.c, ts) }; });
    const a = atrOf(bars, period), v = a.length ? a[a.length - 1] : NaN, r = Number.isFinite(v) ? v : null;
    this._hc.set(k, r); return r;
  }
  // +1 when the leg gains if the underlying rises (long CE, short PE, long future/spot), -1 otherwise
  legDir(leg) {
    const buy = leg.side === 'BUY' ? 1 : -1;
    return leg.contract.kind === 'OPT' ? buy * (leg.contract.optType === 'PE' ? -1 : 1) : buy;
  }
  // completed candles of the stop's own timeframe, built only from bars before the current one (no look-ahead). Cached per bar.
  htfBars(tf, period) {
    const key = `${this.curBar}|${tf}|${period}`; this._hc = this._hc || new Map();
    if (this._hc.size > 64) this._hc.clear();
    if (this._hc.has(key)) return this._hc.get(key);
    const all = this.ctx.candles || [], end = Math.min(this.curBar == null ? all.length : this.curBar, all.length), base = this.interval || 1;
    const t = Math.max(base, Number(tf) || base), ratio = Math.max(1, Math.round(t / base));
    const win = all.slice(Math.max(0, end - (period * 10 + 80) * ratio), end);
    let out = t === base ? win : resample(win, t, base);
    if (t > base && win.length) { const off = minuteOfDay(win[win.length - 1].t) - (9 * 60 + 15) + base; if (off % t !== 0) out = out.slice(0, -1); } // drop the still-forming bar
    this._hc.set(key, out); return out;
  }
  atrNow(tf, period) {
    const k = `a|${this.curBar}|${tf}|${period}`; this._hc = this._hc || new Map(); if (this._hc.has(k)) return this._hc.get(k);
    const bars = this.htfBars(tf, period), a = atrOf(bars, period), v = a.length ? a[a.length - 1] : NaN, r = Number.isFinite(v) ? v : null;
    this._hc.set(k, r); return r;
  }
  stNow(tf, period, mult) {
    const k = `s|${this.curBar}|${tf}|${period}|${mult}`; this._hc = this._hc || new Map(); if (this._hc.has(k)) return this._hc.get(k);
    const bars = this.htfBars(tf, period), st = supertrend(bars, period, mult), i = bars.length - 1;
    const r = i >= 0 && Number.isFinite(st.line[i]) ? { line: st.line[i], dir: st.direction[i] } : null;
    this._hc.set(k, r); return r;
  }
  // returns { spot, why } when the underlying breaches an indicator stop inside `bar`, else null
  underlyingStop(leg, bar) {
    const dir = this.legDir(leg), sl = leg.spec.sl, ti = leg.spec.trailInd;
    const levels = [], tr = leg.spec.trail, tp = leg.spec.tp, es = leg.entrySpot;
    const slDist = sl && Number(sl.value) > 0 ? (sl.type === 'UPCT' ? es * Number(sl.value) / 100 : sl.type === 'UPTS' ? Number(sl.value) : null) : null;
    if (slDist != null) { leg.uBase = es - dir * slDist; levels.push({ lvl: leg.uBase, why: `Underlying stop loss (${sl.type === 'UPCT' ? sl.value + '%' : sl.value + ' pts'} from entry)` }); }
    if (sl?.type === 'ATR' && Number(sl.value) > 0) { // ATR stop: re-measured every bar, so it widens and tightens with volatility
      const a = this.atrNow(Number(sl.tf) || 5, Number(sl.period) || 14);
      if (a != null) { if (leg.uBase == null) leg.uBase = es - dir * Number(sl.value) * a; levels.push({ lvl: leg.entrySpot - dir * Number(sl.value) * a, why: `ATR stop loss (${sl.value} x ATR${sl.period || 14} = ${(Number(sl.value) * a).toFixed(1)} pts)` }); }
    }
    if (U_TRAIL.has(tr?.unit) && Number(tr.trigger) > 0 && this.features.trailingSL && leg.uBase != null) { // trailing in underlying %/points
      const pt = (x) => (tr.unit === 'UPCT' ? es * Number(x) / 100 : Number(x)), trig = pt(tr.trigger), step = pt(tr.step) || trig;
      const fav = dir > 0 ? leg.uExt - es : es - leg.uExt, k = Math.floor(fav / trig);
      if (k > 0) levels.push({ lvl: leg.uBase + dir * k * step, why: `Trailing stop loss (underlying ${tr.unit === 'UPCT' ? tr.trigger + '%' : tr.trigger + ' pts'})` });
    }
    if (ti?.type === 'CHANDELIER') { // best price since entry, held off by N x ATR; never loosens
      const a = this.atrNow(Number(ti.tf) || 5, Number(ti.period) || 22);
      if (a != null) { const l = leg.uExt - dir * (Number(ti.mult) || 3) * a; leg.uLevel = leg.uLevel == null ? l : dir > 0 ? Math.max(leg.uLevel, l) : Math.min(leg.uLevel, l); levels.push({ lvl: leg.uLevel, why: 'Chandelier Exit trailing stop' }); }
    } else if (ti?.type === 'SUPERTREND') { // follows the Supertrend line while it sits on the protective side of price; never loosens
      const st = this.stNow(Number(ti.tf) || 5, Number(ti.period) || 10, Number(ti.mult) || 3);
      if (st && st.dir === dir) { leg.uLevel = leg.uLevel == null ? st.line : dir > 0 ? Math.max(leg.uLevel, st.line) : Math.min(leg.uLevel, st.line); }
      if (leg.uLevel != null) levels.push({ lvl: leg.uLevel, why: 'Supertrend trailing stop' });
    }
    // track the best price since entry for the next bar (after this bar's check, so there is no look-ahead)
    const ext = dir > 0 ? Math.max(leg.uExt, bar.h) : Math.min(leg.uExt, bar.l);
    let res = null;
    if (levels.length) {
      const w = levels.reduce((b, x) => (dir > 0 ? (x.lvl > b.lvl ? x : b) : (x.lvl < b.lvl ? x : b)));
      const hit = dir > 0 ? bar.l <= w.lvl : bar.h >= w.lvl;
      if (hit) res = { spot: dir > 0 ? (bar.o <= w.lvl ? bar.o : w.lvl) : (bar.o >= w.lvl ? bar.o : w.lvl), why: w.why + ' hit' };
    }
    if (!res && ['UPCT', 'UPTS'].includes(tp?.type) && Number(tp.value) > 0) { // target on the underlying (stop is checked first inside the same bar: the cautious order)
      const tl = es + dir * (tp.type === 'UPCT' ? es * Number(tp.value) / 100 : Number(tp.value));
      if (dir > 0 ? bar.h >= tl : bar.l <= tl) res = { spot: dir > 0 ? (bar.o >= tl ? bar.o : tl) : (bar.o <= tl ? bar.o : tl), why: `Underlying target hit (${tp.type === 'UPCT' ? tp.value + '%' : tp.value + ' pts'})`, tp: true };
    }
    leg.uExt = ext;
    return res;
  }

  // ---------- risk management (shared by bars and ticks) ----------
  // bar: {t,o,h,l,c}; ts: time marks are evaluated at
  manageRisk(c, bar, ts) {
    const tx = c.open; if (!tx) return;
    const P = this.env.pricer;
    // 0. indicator stops on the underlying: ATR stop loss, Supertrend / Chandelier trailing stop
    for (const leg of tx.legs) {
      if (!leg.open || !this.hasUStop(leg)) continue;
      const hit = this.underlyingStop(leg, bar);
      if (!hit) continue;
      const gapPx = P.mark(leg.contract, hit.spot, ts), why = hit.tp ? 'TP' : 'SL';
      this.closeLeg(leg, gapPx, ts, why); this.log(ts, 'leg', `${leg.contract.label}: ${hit.why} @ ${leg.exit.toFixed(2)} (underlying ${hit.spot.toFixed(2)})`);
      if (!hit.tp && c.def.moveSlToCost) for (const o of tx.legs) if (o.open) o.slPrice = o.entry;
      this.reenter(c, tx, leg, bar, ts, why);
    }
    // 1. per-leg SL / TP
    for (const leg of tx.legs) {
      if (!leg.open) continue;
      if (leg.spec.sl?.type === 'ATRP' && Number(leg.spec.sl.value) > 0) { // stop = entry -/+ N x ATR of the option premium, re-measured every bar
        const a = this.premiumAtr(leg, Number(leg.spec.sl.tf) || 5, Number(leg.spec.sl.period) || 14, ts);
        if (a != null) leg.slPrice = Math.max(0.05, leg.side === 'BUY' ? leg.entry - Number(leg.spec.sl.value) * a : leg.entry + Number(leg.spec.sl.value) * a);
      }
      if (leg.slPrice == null && leg.tpPrice == null) continue;
      const mH = P.mark(leg.contract, bar.h, ts), mL = P.mark(leg.contract, bar.l, ts), mO = P.mark(leg.contract, bar.o, ts);
      const lo = Math.min(mH, mL, mO), hi = Math.max(mH, mL, mO), buy = leg.side === 'BUY';
      const adverse = buy ? lo : hi, fav = buy ? hi : lo;
      let slHit = leg.slPrice != null && (buy ? adverse <= leg.slPrice : adverse >= leg.slPrice);
      let tpHit = leg.tpPrice != null && (buy ? fav >= leg.tpPrice : fav <= leg.tpPrice);
      let hitTs = ts, gapSl = buy ? mO <= leg.slPrice : mO >= leg.slPrice, gapTp = buy ? mO >= leg.tpPrice : mO <= leg.tpPrice;
      if (bar.sub) {
        // Quantman style minute replay: each minute is read as four prices in a fixed order, open at :14, high at :29, low at :44, close at :59 (of the option's own price)
        slHit = false; tpHit = false;
        const mC = P.mark(leg.contract, bar.c, ts), ticks = [[mO, 14], [Math.max(mH, mL), 29], [Math.min(mH, mL), 44], [mC, 59]];
        for (let k = 0; k < 4; k++) {
          const [px, sec] = ticks[k], tt = bar.t + sec; if (tt <= tx.entryTs) continue;
          const sh = leg.slPrice != null && (buy ? px <= leg.slPrice : px >= leg.slPrice), th = leg.tpPrice != null && (buy ? px >= leg.tpPrice : px <= leg.tpPrice);
          if (sh || th) { slHit = sh; tpHit = !sh && th; hitTs = tt; gapSl = k === 0 && sh; gapTp = k === 0 && th; this.lastHit = tt; break; }
          this.trailTo(leg, px, px);
        }
      }
      if (slHit) {
        const gap = gapSl;
        this.closeLeg(leg, gap ? mO : leg.slPrice, hitTs, 'SL'); this.log(hitTs, 'leg', `${leg.contract.label}: stop loss hit @ ${leg.exit.toFixed(2)}`);
        if (c.def.moveSlToCost) for (const o of tx.legs) if (o.open) o.slPrice = o.entry;
        this.reenter(c, tx, leg, bar, ts, 'SL');
      } else if (tpHit) {
        const gap = gapTp;
        this.closeLeg(leg, gap ? mO : leg.tpPrice, hitTs, 'TP'); this.log(hitTs, 'leg', `${leg.contract.label}: target hit @ ${leg.exit.toFixed(2)}`);
        this.reenter(c, tx, leg, bar, ts, 'TP');
      } else if (!bar.sub) this.trailTo(leg, hi, lo);
    }
    if (!tx.legs.some((l) => l.open)) { this.finishTxn(c, bar.sub ? Math.max(...tx.legs.map((l) => l.exitTs || 0)) : ts, bar.c, tx.legs.some((l) => l.exitReason === 'SL') ? 'SL' : 'TP'); return; }
    // 2. transaction-level SL / TP on net P&L
    const tg = this.targets.txn || {};
    const base = tx.legs.reduce((a, l) => a + l.entry * l.qty, 0), maxQty = Math.max(...tx.legs.map((l) => l.qty));
    const toRs = (cfg) => (!cfg || !(Number(cfg.value) > 0) ? null : cfg.unit === 'RS' ? Number(cfg.value) : cfg.unit === 'PTS' ? Number(cfg.value) * maxQty : (base * Number(cfg.value)) / 100);
    const slRs = toRs(tg.sl), tpRs = toRs(tg.tp);
    if (slRs != null || tpRs != null) {
      const f = (s) => this.txnPnlAt(tx, s, ts);
      const pts = [bar.o, bar.h, bar.l, bar.c];
      const worst = pts.reduce((a, s) => (f(s) < f(a) ? s : a)), best = pts.reduce((a, s) => (f(s) > f(a) ? s : a));
      if (slRs != null && f(worst) <= -slRs) {
        const s = f(bar.o) <= -slRs ? bar.o : bisect((x) => f(x) + slRs, bar.o, worst);
        this.finishTxn(c, ts, s, 'SL'); return;
      }
      if (tpRs != null && f(best) >= tpRs) {
        const s = f(bar.o) >= tpRs ? bar.o : bisect((x) => tpRs - f(x), bar.o, best);
        this.finishTxn(c, ts, s, 'TP'); return;
      }
    }
  }
  // trailing stop loss: moves the stop towards profit as the best price improves (premium points or premium %)
  trailTo(leg, hi, lo) {
    const buy = leg.side === 'BUY';
    if (leg.spec.trail?.trigger > 0 && this.features.trailingSL && leg.spec.trail.unit === 'PTS' && leg.slPrice != null) {
        // trailing in premium points: every `trigger` points of favourable move shifts the stop `step` points towards profit
        if (leg.slBase == null) leg.slBase = leg.slPrice;
        const best = buy ? Math.max(leg.best, hi) : Math.min(leg.best, lo); leg.best = best;
        const k = Math.floor((buy ? best - leg.entry : leg.entry - best) / Number(leg.spec.trail.trigger));
        if (k > leg.trailK) {
          leg.trailK = k; const np = leg.slBase + (buy ? 1 : -1) * k * (Number(leg.spec.trail.step) || Number(leg.spec.trail.trigger));
          if (buy ? np > leg.slPrice : np < leg.slPrice) leg.slPrice = np;
        }
    } else if ((leg.spec.trail?.trigger > 0 && this.features.trailingSL && leg.slPct0 != null && !U_TRAIL.has(leg.spec.trail.unit))) {
        // trailing: every `trigger`% of favourable move shifts the stop by `step`%
        const best = buy ? Math.max(leg.best, hi) : Math.min(leg.best, lo); leg.best = best;
        const move = (buy ? best - leg.entry : leg.entry - best) / leg.entry * 100;
        const k = Math.floor(move / Number(leg.spec.trail.trigger));
        if (k > leg.trailK) {
          leg.trailK = k; const pct = leg.slPct0 - k * (Number(leg.spec.trail.step) || Number(leg.spec.trail.trigger));
          const np = buy ? leg.entry * (1 - pct / 100) : leg.entry * (1 + pct / 100);
          if (buy ? np > leg.slPrice : np < leg.slPrice) leg.slPrice = np;
        }
    }
  }
  reenter(c, tx, leg, bar, ts, why) {
    const on = leg.spec.reentry?.on;
    if (leg.reLeft > 0 && (on === why || on === 'ANY')) {
      const nl = this.openLeg(leg.spec, bar.c, ts, c, leg.reLeft - 1);
      tx.legs.push(nl); this.log(ts, 'leg', `${nl.contract.label}: re-entered @ ${nl.entry.toFixed(2)}`);
    }
  }
  dailyTargets(bar, ts) {
    const d = this.targets.daily || {}, open = this.allOpen();
    const sl = Number(d.sl?.value) > 0 ? Number(d.sl.value) : null, tp = Number(d.tp?.value) > 0 ? Number(d.tp.value) : null;
    if (sl == null && tp == null) return;
    const total = (s) => this.dayPnlAt(s, ts);
    if (sl != null && total(bar.c) <= -sl || (sl != null && open.length && total(bar.l) <= -sl) || (sl != null && open.length && total(bar.h) <= -sl)) {
      this.closeAllNow(ts, bar.c, 'DAILY_SL'); this.day.stopped = true;
    } else if (tp != null && total(bar.c) >= tp) { this.closeAllNow(ts, bar.c, 'DAILY_TP'); this.day.stopped = true; }
  }
  closeAllNow(ts, spot, reason) { for (const c of this.allOpen()) this.finishTxn(c, ts, spot, reason); }

  // ---------- bar loop ----------
  onBar(bar, i) {
    const date = istDate(bar.t), startMin = minuteOfDay(bar.t), closeMin = startMin + this.interval, closeTs = bar.t + this.interval * 60;
    if (date !== this.day.date) { this.day = { date, realized: 0, stopped: false }; for (const c of this.cases) c.count = 0; }
    this.curBar = i;
    const lastBar = closeMin >= MARKET_CLOSE;
    for (const c of this.cases) {
      const tx = c.open; if (!tx) continue;
      // expiry / time exits
      const expiries = tx.legs.filter((l) => l.open && l.contract.expiry).map((l) => l.contract.expiry), firstExp = expiries.sort()[0];
      if (firstExp && date > firstExp) { this.finishTxn(c, bar.t, bar.o, 'EXPIRY'); continue; }
      const dteDays = firstExp ? Math.round((Date.parse(firstExp) - Date.parse(date)) / 86400000) : 99;
      const timeUp = startMin >= this.window.to && (!this.positional || (firstExp && dteDays <= this.exitDte));
      if (timeUp) { this.finishTxn(c, bar.t, bar.o, this.positional ? 'EXIT_BEFORE_EXPIRY' : 'SQUARE_OFF'); continue; }
      if (!this.subRisk) this.manageRisk(c, bar, closeTs);
    }
    if (!this.subRisk) this.dailyTargets(bar, closeTs);
    for (const c of this.cases) {
      const tx = c.open; if (!tx) continue;
      if (c.exit && c.exit(i)) { this.finishTxn(c, closeTs, bar.c, 'EXIT_RULE'); continue; }
      if (lastBar) {
        const firstExp = tx.legs.filter((l) => l.open && l.contract.expiry).map((l) => l.contract.expiry).sort()[0];
        if (!this.positional) this.finishTxn(c, closeTs, bar.c, 'SQUARE_OFF');
        else if (firstExp && firstExp <= date) this.finishTxn(c, closeTs, bar.c, 'EXPIRY');
      }
    }
    // entries
    if (!this.day.stopped) for (const c of this.cases) {
      if (c.open || c.count >= this.maxTxn || c.exitedBar === i) continue;
      if (startMin < this.window.from || startMin >= this.window.to) continue;
      if (c.entry) { if (c.entry(i)) this.openTxn(c, bar.c, closeTs + this.entryLag, bar, 'rule'); }
      else if (c.count === 0) this.openTxn(c, bar.o, bar.t + this.entryLag, bar, 'time');
    }
    // MTM extremes for each open txn (for the "max run-up / drawdown" columns)
    for (const c of this.cases) if (c.open) { const p = this.txnPnlAt(c.open, bar.c, closeTs); c.open.minPnl = Math.min(c.open.minPnl, p); c.open.maxPnl = Math.max(c.open.maxPnl, p); }
  }
  // backtest: replay one 1-minute candle for stop loss / target / daily limits between strategy candles
  minuteRisk(m) {
    const bar = { t: m.t, o: m.o, h: m.h, l: m.l, c: m.c, sub: true }, ts = m.t + 59;
    for (const c of this.cases) if (c.open) this.manageRisk(c, bar, ts);
    this.dailyTargets(bar, ts);
  }
  // live: intrabar price check (stop loss / target / daily limits) between candle closes
  onTick(price, ts) {
    const bar = { t: ts, o: price, h: price, l: price, c: price };
    for (const c of this.cases) if (c.open) this.manageRisk(c, bar, ts);
    this.dailyTargets(bar, ts);
  }
  finalize(spot, ts) { this.closeAllNow(ts, spot, 'END_OF_DATA'); }

  // plain-JSON persistence for forward tests that must survive a restart
  serialize() { return JSON.parse(JSON.stringify({ cases: this.cases.map((c) => ({ open: c.open, count: c.count })), txns: this.txns, events: this.events, nextId: this.nextId, day: this.day })); }
  restore(s) { if (!s) return; s.cases.forEach((x, i) => { if (this.cases[i]) { this.cases[i].open = x.open; this.cases[i].count = x.count; } }); this.txns = s.txns || []; this.events = s.events || []; this.nextId = s.nextId || 1; this.day = s.day || this.day; }
}
