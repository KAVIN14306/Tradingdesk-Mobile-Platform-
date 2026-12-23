// Tiny JSON document store with atomic writes. Good for a single-owner app; swap for a DB if you need more.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from '../config.js';

fs.mkdirSync(path.join(DATA_DIR, 'runs'), { recursive: true });
const cache = new Map();
const timers = new Map();

function fileFor(name) { return path.join(DATA_DIR, name.replace(/[^a-zA-Z0-9_.-]/g, '_') + '.json'); }

export function readDoc(name, fallback) {
  if (cache.has(name)) return cache.get(name);
  let v;
  try { v = JSON.parse(fs.readFileSync(fileFor(name), 'utf8')); } catch { v = typeof fallback === 'function' ? fallback() : structuredClone(fallback); }
  cache.set(name, v);
  return v;
}
export function saveDoc(name, immediate = false) {
  const write = () => {
    timers.delete(name);
    const f = fileFor(name), tmp = f + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(cache.get(name)));
    fs.renameSync(tmp, f);
  };
  if (immediate) return write();
  if (!timers.has(name)) timers.set(name, setTimeout(write, 300));
}
export function flushAll() { for (const [n, t] of timers) { clearTimeout(t); timers.delete(n); const f = fileFor(n); fs.writeFileSync(f, JSON.stringify(cache.get(n))); } }
process.on('exit', flushAll);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { flushAll(); process.exit(0); });

// Large per-run results are stored in their own file
export function writeRun(id, obj) { fs.writeFileSync(path.join(DATA_DIR, 'runs', String(id).replace(/[^a-zA-Z0-9_-]/g, '') + '.json'), JSON.stringify(obj)); }
export function readRun(id) { try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'runs', id.replace(/[^a-zA-Z0-9_-]/g, '') + '.json'), 'utf8')); } catch { return null; } }
export function deleteRun(id) { try { fs.unlinkSync(path.join(DATA_DIR, 'runs', id.replace(/[^a-zA-Z0-9_-]/g, '') + '.json')); } catch { /* already gone */ } }

// ---- secrets: one 32-byte key persisted to disk (or SECRET_KEY env) ----
function loadKey() {
  if (process.env.SECRET_KEY) return crypto.createHash('sha256').update(process.env.SECRET_KEY).digest();
  const f = path.join(DATA_DIR, '.secret');
  try { return Buffer.from(fs.readFileSync(f, 'utf8'), 'hex'); } catch { /* first run */ }
  const k = crypto.randomBytes(32);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(f, k.toString('hex'), { mode: 0o600 });
  return k;
}
const KEY = loadKey();
export const jwtSecret = crypto.createHash('sha256').update(Buffer.concat([KEY, Buffer.from('jwt')])).digest('hex');
export function encrypt(text) {
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
export function decrypt(b64) {
  const b = Buffer.from(b64, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
export const uid = (p = '') => p + crypto.randomBytes(6).toString('hex');
