package com.example.ui.charts

import androidx.compose.ui.graphics.Color
import com.example.data.api.CandleDto
import com.example.data.api.IndicatorSpecDto
import java.util.UUID
import kotlin.math.max
import kotlin.math.min

enum class ChartStyle(val label: String) {
    CANDLES("Candles"),
    HOLLOW("Hollow"),
    BARS("Bars"),
    LINE("Line"),
    AREA("Area"),
    HEIKIN_ASHI("Heikin Ashi"),
}

enum class ChartTimeframe(val minutes: Int, val label: String) {
    M1(1, "1m"),
    M3(3, "3m"),
    M5(5, "5m"),
    M15(15, "15m"),
    M30(30, "30m"),
    H1(60, "1h"),
    H2(120, "2h"),
    H4(240, "4h"),
    D1(1440, "1D"),
}

enum class DrawingTool(val label: String, val pointsNeeded: Int) {
    NONE("Pointer", 0),
    HLINE("H-Line", 1),
    VLINE("V-Line", 1),
    TREND("Trend", 2),
    FIB("Fib", 2),
}

data class ChartDrawing(
    val id: String = UUID.randomUUID().toString().take(8),
    val tool: DrawingTool,
    val index1: Int,
    val price1: Double,
    val index2: Int = index1,
    val price2: Double = price1,
)

data class ActiveIndicator(
    val id: String,
    val type: String,
    val label: String,
    val overlay: Boolean,
    val params: Map<String, String>, // stored as string for safe editing; converted when sending JSON
    val hidden: Boolean = false,
    val colorIndex: Int = 0,
)

data class ChartDisplayOptions(
    val showGrid: Boolean = true,
    val showVolume: Boolean = true,
    val showLastPriceLine: Boolean = true,
)

val IndicatorPalette = listOf(
    Color(0xFF7B5CFF), // Violet
    Color(0xFF2563EB), // Blue
    Color(0xFFE9A81F), // Gold
    Color(0xFF0A9A68), // Emerald
    Color(0xFFE11D48), // Rose
    Color(0xFF0EA5E9), // Sky
    Color(0xFFF97316), // Orange
    Color(0xFF14B8A6), // Teal
)

val OverlayOutputKeys = setOf(
    "supertrend", "bb", "pivots", "cpr", "orb", "daystats", "keltner",
    "donchian", "ichimoku", "psar", "vwap", "sma", "ema", "wma", "hma",
    "dema", "tema", "vwma", "linreg", "donmid",
)

val HiddenOutputKeys = setOf(
    "bullSig", "bearSig", "direction", "forming", "ratio", "gapPct",
    "width", "percentB", "open", "high", "low", "close",
)

fun toHeikinAshi(candles: List<CandleDto>): List<CandleDto> {
    if (candles.isEmpty()) return candles
    val out = ArrayList<CandleDto>(candles.size)
    var prevOpen = 0.0
    var prevClose = 0.0
    candles.forEachIndexed { idx, c ->
        val close = (c.o + c.h + c.l + c.c) / 4.0
        val open = if (idx == 0) (c.o + c.c) / 2.0 else (prevOpen + prevClose) / 2.0
        val high = max(c.h, max(open, close))
        val low = min(c.l, min(open, close))
        prevOpen = open
        prevClose = close
        out.add(c.copy(o = open, h = high, l = low, c = close))
    }
    return out
}

fun defaultParamsFor(spec: IndicatorSpecDto): Map<String, String> {
    val map = linkedMapOf<String, String>()
    spec.params.forEach { p ->
        val d = p.default
        map[p.key] = when (d) {
            is Double -> if (d == d.toLong().toDouble()) d.toLong().toString() else d.toString()
            is Number -> d.toString()
            is Boolean -> d.toString()
            is String -> d
            else -> if (p.type == "source") "close" else "14"
        }
    }
    return map
}

fun toApiParams(params: Map<String, String>, spec: IndicatorSpecDto?): Map<String, Any?> {
    val result = linkedMapOf<String, Any?>()
    params.forEach { (k, raw) ->
        val pSpec = spec?.params?.firstOrNull { it.key == k }
        val v: Any? = when (pSpec?.type) {
            "int" -> raw.toIntOrNull() ?: raw.toDoubleOrNull()?.toInt() ?: 14
            "float" -> raw.toDoubleOrNull() ?: 1.0
            "bool" -> raw.equals("true", ignoreCase = true)
            "source" -> raw.ifBlank { "close" }
            else -> raw.toIntOrNull() ?: raw.toDoubleOrNull() ?: raw
        }
        result[k] = v
    }
    return result
}
