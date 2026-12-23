import { useMemo, useState } from 'react';
import { get, post, del } from '../lib/api.js';
import { fmtDT, inr, num, signedInr, tone } from '../lib/fmt.js';
import Icon from '../components/Icon.jsx';
import OrderTicket from '../components/OrderTicket.jsx';
import Search from '../components/Search.jsx';
import OptionPicker from '../components/OptionPicker.jsx';
import { Empty, Loading, Notice, Num, Seg, Sheet, usePoll, useQuotes, useToast } from '../components/ui.jsx';
import { useTrade } from '../lib/trade.jsx';

export default function Paper() {
  const toast = useToast(); const { real, info } = useTrade();
  const { data: a, loading } = usePoll(() => get('/paper'), 2500, []);
  const [tab, setTab] = useState('pos'), [ticket, setTicket] = useState(null), [picker, setPicker] = useState(false), [bracket, setBracket] = useState(null), [resetting, setResetting] = useState(false), [cap, setCap] = useState(1000000);
  const ids = useMemo(() => (a?.positions || []).filter((p) => p.qty).map((p) => p.instId), [a]);
  useQuotes(ids);
  const act = async (fn, msg) => { try { await fn(); if (msg) toast(msg); } catch (e) { toast(e.message); } };
  if (loading && !a) return <Loading />;
  const open = a.positions.filter((p) => p.qty);
  const squareAll = () => { if (real && !window.confirm('Close ALL open positions at market with real orders?')) return; act(() => post('/paper/squareoff', {}), real ? 'Square-off orders sent' : 'All positions closed'); };
  return (
    <div>
      <div className="page-head"><div><h1>{real ? 'Real trading' : 'Paper trading'}</h1><p className="sub">{real ? `Positions, orders and funds from your ${info?.execBrokerName || 'Angel One'} account. Orders placed here are real.` : 'Practise with virtual money on live prices. Orders fill at the current quote with realistic charges.'}</p></div>
        {!real && <button className="btn danger" onClick={() => setResetting(true)}><Icon n="refresh" size={15} />Reset account</button>}</div>
      {real && <div className="mb"><Notice kind="bad"><b>REAL mode is on.</b> Everything you place here uses real money. Use the switch at the top to return to paper trading.{a.brokerError ? ' ' + a.brokerError : ''}</Notice></div>}
      <div className="grid g4 mb">
        {[[real ? 'Net funds' : 'Equity', inr(a.equity), '', real ? `Broker net ${inr(a.capital)}` : `Started with ${inr(a.capital)}`], ['Available', inr(a.available), '', `Margin used ${inr(a.margin)}`], ['Realised P&L', signedInr(a.realized), tone(a.realized)], ['Open P&L', signedInr(a.unrealized), tone(a.unrealized)]].map(([k, v, c, s]) => <div className="tile" key={k}><div className="k">{k}</div><div className={'v ' + c}>{v}</div>{s && <div className="s">{s}</div>}</div>)}</div>
      <div className="row between wrap mb"><div style={{ flex: '1 1 320px', maxWidth: 460 }}><Search placeholder="Search a stock, index or option contract to trade" onPick={(it) => setTicket({ inst: it, side: 'BUY' })} /><div className="help" style={{ marginTop: 4 }}>Options: type like <b>NIFTY 25000 CE</b>, or <button className="btn xs ghost" onClick={() => setPicker(true)}>browse the option chain</button></div></div>
        <Seg value={tab} onChange={setTab} options={[{ v: 'pos', l: `Positions (${open.length})` }, { v: 'orders', l: 'Orders' }, { v: 'trades', l: 'Trades' }]} /></div>
      {tab === 'pos' && (open.length ? <section className="panel flush"><div className="head" style={{ padding: '14px 16px 0' }}><h3>Open positions</h3><button className="btn danger solid sm" onClick={squareAll}>Square off all</button></div><div className="tablewrap"><table className="t"><thead><tr><th>Instrument</th><th className="r">Qty</th><th className="r">Avg</th><th className="r">LTP</th><th className="r">SL / Target</th><th className="r">P&amp;L</th><th /></tr></thead>
        <tbody>{open.map((p) => <tr key={p.instId}><td><b>{p.symbol}</b></td><td className={'r num ' + (p.qty > 0 ? 'up' : 'down')}>{p.qty}</td><td className="r num">{num(p.avg)}</td><td className="r num">{num(p.ltp)}</td><td className="r num faint">{p.sl ? num(p.sl) : '-'} / {p.tp ? num(p.tp) : '-'}</td><td className={'r num ' + tone(p.unrealized)} style={{ fontWeight: 650 }}>{signedInr(p.unrealized, 2)}</td>
          <td style={{ whiteSpace: 'nowrap' }}>{!real && <button className="btn xs ghost" onClick={() => setBracket({ ...p, slv: p.sl || '', tpv: p.tp || '' })}>SL / TP</button>} <button className="btn xs ghost" onClick={() => setTicket({ inst: { id: p.instId, symbol: p.symbol, lot: p.lot }, side: p.qty > 0 ? 'SELL' : 'BUY' })}>Trade</button> <button className="btn xs danger solid" onClick={() => { if (real && !window.confirm(`Exit ${p.symbol} at market with a real order?`)) return; act(() => post('/paper/squareoff', { instId: p.instId }), real ? 'Exit order sent' : 'Position closed'); }}>Exit</button></td></tr>)}</tbody></table></div></section>
        : <Empty title="No open positions">Search for an instrument above, or build a strategy in the Strategy builder and send it here as a basket.</Empty>)}
      {tab === 'orders' && (a.orders.length ? <section className="panel flush"><div className="tablewrap"><table className="t"><thead><tr><th>Time</th><th>Instrument</th><th>Side</th><th>Type</th><th className="r">Qty</th><th className="r">Price</th><th>Status</th><th /></tr></thead>
        <tbody>{a.orders.map((o) => <tr key={o.id}><td>{fmtDT(o.ts)}</td><td><b>{o.symbol}</b></td><td><span className={'badge ' + (o.side === 'BUY' ? 'up' : 'down')}>{o.side}</span></td><td>{o.type}</td><td className="r num">{o.qty}</td><td className="r num">{num(o.fillPrice ?? o.price ?? o.trigger)}</td><td><span className="badge">{o.status}</span>{o.reason && <span className="faint"> {o.reason}</span>}</td>
          <td>{o.status === 'OPEN' && <button className="btn xs ghost" onClick={() => act(() => del('/paper/order/' + o.id), 'Order cancelled')}>Cancel</button>}</td></tr>)}</tbody></table></div></section> : <Empty title="No orders yet">Limit and stop orders wait here until the price reaches them.</Empty>)}
      {tab === 'trades' && (a.trades.length ? <section className="panel flush"><div className="tablewrap"><table className="t"><thead><tr><th>Time</th><th>Instrument</th><th>Side</th><th className="r">Qty</th><th className="r">Price</th><th className="r">Charges</th><th className="r">Realised</th></tr></thead>
        <tbody>{a.trades.map((t) => <tr key={t.id}><td>{fmtDT(t.ts)}</td><td><b>{t.symbol}</b></td><td><span className={'badge ' + (t.side === 'BUY' ? 'up' : 'down')}>{t.side}</span></td><td className="r num">{t.qty}</td><td className="r num">{num(t.price)}</td><td className="r num">{num(t.charges)}</td><td className={'r num ' + tone(t.realized)}>{t.realized ? signedInr(t.realized, 2) : '-'}</td></tr>)}</tbody></table></div></section> : <Empty title="No trades yet">Filled orders appear here.</Empty>)}
      {picker && <OptionPicker onClose={() => setPicker(false)} onPick={(o) => { setPicker(false); setTicket({ inst: { id: o.id, symbol: o.symbol, lot: o.lot }, side: o.side }); }} />}
      {ticket && <OrderTicket inst={ticket.inst} side={ticket.side} onClose={() => setTicket(null)} onDone={() => setTicket(null)} />}
      {bracket && <Sheet title={`Stop loss and target: ${bracket.symbol}`} onClose={() => setBracket(null)} foot={<><button className="btn ghost" onClick={() => setBracket(null)}>Cancel</button><button className="btn" onClick={() => act(async () => { await post('/paper/bracket', { instId: bracket.instId, sl: bracket.slv, tp: bracket.tpv }); setBracket(null); }, 'Saved')}>Save</button></>}>
        <p className="help mb">Price levels. When the quote touches either, the position is closed at market. Leave blank for none.</p>
        <div className="grid g2"><label className="f"><span>Stop loss price</span><Num value={bracket.slv} onChange={(v) => setBracket({ ...bracket, slv: v })} /></label><label className="f"><span>Target price</span><Num value={bracket.tpv} onChange={(v) => setBracket({ ...bracket, tpv: v })} /></label></div></Sheet>}
      {resetting && <Sheet title="Reset paper account" onClose={() => setResetting(false)} foot={<><button className="btn ghost" onClick={() => setResetting(false)}>Cancel</button><button className="btn danger" onClick={() => act(async () => { await post('/paper/reset', { capital: cap }); setResetting(false); }, 'Account reset')}>Erase and restart</button></>}>
        <p className="help mb">This deletes all positions, orders and trades and starts again with fresh virtual funds.</p><label className="f"><span>Starting capital (₹)</span><Num value={cap} onChange={setCap} min={10000} step={50000} /></label></Sheet>}
    </div>
  );
}
