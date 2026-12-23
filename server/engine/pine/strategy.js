// Broker emulator for Pine strategies.
// Orders placed on bar N fill at the open of bar N+1 (or at close of bar N when
// process_orders_on_close=true). Stop/limit orders are evaluated intrabar using
// the bar's OHLC; when both a stop and a limit are hit in the same bar the stop
// wins (pessimistic).

export class Strategy {
  constructor(cfg) {
    this.cfg = {
      initialCapital: 100000,
      qtyType: 'fixed',
      qtyValue: 1,
      pyramiding: 1,
      commissionPct: 0,
      commissionPerContract: 0,
      commissionPerOrder: 0,
      slippage: 0,
      mintick: 0.05,
      onClose: false,
      qtyOverride: null,
      ...cfg,
    };
    this.trades = [];
    this.open = [];
    this.queue = []; // pending orders in placement order
    this.exits = new Map();
    this.nextTradeId = 1;
    this.netProfit = 0;
    this.grossProfit = 0;
    this.grossLoss = 0;
    this.wins = 0;
    this.losses = 0;
    this.curBar = -1;
    this.D = null;
    this.equityCurve = [];
    this.peak = this.cfg.initialCapital;
    this.maxDD = 0;
  }

  // -------- queries used by the interpreter
  positionSize() { let s = 0; for (const t of this.open) s += t.dir === 'long' ? t.qty : -t.qty; return s; }
  avgPrice() {
    let q = 0, v = 0;
    for (const t of this.open) { q += t.qty; v += t.qty * t.price; }
    return q === 0 ? NaN : v / q;
  }
  openProfit(price) {
    let s = 0;
    for (const t of this.open) s += (t.dir === 'long' ? price - t.price : t.price - price) * t.qty;
    return s;
  }
  equity(price) { return this.cfg.initialCapital + this.netProfit + this.openProfit(price); }

  // -------- order API (called from script)
  _qty(q, price) {
    const c = this.cfg;
    if (q != null && q === q) return q;
    if (c.qtyOverride != null) return c.qtyOverride;
    if (c.qtyType === 'percent_of_equity') return (this.equity(price) * c.qtyValue) / 100 / price;
    if (c.qtyType === 'cash') return c.qtyValue / price;
    return c.qtyValue;
  }
  entry(id, dir, qty, limit, stop, comment, kind = 'entry') {
    id = String(id);
    const o = { kind, id, dir, qty: qty == null || qty !== qty ? null : qty, limit: nz(limit), stop: nz(stop), comment: comment == null ? '' : String(comment), bar: this.curBar };
    const k = this.queue.findIndex((x) => (x.kind === 'entry' || x.kind === 'order') && x.id === id);
    if (k >= 0) this.queue.splice(k, 1);
    this.queue.push(o);
  }
  close(id, comment, qty, qtyPct) {
    this.queue.push({ kind: 'close', id: String(id), comment: comment == null ? '' : String(comment), qty: nz(qty), qtyPct: nz(qtyPct), bar: this.curBar });
  }
  closeAll(comment) {
    this.queue.push({ kind: 'closeAll', comment: comment == null ? '' : String(comment), bar: this.curBar });
  }
  exit(id, from, spec) {
    id = String(id);
    from = from == null ? '' : String(from);
    this.exits.set(`${id}|${from}`, { id, from, ...spec });
  }
  cancel(id) {
    id = String(id);
    this.queue = this.queue.filter((o) => !((o.kind === 'entry' || o.kind === 'order') && o.id === id));
    for (const k of [...this.exits.keys()]) if (this.exits.get(k).id === id) this.exits.delete(k);
  }
  cancelAll() { this.queue = this.queue.filter((o) => o.kind === 'close' || o.kind === 'closeAll'); this.exits.clear(); }

  // -------- execution
  _slip(price, buying) { return buying ? price + this.cfg.slippage : price - this.cfg.slippage; }
  _comm(price, qty) {
    const c = this.cfg;
    return (c.commissionPct / 100) * price * qty + c.commissionPerContract * qty + c.commissionPerOrder;
  }
  _openTrade(o, price, bar, time) {
    const qty = this._qty(o.qty, price);
    if (!(qty > 0)) return;
    this.open.push({
      id: this.nextTradeId++, entryId: o.id, dir: o.dir, qty, price, bar, time, comment: o.comment,
      entryComm: this._comm(price, qty), trailActive: false, trailExt: NaN,
    });
  }
  _closeTrade(t, price, bar, time, comment, exitId, qty) {
    const q = qty == null || qty >= t.qty - 1e-12 ? t.qty : qty;
    const frac = q / t.qty;
    const pts = t.dir === 'long' ? price - t.price : t.price - price;
    const comm = t.entryComm * frac + this._comm(price, q);
    const pnl = pts * q - comm;
    this.trades.push({
      id: t.id, dir: t.dir, entryTime: t.time, entryPrice: t.price, exitTime: time, exitPrice: price, qty: q,
      pnlPoints: pts, pnl, entryId: t.entryId, entryComment: t.comment, exitComment: comment || '', exitId: exitId || '',
      barsHeld: bar - t.bar,
    });
    this.netProfit += pnl;
    if (pnl > 0) { this.grossProfit += pnl; this.wins++; } else if (pnl < 0) { this.grossLoss += -pnl; this.losses++; }
    if (frac >= 1 - 1e-12) this.open.splice(this.open.indexOf(t), 1);
    else { t.qty -= q; t.entryComm -= t.entryComm * frac; }
  }
  _fillEntry(o, price, bar, time) {
    const buying = o.dir === 'long';
    const px = this._slip(price, buying);
    if (o.kind === 'order') {
      let rem = this._qty(o.qty, px);
      for (const t of [...this.open]) {
        if (t.dir !== o.dir && rem > 0) {
          const q = Math.min(rem, t.qty);
          this._closeTrade(t, px, bar, time, o.comment, o.id, q);
          rem -= q;
        }
      }
      if (rem > 0) this._openTrade({ ...o, qty: rem }, px, bar, time);
      return;
    }
    const opp = this.open.filter((t) => t.dir !== o.dir);
    for (const t of opp) this._closeTrade(t, px, bar, time, o.comment, o.id);
    const same = this.open.filter((t) => t.dir === o.dir).length;
    if (same >= Math.max(1, this.cfg.pyramiding)) return; // TradingView: pyramiding=0 still allows one entry
    this._openTrade(o, px, bar, time);
  }
  _marketQueue(price, bar, time, stage) {
    // processes market orders (entries w/o limit/stop, closes)
    const rest = [];
    for (const o of this.queue) {
      if (o.kind === 'close') {
        for (const t of this.open.filter((x) => x.entryId === o.id)) {
          let q = null;
          if (o.qty != null) q = Math.min(o.qty, t.qty);
          else if (o.qtyPct != null) q = (t.qty * o.qtyPct) / 100;
          this._closeTrade(t, this._slip(price, t.dir === 'short'), bar, time, o.comment, '', q);
        }
      } else if (o.kind === 'closeAll') {
        for (const t of [...this.open]) this._closeTrade(t, this._slip(price, t.dir === 'short'), bar, time, o.comment, '');
      } else if (o.limit == null && o.stop == null) {
        this._fillEntry(o, price, bar, time);
      } else rest.push(o);
    }
    this.queue = rest;
  }
  _pendingEntries(D, i) {
    const rest = [];
    const op = D.o[i], hi = D.h[i], lo = D.l[i];
    for (const o of this.queue) {
      if (o.kind === 'close' || o.kind === 'closeAll') { rest.push(o); continue; }
      const long = o.dir === 'long';
      let fill = null;
      if (o.stop != null && o.limit != null) {
        // stop-limit
        if (long ? hi >= o.stop : lo <= o.stop) {
          if (long ? lo <= o.limit : hi >= o.limit) fill = long ? Math.min(o.limit, Math.max(op, o.stop)) : Math.max(o.limit, Math.min(op, o.stop));
        }
      } else if (o.stop != null) {
        if (long) { if (op >= o.stop) fill = op; else if (hi >= o.stop) fill = o.stop; }
        else if (op <= o.stop) fill = op; else if (lo <= o.stop) fill = o.stop;
      } else if (o.limit != null) {
        if (long) { if (op <= o.limit) fill = op; else if (lo <= o.limit) fill = o.limit; }
        else if (op >= o.limit) fill = op; else if (hi >= o.limit) fill = o.limit;
      }
      if (fill == null) { rest.push(o); continue; }
      this.queue = rest.concat(this.queue.slice(this.queue.indexOf(o) + 1));
      this._fillEntry(o, fill, i, D.t[i]);
      return this._pendingEntries(D, i); // restart after mutation
    }
    this.queue = rest;
  }
  _processExits(D, i) {
    if (!this.exits.size) return;
    const op = D.o[i], hi = D.h[i], lo = D.l[i];
    const tick = this.cfg.mintick;
    for (const spec of [...this.exits.values()]) {
      const trades = this.open.filter((t) => spec.from === '' || t.entryId === spec.from);
      for (const t of trades) {
        if (!this.open.includes(t)) continue;
        const long = t.dir === 'long';
        let stop = spec.stop != null ? spec.stop : null;
        let limit = spec.limit != null ? spec.limit : null;
        if (stop == null && spec.loss != null) stop = long ? t.price - spec.loss * tick : t.price + spec.loss * tick;
        if (limit == null && spec.profit != null) limit = long ? t.price + spec.profit * tick : t.price - spec.profit * tick;
        let trailStop = null;
        const hasTrail = spec.trailPoints != null || spec.trailPrice != null;
        if (hasTrail) {
          const act = spec.trailPrice != null ? spec.trailPrice : long ? t.price + spec.trailPoints * tick : t.price - spec.trailPoints * tick;
          const off = (spec.trailOffset != null ? spec.trailOffset : 0) * tick;
          if (t.trailActive) {
            trailStop = long ? t.trailExt - off : t.trailExt + off;
          } else if (long ? hi >= act : lo <= act) {
            t.trailActive = true;
            t.trailExt = long ? hi : lo;
          }
        }
        // determine hits
        let stopFill = null, limFill = null;
        const stops = [stop, trailStop].filter((x) => x != null);
        if (stops.length) {
          const s = long ? Math.max(...stops) : Math.min(...stops);
          if (long) { if (op <= s) stopFill = op; else if (lo <= s) stopFill = s; }
          else if (op >= s) stopFill = op; else if (hi >= s) stopFill = s;
        }
        if (limit != null) {
          if (long) { if (op >= limit) limFill = op; else if (hi >= limit) limFill = limit; }
          else if (op <= limit) limFill = op; else if (lo <= limit) limFill = limit;
        }
        let fill = null, cmt = spec.comment || '';
        if (stopFill != null) {
          fill = stopFill;
          const viaTrail = trailStop != null && (stop == null || (long ? trailStop >= stop : trailStop <= stop));
          cmt = (viaTrail ? spec.commentTrailing : spec.commentLoss) || spec.comment || '';
        } else if (limFill != null) { fill = limFill; cmt = spec.commentProfit || spec.comment || ''; }
        if (t.trailActive && fill == null) t.trailExt = long ? Math.max(t.trailExt, hi) : Math.min(t.trailExt, lo);
        if (fill != null) {
          let q = null;
          if (spec.qty != null) q = Math.min(spec.qty, t.qty);
          else if (spec.qtyPct != null) q = (t.qty * spec.qtyPct) / 100;
          const px = stopFill != null ? this._slip(fill, !long) : fill;
          this._closeTrade(t, px, i, D.t[i], cmt, spec.id, q);
        }
      }
    }
    // drop exit specs that no longer have anything to act on
    for (const [k, spec] of [...this.exits.entries()]) {
      const hasTrade = this.open.some((t) => spec.from === '' || t.entryId === spec.from);
      const hasPending = this.queue.some((o) => (o.kind === 'entry' || o.kind === 'order') && (spec.from === '' || o.id === spec.from));
      if (!hasTrade && !hasPending) this.exits.delete(k);
    }
  }

  // Called at the start of bar i (before the script runs)
  beginBar(D, i) {
    this.D = D;
    this.curBar = i;
    const time = D.t[i];
    this._marketQueue(D.o[i], i, time);
    this._pendingEntries(D, i);
    this._processExits(D, i);
  }
  // Called after the script ran on bar i
  endBar(D, i) {
    if (this.cfg.onClose) {
      this._marketQueue(D.c[i], i, D.t[i]);
    }
    const eq = this.equity(D.c[i]);
    this.equityCurve.push([D.t[i], eq]);
    if (eq > this.peak) this.peak = eq;
    const dd = this.peak - eq;
    if (dd > this.maxDD) this.maxDD = dd;
  }

  stats() {
    const n = this.trades.length;
    return {
      netProfit: this.netProfit,
      grossProfit: this.grossProfit,
      grossLoss: this.grossLoss,
      totalTrades: n,
      winTrades: this.wins,
      lossTrades: this.losses,
      winRate: n ? (this.wins / n) * 100 : 0,
      profitFactor: this.grossLoss > 0 ? this.grossProfit / this.grossLoss : this.grossProfit > 0 ? Infinity : 0,
      maxDrawdown: this.maxDD,
      initialCapital: this.cfg.initialCapital,
    };
  }
}

function nz(x) { return x == null || x !== x ? null : x; }
