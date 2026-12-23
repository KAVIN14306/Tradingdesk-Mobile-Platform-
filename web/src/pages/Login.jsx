import { useEffect, useState } from 'react';
import { get } from '../lib/api.js';
import { useAuth } from '../auth.jsx';
import Logo from '../components/Logo.jsx';
import Icon from '../components/Icon.jsx';
import { Field, Spinner } from '../components/ui.jsx';

const FEATS = [['flask', 'Backtest on your rules', 'Indicator-based entries and exits with a full P&L report.'], ['tv', 'Bring TradingView code', 'Run Pine strategies and indicators as they are.'], ['chain', 'Option chain and Greeks', 'OI, change in OI, IV and payoff charts by strike.'], ['play', 'Forward and paper trading', 'Practise on live prices without risking capital.']];
function Payoff() {
  return (
    <svg className="payoff" viewBox="0 0 320 120" role="img" aria-label="Iron condor payoff: capped profit between two strikes, capped loss outside">
      <line x1="0" y1="64" x2="320" y2="64" stroke="#2a3a57" strokeDasharray="3 4" />
      <path d="M8 100 L90 100 L130 30 L190 30 L230 100 L312 100" fill="none" stroke="#9d86ff" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M130 30 L190 30 L190 64 L130 64Z" fill="#34e0b0" opacity=".16" />
      <circle cx="160" cy="30" r="4" fill="#34e0b0" />
      <text x="160" y="20" textAnchor="middle" fill="#34e0b0" fontSize="11" fontWeight="600">Max profit</text>
      <text x="8" y="116" fill="#8fa1bb" fontSize="10.5">Max loss is known before you enter</text>
    </svg>
  );
}
function Art() {
  return (
    <div className="feats">
      {FEATS.map(([ic, t, d]) => <div className="feat" key={t}><Icon n={ic} size={20} /><b>{t}</b><span>{d}</span></div>)}
    </div>
  );
}
export default function Login() {
  const { login, theme, setTheme, toggleTheme } = useAuth(); const [mode, setMode] = useState('login'); const [u, setU] = useState(''); const [p, setP] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [st, setSt] = useState(null); const [msg, setMsg] = useState(''); const [show, setShow] = useState(false);
  // After sign-up we remember a private token and check whether the admin has approved the account.
  const [appr, setAppr] = useState(null), [tick, setTick] = useState(0);
  useEffect(() => {
    let tok = null, stop = false, t;
    try { tok = JSON.parse(localStorage.getItem('sd_approval') || 'null'); } catch { /* ignore */ }
    if (!tok?.token) return undefined;
    const check = () => get('/auth/approval/' + encodeURIComponent(tok.token)).then((r) => {
      if (stop) return;
      if (r.state === 'active') { setAppr({ state: 'active', username: r.username }); setU((x) => x || r.username || ''); return; }
      if (r.state === 'unknown') { try { localStorage.removeItem('sd_approval'); } catch { /* ignore */ } setAppr(null); return; }
      setAppr({ state: r.state, username: r.username }); t = setTimeout(check, 8000);
    }).catch(() => { if (!stop) t = setTimeout(check, 15000); });
    check();
    return () => { stop = true; clearTimeout(t); };
  }, [tick]);
  useEffect(() => { get('/auth/status').then((s) => { setSt(s); if (!s.hasUsers) setMode('register'); }).catch(() => {}); }, []);
  const submit = async (e) => { e.preventDefault(); setBusy(true); setErr(''); setMsg(''); try { const r = await login(mode, u.trim(), p); if (!r?.pending) { try { localStorage.removeItem('sd_approval'); } catch { /* ignore */ } } if (r?.pending) { try { localStorage.setItem('sd_approval', JSON.stringify({ token: r.approvalToken })); } catch { /* ignore */ } setTick((x) => x + 1); setMsg(r.message); setMode('login'); setP(''); } } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  const dark = (theme === 'dark') || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  return (
    <div className="login">
      <section className="art">
        <Logo size={44} word />
        <div><h1>Test every option strategy before it costs you.</h1><Payoff /><Art /></div>
        <span className="faint" style={{ fontSize: 12.5 }}>Simulated results are not a promise of future returns.</span>
      </section>
      <section className="form">
        <button type="button" className="btn ghost sm themebtn" onClick={toggleTheme} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}><Icon n={dark ? 'sun' : 'moon'} size={16} />{dark ? 'Light' : 'Dark'}</button>
        <form onSubmit={submit}>
          <div className="mbrand"><Logo size={40} word /></div>
          <div><h2>{mode === 'login' ? 'Sign in' : st && !st.hasUsers ? 'Create the first account' : 'Create your account'}</h2>{st && !st.hasUsers && <p className="muted" style={{ marginTop: 6 }}>This first account becomes the admin and can connect the broker.</p>}{mode === 'register' && st?.approvalRequired && <p className="muted" style={{ marginTop: 6 }}>New accounts need the admin's approval before they can sign in.</p>}</div>
          <Field label="Username"><input className="input" autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} required minLength={3} autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false} /></Field>
          <Field label="Password" hint={mode === 'register' ? 'At least 8 characters.' : ''}><div className="pw"><input className="input" type={show ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={p} onChange={(e) => setP(e.target.value)} required minLength={mode === 'register' ? 8 : 1} /><button type="button" className="pwtoggle" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Hide' : 'Show'}</button></div></Field>
          {appr?.state === 'active' && <div className="notice ok" role="status"><div><b>Admin approved your account.</b> You can sign in now{appr.username ? <>, <b>{appr.username}</b></> : ''}.</div></div>}
          {appr?.state === 'pending' && <div className="notice" role="status"><div>Waiting for the admin to approve <b>{appr.username}</b>. This page updates by itself.</div></div>}
          {appr?.state === 'disabled' && <div className="err" role="alert">The admin has disabled this account.</div>}
          {msg && appr?.state !== 'active' && <div className="notice" role="status"><div>{msg}</div></div>}
          {err && <div className="err" role="alert">{err}</div>}
          <button className={'btn block ' + (mode === 'login' ? '' : 'create')} disabled={busy}>{busy ? <Spinner /> : mode === 'login' ? 'Sign in' : 'Create account'}</button>
          {st?.hasUsers && st.signupOpen && <button type="button" className="btn switch-link block" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }}>{mode === 'login' ? 'Create a new account' : 'I already have an account'}</button>}
          <p className="faint foot">Simulated results are not a promise of future returns.</p>
        </form>
      </section>
    </div>
  );
}
