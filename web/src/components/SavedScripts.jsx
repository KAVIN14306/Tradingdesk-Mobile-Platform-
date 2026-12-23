import { useState } from 'react';
import { removeScript, saveScript, useScripts } from '../lib/scripts.js';
import Icon from './Icon.jsx';
import { Check, Field, Notice, Sheet, Spinner, useToast } from './ui.jsx';

const when = (t) => { try { return new Date(t).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }); } catch { return ''; } };

// "Save" button for the script editor. build() returns the fields to store: { src, inputs?, style?, vis?, cfg? }.
export function SaveScriptButton({ kind, current, defaultName, build, onSaved, disabled }) {
  const toast = useToast(), [open, setOpen] = useState(false), [name, setName] = useState(''), [copy, setCopy] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { const it = await saveScript({ ...build(), kind, name: name.trim() || defaultName || 'Untitled', id: current?.id && !copy ? current.id : undefined }); toast(`Saved "${it.name}"`); onSaved?.(it); setOpen(false); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (<>
    <button className="btn sm ghost" disabled={disabled} onClick={() => { setName(current?.name || defaultName || ''); setCopy(false); setErr(''); setOpen(true); }} title={current ? `Save changes to "${current.name}"` : 'Save this script to use it again later'}><Icon n="save" size={14} />Save</button>
    {open && <Sheet title={kind === 'strategy' ? 'Save strategy' : 'Save indicator'} onClose={() => setOpen(false)} foot={<><button className="btn ghost" onClick={() => setOpen(false)}>Cancel</button><button className="btn" onClick={go} disabled={busy || !name.trim()}>{busy ? <Spinner /> : null}{current && !copy ? 'Save changes' : 'Save'}</button></>}>
      <div className="col gap-l">
        <Field label="Name"><input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && go()} placeholder={defaultName || 'My script'} /></Field>
        {current && <Check checked={copy} onChange={setCopy}>Save as a new copy (keep "{current.name}" as it is)</Check>}
        <div className="help">{kind === 'strategy' ? 'Saved strategies are listed on this page and in the Indicators menu of the Charts page.' : 'Saved indicators appear in the Indicators menu of the Charts page (My scripts) and can be added with one click.'}</div>
        {err && <Notice kind="bad">{err}</Notice>}
      </div>
    </Sheet>}
  </>);
}

// List of saved scripts of one kind: click to open, trash to delete.
export function SavedList({ kind, onOpen, activeId, empty }) {
  const { list } = useScripts(), toast = useToast(), [busy, setBusy] = useState('');
  const items = (list || []).filter((s) => s.kind === kind);
  const rm = async (s) => { if (!window.confirm(`Delete "${s.name}"?`)) return; setBusy(s.id); try { await removeScript(s.id); toast('Deleted'); } catch (e) { toast(e.message); } setBusy(''); };
  if (!list) return <div className="skeleton" style={{ height: 40 }} />;
  if (!items.length) return <div className="help">{empty || 'Nothing saved yet. Use Save above.'}</div>;
  return <div className="saved-list">{items.map((s) => (
    <div key={s.id} className={'saved-row' + (s.id === activeId ? ' on' : '')}>
      <button className="saved-open" onClick={() => onOpen(s)} title="Open"><b>{s.name}</b><span className="faint">{when(s.updatedAt)}</span></button>
      <button className="tv-ib sm" onClick={() => rm(s)} disabled={busy === s.id} aria-label={`Delete ${s.name}`} title="Delete"><Icon n="trash" size={14} /></button>
    </div>))}</div>;
}
