import { useEffect, useState } from 'react';
import { get, post, put } from '../lib/api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import Users from '../components/Users.jsx';
import { IpPool, MyIp } from '../components/StaticIp.jsx';
import { Check, Field, Loading, Notice, Num, Seg, Spinner, useToast } from '../components/ui.jsx';

export default function Settings() {
  const toast = useToast(), auth = useAuth(); const [accent, setAccentS] = useState(() => { try { return localStorage.getItem('td_accent') || ''; } catch { return ''; } });
  const setAccent = (a) => { setAccentS(a); try { a ? localStorage.setItem('td_accent', a) : localStorage.removeItem('td_accent'); } catch { /* storage blocked */ } a ? document.documentElement.setAttribute('data-accent', a) : document.documentElement.removeAttribute('data-accent'); };
  const [s, setS] = useState(null), [busy, setBusy] = useState(''), [cred, setCred] = useState({ apiKey: '', clientCode: '', pin: '', totpSecret: '' }), [dh, setDh] = useState({ clientId: '', accessToken: '', pin: '', totpSecret: '', apiKey: '', apiSecret: '', tokenId: '' }), [dhMethod, setDhMethod] = useState(null), [pw, setPw] = useState({ oldPassword: '', newPassword: '' }), [form, setForm] = useState(null);
  const load = () => get('/settings').then((r) => { setS(r); setForm({ capital: r.capital, slippagePct: r.slippagePct, costs: r.costs, demoClock: r.demoClock, indexVolume: r.indexVolume || 'tv', realMaxOrderValue: r.realMaxOrderValue }); }).catch((e) => toast(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const wrap = (k, fn, ok) => async () => { setBusy(k); try { const r = await fn(); if (ok) toast(ok); return r; } catch (e) { toast(e.message); } finally { setBusy(''); } };
  if (!s || !form) return <Loading />;
  const admin = s.isAdmin, a = s.angel;
  const saveGeneral = wrap('gen', async () => { await put('/settings', form); await load(); }, 'Settings saved');
  const goLive = async (m = 'angel') => { const r = await post('/settings/mode', { mode: m }); setS((o) => ({ ...o, ...r })); if (r.warning) toast(r.warning); return r; };
  const saveAngel = wrap('angel', async () => { const r = await post('/settings/angel', cred); setS({ ...s, ...r }); setCred({ apiKey: '', clientCode: '', pin: '', totpSecret: '' }); toast('Angel One login worked. Switching to live prices...'); await goLive(); }, 'Live prices are on');
  const setMode = (mode) => wrap('mode', async () => { if (mode === 'demo') { const r = await post('/settings/mode', { mode }); setS({ ...s, ...r }); } else await goLive(mode); }, mode === 'angel' ? 'Angel One live data is on, order broker is now Angel One' : mode === 'dhan' ? 'Dhan live data is on, order broker is now Dhan' : 'Simulator is on, order broker is inactive')();
  // a user's price source: the admin's shared feed, or their own Angel One login. Open streams must reconnect, so the page reloads.
  const feedSrc = s.feed?.source || 'shared', ownLive = !admin && feedSrc === 'own', ownDhan = !admin && feedSrc === 'own-dhan';
  const setFeed = (source) => wrap('feed', async () => { const r = await post('/settings/feed', { source }); setS((o) => ({ ...o, ...r })); toast(source === 'own' ? 'Prices now come from your own Angel One login' : source === 'own-dhan' ? 'Prices now come from your own Dhan login' : 'Prices now come from the shared feed'); setTimeout(() => window.location.reload(), 700); })();
  const saveAngelOwn = wrap('angel', async () => { const r = await post('/settings/angel', cred); setS({ ...s, ...r }); setCred({ apiKey: '', clientCode: '', pin: '', totpSecret: '' }); toast('Angel One login worked. Switching to your own feed...'); const f = await post('/settings/feed', { source: 'own' }); setS((o) => ({ ...o, ...f })); setTimeout(() => window.location.reload(), 900); });
  const d = s.dhan || {}, ex = s.execBroker || 'none';
  const src = s.dataSource || 'demo', srcName = src === 'dhan' ? 'Dhan' : src === 'angel' ? 'Angel One' : 'Simulator';
  const srcOk = src === 'demo' ? false : admin ? (src === 'dhan' ? d.connected : a.connected) : ownLive ? a.connected : ownDhan ? d.connected : !!s.dataFeed?.connected;
  const exOk = ex === 'dhan' ? d.connected : ex === 'angel' ? a.connected : false;
  const dm = dhMethod || d.method || 'totp';
  const saveDhan = wrap('dhan', async () => {
    const body = { method: dm, clientId: dh.clientId.trim() || undefined, accessToken: dh.accessToken.trim(), pin: dh.pin.trim(), totpSecret: dh.totpSecret.trim(), apiKey: dh.apiKey.trim(), apiSecret: dh.apiSecret.trim() };
    const r = await post('/settings/dhan', body); setS({ ...s, ...r }); setDh({ ...dh, accessToken: '', pin: '', totpSecret: '', apiSecret: '' });
    if (r.masterWarning) toast('Dhan connected, but its instrument list could not be loaded yet: ' + r.masterWarning);
  }, 'Dhan saved and connected');
  const dhanLogin = wrap('consent', async () => { const r = await post('/settings/dhan/consent-url'); window.open(r.url, '_blank', 'noopener'); }, 'Dhan login opened in a new tab');
  const dhanFinish = wrap('finish', async () => { const r = await post('/settings/dhan/consent-finish', { tokenId: dh.tokenId }); setS({ ...s, ...r }); setDh({ ...dh, tokenId: '' }); if (r.masterWarning) toast('Dhan connected, but its instrument list could not be loaded yet: ' + r.masterWarning); }, 'Dhan connected');
  const setExec = (b) => wrap('exec', async () => { const r = await post('/settings/exec-broker', { broker: b }); setS({ ...s, ...r }); }, b === 'dhan' ? 'Real orders now go to Dhan' : 'Real orders now go to Angel One')();
  const refresh = wrap('inst', async () => { const r = await post('/settings/refresh-instruments'); setS({ ...s, ...r }); }, 'Instrument list refreshed');
  const changePw = wrap('pw', async () => { await post('/auth/change-password', pw); setPw({ oldPassword: '', newPassword: '' }); }, 'Password changed');
  const cost = (k, v) => setForm({ ...form, costs: { ...form.costs, [k]: v } });
  const COSTS = [['brokeragePerOrder', 'Brokerage per order (₹)'], ['sttSellPct', 'STT on option sells (% of premium)'], ['sttExercisePct', 'STT when a bought option is exercised (% of intrinsic value)'], ['exchangePct', 'Exchange transaction charge (% of premium)'], ['sebiPerCrore', 'SEBI turnover fee (₹ per crore)'], ['ipftPerCrore', 'Investor protection fund, IPFT (₹ per crore)'], ['stampBuyPct', 'Stamp duty, buy side (%)'], ['gstPct', 'GST (% on brokerage, exchange charge and SEBI fee)']];
  const LATEST = { brokeragePerOrder: 20, sttSellPct: 0.15, sttExercisePct: 0.15, exchangePct: 0.03553, sebiPerCrore: 10, ipftPerCrore: 50, stampBuyPct: 0.003, gstPct: 18 };
  return (
    <div>
      <div className="page-head"><div><h1>Settings</h1><p className="sub">Data source, trading costs and your account.</p></div></div>
      <div className="grid g2 settings-cols" style={{ alignItems: 'start' }}>
        <div className="col" style={{ gap: 14 }}>
        <section className="panel"><div className="head"><h3>Appearance</h3></div><p className="help mb">Pick the accent colour for primary buttons, highlights and the active menu. Buy is always green and sell always red. Use the moon icon in the side bar for dark / light.</p>
          <div className="swatches">{[['', 'Violet', '#5b3fe0'], ['ember', 'Ember', '#d9480f'], ['teal', 'Teal', '#0f766e'], ['indigo', 'Indigo', '#3b4fd8'], ['emerald', 'Emerald', '#0b7a4f'], ['rose', 'Rose', '#c2185b'], ['ocean', 'Ocean', '#0b6bcb'], ['graphite', 'Graphite', '#2b3340']].map(([k, l, c]) => <button key={l} className={'swatch' + (accent === k ? ' on' : '')} onClick={() => setAccent(k)}><i style={{ background: c }} />{l}</button>)}</div></section>
          <section className="panel"><div className="head"><h3>Trading costs and capital</h3></div>
            <div className="grid g2 mb"><Field label="Backtest capital (₹)"><Num value={form.capital} onChange={(v) => setForm({ ...form, capital: v })} min={10000} step={5000} /></Field><Field label="Slippage (% of price)"><Num value={form.slippagePct} onChange={(v) => setForm({ ...form, slippagePct: v })} min={0} max={5} step={0.05} /></Field></div>
            <Field label="Index volume (Nifty, Bank Nifty, Sensex...)" hint="Exchanges publish no volume for an index itself. TradingView style adds up the volume of every stock in the index for each candle; Futures uses the near-month future."><Seg full value={form.indexVolume} onChange={(v) => setForm({ ...form, indexVolume: v })} options={[{ v: 'tv', l: 'TradingView style (sum of stocks)' }, { v: 'future', l: 'Near-month future' }]} /></Field>
            {admin && <Field label="Real trading: maximum value per order (₹)" hint="Safety limit. Any real order above this value is refused by the server. Real mode is switched on with the PAPER / REAL switch at the top."><Num value={form.realMaxOrderValue} onChange={(v) => setForm({ ...form, realMaxOrderValue: v })} min={1000} step={50000} /></Field>}
            <div style={{ marginBottom: 10 }}><Check checked={form.costs.enabled} onChange={(v) => cost('enabled', v)}>Charge brokerage, taxes and fees in backtests</Check></div>
            <div className="grid g2">{COSTS.map(([k, l]) => <Field key={k} label={l}><Num value={form.costs[k] ?? LATEST[k]} onChange={(v) => cost(k, v)} min={0} step={0.001} /></Field>)}</div>
            <div className="row wrap gap-s" style={{ marginTop: 8 }}><button type="button" className="btn ghost sm" onClick={() => setForm({ ...form, costs: { ...form.costs, ...LATEST } })}>Use the latest standard NSE option rates</button></div>
            <p className="help" style={{ marginTop: 6 }}>Rates for NSE index options as of 2026: STT 0.15% on the sell side (0.1% before 1 April 2026), exchange charge 0.03553%, SEBI fee ₹10 per crore, IPFT ₹50 per crore, stamp duty 0.003% on the buy side, GST 18% on brokerage, exchange charge and SEBI fee. Brokerage depends on your broker (₹20 per order is typical). Check your broker's contract note if you need exact figures. Press Save changes after using the button.</p>
            {admin && s.mode === 'demo' && <><h4 style={{ margin: '16px 0 6px' }}>Simulator clock</h4><div className="row wrap gap-s"><Seg value={form.demoClock.mode} onChange={(v) => setForm({ ...form, demoClock: { ...form.demoClock, mode: v } })} options={[{ v: 'replay', l: 'Replay a trading day' }, { v: 'real', l: 'Real time' }]} />{form.demoClock.mode === 'replay' && <div style={{ width: 130 }}><Num value={form.demoClock.speed} onChange={(v) => setForm({ ...form, demoClock: { ...form.demoClock, speed: v } })} min={1} max={3600} /></div>}</div><p className="help" style={{ marginTop: 6 }}>Replay runs a virtual market day at the speed shown (times faster than real), so forward tests can be watched without waiting for market hours.</p></>}
            <button className="btn" style={{ marginTop: 14 }} onClick={saveGeneral} disabled={busy === 'gen'}>Save changes</button></section>

          <section className="panel"><div className="head"><h3>Account</h3></div><p className="help mb">Signed in as <b>{auth.user?.username}</b>{admin ? ' (admin)' : ''}.</p>
            <div className="grid g2 mb"><Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={pw.oldPassword} onChange={(e) => setPw({ ...pw, oldPassword: e.target.value })} /></Field><Field label="New password" hint="At least 8 characters"><input className="input" type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></Field></div>
            <div className="row gap-s"><button className="btn" onClick={changePw} disabled={busy === 'pw' || !pw.oldPassword || pw.newPassword.length < 8}>Change password</button><button className="btn ghost" onClick={auth.logout}><Icon n="logout" size={15} />Sign out</button></div></section>
          {admin && <Users />}
          {admin && <IpPool />}
        </div>
        <div className="col" style={{ gap: 14 }}>
        <section className="panel"><div className="head"><h3>Market data</h3><span className={'pill ' + (src === 'demo' ? 'sim' : srcOk ? 'live' : 'sim')}><span className="dot" />{src === 'demo' ? 'Simulator' : `${ownLive ? 'Your ' : ownDhan ? 'Your ' : ''}${srcName} ${srcOk ? 'live' : 'offline'}`}</span></div>
          {admin ? <Seg full value={s.mode} onChange={setMode} options={[{ v: 'demo', l: 'Simulator' }, { v: 'angel', l: 'Angel One (live)' }, { v: 'dhan', l: 'Dhan (live)' }]} />
            : <Seg full value={feedSrc} onChange={(v) => v !== feedSrc && setFeed(v)} options={[{ v: 'shared', l: "Admin's shared feed" }, { v: 'own', l: 'My Angel One feed' }, { v: 'own-dhan', l: 'My Dhan feed' }]} />}
          {!admin && (ownLive
            ? <p className="help" style={{ marginTop: 8 }}>Prices come from your own Angel One login and your own live connection, so they do not depend on the admin's feed or on the admin's Simulator / Live switch. {s.feed?.ownConnected ? (s.feed?.ownWs ? 'Your live connection is open.' : 'Your login works; the live connection opens when you open a page with prices.') : (s.feed?.ownError ? 'Problem: ' + s.feed.ownError : 'Not connected yet.')}</p>
            : <p className="help" style={{ marginTop: 8 }}>Prices come from the shared Angel One feed that the admin runs. Have your own Angel One account? Save your login below, then choose "My own Angel One feed" to get prices from your own account instead, whatever the admin has set.</p>)}
          {ownDhan && <p className="help" style={{ marginTop: 8 }}>Prices come from your own Dhan login (Data APIs must be switched on in your Dhan account). {d.connected ? 'Connected.' : (d.error ? 'Problem: ' + d.error : 'Not connected yet. Save your Dhan login in Order broker below.')}</p>}
          {admin && s.mode === 'dhan' && <p className="help" style={{ marginTop: 8 }}>Prices come from Dhan's Data APIs using the Dhan login saved in Order broker below. Dhan allows one quote request a second, so live prices refresh about once a second. Dhan serves Nifty, Bank Nifty, Fin Nifty, Midcap Nifty, Sensex and India VIX as indices; other indices show no data in this mode. Switching to Dhan data also turns the Dhan order broker on.</p>}
          {admin && s.mode === 'demo' && <p className="help" style={{ marginTop: 8 }}>The simulator produces repeatable, realistic-looking prices so every screen works anytime, even when markets are shut. It is not real market data.</p>}
          {a.error && <div style={{ marginTop: 10 }}><Notice kind="bad">{a.error}</Notice></div>}
          {<>
            <h4 style={{ margin: '18px 0 4px' }}>Angel One SmartAPI credentials</h4>
            <p className="help mb">{a.configured ? `Saved for client ${a.clientCode}${admin ? '' : a.connected ? ' (connected)' : ''}. Values are encrypted on the server and never shown again; enter all four to replace them.` : 'Create an app at smartapi.angelone.in to get an API key, and enable TOTP in your Angel One profile to get the secret.'}{admin ? '' : ' This is your own login: it is used for your orders and sits on your own static IP.'}</p>
            <div className="grid g2 mb">
              <Field label="API key"><input className="input" autoComplete="off" value={cred.apiKey} onChange={(e) => setCred({ ...cred, apiKey: e.target.value })} /></Field>
              <Field label="Client code"><input className="input" autoComplete="off" value={cred.clientCode} onChange={(e) => setCred({ ...cred, clientCode: e.target.value })} /></Field>
              <Field label="PIN"><input className="input" type="password" autoComplete="new-password" value={cred.pin} onChange={(e) => setCred({ ...cred, pin: e.target.value })} /></Field>
              <Field label="TOTP secret"><input className="input" type="password" autoComplete="off" value={cred.totpSecret} onChange={(e) => setCred({ ...cred, totpSecret: e.target.value })} /></Field></div>
            <div className="row gap-s wrap"><button className="btn" onClick={admin ? saveAngel : saveAngelOwn} disabled={busy === 'angel' || !Object.values(cred).every((x) => x.trim())}>{busy === 'angel' ? <Spinner /> : <Icon n="bolt" size={15} />}Save, test and go live</button>
              <button className="btn ghost" onClick={refresh} disabled={busy === 'inst' || (admin ? s.mode !== 'angel' : !(s.dataFeed?.live || ownLive))}><Icon n="refresh" size={15} />Refresh instrument list</button></div>
            <p className="help" style={{ marginTop: 8 }}>SmartAPI may require {admin ? "the server's public IP" : 'your static IP (shown in Order broker below)'} to be whitelisted in your Angel One app settings. Instruments: {s.instruments?.source === 'builtin' ? 'built-in list (about 120 stocks and the main indices)' : `${s.instruments?.count ?? '?'} loaded from Angel One`}.</p></>}
        </section>
        <section className="panel"><div className="head"><h3>Order broker (real trading)</h3><span className={'pill ' + (ex === 'none' ? 'sim' : exOk ? 'live' : 'sim')}><span className="dot" />{ex === 'none' ? 'Inactive' : ex === 'dhan' ? 'Dhan' : 'Angel One'}</span></div>
          <p className="help mb"><b>Market data: {srcName}{src !== 'demo' ? (srcOk ? ' connected' : ' not connected') : ''}. Order broker: {ex === 'none' ? 'Inactive' : (ex === 'dhan' ? 'Dhan' : 'Angel One') + (exOk ? ' connected' : ' not connected')}.</b> {ex === 'none' ? 'The order broker stays inactive while prices are simulated, so a real order can never be sent from simulated prices. Switch Market data to Angel One or Dhan and the matching broker turns on by itself; you can then change it by hand. ' : 'Choose which broker receives your REAL orders when you switch PAPER to REAL. '}{admin ? '' : 'You log in with your own broker account here, and your orders leave from your own static IP. '}Paper trading never touches a broker.</p>
          {!admin && <div className="mb"><MyIp /></div>}
          <Seg full value={ex === 'none' ? '' : ex} onChange={(b) => (ex === 'none' ? toast('Order broker is inactive on simulated prices. Switch Market data to Angel One or Dhan first.') : setExec(b))} options={[{ v: 'angel', l: 'Angel One' }, { v: 'dhan', l: 'Dhan (lower brokerage)' }]} />
          {!admin && ex === 'angel' && <p className="help" style={{ marginTop: 8 }}>{a.configured ? `Your Angel One login (client ${a.clientCode}) is saved${a.connected ? ' and connected' : ''}. ` : 'Enter your Angel One SmartAPI login in Market data above. '}Orders go out from your own static IP.</p>}
          {ex === 'dhan' && d.error && <div style={{ marginTop: 10 }}><Notice kind="bad">{d.error}</Notice></div>}
          {<>
          <h4 style={{ margin: '18px 0 4px' }}>How TradingDesk gets the Dhan token</h4>
          <Seg full value={dm} onChange={setDhMethod} options={[{ v: 'totp', l: 'PIN + TOTP (automatic)' }, { v: 'apikey', l: 'API key + secret' }, { v: 'token', l: 'Paste token' }]} />
          <p className="help" style={{ marginTop: 8 }}>Dhan access tokens last 24 hours at most, and the API key does not change that. The only way to avoid a daily paste is to renew automatically, which needs your PIN and TOTP secret. Currently saved: {d.configured ? `${d.method === 'totp' ? 'PIN + TOTP' : d.method === 'apikey' ? 'API key + secret' : d.method === 'token' ? 'pasted token' : 'Dhan'} for client ${d.clientId}${d.expiresAt ? `, token valid until ${new Date(d.expiresAt).toLocaleString('en-IN')}` : ''}` : 'nothing yet'}.</p>
          <div className="grid g2 mb" style={{ marginTop: 10 }}>
            <Field label="Dhan client id"><input className="input" autoComplete="off" value={dh.clientId} onChange={(e) => setDh({ ...dh, clientId: e.target.value })} placeholder={d.clientId || ''} /></Field>
            {dm === 'token' && <Field label="Access token"><input className="input" type="password" autoComplete="new-password" value={dh.accessToken} onChange={(e) => setDh({ ...dh, accessToken: e.target.value })} /></Field>}
            {dm === 'totp' && <><Field label="Dhan PIN"><input className="input" type="password" autoComplete="new-password" value={dh.pin} onChange={(e) => setDh({ ...dh, pin: e.target.value })} /></Field>
              <Field label="TOTP secret"><input className="input" type="password" autoComplete="off" value={dh.totpSecret} onChange={(e) => setDh({ ...dh, totpSecret: e.target.value })} /></Field></>}
            {dm === 'apikey' && <><Field label="API key"><input className="input" autoComplete="off" value={dh.apiKey} onChange={(e) => setDh({ ...dh, apiKey: e.target.value })} /></Field>
              <Field label="API secret"><input className="input" type="password" autoComplete="new-password" value={dh.apiSecret} onChange={(e) => setDh({ ...dh, apiSecret: e.target.value })} /></Field></>}
          </div>
          {dm === 'totp' && <><div className="row gap-s wrap"><button className="btn" onClick={saveDhan} disabled={busy === 'dhan' || !dh.pin.trim() || !dh.totpSecret.trim() || !(dh.clientId.trim() || d.clientId)}>{busy === 'dhan' ? <Spinner /> : <Icon n="bolt" size={15} />}Save and get the token now</button></div>
            <p className="help" style={{ marginTop: 8 }}>TradingDesk makes a fresh token from your PIN and TOTP secret whenever it is close to expiry, and again if Dhan rejects it. Your PIN and TOTP secret are encrypted on the server and never shown again.</p></>}
          {dm === 'apikey' && <><div className="row gap-s wrap"><button className="btn ghost" onClick={saveDhan} disabled={busy === 'dhan' || !dh.apiKey.trim() || !dh.apiSecret.trim() || !(dh.clientId.trim() || d.clientId)}>Save key and secret</button>
              <button className="btn" onClick={dhanLogin} disabled={busy === 'consent' || !(d.apiKeySaved || (dh.apiKey.trim() && dh.apiSecret.trim()))}>{busy === 'consent' ? <Spinner /> : <Icon n="bolt" size={15} />}1. Open Dhan login</button></div>
            <div className="row gap-s wrap" style={{ marginTop: 10 }}><input className="input" style={{ maxWidth: 320 }} autoComplete="off" placeholder="2. Paste the tokenId or the full redirect link" value={dh.tokenId} onChange={(e) => setDh({ ...dh, tokenId: e.target.value })} />
              <button className="btn" onClick={dhanFinish} disabled={busy === 'finish' || !dh.tokenId.trim()}>{busy === 'finish' ? <Spinner /> : null}Connect with this tokenId</button></div>
            <p className="help" style={{ marginTop: 8 }}>Dhan's login is a 2FA step, so this method needs a fresh login each day. After you log in, Dhan sends the browser to the redirect URL you gave when creating the API key, with a tokenId in the address bar. Paste that tokenId, or the whole address, here. The tokenId works once and expires quickly, so do step 1 and step 2 together. Use PIN + TOTP instead if you do not want to do this daily.</p></>}
          {dm === 'token' && <><div className="row gap-s wrap"><button className="btn" onClick={saveDhan} disabled={busy === 'dhan' || !dh.accessToken.trim() || !(dh.clientId.trim() || d.clientId)}>{busy === 'dhan' ? <Spinner /> : <Icon n="bolt" size={15} />}Save and test Dhan</button></div>
            <p className="help" style={{ marginTop: 8 }}>This token expires within 24 hours. You must paste a new one each day, or switch to PIN + TOTP.</p></>}
          <p className="help" style={{ marginTop: 10 }}>Dhan accepts order requests only from the static IP whitelisted at web.dhan.co (DhanHQ Trading APIs &gt; Setup Static IP), so whitelist {admin ? "this server's public IP" : 'your static IP shown above'}. Each order is matched to Dhan's instrument by underlying, expiry, strike and CE/PE{d.instruments ? ` (${d.instruments.toLocaleString('en-IN')} Dhan instruments loaded)` : ''}; if no exact match exists the order is refused. Test with 1 lot first.</p></>}
        </section>
        </div>
      </div>
    </div>
  );
}
