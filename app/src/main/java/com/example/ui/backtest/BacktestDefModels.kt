package com.example.ui.backtest

import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import kotlin.math.abs

private fun shortId(): String = UUID.randomUUID().toString().replace("-", "").take(6)

private fun isoTodayPlusMonths(months: Int): String {
    val tz = TimeZone.getTimeZone("Asia/Kolkata")
    val cal = Calendar.getInstance(tz).apply { add(Calendar.MONTH, months) }
    val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = tz }
    return sdf.format(cal.time)
}

fun todayIstIso(): String = isoTodayPlusMonths(0)

fun durationText(fromIso: String, toIso: String): String {
    return runCatching {
        val sdf = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
        val f = sdf.parse(fromIso)?.time ?: return@runCatching ""
        val t = sdf.parse(toIso)?.time ?: return@runCatching ""
        val days = ((t - f) / 86_400_000L).toInt()
        if (days < 0) ""
        else if (days < 31) "${days}d"
        else if (days < 365) "${days / 30}m ${days % 30}d"
        else "${days / 365}y ${(days % 365) / 30}m"
    }.getOrDefault("")
}

// --- Option Catalogs matching web/src/pages/Backtest.jsx & RuleBuilder.jsx ---

val RuleOps = linkedMapOf(
    "gt" to "is above",
    "lt" to "is below",
    "gte" to "is at or above",
    "lte" to "is at or below",
    "eq" to "equals",
    "neq" to "is not",
    "crosses_above" to "crosses above",
    "crosses_below" to "crosses below",
)

val StrikeTypes = listOf(
    "ATM" to "ATM",
    "ITM" to "ITM by steps",
    "OTM" to "OTM by steps",
    "PCT_OTM" to "% out of the money",
    "PCT_SPOT_PREMIUM" to "Premium = % of underlying",
    "PREMIUM_NEAREST" to "Premium closest to",
    "PREMIUM_GTE" to "Premium at least",
    "PREMIUM_LTE" to "Premium at most",
    "DELTA" to "Delta closest to",
    "FIXED" to "Fixed strike",
)

val SlUnits = listOf(
    "PCT" to "% of premium",
    "PTS" to "Premium points",
    "RS" to "₹ amount",
    "ATRP" to "ATR on premium (x ATR)",
    "UPCT" to "% of underlying",
    "UPTS" to "Underlying points",
    "ATR" to "ATR on underlying (x ATR)",
)

val TpUnits = listOf(
    "PCT" to "% of premium",
    "PTS" to "Premium points",
    "RS" to "₹ amount",
    "UPCT" to "% of underlying",
    "UPTS" to "Underlying points",
)

val TrailUnits = listOf(
    "PCT" to "% of premium",
    "PTS" to "Premium points",
    "UPCT" to "% of underlying",
    "UPTS" to "Underlying points",
)

val OperandTypes = listOf(
    "indicator" to "Indicator",
    "price" to "Price",
    "number" to "Number",
    "clock" to "Time of day",
    "time" to "Clock time",
    "weekday" to "Day of week",
    "equity" to "Spot price",
    "future" to "Future price",
    "volume" to "Volume",
    "oi" to "Open interest",
    "date" to "Date",
    "dateval" to "Fixed date",
    "dte" to "Days to expiry",
)

val PriceFields = listOf("close", "open", "high", "low", "volume", "hl2", "hlc3", "ohlc4")
val BacktestIntervals = listOf(1, 3, 5, 10, 15, 30, 60, 120, 240, 1440)

fun intervalLabel(minutes: Int): String = when (minutes) {
    1 -> "1 min"
    3 -> "3 min"
    5 -> "5 min"
    10 -> "10 min"
    15 -> "15 min"
    30 -> "30 min"
    60 -> "1 hour"
    120 -> "2 hours"
    240 -> "4 hours"
    1440 -> "1 day"
    else -> "$minutes min"
}

// --- Core Strategy Definition Data Classes ---

data class StrikeSelector(
    val type: String = "ATM",
    val steps: Int = 1,
    val value: String = "100",
)

data class LegSl(
    val type: String = "PCT",
    val value: String = "",
    val period: Int = 14,
    val tf: Int = 5,
)

data class LegTp(
    val type: String = "PCT",
    val value: String = "",
)

data class LegTrail(
    val unit: String = "PCT",
    val trigger: String = "",
    val step: String = "",
)

data class TrailIndicator(
    val type: String = "", // "", "SUPERTREND", "CHANDELIER"
    val period: Int = 10,
    val mult: Double = 3.0,
    val tf: Int = 5,
)

data class LegReentry(
    val on: String = "NONE", // "NONE", "SL", "TP", "ANY"
    val count: Int = 1,
)

data class StrategyLeg(
    val id: String = shortId(),
    val action: String = "BUY", // "BUY" or "SELL"
    val segment: String = "OPTION", // "OPTION", "FUTURE", "SPOT"
    val optType: String = "CE", // "CE" or "PE"
    val expiry: String = "CURRENT_WEEK",
    val strike: StrikeSelector = StrikeSelector(),
    val lots: Int = 1,
    val sl: LegSl = LegSl(),
    val tp: LegTp = LegTp(),
    val trail: LegTrail = LegTrail(),
    val trailInd: TrailIndicator? = null,
    val reentry: LegReentry = LegReentry(),
)

data class BacktestIndicator(
    val id: String = "ind_${shortId()}",
    val type: String,
    val name: String,
    val interval: Int = 5,
    val params: Map<String, String> = emptyMap(),
)

data class Operand(
    val type: String = "price",
    val id: String? = null,
    val output: String = "value",
    val field: String = "close",
    val value: String = "0",
    val expiry: String = "WEEK",
    val ago: Int = 0,
    val mult: Double = 1.0,
    val add: Double = 0.0,
)

data class MomentumTrend(
    val dir: String = "UP", // "UP" or "DOWN"
    val bars: Int = 3,
)

sealed class RuleNode {
    data class Condition(
        val id: String = shortId(),
        val left: Operand = Operand(type = "price", field = "close"),
        val op: String = "gt",
        val right: Operand = Operand(type = "number", value = "0"),
        val trend: MomentumTrend? = null,
    ) : RuleNode()

    data class Group(
        val id: String = shortId(),
        val logic: String = "AND", // "AND" or "OR"
        val conditions: List<RuleNode> = emptyList(),
    ) : RuleNode()
}

data class StrategyCase(
    val name: String = "Case 1",
    val entry: RuleNode.Group = RuleNode.Group(logic = "AND"),
    val exit: RuleNode.Group = RuleNode.Group(logic = "AND"),
    val legs: List<StrategyLeg> = listOf(StrategyLeg(action = "BUY")),
    val moveSlToCost: Boolean = false,
)

data class StrategyFeatures(
    val trailingSL: Boolean = false,
    val reEntry: Boolean = false,
    val reExecute: Boolean = false,
)

data class TargetLevel(
    val unit: String = "PCT",
    val value: String = "",
)

data class TradeWindow(
    val type: String = "INTRADAY", // "INTRADAY" or "POSITIONAL"
    val from: String = "09:20",
    val to: String = "15:14",
    val maxTransactionsPerDay: Int = 1,
    val exitDaysBeforeExpiry: Int = 0,
)

data class IvSettings(
    val mode: String = "VIX", // "VIX", "REALIZED", "FIXED"
    val value: Double = 14.0,
    val skew: Double = 0.8,
)

data class StrategyDef(
    val underlying: String = "NIFTY",
    val interval: Int = 5,
    val fromDate: String = isoTodayPlusMonths(-4),
    val toDate: String = isoTodayPlusMonths(0),
    val indicators: List<BacktestIndicator> = emptyList(),
    val cases: List<StrategyCase> = listOf(StrategyCase()),
    val features: StrategyFeatures = StrategyFeatures(),
    val reExecuteCount: Int = 1,
    val txnSl: TargetLevel = TargetLevel(),
    val txnTp: TargetLevel = TargetLevel(),
    val dailySl: String = "",
    val dailyTp: String = "",
    val trade: TradeWindow = TradeWindow(),
    val iv: IvSettings = IvSettings(),
    val capital: Double = 500_000.0,
    val slippagePct: Double = 0.0,
    val capitalLimit: Boolean = false,
    val minuteChecks: Boolean = true,
    val costsEnabled: Boolean = true,
)

// --- Templates matching web/src/lib/defaults.js ---

data class LegTemplate(
    val id: String,
    val name: String,
    val note: String,
    val build: () -> List<StrategyLeg>,
)

private fun optLeg(action: String, optType: String, type: String, steps: Int = 0): StrategyLeg =
    StrategyLeg(
        id = shortId(),
        action = action,
        segment = "OPTION",
        optType = optType,
        strike = StrikeSelector(type = type, steps = if (steps == 0) 1 else steps),
    )

val BacktestLegTemplates = listOf(
    LegTemplate("buy_ce", "Buy call", "Bullish") { listOf(optLeg("BUY", "CE", "ATM")) },
    LegTemplate("buy_pe", "Buy put", "Bearish") { listOf(optLeg("BUY", "PE", "ATM")) },
    LegTemplate("short_straddle", "Short straddle", "Sideways, sells premium") { listOf(optLeg("SELL", "CE", "ATM"), optLeg("SELL", "PE", "ATM")) },
    LegTemplate("long_straddle", "Long straddle", "Big move either way") { listOf(optLeg("BUY", "CE", "ATM"), optLeg("BUY", "PE", "ATM")) },
    LegTemplate("short_strangle", "Short strangle", "Sideways, wider range") { listOf(optLeg("SELL", "CE", "OTM", 2), optLeg("SELL", "PE", "OTM", 2)) },
    LegTemplate("long_strangle", "Long strangle", "Big move, cheaper") { listOf(optLeg("BUY", "CE", "OTM", 2), optLeg("BUY", "PE", "OTM", 2)) },
    LegTemplate("iron_condor", "Iron condor", "Sideways, defined risk") {
        listOf(optLeg("SELL", "CE", "OTM", 2), optLeg("SELL", "PE", "OTM", 2), optLeg("BUY", "CE", "OTM", 4), optLeg("BUY", "PE", "OTM", 4))
    },
    LegTemplate("iron_fly", "Iron butterfly", "Pinned near spot") {
        listOf(optLeg("SELL", "CE", "ATM"), optLeg("SELL", "PE", "ATM"), optLeg("BUY", "CE", "OTM", 2), optLeg("BUY", "PE", "OTM", 2))
    },
    LegTemplate("bull_call", "Bull call spread", "Mildly bullish") { listOf(optLeg("BUY", "CE", "ATM"), optLeg("SELL", "CE", "OTM", 2)) },
    LegTemplate("bear_put", "Bear put spread", "Mildly bearish") { listOf(optLeg("BUY", "PE", "ATM"), optLeg("SELL", "PE", "OTM", 2)) },
    LegTemplate("bull_put", "Bull put spread", "Credit, bullish") { listOf(optLeg("SELL", "PE", "ATM"), optLeg("BUY", "PE", "OTM", 2)) },
    LegTemplate("bear_call", "Bear call spread", "Credit, bearish") { listOf(optLeg("SELL", "CE", "ATM"), optLeg("BUY", "CE", "OTM", 2)) },
)

// --- Human-readable Rule Description ---

fun describeOperand(o: Operand, inds: List<BacktestIndicator>): String {
    fun mod(base: String): String {
        val sb = StringBuilder(base)
        if (abs(o.mult - 1.0) > 1e-9) sb.append(" x ").append(trimNum(o.mult))
        if (abs(o.add) > 1e-9) sb.append(if (o.add > 0) " + " else " - ").append(trimNum(abs(o.add)))
        if (o.ago > 0) sb.append(" (${o.ago} bars ago)")
        return sb.toString()
    }
    return when (o.type) {
        "number" -> o.value
        "price" -> mod(o.field)
        "indicator" -> {
            val ind = inds.firstOrNull { it.id == o.id }
            val outSuffix = if (o.output.isNotBlank() && o.output != "value") " ${o.output}" else ""
            mod((ind?.name ?: "?") + outSuffix)
        }
        "clock" -> "time now"
        "time" -> o.value
        "weekday" -> "weekday"
        "equity" -> mod("spot")
        "future" -> mod("future")
        "volume" -> mod("volume")
        "oi" -> mod("OI")
        "date" -> "date"
        "dateval" -> o.value
        "dte" -> "DTE (${o.expiry.lowercase()})"
        else -> o.type
    }
}

fun describeRuleGroup(g: RuleNode.Group, inds: List<BacktestIndicator>): String {
    if (g.conditions.isEmpty()) return ""
    val joiner = if (g.logic == "OR") " or " else " and "
    return g.conditions.joinToString(joiner) { node ->
        when (node) {
            is RuleNode.Group -> "(${describeRuleGroup(node, inds)})"
            is RuleNode.Condition -> {
                val base = "${describeOperand(node.left, inds)} ${RuleOps[node.op] ?: node.op} ${describeOperand(node.right, inds)}"
                val tr = node.trend?.let { " [${it.dir.lowercase()} ${it.bars}b]" }.orEmpty()
                base + tr
            }
        }
    }
}

fun addCaseTo(cases: List<StrategyCase>): Pair<List<StrategyCase>, Int> {
    val re = Regex("^Case (\\d+)$")
    val used = cases.mapNotNull { re.find(it.name)?.groupValues?.get(1)?.toIntOrNull() }.toSet()
    var n = 1
    while (n in used) n++
    val fresh = StrategyCase(name = "Case $n")
    val at = cases.indexOfFirst {
        val num = re.find(it.name)?.groupValues?.get(1)?.toIntOrNull()
        num != null && num > n
    }
    return if (at < 0) (cases + fresh) to cases.size
    else (cases.take(at) + fresh + cases.drop(at)) to at
}

private fun trimNum(v: Double): String {
    val r = v.toLong()
    return if (abs(v - r.toDouble()) < 1e-9) r.toString() else v.toString()
}

// --- JSON Serialization (cleanDef / hydrateDef equivalent) ---

fun StrategyDef.toCleanJson(): JSONObject {
    val root = JSONObject()
    root.put("underlying", underlying)
    root.put("interval", interval)
    root.put("range", JSONObject().put("from", fromDate).put("to", toDate))
    root.put("indicators", JSONArray().apply {
        indicators.forEach { ind ->
            put(JSONObject().apply {
                put("id", ind.id)
                put("type", ind.type)
                put("name", ind.name)
                put("interval", ind.interval)
                put("params", JSONObject().apply {
                    ind.params.forEach { (k, raw) ->
                        val asNum = raw.toDoubleOrNull()
                        when {
                            raw.equals("true", true) -> put(k, true)
                            raw.equals("false", true) -> put(k, false)
                            asNum != null -> if (raw.contains('.')) put(k, asNum) else put(k, asNum.toLong())
                            else -> put(k, raw)
                        }
                    }
                })
            })
        }
    })
    root.put("cases", JSONArray().apply {
        cases.forEach { kase ->
            put(JSONObject().apply {
                put("name", kase.name)
                put("entry", kase.entry.toJson())
                put("exit", kase.exit.toJson())
                put("moveSlToCost", kase.moveSlToCost)
                put("legs", JSONArray().apply {
                    kase.legs.forEach { put(it.toCleanJson()) }
                })
            })
        }
    })
    root.put("features", JSONObject().apply {
        put("trailingSL", features.trailingSL)
        put("reEntry", features.reEntry)
        put("reExecute", features.reExecute)
    })
    root.put("reExecute", JSONObject().put("count", reExecuteCount.coerceIn(1, 10)))
    root.put("targets", JSONObject().apply {
        put("txn", JSONObject().apply {
            txnSl.value.toDoubleOrNull()?.takeIf { it > 0 }?.let {
                put("sl", JSONObject().put("unit", txnSl.unit).put("value", it))
            }
            txnTp.value.toDoubleOrNull()?.takeIf { it > 0 }?.let {
                put("tp", JSONObject().put("unit", txnTp.unit).put("value", it))
            }
        })
        put("daily", JSONObject().apply {
            dailySl.toDoubleOrNull()?.takeIf { it > 0 }?.let {
                put("sl", JSONObject().put("value", it))
            }
            dailyTp.toDoubleOrNull()?.takeIf { it > 0 }?.let {
                put("tp", JSONObject().put("value", it))
            }
        })
    })
    root.put("trade", JSONObject().apply {
        put("type", trade.type)
        put("from", trade.from)
        put("to", trade.to)
        put("maxTransactionsPerDay", trade.maxTransactionsPerDay.coerceIn(1, 50))
        put("exitDaysBeforeExpiry", trade.exitDaysBeforeExpiry.coerceIn(0, 30))
    })
    root.put("iv", JSONObject().apply {
        put("mode", iv.mode)
        put("value", iv.value)
        put("skew", iv.skew)
    })
    root.put("capital", capital.coerceAtLeast(10_000.0))
    root.put("slippagePct", slippagePct.coerceIn(0.0, 5.0))
    root.put("capitalLimit", capitalLimit)
    root.put("minuteChecks", minuteChecks)
    root.put("costs", JSONObject().put("enabled", costsEnabled))
    return root
}

private fun StrategyLeg.toCleanJson(): JSONObject = JSONObject().apply {
    put("action", action)
    put("segment", segment)
    if (segment == "OPTION") put("optType", optType)
    if (segment != "SPOT") put("expiry", expiry)
    put("lots", lots.coerceAtLeast(1))
    put("strike", JSONObject().apply {
        put("type", strike.type)
        if (strike.type == "ITM" || strike.type == "OTM") put("steps", strike.steps.coerceAtLeast(1))
        strike.value.toDoubleOrNull()?.let { put("value", it) }
    })
    sl.value.toDoubleOrNull()?.takeIf { it > 0 }?.let { v ->
        put("sl", JSONObject().apply {
            put("type", sl.type)
            put("value", v)
            if (sl.type == "ATR" || sl.type == "ATRP") {
                put("period", sl.period.coerceIn(1, 100))
                put("tf", sl.tf)
            }
        })
    }
    tp.value.toDoubleOrNull()?.takeIf { it > 0 }?.let { v ->
        put("tp", JSONObject().put("type", tp.type).put("value", v))
    }
    trail.trigger.toDoubleOrNull()?.takeIf { it > 0 }?.let { trig ->
        put("trail", JSONObject().apply {
            put("trigger", trig)
            put("step", trail.step.toDoubleOrNull() ?: 0.0)
            put("unit", if (trail.unit in listOf("PTS", "UPCT", "UPTS")) trail.unit else "PCT")
        })
    }
    trailInd?.takeIf { it.type.isNotBlank() }?.let { ti ->
        put("trailInd", JSONObject().apply {
            put("type", ti.type)
            put("period", ti.period.coerceIn(1, 100))
            put("mult", ti.mult)
            put("tf", ti.tf)
        })
    }
    put("reentry", JSONObject().put("on", reentry.on).put("count", reentry.count.coerceIn(1, 10)))
}

private fun RuleNode.Group.toJson(): JSONObject = JSONObject().apply {
    put("logic", logic)
    put("conditions", JSONArray().apply {
        conditions.forEach { node ->
            when (node) {
                is RuleNode.Group -> put(node.toJson())
                is RuleNode.Condition -> put(JSONObject().apply {
                    put("left", node.left.toJson())
                    put("op", node.op)
                    put("right", node.right.toJson())
                    node.trend?.let { t ->
                        put("trend", JSONObject().put("dir", t.dir).put("bars", t.bars.coerceIn(1, 50)))
                    }
                })
            }
        }
    })
}

private fun Operand.toJson(): JSONObject = JSONObject().apply {
    put("type", type)
    when (type) {
        "indicator" -> {
            put("id", id.orEmpty())
            put("output", output.ifBlank { "value" })
        }
        "price" -> put("field", field)
        "number" -> put("value", value.toDoubleOrNull() ?: 0.0)
        "time", "dateval" -> put("value", value)
        "dte" -> put("expiry", expiry)
    }
    if (type in setOf("indicator", "price", "equity", "future", "oi", "volume")) {
        if (ago > 0) put("ago", ago)
        if (abs(mult - 1.0) > 1e-9) put("mult", mult)
        if (abs(add) > 1e-9) put("add", add)
    }
}

fun strategyDefFromJson(obj: JSONObject?): StrategyDef {
    if (obj == null) return StrategyDef()
    val range = obj.optJSONObject("range")
    val feat = obj.optJSONObject("features")
    val reExec = obj.optJSONObject("reExecute")
    val targets = obj.optJSONObject("targets")
    val txn = targets?.optJSONObject("txn")
    val daily = targets?.optJSONObject("daily")
    val tr = obj.optJSONObject("trade")
    val ivObj = obj.optJSONObject("iv")
    val costs = obj.optJSONObject("costs")

    val inds = mutableListOf<BacktestIndicator>()
    obj.optJSONArray("indicators")?.let { arr ->
        for (i in 0 until arr.length()) {
            val o = arr.optJSONObject(i) ?: continue
            val pMap = linkedMapOf<String, String>()
            o.optJSONObject("params")?.let { po ->
                po.keys().forEach { k -> pMap[k] = po.opt(k)?.toString().orEmpty() }
            }
            inds.add(
                BacktestIndicator(
                    id = o.optString("id", "ind_${shortId()}"),
                    type = o.optString("type", "ema"),
                    name = o.optString("name", o.optString("type", "Indicator")),
                    interval = o.optInt("interval", obj.optInt("interval", 5)),
                    params = pMap,
                ),
            )
        }
    }

    val cases = mutableListOf<StrategyCase>()
    obj.optJSONArray("cases")?.let { arr ->
        for (i in 0 until arr.length()) {
            val cObj = arr.optJSONObject(i) ?: continue
            val legs = mutableListOf<StrategyLeg>()
            cObj.optJSONArray("legs")?.let { la ->
                for (j in 0 until la.length()) {
                    la.optJSONObject(j)?.let { legs.add(legFromJson(it)) }
                }
            }
            cases.add(
                StrategyCase(
                    name = cObj.optString("name", "Case ${i + 1}"),
                    entry = ruleGroupFromJson(cObj.optJSONObject("entry")),
                    exit = ruleGroupFromJson(cObj.optJSONObject("exit")),
                    legs = if (legs.isNotEmpty()) legs else listOf(StrategyLeg(action = "BUY")),
                    moveSlToCost = cObj.optBoolean("moveSlToCost", false),
                ),
            )
        }
    }

    return StrategyDef(
        underlying = obj.optString("underlying", "NIFTY"),
        interval = obj.optInt("interval", 5),
        fromDate = range?.optString("from").takeUnless { it.isNullOrBlank() } ?: isoTodayPlusMonths(-4),
        toDate = range?.optString("to").takeUnless { it.isNullOrBlank() } ?: isoTodayPlusMonths(0),
        indicators = inds,
        cases = if (cases.isNotEmpty()) cases else listOf(StrategyCase()),
        features = StrategyFeatures(
            trailingSL = feat?.optBoolean("trailingSL", false) ?: false,
            reEntry = feat?.optBoolean("reEntry", false) ?: false,
            reExecute = feat?.optBoolean("reExecute", false) ?: false,
        ),
        reExecuteCount = reExec?.optInt("count", 1) ?: 1,
        txnSl = TargetLevel(
            unit = txn?.optJSONObject("sl")?.optString("unit", "PCT") ?: "PCT",
            value = txn?.optJSONObject("sl")?.opt("value")?.toString().orEmpty(),
        ),
        txnTp = TargetLevel(
            unit = txn?.optJSONObject("tp")?.optString("unit", "PCT") ?: "PCT",
            value = txn?.optJSONObject("tp")?.opt("value")?.toString().orEmpty(),
        ),
        dailySl = daily?.optJSONObject("sl")?.opt("value")?.toString().orEmpty(),
        dailyTp = daily?.optJSONObject("tp")?.opt("value")?.toString().orEmpty(),
        trade = TradeWindow(
            type = tr?.optString("type", "INTRADAY") ?: "INTRADAY",
            from = tr?.optString("from", "09:20") ?: "09:20",
            to = tr?.optString("to", "15:14") ?: "15:14",
            maxTransactionsPerDay = tr?.optInt("maxTransactionsPerDay", 1) ?: 1,
            exitDaysBeforeExpiry = tr?.optInt("exitDaysBeforeExpiry", 0) ?: 0,
        ),
        iv = IvSettings(
            mode = ivObj?.optString("mode", "VIX") ?: "VIX",
            value = ivObj?.optDouble("value", 14.0) ?: 14.0,
            skew = ivObj?.optDouble("skew", 0.8) ?: 0.8,
        ),
        capital = obj.optDouble("capital", 500_000.0).takeIf { it.isFinite() } ?: 500_000.0,
        slippagePct = obj.optDouble("slippagePct", 0.0).takeIf { it.isFinite() } ?: 0.0,
        capitalLimit = obj.optBoolean("capitalLimit", false),
        minuteChecks = if (obj.has("minuteChecks")) obj.optBoolean("minuteChecks", true) else true,
        costsEnabled = costs?.optBoolean("enabled", true) ?: true,
    )
}

private fun legFromJson(o: JSONObject): StrategyLeg {
    val st = o.optJSONObject("strike")
    val sl = o.optJSONObject("sl")
    val tp = o.optJSONObject("tp")
    val trail = o.optJSONObject("trail")
    val ti = o.optJSONObject("trailInd")
    val re = o.optJSONObject("reentry")
    return StrategyLeg(
        id = shortId(),
        action = o.optString("action", "BUY"),
        segment = o.optString("segment", "OPTION"),
        optType = o.optString("optType", "CE"),
        expiry = o.optString("expiry", "CURRENT_WEEK"),
        lots = o.optInt("lots", 1).coerceAtLeast(1),
        strike = StrikeSelector(
            type = st?.optString("type", "ATM") ?: "ATM",
            steps = st?.optInt("steps", 1) ?: 1,
            value = st?.opt("value")?.takeIf { it != JSONObject.NULL }?.toString() ?: "100",
        ),
        sl = LegSl(
            type = sl?.optString("type", "PCT") ?: "PCT",
            value = sl?.opt("value")?.takeIf { it != JSONObject.NULL }?.toString().orEmpty(),
            period = sl?.optInt("period", 14) ?: 14,
            tf = sl?.optInt("tf", 5) ?: 5,
        ),
        tp = LegTp(
            type = tp?.optString("type", "PCT") ?: "PCT",
            value = tp?.opt("value")?.takeIf { it != JSONObject.NULL }?.toString().orEmpty(),
        ),
        trail = LegTrail(
            unit = trail?.optString("unit", "PCT") ?: "PCT",
            trigger = trail?.opt("trigger")?.takeIf { it != JSONObject.NULL }?.toString().orEmpty(),
            step = trail?.opt("step")?.takeIf { it != JSONObject.NULL }?.toString().orEmpty(),
        ),
        trailInd = ti?.optString("type")?.takeIf { it.isNotBlank() }?.let {
            TrailIndicator(
                type = it,
                period = ti.optInt("period", 10),
                mult = ti.optDouble("mult", 3.0),
                tf = ti.optInt("tf", 5),
            )
        },
        reentry = LegReentry(
            on = re?.optString("on", "NONE") ?: "NONE",
            count = re?.optInt("count", 1) ?: 1,
        ),
    )
}

private fun ruleGroupFromJson(o: JSONObject?): RuleNode.Group {
    if (o == null) return RuleNode.Group(logic = "AND")
    val list = mutableListOf<RuleNode>()
    o.optJSONArray("conditions")?.let { arr ->
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            if (item.has("conditions")) {
                list.add(ruleGroupFromJson(item))
            } else {
                val tObj = item.optJSONObject("trend")
                list.add(
                    RuleNode.Condition(
                        id = shortId(),
                        left = operandFromJson(item.optJSONObject("left")),
                        op = item.optString("op", "gt"),
                        right = operandFromJson(item.optJSONObject("right")),
                        trend = tObj?.optString("dir")?.takeIf { it.isNotBlank() }?.let {
                            MomentumTrend(dir = it, bars = tObj.optInt("bars", 3))
                        },
                    ),
                )
            }
        }
    }
    return RuleNode.Group(
        id = shortId(),
        logic = o.optString("logic", "AND"),
        conditions = list,
    )
}

private fun operandFromJson(o: JSONObject?): Operand {
    if (o == null) return Operand(type = "price", field = "close")
    return Operand(
        type = o.optString("type", "price"),
        id = o.optString("id").takeIf { it.isNotBlank() },
        output = o.optString("output", "value"),
        field = o.optString("field", "close"),
        value = o.opt("value")?.takeIf { it != JSONObject.NULL }?.toString() ?: "0",
        expiry = o.optString("expiry", "WEEK"),
        ago = o.optInt("ago", 0),
        mult = if (o.has("mult")) o.optDouble("mult", 1.0) else 1.0,
        add = if (o.has("add")) o.optDouble("add", 0.0) else 0.0,
    )
}
