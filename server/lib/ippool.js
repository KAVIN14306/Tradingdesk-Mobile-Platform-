// Pool of static IPs. Every entry pairs a private IP configured on the server with the reserved public IP attached to it
// (Oracle Cloud: secondary private IP + reserved public IP). Each approved non-admin user gets one entry for their broker calls.
import { readDoc, saveDoc, uid } from './store.js';
import { isIPv4 } from './net.js';

const doc = () => readDoc('ippool', { pool: [] });
export const listPool = () => doc().pool.map((e) => ({ ...e }));
export const ipOf = (userId) => doc().pool.find((e) => e.userId === userId) || null;

export function addEntries(text) {
  const d = doc(), out = { added: 0, skipped: [] };
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim(); if (!line || line.startsWith('#')) continue;
    const [priv, pub] = line.split(/[\s,;]+/);
    if (!isIPv4(priv) || !isIPv4(pub)) { out.skipped.push(`${line} (needs "private-ip public-ip")`); continue; }
    if (d.pool.some((e) => e.privateIp === priv || e.publicIp === pub)) { out.skipped.push(`${line} (already in the pool)`); continue; }
    d.pool.push({ id: uid('ip_'), privateIp: priv, publicIp: pub, userId: null, assignedAt: null }); out.added++;
  }
  saveDoc('ippool', true); return out;
}
export function removeEntry(id) {
  const d = doc(), e = d.pool.find((x) => x.id === id);
  if (!e) throw new Error('That IP is not in the pool.');
  if (e.userId) throw new Error('This IP is in use. Remove or reassign the user first.');
  d.pool = d.pool.filter((x) => x.id !== id); saveDoc('ippool', true);
}
// Gives the user their IP (keeps the one they already have). Returns null when the pool has no free entry.
export function assign(userId) {
  const d = doc(), mine = d.pool.find((e) => e.userId === userId); if (mine) return mine;
  const free = d.pool.find((e) => !e.userId); if (!free) return null;
  free.userId = userId; free.assignedAt = Date.now(); saveDoc('ippool', true); return free;
}
export function release(userId) { const d = doc(); let n = 0; for (const e of d.pool) if (e.userId === userId) { e.userId = null; e.assignedAt = null; n++; } if (n) saveDoc('ippool', true); return n; }
