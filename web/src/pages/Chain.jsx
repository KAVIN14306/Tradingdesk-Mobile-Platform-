import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get, post } from '../lib/api.js';
import { compact, fmtExpiry, num, pct, tone } from '../lib/fmt.js';
import { OiChart } from '../components/charts.jsx';
import OrderTicket from '../components/OrderTicket.jsx';
import Search from '../components/Search.jsx';
import Icon from '../components/Icon.jsx';
import OiBalance from '../components/OiBalance.jsx';
import { Check, Notice, Seg, Sheet, useLocal, usePoll, useQuotes, useToast } from '../components/ui.jsx';
import { useTrade } from '../lib/trade.jsx';

const exact = (v) => (v == null ? '-' : Math.round(v).toLocaleString('en-IN'));
const rankOf = (rows, side, f, n = 5) => { const m = new Map(); rows.map((r) => [r.strike, r[side]?.[f] || 0]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, n).forEach((x, i) => m.set(x[0], i + 1)); return m; };
// column manager (Dhan style): order = outer -> inner on the call side, mirrored on the put side; LTP always sits next to the strike
const COL_L = { bu: 'Buildup', vol: 'Volume', iv: 'IV', oi: 'OI / change', delta: 'Delta', theta: 'Theta', gamma: 'Gamma', vega: 'Vega' };
const DEF_COLS = [{ k: 'bu', on: true }, { k: 'vol', on: true }, { k: 'delta', on: false }, { k: 'theta', on: false }, { k: 'iv', on: true }, { k: 'oi', on: true }, { k: 'gamma', on: false }, { k: 'vega', on: false }];
// Buildup (price move vs OI move): price up + OI up = Long Buildup, price down + OI up = Short Buildup,
// price up + OI down = Short Covering, price down + OI down = Long Unwinding
const BU = { LB: ['Long Buildup', 'lb'], SB: ['Short Buildup', 'sb'], SC: ['Short Covering', 'sc'], LU: ['Long Unwinding', 'lu'] };
const buildup = (price, oiChg) => (!price || !oiChg ? null : price > 0 ? (oiChg > 0 ? BU.LB : BU.SC) : (oiChg > 0 ? BU.SB : BU.LU));
const near = (a, b) => a != null && b != null && Math.abs(a - b) < 0.051;

export default function Chain() {
  const nav = useNavigate(); const toast = useToast(); const { real } = useTrade();
  const [u, setU] = useLocal('sd_chain_u', { key: 'NIFTY', name: 'Nifty 50' }); const [expiry, setExpiry] = useState(null); const [range, setRange] = useLocal('sd_chain_range', 10); const [view, setView] = useState('table');
  const [cfg, setCfg] = useLocal('sd_chain_cfg3', { mode: 'standard', msr: true, oh: false, ol: false, hoi: true, hvol: true, hiv: true, strikes: 'all', cols: DEF_COLS });
  useEffect(() => { if (!(cfg.cols || []).some((x) => x.k === 'bu')) setCfg({ ...cfg, cols: [{ k: 'bu', on: true }, ...(cfg.cols || DEF_COLS.slice(1))], perLot: !!cfg.perLot }); }, []); // eslint-disable-line
  const [manage, setManage] = useState(false); const [dragK, setDragK] = useState(null); const [draft, setDraft] = useState(cfg);
  const [pick, setPick] = useState(null); const [ticket, setTicket] = useState(null); const [basket, setBasket] = useState([]); const [bsheet, setBsheet] = useState(false); const [lots, setLots] = useState(1); const [busy, setBusy] = useState(false); const scrolled = useRef('');
  const { data: c, error, loading } = usePoll(() => get(`/market/chain?underlying=${encodeURIComponent(u.key)}&range=${range}${expiry ? '&expiry=' + expiry : ''}`), 2500, [u.key, expiry, range]);
  const lq = useQuotes(c?.underlying?.id ? [c.underlying.id] : [])[c?.underlying?.id];
  const optIds = useMemo(() => (c ? c.rows.flatMap((r) => [r.CE?.id, r.PE?.id]).filter(Boolean).slice(0, 190) : []), [c?.expiry, c?.underlying?.key, c?.rows?.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const oq = useQuotes(optIds); // every strike's LTP streams in live between chain refreshes
  useEffect(() => { if (c && scrolled.current !== c.underlying.key + c.expiry) { scrolled.current = c.underlying.key + c.expiry; setTimeout(() => document.getElementById('spot-row')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150); } }, [c]);
  useEffect(() => { setBasket([]); }, [u.key, c?.expiry]);
  const spot = lq?.ltp ?? c?.underlying?.spot, chgPct = lq?.changePct ?? c?.underlying?.changePct;
  const ranks = useMemo(() => (c ? { ceOi: rankOf(c.rows, 'CE', 'oi'), peOi: rankOf(c.rows, 'PE', 'oi'), ceVol: rankOf(c.rows, 'CE', 'volume'), peVol: rankOf(c.rows, 'PE', 'volume'), ceIv: rankOf(c.rows, 'CE', 'iv'), peIv: rankOf(c.rows, 'PE', 'iv') } : null), [c]);
  const rows = useMemo(() => { if (!c) return []; if (cfg.strikes !== 'active') return c.rows; const i = c.rows.findIndex((r) => r.strike === c.atm); return c.rows.slice(Math.max(0, i - 6), i + 7); }, [c, cfg.strikes]);
  const maxVol = c ? Math.max(1, ...c.rows.flatMap((r) => [r.CE?.volume || 0, r.PE?.volume || 0])) : 1;
  const maxOi = c ? Math.max(1, ...c.rows.flatMap((r) => [r.CE?.oi || 0, r.PE?.oi || 0])) : 1;
  const S = c?.summary; const cols = (cfg.cols || DEF_COLS).filter((x) => x.on && COL_L[x.k]); const side = cols.length + 2; const buOn = cols.some((x) => x.k === 'bu'), per = cfg.perLot && c?.lot > 0 ? c.lot : 1, qty = (v) => (v == null ? '-' : compact(v / per));
  const toggleBu = (v) => setCfg({ ...cfg, cols: (cfg.cols || DEF_COLS).some((x) => x.k === 'bu') ? (cfg.cols || DEF_COLS).map((x) => (x.k === 'bu' ? { ...x, on: v } : x)) : [{ k: 'bu', on: v }, ...(cfg.cols || DEF_COLS)] }); // columns + LTP + tick box
  const inBasket = (o) => basket.find((b) => b.id === o.id);
  const toggleBasket = (r, ot) => { const o = r[ot]; if (!o) return; setBasket((b) => (b.find((x) => x.id === o.id) ? b.filter((x) => x.id !== o.id) : [...b, { id: o.id, symbol: o.symbol, strike: r.strike, ot, lot: o.lot, ltp: o.ltp, side: 'BUY', lots: 1 }])); };
  const order = async (o, side, n) => { if (real && !window.confirm(`REAL ORDER: ${side} ${n * o.lot} ${o.symbol} at market. Send it?`)) return; setBusy(true); try { await post('/paper/order', { instId: o.id, side, qty: n * o.lot, type: 'MARKET' }); toast(real ? `REAL order sent: ${side} ${n * o.lot} ${o.symbol}` : `${side === 'BUY' ? 'Bought' : 'Sold'} ${n * o.lot} ${o.symbol}`); } catch (e) { toast(e.message); } finally { setBusy(false); } };
  const tap = (r, ot) => { const o = r[ot]; if (!o) return; if (cfg.mode === 'basket') toggleBasket(r, ot); else if (cfg.mode === 'standard') setPick({ r, ot }); };
  const toBuilder = (legs) => { sessionStorage.setItem('sd_builder_seed', JSON.stringify({ underlying: u.key, expiry: c.expiry, legs: legs.map((l) => ({ type: l.ot, strike: l.strike, expiry: c.expiry, side: l.side === 'BUY' ? 1 : -1, lots: l.lots || 1 })) })); nav('/builder'); };
  const execBasket = async () => { if (real && !window.confirm(`REAL ORDERS: send ${basket.length} market orders to your broker?`)) return; setBusy(true); try { await post('/paper/basket', { orders: basket.map((b) => ({ instId: b.id, side: b.side, qty: b.lots * b.lot })) }); toast(real ? `Sent ${basket.length} REAL orders` : `Placed ${basket.length} paper orders`); setBasket([]); setBsheet(false); } catch (e) { toast(e.message); } finally { setBusy(false); } };
  const spotRowAfter = c ? [...rows].reverse().find((r) => r.strike <= spot)?.strike : null;
  const tag = (txt, kind) => <span className={'ctag ' + kind}>{txt}</span>;

  const oiCell = ({ o, side, rank, itm }) => (
    <td className={'dh-oi ' + side + (itm ? ' itm-' + side : '')}>
      {o && <><i className="bar" style={{ width: `${Math.min(100, (o.oi / maxOi) * 100)}%` }} /><b className="num">{qty(o.oi)}</b>
        <small className={'num ' + tone(o.oiChange)}>{cfg.perLot ? qty(o.oiChange) : exact(o.oiChange)}{o.oi - o.oiChange > 0 && o.oiChange ? ` (${(o.oiChange / (o.oi - o.oiChange) * 100).toFixed(1)}%)` : ''}</small>
        {cfg.hoi && rank && <span className="ctag oi">OI {rank}</span>}</>}
    </td>
  );
  const tickCell = (r, ot, o) => <td className="dh-tick">{o && <input type="checkbox" className="dh-chk" checked={!!inBasket(o)} onChange={() => toggleBasket(r, ot)} aria-label={`Select ${r.strike} ${ot}`} />}</td>;
  const ltpCell = ({ r, ot, o, itm }) => {
    const oh = cfg.oh && near(o?.open, o?.high), ol = cfg.ol && near(o?.open, o?.low);
    const isSel = o && inBasket(o);
    const lv = o && oq[o.id], px = lv?.ltp ?? o?.ltp, chg = lv?.change ?? o?.change;
    return (
      <td className={'dh-ltp' + (itm ? ' itm-' + ot.toLowerCase() : '') + (isSel ? ' sel' : '')}>
        {o ? <>
          <button className="dh-px num" onClick={() => tap(r, ot)} disabled={busy}>{num(px)}</button>
          <small className={'num ' + tone(chg)}>{chg != null ? num(chg, 2) : ''}</small>
          {(oh || ol) && tag(oh ? 'O=H' : 'O=L', oh ? 'ohl bad' : 'ohl good')}
          {cfg.mode === 'instant' && <span className="dh-inst"><button className="btn xs up" onClick={() => order(o, 'BUY', lots)} disabled={busy}>B</button><button className="btn xs down" onClick={() => order(o, 'SELL', lots)} disabled={busy}>S</button></span>}
        </> : '-'}
      </td>
    );
  };

  return (
    <div>
      <div className="page-head"><div><h1>Option chain</h1><p className="sub">Open interest, change in OI, IV and Greeks for every strike. Paper trade straight from the chain, or build a strategy from the strikes you select.</p></div>
        <div className="row wrap"><div style={{ width: 'min(260px, 100%)' }}><Search mode="underlying" small placeholder={`Underlying: ${u.name}`} onPick={(it) => { setU({ key: it.key, name: it.name }); setExpiry(null); }} /></div></div></div>
      {error && !c && <Notice kind="bad">{error.message}</Notice>}
      {c && <>
        <div className="row between wrap mb" style={{ gap: 12 }}>
          <div className="chips" role="tablist" aria-label="Expiry">{c.expiries.slice(0, 9).map((e) => <button key={e} className={'chip' + (e === c.expiry ? ' on' : '')} onClick={() => setExpiry(e)}>{fmtExpiry(e)}</button>)}</div>
          <div className="row wrap">
            <Seg value={view} onChange={setView} options={[{ v: 'table', l: 'Chain' }, { v: 'oi', l: 'OI' }, { v: 'oiChange', l: 'Change in OI' }]} />
            <select className="input sm" style={{ width: 120 }} value={range} onChange={(e) => setRange(Number(e.target.value))} aria-label="Strikes shown">{[[6, '13 strikes'], [10, '21 strikes'], [16, '33 strikes'], [30, '61 strikes']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <button className="btn sm ghost" onClick={() => { setDraft(cfg); setManage(true); }}><Icon n="sliders" size={15} />Chain settings</button>
          </div>
        </div>
        <div className="dh-head mb">
          <div><span className="muted">{c.underlying.symbol}</span> <b className="num" style={{ fontSize: 22 }}>{num(spot, 2)}</b> <span className={'num ' + tone(chgPct)}>{pct(chgPct)}</span></div>
          <div className="row wrap" style={{ gap: 18 }}>
            <span>PCR <b className="num">{num(S.pcr, 2)}</b> <span className="faint">{S.pcr > 1.2 ? 'puts heavy' : S.pcr < 0.8 ? 'calls heavy' : 'balanced'}</span></span>
            <span>Total call OI <b className="num" style={{ color: 'var(--call)' }}>{compact(S.ceOi)}</b></span><span>Total put OI <b className="num" style={{ color: 'var(--put)' }}>{compact(S.peOi)}</b></span>
            {cfg.msr && <><span>Max pain <b className="num">{num(S.maxPain, 0)}</b></span><span>Support <b className="num up">{S.support ? num(S.support.strike, 0) : '-'}</b></span><span>Resistance <b className="num down">{S.resistance ? num(S.resistance.strike, 0) : '-'}</b></span></>}
            <label className="dh-opt"><span>Per Lot</span><input type="checkbox" checked={!!cfg.perLot} onChange={(e) => setCfg({ ...cfg, perLot: e.target.checked })} /></label><label className="dh-opt"><span>Buildup</span><input type="checkbox" checked={buOn} onChange={(e) => toggleBu(e.target.checked)} /></label>
            <span>ATM IV <b className="num">{S.atmIv != null ? num(S.atmIv, 1) : '-'}</b></span><span>Straddle <b className="num">{num(S.straddle, 1)}</b> <span className="faint">({num(S.impliedMovePct, 2)}%)</span></span>
          </div>
        </div>
        <OiBalance rows={c.rows} atm={c.atm} perLot={per} />
        {cfg.mode === 'instant' && <div className="notice mb" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}><b>Instant mode</b><span>{real ? 'Tap B or S to send a REAL market order (you will be asked to confirm).' : 'Tap B or S next to a price for a one-tap paper market order.'}</span><span className="row" style={{ gap: 6, marginLeft: 'auto' }}>Lots<button className="btn xs ghost" onClick={() => setLots((v) => Math.max(1, v - 1))} aria-label="Fewer lots">-</button><b className="num">{lots}</b><button className="btn xs ghost" onClick={() => setLots((v) => v + 1)} aria-label="More lots">+</button><span className="faint">= {lots * c.lot} qty</span></span></div>}
        {view !== 'table' ? <section className="panel"><div className="head"><h3>{view === 'oi' ? 'Open interest by strike' : 'Change in open interest by strike'}</h3><span className="faint" style={{ fontSize: 12 }}>{c.oiChangeBasis}</span></div><OiChart rows={c.rows} atm={c.atm} spot={spot} metric={view} summary={S} /></section> : (
          <section className="panel flush"><div className="tablewrap dh-wrap" style={{ maxHeight: '68vh' }}><table className="t dh">
            <thead><tr><th colSpan={side} className="calls-h">Calls</th><th className="k-h" rowSpan={2}>Strike<small>PCR</small></th><th colSpan={side} className="puts-h">Puts</th></tr>
              <tr className="sub">{cols.map((x) => <th key={'c' + x.k}>{COL_L[x.k]}</th>)}<th>LTP</th><th className="tk-h"><span className="tk ce">CE</span></th><th className="tk-h"><span className="tk pe">PE</span></th><th>LTP</th>{[...cols].reverse().map((x) => <th key={'p' + x.k}>{COL_L[x.k]}</th>)}</tr></thead>
            <tbody>{rows.flatMap((r) => { const atm = r.strike === c.atm, CE = r.CE, PE = r.PE, ceItm = r.strike < spot, peItm = r.strike > spot, pcrk = CE?.oi ? PE?.oi / CE.oi : null;
              const rk = (map, label, cls) => (map.has(r.strike) ? <span className={'ctag ' + cls}>{label} {map.get(r.strike)}</span> : null);
              const itmc = (side2) => ' dh-x' + (side2 === 'CE' ? (ceItm ? ' itm-ce' : '') : (peItm ? ' itm-pe' : ''));
              const colTd = (k, o, side2) => {
                if (k === 'oi') return oiCell({ o, side: side2 === 'CE' ? 'ce' : 'pe', rank: (side2 === 'CE' ? ranks.ceOi : ranks.peOi).get(r.strike), itm: side2 === 'CE' ? ceItm : peItm });
                if (k === 'bu') { const lv = o && oq[o.id], b = o ? buildup(lv?.change ?? o.change, o.oiChange) : null; return <td key={k} className={'num dh-bu' + itmc(side2)}>{b ? <span className={'bu ' + b[1]} title={`Price ${(lv?.change ?? o.change) > 0 ? 'up' : 'down'}, OI ${o.oiChange > 0 ? 'up' : 'down'}`}>{b[0]}</span> : <span className="faint">-</span>}</td>; }
                if (k === 'vol') return <td key={k} className={'num' + itmc(side2)}><div className="xcell"><span>{qty(o?.volume)}</span><i className="vbar" style={{ width: `${Math.min(100, ((o?.volume || 0) / maxVol) * 100)}%` }} />{cfg.hvol && rk(side2 === 'CE' ? ranks.ceVol : ranks.peVol, 'Vol', 'vol')}</div></td>;
                if (k === 'iv') return <td key={k} className={'num' + itmc(side2)}><div className="xcell"><span>{o?.iv != null ? num(o.iv, 1) : '-'}</span>{cfg.hiv && rk(side2 === 'CE' ? ranks.ceIv : ranks.peIv, 'IV', 'iv')}</div></td>;
                const v = o?.[k]; return <td key={k} className={'num' + itmc(side2)}>{v != null ? num(v, k === 'gamma' ? 4 : k === 'delta' ? 2 : 1) : '-'}</td>;
              };
              const out = [];
              out.push(
                <tr key={r.strike} className={atm ? 'atm' : ''}>
                  {cols.map((x) => colTd(x.k, CE, 'CE'))}{ltpCell({ r: r, ot: "CE", o: CE, itm: ceItm })}{tickCell(r, 'CE', CE)}
                  <td className="dh-k"><b className="num">{r.strike}</b><small className="num">{pcrk != null ? num(pcrk, 2) : '-'}</small>{cfg.msr && <span className="msr">{S.maxPain === r.strike && tag('M', 'm')}{S.support?.strike === r.strike && tag('S', 'good')}{S.resistance?.strike === r.strike && tag('R', 'bad')}</span>}</td>
                  {tickCell(r, 'PE', PE)}{ltpCell({ r: r, ot: "PE", o: PE, itm: peItm })}{[...cols].reverse().map((x) => colTd(x.k, PE, 'PE'))}
                </tr>);
              if (r.strike === spotRowAfter) out.push(<tr key="spot" id="spot-row" className="dh-spot"><td colSpan={side} /><td className="dh-spot-k"><span className="spotpill num">{num(spot, 2)}</span></td><td colSpan={side} /></tr>);
              return out; })}</tbody></table></div></section>)}
        <p className="help mt">{cfg.mode === 'standard' ? 'Tap a price to trade it or add it to the builder. ' : cfg.mode === 'instant' ? 'Instant mode places paper market orders with one tap. ' : 'Tick strikes to build a basket. '}{c.oiChangeBasis}. Expiry in {num(c.daysToExpiry, 1)} days. Lot size {c.lot}. {real ? 'REAL mode is on: orders use real money.' : 'All orders are paper only.'}</p>
      </>}
      {loading && !c && <div className="skeleton" style={{ height: 420 }} />}

      {basket.length > 0 && <div className="basket-bar"><b>{basket.length} selected</b><span className="faint hide-m">{basket.map((b) => `${b.strike} ${b.ot}`).join(', ')}</span><span className="grow" /><button className="btn sm ghost" onClick={() => setBasket([])}>Clear</button><button className="btn sm ghost" onClick={() => setBsheet(true)}>Basket</button><button className="btn sm" onClick={() => toBuilder(basket)}>See in builder</button></div>}

      {pick && c && (() => { const o = pick.r[pick.ot]; return (
        <Sheet title={`${u.name} ${pick.r.strike} ${pick.ot}`} onClose={() => setPick(null)}>
          <div className="col gap-l"><div className="grid g3 keep"><div className="tile"><div className="k">LTP</div><div className="v num">{num(o.ltp)}</div></div><div className="tile"><div className="k">IV</div><div className="v num">{o.iv != null ? num(o.iv, 1) + '%' : '-'}</div></div><div className="tile"><div className="k">OI</div><div className="v num">{compact(o.oi)}</div></div></div>
            <div className="grid g4 keep num muted"><span>Delta {num(o.delta, 2)}</span><span>Gamma {num(o.gamma, 4)}</span><span>Theta {num(o.theta, 1)}</span><span>Vega {num(o.vega, 1)}</span></div>
            <div className="grid g2 keep"><button className="btn up" onClick={() => { setTicket({ id: o.id, symbol: o.symbol, lot: o.lot, side: 'BUY' }); setPick(null); }}>Buy</button><button className="btn down" onClick={() => { setTicket({ id: o.id, symbol: o.symbol, lot: o.lot, side: 'SELL' }); setPick(null); }}>Sell</button></div>
            <div className="grid g2 keep"><button className="btn ghost" onClick={() => toBuilder([{ ot: pick.ot, strike: pick.r.strike, side: 'BUY' }])}>Add long to builder</button><button className="btn ghost" onClick={() => toBuilder([{ ot: pick.ot, strike: pick.r.strike, side: 'SELL' }])}>Add short to builder</button></div></div>
        </Sheet>); })()}
      {ticket && <OrderTicket inst={ticket} side={ticket.side} onClose={() => setTicket(null)} />}

      {manage && <Sheet title="Chain settings" onClose={() => setManage(false)} foot={<><button className="btn ghost" onClick={() => setManage(false)}>Cancel</button><button className="btn" onClick={() => { setCfg(draft); setManage(false); }}>Save settings</button></>}>
        <div className="col gap-l">
          <div><div className="k-label">Chain mode</div>
            {[['standard', 'Standard', 'Tap a price to open the order ticket: market, limit, stop loss and target.'], ['instant', 'Instant mode', '1-tap trades. B and S buttons place paper market orders at once.'], ['basket', 'Basket mode', 'Tick several strikes, then execute them together or open them in the builder.']].map(([v, l, d]) => (
              <label key={v} className={'mode-opt' + (draft.mode === v ? ' on' : '')}><input type="radio" name="cm" checked={draft.mode === v} onChange={() => setDraft({ ...draft, mode: v })} /><span><b>{l}</b><small>{d}</small></span></label>))}</div>
          <div><div className="k-label">Manage columns</div>
            <p className="help" style={{ marginTop: 0 }}>Tick the columns to show and drag the handle (or use the arrows) to arrange them. The order is outer to inner on the call side and mirrored on the put side; LTP always stays next to the strike.</p>
            <div className="colmgr">{(draft.cols || DEF_COLS).map((x, i, arr) => (
              <div key={x.k} className={'colrow' + (dragK === x.k ? ' drag' : '')} draggable onDragStart={() => setDragK(x.k)} onDragEnd={() => setDragK(null)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (!dragK || dragK === x.k) return; const a = arr.filter((y) => y.k !== dragK); const j = a.findIndex((y) => y.k === x.k); a.splice(j, 0, arr.find((y) => y.k === dragK)); setDraft({ ...draft, cols: a }); setDragK(null); }}>
                <span className="grip" aria-hidden="true">⋮⋮</span>
                <Check checked={x.on} onChange={(v) => setDraft({ ...draft, cols: arr.map((y) => (y.k === x.k ? { ...y, on: v } : y)) })}>{COL_L[x.k]}</Check>
                <span className="grow" /><button className="btn xs ghost" disabled={i === 0} aria-label="Move up" onClick={() => { const a = [...arr]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setDraft({ ...draft, cols: a }); }}>↑</button><button className="btn xs ghost" disabled={i === arr.length - 1} aria-label="Move down" onClick={() => { const a = [...arr]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; setDraft({ ...draft, cols: a }); }}>↓</button>
              </div>))}</div>
            <Check checked={draft.msr} onChange={(v) => setDraft({ ...draft, msr: v })}>Max pain, support, resistance (M, S, R)</Check></div>
          <div><div className="k-label">Insights</div>
            <div className="ins-row">{[['oh', 'O=H', 'oh'], ['ol', 'O=L', 'ol'], ['hiv', 'High IV', 'iv'], ['hoi', 'High OI', 'oi'], ['hvol', 'High Vol', 'vol']].map(([k, l, c2]) => <button key={k} className={'ins ' + c2 + (draft[k] ? ' on' : '')} aria-pressed={!!draft[k]} onClick={() => setDraft({ ...draft, [k]: !draft[k] })}>{l}</button>)}</div>
            <p className="help">O=H: open equals high so far today (weak). O=L: open equals low (strong). High OI, High Vol and High IV badge the top 5 strikes on each side: Vol 1 is the highest volume, Vol 5 the fifth highest. IV works the same way.</p></div>
          <div><div className="k-label">Strikes</div><Seg value={draft.strikes} onChange={(v) => setDraft({ ...draft, strikes: v })} options={[{ v: 'active', l: 'Active (near ATM)' }, { v: 'all', l: 'All loaded' }]} /></div>
        </div>
      </Sheet>}

      {bsheet && <Sheet title={`Basket (${basket.length})`} onClose={() => setBsheet(false)} foot={<><button className="btn ghost" onClick={() => toBuilder(basket)}>See in builder</button><button className="btn" onClick={execBasket} disabled={busy || !basket.length}>{real ? 'Execute all (REAL)' : 'Execute all (paper)'}</button></>}>
        <div className="col">{basket.map((b) => (
          <div key={b.id} className="row between" style={{ padding: '8px 0', borderBottom: '1px solid var(--line-2)' }}>
            <div><b>{b.strike} {b.ot}</b><div className="faint num">LTP {num(b.ltp)} · lot {b.lot}</div></div>
            <div className="row" style={{ gap: 8 }}>
              <Seg value={b.side} onChange={(v) => setBasket((all) => all.map((x) => (x.id === b.id ? { ...x, side: v } : x)))} options={[{ v: 'BUY', l: 'Buy', tone: 'up' }, { v: 'SELL', l: 'Sell', tone: 'down' }]} />
              <button className="btn xs ghost" onClick={() => setBasket((all) => all.map((x) => (x.id === b.id ? { ...x, lots: Math.max(1, x.lots - 1) } : x)))}>-</button><b className="num">{b.lots}</b><button className="btn xs ghost" onClick={() => setBasket((all) => all.map((x) => (x.id === b.id ? { ...x, lots: x.lots + 1 } : x)))}>+</button>
              <button className="btn xs ghost" onClick={() => setBasket((all) => all.filter((x) => x.id !== b.id))} aria-label="Remove">x</button>
            </div></div>))}</div>
        <p className="help">{real ? 'REAL mode: these orders are sent to your broker as market orders.' : 'Orders fill at the current price with virtual money. Nothing is sent to your broker.'}</p>
      </Sheet>}
    </div>
  );
}
