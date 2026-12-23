# TradingDesk Backend Deployment Guide

This guide documents how to run and deploy the preserved **TradingDesk** Node.js backend (`server/`) that powers the native Android client and web app.

> **Important:** The backend must run on an external Node.js server over HTTPS. Never embed broker API credentials or static-IP secrets in the Android app.

## 1. Runtime Requirements

- **Node.js** `>= 20` (tested on `v22.24.0`)
- **Single-process deployment** (active Forward tests, Algo state, Real trading sessions, OI change baselines, and cumulative volume recorders are held in memory)
- **Persistent disk volume** mounted at `DATA_DIR` (defaults to `./data`)
- **HTTPS reverse proxy** (Nginx or Caddy) with buffering **disabled** for Server-Sent Events (`/api/market/stream`)

## 2. Install & Run

```bash
# Install backend dependencies
npm ci

# Run baseline test suites (Pine interpreter + backend API/engine checks)
npm test

# Start the server
npm start
```

Optional (if also building the preserved web frontend):

```bash
npm run build
```

## 3. Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | HTTP listen port |
| `DATA_DIR` | `./data` | Persistent storage for JSON docs, candle cache, instrument masters, and `.secret` |
| `SECRET_KEY` | Auto-generated `DATA_DIR/.secret` (`0600`) | Master secret used for **AES-256-GCM** broker credential encryption and JWT signing (SHA-256 derived) |
| `ALLOW_SIGNUP` | Enabled | Set `false` / `0` (per `server/routes/auth.js`) to disable new account registrations |
| `REQUIRE_APPROVAL` | Enabled | Requires admin approval for users registering after the first admin account |
| `ANGEL_MASTER_URL` | Angel One OpenAPI JSON URL | Optional override for Angel One instrument master download |
| `GIFT_WS_URL` | TradingView WebSocket URL | Optional override for GIFT Nifty feed |
| `DEBUG` | Unset | Enable verbose backend error logging |

> **Backup warning:** Back up `DATA_DIR/.secret` (or store a stable `SECRET_KEY` in your server secret manager). Losing it renders encrypted Angel One / DhanHQ credentials in `brokers.json` unreadable and invalidates active JWTs.

## 4. Reverse Proxy Configuration (HTTPS + SSE)

For `/api/market/stream`, disable proxy buffering and extend read timeouts so SSE ticks stay live:

### Nginx example

```nginx
location /api/market/stream {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 3600s;
}

location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}
```

> **Android SSE note:** Native Android clients should authenticate `/api/market/stream` using the `Authorization: Bearer <jwt>` header (supported by `server/routes/auth.js`) rather than `?token=<jwt>` query strings.

## 5. Multi-User Static IP Pool

Indian brokers require static IP whitelisting for API access. Use `scripts/setup-secondary-ips.sh` on Oracle Cloud (or configure secondary private/public IP pairs in **Admin → Static IP Pool**) so per-user broker calls bind via `undici` `Agent({ localAddress })`.

## 6. Live Broker Status & Safety Caveats

- **Default mode:** Simulator (`demo`) data and **Paper trading** (₹10,00,000 virtual capital).
- **Untested live integrations:** `server/data/angel.js` (Angel One SmartAPI), `server/data/dhan.js` (DhanHQ v2 data + orders), and `server/data/gift.js` (unofficial TradingView WebSocket) have **not** been tested against live broker accounts in this environment. Test thoroughly with minimal orders before enabling production trading.
- **Real mode gate:** Requires server-side live data, password re-entry, typed `REAL` confirmation, and stays within `realMaxOrderValue` (default ₹5,00,000). Real sessions are memory-only (12-hour TTL, reset on server restart).
- **Bug fixes applied in Phase 0:**
  - `server/engine/algo.js`: Resolves `OPT`/`FUT`/`SPOT` instrument IDs via `server/data/instruments.js` when `leg.contract.id` is absent; writes audit timestamps in epoch **seconds** (`Math.floor(M.now())`) to match `ForwardTest` and UI formatting; prevents duplicate exit orders and avoids wiping unrelated account positions in `stop()`.
  - `server/routes/api.js`: `/trade/required` uses `I.get(it.instId)` instead of `I.byId.get(it.instId)` so dynamically created demo option contracts resolve accurately.
