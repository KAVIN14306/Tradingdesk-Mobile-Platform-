import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { readDoc, saveDoc, jwtSecret, uid } from '../lib/store.js';
import * as IPP from '../lib/ippool.js';

export const authRouter = express.Router();
const users = () => readDoc('users', { users: [] });
const attempts = new Map();
// Who is online: every signed-in request refreshes this. A user counts as online for 2 minutes after their last request.
const seen = new Map(); const ONLINE_MS = 2 * 60 * 1000;
export const lastSeenOf = (id) => seen.get(id) || null;

function throttle(req, res, next) {
  const key = req.ip, now = Date.now();
  const a = (attempts.get(key) || []).filter((t) => now - t < 60_000);
  if (a.length >= 10) return res.status(429).json({ error: 'Too many attempts. Wait a minute and try again.' });
  a.push(now); attempts.set(key, a); next();
}
const publicUser = (u) => ({ id: u.id, username: u.username, role: u.role });
// New sign-ups wait for the admin to approve them. Set REQUIRE_APPROVAL=false to turn this off.
const approvalRequired = () => process.env.REQUIRE_APPROVAL !== 'false';
const statusOf = (u) => u.status || 'active'; // accounts created before approval existed are active
const blockedMessage = (u) => (statusOf(u) === 'pending' ? 'Your account is waiting for admin approval. You can sign in once the admin approves it.' : statusOf(u) === 'disabled' ? 'This account has been disabled by the admin.' : '');
const sign = (u) => jwt.sign({ sub: u.id, name: u.username, role: u.role }, jwtSecret, { expiresIn: '7d' });
const validName = (s) => typeof s === 'string' && /^[a-zA-Z0-9_.-]{3,32}$/.test(s);

authRouter.get('/status', (req, res) => {
  const d = users();
  res.json({ hasUsers: d.users.length > 0, signupOpen: d.users.length === 0 || process.env.ALLOW_SIGNUP !== 'false', approvalRequired: d.users.length > 0 && approvalRequired() });
});

// The sign-up screen keeps this secret token and asks whether the admin has approved the account yet (no usernames are exposed).
authRouter.get('/approval/:token', (req, res) => {
  const u = users().users.find((x) => x.approvalToken && x.approvalToken === req.params.token);
  res.json({ state: !u ? 'unknown' : statusOf(u), username: u?.username });
});

authRouter.post('/register', throttle, async (req, res) => {
  const { username, password } = req.body || {};
  const d = users();
  if (d.users.length > 0 && process.env.ALLOW_SIGNUP === 'false') return res.status(403).json({ error: 'Sign-up is closed on this server.' });
  if (!validName(username)) return res.status(400).json({ error: 'Username must be 3-32 characters: letters, numbers, dot, dash or underscore.' });
  if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if (d.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) return res.status(409).json({ error: 'That username is taken.' });
  const first = d.users.length === 0;
  const u = { id: uid('u_'), username, hash: await bcrypt.hash(password, 10), role: first ? 'admin' : 'user', approvalToken: uid('ap_') + uid(), status: first || !approvalRequired() ? 'active' : 'pending', createdAt: Date.now() };
  d.users.push(u); saveDoc('users', true);
  if (u.status === 'pending') return res.json({ pending: true, approvalToken: u.approvalToken, message: 'Account created. The admin must approve it before you can sign in.' });
  res.json({ token: sign(u), user: publicUser(u) });
});

authRouter.post('/login', throttle, async (req, res) => {
  const { username, password } = req.body || {};
  const u = users().users.find((x) => x.username.toLowerCase() === String(username || '').toLowerCase());
  const ok = u && (await bcrypt.compare(String(password || ''), u.hash));
  if (!ok) return res.status(401).json({ error: 'Wrong username or password.' });
  if (blockedMessage(u)) return res.status(403).json({ error: blockedMessage(u) });
  seen.set(u.id, Date.now());
  res.json({ token: sign(u), user: publicUser(u) });
});

authRouter.post('/change-password', requireAuth, async (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  const u = users().users.find((x) => x.id === req.user.id);
  if (!u || !(await bcrypt.compare(String(oldPassword || ''), u.hash))) return res.status(401).json({ error: 'Current password is wrong.' });
  if (typeof newPassword !== 'string' || newPassword.length < 8) return res.status(400).json({ error: 'New password must be at least 8 characters.' });
  u.hash = await bcrypt.hash(newPassword, 10); saveDoc('users', true);
  res.json({ ok: true });
});

export function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : req.query.token;
  try {
    const p = jwt.verify(String(token || ''), jwtSecret);
    const me = users().users.find((u) => u.id === p.sub);
    if (!me || blockedMessage(me)) throw new Error('gone');
    req.user = { id: p.sub, username: p.name, role: p.role };
    seen.set(p.sub, Date.now());
    next();
  } catch { res.status(401).json({ error: 'Please sign in again.' }); }
}
export const requireAdmin = (req, res, next) => (req.user?.role === 'admin' ? next() : res.status(403).json({ error: 'Only the admin can do this.' }));

// ---- admin: approve, disable or remove users ----
const adminUser = (u) => { const t = seen.get(u.id) || null, ip = u.role === 'admin' ? null : IPP.ipOf(u.id); return { id: u.id, username: u.username, role: u.role, status: statusOf(u), createdAt: u.createdAt, online: !!t && Date.now() - t < ONLINE_MS, lastSeen: t, publicIp: ip?.publicIp || null }; };
const findTarget = (req, res) => {
  const u = users().users.find((x) => x.id === req.params.id);
  if (!u) { res.status(404).json({ error: 'User not found.' }); return null; }
  if (u.role === 'admin') { res.status(400).json({ error: 'The admin account cannot be changed here.' }); return null; }
  return u;
};
authRouter.get('/users', requireAuth, requireAdmin, (req, res) => res.json({ users: users().users.map(adminUser) }));
authRouter.post('/users/:id/approve', requireAuth, requireAdmin, (req, res) => { const u = findTarget(req, res); if (!u) return; u.status = 'active'; saveDoc('users', true); IPP.assign(u.id); res.json({ user: adminUser(u) }); });
authRouter.post('/users/:id/disable', requireAuth, requireAdmin, (req, res) => { const u = findTarget(req, res); if (!u) return; u.status = 'disabled'; saveDoc('users', true); res.json({ user: adminUser(u) }); });
authRouter.delete('/users/:id', requireAuth, requireAdmin, async (req, res) => { const u = findTarget(req, res); if (!u) return; const d = users(); d.users = d.users.filter((x) => x.id !== u.id); saveDoc('users', true); IPP.release(u.id); seen.delete(u.id); (await import('../data/brokers.js')).forgetUser(u.id); res.json({ ok: true }); });

authRouter.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

// per-user document helper
export function userDoc(userId) {
  return readDoc('user_' + userId, () => ({ strategies: [], runs: [], watchlist: ['NSE:99926000', 'NSE:99926009', 'BSE:99919000', 'NSEIX:GIFTNIFTY'], folders: ['Default'], paper: null, forward: [], pineScripts: [] }));
}
export const saveUserDoc = (userId, immediate = false) => saveDoc('user_' + userId, immediate);

// Used by the real-trading switch: confirms the signed-in user's password again before real orders are enabled.
export async function verifyPassword(userId, password) {
  const u = users().users.find((x) => x.id === userId);
  return !!u && (await bcrypt.compare(String(password || ''), u.hash));
}
