import { useMemo, useState } from 'react';
import { Num, Select } from './ui.jsx';
import { ColorLine, TypeButton } from './PlotStyle.jsx';
import { SCRIPT_TYPE } from '../lib/pineSeries.js';
import { Chk, ColorSwatch, Info, TvDialog, VisibilityTab, parseCol, getIndDefault, setIndDefault } from './tvkit.jsx';

const FALLBACK = ['#2962ff', '#ff9800', '#7e57c2', '#089981', '#e91e63', '#8bc34a'];
export const plotDefault = (p, i) => (parseCol(p.color) ? p.color : FALLBACK[i % FALLBACK.length]);
const LS = [[0, 'Solid'], [2, 'Dashed'], [1, 'Dotted']];

// One input control in TradingView's layout: label on the left, control on the right (checkboxes carry their own label).
function Ctl({ i, v, set, inline }) {
  const label = <span className="tvs-lbl">{i.title || i.name}<Info text={i.tooltip} /></span>;
  if (i.type === 'bool') return <span className="tvs-chk-wrap"><Chk checked={!!v} onChange={set} label={<>{i.title || i.name}<Info text={i.tooltip} /></>} /></span>;
  if (i.type === 'color') return inline ? <ColorSwatch value={v} onChange={set} label={i.title || i.name} /> : <div className="tvs-row"><label>{i.title || i.name}<Info text={i.tooltip} /></label><span className="tvs-right"><ColorSwatch value={v} onChange={set} label={i.title || i.name} /></span></div>;
  let ctl;
  if (i.options?.length) ctl = <Select value={String(v)} onChange={set} options={i.options.map((o) => ({ v: String(o), l: String(o) }))} />;
  else if (i.type === 'int' || i.type === 'float') ctl = <Num value={v} onChange={(x) => set(x === '' ? i.default : Number(x))} min={i.min} max={i.max} step={i.step ?? (i.type === 'int' ? 1 : 0.1)} />;
  else ctl = <input className="input" value={v ?? ''} onChange={(e) => set(e.target.value)} />;
  return inline ? <>{label}{ctl}</> : <div className="tvs-row"><label>{i.title || i.name}<Info text={i.tooltip} /></label>{ctl}</div>;
}

export default function PineSettings({ title, meta, resolved, data, state, onApply, onClose }) {
  const [tab, setTab] = useState('inputs');
  const [inputs, setInputs] = useState(state.inputs); const [styles, setStyles] = useState(state.styles); const [vis, setVis] = useState(state.vis);
  const [o, setO] = useState(state.opts);
  const val = (i) => inputs[i.name] ?? resolved?.[i.name] ?? i.default;
  // group by `group`, and fold consecutive inputs sharing an `inline` key into one row (e.g. "[x] S1 [colour]")
  const blocks = useMemo(() => {
    const out = []; let g = null;
    for (const i of meta?.inputs || []) {
      if ((i.group || null) !== g) { g = i.group || null; if (g) out.push({ head: g }); }
      const last = out[out.length - 1];
      if (i.inline && last?.row && last.key === i.inline) last.row.push(i); else if (i.inline) out.push({ key: i.inline, row: [i] }); else out.push({ one: i });
    }
    return out;
  }, [meta]);
  const sty = (p, n) => ({ on: true, color: plotDefault(p, n), width: p.linewidth || 1, ls: 0, type: SCRIPT_TYPE[p.style] || 'line', priceLine: false, ...(styles[p.title] || {}) });
  const setSty = (p, n, patch) => setStyles({ ...styles, [p.title]: { ...sty(p, n), ...patch } });
  const dk = 'pine:' + title;
  const reset = () => { const df = {}; /* Reset settings = the script's own defaults */ setInputs(df.inputs || {}); setStyles(df.styles || {}); setVis(df.vis || {}); setO({ precision: 'default', labels: true, status: true, statusInputs: false, shapes: true, ...(df.opts || {}), hidden: false }); };
  const saveDefault = () => setIndDefault(dk, { inputs, styles, vis, opts: o });
  return (
    <TvDialog title={title} tabs={[['inputs', 'Inputs'], ['style', 'Style'], ['vis', 'Visibility']]} tab={tab} setTab={setTab} onOk={() => onApply({ inputs, styles, vis, opts: o })} onCancel={onClose} onReset={reset} onSaveDefault={saveDefault}>
      {tab === 'inputs' && (!blocks.length ? <p className="faint">This script has no inputs.</p> : blocks.map((b, n) => b.head ? <div className="tvs-cap" key={'h' + n}>{b.head}</div> : b.one ? <Ctl key={b.one.name} i={b.one} v={val(b.one)} set={(x) => setInputs({ ...inputs, [b.one.name]: x })} /> : (
        <div className="tvs-inline" key={'r' + n}>{b.row.map((i) => <Ctl key={i.name} i={i} inline v={val(i)} set={(x) => setInputs({ ...inputs, [i.name]: x })} />)}</div>)))}
      {tab === 'style' && (!data ? <p className="faint">Add the indicator to the chart first, then its plots appear here.</p> : <>
        {data.plots.filter((p) => !p.hidden).map((p, n) => { const s = sty(p, n); return (
          <div className="tvs-plot" key={p.title + n}>
            <Chk checked={s.on} onChange={(v) => setSty(p, n, { on: v })} label={p.title} />
            <ColorLine color={s.color} width={s.width} ls={s.ls} label={p.title} onColor={(v) => setSty(p, n, { color: v })} onWidth={(v) => setSty(p, n, { width: v })} onStyle={(v) => setSty(p, n, { ls: v })} />
            <TypeButton value={s.type} onChange={(v) => setSty(p, n, { type: v })} priceLine={s.priceLine} onPriceLine={(v) => setSty(p, n, { priceLine: v })} />
          </div>); })}
        {!data.plots.length && <p className="faint">This script draws no plot lines.</p>}
        {!!data.markers?.length && <><div className="tvs-cap">Shapes and labels</div><Chk checked={o.shapes !== false} onChange={(v) => setO({ ...o, shapes: v })} label={`Shapes / labels (${data.markers.length})`} /></>}
        <div className="tvs-cap">Output values</div>
        <div className="tvs-row"><label>Precision</label><Select value={o.precision} onChange={(v) => setO({ ...o, precision: v })} options={[{ v: 'default', l: 'Default' }, ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((x) => ({ v: x, l: String(x) }))]} /></div>
        <Chk checked={o.labels !== false} onChange={(v) => setO({ ...o, labels: v })} label="Labels on price scale" />
        <Chk checked={o.status !== false} onChange={(v) => setO({ ...o, status: v })} label="Values in status line" />
        <div className="tvs-cap">Input values</div>
        <Chk checked={!!o.statusInputs} onChange={(v) => setO({ ...o, statusInputs: v })} label="Inputs in status line" />
      </>)}
      {tab === 'vis' && <VisibilityTab vis={vis} setVis={setVis} />}
    </TvDialog>
  );
}
