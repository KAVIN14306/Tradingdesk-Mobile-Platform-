import { useEffect, useRef, useState } from 'react';
import { ColorSwatch } from './tvkit.jsx';

// TradingView's plot-type list for Pine plots (Style tab), with a small glyph for each
export const TV_PLOT_TYPES = [
  { v: 'line', l: 'Line', g: 'M2 12 L7 7 L11 11 L17 4 L22 9' },
  { v: 'linebr', l: 'Line with breaks', g: 'M2 12 L7 7 L10 10 M13 8 L17 4 L22 9', dash: true },
  { v: 'step', l: 'Step line', g: 'M2 14 H7 V8 H12 V12 H17 V5 H22' },
  { v: 'stepbr', l: 'Step line with breaks', g: 'M2 14 H7 V8 H10 M13 8 H17 V5 H22' },
  { v: 'stepdiamond', l: 'Step line with diamonds', g: 'M2 14 H7 V8 H12 V12 H17 V5 H22', dots: [[7, 8], [12, 12], [17, 5]] },
  { v: 'histogram', l: 'Histogram', hist: true },
  { v: 'cross', l: 'Cross', cross: true },
  { v: 'area', l: 'Area', g: 'M2 14 L7 9 L12 12 L17 5 L22 9 V16 H2 Z', fill: true },
  { v: 'areabr', l: 'Area with breaks', g: 'M2 14 L7 9 L10 11 V16 H2 Z M13 10 L17 5 L22 9 V16 H13 Z', fill: true },
  { v: 'columns', l: 'Columns', hist: true, cols: true },
  { v: 'circles', l: 'Circles', dots: [[4, 12], [9, 7], [14, 11], [19, 5]] },
];
export function Glyph({ t, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {t.g && <path d={t.g} fill={t.fill ? 'currentColor' : 'none'} fillOpacity={t.fill ? 0.18 : 0} strokeDasharray={t.dash ? '0' : undefined} />}
      {t.hist && [3, 8, 13, 18].map((x, i) => <rect key={x} x={x} y={[9, 4, 11, 6][i]} width={t.cols ? 4 : 2} height={[8, 13, 6, 11][i]} fill="currentColor" stroke="none" />)}
      {t.cross && [[5, 12], [11, 6], [17, 10]].map(([x, y]) => <path key={x} d={`M${x - 2} ${y} H${x + 2} M${x} ${y - 2} V${y + 2}`} />)}
      {t.dots && t.dots.map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.8" fill="currentColor" stroke="none" />)}
    </svg>
  );
}
const WIDTHS = [1, 2, 3, 4];
const STYLES = [[0, 'Solid', ''], [2, 'Dashed', '6 4'], [1, 'Dotted', '1.5 3.5']];

function Pop({ anchor, onClose, children, width = 210 }) {
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const ref = useRef(null);
  useEffect(() => {
    const r = anchor.current?.getBoundingClientRect(); if (r) setPos({ top: r.bottom + 6 + 260 > window.innerHeight ? Math.max(8, r.top - 6 - 240) : r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - width - 12)) });
    const f = (e) => { if (!ref.current?.contains(e.target) && !anchor.current?.contains(e.target)) onClose(); };
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', f); document.addEventListener('keydown', k);
    return () => { document.removeEventListener('pointerdown', f); document.removeEventListener('keydown', k); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} className="pp-pop" role="dialog" style={{ top: pos.top, left: pos.left, width }}>{children}</div>;
}

// colour swatch + line preview (opens thickness / line style), like TradingView's combined colour button
export function ColorLine({ color, width, ls, onColor, onWidth, onStyle, label }) {
  const [open, setOpen] = useState(false); const ref = useRef(null);
  return (
    <span className="pp-cl" ref={ref}>
      <ColorSwatch value={color} onChange={onColor} label={`${label} colour`} />
      <button type="button" className="pp-line" aria-label={`${label} line style`} onClick={() => setOpen(!open)}>
        <svg width="44" height="14" aria-hidden="true"><line x1="2" y1="7" x2="42" y2="7" stroke="currentColor" strokeWidth={width || 1} strokeDasharray={STYLES.find((s) => s[0] === (ls || 0))?.[2] || undefined} /></svg>
      </button>
      {open && <Pop anchor={ref} onClose={() => setOpen(false)} width={190}>
        <div className="pp-sec">Thickness</div>
        <div className="pp-wid">{WIDTHS.map((w) => <button type="button" key={w} className={'pp-opt' + ((width || 1) === w ? ' on' : '')} onClick={() => onWidth(w)} aria-label={`${w}px`}><svg width="40" height="12"><line x1="2" y1="6" x2="38" y2="6" stroke="currentColor" strokeWidth={w} /></svg></button>)}</div>
        <div className="pp-sec">Line style</div>
        {STYLES.map(([v, l, d]) => <button type="button" key={v} className={'pp-item' + ((ls || 0) === v ? ' on' : '')} onClick={() => onStyle(v)}><svg width="40" height="12"><line x1="2" y1="6" x2="38" y2="6" stroke="currentColor" strokeWidth="2" strokeDasharray={d || undefined} /></svg>{l}</button>)}
      </Pop>}
    </span>
  );
}

// plot-type button: glyph that opens "Price line" + the type list
export function TypeButton({ value, onChange, priceLine, onPriceLine }) {
  const [open, setOpen] = useState(false); const ref = useRef(null); const cur = TV_PLOT_TYPES.find((t) => t.v === value) || TV_PLOT_TYPES[0];
  return (
    <span className="pp-type" ref={ref}>
      <button type="button" className="pp-tbtn" aria-label="Plot type" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><Glyph t={cur} /></button>
      {open && <Pop anchor={ref} onClose={() => setOpen(false)} width={236}>
        <div className="pp-pl"><span>Price line</span><button type="button" role="switch" aria-checked={!!priceLine} className={'pp-sw' + (priceLine ? ' on' : '')} onClick={() => onPriceLine(!priceLine)}><i /></button></div>
        {TV_PLOT_TYPES.map((t) => <button type="button" key={t.v} className={'pp-item' + (t.v === value ? ' on' : '')} onClick={() => { onChange(t.v); setOpen(false); }}><Glyph t={t} />{t.l}</button>)}
      </Pop>}
    </span>
  );
}
