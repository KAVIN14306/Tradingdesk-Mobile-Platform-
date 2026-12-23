import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { del, get, post } from '../lib/api.js';
import { downloadCsv, fmtDT, num, signedInr, tone } from '../lib/fmt.js';
import { MonthHeat, useWidth } from '../components/charts.jsx';
import { PnlPeriods } from '../components/ResultsExtras.jsx';
import Icon from '../components/Icon.jsx';
import { Empty, Loading, Notice, Num, Seg, Spinner, useToast } from '../components/ui.jsx';

const COLORS = ['#5b8def', '#e8833a', '#2fb585', '#b36ae2', '#e5566d', '#2bb7c9', '#c9a227', '#7c8aa5'];
const PAGE = 20;
const Tile = ({ k, v, s, cls = '' }) => <div className="tile"><div className="k">{k}</div><div className={'v ' + cls}>{v}</div>{s && <div className="s">{s}</div>}</div>;
const dayLabel = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' });
const lin = (d0, d1, r0, r1) => (v) => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);
const nice = (lo, hi, n = 5) => { const span = hi - lo || 1, p = 10 ** Math.floor(Math.log10(span / n)), f = span / n / p, st = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p, o = []; for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) o.push(Math.abs(v) < 1e-9 ? 0 : v); return o; };
const short = (n) => { const a = Math.abs(n); return (n < 0 ? '-' : '') + (a >= 1e7 ? (a / 1e7).toFixed(1) + 'Cr' : a >= 1e5 ? (a / 1e5).toFixed(1) + 'L' : a >= 1e3 ? (a / 1e3).toFixed(0) + 'k' : Math.round(a)); };

// Combined equity (bold) with each strategy as a thin line, plus a drawdown strip. One shared date axis.
function PortfolioChart({ daily, members, showMembers, height = 330 }) {
  const ref = useRef(null), w = useWidth(ref), [hv, setHv] = useState(null);
  const m = { l: 58, r: 12, t: 10, b: 24 }, ddH = 70, gap = 14, h1 = height - ddH - gap;
  const n = daily.dates.length;
  const d = useMemo(() => {
    const vals = [...daily.combined, 0]; if (showMembers) daily.series.forEach((s) => vals.push(...s.values));
    const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.08 || 1;
    return { lo: lo - pad, hi: hi + pad, ddLo: Math.min(0, ...daily.drawdown) * 1.1 || -1 };
  }, [daily, showMembers]);
  if (n < 2) return <div className="empty">Not enough trading days to draw a curve.</div>;
  const x = lin(0, n - 1, m.l, w - m.r), y = lin(d.lo, d.hi, h1 - m.b, m.t), yd = lin(d.ddLo, 0, height - 4, h1 + gap);
  const path = (vals, fy) => vals.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + fy(v).toFixed(1)).join('');
  const ticks = nice(d.lo, d.hi, 4), xk = w < 520 ? 2 : 4, xt = Array.from({ length: xk + 1 }, (_, k) => Math.round((k * (n - 1)) / xk));
  const onMove = (e) => { const r = ref.current.getBoundingClientRect(), px = (e.touches ? e.touches[0].clientX : e.clientX) - r.left; const i = Math.round(((px - m.l) / (w - m.l - m.r)) * (n - 1)); setHv(Math.max(0, Math.min(n - 1, i))); };
  const ddPath = path(daily.drawdown, yd) + `L${x(n - 1).toFixed(1)} ${yd(0).toFixed(1)}L${x(0).toFixed(1)} ${yd(0).toFixed(1)}Z`;
  return (
    <div ref={ref} style={{ position: 'relative', width: '100%' }}>
      <svg width={w} height={height} onMouseMove={onMove} onTouchMove={onMove} onMouseLeave={() => setHv(null)} role="img" aria-label="Combined equity curve and drawdown" style={{ display: 'block', touchAction: 'pan-y' }}>
        {ticks.map((t) => <g key={t}><line x1={m.l} x2={w - m.r} y1={y(t)} y2={y(t)} stroke="var(--line-2)" /><text x={m.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--ink-3)">{short(t)}</text></g>)}
        <line x1={m.l} x2={w - m.r} y1={y(0)} y2={y(0)} stroke="var(--line)" strokeDasharray="3 3" />
        {showMembers && daily.series.map((s, i) => <path key={s.id} d={path(s.values, y)} fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth="1.4" opacity=".85" />)}
        <path d={path(daily.combined, y)} fill="none" stroke="var(--ink)" strokeWidth="2.4" strokeLinejoin="round" />
        <text x={m.l - 8} y={yd(d.ddLo) - 2} textAnchor="end" fontSize="10" fill="var(--ink-3)">{short(d.ddLo / 1.1)}</text>
        <text x={m.l - 8} y={yd(0) + 10} textAnchor="end" fontSize="10" fill="var(--ink-3)">0</text>
        <path d={ddPath} fill="var(--down)" opacity=".22" /><path d={path(daily.drawdown, yd)} fill="none" stroke="var(--down)" strokeWidth="1.2" />
        <text x={w - m.r} y={h1 + gap + 11} textAnchor="end" fontSize="10" fill="var(--ink-3)">Drawdown</text>
        {xt.map((i) => <text key={'a' + i} x={x(i)} y={h1 - 6 + 4} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize="11" fill="var(--ink-3)">{dayLabel(daily.dates[i])}</text>)}
        {hv != null && <line x1={x(hv)} x2={x(hv)} y1={m.t} y2={height} stroke="var(--ink-3)" strokeDasharray="3 3" />}
      </svg>
      {hv != null && (
        <div className="pf-tip" style={{ left: Math.min(Math.max(x(hv) + 10, 4), w - 190) }}>
          <b>{dayLabel(daily.dates[hv])}</b>
          <div className="row between gap-s"><span><i style={{ background: 'var(--ink)' }} />Portfolio</span><span className={'num ' + tone(daily.combined[hv])}>{signedInr(daily.combined[hv])}</span></div>
          {showMembers && daily.series.map((s, i) => <div key={s.id} className="row between gap-s"><span><i style={{ background: COLORS[i % COLORS.length] }} />{s.name.length > 18 ? s.name.slice(0, 17) + '…' : s.name}</span><span className={'num ' + tone(s.values[hv])}>{signedInr(s.values[hv])}</span></div>)}
          <div className="row between gap-s"><span className="faint">Drawdown</span><span className="num down">{signedInr(daily.drawdown[hv])}</span></div>
        </div>
      )}
    </div>
  );
}

function Correlation({ corr }) {
  const { names, matrix } = corr;
  if (names.length < 2) return <div className="help">Add a second backtest to see how the strategies move together.</div>;
  const bg = (v) => (v == null ? 'transparent' : v >= 0 ? `color-mix(in srgb, var(--down) ${Math.round(Math.abs(v) * 55)}%, transparent)` : `color-mix(in srgb, var(--up) ${Math.round(Math.abs(v) * 55)}%, transparent)`);
  return (
    <div className="tablewrap"><table className="t pf-corr"><thead><tr><th />{names.map((n, i) => <th key={i} className="r" title={n}><i className="pf-dot" style={{ background: COLORS[i % COLORS.length] }} />{n.length > 12 ? n.slice(0, 11) + '…' : n}</th>)}</tr></thead>
      <tbody>{matrix.map((row, i) => <tr key={i}><th title={names[i]}><i className="pf-dot" style={{ background: COLORS[i % COLORS.length] }} />{names[i].length > 16 ? names[i].slice(0, 15) + '…' : names[i]}</th>{row.map((v, j) => <td key={j} className="r num" style={{ background: i === j ? 'var(--surface-3)' : bg(v), fontWeight: 600 }}>{i === j ? '1.00' : v == null ? '-' : v.toFixed(2)}</td>)}</tr>)}</tbody></table>
      <div className="help" style={{ marginTop: 8 }}>Correlation of daily P&amp;L. Green means the strategies tend to offset each other, red means they win and lose together.</div></div>
  );
}

function Trades({ rows }) {
  const [page, setPage] = useState(0); useEffect(() => setPage(0), [rows]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), view = rows.slice(page * PAGE, page * PAGE + PAGE);
  const csv = () => downloadCsv('portfolio-trades.csv', [['Strategy', 'Case', 'Entry', 'Exit', 'Exit reason', 'Net P&L'], ...rows.map((t) => [t.strategy, t.case, fmtDT(t.entryTs), fmtDT(t.exitTs), t.reason, t.pnl])]);
  return (
    <section className="panel flush">
      <div className="head" style={{ padding: '14px 16px 0' }}><h3>All trades <span className="faint">({rows.length})</span></h3><button className="btn sm ghost" onClick={csv}><Icon n="download" size={14} />CSV</button></div>
      <div className="tablewrap"><table className="t"><thead><tr><th>Strategy</th><th>Entry</th><th>Exit</th><th>Exit reason</th><th className="r">Net P&amp;L</th></tr></thead>
        <tbody>{view.map((t, i) => <tr key={i}><td>{t.strategy}</td><td>{fmtDT(t.entryTs)}</td><td>{fmtDT(t.exitTs)}</td><td><span className="badge">{t.reason}</span></td><td className={'r num ' + tone(t.pnl)} style={{ fontWeight: 600 }}>{signedInr(t.pnl)}</td></tr>)}</tbody></table></div>
      {pages > 1 && <div className="row between wrap" style={{ padding: 12 }}><span className="muted">Page {page + 1} of {pages}</span><div className="pager"><button disabled={!page} onClick={() => setPage(page - 1)}>Prev</button><button disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</button></div></div>}
    </section>
  );
}

export default function Portfolio() {
  const toast = useToast(), [sp] = useSearchParams();
  const [runs, setRuns] = useState(null), [saved, setSaved] = useState([]), [sel, setSel] = useState({}), [capital, setCapital] = useState(''), [q, setQ] = useState('');
  const [res, setRes] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [showMembers, setShowMembers] = useState(true), [pfId, setPfId] = useState('');
  const loadSaved = () => get('/portfolios').then((r) => setSaved(r.portfolios || [])).catch(() => {});
  useEffect(() => {
    get('/backtests').then((r) => {
      setRuns(r.runs || []);
      const ids = (sp.get('runs') || '').split(',').filter(Boolean); if (ids.length) setSel(Object.fromEntries(ids.filter((id) => (r.runs || []).some((x) => x.id === id)).map((id) => [id, 1])));
    }).catch((e) => toast(e.message));
    loadSaved();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const items = useMemo(() => Object.entries(sel).map(([id, weight]) => ({ id, weight })), [sel]);
  const key = JSON.stringify(items) + '|' + capital;
  useEffect(() => {
    if (!items.length) { setRes(null); setErr(''); return undefined; }
    let on = true; setBusy(true);
    const t = setTimeout(() => {
      post('/portfolio/combine', { items, capital: Number(capital) || undefined }).then((r) => { if (on) { setRes(r); setErr(''); } }).catch((e) => on && setErr(e.message)).finally(() => on && setBusy(false));
    }, 300);
    return () => { on = false; clearTimeout(t); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (id) => setSel((s) => { const n = { ...s }; if (n[id]) delete n[id]; else n[id] = 1; return n; });
  const setW = (id, w) => setSel((s) => ({ ...s, [id]: w > 0 ? w : 1 }));
  const filtered = (runs || []).filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()));
  const allOn = filtered.length > 0 && filtered.every((r) => sel[r.id]);
  const selectAll = () => setSel((s) => { const n = { ...s }; filtered.forEach((r) => { if (allOn) delete n[r.id]; else n[r.id] = n[r.id] || 1; }); return n; });
  const removeRun = async (r) => {
    if (!window.confirm(`Delete the saved backtest "${r.name}"? This removes it from Saved runs and from every portfolio that uses it.`)) return;
    try { await del('/backtests/' + r.id); setRuns((x) => x.filter((y) => y.id !== r.id)); setSel((s) => { const n = { ...s }; delete n[r.id]; return n; }); toast('Backtest deleted'); } catch (e) { toast(e.message); }
  };
  const open = (p) => { setPfId(p.id); setCapital(p.capital ? String(p.capital) : ''); setSel(Object.fromEntries(p.items.filter((i) => (runs || []).some((r) => r.id === i.id)).map((i) => [i.id, i.weight || 1]))); };
  const savePf = async () => {
    const cur = saved.find((p) => p.id === pfId), name = window.prompt('Name this portfolio', cur?.name || 'My portfolio'); if (!name) return;
    try { const r = await post('/portfolios', { id: cur?.id, name, items, capital: Number(capital) || null }); setPfId(r.id); toast('Portfolio saved'); loadSaved(); } catch (e) { toast(e.message); }
  };
  const delPf = async () => { const cur = saved.find((p) => p.id === pfId); if (!cur || !window.confirm(`Delete portfolio "${cur.name}"? Your backtests are not affected.`)) return; await del('/portfolios/' + cur.id); setPfId(''); loadSaved(); };
  const exportSummary = () => res && downloadCsv('portfolio-summary.csv', [['Strategy', 'Weight', 'Trades', 'Net P&L', 'Win rate %', 'Max drawdown', 'Share of profit %'], ...res.members.map((p) => [p.name, p.weight, p.trades, p.net, p.winRate, p.maxDrawdown, p.contribPct]), ['Portfolio', '', res.summary.trades, res.summary.net, res.summary.winRate, res.summary.maxDrawdown, 100]]);

  if (!runs) return <Loading />;
  const S = res?.summary, D = res?.diversification;
  return (
    <div>
      <div className="page-head"><div><h1>Portfolio</h1><p className="sub">Combine several saved backtests into one portfolio and see how they behave together: the joint equity curve, drawdown, each strategy's share of the profit, and how much they diversify each other.</p></div>
        <div className="row gap-s wrap">
          {saved.length > 0 && <select className="select sm" aria-label="Saved portfolios" value={pfId} onChange={(e) => { const p = saved.find((x) => x.id === e.target.value); if (p) open(p); else setPfId(''); }}><option value="">Saved portfolios…</option>{saved.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
          <button className="btn sm" disabled={!items.length} onClick={savePf}><Icon n="save" size={14} />Save portfolio</button>
          {pfId && <button className="btn sm danger" onClick={delPf} aria-label="Delete saved portfolio"><Icon n="trash" size={14} /></button>}
        </div></div>

      {!runs.length ? <Empty title="No backtests to combine yet" action={<Link className="btn" to="/backtest">Run a backtest</Link>}>Every backtest you run is saved automatically. Run two or more, then come back here to see them as one portfolio.</Empty> : (
        <section className="panel flush mb">
          <div className="head" style={{ padding: '14px 16px 0' }}><div><h3>1. Choose backtests</h3><div className="faint" style={{ fontSize: 12.5 }}>{items.length} selected of {runs.length}. Weight is a lot multiplier: 2 means this strategy trades twice the size.</div></div>
            <div className="row gap-s wrap"><input className="input sm" placeholder="Search" aria-label="Search backtests" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 150 }} />
              <label className="row gap-s" style={{ fontSize: 13 }}>Total capital<Num className="sm" style={{ width: 120 }} min={0} step={50000} value={capital} placeholder="Auto" onChange={(v) => setCapital(v === '' || v == null ? '' : String(v))} /></label></div></div>
          <div className="tablewrap" style={{ maxHeight: 340, overflowY: 'auto' }}><table className="t">
            <thead><tr><th style={{ width: 34 }}><input type="checkbox" aria-label="Select all" checked={allOn} onChange={selectAll} /></th><th>Backtest</th><th>Instrument</th><th className="r">Trades</th><th className="r">Net P&amp;L</th><th className="r">Max DD</th><th className="r" style={{ width: 120 }}>Weight</th><th style={{ width: 44 }}><span className="sr-only">Remove</span></th></tr></thead>
            <tbody>{filtered.map((r) => <tr key={r.id} className={sel[r.id] ? 'click' : ''} style={sel[r.id] ? { background: 'var(--accent-soft)' } : null}>
              <td><input type="checkbox" aria-label={`Select ${r.name}`} checked={!!sel[r.id]} onChange={() => toggle(r.id)} /></td>
              <td onClick={() => toggle(r.id)} style={{ cursor: 'pointer' }}><b>{r.name}</b><div className="faint" style={{ fontSize: 12 }}>{r.from} to {r.to}{r.kind === 'pine' ? ' · TradingView' : ''}</div></td>
              <td>{r.underlying}</td><td className="r num">{r.trades ?? '-'}</td><td className={'r num ' + tone(r.net)}>{signedInr(r.net)}</td><td className="r num down">{num(r.maxDrawdown, 0)}</td>
              <td className="r">{sel[r.id] ? <Num className="sm" style={{ width: 84 }} min={0.25} step={0.25} value={sel[r.id]} onChange={(v) => setW(r.id, Number(v))} /> : <span className="faint">-</span>}</td>
              <td className="r"><button className="btn ghost xs icon" aria-label={`Delete ${r.name}`} title="Delete this backtest" onClick={() => removeRun(r)}><Icon n="trash" size={15} /></button></td></tr>)}</tbody></table></div>
        </section>
      )}

      {err && <Notice kind="bad">{err}</Notice>}
      {!items.length && runs.length > 0 && <Empty title="Pick two or more backtests">Tick the backtests above. The combined results appear here straight away.</Empty>}
      {busy && !res && <Loading label="Combining" />}
      {S && (
        <div style={{ opacity: busy ? 0.6 : 1, transition: 'opacity .15s' }}>
          <div className="row between wrap mb"><h3>2. Combined result {busy && <Spinner />}</h3><button className="btn sm ghost" onClick={exportSummary}><Icon n="download" size={14} />Summary CSV</button></div>
          <div className="grid g4 mb pf-kpis">
            <Tile k="Net P&L" v={signedInr(S.net)} cls={tone(S.net)} s={`${S.returnPct}% on ${signedInr(S.capital).replace('+', '₹').replace('₹₹', '₹')}`} />
            <Tile k="Max drawdown" v={'-' + num(S.maxDrawdown, 0)} cls="down" s={`${S.maxDrawdownPct}% of capital`} />
            <Tile k="Sharpe (daily)" v={num(S.sharpe, 2)} s={S.calmar != null ? `Return / drawdown ${S.calmar}` : ''} />
            <Tile k="Win rate" v={S.winRate + '%'} s={`${S.trades} trades from ${S.members} strategies`} />
            <Tile k="Profit factor" v={S.profitFactor == null ? '∞' : num(S.profitFactor, 2)} s={`Expectancy ${signedInr(S.expectancy)}/trade`} />
            <Tile k="Profitable days" v={S.profitDaysPct + '%'} s={`${S.tradingDays} trading days`} />
            <Tile k="Best day" v={signedInr(S.bestDay)} cls="up" />
            <Tile k="Worst day" v={signedInr(S.worstDay)} cls="down" />
          </div>

          <section className="panel mb">
            <div className="row between wrap mb"><h3>Equity and drawdown</h3><div className="row gap-s wrap"><Seg value={showMembers ? 'all' : 'one'} onChange={(v) => setShowMembers(v === 'all')} options={[{ v: 'all', l: 'With strategies' }, { v: 'one', l: 'Portfolio only' }]} /></div></div>
            <PortfolioChart daily={res.daily} members={res.members} showMembers={showMembers} />
            <div className="row gap-s wrap pf-legend"><span><i style={{ background: 'var(--ink)' }} />Portfolio</span>{res.members.map((p, i) => <span key={p.id}><i style={{ background: COLORS[i % COLORS.length] }} />{p.name}</span>)}</div>
          </section>

          <div className="grid g2 mb" style={{ alignItems: 'start' }}>
            <section className="panel flush"><div className="head" style={{ padding: '14px 16px 0' }}><h3>Contribution</h3></div>
              <div className="tablewrap"><table className="t"><thead><tr><th>Strategy</th><th className="r">Weight</th><th className="r">Net P&amp;L</th><th className="r">Win %</th><th className="r">Max DD</th><th style={{ minWidth: 120 }}>Share of profit</th></tr></thead>
                <tbody>{res.members.map((p, i) => <tr key={p.id}><td><i className="pf-dot" style={{ background: COLORS[i % COLORS.length] }} /><b>{p.name}</b><div className="faint" style={{ fontSize: 12 }}>{p.trades} trades</div></td><td className="r num">{p.weight}x</td><td className={'r num ' + tone(p.net)} style={{ fontWeight: 600 }}>{signedInr(p.net)}</td><td className="r num">{p.winRate}%</td><td className="r num down">{num(p.maxDrawdown, 0)}</td>
                  <td><div className="pf-bar"><div style={{ width: Math.min(100, Math.abs(p.contribPct)) + '%', background: p.contribPct >= 0 ? 'var(--up)' : 'var(--down)' }} /></div><span className="num faint" style={{ fontSize: 12 }}>{p.contribPct}%</span></td></tr>)}</tbody></table></div></section>
            <section className="panel"><h3 className="mb">Diversification</h3>
              <div className="pf-div"><div><div className="k muted">Sum of each strategy's own max drawdown</div><div className="v num">{num(D.sumIndividualDrawdown, 0)}</div></div><div><div className="k muted">Drawdown of the combined portfolio</div><div className="v num">{num(D.combinedDrawdown, 0)}</div></div></div>
              <Notice kind={D.reducedPct > 0 ? '' : 'warn'}>{res.members.length < 2 ? 'Add more backtests to see the diversification benefit.' : D.reducedPct > 0 ? `Trading them together cuts the worst drawdown by ${D.reducedPct}% compared with the sum of each one's own: the strategies do not all lose at the same time.` : 'The strategies lose together, so combining them does not reduce the worst drawdown.'}</Notice>
              <h4 style={{ margin: '14px 0 8px' }}>How they move together</h4><Correlation corr={res.correlation} /></section>
          </div>

          <PnlPeriods days={res.dailyPnl || []} />
          {res.months?.length > 0 && <section className="panel mb"><h3 className="mb">Monthly P&amp;L</h3><div style={{ overflowX: 'auto' }}><MonthHeat months={res.months} /></div></section>}
          <Trades rows={res.transactions} />
          <p className="help" style={{ marginTop: 10 }}>The combined result is rebuilt from the saved trades of each backtest (scaled by its weight), using the same statistics as a single backtest. Backtests use simulated or historical prices and are not a guarantee of future results.</p>
        </div>
      )}
    </div>
  );
}
