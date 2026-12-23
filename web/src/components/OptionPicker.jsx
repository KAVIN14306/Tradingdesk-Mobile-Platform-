import { useState } from 'react';
import { get } from '../lib/api.js';
import { num } from '../lib/fmt.js';
import Search from './Search.jsx';
import { Seg, Sheet, usePoll } from './ui.jsx';

// Pick an option contract: underlying, expiry, CE/PE, strike. onPick receives { id, symbol, lot }.
export default function OptionPicker({ onPick, onClose, start = 'NIFTY' }) {
  const [u, setU] = useState({ key: start, name: start }); const [expiry, setExpiry] = useState(''); const [ot, setOt] = useState('CE');
  const { data: c, error } = usePoll(() => get(`/market/chain?underlying=${encodeURIComponent(u.key)}&range=12${expiry ? '&expiry=' + expiry : ''}`), 3000, [u.key, expiry]);
  return (
    <Sheet title="Trade an option" onClose={onClose}>
      <div className="col gap-l">
        <Search mode="underlying" placeholder={`Underlying: ${u.name || u.key} (change)`} onPick={(it) => { setU(it); setExpiry(''); }} />
        {error && <div className="notice bad">{error.message}</div>}
        {c && <>
          <div className="row between wrap"><Seg value={ot} onChange={setOt} options={[{ v: 'CE', l: 'Call (CE)' }, { v: 'PE', l: 'Put (PE)' }]} />
            <select className="input sm" style={{ width: 'auto' }} value={expiry || c.expiry} onChange={(e) => setExpiry(e.target.value)} aria-label="Expiry">{(c.expiries || [c.expiry]).map((x) => <option key={x} value={x}>{x}</option>)}</select></div>
          <div className="faint">Spot {num(c.underlying.spot, 2)}. Pick a strike to open the order ticket.</div>
          <div className="tablewrap" style={{ maxHeight: 340, overflow: 'auto' }}><table className="t"><thead><tr><th>Strike</th><th className="r">LTP</th><th className="r">IV</th><th className="r">OI</th><th /></tr></thead>
            <tbody>{c.rows.map((r) => { const o = r[ot]; return (
              <tr key={r.strike} style={r.strike === c.atm ? { background: 'var(--accent-soft, var(--surface-2))' } : undefined}>
                <td className="num"><b>{r.strike}</b>{r.strike === c.atm && <span className="badge" style={{ marginLeft: 6 }}>ATM</span>}</td>
                <td className="r num">{o ? num(o.ltp) : '-'}</td><td className="r num">{o?.iv != null ? num(o.iv, 1) : '-'}</td><td className="r num">{o?.oi != null ? num(o.oi, 0) : '-'}</td>
                <td className="r">{o && <><button className="btn xs up" onClick={() => onPick({ id: o.id, symbol: o.symbol, lot: o.lot, side: 'BUY' })}>B</button>{' '}<button className="btn xs down" onClick={() => onPick({ id: o.id, symbol: o.symbol, lot: o.lot, side: 'SELL' })}>S</button></>}</td>
              </tr>); })}</tbody></table></div>
        </>}
        {!c && !error && <div className="skeleton" style={{ height: 240 }} />}
      </div>
    </Sheet>
  );
}
