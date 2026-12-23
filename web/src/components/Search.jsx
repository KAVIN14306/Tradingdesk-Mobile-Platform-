import { useEffect, useRef, useState } from 'react';
import { get } from '../lib/api.js';
import { useDebounced } from './ui.jsx';
import Icon from './Icon.jsx';

// Instrument picker. mode 'instrument' searches every listed instrument, 'underlying' searches option-enabled underlyings.
export default function Search({ onPick, placeholder = 'Search any stock, index or contract', mode = 'instrument', exch = '', type = '', autoFocus, small }) {
  const [q, setQ] = useState(''); const [items, setItems] = useState([]); const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false);
  const dq = useDebounced(q, 200); const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined; let alive = true; setBusy(true);
    const url = mode === 'underlying' ? `/market/underlyings?q=${encodeURIComponent(dq)}` : `/market/search?q=${encodeURIComponent(dq)}${exch ? '&exch=' + exch : ''}${type ? '&type=' + type : ''}`;
    get(url).then((r) => { if (alive) setItems(Array.isArray(r) ? r.filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i) : []); }).catch(() => {}).finally(() => alive && setBusy(false));
    return () => { alive = false; };
  }, [dq, open, mode, exch, type]);
  useEffect(() => { const f = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); }; document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f); }, []);
  const pick = (it) => { onPick(it); setQ(''); setOpen(false); };
  return (
    <div ref={box} style={{ position: 'relative', minWidth: 0 }}>
      <div style={{ position: 'relative' }}>
        <span style={{ position: 'absolute', left: 11, top: small ? 7 : 10, color: 'var(--ink-3)' }}><Icon n="search" size={small ? 16 : 18} /></span>
        <input className={'input' + (small ? ' sm' : '')} style={{ paddingLeft: 36 }} value={q} autoFocus={autoFocus} placeholder={placeholder} aria-label={placeholder}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={(e) => { if (e.key === 'Enter' && items[0]) pick(items[0]); if (e.key === 'Escape') setOpen(false); }} />
      </div>
      {open && (
        <div className="dropdown" role="listbox">
          {busy && !items.length && <div className="muted" style={{ padding: 12 }}>Searching</div>}
          {!busy && !items.length && <div className="muted" style={{ padding: 12 }}>Nothing matches "{q}". Try the trading symbol, like RELIANCE.</div>}
          {items.map((it) => (
            <button key={it.id || it.key} onClick={() => pick(it)} role="option">
              <span className="grow"><b>{it.symbol || it.name}</b>{' '}<span className="faint">{it.name && it.symbol && it.name !== it.symbol ? it.name : ''}</span></span>
              <span className="badge">{it.exch || it.type}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
