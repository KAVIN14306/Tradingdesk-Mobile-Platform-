import { getIndDefault } from './tvkit.jsx';
import { useMemo, useState } from 'react';
import { Field, Num, Select, Seg, Sheet, Spinner } from './ui.jsx';
import Icon from './Icon.jsx';
import { removeScript, useScripts } from '../lib/scripts.js';
import { INTERVAL_LABEL, useCatalog } from '../lib/catalog.js';

// Add or edit one indicator. `value` is an existing definition or null. `baseInterval` is the strategy's candle size.
// With onAddScript the sheet gets a second tab, "My scripts": the custom Pine indicators and strategies saved from the TradingView page.
export default function IndicatorSheet({ value, onSave, onClose, baseInterval = 5, existing = [], allowTf = true, onAddScript, onOpenStrategy, onNewScript }) {
  const [tab, setTab] = useState('built'), mine = !!onAddScript && !value, { list: saved } = useScripts(), [busyId, setBusyId] = useState(''), [serr, setSerr] = useState('');
  const cat = useCatalog(); const [type, setType] = useState(value?.type || 'rsi'); const [params, setParams] = useState(value?.params || getIndDefault(value?.type || 'rsi')?.params || {}); const [tf, setTf] = useState(value?.interval || 0); const [name, setName] = useState(value?.name || '');
  const spec = cat?.indicators.find((i) => i.type === type); const groups = useMemo(() => { const g = {}; (cat?.indicators || []).forEach((i) => (g[i.group] ||= []).push(i)); return g; }, [cat]);
  const tfs = [0, ...[3, 5, 10, 15, 30, 60, 120, 240, 1440].filter((x) => x > baseInterval)];
  const save = () => {
    const full = {}; spec.params.forEach((p) => { full[p.key] = params[p.key] === '' || params[p.key] == null ? p.default : params[p.key]; });
    const pretty = name.trim() || `${spec.label}${spec.params.filter((p) => p.type !== 'source' && p.type !== 'select').map((p) => full[p.key]).join(',') ? ' ' + spec.params.filter((p) => p.type !== 'source' && p.type !== 'select').map((p) => full[p.key]).join(',') : ''}`;
    let id = value?.id; if (!id) { let n = 1; while (existing.some((x) => x.id === type + n)) n++; id = type + n; }
    onSave({ id, type, name: pretty, params: full, interval: tf || undefined });
  };
  return (
    <Sheet title={value ? 'Edit indicator' : 'Add indicator'} onClose={onClose} foot={tab === 'mine' && mine ? <button className="btn ghost" onClick={onClose}>Close</button> : <><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" onClick={save} disabled={!spec}>{value ? 'Save indicator' : 'Add indicator'}</button></>}>
      {mine && <div className="mb"><Seg full value={tab} onChange={setTab} options={[{ v: 'built', l: 'Built-in' }, { v: 'mine', l: `My scripts${saved?.length ? ` (${saved.length})` : ''}` }]} /></div>}
      {tab === 'mine' && mine ? (
        <div className="col gap-l">
          {serr && <div className="notice bad">{serr}</div>}
          <div><div className="muted mb">Indicators</div>
            {!saved ? <div className="skeleton" style={{ height: 40 }} /> : saved.filter((x) => x.kind === 'indicator').length === 0 ? <div className="help">No saved indicators yet. On the TradingView page, open the Indicator tab, paste a script and press Save.</div> : <div className="saved-list">{saved.filter((x) => x.kind === 'indicator').map((x) => (
              <div key={x.id} className="saved-row"><button className="saved-open" disabled={!!busyId} onClick={async () => { setBusyId(x.id); setSerr(''); try { await onAddScript(x); } catch (e) { setSerr(e.message || 'Could not add the script.'); setBusyId(''); } }} title="Add to this chart">{busyId === x.id ? <Spinner /> : <Icon n="plus" size={14} />}<b>{x.name}</b></button><button className="tv-ib sm" aria-label={`Delete ${x.name}`} title="Delete" onClick={async () => { if (window.confirm(`Delete "${x.name}"?`)) await removeScript(x.id); }}><Icon n="trash" size={14} /></button></div>))}</div>}
          </div>
          <div><div className="muted mb">Strategies</div>
            {!saved ? null : saved.filter((x) => x.kind === 'strategy').length === 0 ? <div className="help">No saved strategies yet.</div> : <div className="saved-list">{saved.filter((x) => x.kind === 'strategy').map((x) => (
              <div key={x.id} className="saved-row"><button className="saved-open" onClick={() => onOpenStrategy?.(x)} title="Open in the strategy tester"><b>{x.name}</b><span className="faint">Open in tester</span></button><button className="tv-ib sm" aria-label={`Delete ${x.name}`} title="Delete" onClick={async () => { if (window.confirm(`Delete "${x.name}"?`)) await removeScript(x.id); }}><Icon n="trash" size={14} /></button></div>))}</div>}
          </div>
          <button className="btn ghost" onClick={onNewScript}><Icon n="plus" size={14} />Write or paste a new script</button>
        </div>
      ) : null}
      {tab === 'mine' && mine ? null : !cat ? <div className="skeleton" style={{ height: 120 }} /> : (
        <div className="col gap-l">
          <Field label="Indicator"><select className="select" value={type} onChange={(e) => { setType(e.target.value); setParams(getIndDefault(e.target.value)?.params || {}); setName(''); }}>{Object.entries(groups).map(([g, list]) => <optgroup key={g} label={g}>{list.map((i) => <option key={i.type} value={i.type}>{i.label}</option>)}</optgroup>)}</select></Field>
          {spec?.hint && <div className="help">{spec.hint}</div>}
          {spec?.params.length > 0 && <div className="grid g2 keep">{spec.params.map((p) => (
            <Field key={p.key} label={p.label}>
              {p.type === 'source' ? <Select value={params[p.key] ?? p.default} onChange={(v) => setParams({ ...params, [p.key]: v })} options={['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4', 'volume']} />
                : p.type === 'select' ? <Select value={params[p.key] ?? p.default} onChange={(v) => setParams({ ...params, [p.key]: v })} options={p.options} />
                : <Num value={params[p.key] ?? p.default} onChange={(v) => setParams({ ...params, [p.key]: v })} min={p.min} max={p.max} step={p.step} />}
            </Field>))}</div>}
          {allowTf && <Field label="Candle interval" hint="Calculate this indicator on a bigger timeframe than the strategy candles. Values only update once that bigger candle has closed."><Select value={tf} onChange={(v) => setTf(Number(v))} options={tfs.map((x) => ({ v: x, l: x === 0 ? `Same as strategy (${INTERVAL_LABEL[baseInterval]})` : INTERVAL_LABEL[x] }))} /></Field>}
          <Field label="Name (optional)"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={spec?.label} /></Field>
          {spec && <div className="help">You can use these values in rules: {spec.outputs.join(', ')}.</div>}
        </div>
      )}
    </Sheet>
  );
}
