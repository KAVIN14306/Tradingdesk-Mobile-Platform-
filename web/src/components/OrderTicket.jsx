import { useEffect, useState } from 'react';
import { get, post } from '../lib/api.js';
import { inr, num, pct, tone } from '../lib/fmt.js';
import { Check, Field, Notice, Num, Seg, Sheet, Spinner, useQuotes, useToast } from './ui.jsx';
import { useTrade } from '../lib/trade.jsx';
import { FundsBox } from './Funds.jsx';

// Order ticket for paper or real mode (decided by the switch at the top of the app). inst = { id, symbol, lot }
export default function OrderTicket({ inst, side: s0 = 'BUY', type0 = 'MARKET', price0 = '', onClose, onDone }) {
  const toast = useToast(); const { real, info } = useTrade(); const brk = info?.execBrokerName || 'Angel One'; const [product, setProduct] = useState(''); const [ok, setOk] = useState(false); const [side, setSide] = useState(s0); const [lots, setLots] = useState(1); const [type, setType] = useState(type0);
  const [price, setPrice] = useState(price0 === '' ? '' : String(price0)); const [trigger, setTrigger] = useState(''); const [sl, setSl] = useState(''); const [tp, setTp] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const [meta, setMeta] = useState(inst); const q = useQuotes([inst.id])[inst.id];
  useEffect(() => { get(`/market/quotes?ids=${encodeURIComponent(inst.id)}`).then((r) => { const m = r[inst.id]; if (m) setMeta((p) => ({ ...p, ...m, lot: p.lot || (m.type === 'OPT' || m.type === 'FUT' ? p.lot : 1) })); }).catch(() => {}); }, [inst.id]);
  const lot = meta.lot || 1, qty = (Number(lots) || 0) * lot, ltp = q?.ltp, deriv = meta.type === 'OPT' || meta.type === 'FUT' || ['NFO', 'BFO', 'MCX', 'CDS'].includes(meta.exch), prod = product || 'INTRADAY';
  const submit = async () => {
    setBusy(true); setErr('');
    try { await post('/paper/order', { instId: inst.id, side, qty, type, price: price || undefined, trigger: trigger || undefined, sl: real ? undefined : sl || undefined, tp: real ? undefined : tp || undefined, product: real ? prod : undefined }); toast(real ? `REAL order sent: ${side} ${qty} ${inst.symbol}` : `${side === 'BUY' ? 'Bought' : 'Sold'} ${qty} ${inst.symbol}`); onDone?.(); onClose(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Sheet title={(real ? 'REAL order: ' : '') + inst.symbol} onClose={onClose} foot={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className={'btn ' + (side === 'BUY' ? 'up' : 'down')} onClick={submit} disabled={busy || !qty || (real && !ok)}>{busy ? <Spinner /> : `${side === 'BUY' ? 'Buy' : 'Sell'} ${qty ? num(qty, 0) : ''}${real ? ' (REAL)' : ''}`}</button></>}>
      <div className="col gap-l">
        {real && <Notice kind="bad"><b>Real money.</b> This order goes to your {brk} account.</Notice>}
        <div className="row between"><div><div className="num" style={{ fontSize: 26, fontFamily: 'var(--display)', fontWeight: 650 }}>{ltp != null ? num(ltp) : <span className="skeleton" style={{ display: 'inline-block', width: 90, height: 28 }} />}</div>{q && <span className={'num ' + tone(q.changePct)}>{pct(q.changePct)}</span>}</div>{q?.bid && <div className="num muted" style={{ textAlign: 'right' }}>Bid {num(q.bid)}<br />Ask {num(q.ask)}</div>}</div>
        <Seg full value={side} onChange={setSide} options={[{ v: 'BUY', l: 'Buy', tone: 'up' }, { v: 'SELL', l: 'Sell', tone: 'down' }]} />
        <div className="grid g2 keep">
          <Field label={lot > 1 ? `Lots (1 lot = ${lot})` : 'Quantity'}><Num value={lots} onChange={setLots} min={1} /></Field>
          <Field label="Order type"><Seg value={type} onChange={setType} options={real ? [{ v: 'MARKET', l: 'Market' }, { v: 'LIMIT', l: 'Limit' }, { v: 'SL', l: 'SL' }, { v: 'SLM', l: 'SL-M' }] : [{ v: 'MARKET', l: 'Market' }, { v: 'LIMIT', l: 'Limit' }, { v: 'SLM', l: 'SL-M' }]} /></Field>
        </div>
        {real && <Field label="Product"><Seg value={deriv && prod === 'DELIVERY' ? 'INTRADAY' : !deriv && prod === 'CARRYFORWARD' ? 'INTRADAY' : prod} onChange={setProduct} options={deriv ? [{ v: 'INTRADAY', l: 'Intraday' }, { v: 'CARRYFORWARD', l: 'Carry forward' }] : [{ v: 'INTRADAY', l: 'Intraday' }, { v: 'DELIVERY', l: 'Delivery' }]} /></Field>}
        {(type === 'LIMIT' || type === 'SL') && <Field label="Limit price"><Num value={price} onChange={setPrice} placeholder={ltp ? String(ltp) : ''} /></Field>}
        {(type === 'SLM' || type === 'SL') && <Field label="Trigger price"><Num value={trigger} onChange={setTrigger} /></Field>}
        {!real && <div className="grid g2 keep"><Field label="Stop loss price (optional)"><Num value={sl} onChange={setSl} /></Field><Field label="Target price (optional)"><Num value={tp} onChange={setTp} /></Field></div>}
        <div className="help">Quantity {num(qty, 0)}, about {ltp ? inr(qty * ltp) : '-'} of premium or value. {real ? 'This is real money.' : 'Paper orders use virtual funds only.'}</div>
        <FundsBox items={qty ? [{ instId: inst.id, side, qty, price: type === 'LIMIT' || type === 'SL' ? Number(price) || 0 : 0 }] : []} />
        {real && <Check checked={ok} onChange={setOk}>I understand this places a real order with real money</Check>}
        {err && <Notice kind="bad">{err}</Notice>}
      </div>
    </Sheet>
  );
}
