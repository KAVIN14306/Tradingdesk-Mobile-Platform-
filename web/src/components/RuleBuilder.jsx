import { useState } from 'react';
import Icon from './Icon.jsx';
import { DateInput, Num, Select, Sheet } from './ui.jsx';
import { useCatalog } from '../lib/catalog.js';

const PRICE = ['close', 'open', 'high', 'low', 'volume', 'hl2', 'hlc3', 'ohlc4'];
const TYPES = [{ v: 'indicator', l: 'Indicator' }, { v: 'price', l: 'Price' }, { v: 'number', l: 'Number' }, { v: 'clock', l: 'Time of day' }, { v: 'time', l: 'Clock time' }, { v: 'weekday', l: 'Day of week' }, { v: 'equity', l: 'Spot price (equity LTP)' }, { v: 'future', l: 'Future price (future LTP)' }, { v: 'volume', l: 'Current volume' }, { v: 'oi', l: 'Current open interest' }, { v: 'date', l: 'Date' }, { v: 'dateval', l: 'Fixed date' }, { v: 'dte', l: 'Days to expiry' }];
const DEFAULT_OP = { gt: 'is above', lt: 'is below', gte: 'is above or equal to', lte: 'is below or equal to', eq: 'equals', neq: 'is not equal to', crosses_above: 'crosses above', crosses_below: 'crosses below' };

export const emptyOperand = (inds, type) => (type === 'dateval' ? { type, value: new Date(Date.now() + 19800000).toISOString().slice(0, 10) } : type === 'dte' ? { type, expiry: 'WEEK' } : type === 'indicator' && inds[0] ? { type, id: inds[0].id, output: 'value' } : type === 'price' ? { type, field: 'close' } : type === 'number' ? { type, value: 0 } : type === 'time' ? { type, value: '09:30' } : { type });
export const newCondition = (inds) => ({ left: inds[0] ? { type: 'indicator', id: inds[0].id, output: 'value' } : { type: 'price', field: 'close' }, op: 'gt', right: { type: 'number', value: 0 } });

const SIGNAL_HELP = {
  oi: 'Open interest of the near-month future. Real history exists only for futures that are still listed, so older dates have none.',
  future: 'Last price of the near-month future. Where that contract is no longer listed, it is estimated from spot plus cost of carry.',
  equity: 'Price of the underlying itself (index or stock), the same as Close.',
  date: 'Compare with a Fixed date, for example Date is above 2026-10-01.',
  dte: 'Calendar days left to expiry. 0 means expiry day.',
};
function Operand({ o, onChange, inds, cat }) {
  const [adv, setAdv] = useState(!!(o.ago || o.mult || o.add));
  const set = (p) => onChange({ ...o, ...p });
  const ind = inds.find((i) => i.id === o.id), outs = ind ? cat?.indicators.find((c) => c.type === ind.type)?.outputs || ['value'] : ['value'];
  const canAdv = ['indicator', 'price', 'equity', 'future', 'oi', 'volume'].includes(o.type);
  return (
    <div className="col gap-s" style={{ minWidth: 0 }}>
      <Select className="sm" value={o.type} onChange={(t) => onChange(emptyOperand(inds, t))} options={TYPES.filter((t) => t.v !== 'indicator' || inds.length)} aria-label="Value type" />
      {o.type === 'indicator' && <div className="grid g2 keep" style={{ gap: 6 }}><Select className="sm" value={o.id} onChange={(v) => { const i = inds.find((x) => x.id === v), os = cat?.indicators.find((c) => c.type === i.type)?.outputs || ['value']; set({ id: v, output: os.includes(o.output) ? o.output : os[0] }); }} options={inds.map((i) => ({ v: i.id, l: i.name }))} aria-label="Indicator" />{outs.length > 1 ? <Select className="sm" value={o.output || outs[0]} onChange={(v) => set({ output: v })} options={outs} aria-label="Output" /> : <span />}</div>}
      {o.type === 'price' && <Select className="sm" value={o.field} onChange={(v) => set({ field: v })} options={PRICE} aria-label="Price field" />}
      {o.type === 'number' && <Num className="sm" value={o.value} onChange={(v) => set({ value: v })} aria-label="Number" />}
      {o.type === 'dateval' && <DateInput className="input sm" value={o.value || ''} onChange={(v) => set({ value: v })} aria-label="Date" />}
      {o.type === 'dte' && <Select className="sm" value={o.expiry || 'WEEK'} onChange={(v) => set({ expiry: v })} options={[{ v: 'WEEK', l: 'Weekly expiry' }, { v: 'MONTH', l: 'Monthly expiry' }]} aria-label="Expiry" />}
      {SIGNAL_HELP[o.type] && <span className="faint" style={{ fontSize: 12 }}>{SIGNAL_HELP[o.type]}</span>}
      {o.type === 'time' && <input className="input sm" type="time" value={o.value || '09:30'} onChange={(e) => set({ value: e.target.value })} aria-label="Clock time" />}
      {canAdv && (adv ? <div className="grid g3 keep" style={{ gap: 6 }}><label className="f"><span>Bars ago</span><Num className="sm" value={o.ago ?? 0} min={0} max={50} onChange={(v) => set({ ago: v })} /></label><label className="f"><span>Times</span><Num className="sm" value={o.mult ?? 1} onChange={(v) => set({ mult: v })} /></label><label className="f"><span>Plus</span><Num className="sm" value={o.add ?? 0} onChange={(v) => set({ add: v })} /></label></div> : <button className="btn ghost xs" style={{ alignSelf: 'flex-start' }} onClick={() => setAdv(true)}>Previous bar, multiply or add</button>)}
    </div>
  );
}

// Momentum check: the first value must have kept rising (or falling) on each of the last N candles. N is typed by the user.
function Trend({ c, onChange }) {
  const t = c.trend, on = !!t?.dir;
  const set = (p) => onChange({ ...c, trend: { dir: 'UP', bars: 3, ...(t || {}), ...p } });
  return (
    <div className="trend-row">
      <label className="row gap-s"><input type="checkbox" checked={on} onChange={(e) => { if (e.target.checked) set({}); else { const { trend, ...rest } = c; onChange(rest); } }} /><span>Also check momentum of the first value</span></label>
      {on && <>
        <Select className="sm" style={{ width: 'auto' }} value={t.dir} onChange={(v) => set({ dir: v })} options={[{ v: 'UP', l: 'Rising (keeps increasing)' }, { v: 'DOWN', l: 'Falling (keeps decreasing)' }]} aria-label="Momentum direction" />
        <label className="row gap-s"><span>for the last</span><Num className="sm" style={{ width: 70 }} min={1} max={50} step={1} value={t.bars} onChange={(v) => set({ bars: v === '' || v == null ? '' : Math.round(Number(v)) })} aria-label="Number of candles" /><span>candles</span></label>
        <span className="faint" style={{ fontSize: 12 }}>With {t.bars || 'N'}, the value must be higher than the candle before it, {t.bars || 'N'} candle{Number(t.bars) === 1 ? '' : 's'} in a row, ending now. The trade only goes ahead if this and the test above are both true.</span>
      </>}
    </div>
  );
}

function Group({ g, onChange, inds, cat, depth, onRemove }) {
  const set = (p) => onChange({ ...g, ...p }), upd = (i, c) => set({ conditions: g.conditions.map((x, k) => (k === i ? c : x)) }), rm = (i) => set({ conditions: g.conditions.filter((_, k) => k !== i) });
  return (
    <div className={depth ? 'group' : ''}>
      {depth === 0 && <details className="helpbox"><summary>How do conditions and groups work?</summary>
        <p><b>Condition</b> is one test, like "RSI 14 is above 60" or "Close crosses above EMA 21".</p>
        <p><b>All of these (AND)</b> means every condition must be true. <b>Any of these (OR)</b> means one is enough.</p>
        <p><b>Group</b> is a bracket inside the rule with its own AND or OR, so you can mix them. Example: <i>RSI above 60 AND (Supertrend is up OR Close is above VWAP)</i>. Keep the top list on AND, then press <b>Add group</b>, set the group to OR, and put the two alternatives inside it.</p>
        <p><b>Also check momentum</b> adds a trend test to a condition. Example: RSI is above 75 and is rising for the last 5 candles means each of the last 5 RSI values was higher than the one before it. Add one condition per indicator (RSI, ADX, Close above Supertrend) and keep the list on AND so the trade is taken only when all of them hold.</p>
        <p>Bars ago looks back that many candles. Times and Plus let you multiply or add to a value before comparing, for example "Close above 1.01 times EMA".</p></details>}
      <div className="row between wrap mb"><Select className="sm" style={{ width: 'auto', minWidth: 190 }} value={g.logic || 'AND'} onChange={(v) => set({ logic: v })} options={[{ v: 'AND', l: 'All of these are true (AND)' }, { v: 'OR', l: 'Any of these is true (OR)' }]} aria-label="Match" />{onRemove && <button className="btn ghost xs" onClick={onRemove}><Icon n="trash" size={13} />Remove group</button>}</div>
      <div className="col">
        {g.conditions.map((c, i) => c.conditions ? <Group key={i} g={c} depth={depth + 1} inds={inds} cat={cat} onChange={(n) => upd(i, n)} onRemove={() => rm(i)} /> : (
          <div className="rulewrap" key={i}>
            <div className="rule">
              <Operand o={c.left} inds={inds} cat={cat} onChange={(n) => upd(i, { ...c, left: n })} />
              <div className="opwrap"><Select className="sm" value={c.op} onChange={(v) => upd(i, { ...c, op: v })} options={Object.entries(cat?.ops || DEFAULT_OP).map(([v, l]) => ({ v, l }))} aria-label="Comparison" /></div>
              <Operand o={c.right} inds={inds} cat={cat} onChange={(n) => upd(i, { ...c, right: n })} />
              <button className="btn ghost xs icon" onClick={() => rm(i)} aria-label="Remove condition"><Icon n="x" size={14} /></button>
            </div>
            <Trend c={c} onChange={(n) => upd(i, n)} />
          </div>))}
        {!g.conditions.length && <div className="muted">No conditions yet. {depth === 0 ? 'Leave this empty to use the time window only.' : ''}</div>}
      </div>
      <div className="row mt gap-s"><button className="btn ghost sm" onClick={() => set({ conditions: [...g.conditions, newCondition(inds)] })}><Icon n="plus" size={15} />Add condition</button>{depth === 0 && <button className="btn ghost sm" onClick={() => set({ conditions: [...g.conditions, { logic: 'OR', conditions: [newCondition(inds)] }] })}><Icon n="plus" size={15} />Add group (AND / OR bracket)</button>}</div>
    </div>
  );
}

export default function RuleSheet({ title, group, inds, onSave, onClose, hint }) {
  const cat = useCatalog(); const [g, setG] = useState(group);
  return (
    <Sheet wide title={title} onClose={onClose} foot={<><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn" onClick={() => onSave(g)}>Save rules</button></>}>
      {hint && <p className="help mb">{hint}</p>}
      <Group g={g} onChange={setG} inds={inds} cat={cat} depth={0} />
    </Sheet>
  );
}
