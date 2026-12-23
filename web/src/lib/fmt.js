const nf = (dp) => new Intl.NumberFormat('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp });
const cache = {};
export const num = (n, dp = 2) => (n == null || !Number.isFinite(n) ? '-' : (cache[dp] ||= nf(dp)).format(n));
export const inr = (n, dp = 0) => (n == null || !Number.isFinite(n) ? '-' : (n < 0 ? '-' : '') + '₹' + (cache[dp] ||= nf(dp)).format(Math.abs(n)));
export const signedInr = (n, dp = 0) => (n == null || !Number.isFinite(n) ? '-' : (n > 0 ? '+' : n < 0 ? '-' : '') + '₹' + (cache[dp] ||= nf(dp)).format(Math.abs(n)));
export const signed = (n, dp = 2) => (n == null || !Number.isFinite(n) ? '-' : (n > 0 ? '+' : n < 0 ? '-' : '') + (cache[dp] ||= nf(dp)).format(Math.abs(n)));
export const pct = (n, dp = 2) => (n == null || !Number.isFinite(n) ? '-' : (n > 0 ? '+' : '') + n.toFixed(dp) + '%');
export const compact = (n) => { if (n == null || !Number.isFinite(n)) return '-'; const a = Math.abs(n), s = n < 0 ? '-' : ''; if (a >= 1e7) return s + (a / 1e7).toFixed(2) + ' Cr'; if (a >= 1e5) return s + (a / 1e5).toFixed(2) + ' L'; if (a >= 1e3) return s + (a / 1e3).toFixed(1) + 'K'; return s + a.toFixed(0); };
export const tone = (n) => (n > 0 ? 'up' : n < 0 ? 'down' : '');
const IST = 'Asia/Kolkata';
const f1 = new Intl.DateTimeFormat('en-IN', { timeZone: IST, day: '2-digit', month: 'short', year: 'numeric' });
const f2 = new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false });
const f2s = new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const f3 = new Intl.DateTimeFormat('en-IN', { timeZone: IST, day: '2-digit', month: 'short' });
export const fmtDate = (ts) => (ts ? f1.format(new Date(ts * 1000)) : '-');
export const fmtShortDate = (ts) => (ts ? f3.format(new Date(ts * 1000)) : '-');
export const fmtTime = (ts) => (ts ? f2.format(new Date(ts * 1000)) : '-');
export const fmtDT = (ts) => (ts ? `${f1.format(new Date(ts * 1000))} ${(Math.floor(ts) % 60 ? f2s : f2).format(new Date(ts * 1000))}` : '-');
export const isoDate = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export const fmtExpiry = (s) => { if (!s) return '-'; const d = new Date(s + 'T00:00:00Z'); return d.toLocaleDateString('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short', year: '2-digit' }); };
export const dow = (s) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-IN', { timeZone: 'UTC', weekday: 'short' });
export function downloadCsv(name, rows) {
  const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const blob = new Blob([rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---- dates typed and shown as 14/Aug/2026 (stored as 2026-08-14) ----
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const isoToDmy = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? `${m[3]}/${MON[Number(m[2]) - 1]}/${m[1]}` : ''; };
export function dmyToIso(t) {
  const m = /^\s*(\d{1,2})[/\-. ]([A-Za-z]{3,9}|\d{1,2})[/\-. ](\d{4})\s*$/.exec(t || ''); if (!m) return null;
  let mo = Number(m[2]); if (Number.isNaN(mo)) { mo = MON.findIndex((x) => x.toLowerCase() === m[2].slice(0, 3).toLowerCase()) + 1; } if (!mo || mo > 12) return null;
  const d = Number(m[1]), y = Number(m[3]), dt = new Date(Date.UTC(y, mo - 1, d)); if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
// "2 months", "1 week 3 days", "1 year 2 months": both the first and the last day count
export function durationText(from, to) {
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(from || ''), b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(to || ''); if (!a || !b) return '';
  const s = Date.UTC(+a[1], +a[2] - 1, +a[3]), e = Date.UTC(+b[1], +b[2] - 1, +b[3]) + 86400000; if (e <= s) return '';
  const days = Math.round((e - s) / 86400000); const pl = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  if (days < 7) return pl(days, 'day');
  let months = (+b[1] - +a[1]) * 12 + (+b[2] - +a[2]); const eEnd = new Date(e); // end is exclusive
  months = (eEnd.getUTCFullYear() - +a[1]) * 12 + (eEnd.getUTCMonth() - (+a[2] - 1)); let anchor = new Date(Date.UTC(+a[1], +a[2] - 1 + months, +a[3]));
  if (anchor.getTime() > e) { months -= 1; anchor = new Date(Date.UTC(+a[1], +a[2] - 1 + months, +a[3])); }
  if (months < 1) { const w = Math.floor(days / 7), r = days % 7; return pl(w, 'week') + (r ? ' ' + pl(r, 'day') : ''); }
  const y = Math.floor(months / 12), mo = months % 12, rest = Math.round((e - anchor.getTime()) / 86400000);
  return [y && pl(y, 'year'), mo && pl(mo, 'month'), rest && pl(rest, 'day')].filter(Boolean).join(' ');
}
