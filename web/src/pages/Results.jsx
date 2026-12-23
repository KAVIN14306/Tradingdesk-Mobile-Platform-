import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { get, post, patch } from '../lib/api.js';
import { INTERVAL_LABEL } from '../lib/catalog.js';
import { downloadCsv, fmtDT, fmtExpiry, inr, num, signedInr, tone } from '../lib/fmt.js';
import { EquityChart, HitMiss, MonthHeat } from '../components/charts.jsx';
import { DayCalendar, DetailsModal, DteMenu } from '../components/ResultsExtras.jsx';
import Icon from '../components/Icon.jsx';
import { Empty, Loading, Notice, Num, Seg, useToast } from '../components/ui.jsx';

const DAYS = [{ v: 1, l: 'Mon' }, { v: 2, l: 'Tue' }, { v: 3, l: 'Wed' }, { v: 4, l: 'Thu' }, { v: 5, l: 'Fri' }];
const PAGE = 25;
const isoDate = (d) => { const t = Date.parse(d); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '-'; };
const Tile = ({ k, v, s, cls = '', hero }) => <div className={'tile' + (hero ? ' hero' : '')}><div className="k">{k}</div><div className={'v ' + cls}>{v}</div>{s && <div className="s">{s}</div>}</div>;

function Txns({ rows }) {
  const [page, setPage] = useState(0), [open, setOpen] = useState(null);
  useEffect(() => setPage(0), [rows]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE)), view = rows.slice(page * PAGE, page * PAGE + PAGE);
  const cum = useMemo(() => { let c = 0; const m = new Map(); rows.forEach((t) => { c += Number(t.pnl) || 0; m.set(t.id, Math.round(c * 100) / 100); }); return m; }, [rows]);
  const csv = () => downloadCsv('transactions.csv', [['#', 'Case', 'Entry time', 'Exit time', 'Entry spot', 'Exit spot', 'Exit reason', 'Gross P&L', 'Charges', 'Net P&L', 'Cumulative P&L', 'Leg', 'Side', 'Qty', 'Leg entry', 'Leg exit', 'Leg P&L', 'Leg entry time', 'Leg exit time', 'Leg exit reason'],
    ...rows.flatMap((t) => t.legs.map((l, i) => [t.id, t.case, fmtDT(t.entryTs), fmtDT(t.exitTs), t.entrySpot, t.exitSpot, t.reason, i ? '' : t.gross, i ? '' : t.charges, i ? '' : t.pnl, i ? '' : cum.get(t.id), l.label, l.side, l.qty, l.entry, l.exit, l.pnl, fmtDT(l.entryTs || t.entryTs), fmtDT(l.exitTs || t.exitTs), l.reason]))]);
  return (
    <section className="panel flush">
      <div className="head" style={{ padding: '14px 16px 0' }}><h3>Transactions <span className="faint">({rows.length})</span></h3><button className="btn sm ghost" onClick={csv}><Icon n="download" size={15} />Download CSV</button></div>
      <div className="tablewrap"><table className="t">
        <thead><tr><th /><th>#</th><th>Entry</th><th>Exit</th><th className="r">Entry spot</th><th className="r">Exit spot</th><th>Exit reason</th><th className="r">Charges</th><th className="r">Net P&amp;L</th><th className="r">Cumulative P&amp;L</th></tr></thead>
        <tbody>{view.map((t) => [
          <tr key={t.id} className="click" onClick={() => setOpen(open === t.id ? null : t.id)}>
            <td style={{ width: 28 }}><Icon n={open === t.id ? 'chevd' : 'chev'} size={15} /></td><td>{t.id}</td><td>{fmtDT(t.entryTs)}</td><td>{fmtDT(t.exitTs)}</td>
            <td className="r num">{num(t.entrySpot)}</td><td className="r num">{num(t.exitSpot)}</td><td><span className="badge">{t.reason}</span></td><td className="r num">{num(t.charges)}</td><td className={'r num ' + tone(t.pnl)} style={{ fontWeight: 650 }}>{signedInr(t.pnl, 2)}</td><td className={'r num ' + tone(cum.get(t.id))}>{signedInr(cum.get(t.id), 2)}</td></tr>,
          open === t.id && <tr key={t.id + 'd'}><td colSpan={10} style={{ background: 'var(--surface-2)', padding: '6px 14px 12px' }}>
            <table className="t"><thead><tr><th>Leg</th><th>Side</th><th className="r">Qty</th><th className="r">Entry</th><th className="r">Exit</th><th>Leg exit</th><th className="r">P&amp;L</th></tr></thead>
              <tbody>{t.legs.map((l, i) => <tr key={i}><td>{l.label}{l.expiry ? <span className="faint"> · {fmtExpiry(l.expiry)}</span> : null}</td><td><span className={'badge ' + (l.side === 'BUY' ? 'up' : 'down')}>{l.side}</span></td><td className="r num">{l.qty}</td><td className="r num">{num(l.entry)}</td><td className="r num">{num(l.exit)}</td><td>{l.reason}</td><td className={'r num ' + tone(l.pnl)}>{signedInr(l.pnl, 2)}</td></tr>)}</tbody></table>
            <div className="help" style={{ marginTop: 6 }}>Case: {t.case}. Gross {signedInr(t.gross, 2)}, charges {inr(t.charges, 2)}. Worst open P&amp;L {inr(t.minPnl)}, best {inr(t.maxPnl)}.</div></td></tr>])}</tbody></table></div>
      {pages > 1 && <div className="row between wrap" style={{ padding: 12 }}><span className="muted">Page {page + 1} of {pages}</span><div className="pager"><button disabled={!page} onClick={() => setPage(page - 1)}>‹</button>{Array.from({ length: Math.min(pages, 7) }, (_, i) => { const p = pages <= 7 ? i : Math.min(Math.max(page - 3, 0) + i, pages - 1); return <button key={i} className={p === page ? 'on' : ''} onClick={() => setPage(p)}>{p + 1}</button>; })}<button disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>›</button></div></div>}
    </section>
  );
}

export default function Results() {
  const { id } = useParams(), nav = useNavigate(), toast = useToast();
  const [run, setRun] = useState(null), [err, setErr] = useState(''), [res, setRes] = useState(null), [filt, setFilt] = useState({ weekdays: [], dte: [] }), [showDet, setShowDet] = useState(false), [slip, setSlip] = useState(''), [busy, setBusy] = useState(false), [dowKind, setDowKind] = useState('weekdayEntry'), [rename, setRename] = useState(null);
  useEffect(() => { setRun(null); setErr(''); get('/backtests/' + id).then((r) => { setRun(r); setRes(r.result); setSlip(r.def?.slippagePct ?? ''); }).catch((e) => setErr(e.message)); }, [id]);
  const filtered = filt.weekdays.length || filt.dte.length;
  useEffect(() => {
    if (!run) return undefined; if (!filtered) { setRes(run.result); return undefined; }
    let on = true; const dte = filt.dte.length ? filt.dte : undefined;
    post(`/backtests/${id}/filter`, { weekdays: filt.weekdays, dte }).then((r) => on && setRes(r.result)).catch((e) => toast(e.message));
    return () => { on = false; };
  }, [filt, run, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const S = res?.summary, B = res?.breakdown, meta = res?.meta || run?.result?.meta;
  const isPine = run?.kind === 'pine';
  const rerun = async () => { setBusy(true); try { const r = await post(`/backtests/${id}/rerun`, { slippagePct: Number(slip) || 0 }); setRun({ ...run, def: r.def, result: r.result }); setRes(r.result); toast('Recalculated'); } catch (e) { toast(e.message); } setBusy(false); };
  const copyEdit = () => { try { sessionStorage.setItem(isPine ? 'sd_pine_seed' : 'sd_backtest_seed', JSON.stringify({ def: run.def, cfg: run.def, name: run.name + ' copy' })); } catch { /* ignore */ } nav(isPine ? '/tradingview' : '/backtest'); };
  const deploy = async () => { setBusy(true); try { const r = await post('/forward', { runId: id }); toast('Forward test started'); nav('/forward/' + r.id); } catch (e) { toast(e.message); } setBusy(false); };
  const doRename = async () => { try { await patch('/backtests/' + id, { name: rename }); setRun({ ...run, name: rename }); setRename(null); } catch (e) { toast(e.message); } };
  const dowRows = B?.[dowKind] || [];
  const monthCount = useMemo(() => (B?.months || []).length, [B]);

  if (err) return <Empty title="Could not open this run" action={<Link className="btn" to="/runs">Back to saved runs</Link>}>{err}</Empty>;
  if (!run || !S) return <Loading label="Opening results" />;
  return (
    <div>
      <div className="page-head">
        <div>
          <div className="row gap-s wrap"><span className={'badge ' + (isPine ? 'amber' : '')}>{isPine ? 'TradingView' : 'Indicator strategy'}</span><span className="badge up">Completed</span>{meta?.dataSource === 'demo' && <span className="pill sim"><span className="dot" />Simulated prices</span>}</div>
          {rename == null ? <h1 style={{ marginTop: 6 }}>{run.name} <button className="btn ghost xs icon" aria-label="Rename" onClick={() => setRename(run.name)}><Icon n="edit" size={13} /></button></h1>
            : <div className="row" style={{ marginTop: 6 }}><input className="input" value={rename} onChange={(e) => setRename(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && doRename()} autoFocus /><button className="btn sm" onClick={doRename}>Save</button><button className="btn sm ghost" onClick={() => setRename(null)}>Cancel</button></div>}
          <p className="sub">{meta?.underlying} · {INTERVAL_LABEL[meta?.interval] || meta?.interval + ' min'} candles · {meta?.from} to {meta?.to} · {meta?.days} trading days, {num(meta?.bars, 0)} bars{meta?.runMs ? ` · ran in ${(meta.runMs / 1000).toFixed(1)}s` : ''}</p>
        </div>
        <div className="row wrap gap-s">
          {!isPine && <button className="btn amber" onClick={deploy} disabled={busy}><Icon n="bolt" size={16} />Deploy in forward test</button>}
          <button className="btn ghost" onClick={() => setShowDet(true)}><Icon n="info" size={16} />View details</button>
          <button className="btn ghost" onClick={copyEdit}><Icon n="copy" size={16} />Copy and edit</button>
          <Link className="btn ghost" to="/runs"><Icon n="folder" size={16} />Saved runs</Link>
        </div>
      </div>

      {!!filtered && <Notice kind="warn">Showing a filtered view of this run. Filters are not saved; clear them to see the full result.</Notice>}

      <div className="qm-top mb" style={{ marginTop: filtered ? 12 : 0 }}>
        <div className="qm-card"><span className="qm-ic"><Icon n="chart" size={18} /></span><div><div className="k">Profit</div><b className={'num ' + tone(S.net)}>{signedInr(S.net)}</b></div></div>
        <div className="qm-card"><span className="qm-ic"><Icon n="refresh" size={18} /></span><div><div className="k">Run type</div><b>{run.kind === 'pine' ? 'TradingView' : 'Historic'}</b></div></div>
        <div className="qm-card"><span className="qm-ic"><Icon n="calendar" size={18} /></span><div className="row between" style={{ flex: 1, gap: 18 }}><div><div className="k">From</div><b>{isoDate(meta?.from)}</b></div><div style={{ textAlign: 'right' }}><div className="k">To</div><b>{isoDate(meta?.to)}</b></div></div></div>
        <div className="qm-card"><span className="qm-ic ok"><Icon n="check" size={18} /></span><div><div className="k">Status</div><b className="up">Completed</b></div></div>
      </div>

      <div className="qm-bar mb">
        <div className="qm-slip"><span>Slippage</span><span className="faint">%</span><Num value={slip} onChange={setSlip} min={0} max={5} step={0.05} placeholder="0" style={{ width: 84 }} /><button className="btn xs" onClick={rerun} disabled={busy}>Go</button></div>
        <div className="qm-filters"><span className="k">Filter by</span>
          <div className="chips">{DAYS.map((d) => <button key={d.v} className={'chip' + (filt.weekdays.includes(d.v) ? ' on' : '')} aria-pressed={filt.weekdays.includes(d.v)} onClick={() => setFilt((f) => ({ ...f, weekdays: f.weekdays.includes(d.v) ? f.weekdays.filter((x) => x !== d.v) : [...f.weekdays, d.v] }))}>{d.l}</button>)}</div>
          <DteMenu value={filt.dte} onChange={(v) => setFilt((f) => ({ ...f, dte: v }))} max={Math.max(7, ...(run.result?.transactions || []).map((t) => t.dte || 0))} />
          {!!filtered && <button className="btn ghost xs" onClick={() => setFilt({ weekdays: [], dte: [] })}>Clear</button>}</div>
        <div className="qm-inst"><span className="k">Instruments</span><span className="chip on">{meta?.underlying}</span><span className="chip">All</span></div>
      </div>

      <section className="panel mb">
        <div className="head"><h3>Run summary</h3><span className="faint" style={{ fontSize: 12 }}>Cumulative profit and loss after charges. Green is above zero, red below.</span></div>
        {S.trades ? <EquityChart curve={res.curve} height={340} onlyEquity /> : <Empty title="No trades in this period">The entry rules never fired, or the filter removed every trade. Try a wider date range or looser rules.</Empty>}
      </section>

      {S.trades > 0 && <>
        <div className="qm-stats mb">
          <div className="qm-stat"><div className="k">Winning probability</div><b className={S.winRate >= 50 ? 'up' : 'down'}>{num(S.winRate, 2)}</b></div>
          <div className="qm-stat"><div className="k">Win : Loss ratio</div><b>{S.winLossRatio}</b></div>
          <div className="qm-stat"><div className="k">Risk per trade</div><b className="up">{num(S.riskPerTradePct, 2)} %</b></div>
          <div className="qm-stat two"><div><div className="k">Max drawdown</div><b className="num">{num(S.maxDrawdown, 2)}</b></div><div><div className="k">Drawdown days</div><b className="num">{S.drawdownDays}</b></div></div>
          <div className="qm-stat two"><div><div className="k">Avg profit</div><b className="num up">{inr(S.avgProfit)}</b></div><div><div className="k">Avg loss</div><b className="num down">{inr(Math.abs(S.avgLoss))}</b></div></div>
          <div className="qm-stat two"><div><div className="k">Win streak</div><b className="num">{S.winStreak}</b></div><div><div className="k">Loss streak</div><b className="num">{S.lossStreak}</b></div></div>
          <div className="qm-stat two"><div><div className="k">Max profit</div><b className="num up">{inr(S.maxProfit)}</b></div><div><div className="k">Max loss</div><b className="num down">{inr(Math.abs(S.maxLoss))}</b></div></div>
          <div className="qm-stat two"><div><div className="k">Profit factor</div><b className="num">{S.profitFactor == null ? 'No losses' : num(S.profitFactor)}</b></div><div><div className="k">Expectancy / trade</div><b className={'num ' + tone(S.expectancy)}>{signedInr(S.expectancy)}</b></div></div>
          <div className="qm-stat two"><div><div className="k">Gross P&amp;L</div><b className="num">{signedInr(S.gross)}</b></div><div><div className="k">Charges</div><b className="num">{inr(S.charges)}</b></div></div>
        </div>

        <section className="panel mb"><div className="head"><h3>Transactions analytics</h3><div className="legend"><span><i style={{ background: '#2f9aa8' }} />Hit</span><span><i style={{ background: '#f0b23e' }} />Miss</span><span><i style={{ background: '#3fa65b' }} />Profit</span><span><i style={{ background: '#d93a3a' }} />Loss</span></div></div>
          <h4 className="qm-h">Instruments</h4>{B.instruments.map((r) => <HitMiss key={r.key} row={r} label={r.key} />)}
          <div className="grid g2" style={{ gap: 28 }}>
            <div><h4 className="qm-h">Trade type</h4>{B.tradeTypes.map((r) => <HitMiss key={r.key} row={r} label={r.key} />)}</div>
            <div><div className="row between"><h4 className="qm-h">Day of week</h4><Seg value={dowKind} onChange={setDowKind} options={[{ v: 'weekdayEntry', l: 'Entry day' }, { v: 'weekdayExit', l: 'Exit day' }]} /></div>{dowRows.map((r) => <HitMiss key={r.key} row={r} label={r.key} />)}</div>
          </div></section>
        <section className="panel mb"><div className="head"><h3>By year and month</h3></div>
          <div className="grid g2" style={{ gap: 28 }}><div>{B.years.map((r) => <HitMiss key={r.key} row={r} label={r.key} />)}</div>
            <div>{monthCount > 0 && <div style={{ overflowX: 'auto' }}><MonthHeat months={B.months} /></div>}</div></div></section>
        <section className="panel mb"><div className="head"><h3>Day-wise profit and loss</h3><span className="faint" style={{ fontSize: 12 }}>Each square is one trading day. Green is profit, red is loss.</span></div><DayCalendar days={res.dailyPnl} /></section>
        <Txns rows={res.transactions} />
      </>}

      <div style={{ marginTop: 14 }}>
        <section className="panel"><div className="head"><h3>Rules used</h3></div>
          {(meta?.rules || []).map((r, i) => <div key={i} style={{ marginBottom: 8 }}><b>{r.name}</b><div className="help"><span className="up">Entry</span> {r.entry || 'start of window'} · <span className="down">Exit</span> {r.exit || 'end of window'}</div></div>)}</section>
      </div>

      {!!meta?.notes?.length && <section className="panel" style={{ marginTop: 14 }}><div className="head"><h3>How to read this</h3></div><ul className="help" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 5 }}>{meta.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
        {meta.pine?.unsupported?.length > 0 && <Notice kind="warn"><b>Pine features that were skipped:</b> {meta.pine.unsupported.slice(0, 8).join(', ')}</Notice>}</section>}
      {showDet && <DetailsModal run={run} meta={meta} onClose={() => setShowDet(false)} />}
    </div>
  );
}
