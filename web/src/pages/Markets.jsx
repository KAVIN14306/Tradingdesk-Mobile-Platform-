import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { get, put } from '../lib/api.js';
import { num, pct, tone, compact } from '../lib/fmt.js';
import Icon from '../components/Icon.jsx';
import OrderTicket from '../components/OrderTicket.jsx';
import Search from '../components/Search.jsx';
import { Empty, Seg, useDebounced, useQuotes, useToast, usePoll } from '../components/ui.jsx';

const EXCH = ['All', 'NSE', 'BSE', 'NFO', 'BFO', 'MCX', 'CDS'];
export default function Markets() {
  const nav = useNavigate(); const toast = useToast();
  const [tab, setTab] = useState('watch'); const [q, setQ] = useState(''); const [ex, setEx] = useState('All'); const [res, setRes] = useState([]); const [wl, setWl] = useState({ ids: [], items: [] }); const [ticket, setTicket] = useState(null);
  const dq = useDebounced(q, 250);
  const loadWl = () => get('/watchlist').then(setWl).catch(() => {});
  useEffect(() => { loadWl(); }, []);
  useEffect(() => { if (tab !== 'browse') return undefined; let on = true; get(`/market/search?q=${encodeURIComponent(dq)}${ex !== 'All' ? '&exch=' + ex : ''}`).then((r) => on && setRes(r)).catch(() => {}); return () => { on = false; }; }, [dq, ex, tab]);
  const rows = tab === 'watch' ? wl.items : res; const quotes = useQuotes(useMemo(() => rows.slice(0, 60).map((r) => r.id), [rows]));
  const toggle = async (it) => { const has = wl.ids.includes(it.id), ids = has ? wl.ids.filter((x) => x !== it.id) : [...wl.ids, it.id]; await put('/watchlist', { ids }); toast(has ? `Removed ${it.symbol}` : `Added ${it.symbol} to watchlist`); loadWl(); };
  const { data: st } = usePoll(() => get('/market/status'), 30000, []);
  return (
    <div>
      <div className="page-head"><div><h1>Markets</h1><p className="sub">Live prices for indices and every listed stock. {st?.instruments?.source === 'builtin' ? 'The simulator lists about 120 popular stocks; connect Angel One to load every NSE, BSE, F&O, MCX and currency instrument.' : `${(st?.instruments?.count || 0).toLocaleString('en-IN')} instruments loaded from Angel One.`}</p></div><Seg value={tab} onChange={setTab} options={[{ v: 'watch', l: 'Watchlist' }, { v: 'browse', l: 'Browse all' }]} /></div>
      {tab === 'browse' && <div className="col mb"><Search onPick={(it) => nav(`/chart/${encodeURIComponent(it.id)}`)} placeholder="Search by symbol or company name" /><div className="chips">{EXCH.map((e) => <button key={e} className={'chip' + (ex === e ? ' on' : '')} onClick={() => setEx(e)}>{e}</button>)}</div><input className="input" placeholder="Filter the list below" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter list" /></div>}
      <section className="panel flush">
        {rows.length === 0 ? <Empty title={tab === 'watch' ? 'Your watchlist is empty' : 'No matches'} action={tab === 'watch' && <button className="btn sm" onClick={() => setTab('browse')}>Find instruments</button>}>{tab === 'watch' ? 'Star any instrument to keep it here.' : 'Try another exchange or a shorter search.'}</Empty> : (
          <div className="tablewrap"><table className="t"><thead><tr><th>Instrument</th><th className="r">Last</th><th className="r">Change</th><th className="r hide-m">High</th><th className="r hide-m">Low</th><th className="r hide-m">Volume</th><th /></tr></thead>
            <tbody>{rows.slice(0, 80).map((r) => { const p = quotes[r.id]; return (
              <tr key={r.id} className="click" onClick={() => nav(`/chart/${encodeURIComponent(r.id)}`)}>
                <td><b>{r.symbol}</b> <span className="badge">{r.exch}</span>{r.name && r.name !== r.symbol && <div className="faint" style={{ fontSize: 12 }}>{r.name}</div>}</td>
                <td className="r num"><b>{p ? num(p.ltp) : '-'}</b></td><td className={'r num ' + tone(p?.changePct)}>{p ? pct(p.changePct) : '-'}</td>
                <td className="r num hide-m">{p ? num(p.high) : '-'}</td><td className="r num hide-m">{p ? num(p.low) : '-'}</td><td className="r num hide-m">{p ? (r.type === 'INDEX' && !(p.volume > 0) ? <span className="faint" title="A calculated index with no traded volume">-</span> : compact(p.volume)) : '-'}</td>
                <td className="r" onClick={(e) => e.stopPropagation()}><div className="row end gap-s"><button className="btn xs ghost icon" aria-label="Toggle watchlist" onClick={() => toggle(r)}><Icon n="star" size={14} style={{ fill: wl.ids.includes(r.id) ? 'var(--amber)' : 'none', color: wl.ids.includes(r.id) ? 'var(--amber)' : undefined }} /></button>{r.type !== 'INDEX' && <button className="btn xs" onClick={() => setTicket(r)}>Trade</button>}</div></td>
              </tr>); })}</tbody></table></div>)}
      </section>
      {ticket && <OrderTicket inst={ticket} onClose={() => setTicket(null)} />}
    </div>
  );
}
