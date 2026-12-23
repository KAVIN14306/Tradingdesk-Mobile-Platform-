import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { get, post } from './api.js';
import { Notice, Sheet, Spinner, Field } from '../components/ui.jsx';

// Trade mode: PAPER (virtual money, the default) or REAL (orders go to Angel One). The server owns the truth: real mode
// lives in server memory, needs the admin password, ends after 12 hours or when the server restarts.
const Ctx = createContext({ info: null, real: false, askReal: () => {}, setPaper: () => {}, refresh: () => {} });
export const useTrade = () => useContext(Ctx);

export function TradeProvider({ children }) {
  const [info, setInfo] = useState(null), [ask, setAsk] = useState(false);
  const refresh = useCallback(() => get('/trade/mode').then(setInfo).catch(() => {}), []);
  useEffect(() => { refresh(); const t = setInterval(refresh, 15000); return () => clearInterval(t); }, [refresh]);
  const real = info?.mode === 'real';
  useEffect(() => { document.body.classList.toggle('real-mode', real); return () => document.body.classList.remove('real-mode'); }, [real]);
  const setPaper = useCallback(async () => { try { setInfo(await post('/trade/mode', { mode: 'paper' })); } catch { /* ignore */ } }, []);
  const value = useMemo(() => ({ info, real, askReal: () => setAsk(true), setPaper, refresh }), [info, real, setPaper, refresh]);
  return <Ctx.Provider value={value}>{children}{ask && <RealSheet info={info} onClose={() => setAsk(false)} onDone={(i) => { setInfo(i); setAsk(false); }} />}</Ctx.Provider>;
}

function RealSheet({ info, onClose, onDone }) {
  const [pw, setPw] = useState(''), [word, setWord] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const can = info?.canGoReal;
  const go = async () => { setBusy(true); setErr(''); try { onDone(await post('/trade/mode', { mode: 'real', password: pw, confirm: word })); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <Sheet title="Switch to REAL trading" onClose={onClose} foot={<><button className="btn ghost" onClick={onClose}>Stay on paper</button><button className="btn danger solid" onClick={go} disabled={busy || !can || word.trim().toUpperCase() !== 'REAL' || !pw}>{busy ? <Spinner /> : 'Enable real trading'}</button></>}>
      <div className="col gap-l">
        <Notice kind="warn"><div><b>Orders will be sent to your {info?.execBrokerName || 'Angel One'} account and use real money.</b> Backtests, forward tests and the strategy builder stay virtual. Real mode switches itself off after 12 hours or when the server restarts, and you can go back to paper at any time with the switch at the top.</div></Notice>
        {!can && <Notice kind="bad">{info?.reason || 'Real trading is not available right now.'}</Notice>}
        {can && <>
          <div className="help">Safety limit per order: <b>₹{Math.round(info.maxOrderValue).toLocaleString('en-IN')}</b> (change it in Settings). Orders are sent once and never retried automatically. This feature was written from the Angel One API documentation and has not been tested on a live account here, so start with a single lot.</div>
          <Field label="Your TradingDesk password"><input className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label="Type REAL to confirm"><input className="input" value={word} onChange={(e) => setWord(e.target.value)} placeholder="REAL" autoComplete="off" /></Field>
          {err && <div className="err" role="alert">{err}</div>}
        </>}
      </div>
    </Sheet>
  );
}

export function ModeSwitch() {
  const { info, real, askReal, setPaper } = useTrade();
  if (!info) return null;
  return (
    <div className="modesw" role="group" aria-label="Trading mode" title={real ? 'REAL: orders go to your broker' : 'PAPER: virtual money'}>
      <button className={'paper' + (!real ? ' on' : '')} onClick={() => real && setPaper()} aria-pressed={!real}>PAPER</button>
      <button className={'real' + (real ? ' on' : '')} onClick={() => !real && askReal()} aria-pressed={real}>REAL</button>
    </div>
  );
}
