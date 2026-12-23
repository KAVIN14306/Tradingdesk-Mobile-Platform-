// Algo automation: deploy a saved strategy so it trades automatically (paper or real) with
// risk limits, scheduling and an audit trail. Reuses the ForwardTest engine and additionally
// routes every entry/exit through the paper or live trading engine.
import { ForwardTest } from './forward.js';
import * as Paper from './paper.js';
import * as Live from './live.js';
import * as I from '../data/instruments.js';
import * as M from '../data/market.js';
import { istDate } from '../lib/indicators.js';
import { userDoc, saveUserDoc } from '../routes/auth.js';
import { readDoc, uid } from '../lib/store.js';

const algos = new Map(); // id -> AlgoTest
const nowSec = () => Math.floor(M.now());

export class AlgoTest extends ForwardTest {
  constructor(rec) {
    super(rec);
    this.algoRec = rec;
    this.risk = rec.risk || {};
    this.schedule = rec.schedule || {};
    this.real = !!rec.real;
    this.audit = Array.isArray(rec.audit) ? rec.audit : [];
    this.eng = this.real ? Live : Paper;
    const origOnEvent = this.runner.env.onEvent;
    this.runner.env.onEvent = (e) => { try { origOnEvent?.(e); } catch {} this.audit.push({ ts: nowSec(), type: e?.type || 'event', text: e?.text || '' }); if (this.audit.length > 500) this.audit.shift(); };
    this.runner.env.onEntry = (tx) => { this.handleEntry(tx).catch((e) => { this.error = e.message; this.audit.push({ ts: nowSec(), type: 'order-error', text: `Entry order failed: ${e.message}` }); }); };
    const origOnTxn = this.runner.env.onTxn;
    this.runner.env.onTxn = (tx) => { try { origOnTxn?.(tx); } catch {} this.handleExit(tx).catch((e) => { this.error = e.message; this.audit.push({ ts: nowSec(), type: 'order-error', text: `Exit order failed: ${e.message}` }); }); };
  }
  resolveInstId(contract) {
    if (!contract) return null;
    if (contract.id) return contract.id;
    if (contract.kind === 'SPOT') return this.inst?.id || null;
    if (contract.kind === 'FUT') {
      const futs = I.futuresOf(this.inst);
      const exact = contract.expiry && futs.find((f) => f.expiry === contract.expiry)?.inst;
      return (exact || I.nearFuture(this.inst, contract.expiry || istDate(M.now())))?.id || null;
    }
    if (contract.kind === 'OPT') {
      return I.optionContract(this.key, contract.expiry, contract.strike, contract.optType)?.id || null;
    }
    return null;
  }
  async handleEntry(tx) {
    for (const leg of tx.legs || []) {
      const instId = this.resolveInstId(leg.contract);
      if (!instId) {
        this.audit.push({ ts: nowSec(), type: 'order-error', text: `Entry ${leg.contract?.label || 'leg'}: Instrument not found.` });
        continue;
      }
      try {
        await this.eng.placeOrder(this.algoRec.userId, { instId, side: leg.side, qty: leg.qty, type: 'MARKET' });
        leg.entryOrderSent = true;
      } catch (e) {
        this.audit.push({ ts: nowSec(), type: 'order-error', text: `Entry ${leg.contract.label}: ${e.message}` });
      }
    }
  }
  async handleExit(tx) {
    for (const leg of tx.legs || []) {
      if (leg.open || leg.exitOrderSent) continue;
      const instId = this.resolveInstId(leg.contract);
      if (!instId) {
        this.audit.push({ ts: nowSec(), type: 'order-error', text: `Exit ${leg.contract?.label || 'leg'}: Instrument not found.` });
        continue;
      }
      const side = leg.side === 'BUY' ? 'SELL' : 'BUY';
      leg.exitOrderSent = true;
      try {
        await this.eng.placeOrder(this.algoRec.userId, { instId, side, qty: leg.qty, type: 'MARKET' });
      } catch (e) {
        leg.exitOrderSent = false;
        this.audit.push({ ts: nowSec(), type: 'order-error', text: `Exit ${leg.contract.label}: ${e.message}` });
      }
    }
  }
  inSchedule(tSec) {
    const s = this.schedule || {};
    if (!s.enabled) return true;
    const ist = new Date(tSec * 1000 + 5.5 * 3600 * 1000);
    const day = ist.getUTCDay();
    if (Array.isArray(s.days) && s.days.length && !s.days.includes(day)) return false;
    const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
    const [fh, fm] = String(s.from || '09:15').split(':').map((x) => Number(x) || 0);
    const [th, tm] = String(s.to || '15:14').split(':').map((x) => Number(x) || 0);
    return mins >= fh * 60 + fm && mins <= th * 60 + tm;
  }
  async step() {
    if (!this.inSchedule(M.now())) return;
    await super.step();
    const snap = this.snapshot();
    const total = (snap.realized || 0) + (snap.unrealized || 0);
    const maxLoss = Number(this.risk.maxLoss);
    const maxProfit = Number(this.risk.maxProfit);
    if (Number.isFinite(maxLoss) && maxLoss > 0 && total <= -maxLoss) { await this.stop('MAX_LOSS'); return; }
    if (Number.isFinite(maxProfit) && maxProfit > 0 && total >= maxProfit) { await this.stop('MAX_PROFIT'); return; }
    // schedule end square-off
    const ist = new Date(M.now() * 1000 + 5.5 * 3600 * 1000);
    const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
    const [th, tm] = String(this.schedule?.to || '15:14').split(':').map((x) => Number(x) || 0);
    if (this.schedule?.enabled && mins >= th * 60 + tm && this.runner.allOpen().length) {
      const spot = this.lastPrice;
      if (spot) this.runner.closeAllNow(M.now(), spot, 'SCHEDULE_END');
      this.persist(true);
    }
  }
  async stop(reason) {
    if (this.rec.status !== 'running' && this.rec.status !== 'paused') return;
    const spot = this.lastPrice;
    const open = this.runner.allOpen();
    if (spot && open.length) {
      const closing = open.map((c) => c.open);
      this.runner.closeAllNow(M.now(), spot, reason || 'STOPPED');
      // Wait for only this algo's exit orders instead of wiping unrelated account positions.
      for (const tx of closing) await this.handleExit(tx);
    }
    this.rec.status = 'stopped';
    this.audit.push({ ts: nowSec(), type: 'stop', text: `Stopped: ${reason || 'manual'}` });
    this.persist(true);
  }
  persist(force = false) {
    this.algoRec.state = this.runner.serialize();
    this.algoRec.lastBarTs = this.lastIdx;
    this.algoRec.updatedAt = Date.now();
    this.algoRec.audit = this.audit;
    this.rec.state = this.algoRec.state;
    this.rec.lastBarTs = this.algoRec.lastBarTs;
    this.rec.updatedAt = this.algoRec.updatedAt;
    saveUserDoc(this.algoRec.userId);
  }
  snapshot(full = false) {
    const s = super.snapshot(full);
    return { ...s, algo: true, real: this.real, risk: this.risk, schedule: this.schedule, audit: (this.audit || []).slice(-50).reverse() };
  }
}

export function deployAlgo(userId, { name, def, real, risk, schedule } = {}) {
  const doc = userDoc(userId);
  if (!Array.isArray(doc.algos)) doc.algos = [];
  const rec = { id: uid('a_'), userId, name: name || `${def?.underlying || 'NIFTY'} algo`, def, real: !!real, risk: risk || {}, schedule: schedule || {}, status: 'running', startedAt: Math.floor(M.now()), state: null, lastBarTs: 0, audit: [], orders: [] };
  doc.algos.push(rec);
  saveUserDoc(userId, true);
  const a = new AlgoTest(rec);
  algos.set(rec.id, a);
  return rec.id;
}

export function getAlgo(id, userId) { const a = algos.get(id); return a && a.algoRec.userId === userId ? a : null; }
export function listAlgos(userId) { return [...algos.values()].filter((a) => a.algoRec.userId === userId).map((a) => a.snapshot()); }
export function setStatus(id, userId, status) {
  const a = getAlgo(id, userId); if (!a) return false;
  if (status === 'stopped') a.stop('STOPPED_BY_USER');
  else { a.rec.status = status; a.persist(true); }
  return true;
}
export function removeAlgo(id, userId) {
  const a = getAlgo(id, userId); if (!a) return false;
  a.stop('REMOVED');
  algos.delete(id);
  const doc = userDoc(userId);
  doc.algos = (doc.algos || []).filter((x) => x.id !== id);
  saveUserDoc(userId, true);
  return true;
}
export function restoreAll() {
  const users = readDoc('users', { users: [] }).users;
  for (const u of users) for (const rec of userDoc(u.id).algos || []) {
    try { if (rec.status === 'running' || rec.status === 'paused') algos.set(rec.id, new AlgoTest(rec)); } catch {}
  }
}
let started = false;
export function startLoop() {
  if (started) return; started = true;
  setInterval(() => { for (const a of algos.values()) if (a.rec.status === 'running') M.asUser(a.rec.userId, () => a.step()).catch(() => {}); }, 2000);
}
