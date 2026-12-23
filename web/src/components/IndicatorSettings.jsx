import { useState } from 'react';
import { Num, Select } from './ui.jsx';
import { INTERVAL_LABEL, useCatalog } from '../lib/catalog.js';
import { PLOT_TYPES, plotLabel, plotDef, LEVEL_KEYS } from './Panes.jsx';
import { Chk, ColorSwatch, Info, TvDialog, VisibilityTab, visibleOnTf, getIndDefault, setIndDefault } from './tvkit.jsx';

export { visibleOnTf };
export const LINE_STYLES = [{ v: 0, l: 'Solid' }, { v: 2, l: 'Dashed' }, { v: 1, l: 'Dotted' }];

// TradingView-style settings for a chart indicator: Inputs / Style / Visibility, then Cancel / Ok.
export default function IndicatorSettings({ value, plots, defaultColors, baseInterval, onSave, onClose }) {
  const cat = useCatalog(); const spec = cat?.indicators.find((i) => i.type === value.type);
  const [tab, setTab] = useState('inputs');
  const [params, setParams] = useState(value.params || {}); const [name, setName] = useState(value.name || '');
  const [tf, setTf] = useState(value.interval || 0); const [wait, setWait] = useState(value.waitClose !== false);
  const [style, setStyle] = useState(value.style || {}); const [vis, setVis] = useState(value.vis || {});
  const [opt, setOpt] = useState({ precision: value.precision ?? 'default', labels: value.labels !== false, status: value.status !== false, statusInputs: value.statusInputs === true, offset: value.offset || 0 });
  const tfs = [0, ...[3, 5, 10, 15, 30, 60, 120, 240, 1440].filter((x) => x > baseInterval)];
  const st = (k) => ({ on: true, color: defaultColors[k], width: 2, ls: 0, type: 'line', ...plotDef(value.type, k), ...(style[k] || {}) });
  const setSt = (k, patch) => setStyle({ ...style, [k]: { ...st(k), ...patch } });
  const reset = () => { const df = {}; /* Reset settings = the indicator's built-in defaults */ setParams(df.params || {}); setStyle(df.style || {}); setVis(df.vis || {}); setOpt({ precision: df.precision ?? 'default', labels: df.labels !== false, status: df.status !== false, statusInputs: df.statusInputs === true, offset: 0 }); setTf(0); setWait(true); };
  const saveDefault = () => { const full = {}; (spec?.params || []).forEach((p) => { full[p.key] = params[p.key] === '' || params[p.key] == null ? p.default : params[p.key]; }); setIndDefault(value.type, { params: full, style, vis, precision: opt.precision === 'default' ? undefined : Number(opt.precision), labels: opt.labels, status: opt.status, statusInputs: opt.statusInputs }); };
  const ok = () => {
    const full = {}; (spec?.params || []).forEach((p) => { full[p.key] = params[p.key] === '' || params[p.key] == null ? p.default : params[p.key]; });
    onSave({ ...value, name: name.trim() || value.name, params: full, interval: tf || undefined, waitClose: wait, style, vis, precision: opt.precision === 'default' ? undefined : Number(opt.precision), labels: opt.labels, status: opt.status, statusInputs: opt.statusInputs, offset: Number(opt.offset) || 0 });
  };
  const PField = ({ p }) => {
    const v = params[p.key] ?? p.default;
    return (
      <div className="tvs-row"><label>{p.label}</label>
        {p.type === 'source' ? <Select value={v} onChange={(x) => setParams({ ...params, [p.key]: x })} options={['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4', 'volume']} />
          : p.type === 'select' ? <Select value={v} onChange={(x) => setParams({ ...params, [p.key]: x })} options={p.options} />
          : <Num value={v} onChange={(x) => setParams({ ...params, [p.key]: x })} min={p.min} max={p.max} step={p.step} />}</div>
    );
  };
  return (
    <TvDialog title={value.name} tabs={[['inputs', 'Inputs'], ['style', 'Style'], ['vis', 'Visibility']]} tab={tab} setTab={setTab} onOk={ok} onCancel={onClose} onReset={reset} onSaveDefault={saveDefault}>
      {tab === 'inputs' && <>
        {(spec?.params || []).map((p) => <PField key={p.key} p={p} />)}
        <div className="tvs-row"><label>Offset</label><Num value={opt.offset} onChange={(v) => setOpt({ ...opt, offset: v })} min={-500} max={500} step={1} /></div>
        <div className="tvs-cap">Calculation</div>
        <div className="tvs-row"><label>Timeframe</label><Select value={tf} onChange={(v) => setTf(Number(v))} options={tfs.map((x) => ({ v: x, l: x === 0 ? 'Chart' : INTERVAL_LABEL[x] }))} /></div>
        <Chk checked={wait} onChange={setWait} label="Wait for timeframe closes" disabled={!tf} />
        <div className="tvs-row"><label>Name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
      </>}
      {tab === 'style' && <>
        {plots.map((k) => { const s = st(k); return (
          <div className="tvs-plot" key={k}>
            <Chk checked={s.on} onChange={(v) => setSt(k, { on: v })} label={plotLabel(value.type, k)} />
            <ColorSwatch value={s.color} onChange={(v) => setSt(k, { color: v })} label={`${k} colour`} />
            {['fill', 'obFill', 'osFill'].includes(k) ? null : LEVEL_KEYS.includes(k) ? <Num className="sm" style={{ width: 80 }} value={s.value ?? ''} onChange={(v) => v !== '' && setSt(k, { value: Number(v) })} aria-label="Level" /> : <select className="select sm" value={s.type} onChange={(e) => setSt(k, { type: e.target.value })} aria-label="Plot type">{PLOT_TYPES.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</select>}
            {['fill', 'obFill', 'osFill'].includes(k) ? null : <><select className="select sm" value={s.width} onChange={(e) => setSt(k, { width: Number(e.target.value) })} aria-label="Thickness">{[1, 2, 3, 4].map((w) => <option key={w} value={w}>{w}px</option>)}</select>
            <select className="select sm" value={s.ls} onChange={(e) => setSt(k, { ls: Number(e.target.value) })} aria-label="Line style">{LINE_STYLES.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</select></>}
          </div>); })}
        <div className="tvs-cap">Output values</div>
        <div className="tvs-row"><label>Precision</label><Select value={opt.precision} onChange={(v) => setOpt({ ...opt, precision: v })} options={[{ v: 'default', l: 'Default' }, ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ v: n, l: String(n) }))]} /></div>
        <Chk checked={opt.labels} onChange={(v) => setOpt({ ...opt, labels: v })} label="Labels on price scale" />
        <Chk checked={opt.status} onChange={(v) => setOpt({ ...opt, status: v })} label="Values in status line" />
        <div className="tvs-cap">Input values</div>
        <Chk checked={opt.statusInputs} onChange={(v) => setOpt({ ...opt, statusInputs: v })} label="Inputs in status line" />
      </>}
      {tab === 'vis' && <VisibilityTab vis={vis} setVis={setVis} />}
    </TvDialog>
  );
}
