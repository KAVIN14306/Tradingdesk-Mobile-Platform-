import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { del, get, patch, post } from '../lib/api.js';
import { INTERVAL_LABEL } from '../lib/catalog.js';
import { fmtDate, num, signedInr, tone } from '../lib/fmt.js';
import Icon from '../components/Icon.jsx';
import { Empty, Loading, Seg, Sheet, useToast } from '../components/ui.jsx';

export default function Runs() {
  const nav = useNavigate(), toast = useToast();
  const [data, setData] = useState(null), [strats, setStrats] = useState({ strategies: [], folders: [] }), [tab, setTab] = useState('runs'), [folder, setFolder] = useState('All'), [edit, setEdit] = useState(null), [q, setQ] = useState('');
  const load = () => { get('/backtests').then(setData).catch((e) => toast(e.message)); get('/strategies').then(setStrats).catch(() => {}); };
  useEffect(load, []); // eslint-disable-line react-hooks/exhaustive-deps
  const folders = useMemo(() => ['All', ...new Set([...(data?.folders || []), ...(strats.folders || [])])], [data, strats]);
  const runs = (data?.runs || []).filter((r) => (folder === 'All' || r.folder === folder) && (!q || r.name.toLowerCase().includes(q.toLowerCase())));
  const sts = strats.strategies.filter((r) => (folder === 'All' || r.folder === folder) && (!q || r.name.toLowerCase().includes(q.toLowerCase())));
  const remove = async (kind, r) => { if (!window.confirm(`Delete "${r.name}"? This cannot be undone.`)) return; try { await del(`/${kind}/${r.id}`); toast('Deleted'); load(); } catch (e) { toast(e.message); } };
  const save = async () => { try { if (edit.kind === 'runs') await patch('/backtests/' + edit.id, { name: edit.name, folder: edit.folder }); else await post('/strategies', { id: edit.id, name: edit.name, folder: edit.folder, def: edit.def }); setEdit(null); load(); } catch (e) { toast(e.message); } };
  const openStrategy = (s) => { try { sessionStorage.setItem('sd_backtest_seed', JSON.stringify({ def: s.def, name: s.name })); } catch { /* ignore */ } nav('/backtest'); };
  const newFolder = async () => { const n = window.prompt('Folder name'); if (!n) return; await post('/folders', { name: n }); load(); setFolder(n.trim()); };
  if (!data) return <Loading />;
  return (
    <div>
      <div className="page-head"><div><h1>Saved runs</h1><p className="sub">Every backtest is saved here with its full result. Strategies you saved from the builder live in the second tab.</p></div>
        <div className="row gap-s"><Link className="btn" to="/backtest"><Icon n="plus" size={16} />New backtest</Link><Link className="btn ghost" to="/tradingview"><Icon n="tv" size={16} />TradingView</Link><Link className="btn ghost" to="/portfolio"><Icon n="layers" size={16} />Combine in a portfolio</Link></div></div>
      <div className="row between wrap mb"><Seg value={tab} onChange={setTab} options={[{ v: 'runs', l: `Backtests (${data.runs.length})` }, { v: 'strats', l: `Strategies (${strats.strategies.length})` }]} />
        <div className="row wrap gap-s"><input className="input" placeholder="Search by name" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 180 }} /></div></div>
      <div className="chips mb">{folders.map((f) => <button key={f} className={'chip' + (folder === f ? ' on' : '')} onClick={() => setFolder(f)}><Icon n="folder" size={13} /> {f}</button>)}<button className="chip" onClick={newFolder}><Icon n="plus" size={13} /> New folder</button></div>
      {tab === 'runs' ? (runs.length ? <section className="panel flush"><div className="tablewrap"><table className="t"><thead><tr><th>Name</th><th>Type</th><th>Instrument</th><th>Period</th><th className="r">Trades</th><th className="r">Win %</th><th className="r">Net P&amp;L</th><th className="r">Max DD</th><th /></tr></thead>
        <tbody>{runs.map((r) => <tr key={r.id} className="click" onClick={() => nav('/backtest/' + r.id)}>
          <td><b>{r.name}</b><div className="faint" style={{ fontSize: 12 }}>{r.folder} · {fmtDate(Math.floor(r.createdAt / 1000))}</div></td><td><span className={'badge ' + (r.kind === 'pine' ? 'amber' : '')}>{r.kind === 'pine' ? 'TradingView' : 'Indicators'}</span></td>
          <td>{r.underlying} <span className="faint">{INTERVAL_LABEL[r.interval] ? INTERVAL_LABEL[r.interval].replace(' minutes', 'm').replace(' minute', 'm') : ''}</span></td><td className="faint">{r.from} to {r.to}</td><td className="r num">{r.trades}</td><td className="r num">{num(r.winRate, 1)}</td>
          <td className={'r num ' + tone(r.net)} style={{ fontWeight: 650 }}>{signedInr(r.net)}</td><td className="r num down">{num(r.maxDrawdown, 0)}</td>
          <td onClick={(e) => e.stopPropagation()} style={{ whiteSpace: 'nowrap' }}><button className="btn ghost xs icon" aria-label="Rename or move" onClick={() => setEdit({ kind: 'runs', id: r.id, name: r.name, folder: r.folder })}><Icon n="edit" size={13} /></button> <button className="btn ghost xs icon" aria-label="Delete" onClick={() => remove('backtests', r)}><Icon n="trash" size={13} /></button></td></tr>)}</tbody></table></div></section>
        : <Empty title="No backtests yet" action={<Link className="btn" to="/backtest">Run your first backtest</Link>}>Build a rule-based strategy, or paste a TradingView script, and the results will be kept here.</Empty>)
      : (sts.length ? <div className="grid g3">{sts.map((s) => <section className="panel" key={s.id}><div className="row between top"><div><b>{s.name}</b><div className="faint" style={{ fontSize: 12 }}>{s.folder || 'Default'} · {s.def?.underlying} · {s.def?.cases?.length || 0} case(s)</div></div>
          <div className="row gap-s"><button className="btn ghost xs icon" aria-label="Rename" onClick={() => setEdit({ kind: 'strategies', id: s.id, name: s.name, folder: s.folder || 'Default', def: s.def })}><Icon n="edit" size={13} /></button><button className="btn ghost xs icon" aria-label="Delete" onClick={() => remove('strategies', s)}><Icon n="trash" size={13} /></button></div></div>
          <button className="btn sm block" style={{ marginTop: 12 }} onClick={() => openStrategy(s)}><Icon n="play" size={14} />Open in backtest form</button></section>)}</div>
        : <Empty title="No saved strategies">Use "Save strategy" on the backtest form to keep a definition you want to reuse.</Empty>)}
      {edit && <Sheet title="Rename or move" onClose={() => setEdit(null)} foot={<><button className="btn ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn" onClick={save}>Save</button></>}>
        <label className="f"><span>Name</span><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
        <label className="f"><span>Folder</span><input className="input" list="folder-list" value={edit.folder} onChange={(e) => setEdit({ ...edit, folder: e.target.value })} /><datalist id="folder-list">{folders.filter((f) => f !== 'All').map((f) => <option key={f} value={f} />)}</datalist></label></Sheet>}
    </div>
  );
}
