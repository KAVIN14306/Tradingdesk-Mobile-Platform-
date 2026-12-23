import { Link, useNavigate, useParams } from 'react-router-dom';
import { del, get, post } from '../lib/api.js';
import { fmtDT, inr, num, signedInr, tone } from '../lib/fmt.js';
import { EquityChart } from '../components/charts.jsx';
import Icon from '../components/Icon.jsx';
import { Empty, Loading, Notice, usePoll, useToast } from '../components/ui.jsx';

const STATUS = { running: ['live', 'Running'], paused: ['sim', 'Paused'], stopped: ['', 'Stopped'] };
const Pill = ({ s }) => { const [c, l] = STATUS[s] || ['', s]; return <span className={'pill ' + c}><span className="dot" />{l}</span>; };

function List() {
  const { data, loading } = usePoll(() => get('/forward'), 3000, []);
  if (loading && !data) return <Loading />;
  const tests = data?.tests || [];
  return (
    <div>
      <div className="page-head"><div><h1>Forward tests</h1><p className="sub">Strategies running on the live market (or the simulator) right now, placing virtual trades. No real money is used.</p></div><Link className="btn" to="/backtest"><Icon n="plus" size={16} />New forward test</Link></div>
      {tests.length ? <div className="grid g3">{tests.map((t) => <Link key={t.id} to={'/forward/' + t.id} className="panel" style={{ display: 'block', color: 'inherit' }}>
        <div className="row between top"><b>{t.name}</b><Pill s={t.status} /></div>
        <div className={'num ' + tone(t.total)} style={{ fontFamily: 'var(--display)', fontSize: 26, fontWeight: 650, margin: '8px 0 2px' }}>{signedInr(t.total)}</div>
        <div className="faint" style={{ fontSize: 12.5 }}>{t.trades} closed trades · {t.open.length} open · {t.underlying}</div></Link>)}</div>
        : <Empty title="No forward tests running" action={<Link className="btn" to="/backtest">Set one up</Link>}>Build a strategy on the backtest form and choose Live at the top, or open any finished backtest and press "Deploy in forward test".</Empty>}
    </div>
  );
}

function Detail({ id }) {
  const nav = useNavigate(), toast = useToast();
  const { data: f, error, loading } = usePoll(() => get('/forward/' + id), 2000, [id]);
  const act = async (status) => { try { await post(`/forward/${id}/status`, { status }); toast(status === 'stopped' ? 'Stopped and positions closed' : status === 'paused' ? 'Paused' : 'Resumed'); } catch (e) { toast(e.message); } };
  const remove = async () => { if (!window.confirm('Delete this forward test and its history?')) return; await del('/forward/' + id); nav('/forward'); };
  if (error && !f) return <Empty title="Forward test not found" action={<Link className="btn" to="/forward">Back to list</Link>}>{error.message}</Empty>;
  if (loading && !f) return <Loading />;
  const res = f.result, S = res?.summary;
  return (
    <div>
      <div className="page-head"><div><div className="row gap-s"><Pill s={f.status} />{f.simulated && <span className="pill sim"><span className="dot" />Simulated market</span>}</div><h1 style={{ marginTop: 6 }}>{f.name}</h1><p className="sub">{f.underlying} · {f.interval} min candles · spot <b className="num">{num(f.spot)}</b> · started {fmtDT(f.startedAt)}</p></div>
        <div className="row gap-s wrap">
          {f.status === 'running' && <button className="btn ghost" onClick={() => act('paused')}><Icon n="pause" size={15} />Pause</button>}
          {f.status === 'paused' && <button className="btn" onClick={() => act('running')}><Icon n="play" size={15} />Resume</button>}
          {f.status !== 'stopped' && <button className="btn danger" onClick={() => act('stopped')}><Icon n="stop" size={15} />Stop and close</button>}
          <button className="btn ghost icon" aria-label="Delete forward test" onClick={remove}><Icon n="trash" size={16} /></button></div></div>
      {f.error && <div className="mb"><Notice kind="bad">{f.error}</Notice></div>}
      <div className="grid g4 mb">
        {[['Total P&L', signedInr(f.total), tone(f.total)], ['Realised', signedInr(f.realized), tone(f.realized)], ['Unrealised', signedInr(f.unrealized), tone(f.unrealized)], ['Closed trades', f.trades + (S ? ` · ${num(S.winRate, 0)}% won` : '')]].map(([k, v, c]) => <div className="tile" key={k}><div className="k">{k}</div><div className={'v ' + (c || '')}>{v}</div></div>)}</div>
      <section className="panel mb"><div className="head"><h3>Open positions</h3></div>
        {f.open.length ? f.open.map((o, i) => <div key={i} style={{ marginBottom: 10 }}><div className="row between"><b>{o.case}</b><b className={'num ' + tone(o.pnl)}>{signedInr(o.pnl, 2)}</b></div>
          <div className="tablewrap"><table className="t"><thead><tr><th>Leg</th><th>Side</th><th className="r">Qty</th><th className="r">Entry</th><th className="r">LTP</th><th className="r">SL</th><th className="r">Target</th><th className="r">P&amp;L</th></tr></thead>
            <tbody>{o.legs.map((l, j) => <tr key={j} style={{ opacity: l.open ? 1 : .55 }}><td>{l.label}{!l.open && <span className="faint"> · closed {l.reason}</span>}</td><td><span className={'badge ' + (l.side === 'BUY' ? 'up' : 'down')}>{l.side}</span></td><td className="r num">{l.qty}</td><td className="r num">{num(l.entry)}</td><td className="r num">{num(l.ltp)}</td><td className="r num">{l.sl ? num(l.sl) : '-'}</td><td className="r num">{l.tp ? num(l.tp) : '-'}</td><td className={'r num ' + tone(l.pnl)}>{signedInr(l.pnl, 2)}</td></tr>)}</tbody></table></div></div>)
          : <div className="muted">Nothing open. Waiting for the entry rules to fire on a closed candle.</div>}</section>
      <div className="grid g2 mb">
        <section className="panel"><div className="head"><h3>Profit and loss</h3></div>{res?.curve?.length > 1 ? <EquityChart curve={res.curve} height={240} /> : <div className="muted">The curve appears after the first trade closes.</div>}</section>
        <section className="panel"><div className="head"><h3>What it is waiting for</h3></div>{f.rules.map((r, i) => <div key={i} style={{ marginBottom: 8 }}><b>{r.name}</b><div className="help"><span className="up">Entry</span> {r.entry || 'start of window'}<br /><span className="down">Exit</span> {r.exit || 'end of window'}</div></div>)}</section></div>
      <section className="panel mb"><div className="head"><h3>Event log</h3></div>{f.events.length ? <div style={{ maxHeight: 280, overflow: 'auto' }}>{f.events.map((e, i) => <div key={i} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--line-2)', alignItems: 'flex-start' }}><span className="faint num" style={{ minWidth: 118, fontSize: 12.5 }}>{fmtDT(e.ts)}</span><span>{e.text || e.msg || JSON.stringify(e)}</span></div>)}</div> : <div className="muted">No events yet.</div>}</section>
      {S?.trades > 0 && <Link className="btn ghost" to="/forward"><Icon n="list" size={15} />All forward tests</Link>}
    </div>
  );
}
export default function Forward() { const { id } = useParams(); return id ? <Detail id={id} /> : <List />; }
