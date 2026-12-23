// Manual paper-trading account (virtual money) for the order ticket / terminal.
import * as I from '../data/instruments.js';
import * as M from '../data/market.js';
import { DEFAULT_COSTS, INDICES } from '../config.js';
import { userDoc, saveUserDoc } from '../routes/auth.js';
import { readDoc } from '../lib/store.js';
import { uid } from '../lib/store.js';

const r2 = (x) => Math.round(x * 100) / 100;
export function account(userId) {
  const doc = userDoc(userId);
  if (!doc.paper) doc.paper = { capital: 1000000, cash: 1000000, positions: {}, orders: [], trades: [], createdAt: Date.now() };
  return doc.paper;
}
const save = (userId) => saveUserDoc(userId);

export function marginFor(inst, side, qty, price) {
  if (side === 'BUY') return price * qty;
  if (inst.type === 'OPT' || inst.type === 'FUT') { const u = INDICES[inst.underlying]?.base || price * 10; return qty * Math.max(price, u * 0.12); } // rough SPAN-like estimate
  return price * qty;
}
function chargesFor(inst, side, qty, price) {
  const k = DEFAULT_COSTS, turn = price * qty, opt = inst.type === 'OPT';
  const stt = side === 'SELL' ? (turn * (opt ? k.sttSellPct : inst.type === 'FUT' ? 0.02 : 0.025)) / 100 : 0;
  const ex = (turn * (opt ? k.exchangePct : 0.003)) / 100, sebi = (turn * k.sebiPerCrore) / 1e7, stamp = side === 'BUY' ? (turn * 0.003) / 100 : 0;
  return k.brokeragePerOrder + stt + ex + sebi + stamp + ((k.brokeragePerOrder + ex + sebi) * k.gstPct) / 100;
}
function applyFill(acc, inst, side, qty, price, userId, note) {
  const sgn = side === 'BUY' ? 1 : -1, p = acc.positions[inst.id] || { instId: inst.id, symbol: inst.symbol, qty: 0, avg: 0, realized: 0, lot: inst.lot };
  const charge = chargesFor(inst, side, qty, price);
  let realized = 0, remaining = qty * sgn;
  if (p.qty !== 0 && Math.sign(p.qty) !== Math.sign(remaining)) {
    const closing = Math.min(Math.abs(p.qty), Math.abs(remaining));
    realized = (price - p.avg) * closing * Math.sign(p.qty);
    p.qty += Math.sign(remaining) * closing; remaining -= Math.sign(remaining) * closing;
    if (p.qty === 0) p.avg = 0;
  }
  if (remaining !== 0) { const total = Math.abs(p.qty) + Math.abs(remaining); p.avg = (p.avg * Math.abs(p.qty) + price * Math.abs(remaining)) / total; p.qty += remaining; }
  p.realized += realized - charge; acc.cash += realized - charge;
  if (side === 'BUY') acc.cash -= 0; // cash is tracked as realised equity; margin is computed live from open positions
  acc.positions[inst.id] = p; if (p.qty === 0) { p.sl = null; p.tp = null; }
  acc.trades.push({ id: uid('t_'), ts: Math.floor(M.now()), instId: inst.id, symbol: inst.symbol, side, qty, price: r2(price), realized: r2(realized - charge), charges: r2(charge), note: note || '' });
  if (acc.trades.length > 2000) acc.trades.shift();
  save(userId); return p;
}
function usedMargin(acc, quotes) {
  let m = 0;
  for (const p of Object.values(acc.positions)) if (p.qty !== 0) { const inst = I.get(p.instId); if (!inst) continue; m += marginFor(inst, p.qty > 0 ? 'BUY' : 'SELL', Math.abs(p.qty), quotes[p.instId]?.ltp ?? p.avg); }
  return m;
}
export async function snapshot(userId) {
  const acc = account(userId), ids = Object.values(acc.positions).filter((p) => p.qty !== 0).map((p) => p.instId);
  const insts = ids.map((i) => I.get(i)).filter(Boolean), q = insts.length ? await M.getQuotes(insts) : {};
  const positions = Object.values(acc.positions).map((p) => { const ltp = q[p.instId]?.ltp ?? p.avg, unreal = p.qty ? (ltp - p.avg) * p.qty : 0; return { ...p, ltp, unrealized: r2(unreal), avg: r2(p.avg), realized: r2(p.realized) }; }).filter((p) => p.qty !== 0 || p.realized !== 0);
  const unreal = positions.reduce((a, p) => a + p.unrealized, 0), margin = usedMargin(acc, q);
  return { capital: acc.capital, cash: r2(acc.cash), equity: r2(acc.cash + unreal), margin: r2(margin), available: r2(acc.cash + unreal - margin), unrealized: r2(unreal), realized: r2(acc.cash - acc.capital), positions, orders: acc.orders.slice(-100).reverse(), trades: acc.trades.slice(-200).reverse() };
}
export async function placeOrder(userId, o) {
  const inst = I.get(o.instId); if (!inst) throw new Error('Instrument not found.');
  const side = o.side === 'SELL' ? 'SELL' : 'BUY', qty = Math.floor(Number(o.qty));
  if (!(qty > 0)) throw new Error('Quantity must be at least 1.');
  if ((inst.type === 'OPT' || inst.type === 'FUT') && qty % (inst.lot || 1) !== 0) throw new Error(`Quantity must be a multiple of the lot size (${inst.lot}).`);
  const acc = account(userId), q = (await M.getQuotes([inst]))[inst.id]; if (!q) throw new Error('No price available for this instrument right now.');
  const type = ['MARKET', 'LIMIT', 'SL', 'SLM'].includes(o.type) ? o.type : 'MARKET';
  const order = { id: uid('o_'), ts: Math.floor(M.now()), instId: inst.id, symbol: inst.symbol, side, qty, type, price: Number(o.price) || null, trigger: Number(o.trigger) || null, sl: Number(o.sl) || null, tp: Number(o.tp) || null, status: 'OPEN' };
  if (type === 'LIMIT' && !order.price) throw new Error('Enter a limit price.');
  if ((type === 'SL' || type === 'SLM') && !order.trigger) throw new Error('Enter a trigger price.');
  const snap = await snapshot(userId), need = marginFor(inst, side, qty, order.price || q.ltp);
  const cur = acc.positions[inst.id]?.qty || 0, reducing = (side === 'SELL' && cur > 0) || (side === 'BUY' && cur < 0);
  if (!reducing && need > snap.available) throw new Error(`Not enough virtual funds. This order needs about ${Math.round(need).toLocaleString('en-IN')} and ${Math.round(snap.available).toLocaleString('en-IN')} is available.`);
  acc.orders.push(order);
  if (type === 'MARKET') fillOrder(userId, acc, order, side === 'BUY' ? q.ask || q.ltp : q.bid || q.ltp);
  save(userId); return order;
}
function fillOrder(userId, acc, order, price) {
  const inst = I.get(order.instId); order.status = 'FILLED'; order.fillPrice = r2(price); order.filledTs = Math.floor(M.now());
  const p = applyFill(acc, inst, order.side, order.qty, price, userId, order.type);
  if (order.sl || order.tp) { p.sl = order.sl || p.sl; p.tp = order.tp || p.tp; }
}
export function cancelOrder(userId, id) { const acc = account(userId), o = acc.orders.find((x) => x.id === id && x.status === 'OPEN'); if (!o) return false; o.status = 'CANCELLED'; save(userId); return true; }
export async function squareOff(userId, instId) {
  const acc = account(userId), targets = Object.values(acc.positions).filter((p) => p.qty !== 0 && (!instId || p.instId === instId));
  for (const p of targets) await placeOrder(userId, { instId: p.instId, side: p.qty > 0 ? 'SELL' : 'BUY', qty: Math.abs(p.qty), type: 'MARKET' });
  return targets.length;
}
export function setBracket(userId, instId, sl, tp) { const p = account(userId).positions[instId]; if (!p || !p.qty) return false; p.sl = Number(sl) || null; p.tp = Number(tp) || null; save(userId); return true; }
export function reset(userId, capital) { const doc = userDoc(userId); const c = Math.max(10000, Number(capital) || 1000000); doc.paper = { capital: c, cash: c, positions: {}, orders: [], trades: [], createdAt: Date.now() }; save(userId); }

// background: pending orders and bracket exits
export function startLoop() {
  setInterval(async () => {
    try {
      for (const u of readDoc('users', { users: [] }).users) {
        const acc = userDoc(u.id).paper; if (!acc) continue;
        const pend = acc.orders.filter((o) => o.status === 'OPEN'), held = Object.values(acc.positions).filter((p) => p.qty !== 0 && (p.sl || p.tp));
        if (!pend.length && !held.length) continue;
        const insts = [...new Set([...pend.map((o) => o.instId), ...held.map((p) => p.instId)])].map((i) => I.get(i)).filter(Boolean);
        const q = await M.asUser(u.id, () => M.getQuotes(insts));
        for (const o of pend) {
          const x = q[o.instId]; if (!x) continue; const ltp = x.ltp, buy = o.side === 'BUY';
          const hit = o.type === 'LIMIT' ? (buy ? ltp <= o.price : ltp >= o.price) : o.type === 'SLM' ? (buy ? ltp >= o.trigger : ltp <= o.trigger) : (buy ? ltp >= o.trigger && ltp >= (o.price ?? 0) : ltp <= o.trigger);
          if (hit) fillOrder(u.id, acc, o, o.type === 'LIMIT' ? o.price : ltp);
        }
        for (const p of held) {
          const x = q[p.instId]; if (!x) continue; const long = p.qty > 0, ltp = x.ltp;
          const slHit = p.sl && (long ? ltp <= p.sl : ltp >= p.sl), tpHit = p.tp && (long ? ltp >= p.tp : ltp <= p.tp);
          if (slHit || tpHit) { const inst = I.get(p.instId); applyFill(acc, inst, long ? 'SELL' : 'BUY', Math.abs(p.qty), ltp, u.id, slHit ? 'Stop loss' : 'Target'); }
        }
      }
    } catch { /* retry next second */ }
  }, 1000);
}
