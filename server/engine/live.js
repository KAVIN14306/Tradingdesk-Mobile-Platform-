// REAL-MONEY trading through Angel One SmartAPI. It exposes the same functions as engine/paper.js so the API routes can
// switch between the two. Safety rules, all enforced here on the server (not just in the UI):
//   * admin only (the broker account belongs to the server owner), live data mode on, broker session connected
//   * real mode is held in memory only: it ends when the server restarts or after 12 hours, never persists
//   * every order is checked against a maximum order value (Settings) before it is sent
//   * orders are sent once, never retried automatically
// NOTE: written from the SmartAPI documentation and not exercised against a real account. Test with 1 lot or less first.
import * as I from '../data/instruments.js';
import * as M from '../data/market.js';
import { dhanKeyOf } from '../data/dhan.js';
import { scope, scopeById } from '../data/brokers.js';
import { readDoc } from '../lib/store.js';

// Each user trades through their own broker session (and static IP); the admin keeps the server's own broker settings.
const roleOf = (userId) => readDoc('users', { users: [] }).users.find((u) => u.id === userId)?.role || 'user';
const S = (userId) => scopeById(userId, roleOf(userId));

const SESSION_MS = 12 * 3600 * 1000;
const real = new Map(); // userId -> expiry ms
export const DEFAULT_MAX_ORDER_VALUE = 500000;
export const maxOrderValue = () => Number(M.settings().realMaxOrderValue) || DEFAULT_MAX_ORDER_VALUE;

export function isReal(userId) { const t = real.get(userId); if (!t) return false; if (Date.now() > t || !M.isLive()) { real.delete(userId); return false; } return true; }
export function modeInfo(userId, user) {
  const live = M.isLive(), admin = user?.role === 'admin', sc = scope(user || { id: userId, role: 'user' }), ex = sc.exec();
  const reason = !live ? (admin ? 'Switch Settings > Market data to Angel One (live) first.' : 'Live market data is not switched on yet. Ask the admin to switch Settings > Market data to Angel One (live).')
    : !admin && !sc.localIp ? 'No static IP is assigned to your account yet. Ask the admin to add IPs to the pool, then open Settings.'
    : ex === 'none' ? 'The order broker is inactive while market data is the simulator. Switch Market data to Angel One or Dhan first.'
    : ex === 'dhan' ? (!sc.hasDhan() ? 'Add your Dhan details in Settings first.' : null)
    : !sc.hasAngel() ? (admin ? 'Add your Angel One credentials in Settings first (they supply the market data).' : 'Add your Angel One details in Settings first.') : null;
  return { mode: isReal(userId) ? 'real' : 'paper', canGoReal: !reason, reason, expiresAt: real.get(userId) || null, maxOrderValue: maxOrderValue(), brokerConnected: ex === 'dhan' ? !!sc.dhan.status.connected : !!sc.angel.status.connected, execBroker: ex, execBrokerName: ex === 'dhan' ? 'Dhan' : ex === 'none' ? 'Inactive' : 'Angel One' };
}
export async function enable(userId) { const sc = S(userId); if (sc.exec() === 'none') throw new Error('The order broker is inactive while market data is the simulator. Switch Market data to Angel One or Dhan first.'); if (sc.exec() === 'dhan') { await sc.dhan.testConnection(); await sc.dhan.loadMaster(); } else await sc.angel.ensure(); real.set(userId, Date.now() + SESSION_MS); }
export function disable(userId) { real.delete(userId); }
export function disableAll() { real.clear(); } // switching the order broker ends every real-mode session

const PRODUCTS = new Set(['INTRADAY', 'CARRYFORWARD', 'DELIVERY']);
const num = (x, d = 0) => { const n = Number(x); return Number.isFinite(n) ? n : d; };
const r2 = (x) => Math.round(x * 100) / 100;

export async function placeOrder(userId, o) {
  if (!isReal(userId)) throw new Error('Real mode is off.');
  const sc = S(userId), { angel, dhan } = sc;
  if (sc.exec() === 'none') throw new Error('The order broker is inactive while market data is the simulator, so no real order was sent.');
  const inst = I.get(o.instId); if (!inst || inst.demo || !inst.token) throw new Error('This instrument cannot be traded for real (no broker token).');
  const side = o.side === 'SELL' ? 'SELL' : 'BUY', qty = Math.floor(num(o.qty));
  if (!(qty > 0)) throw new Error('Quantity must be at least 1.');
  if ((inst.type === 'OPT' || inst.type === 'FUT') && qty % (inst.lot || 1) !== 0) throw new Error(`Quantity must be a multiple of the lot size (${inst.lot}).`);
  if (o.sl || o.tp) throw new Error('Attached stop loss and target are not available for real orders. Place a separate stop-loss order instead.');
  const type = ['MARKET', 'LIMIT', 'SL', 'SLM'].includes(o.type) ? o.type : 'MARKET';
  const deriv = ['NFO', 'BFO', 'MCX', 'CDS'].includes(inst.exch);
  let product = PRODUCTS.has(o.product) ? o.product : 'INTRADAY';
  if (product === 'DELIVERY' && deriv) throw new Error('Delivery is for shares only. Use Intraday or Carry forward for futures and options.');
  if (product === 'CARRYFORWARD' && !deriv) throw new Error('Carry forward is for futures and options. Use Delivery or Intraday for shares.');
  const price = num(o.price), trigger = num(o.trigger);
  if (type === 'LIMIT' && !(price > 0)) throw new Error('Enter a limit price.');
  if ((type === 'SL' || type === 'SLM') && !(trigger > 0)) throw new Error('Enter a trigger price.');
  if (type === 'SL' && !(price > 0)) throw new Error('Enter a limit price for the stop-loss limit order.');
  const q = (await M.getQuotes([inst]))[inst.id], ref = price || trigger || q?.ltp;
  if (!ref) throw new Error('No price available for this instrument right now.');
  const value = ref * qty;
  if (value > maxOrderValue()) throw new Error(`Order value ${Math.round(value).toLocaleString('en-IN')} is above your safety limit of ${Math.round(maxOrderValue()).toLocaleString('en-IN')}. Raise the limit in Settings if this is intended.`);
  const body = {
    variety: type === 'SL' || type === 'SLM' ? 'STOPLOSS' : 'NORMAL', tradingsymbol: inst.symbol, symboltoken: String(inst.token), transactiontype: side, exchange: inst.exch,
    ordertype: { MARKET: 'MARKET', LIMIT: 'LIMIT', SL: 'STOPLOSS_LIMIT', SLM: 'STOPLOSS_MARKET' }[type], producttype: product, duration: 'DAY',
    price: String(type === 'MARKET' || type === 'SLM' ? 0 : price), squareoff: '0', stoploss: '0', quantity: String(qty),
  };
  if (type === 'SL' || type === 'SLM') body.triggerprice = String(trigger);
  if (sc.exec() === 'dhan') {
    const rec = await dhan.resolve(inst);
    const d = await dhan.placeOrder(dhan.buildOrder(rec, { side, qty, type, product, price, trigger }));
    return { id: d?.orderId || 'sent', ts: Math.floor(Date.now() / 1000), instId: inst.id, symbol: inst.symbol, side, qty, type, price: price || null, trigger: trigger || null, status: 'OPEN', real: true, broker: 'Dhan' };
  }
  const d = await angel.placeOrder(body);
  return { id: d?.orderid || d?.uniqueorderid || 'sent', ts: Math.floor(Date.now() / 1000), instId: inst.id, symbol: inst.symbol, side, qty, type, price: price || null, trigger: trigger || null, status: 'OPEN', real: true };
}

const STATUS = (s) => { const x = String(s || '').toLowerCase(); return x.includes('complete') ? 'FILLED' : x.includes('cancel') ? 'CANCELLED' : x.includes('reject') ? 'REJECTED' : 'OPEN'; };
export async function snapshot(userId) {
  const { angel, dhan, exec } = S(userId);
  if (exec() === 'dhan') return dhanSnapshot(dhan);
  const [pos, book, rms] = await Promise.all([angel.positions().catch(() => null), angel.orderBook().catch(() => null), angel.funds().catch(() => null)]);
  const positions = (pos || []).map((p) => {
    const qty = num(p.netqty), avg = num(p.avgnetprice || p.netprice || (qty >= 0 ? p.buyavgprice : p.sellavgprice)), ltp = num(p.ltp, avg), unreal = qty ? (ltp - avg) * qty : num(p.unrealised);
    return { instId: `${p.exchange}:${p.symboltoken}`, symbol: p.tradingsymbol, qty, avg: r2(avg), ltp, unrealized: r2(qty ? unreal : 0), realized: r2(num(p.realised)), lot: num(p.lotsize, 1), product: p.producttype, exch: p.exchange, token: p.symboltoken, sl: null, tp: null };
  }).filter((p) => p.qty !== 0 || p.realized !== 0);
  const orders = (book || []).map((b) => ({ id: b.orderid, ts: Date.parse(String(b.updatetime || b.exchorderupdatetime || '').replace(' ', 'T') + '+05:30') / 1000 || null, instId: `${b.exchange}:${b.symboltoken}`, symbol: b.tradingsymbol, side: b.transactiontype, qty: num(b.quantity), type: b.ordertype, price: num(b.price) || null, trigger: num(b.triggerprice) || null, fillPrice: num(b.averageprice) || undefined, status: STATUS(b.orderstatus || b.status), reason: b.text || '', variety: b.variety })).reverse();
  const trades = orders.filter((o) => o.status === 'FILLED').map((o) => ({ id: o.id, ts: o.ts, instId: o.instId, symbol: o.symbol, side: o.side, qty: o.qty, price: o.fillPrice ?? o.price, realized: 0, charges: 0 }));
  const unreal = positions.reduce((a, p) => a + p.unrealized, 0), cash = num(rms?.availablecash), net = num(rms?.net, cash), used = num(rms?.utiliseddebits);
  return { real: true, capital: r2(net), cash: r2(cash), equity: r2(net + num(rms?.m2munrealized)), margin: r2(used), available: r2(cash), unrealized: r2(unreal), realized: r2(num(rms?.m2mrealized)), positions, orders: orders.slice(0, 100), trades: trades.slice(0, 200), brokerError: !pos && !book && !rms ? 'Could not read your Angel One account right now.' : null };
}
export async function cancelOrder(userId, id) {
  if (!isReal(userId)) throw new Error('Real mode is off.');
  const { angel, dhan, exec } = S(userId);
  if (exec() === 'dhan') { await dhan.cancelOrder(id); return true; }
  const b = (await angel.orderBook().catch(() => [])) || [], row = b.find((x) => x.orderid === id);
  await angel.cancelOrder(id, row?.variety || 'NORMAL'); return true;
}
export async function squareOff(userId, instId) {
  if (!isReal(userId)) throw new Error('Real mode is off.');
  const { angel, dhan, exec } = S(userId);
  if (exec() === 'dhan') return dhanSquareOff(dhan, instId);
  const pos = ((await angel.positions().catch(() => [])) || []).filter((p) => num(p.netqty) !== 0 && (!instId || `${p.exchange}:${p.symboltoken}` === instId));
  for (const p of pos) {
    const qty = num(p.netqty), inst = I.get(`${p.exchange}:${p.symboltoken}`) || { exch: p.exchange, token: p.symboltoken, symbol: p.tradingsymbol };
    await angel.placeOrder({ variety: 'NORMAL', tradingsymbol: inst.symbol, symboltoken: String(inst.token), transactiontype: qty > 0 ? 'SELL' : 'BUY', exchange: inst.exch, ordertype: 'MARKET', producttype: p.producttype || 'INTRADAY', duration: 'DAY', price: '0', squareoff: '0', stoploss: '0', quantity: String(Math.abs(qty)) });
  }
  return pos.length;
}
export function setBracket() { throw new Error('Stop loss and target prices are not available on real positions. Place a stop-loss order from the order ticket.'); }
export function reset() { throw new Error('The account cannot be reset in real mode. Switch to paper mode first.'); }

// ---------------- Dhan execution ----------------
const D_STATUS = (s) => { const x = String(s || '').toUpperCase(); return x === 'TRADED' ? 'FILLED' : x === 'CANCELLED' || x === 'EXPIRED' ? 'CANCELLED' : x === 'REJECTED' ? 'REJECTED' : 'OPEN'; };
const D_PRODUCT = { MARGIN: 'CARRYFORWARD', CNC: 'DELIVERY', INTRADAY: 'INTRADAY' };
let revCache = { n: -1, map: new Map() };
// TradingDesk instrument that matches a Dhan security (so chart, P&L and square-off use the same ids as everywhere else).
function angelInstFor(rec) {
  if (revCache.n !== I.byId.size) { const map = new Map(); for (const i of I.byId.values()) { if (i.demo) continue; const k = dhanKeyOf(i); if (k) map.set(k, i); } revCache = { n: I.byId.size, map }; }
  return rec?.key ? revCache.map.get(rec.key) || null : null;
}
const dhanTs = (t) => { const v = Date.parse(String(t || '').replace(' ', 'T') + '+05:30') / 1000; return Number.isFinite(v) ? v : null; };
async function dhanSnapshot(dhan) {
  const [pos, book, fl] = await Promise.all([dhan.positions().catch((e) => ({ err: e })), dhan.orderBook().catch((e) => ({ err: e })), dhan.funds().catch((e) => ({ err: e }))]);
  const ok = (x) => Array.isArray(x) || (x && !x.err);
  await dhan.loadMaster().catch(() => null);
  const rows = Array.isArray(pos) ? pos : [];
  const insts = rows.map((p) => { const rec = dhan.master?.bySec.get(`${p.exchangeSegment}|${p.securityId}`); return rec ? angelInstFor(rec) : null; });
  const quotes = insts.some(Boolean) ? await M.getQuotes(insts.filter(Boolean)).catch(() => ({})) : {};
  const positions = rows.map((p, i) => {
    const qty = num(p.netQty), inst = insts[i], avg = num(qty > 0 ? p.buyAvg : qty < 0 ? p.sellAvg : p.costPrice, num(p.costPrice));
    const ltp = num(inst ? quotes[inst.id]?.ltp : null, avg), unreal = qty ? (ltp - avg) * qty * (num(p.multiplier, 1) || 1) : 0;
    return { instId: inst?.id || `DHAN:${p.exchangeSegment}:${p.securityId}`, symbol: p.tradingSymbol, qty, avg: r2(avg), ltp, unrealized: r2(qty ? unreal : 0), realized: r2(num(p.realizedProfit)), lot: inst?.lot || 1, product: D_PRODUCT[p.productType] || p.productType, exch: inst?.exch || p.exchangeSegment, token: inst?.token || String(p.securityId), sl: null, tp: null };
  }).filter((p) => p.qty !== 0 || p.realized !== 0);
  const orders = (Array.isArray(book) ? book : []).map((b) => {
    const rec = dhan.master?.bySec.get(`${b.exchangeSegment}|${b.securityId}`), inst = rec ? angelInstFor(rec) : null;
    return { id: b.orderId, ts: dhanTs(b.updateTime || b.createTime), instId: inst?.id || `DHAN:${b.exchangeSegment}:${b.securityId}`, symbol: b.tradingSymbol, side: b.transactionType, qty: num(b.quantity), type: { STOP_LOSS: 'SL', STOP_LOSS_MARKET: 'SLM' }[b.orderType] || b.orderType, price: num(b.price) || null, trigger: num(b.triggerPrice) || null, fillPrice: num(b.averageTradedPrice) || undefined, status: D_STATUS(b.orderStatus), reason: b.omsErrorDescription || '', broker: 'Dhan' };
  }).reverse();
  const trades = orders.filter((o) => o.status === 'FILLED').map((o) => ({ id: o.id, ts: o.ts, instId: o.instId, symbol: o.symbol, side: o.side, qty: o.qty, price: o.fillPrice ?? o.price, realized: 0, charges: 0 }));
  const unreal = positions.reduce((a, p) => a + p.unrealized, 0), f = ok(fl) ? fl : null;
  const cash = num(f?.availabelBalance ?? f?.availableBalance), used = num(f?.utilizedAmount), net = num(f?.sodLimit, cash + used);
  const realized = positions.reduce((a, p) => a + p.realized, 0);
  const failed = !ok(pos) && !ok(book) && !ok(fl);
  return { real: true, broker: 'Dhan', capital: r2(net), cash: r2(cash), equity: r2(net + unreal), margin: r2(used), available: r2(cash), unrealized: r2(unreal), realized: r2(realized), positions, orders: orders.slice(0, 100), trades: trades.slice(0, 200), brokerError: failed ? (pos?.err?.message || 'Could not read your Dhan account right now.') : null };
}
async function dhanSquareOff(dhan, instId) {
  const rows = ((await dhan.positions().catch(() => [])) || []).filter((p) => num(p.netQty) !== 0);
  let n = 0;
  for (const p of rows) {
    const rec = dhan.master?.bySec.get(`${p.exchangeSegment}|${p.securityId}`), inst = rec ? angelInstFor(rec) : null;
    if (instId && (inst?.id || `DHAN:${p.exchangeSegment}:${p.securityId}`) !== instId) continue;
    const qty = num(p.netQty);
    await dhan.placeOrder({ transactionType: qty > 0 ? 'SELL' : 'BUY', exchangeSegment: p.exchangeSegment, productType: p.productType, orderType: 'MARKET', securityId: String(p.securityId), quantity: Math.abs(qty), price: 0 });
    n++;
  }
  return n;
}
