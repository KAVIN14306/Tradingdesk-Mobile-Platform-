import { useEffect, useState } from 'react';
import { get, post, del } from '../lib/api.js';
import Icon from './Icon.jsx';
import { Loading, Notice, Spinner, useToast } from './ui.jsx';

// What a normal user sees: the static IP their broker calls leave from, to copy into the broker's IP whitelist.
export function MyIp() {
  const toast = useToast(); const [ip, setIp] = useState(null), [chk, setChk] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => { get('/settings/ip').then(setIp).catch((e) => toast(e.message)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ip) return <Loading />;
  const copy = () => { navigator.clipboard?.writeText(ip.publicIp).then(() => toast('IP copied'), () => toast('Select the IP and copy it')); };
  const check = async () => { setBusy(true); setChk(null); try { setChk(await post('/settings/ip/check')); } catch (e) { setChk({ error: e.message }); } finally { setBusy(false); } };
  return (
    <div className="staticip">
      <h4 style={{ margin: '0 0 4px' }}>Your static IP</h4>
      {ip.assigned ? <>
        <div className="row gap-s wrap"><code className="ipbox">{ip.publicIp}</code><button className="btn ghost sm" onClick={copy}><Icon n="copy" size={14} />Copy</button><button className="btn ghost sm" onClick={check} disabled={busy}>{busy ? <Spinner /> : <Icon n="refresh" size={14} />}Check it works</button></div>
        <p className="help" style={{ marginTop: 8 }}>Add this address to your broker's API IP whitelist (Dhan: web.dhan.co, DhanHQ Trading APIs, Setup Static IP. Angel One: your SmartAPI app settings). Every order you place from here leaves the server from this address. It is reserved for you only.</p>
        {chk && (chk.error ? <Notice kind="bad">{chk.error}</Notice> : chk.match ? <Notice>Working. Requests from your account leave from {chk.seen}.</Notice> : <Notice kind="bad">Requests currently leave from {chk.seen || 'an unknown address'}, not {chk.expected}. Tell the admin the IP setup on the server needs a check.</Notice>)}
      </> : <Notice kind="warn">No static IP is free right now. The admin has to add more IPs; yours is assigned automatically as soon as one is available, and then it shows here. You can still use paper trading.</Notice>}
    </div>
  );
}

// Admin: the pool of static IPs. Each line pairs a private IP set up on the server with the reserved public IP attached to it.
export function IpPool() {
  const toast = useToast(); const [pool, setPool] = useState(null), [text, setText] = useState(''), [busy, setBusy] = useState(false);
  const load = () => get('/ip-pool').then((r) => setPool(r.pool)).catch((e) => toast(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const add = async () => { setBusy(true); try { const r = await post('/ip-pool', { text }); setPool(r.pool); setText(''); toast(`${r.added} added${r.skipped.length ? `, skipped: ${r.skipped.join('; ')}` : ''}`); } catch (e) { toast(e.message); } finally { setBusy(false); } };
  const rm = async (e) => { try { const r = await del('/ip-pool/' + e.id); setPool(r.pool); } catch (x) { toast(x.message); } };
  if (!pool) return <Loading />;
  const free = pool.filter((e) => !e.userId).length;
  return (
    <section className="panel"><div className="head"><h3>Static IP pool</h3><span className={'pill ' + (free ? 'up' : 'sim')}>{free} free of {pool.length}</span></div>
      <p className="help mb">Each approved user gets one IP from this pool for their own broker calls. When a user is removed their IP goes back to the pool and the next new user gets it. Add one line per IP: the private IP, a space, then the reserved public IP attached to it.</p>
      <textarea className="input" rows={3} placeholder={'10.0.0.21 129.213.10.5\n10.0.0.22 129.213.10.6'} value={text} onChange={(e) => setText(e.target.value)} style={{ fontFamily: 'var(--mono, monospace)', width: '100%' }} aria-label="IPs to add" />
      <div className="row gap-s" style={{ margin: '8px 0 12px' }}><button className="btn sm" onClick={add} disabled={busy || !text.trim()}>{busy ? <Spinner /> : <Icon n="plus" size={14} />}Add to pool</button></div>
      {pool.length > 0 && <div className="tablewrap"><table className="t"><thead><tr><th>Public IP (whitelist this)</th><th>Private IP</th><th>Used by</th><th /></tr></thead>
        <tbody>{pool.map((e) => <tr key={e.id}><td><code>{e.publicIp}</code></td><td><code>{e.privateIp}</code></td><td>{e.username ? <b>{e.username}</b> : <span className="faint">Free</span>}</td><td className="r">{!e.userId && <button className="btn ghost xs icon" aria-label={'Remove ' + e.publicIp} onClick={() => rm(e)}><Icon n="trash" size={14} /></button>}</td></tr>)}</tbody></table></div>}
    </section>
  );
}
