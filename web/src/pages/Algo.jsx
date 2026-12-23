import { Link, useNavigate, useParams } from 'react-router-dom';
import { del, get, post } from '../lib/api.js';
import { fmtDT, inr, num, signedInr, tone } from '../lib/fmt.js';
import { EquityChart } from '../components/charts.jsx';
import Icon from '../components/Icon.jsx';
import { Empty, Loading, Notice, Sheet, usePoll, useToast } from '../components/ui.jsx';
import { useState } from 'react';

const STATUS = { running: ['live', 'Running'], paused: ['sim', 'Paused'], stopped: ['', 'Stopped'] };
const Pill = ({ s }) => { const [c, l] = STATUS[s] || ['', s]; return <span className={'pill ' + c}><span className="dot" />{l}</span>; };

function DeploySheet({ onClose, onDeployed }) {
  const toast = useToast();
  const { data: runs } = usePoll(() => get('/backtests'), 0, []);
  const { data: mode } = usePoll(() => get('/trade/mode'), 0, []);
  const [runId, setRunId] = useState('');
  const [real, setReal] = useState(false);
  const [maxLoss, setMaxLoss] = useState('');
  const [maxProfit, setMaxProfit] = useState('');
  const [sched, setSched] = useState(false);
  const [from, setFrom] = useState('09:20');
  const [to, setTo] = useState('15:10');
  const [days, setDays] = useState([1, 2, 3, 4, 5]);
  const [busy, setBusy] = useState(false);
  const indicatorRuns = (runs?.runs || []).filter((r) => r.kind !== 'pine');
  const submit = async () => {
    if (!runId) { toast('Pick a saved strategy run'); return; }
    setBusy(true);
    try {
      const risk = {};
      if (maxLoss) risk.maxLoss = Number(maxLoss);
      if (maxProfit) risk.maxProfit = Number(maxProfit);
      const schedule = { enabled: sched, from, to, days };
      const r = await post('/algo', { runId, real, risk, schedule });
      toast('Algo deployed');
      onDeployed(r.id);
      onClose();
    } catch (e) { toast(e.message); }
    finally { setBusy(false); }
  };
  const toggleDay = (d) => setDays((prev) => prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort());
  return (
    <Sheet title="Deploy an algo" onClose={onClose} foot={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" disabled={busy} onClick={submit}>{busy ? 'Deploying...' : 'Deploy'}</button></>}>
      <div className="col" style={{ gap: 14 }}>
        <div>
          <div className="muted mb">Strategy (from a saved backtest run)</div>
          <select className="input" value={runId} onChange={(e) => setRunId(e.target.value)} style={{ width: '100%' }}>
            <option value="">Choose a run...</option>
            {indicatorRuns.map((r) => <option key={r.id} value={r.id}>{r.name} - {r.underlying} - {r.trades} trades</option>)}
          </select>
          {!indicatorRuns.length && <div className="help mt">Run a backtest first, then deploy it here. Pine scripts are not supported yet.</div>}
        </div>
        <div>
          <div className="muted mb">Execution</div>
          <label className="row gap-s" style={{ cursor: 'pointer' }}><input type="checkbox" checked={real} onChange={(e) => setReal(e.target.checked)} /> Real money (uses your broker account; otherwise paper)</label>
          {real && <div className="help mt">Requires REAL mode to be enabled in the top bar. Algo will refuse to send real orders if REAL mode is off.</div>}
          <div className="faint" style={{ fontSize: 12, marginTop: 4 }}>Current trading mode: <b>{mode?.mode || 'paper'}</b></div>
        </div>
        <div className="grid g2">
          <div><div className="muted mb">Max loss (INR, 0 = off)</div><input className="input" type="number" value={maxLoss} onChange={(e) => setMaxLoss(e.target.value)} placeholder="0" /></div>
          <div><div className="muted mb">Max profit (INR, 0 = off)</div><input className="input" type="number" value={maxProfit} onChange={(e) => setMaxProfit(e.target.value)} placeholder="0" /></div>
        </div>
        <div>
          <label className="row gap-s" style={{ cursor: 'pointer' }}><input type="checkbox" checked={sched} onChange={(e) => setSched(e.target.checked)} /> Schedule (time window)</label>
          {sched && <div className="col" style={{ gap: 8, marginTop: 8 }}>
            <div className="row gap-s"><span className="muted" style={{ minWidth: 50 }}>From</span><input className="input" type="time" value={from} onChange={(e) => setFrom(e.target.value)} /><span className="muted" style={{ minWidth: 30 }}>To</span><input className="input" type="time" value={to} onChange={(e) => setTo(e.target.value)} /></div>
            <div className="row gap-s wrap">{[0, 1, 2, 3, 4, 5, 6].map((d) => <button key={d} className={'btn xs' + (days.includes(d) ? '' : ' ghost')} onClick={() => toggleDay(d)}>{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]}</button>)}</div>
          </div>}
        </div>
      </div>
    </Sheet>
  );
}

function List() {
  const nav = useNavigate();
  const toast = useToast();
  const { data, loading } = usePoll(() => get('/algo'), 3000, []);
  const [deploy, setDeploy] = useState(false);
  const algos = data?.algos || [];
  const killAll = async () => { if (!window.confirm('Stop all algos and close positions?')) return; try { await post('/algo/killall'); toast('All algos stopped'); } catch (e) { toast(e.message); } };
  return (
    <div>
      <div className="page-head"><div><h1>Algo automation</h1><p className="sub">Strategies that trade automatically on the live market (or simulator), with risk limits, scheduling and an audit trail. Stronger than a plain forward test: every entry and exit is routed to your paper or real broker account.</p></div>
        <div className="row gap-s"><button className="btn ghost danger" onClick={killAll}><Icon n="stop" size={15} />Kill all</button><button className="btn" onClick={() => setDeploy(true)}><Icon n="bolt" size={15} />Deploy algo</button></div></div>
      {loading && !data && <Loading />}
      {algos.length ? <div className="grid g3">{algos.map((a) => <Link key={a.id} to={'/algo/' + a.id} className="panel" style={{ display: 'block', color: 'inherit' }}>
        <div className="row between top"><b>{a.name}</b><div className="row gap-s"><span className={'badge ' + (a.real ? 'down' : 'up')}>{a.real ? 'REAL' : 'PAPER'}</span><Pill s={a.status} /></div></div>
        <div className={'num ' + tone(a.total)} style={{ fontFamily: 'var(--display)', fontSize: 26, fontWeight: 650, margin: '8px 0 2px' }}>{signedInr(a.total)}</div>
        <div className="faint" style={{ fontSize: 12.5 }}>{a.trades} closed A� {a.open.length} open A� {a.underlying} A� {a.real ? 'real money' : 'paper'}</div>
        {(a.risk?.maxLoss || a.risk?.maxProfit) && <div className="help mt">Risk: {a.risk.maxLoss ? `loss ${inr(a.risk.maxLoss)}` : ''} {a.risk.maxProfit ? `profit ${inr(a.risk.maxProfit)}` : ''}</div>}
      </Link>)}</div>
        : <Empty title="No algos deployed" action={<button className="btn" onClick={() => setDeploy(true)}><Icon n="bolt" size={15} />Deploy your first algo</button>}>Build a strategy on the Backtest page, save the run, then deploy it here to trade automatically.</Empty>}
      {deploy && <DeploySheet onClose={() => setDeploy(false)} onDeployed={(id) => nav('/algo/' + id)} />}
    </div>
  );
}

function Detail({ id }) {
  const nav = useNavigate(), toast = useToast();
  const { data: a, error, loading } = usePoll(() => get('/algo/' + id), 2000, [id]);
  const act = async (status) => { try { await post(`/algo/${id}/status`, { status }); toast(status === 'stopped' ? 'Stopped and positions closed' : status === 'paused' ? 'Paused' : 'Resumed'); } catch (e) { toast(e.message); } };
  const remove = async () => { if (!window.confirm('Delete this algo and its history?')) return; await del('/algo/' + id); nav('/algo'); };
  if (error && !a) return <Empty title="Algo not found" action={<Link className="btn" to="/algo">Back to list</Link>}>{error.message}</Empty>;
  if (loading && !a) return <Loading />;
  const res = a.result, S = res?.summary;
  return (
    <div>
      <div className="page-head"><div><div className="row gap-s"><Pill s={a.status} /><span className={'badge ' + (a.real ? 'down' : 'up')}>{a.real ? 'REAL MONEY' : 'PAPER'}</span>{a.simulated && <span className="pill sim"><span className="dot" />Simulated market</span>}</div><h1 style={{ marginTop: 6 }}>{a.name}</h1><p className="sub">{a.underlying} A� {a.interval} min candles A� spot <b className="num">{num(a.spot)}</b> A� started {fmtDT(a.startedAt)}{a.schedule?.enabled ? ` A� window ${a.schedule.from}-${a.schedule.to}` : ''}</p></div>
        <div className="row gap-s wrap">
          {a.status === 'running' && <button className="btn ghost" onClick={() => act('paused')}><Icon n="pause" size={15} />Pause</button>}
          {a.status === 'paused' && <button className="btn" onClick={() => act('running')}><Icon n="play" size={15} />Resume</button>}
          {a.status !== 'stopped' && <button className="btn danger" onClick={() => act('stopped')}><Icon n="stop" size={15} />Stop and close</button>}
          <button className="btn ghost icon" aria-label="Delete algo" onClick={remove}><Icon n="trash" size={16} /></button></div></div>
      {a.error && <div className="mb"><Notice kind="bad">{a.error}</Notice></div>}
      <div className="grid g4 mb">
        {[['Total P&L', signedInr(a.total), tone(a.total)], ['Realised', signedInr(a.realized), tone(a.realized)], ['Unrealised', signedInr(a.unrealized), tone(a.unrealized)], ['Closed trades', a.trades + (S ? ` A� ${num(S.winRate, 0)}% won` : '')]].map(([k, v, c]) => <div className="tile" key={k}><div className="k">{k}</div><div className={'v ' + (c || '')}>{v}</div></div>)}</div>
      <section className="panel mb"><div className="head"><h3>Open positions</h3></div>
        {a.open.length ? a.open.map((o, i) => <div key={i} style={{ marginBottom: 10 }}><div className="row between"><b>{o.case}</b><b className={'num ' + tone(o.pnl)}>{signedInr(o.pnl, 2)}</b></div>
          <div className="tablewrap"><table className="t"><thead><tr><th>Leg</th><th>Side</th><th className="r">Qty</th><th className="r">Entry</th><th className="r">LTP</th><th className="r">SL</th><th className="r">Target</th><th className="r">P&amp;L</th></tr></thead>
            <tbody>{o.legs.map((l, j) => <tr key={j} style={{ opacity: l.open ? 1 : .55 }}><td>{l.label}{!l.open && <span className="faint"> A� closed {l.reason}</span>}</td><td><span className={'badge ' + (l.side === 'BUY' ? 'up' : 'down')}>{l.side}</span></td><td className="r num">{l.qty}</td><td className="r num">{num(l.entry)}</td><td className="r num">{num(l.ltp)}</td><td className="r num">{l.sl ? num(l.sl) : '-'}</td><td className="r num">{l.tp ? num(l.tp) : '-'}</td><td className={'r num ' + tone(l.pnl)}>{signedInr(l.pnl, 2)}</td></tr>)}</tbody></table></div></div>)
          : <div className="muted">Nothing open. Waiting for the entry rules to fire on a closed candle.</div>}</section>
      <div className="grid g2 mb">
        <section className="panel"><div className="head"><h3>Profit and loss</h3></div>{res?.curve?.length > 1 ? <EquityChart curve={res.curve} height={240} /> : <div className="muted">The curve appears after the first trade closes.</div>}</section>
        <section className="panel"><div className="head"><h3>Risk and schedule</h3></div>
          <div className="help"><b>Risk limits:</b> max loss {a.risk?.maxLoss ? inr(a.risk.maxLoss) : 'off'}, max profit {a.risk?.maxProfit ? inr(a.risk.maxProfit) : 'off'}.</div>
          <div className="help"><b>Schedule:</b> {a.schedule?.enabled ? `${a.schedule.from}-${a.schedule.to} on ${(a.schedule.days || []).map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]).join(', ')}` : 'always on'}.</div>
          <div className="help"><b>Rules waiting:</b></div>
          {a.rules?.map((r, i) => <div key={i} style={{ marginBottom: 6 }}><b>{r.name}</b><div className="help"><span className="up">Entry</span> {r.entry || 'start of window'}<br /><span className="down">Exit</span> {r.exit || 'end of window'}</div></div>)}</section></div>
      <section className="panel mb"><div className="head"><h3>Audit log</h3></div>{a.audit?.length ? <div style={{ maxHeight: 280, overflow: 'auto' }}>{a.audit.map((e, i) => <div key={i} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--line-2)', alignItems: 'flex-start' }}><span className="faint num" style={{ minWidth: 118, fontSize: 12.5 }}>{fmtDT(e.ts)}</span><span>{e.text || e.msg || JSON.stringify(e)}</span></div>)}</div> : <div className="muted">No events yet.</div>}</section>
      <div className="row gap-s"><Link className="btn ghost" to="/algo"><Icon n="list" size={15} />All algos</Link></div>
    </div>
  );
}
export default function Algo() { const { id } = useParams(); return id ? <Detail id={id} /> : <List />; }
