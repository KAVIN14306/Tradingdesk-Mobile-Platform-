import { useEffect, useState } from 'react';
import { get } from './api.js';
let cache = null, pending = null;
export function loadCatalog() { if (cache) return Promise.resolve(cache); return (pending ||= get('/market/catalog').then((c) => (cache = c))); }
export function useCatalog() { const [c, set] = useState(cache); useEffect(() => { if (!cache) loadCatalog().then(set).catch(() => {}); }, []); return c; }
export const INTERVAL_LABEL = { 1: '1 minute', 3: '3 minutes', 5: '5 minutes', 10: '10 minutes', 15: '15 minutes', 30: '30 minutes', 60: '1 hour', 120: '2 hours', 240: '4 hours', 1440: '1 day' };
export const COLORS = ['#e8890c', '#2f6bff', '#8a4fff', '#0b9a68', '#d1403a', '#00a3b8', '#c2185b', '#6d7f12'];
