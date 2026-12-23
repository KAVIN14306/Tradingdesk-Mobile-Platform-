// TradingDesk mark: a deep-navy tile with three rising candles (one small red, two green) — the logo you picked.
// Colours are fixed (not theme variables) so it looks the same everywhere. `word` adds the "TradingDesk" wordmark.
export default function Logo({ size = 40, word = false }) {
  const mark = (
    <svg width={size} height={size} viewBox="0 0 40 40" role="img" aria-label="TradingDesk" style={{ display: 'block', flex: 'none' }}>
      <defs><linearGradient id="tdl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1b3a78" /><stop offset="1" stopColor="#0c1a3d" /></linearGradient></defs>
      <rect width="40" height="40" rx="10" fill="url(#tdl)" />
      <rect x=".6" y=".6" width="38.8" height="38.8" rx="9.4" fill="none" stroke="#fff" strokeOpacity=".14" />
      <g strokeLinecap="round">
        <path d="M10.5 18.5v10" stroke="#ff8a96" strokeWidth="1.8" /><rect x="8.2" y="21" width="4.6" height="5.4" rx="1.1" fill="#ff8a96" />
        <path d="M20 14v14" stroke="#34e0b0" strokeWidth="1.8" /><rect x="17.7" y="17" width="4.6" height="8" rx="1.1" fill="#34e0b0" />
        <path d="M29.5 8v17" stroke="#34e0b0" strokeWidth="1.8" /><rect x="27.2" y="11" width="4.6" height="11" rx="1.1" fill="#34e0b0" />
      </g>
    </svg>
  );
  if (!word) return mark;
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>{mark}<b style={{ fontFamily: 'var(--display)', fontSize: size * 0.52, letterSpacing: '-0.01em', fontWeight: 700 }}>Trading<span style={{ color: '#2fd0a2' }}>Desk</span></b></span>;
}
