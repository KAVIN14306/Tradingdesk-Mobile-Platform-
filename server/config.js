// Central configuration. Everything market-structure related lives here so it can be
// corrected in one place when NSE/BSE change lot sizes or expiry days.
// Lot sizes below follow the Jan-2026 revision; when the Angel One instrument master is
// loaded (live mode) the real lot size from the master always wins.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
export const PORT = Number(process.env.PORT || 8080);
export const IST_OFFSET_SEC = 19800;
export const RISK_FREE = 0.065;
export const DIV_YIELD = 0.012;

// key -> underlying definition. token/exch are the Angel One SmartAPI identifiers.
export const INDICES = {
  NIFTY: { key: 'NIFTY', name: 'Nifty 50', exch: 'NSE', token: '99926000', optExch: 'NFO', optName: 'NIFTY', lot: 65, step: 50, base: 25400, vol: 0.0085 },
  BANKNIFTY: { key: 'BANKNIFTY', name: 'Bank Nifty', exch: 'NSE', token: '99926009', optExch: 'NFO', optName: 'BANKNIFTY', lot: 30, step: 100, base: 57200, vol: 0.011 },
  SENSEX: { key: 'SENSEX', name: 'Sensex', exch: 'BSE', token: '99919000', optExch: 'BFO', optName: 'SENSEX', lot: 20, step: 100, base: 83500, vol: 0.0083 },
  FINNIFTY: { key: 'FINNIFTY', name: 'Fin Nifty', exch: 'NSE', token: '99926037', optExch: 'NFO', optName: 'FINNIFTY', lot: 60, step: 50, base: 27000, vol: 0.0095 },
  MIDCPNIFTY: { key: 'MIDCPNIFTY', name: 'Midcap Nifty', exch: 'NSE', token: '99926074', optExch: 'NFO', optName: 'MIDCPNIFTY', lot: 120, step: 25, base: 13200, vol: 0.011 },
  INDIAVIX: { key: 'INDIAVIX', name: 'India VIX', exch: 'NSE', token: '99926017', base: 14, vol: 0.04, noOptions: true },
  // GIFT Nifty trades on NSE IX and is not part of the Angel One SmartAPI feed. In live mode the
  // app looks for it in the instrument master (exchange NSEIX) and shows "unavailable" if absent.
  GIFTNIFTY: { key: 'GIFTNIFTY', name: 'GIFT Nifty', exch: 'NSEIX', token: '', base: 25450, vol: 0.0085, noOptions: true, special: 'gift' },
};

// Expiry rules by effective date. Each rule: { from: 'YYYY-MM-DD', kind: 'weekly'|'monthly', dow: 0..6 (0=Sun) }.
// Later rules override earlier ones. Monthly = last <dow> of the month.
export const EXPIRY_RULES = {
  NIFTY: [
    { from: '2000-01-01', kind: 'weekly', dow: 4 },
    { from: '2025-09-01', kind: 'weekly', dow: 2 },
  ],
  BANKNIFTY: [
    { from: '2000-01-01', kind: 'weekly', dow: 3 },
    { from: '2024-11-20', kind: 'monthly', dow: 4 },
    { from: '2025-09-01', kind: 'monthly', dow: 2 },
  ],
  FINNIFTY: [
    { from: '2000-01-01', kind: 'weekly', dow: 2 },
    { from: '2024-11-20', kind: 'monthly', dow: 4 },
    { from: '2025-09-01', kind: 'monthly', dow: 2 },
  ],
  MIDCPNIFTY: [
    { from: '2000-01-01', kind: 'weekly', dow: 1 },
    { from: '2024-11-20', kind: 'monthly', dow: 4 },
    { from: '2025-09-01', kind: 'monthly', dow: 2 },
  ],
  SENSEX: [
    { from: '2000-01-01', kind: 'weekly', dow: 5 },
    { from: '2025-01-01', kind: 'weekly', dow: 2 },
    { from: '2025-09-01', kind: 'weekly', dow: 4 },
  ],
  // stock derivatives: monthly, last Thursday until Aug 2025, last Tuesday after
  STOCK: [
    { from: '2000-01-01', kind: 'monthly', dow: 4 },
    { from: '2025-09-01', kind: 'monthly', dow: 2 },
  ],
};

// Exchange holidays (YYYY-MM-DD). Used only to shift expiries and skip days in the demo feed.
// Edit freely; when real candles are available the backtester also derives trading days from data.
export const HOLIDAYS = [
  '2025-02-26', '2025-03-14', '2025-03-31', '2025-04-10', '2025-04-14', '2025-04-18', '2025-05-01',
  '2025-08-15', '2025-08-27', '2025-10-02', '2025-10-21', '2025-10-22', '2025-11-05', '2025-12-25',
  '2026-01-26', '2026-03-03', '2026-03-26', '2026-03-31', '2026-04-03', '2026-04-14', '2026-05-01',
  '2026-05-28', '2026-06-26', '2026-09-14', '2026-10-02', '2026-10-20', '2026-11-10', '2026-11-24', '2026-12-25',
];

// Strike step for stock options, by approximate price.
export function stockStep(price) {
  if (price < 100) return 2.5;
  if (price < 250) return 5;
  if (price < 500) return 10;
  if (price < 1000) return 20;
  if (price < 2500) return 50;
  if (price < 5000) return 100;
  return 200;
}

export const DEFAULT_COSTS = {
  enabled: true,
  brokeragePerOrder: 20,
  sttSellPct: 0.15, // % of premium on the sell side (options). 0.1 until 31 Mar 2026, 0.15 from 1 Apr 2026
  sttExercisePct: 0.15, // % of intrinsic value when a bought option is exercised (held to expiry in the money)
  exchangePct: 0.03553, // NSE transaction charge, % of premium turnover (buy and sell)
  sebiPerCrore: 10, // SEBI turnover fee, rupees per crore (buy and sell)
  ipftPerCrore: 50, // NSE investor protection fund charge on options premium, rupees per crore (buy and sell)
  stampBuyPct: 0.003, // stamp duty, buy side only
  gstPct: 18, // on brokerage + exchange charge + SEBI fee
};

export const INTERVALS = { 1: 'ONE_MINUTE', 3: 'THREE_MINUTE', 5: 'FIVE_MINUTE', 10: 'TEN_MINUTE', 15: 'FIFTEEN_MINUTE', 30: 'THIRTY_MINUTE', 60: 'ONE_HOUR', 1440: 'ONE_DAY' };
