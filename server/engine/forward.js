// Forward testing: runs a saved strategy against the live (or simulated) feed with virtual money.
// Same StrategyRunner as the backtest, so results are comparable.
import { INDICES, DEFAULT_COSTS } from '../config.js';
import * as I from '../data/instruments.js';
import * as M from '../data/market.js';
import { computeAll, istDate } from '../lib/indicators.js';
import { prepareDef } from './backtest.js';
import { StrategyRunner } from './runner.js';
import { ModelPricer } from './pricer.js';
import { buildResult } from './metrics.js';
import { readDoc, saveDoc, uid } from '../lib/store.js';
import { userDoc, saveUserDoc } from '../routes/auth.js';
import { buildChain } from '../lib/optionchain.js';
import { expiryFor } from '../lib/expiry.js';
import { describeRules } from './rules.js';
import { buildExtras } from './extras.js';

// Prices options from real (or simulated) quotes when we have them, otherwise falls back to the model.
class QuotePricer extends ModelPricer {
  constructor(opts) { super(opts); this.cache = new Map(); }
  premium(optType, spot, strike, expiry, ts) {
    const c = I.optionContract(this.key, expiry, strike, optType);
    const q = c && this.cache.get(c.id);
    return q != null ? q : super.premium(optType, spot, strike, expiry, ts);
  }
  atmIv(ts) { return super.atmIv(ts); }
}

const live = new Map(); // id -> ForwardTest

export class ForwardTest {
  constructor(rec) {
    this.rec = rec; this.def = rec.def; this.key = this.def.underlying || 'NIFTY';
    this.inst = I.underlyingInst(this.key); this.def = prepareDef(this.def); this.interval = Number(this.def.interval) || 5;
    this.pricer = new QuotePricer({ key: this.key, iv: { mode: 'FIXED', value: 14, skew: 0.8 }, lot: I.lotFor(this.key) });
    this.runner = new StrategyRunner(this.def, { key: this.key, interval: this.interval, pricer: this.pricer, costs: this.def.costs || DEFAULT_COSTS, slippagePct: this.def.slippagePct ?? 0, lotSize: I.lotFor(this.key), onEvent: () => { this.dirty = true; } });
    this.runner.restore(rec.state);
    this.lastIdx = rec.lastBarTs ?? 0; this.nextCheck = 0; this.busy = false; this.lastPrice = null; this.dirty = false; this.error = null; this.lastSave = 0;
  }
  async prefetchOptions(spot, ts) {
    // Refresh premiums for open contracts and for the strikes a new entry could pick
    const ids = new Set(), need = [];
    for (const c of this.runner.cases) {
      if (c.open) for (const l of c.open.legs) if (l.open && l.contract.kind === 'OPT') need.push(I.optionContract(this.key, l.contract.expiry, l.contract.strike, l.contract.optType));
      for (const l of c.def.legs || []) if (l.segment === 'OPTION' && !c.open) {
        const exp = expiryFor(this.key, istDate(ts), l.expiry || 'CURRENT_WEEK');
        const step = I.stepFor(this.key, spot), atm = Math.round(spot / step) * step, span = ['PREMIUM_NEAREST', 'PREMIUM_GTE', 'PREMIUM_LTE', 'PCT_SPOT_PREMIUM', 'DELTA'].includes(l.strike?.type) ? 25 : 6 + (Number(l.strike?.steps) || 0);
        for (let k = -span; k <= span; k++) need.push(I.optionContract(this.key, exp, atm + k * step, l.optType === 'PE' ? 'PE' : 'CE'));
      }
    }
    const list = need.filter((x) => x && !ids.has(x.id) && ids.add(x.id)).slice(0, M.isLive() ? 100 : 400);
    if (!list.length) return;
    const q = await M.getQuotes(list);
    for (const [id, x] of Object.entries(q)) if (x?.ltp > 0) this.pricer.cache.set(id, x.ltp);
  }
  async step() {
    if (this.busy || this.rec.status !== 'running') return; this.busy = true;
    try {
      const now = M.now(), inst = this.inst;
      const spotQ = (await M.getQuotes([inst]))[inst.id]; if (!spotQ) return;
      this.lastPrice = spotQ.ltp;
      const mkt = M.marketStatus();
      if (!mkt.open && !mkt.simulated) return;
      const openLegs = this.runner.allOpen().length > 0;
      if (openLegs || this.needPrefetch) { await this.prefetchOptions(spotQ.ltp, now); }
      if (openLegs) { this.runner.onTick(spotQ.ltp, now); }
      if (now >= this.nextCheck) {
        const barsPerDay = Math.max(1, Math.floor(375 / this.interval)), warm = Math.min(500, Math.max(8, Math.ceil(900 / barsPerDay) * 1.6)) * 86400;
        const candles = await M.getCandles(inst, this.interval, now - warm, now);
        if (candles.length > 30) {
          const ind = computeAll(this.def.indicators, candles, this.interval);
          const extra = await buildExtras(this.def, { key: this.key, inst, candles, interval: this.interval, deps: { getCandles: M.getCandles, getOi: M.getOi, sourceName: M.isLive() ? 'live' : 'demo' } }).catch(() => null);
          this.runner.setData(candles, ind, extra);
          await this.prefetchOptions(candles.at(-1).c, now);
          for (let i = 0; i < candles.length; i++) {
            if (candles[i].t <= this.lastIdx) continue;
            if (this.lastIdx === 0 && candles[i].t < (this.rec.startedAt || 0) - this.interval * 60) { this.lastIdx = candles[i].t; continue; } // never trade history before deployment
            this.runner.onBar(candles[i], i); this.lastIdx = candles[i].t;
          }
          this.nextCheck = candles.at(-1).t + this.interval * 120 + (mkt.simulated ? 0 : 3);
        } else this.nextCheck = now + 5;
      }
      this.error = null;
    } catch (e) { this.error = e.message; }
    finally { this.busy = false; this.persist(); }
  }
  persist(force = false) {
    const t = Date.now();
    if (!force && !this.dirty && t - this.lastSave < 30000) return;
    this.rec.state = this.runner.serialize(); this.rec.lastBarTs = this.lastIdx; this.rec.updatedAt = t; this.lastSave = t; this.dirty = false;
    saveUserDoc(this.rec.userId);
  }
  snapshot(full = false) {
    const r = this.runner, now = M.now(), spot = this.lastPrice ?? 0;
    const open = r.allOpen().map((c) => ({ case: c.name, entryTs: c.open.entryTs, pnl: r.txnPnlAt(c.open, spot, now), legs: c.open.legs.map((l) => ({ label: l.contract.label, side: l.side, qty: l.qty, entry: l.entry, open: l.open, ltp: l.open ? r.env.pricer.mark(l.contract, spot, now) : l.exit, pnl: l.open ? r.legPnl(l, r.env.pricer.mark(l.contract, spot, now)) : l.pnl, sl: l.slPrice, tp: l.tpPrice, reason: l.exitReason })) }));
    const realized = r.txns.reduce((a, t) => a + t.pnl, 0), unreal = open.reduce((a, o) => a + o.pnl, 0) - open.reduce((a, o) => a + o.legs.filter((l) => !l.open).reduce((x, l) => x + l.pnl, 0), 0);
    const base = { id: this.rec.id, name: this.rec.name, status: this.rec.status, startedAt: this.rec.startedAt, underlying: this.key, interval: this.interval, spot, simulated: M.marketStatus().simulated, error: this.error, realized, unrealized: unreal, total: realized + unreal, trades: r.txns.length, open, events: r.events.slice(-60).reverse(), rules: (this.def.cases || []).map((c) => ({ name: c.name, entry: describeRules(c.entry, this.def.indicators), exit: describeRules(c.exit, this.def.indicators) })) };
    if (full) { const res = buildResult(r.txns, { capital: Number(this.def.capital) || 500000, from: this.rec.startedAt, underlying: INDICES[this.key]?.name || this.key }); base.result = res; }
    return base;
  }
}

export function deployForward(userId, name, def) {
  const doc = userDoc(userId);
  const rec = { id: uid('f_'), userId, name: name || `${def.underlying} forward test`, def, status: 'running', startedAt: Math.floor(M.now()), state: null, lastBarTs: 0 };
  doc.forward.push(rec); saveUserDoc(userId, true);
  live.set(rec.id, new ForwardTest(rec)); return rec.id;
}
export function getForward(id, userId) { const f = live.get(id); return f && f.rec.userId === userId ? f : null; }
export function listForward(userId) { return [...live.values()].filter((f) => f.rec.userId === userId).map((f) => f.snapshot()); }
export function setStatus(id, userId, status) {
  const f = getForward(id, userId); if (!f) return false;
  if (status === 'stopped') { const spot = f.lastPrice; if (spot && f.runner.allOpen().length) f.runner.closeAllNow(M.now(), spot, 'STOPPED_BY_USER'); }
  f.rec.status = status; f.persist(true); return true;
}
export function removeForward(id, userId) {
  const f = getForward(id, userId); if (!f) return false;
  live.delete(id); const doc = userDoc(userId); doc.forward = doc.forward.filter((x) => x.id !== id); saveUserDoc(userId, true); return true;
}
export function restoreAll() {
  const users = readDoc('users', { users: [] }).users;
  for (const u of users) for (const rec of userDoc(u.id).forward || []) { try { live.set(rec.id, new ForwardTest(rec)); } catch { /* unusable definition */ } }
}
let started = false;
export function startLoop() {
  if (started) return; started = true;
  setInterval(() => { for (const f of live.values()) M.asUser(f.rec.userId, () => f.step()); }, 1000);
}
