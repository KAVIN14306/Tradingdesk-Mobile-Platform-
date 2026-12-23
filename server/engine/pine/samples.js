// One-click example strategies shown in the TradingView import page.
// Written to paste cleanly into TradingView (no blank lines inside blocks, one statement per line).

export const PINE_SAMPLES = [
  {
    id: 'ema-cross-rsi',
    name: 'EMA Cross + RSI filter',
    description: 'Long when the fast EMA crosses above the slow EMA with RSI confirming, short on the reverse. Optional ATR stop and target.',
    code: `//@version=6
strategy("EMA Cross + RSI Filter", overlay=true, default_qty_type=strategy.fixed, default_qty_value=1, initial_capital=100000, commission_type=strategy.commission.percent, commission_value=0.02)
fastLen = input.int(9, "Fast EMA", minval=1)
slowLen = input.int(21, "Slow EMA", minval=2)
rsiLen = input.int(14, "RSI length", minval=2)
rsiLongMin = input.int(50, "RSI above for long", minval=1, maxval=99)
rsiShortMax = input.int(50, "RSI below for short", minval=1, maxval=99)
atrLen = input.int(14, "ATR length", minval=1)
slMult = input.float(1.5, "ATR stop multiple", step=0.1)
tpMult = input.float(3.0, "ATR target multiple", step=0.1)
useStops = input.bool(true, "Use ATR stop and target")
fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
rsiVal = ta.rsi(close, rsiLen)
atrVal = ta.atr(atrLen)
longSig = ta.crossover(fast, slow) and rsiVal > rsiLongMin
shortSig = ta.crossunder(fast, slow) and rsiVal < rsiShortMax
if longSig
    strategy.entry("Long", strategy.long)
if shortSig
    strategy.entry("Short", strategy.short)
if useStops and strategy.position_size > 0
    strategy.exit("Long Exit", "Long", stop=strategy.position_avg_price - atrVal * slMult, limit=strategy.position_avg_price + atrVal * tpMult)
if useStops and strategy.position_size < 0
    strategy.exit("Short Exit", "Short", stop=strategy.position_avg_price + atrVal * slMult, limit=strategy.position_avg_price - atrVal * tpMult)
plot(fast, "Fast EMA", color.teal)
plot(slow, "Slow EMA", color.orange)
`,
  },
  {
    id: 'supertrend-vwap',
    name: 'Supertrend + VWAP intraday',
    description: 'Intraday: trade with the Supertrend direction when price is on the right side of VWAP, flat by 15:15.',
    code: `//@version=6
strategy("Supertrend + VWAP Intraday", overlay=true, default_qty_type=strategy.fixed, default_qty_value=1, initial_capital=100000)
factor = input.float(2.0, "Supertrend factor", step=0.1)
atrPeriod = input.int(10, "Supertrend ATR length", minval=1)
startMin = input.int(560, "Entries start (minutes from midnight)", minval=0, maxval=1439)
endMin = input.int(910, "Entries stop (minutes from midnight)", minval=0, maxval=1439)
sqMin = input.int(915, "Square off at (minutes from midnight)", minval=0, maxval=1439)
[stLine, stDir] = ta.supertrend(factor, atrPeriod)
vw = ta.vwap(hlc3)
minuteOfDay = hour * 60 + minute
inWindow = minuteOfDay >= startMin and minuteOfDay < endMin
longCond = stDir < 0 and close > vw and inWindow
shortCond = stDir > 0 and close < vw and inWindow
if longCond and strategy.position_size <= 0
    strategy.entry("Long", strategy.long)
if shortCond and strategy.position_size >= 0
    strategy.entry("Short", strategy.short)
if minuteOfDay >= sqMin
    strategy.close_all("Square off")
plot(stLine, "Supertrend", stDir < 0 ? color.green : color.red, 2)
plot(vw, "VWAP", color.blue)
`,
  },
];

// One-click example indicators for the TradingView indicator page.
export const PINE_INDICATOR_SAMPLES = [
  {
    id: 'ema-bands',
    name: 'EMA ribbon + cross markers',
    description: 'Two EMAs on the price chart with a marker where the fast one crosses the slow one.',
    code: `//@version=6
indicator("EMA ribbon", overlay=true)
fastLen = input.int(9, "Fast EMA", minval=1)
slowLen = input.int(21, "Slow EMA", minval=2)
fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
plot(fast, "Fast", color=color.new(color.teal, 0), linewidth=2)
plot(slow, "Slow", color=color.new(color.orange, 0), linewidth=2)
plotshape(ta.crossover(fast, slow), "Cross up", shape.triangleup, location.belowbar, color.green, size=size.small)
plotshape(ta.crossunder(fast, slow), "Cross down", shape.triangledown, location.abovebar, color.red, size=size.small)
`,
  },
  {
    id: 'rsi-pane',
    name: 'RSI with levels',
    description: 'RSI in its own pane with overbought and oversold lines.',
    code: `//@version=6
indicator("RSI", overlay=false)
len = input.int(14, "Length", minval=2)
ob = input.int(70, "Overbought")
os = input.int(30, "Oversold")
r = ta.rsi(close, len)
plot(r, "RSI", color=color.new(color.purple, 0), linewidth=2)
plot(ob, "Overbought", color=color.new(color.red, 40))
plot(os, "Oversold", color=color.new(color.green, 40))
`,
  },
];
