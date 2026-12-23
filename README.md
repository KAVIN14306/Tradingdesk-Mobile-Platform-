# TradingDesk

Options research and practice desk for Indian markets: live option chain with OI and Greeks, payoff charts, an indicator-based strategy builder, backtesting, forward testing, paper trading, and a TradingView (Pine Script) importer. It works out of the box on a built-in simulated market, and switches to real data with your Angel One SmartAPI credentials.

## Run it

Needs Node 20 or newer.

```
npm install
npm run build        # installs and builds the web app
npm start            # http://localhost:8080
```

Open the page and create an account. **The first account becomes the admin**; only the admin can change the data source. Set `ALLOW_SIGNUP=false` afterwards to close registration.

Development: `npm run dev` (server) and `npm --prefix web run dev` (UI on :5173, proxied to :8080). Tests: `npm test`.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | 8080 | HTTP port |
| `DATA_DIR` | ./data | Where users, runs and settings are stored |
| `SECRET_KEY` | generated in `data/.secret` | Encrypts your broker credentials (AES-256-GCM) |
| `ALLOW_SIGNUP` | true | Set `false` to stop new sign-ups |
| `REQUIRE_APPROVAL` | true | New sign-ups stay pending until the admin approves them (Settings > Users and approvals). Set `false` to let new accounts in at once |

Back up `DATA_DIR`, including `.secret`, or the saved credentials are lost.

## Going live with Angel One

1. Create a SmartAPI app at smartapi.angelone.in and note the API key.
2. In your Angel One profile, enable TOTP and copy the secret key.
3. In TradingDesk open Settings, enter API key, client code, PIN and TOTP secret, press **Save and test**, then switch the data source to **Angel One (live)**.
4. SmartAPI may require the server's public IP to be whitelisted in the app settings. A small cloud VM with a static IP works well.

The app then loads the full instrument master (NSE, BSE, F&O, MCX, currency), real candles for backtests, and a live websocket feed.

## Deploying

Any small VM works (for example the Oracle Cloud free tier). Run `npm start` under systemd or pm2, put nginx or Caddy in front for HTTPS, and keep `DATA_DIR` on persistent disk. Forward tests keep running on the server while your browser is closed.

## What to know

- **Option prices in backtests are modelled** (Black-Scholes on the underlying's candles, IV from India VIX by default), because real expired-option history is not available from SmartAPI. Treat option results as estimates.
- **The Angel One client was written to the SmartAPI documentation but could not be tested without real credentials.** Try it during market hours and report anything odd.
- GIFT Nifty is not on the Angel feed. In live mode it is fetched from TradingView's public scanner (unofficial, may stop working or lag); if that fails it shows as unavailable. It is simulated in demo mode.
- **Paper by default, real on request.** Everything starts in PAPER mode (virtual money). The PAPER / REAL switch at the top can send real orders to Angel One: admin only, needs your password and typing REAL, ends after 12 hours or on server restart, and every order is checked against a maximum order value (Settings). The real-order code is written from the SmartAPI documentation and has not been run against a live account: test with one lot first.
- Backtest candle sizes go up to 1 day. For 2h, 4h and 1D, orders are timed on 5 minute bars while indicators use the bigger candles and update when each closes.
- Angel One index candles carry no volume, so index charts borrow the near-month future's volume. GIFT Nifty and volume sources could not be tested live from here.
- Chart timeframes: 1m, 3m, 5m, 15m, 30m, 1h, 2h, 4h, 1D (2h and 4h are built from 1h candles from the 9:15 open). Scroll left to load older candles.
- The simulator's prices are synthetic and repeatable. They are for trying the app, not for judging a strategy.
- Margin for short options is an estimate. Holidays, expiry rules and lot sizes live in `server/config.js` and should be checked against NSE circulars; the instrument master overrides lot sizes when live.
- The Pine interpreter covers the common strategy subset (ta.*, strategy.*, inputs, request.security, arrays, user functions). Unsupported calls are listed on the results page instead of failing silently.
- Backtests and paper trading are not investment advice, and past results do not predict future ones.


## Version 2 changes
- New logo, graphite + violet colour scheme, coloured buttons (green go/buy, red sell/danger, blue save, violet brand).
- Index volume: Markets and chart now show a volume for Nifty, Bank Nifty, Sensex etc. (Settings > Index volume: sum of member stocks, TradingView style, or near-month future).
- Chart: TradingView-style toolbar, 35+ drawing tools (trend, fib, Gann, patterns, positions, shapes, text) with per-tool settings, handles, magnet, undo/redo, object tree, chart types, snapshot.
- Option chain: Vol 1-5, IV 1-5 and OI 1-5 badges, always-visible Volume and IV columns, fixed Strike/PCR header.
- Backtest and TradingView strategy: Save / Run bar fixed to the bottom of the window. Indicator chart gains 3m, 2h and 4h.

After unzipping run `npm run build` once (the web app must be rebuilt), then `npm start`.

## Version 3 notes
- New logo (navy tile, three candles) and wordmark; favicon updated.
- Settings → Appearance: accent presets (Violet, Ember, Teal, Indigo, Emerald, Rose, Ocean, Graphite), light and dark.
- Option chain restyled Dhan-style: ITM shading, soft Vol/OI/IV badges, thin volume/OI bars, O=H/O=L as small tags. Fixed a duplicate-React-key bug that made table rows grow with every refresh.
- Chart: live candle updates on every tick; indicator pane follows chart pan/zoom with a synced crosshair.
- Indicators: TradingView-style settings (Inputs / Style / Visibility), legend with eye / settings / delete / duplicate, Bollinger Basis MA type. Pine "Script inputs" restyled with Inputs / Style tabs.

## Version 4 notes
- REAL mode now uses a calm gold accent (pill, banner, side line) instead of danger red.
- Home: the bar's end values are the expected-range edges (spot ± ATM straddle); the old "Low/High" labels were only the scale edges and have been removed.
- Brand block centred in the side rail.
- Chart "All data" button and Pine "All (full Angel One history)": the server walks back through Angel One in its per-request chunks (cached on disk, so it is paid once). Index volume (sum of member stocks) is rebuilt in the background for the full range, then only the newest bars are refreshed.
- Indicators on the chart: each oscillator gets its own pane (resizable, synced time and crosshair), with a TradingView-style legend (eye / settings / delete / more) inside the pane. Settings dialog: Inputs / Style (colour swatch palette with opacity, plot type, thickness, line style) / Visibility, with Cancel / Ok.
- Pine indicators: the same dialog, grouped inputs, inline rows (checkbox + colour), colour inputs as swatches with the script's real default colour, tooltips.
- Settings page rebuilt as two columns without empty gaps.

## Version 5
- Side rail: Home→Saved scroll inside the rail; Settings and the theme toggle are pinned at the bottom and always reachable.
- Charts: one time axis (bottom pane only), TradingView-style draggable dividers (double-click resets), main chart fills the remaining height.
- Indicators refresh every 3 s so RSI etc. stay in step with the live candle; gaps in lines are no longer joined.
- SuperTrend: separate Uptrend (green) / Downtrend (red) colours in Style tab.

## Version 5.1
- SuperTrend now matches TradingView's dual look: green uptrend line below price, red downtrend line above, broken at each flip.
- Buy / Sell / Order at price / Options sit together as one group.
- The chart stack (price + volume + indicator panes + time axis) is sized to the visible screen, so RSI is visible without scrolling, also in full screen.

## Version 6
- Removed the blank band under the chart (the drawing toolbar no longer stretches the panel; it scrolls inside it).
- Full-screen chart now shows dialogs (Options, Indicators, Settings, order ticket).
- TradingView tab, Indicator (chart): Open file button added.
- Price scales of the main chart and indicator panes share one width, so plot areas line up.
- SuperTrend is drawn as one line that turns green/red with the trend and no longer joins across flips.

## Version 7
- RSI: upper/middle/lower bands (70/50/30) with band fill, RSI-based MA, and TradingView-style regular Bullish/Bearish divergence (lines + "Bull"/"Bear" labels), all editable in the indicator settings.
- Drawings now work (and stay visible) with any indicator pane present.
- Left drawing toolbar can be collapsed/opened with a small chevron tab.
- Fibonacci-type tools: Labels alignment (Left/Center/Right, Top/Middle/Bottom).
- Hide menu: Hide drawings, Hide indicators, Hide all, Show all; candles can be hidden; undo/redo now covers indicator add/remove/edit as well as drawings.
- TradingView tab: "Add to chart" opens the main Charts page and draws the Pine indicator there (settings via the gear, hide/remove like any indicator). "Preview here" keeps the old in-page preview.
- RSI overbought/oversold gradient fills (Style tab: Overbought / Oversold Gradient Fill).
- Pine graphic objects: label.*, line.*, box.* and table.* (new, set_*, delete, table.cell) run in the interpreter and are drawn on the main chart for indicators added from the TradingView tab.

## Version 8
- RSI divergence lines now run from the previous pivot to the signal pivot (the line colour was applied to the wrong end of the segment); Bull/Bear labels unchanged.
- Indicator settings: "Save as default" and "Reset settings" in the ••• menu (per indicator type; Pine scripts per script title). New indicators pick up the saved default.
- Fibonacci (and fib channel/extension) level labels and prices sit outside the drawing — Left/Right of the start/end, Center keeps them inside; vertical Top/Middle/Bottom.
- Hide: clicking the eye when anything is hidden shows everything again (also drawings hidden one by one); radio items toggle off on re-click.
- Indicator panes no longer show line-name tags on the price scale; "Labels on price scale" still controls the value tags (also for Pine indicators).
- Only one TradingView attribution logo (bottom-most pane) instead of one per pane.
- Option chain: Dhan colours — ITM calls cream, ITM puts lavender, plain ATM strike cell.

## Version 9
- Indicator settings: "Save as default" is applied whenever you add that indicator; "Reset settings" returns to the indicator's built-in values.
- Drawings: the hide button on a drawing's own bar toggles only that drawing (re-click shows it); the left panel's hide/show only controls hide-all / hide-indicators / hide-drawings.
- Option chain (Dhan style): spot price pill centred on the strike column, Manage Columns (tick + drag/arrows to reorder; Volume, Delta, Theta, IV, OI, Gamma, Vega), CE/PE tick boxes beside the LTP columns, coloured insight chips (O=H, O=L, High IV, High OI, High Vol).
- Pine engine: plot() now keeps style (line, linebr, stepline, histogram/columns, area, circles), linewidth, offset, per-bar colours and display; added hline(), fill() (between plots or hlines, per-bar colours), bgcolor(), barcolor(). Pine indicators render with those options in the main chart or their own pane.
- Strategy fix: pyramiding=0 no longer blocks all entries (TradingView treats it as one entry).
- New ta.* functions: kcw, range, mode, cog, max, min, pvt, nvi, pvi, iii, wad.
- (v10 adds matrix, user-defined types, methods and gradient fills.)

## Version 10
**Live prices (no polling)**
- Angel One websocket ticks are pushed to the browser the moment they arrive (server SSE hub, microbatched with setImmediate). The 500 ms / 200 ms / 15 s timers are gone; the chart, Home, watchlists, order tickets and the option chain (live LTP per strike) share one stream (`web/src/lib/liveFeed.js`) and repaint at most once per animation frame.
- REST is only a fallback for an instrument with no tick for 3 s; index volume and GIFT Nifty refresh in the background.

**Pine engine (all 30 reference scripts compile and run, no unsupported calls)**
- User-defined types, enums, methods and `obj.field :=`, typed arrays, comma statements, `switch` with negative cases, keyword-named params.
- Graphic handles (`box/line/label.get_*`, `set_*_point`, `.all`), `chart.point`, point-form `label/line/box.new`, `max_labels/lines/boxes_count` limits.
- Full `matrix.*`, more `array.*`, `ta.pivot_point_levels`, real `time(tf)`/`time_close(tf)`, gradient `fill()`, `color(na)` transparent.
- `plotshape` label styles are drawn as labels at the series value; markers in oscillator panes stay in their pane; Pine graphics render in separate panes too.
- Indicator preview uses the same pipeline as the main chart (boxes, labels, fills, bar colours).

**Style tab like TradingView**
- Per-plot checkbox, colour + line-thickness/style popover, plot-type menu (Line, Line with breaks, Step, Histogram, Columns, Area, Circles, Cross…) with Price line toggle.

Caveats: polyline/linefill are ignored; gradient and label sizes approximate TradingView; real Angel One streaming should be verified during market hours.

## Version 11
- **Real-time volume**: the volume bar of the forming candle now grows on every tick (the quote's cumulative volume is turned into a per-bar increase in the browser). For indices the server subscribes the member stocks on the same Angel One websocket and sums their volumes on every member tick, and records per-bar volume as it happens, so closed bars show exact volume at once instead of after a 30 s history rebuild.
- **Option chain Buildup (Dhan style)**: Buildup column on both sides (Long Buildup, Short Buildup, Short Covering, Long Unwinding from the price change and OI change), "Buildup" and "Per Lot" tick boxes above the chain, OI change % under each OI, Buildup also in Manage Columns.
- **Pine / Add to chart**: scripts now run on extra history before the visible window (at least 1000 bars; about 85 days for scripts that use request.security, time() or timeframe.change) so CPR, pivots, daily/weekly/monthly levels and EMA/RMA values have the history TradingView has. All 30 ChartScript-fixed files compile and run.
- Caveats: Buildup's OI change in live mode is measured from when the server first saw each contract today (Angel's quote has no previous-day OI). Real Angel One streaming could only be tested in demo mode.

## Version 12

- **Indicators (Pine engine):** top-level constants now resolve inside `input.*` (fixes CPR levels); `plotcandle`/`plotbar` and `ticker.heikinashi` (Heikin Ashi); `display.*` bitmask; `plot.style_linebr` breaks lines at gaps (Chandelier Exit, Darvas); index volume is filled for volume-based scripts (Pocket Pivot Volume); same-timeframe `request.security` no longer warns.
- **Speed:** Pine overlays rebuild independently of the candle feed, and the 15 s Pine refresh has an in-flight guard.
- **Panes:** a pane rebuild no longer resets the main chart's zoom.
- **GIFT Nifty:** live TradingView quote websocket push (`NSEIX:NIFTY1!`) with a 1 s-checked HTTP fallback; override the URL with `GIFT_WS_URL`.

## Version 13

- **Number boxes now have up / down arrows** (like TradingView): every numeric field (indicator lengths and levels, lots, strike gap, stop loss / target, trailing, costs, capital, Pine script inputs, drawing settings) can be changed with the arrows (hold to repeat) or the Up / Down keys. Shift = 10x, Alt = 0.1x. Min / max limits are respected and typing still works.

## Version 14

- **Builder leg price:** the auto-filled price is now a real, editable value (it was only a faint placeholder). Click it to type, or use the arrows / Up / Down keys (step 0.05) starting from the shown price. Changing the strike updates the price until you edit it yourself; clear the box to go back to the automatic price.
- Number boxes no longer turn an automatic value into a manual one just by clicking in and out.

## Version 15

- **Separate data and order brokers.** Market data stays on Angel One. Real orders can go to Angel One or Dhan: Settings > Order broker. Paper trading never touches a broker.
- **Dhan execution** (`server/data/dhan.js`): places, cancels and reads orders, positions and funds through the DhanHQ v2 trading API. An instrument is matched to Dhan by underlying, expiry, strike and CE/PE (or underlying and expiry for futures, symbol for shares). If no exact match exists, or the lot size differs, the order is refused and nothing is sent.
- Settings > Order broker: Dhan client id and access token (encrypted on the server, like the Angel One credentials). The Dhan instrument list is downloaded and cached for a day.
- The order ticket, banners and Paper page name the broker that will receive the order.
- Not verified against a live Dhan account. The field names come from the DhanHQ v2 documentation and the instrument-list layout is handled leniently, but test with 1 lot first. Dhan requires the server's static IP to be whitelisted for order APIs.

## Version 16

- **Dhan login, three ways** (Settings > Order broker):
  - **PIN + TOTP (automatic):** enter your Dhan PIN and TOTP secret once. TradingDesk makes a fresh 24-hour token whenever it is within 2 hours of expiry (checked every 15 minutes), and again if Dhan rejects a request. No daily paste.
  - **API key + secret:** save the key and secret, open the Dhan login, then paste the `tokenId` from the redirect link. Each day's login is a 2FA step, so this one needs doing daily.
  - **Paste token:** the old manual method; the token expires within 24 hours.
- Dhan access tokens are capped at 24 hours by Dhan. An API key lasts 12 months but does not remove the daily renewal.
- Renewal endpoints (`auth.dhan.co/app/generateAccessToken`, `generate-consent`, `consumeApp-consent`) follow community documentation and are tested against a mock only. Confirm on a real account with 1 lot first.

## Version 16

- **Dhan API key + secret login** (Settings > Order broker > Dhan, method "API key + secret"): save your app key and secret, click "1. Open Dhan login", log in on Dhan, then paste the tokenId from the redirect link (or the whole redirect address) into "2". The access token is stored encrypted and renewed by logging in again each day. Dhan requires a fresh login daily for this method.
- Login steps follow the DhanHQ v2 authentication docs: `POST auth.dhan.co/app/generate-consent?client_id=` (headers `app_id`, `app_secret`) returns `consentAppId`; the browser goes to `auth.dhan.co/login/consentApp-login?consentAppId=`; `POST auth.dhan.co/app/consumeApp-consent?tokenId=` returns `accessToken` and `expiryTime`.
- The consume step is now a POST as the docs specify (it was a GET).
- The token-rejected message for this method tells you to log in again instead of generating a token on web.dhan.co.

## Version 17 notes
- **Save scripts.** On the TradingView page, Save keeps a custom indicator or strategy under your account. Saved indicators show in Charts > Indicators > "My scripts" (one click adds to the chart, trash deletes); saved strategies open in the strategy tester.
- **Funds.** Required margin and Available balance show in the order ticket, the Builder ("At a glance") and the top bar. Buyer = premium; seller = estimated margin (the broker's final figure can differ). Real mode reads the broker's funds.
- **Chart theme.** Charts page and indicator preview have their own White/Dark switch, independent of the platform theme (default: follow it).
- **Indicator preview** shows one time axis at the bottom, like the Charts page.
- **Builder.** After you type a leg price by hand, changing strike, expiry or type re-prices the leg from the chain again.
- Pine: all 30 scripts in the ChartScript pack run without unsupported functions. request.security for other symbols still uses the chart symbol.
- v17.1: the Charts toolbar buttons (Indicators, cursor tool, chips) now follow the chart's White/Dark choice, so a dark platform with a white chart shows the same light buttons as the white platform.

## Version 18 notes (design pass)
A refined design layer over every page, with no change to layout structure, features or business logic (all in `web/src/styles.css`, last section).
- Design tokens: spacing, radius, elevation and motion variables; calmer light palette and deeper dark palette with better text contrast.
- Surfaces: cards with soft depth, tiles that lift on hover, consistent 14px card / 8px control radius.
- Controls: refined buttons (hover/press feedback), inputs with a soft focus ring, segmented controls, chips.
- Tables: quieter uppercase headers, clearer rows.
- Navigation: larger rail labels and a clear active pill; top ticker shows change as a coloured pill; mobile bottom bar is frosted.
- Loading and empty states: smoother skeleton shimmer, empty states with an icon badge; sheets and pages fade in (opacity only, so fixed bars are unaffected). Reduced-motion is respected.
- Mobile: larger tap targets, 16px inputs (no iOS zoom), and the Settings page no longer overflows the screen width.

## Version 19 notes (portfolio view)
- New **Portfolio** page (left menu, and "Combine in a portfolio" on Saved runs). Tick two or more saved backtests, optionally give each a weight (lot multiplier) and a total capital, and the combined result appears at once.
- Shows net P&L, max drawdown, Sharpe, win rate, profit factor, profitable days, best/worst day; one equity curve with each strategy overlaid and a drawdown strip (hover for values); each strategy's share of the profit; diversification (sum of individual drawdowns vs the combined drawdown); a correlation table of daily P&L; monthly heat map; all trades with CSV export.
- Portfolios can be saved, reopened and deleted from the same page. `/portfolio?runs=id1,id2` opens with those runs ticked.
- Built from the trades already saved in each backtest and the same statistics code, so no backtest is re-run. Works with both rule-based and TradingView strategy runs.
- API: `POST /api/portfolio/combine`, `GET/POST /api/portfolios`, `DELETE /api/portfolios/:id`.


## Admin approval for new sign-ups
- The first account is the admin and is active at once. Every later sign-up is **pending** and cannot sign in until the admin approves it.
- The admin sees all accounts in **Settings > Users and approvals** and can Approve, Reject, Disable, Enable or Remove them. A disabled account is signed out immediately.
- Accounts that existed before this feature stay active.

## Backtest additions: strike by % of underlying, ATR stop loss, Supertrend / Chandelier trailing stop
- **Strike: "Premium = % of underlying".** Target premium = the % you type x the underlying price (1% of Nifty 25,000 = 250). Every strike (ITM, ATM, OTM) is compared and the one whose premium is nearest is chosen. The % is editable on every leg.
- **Stop loss: "x ATR".** Stop = entry price of the underlying minus (plus for bearish legs) multiplier x ATR(period) on the chosen candle size. ATR is re-measured every candle, so the stop widens and tightens with volatility.
- **Indicator trailing stop** (needs the "Trailing stop loss" feature ticked): *Supertrend* follows the Supertrend line while it is on the protective side of price; *Chandelier Exit* = best price since entry minus multiplier x ATR. Both only move in your favour.
- ATR and trailing stops are evaluated on the underlying price and the leg is closed at the option's model price at that underlying level. They use completed candles only, so there is no look-ahead.

## What changed in v6

- **Pivot Points** now include the **Traditional** type (same formulas as TradingView), plus R4/R5/S4/S5 outputs.
- **Backtest page**: a **Saved runs** button next to "Open saved".
- **Copy and edit** (results page) and **Open in backtest form** (Saved runs) now open the strategy form with everything filled in.
- **Results page**: Quantman-style **DTE dropdown** (Select all, Expiry, 1 to 7 DTE), **View details** window, and a **day-wise P&L calendar** next to "By year and month".
- **Portfolio**: a trash button on every backtest row (deletes the saved backtest) and a **P&L by day, month and year** panel.
- **Momentum check on any rule condition**: "Also check momentum of the first value" with Rising/Falling and a number of candles you type (for example RSI above 75 and rising for the last 5 candles). Add one condition per indicator; with AND, the trade is taken only when all hold.

## What changed in v21
- Checked v20 against the three Quantman runs: exit type agrees on 72 of 78 legs (Test 2) and 37 of 39 (Test 3); legs with stop loss and time exits are counted the same. Test 1 is within 12%, Test 2 within 13%.
- The remaining gap is entry price level (real option prices against a VIX based model, about 2% low on average, up to 25% either way on single days). Base level raised 2% (0.93 to 0.95).
- View details now shows how long the 1-minute data took to load.

## What changed in v20
- Underlying box is the same height as the Strategy candle size box.
- Backtest P&L curve is drawn the Quantman way: one point per trading day from zero, a smooth line, green above and red below zero with a fading fill, and full-number y axis labels (-50,000).
- Premium model refit on Quantman's expiry-day exits: in the last minutes before expiry real options keep some time value (an OTM leg still trades at 1 to 2 rupees, ITM legs carry 5 to 30 extra). Implied vol is now about 5 to 6 times VIX at 15:15 on expiry day, and eases about 9% from open to close on other days (was 5%).
- Backtest loads the 1-minute index candles, 1-minute VIX and extras side by side, so the first run is faster.

## What changed in v19
- Backtest page: the length now sits in the label, "Backtest duration (4 months 1 day)", and both dates show in full, 14/Aug/2026 to 14/Dec/2026. The empty Selected box under Underlying is gone.
- Trailing stop loss now follows the price tick by tick inside each minute (open, high, low, close), so the stop moves before the next tick is tested, like Quantman.
- Minute checks now work up to about 5 years of range.

## What changed in v18
- Backtest dates are typed and shown as 14/Aug/2026 (calendar button still works), with the length beside them, for example (2 months), (1 week 3 days), (1 year 2 months). The same date box is used on the Codespace page and in Date rules.
- Stop loss, target and trailing are now replayed on 1-minute candles even when the strategy candle is 5 minutes (new "Stop loss and target check: Every minute" switch, on by default). Each minute is read as open :14, high :29, low :44, close :59, which is how Quantman's exit times land (for example 12:28:44). Entries are stamped :14 as well. Times with seconds show in the Transactions table and CSV.
- Runs longer than about 5 years fall back to strategy candles, with a note in View details.

## What changed in v17
- Transactions table and CSV now show a Cumulative P&L column beside Net P&L (running total, like Quantman).
- Backtest premium model: implied vol also eases about 5% from open to close, matching how Quantman's 15:15 exits compare to its entries.

## What changed in v16
- Backtest premiums (VIX mode) now follow the real term structure seen against Quantman: expiry-day options are priced about 1.9x India VIX, the day before about 1.25x, later days about 0.95x. This is the main reason short-straddle results were far from Quantman.
- Fixed: the expiry date just after the last tested day was treated as a holiday, so the last week used the wrong expiry (30NOV instead of 01DEC).

## What changed in v15

- TradingView page renamed **Codespace** and moved between Builder and Backtest. Stray "0" next to the DTE filter removed.
- **Charges:** Settings now has every charge: brokerage, STT on sells (0.15%), STT on exercise, exchange charge (0.03553%), SEBI fee, IPFT, stamp duty and GST. A button fills the latest standard NSE option rates. Backtests apply them all.
- **Dhan market data:** Market data can be Simulator, Angel One (live) or Dhan (live). Users can also use their own Dhan feed. Dhan prices are polled about once a second. Needs the Dhan Data APIs switched on. Written from the DhanHQ v2 docs, not tested against a real account.
- **Order broker follows market data:** Simulator means the order broker is Inactive and real orders are refused. Switching to Angel One or Dhan data turns on the matching order broker automatically. It can then be changed by hand, and Settings shows both, for example Market data Angel One connected and Order broker Dhan connected.

## What changed in v14

- Backtest page now shows Backtest capital, Slippage and Charges on the main page. They start from Settings and can be changed per run. The run, Results and View details all use the values shown on the page. Charge rates (brokerage, STT, fees) still come from Settings.
- Capital arrows move by 5,000 (minimum 10,000, no maximum).
- New switch "Limit trades to my capital". Off (default): lots are traded as set and capital never blocks a trade. On: a trade is skipped when the money it needs is more than capital plus profit so far.
- Open saved opens the strategy in one click, including its dates. Removed a stray 0 on the Results page.

## What changed in v13

- Entry (and exit) conditions now offer the Quantman "Add Signal" values: **Spot price (equity LTP)**, **Future price (future LTP)**, **Open interest**, **Date**, **Fixed date** and **Days to expiry** (weekly or monthly), next to the existing Indicator, Price, Number, Time and Weekday.
- Open interest history exists only for futures that are still listed by Angel One, so older dates have no value and an open-interest condition is false there. Future price falls back to spot plus cost of carry where the real contract is gone. The Results page notes say which was used.

## What changed in v12

- **Stop loss / target rounding like Quantman.** Levels are rounded to the 0.05 tick toward the entry price (sell stop 148.785 becomes 148.75, buy stop 103.845 becomes 103.85, buy target 86.175 becomes 86.15). Found by comparing 110 fills in Quantman trade statements.
- Transactions CSV now has leg entry time, leg exit time and leg exit reason, so it can be compared line by line with a Quantman trade statement.
- Chart: the header no longer shows the previous instrument's candles under the new instrument's name and price. While an index's volume history is still being built the legend says so, with a percentage.

## What changed in v11

- **Index volume for every index, TradingView style.** Previously only Nifty 50, Bank Nifty, Sensex and Fin Nifty had a volume; every other index showed 0. Index volume is now the sum of the traded volume of its member stocks, for 28 more indices: Next 50, Midcap 50 / 100 / Select, Smallcap 100, Nifty 100 / 200 / 500, all the sector indices (IT, Auto, Pharma, FMCG, Metal, Realty, Energy, Infra, Media, PSU Bank, Private Bank, MNC, PSE, Services, Consumption, Commodities, CPSE) and Dividend Opportunities 50, Quality 30, GrowSect 15. Member lists come from the NSE index files (Dec 2026); rebalances twice a year, so refresh `server/data/constituents.js` now and then.
- All indices share one stock-volume cache, so a stock that sits in many indices is fetched once. Nifty 200 and 500 use the REST route (not the websocket) and have no chart-volume history.
- Calculated indices with no traded volume (HangSeng BeES-NAV, Div Point, PR / TR indices, Value 20, Liquid 15 indices) show "-" instead of 0.

## What changed in v10

- **Own market data feed for every user.** In Settings > Market data a user chooses "Admin's shared feed" or "My own Angel One feed". With their own feed, their Angel One login supplies their live prices over their own websocket, their candles, option chain, paper-trading fills, forward tests and algos, all independent of the admin's Simulator / Live switch and feed. Other users and the admin are not affected. The admin keeps the shared feed and the Simulator.
- The own feed is built on a per-user context (`asUser` in `server/data/market.js`), so every price call made for that user goes to their own Angel One client. Candle history is cached on disk and shared, because history is the same for everyone.
- Angel One allows only a few simultaneous websocket logins per account; the user's own feed uses one.

## What changed in v9

- The Dhan token section (PIN + TOTP, API key + secret, paste token) is now always shown in a user's Order broker panel, the same as the admin's, even while Angel One is selected.

## What changed in v8

- **Stop loss, target and trailing stop now work on the premium or on the underlying.** Stop loss: % of premium, premium points, ₹ amount, ATR on premium, % of underlying, underlying points, ATR on underlying. Target: % of premium, premium points, ₹ amount, % of underlying move, underlying points. Trailing stop: % / points of premium, or % / points of the underlying (for example Nifty up 50 points, stop up 30 points). An underlying trailing stop needs an underlying stop loss; the backtest tells you if it is missing.
- Underlying stops and targets are checked on every candle at the underlying price and the option is priced at that level. If a stop and a target fall in the same candle, the stop is taken first.
- Select boxes and unit buttons on the leg editor now show their full text (wider boxes that wrap on small screens).
- New users get the same Market data panel as the admin: Angel One SmartAPI credentials, Save, test and go live, and Refresh instrument list. Their login is their own and leaves from their own static IP. The live price feed itself stays one shared feed run by the admin; only the admin switches Simulator / Live. Instrument refresh is limited to once every 5 minutes for users.

## What changed in v7

- **Case tabs**: Add case fills the lowest free number (Case 1 comes back in front of Case 2) and keeps the tabs in order. Deleting a case selects its neighbour.
- **Trailing stop loss in points**: pick `%` or `Points` on each leg. Points are option premium points: every X points of profit, the stop moves Y points closer to profit.
- **Approval message**: after sign-up the login page shows "Waiting for the admin" and turns into "Admin approved your account. You can sign in now" by itself.
- **Every user has their own broker**: Settings shows Market data (shared Angel One feed, set by the admin) and Order broker (each user saves their own Angel One or Dhan login). Orders leave the server from the user's own static IP.
- **Static IP pool (admin)**: Settings, "Static IP pool". One line per IP: `private-ip public-ip`. Approved users get the next free IP automatically; removing a user returns it to the pool. Users see their public IP in Settings, with Copy and "Check it works".
- **Users and approvals** now shows Online / Offline and each user's IP.
- Setting up the extra IPs on the server: see `scripts/setup-secondary-ips.sh` and the guide in the chat.
