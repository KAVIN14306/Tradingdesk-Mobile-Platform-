import express from 'express';
import compression from 'compression';
import fs from 'node:fs';
import path from 'node:path';
import { PORT, ROOT } from './config.js';
import { authRouter } from './routes/auth.js';
import { api } from './routes/api.js';
import * as M from './data/market.js';
import * as Forward from './engine/forward.js';
import * as Algo from './engine/algo.js';
import * as Paper from './engine/paper.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(compression({ filter: (req, res) => (req.path.startsWith('/api/market/stream') ? false : compression.filter(req, res)) }));
app.use(express.json({ limit: '4mb' }));
app.use((req, res, next) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' }); next(); });
app.use('/api/auth', authRouter);
app.use('/api', api);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

const dist = path.join(ROOT, 'web', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', setHeaders: (res, p) => { if (p.endsWith('index.html')) res.set('Cache-Control', 'no-cache'); } }));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
} else app.get('/', (req, res) => res.type('text').send('API is running. Build the web app with: npm run build'));

app.use((err, req, res, next) => { if (process.env.DEBUG) console.error(err); res.status(err.status || 500).json({ error: err.status ? err.message : 'Unexpected server error.' }); });

M.applySettings();
Forward.restoreAll(); Forward.startLoop(); Algo.restoreAll(); Algo.startLoop(); Paper.startLoop();
app.listen(PORT, () => console.log(`TradingDesk is running on http://localhost:${PORT}`));
if (['angel', 'dhan'].includes(M.settings().mode)) {
  const lm = M.settings().mode;
  M.activateLive(lm).then(() => console.log(`${lm === 'dhan' ? 'Dhan' : 'Angel One'} connected, instrument master loaded.`)).catch((e) => { console.error('Live data login failed, falling back to demo data:', e.message); M.settings().mode = 'demo'; M.saveSettings(); M.activateDemo(); });
}
