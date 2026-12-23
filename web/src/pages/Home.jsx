import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { get } from '../lib/api.js';
import { fmtDate, inr, num, pct, signedInr, tone } from '../lib/fmt.js';
import { Sparkline } from '../components/charts.jsx';
import Icon from '../components/Icon.jsx';
import { Empty, usePoll, useQuotes } from '../components/ui.jsx';
import { useAuth } from '../auth.jsx';

// The hero: where is Nifty, and where does the option market say it can go by expiry.
function RangeHero() {
  const { data: c } = usePoll(() => get('/market/chain?underlying=NIFTY&range=12'), 4000, []);
  const lq = useQuotes(c?.underlying?.id ? [c.underlying.id] : [])[c?.underlying?.id];
  if (!c) return <div className="panel"><div className="skeleton" style={{ height: 150 }} /></div>;
  const spot = lq?.ltp ?? c.underlying.spot, chgPct = lq?.changePct ?? c.underlying.changePct, s0 = c.underlying, s = c.summary, move = s.impliedMove || 0, base = s0.spot, lo = Math.min(base - move * 1.9, s.support?.strike ?? base - move), hi = Math.max(base + move * 1.9, s.resistance?.strike ?? base + move);
  const pos = (v) => `${Math.min(100, Math.max(0, ((v - lo) / (hi - lo)) * 100))}%`;
  return (
    <section className="panel" aria-label="Nifty expiry range">
      <div className="row between wrap top">
        <div><span className="muted">Nifty 50 to the {new Date(c.expiry + 'T00:00:00Z').toLocaleDateString('en-IN', { timeZone: 'UTC', day: 'numeric', month: 'short' })} expiry</span><div className="row" style={{ alignItems: 'baseline', gap: 12 }}><span className="num" style={{ fontFamily: 'var(--display)', fontSize: 38, fontWeight: 650, letterSpacing: '-0.03em' }}>{num(spot)}</span><span className={'num ' + tone(chgPct)} style={{ fontWeight: 650 }}>{pct(chgPct)}</span></div></div>
        <div className="row gap-l wrap"><div><div className="muted">Options imply a move of</div><b className="num" style={{ fontSize: 18 }}>{num(move, 0)} pts ({num(s.impliedMovePct, 2)}%)</b></div><div><div className="muted">PCR</div><b className="num" style={{ fontSize: 18 }}>{num(s.pcr, 2)}</b></div><div><div className="muted">Max pain</div><b className="num" style={{ fontSize: 18 }}>{num(s.maxPain, 0)}</b></div></div>
      </div>
      <div className="range-bar" style={{ margin: '44px 4px 14px', height: 86 }}>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 26, height: 6, borderRadius: 3, background: 'var(--line-2)' }} />
        <span className="num" title="Spot minus the ATM straddle" style={{ position: 'absolute', left: pos(spot - move), top: -2, transform: 'translateX(-50%)', fontSize: 10.5, color: 'var(--ink-3)' }}>{num(spot - move, 0)}</span><span className="num" title="Spot plus the ATM straddle" style={{ position: 'absolute', left: pos(spot + move), top: -2, transform: 'translateX(-50%)', fontSize: 10.5, color: 'var(--ink-3)' }}>{num(spot + move, 0)}</span>
        <div title="Range implied by the ATM straddle" style={{ position: 'absolute', left: pos(spot - move), width: `calc(${pos(spot + move)} - ${pos(spot - move)})`, top: 22, height: 14, borderRadius: 7, background: 'var(--surface-3)', border: '1px solid var(--line)' }} />
        {s.support && <div style={{ position: 'absolute', left: pos(s.support.strike), top: 14, transform: 'translateX(-50%)', textAlign: 'center' }}><div style={{ width: 2, height: 30, background: 'var(--up)', margin: '0 auto' }} /><div className="up num" style={{ fontSize: 11.5, fontWeight: 650, marginTop: 4 }}>{num(s.support.strike, 0)}</div><div className="faint" style={{ fontSize: 11 }}>support</div></div>}
        {s.resistance && <div style={{ position: 'absolute', left: pos(s.resistance.strike), top: 14, transform: 'translateX(-50%)', textAlign: 'center' }}><div style={{ width: 2, height: 30, background: 'var(--down)', margin: '0 auto' }} /><div className="down num" style={{ fontSize: 11.5, fontWeight: 650, marginTop: 4 }}>{num(s.resistance.strike, 0)}</div><div className="faint" style={{ fontSize: 11 }}>resistance</div></div>}
        <div style={{ position: 'absolute', left: pos(spot), top: -26, transform: 'translateX(-50%)', textAlign: 'center', zIndex: 2 }}><div className="num" style={{ background: 'var(--accent)', color: '#fff', fontWeight: 650, fontSize: 13, padding: '2px 8px', borderRadius: 6, whiteSpace: 'nowrap' }}>{num(spot, 2)}</div><div style={{ width: 3.5, height: 50, background: 'var(--accent)', borderRadius: 2, margin: '2px auto 0' }} /></div>
      </div>
      <div className="faint" style={{ fontSize: 12, marginTop: 2 }}>The shaded band is where the options market expects Nifty to finish by expiry (spot plus or minus the ATM straddle; its two end values are printed above it). Green is the strike with the most put open interest (support), red the most call open interest (resistance).</div>
    </section>
  );
}

function IndexCard({ x, quote }) {
  const { data } = usePoll(() => (x.id ? get(`/market/candles?id=${encodeURIComponent(x.id)}&interval=5&count=75`) : null), 20000, [x.id]);
  const vals = data?.candles?.map((c) => c.c);
  const q = quote || x;
  return (
    <Link to={x.id ? `/chart/${encodeURIComponent(x.id)}` : '/markets'} className="tile" style={{ display: 'block' }}>
      <div className="row between"><span className="k">{x.name}</span><span className={'num ' + tone(q.changePct)} style={{ fontWeight: 650, fontSize: 13 }}>{pct(q.changePct)}</span></div>
      <div className="row between" style={{ alignItems: 'flex-end' }}><div className="v num">{q.unavailable ? <span className="faint" style={{ fontSize: 14 }}>Unavailable right now</span> : num(q.ltp)}</div><Sparkline values={vals} width={86} height={32} /></div>
    </Link>
  );
}

const ACTIONS = [
  { to: '/backtest', icon: 'flask', t: 'Backtest a strategy', d: 'Build entry and exit rules, pick option legs, see the P&L curve.' },
  { to: '/tradingview', icon: 'tv', t: 'Import from TradingView', d: 'Paste your Pine Script strategy and replay it on history.' },
  { to: '/builder', icon: 'builder', t: 'Build a payoff', d: 'Straddles, strangles, spreads with Greeks and breakevens.' },
  { to: '/chain', icon: 'chain', t: 'Open the option chain', d: 'OI, change in OI, IV and Greeks by strike.' },
];

export default function Home() {
  const { user } = useAuth(); const nav = useNavigate();
  const { data: ov } = usePoll(() => get('/market/overview'), 20000, []);
  const ids = useMemo(() => (ov || []).map((x) => x.id).filter(Boolean), [ov]); const live = useQuotes(ids);
  const { data: runs } = usePoll(() => get('/backtests'), 0, []);
  const { data: fw } = usePoll(() => get('/forward'), 3000, []);
  const { data: paper } = usePoll(() => get('/paper'), 5000, []);
  return (
    <div className="col gap-l">
      <div className="page-head" style={{ marginBottom: 0 }}><div><h1>Good to see you, {user.username}</h1><p className="sub">Your desk for testing option ideas before they cost anything.</p></div></div>
      <RangeHero />
      <div className="grid g4">{(ov || []).slice(0, 4).map((x) => <IndexCard key={x.key} x={x} quote={x.id && live[x.id]} />)}</div>
      <div className="grid g4">{ACTIONS.map((a) => (
        <Link key={a.to} to={a.to} className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><Icon n={a.icon} size={22} /><h3>{a.t}</h3><span className="muted" style={{ fontSize: 13 }}>{a.d}</span></Link>
      ))}</div>
      <div className="grid g3">
        <section className="panel flush"><div className="head"><h3>Recent backtests</h3><Link className="btn ghost xs" to="/runs">See all</Link></div>
          {runs?.runs?.length ? runs.runs.slice(0, 5).map((r) => <Link key={r.id} to={`/backtest/${r.id}`} className="row between" style={{ padding: '10px 16px', borderTop: '1px solid var(--line-2)' }}><div style={{ minWidth: 0 }}><b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</b><span className="faint" style={{ fontSize: 12 }}>{r.underlying} on {fmtDate(r.createdAt / 1000)}, {r.trades} trades</span></div><b className={'num ' + tone(r.net)}>{signedInr(r.net)}</b></Link>) : <Empty title="No backtests yet" action={<button className="btn sm" onClick={() => nav('/backtest')}>Run your first</button>}>Your results will be saved here.</Empty>}
        </section>
        <section className="panel flush"><div className="head"><h3>Forward tests</h3><Link className="btn ghost xs" to="/forward">Open</Link></div>
          {fw?.tests?.length ? fw.tests.slice(0, 5).map((t) => <Link key={t.id} to={`/forward/${t.id}`} className="row between" style={{ padding: '10px 16px', borderTop: '1px solid var(--line-2)' }}><div><b>{t.name}</b><div className="faint" style={{ fontSize: 12 }}><span className={'badge ' + (t.status === 'running' ? 'up' : '')}>{t.status}</span> {t.trades} trades</div></div><b className={'num ' + tone(t.total)}>{signedInr(t.total)}</b></Link>) : <Empty title="Nothing running">Deploy a backtest to forward test it on live prices.</Empty>}
        </section>
        <section className="panel flush"><div className="head"><h3>Paper account</h3><Link className="btn ghost xs" to="/paper">Trade</Link></div>
          {paper ? <div style={{ padding: '0 16px 16px' }} className="col"><div className="stat-pair"><div><div className="muted">Equity</div><b className="num" style={{ fontSize: 22, fontFamily: 'var(--display)' }}>{inr(paper.equity)}</b></div><div><div className="muted">Open P&amp;L</div><b className={'num ' + tone(paper.unrealized)} style={{ fontSize: 22, fontFamily: 'var(--display)' }}>{signedInr(paper.unrealized)}</b></div></div><div className="muted">{paper.positions.filter((p) => p.qty).length} open positions, realised {signedInr(paper.realized)}</div></div> : <div className="skeleton" style={{ height: 90, margin: 16 }} />}
        </section>
      </div>
    </div>
  );
}
