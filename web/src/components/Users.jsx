import { useEffect, useState } from 'react';
import { get, post, del } from '../lib/api.js';
import { Loading, Notice, useToast } from './ui.jsx';

const LABEL = { pending: 'Waiting for approval', disabled: 'Disabled' };
const PILL = { pending: 'sim', disabled: 'down' };
const ago = (t) => { if (!t) return 'never signed in'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
function State({ u }) {
  if (u.status !== 'active') return <span className={'pill ' + PILL[u.status]}>{LABEL[u.status]}</span>;
  return <span className={'pill ' + (u.online ? 'live' : 'sim')} title={'Last seen ' + ago(u.lastSeen)}><span className="dot" />{u.online ? 'Online' : 'Offline'}</span>;
}

// Admin-only list of accounts: approve new sign-ups, disable or remove people.
export default function Users() {
  const toast = useToast(); const [list, setList] = useState(null); const [busy, setBusy] = useState('');
  const load = () => get('/auth/users').then((r) => setList(r.users)).catch((e) => toast(e.message));
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const act = (u, what) => async () => {
    if (what === 'remove' && !window.confirm('Remove ' + u.username + '? Their sign-in is deleted.')) return;
    setBusy(u.id + what);
    try { if (what === 'remove') await del('/auth/users/' + u.id); else await post('/auth/users/' + u.id + '/' + what); await load(); toast(what === 'approve' ? u.username + ' approved' : what === 'disable' ? u.username + ' disabled' : u.username + ' removed'); }
    catch (e) { toast(e.message); } finally { setBusy(''); }
  };
  if (!list) return <Loading />;
  const pending = list.filter((u) => u.status === 'pending').length;
  return (
    <section className="panel"><div className="head"><h3>Users and approvals</h3>{pending > 0 && <span className="pill sim"><span className="dot" />{pending} waiting</span>}</div>
      <p className="help mb">New sign-ups cannot log in until you approve them here. Approve only people you know.</p>
      {pending > 0 && <div className="mb"><Notice kind="warn">{pending} {pending === 1 ? 'person is' : 'people are'} waiting for approval.</Notice></div>}
      <div className="tablewrap" style={{ overflowX: 'auto' }}><table className="t"><thead><tr><th>Username</th><th>Role</th><th>Status</th><th>Static IP</th><th>Joined</th><th /></tr></thead>
        <tbody>{list.map((u) => <tr key={u.id}><td><b>{u.username}</b></td><td>{u.role}</td><td><State u={u} /></td><td>{u.publicIp ? <code>{u.publicIp}</code> : <span className="faint">{u.role === 'admin' ? 'Server IP' : '-'}</span>}</td><td>{u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-IN') : '-'}</td>
          <td className="r">{u.role === 'admin' ? <span className="muted">you</span> : <span className="row gap-s" style={{ justifyContent: 'flex-end' }}>
            {u.status !== 'active' && <button className="btn sm" disabled={!!busy} onClick={act(u, 'approve')}>{u.status === 'pending' ? 'Approve' : 'Enable'}</button>}
            {u.status === 'active' && <button className="btn ghost sm" disabled={!!busy} onClick={act(u, 'disable')}>Disable</button>}
            <button className="btn ghost sm" disabled={!!busy} onClick={act(u, 'remove')}>{u.status === 'pending' ? 'Reject' : 'Remove'}</button></span>}</td></tr>)}</tbody></table></div>
    </section>
  );
}
