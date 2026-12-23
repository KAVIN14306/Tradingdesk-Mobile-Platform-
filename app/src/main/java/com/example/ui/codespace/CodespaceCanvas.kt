package com.example.ui.codespace

import android.graphics.Paint
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.data.repository.PineHLine
import com.example.data.repository.PineIndicatorResult
import com.example.data.repository.PinePlotSeries
import com.example.ui.theme.TradingTheme
import kotlin.math.max
import kotlin.math.min

private val DefaultPlotPalette = listOf(
    Color(0xFF4F8FF7),
    Color(0xFFF59E0B),
    Color(0xFF22C55E),
    Color(0xFFA855F7),
    Color(0xFFEF4444),
    Color(0xFF06B6D4),
)

private fun parsePineColor(raw: String?, fallback: Color): Color {
    if (raw.isNullOrBlank()) return fallback
    return runCatching {
        if (raw.startsWith("#")) {
            val hex = raw.removePrefix("#")
            when (hex.length) {
                6 -> Color(android.graphics.Color.parseColor("#FF$hex"))
                8 -> Color(android.graphics.Color.parseColor("#$hex"))
                else -> fallback
            }
        } else fallback
    }.getOrDefault(fallback)
}

@Composable
fun PineIndicatorPreviewChart(
    result: PineIndicatorResult,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val visibleCandles = remember(result) {
        if (result.candles.size > 160) result.candles.takeLast(160) else result.candles
    }
    val overlayPlots = remember(result) {
        result.plots.filter { !it.hidden && it.pane != "separate" }
    }
    val separatePlots = remember(result) {
        result.plots.filter { !it.hidden && it.pane == "separate" }
    }
    val overlayHLines = remember(result) {
        result.hlines.filter { it.pane != "separate" }
    }
    val separateHLines = remember(result) {
        result.hlines.filter { it.pane == "separate" }
    }
    val timeToIdx = remember(visibleCandles) {
        visibleCandles.mapIndexed { idx, cd -> cd.t to idx }.toMap()
    }
    val axisPaint = remember(c.ink3) {
        Paint().apply {
            isAntiAlias = true
            color = c.ink3.toArgb()
            textSize = 23f
            textAlign = Paint.Align.RIGHT
        }
    }

    Surface(
        color = c.surface,
        shape = MaterialTheme.shapes.medium,
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "${result.symbol} · ${result.title}",
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = c.ink,
                )
                Text(
                    text = "${visibleCandles.size} bars",
                    style = MaterialTheme.typography.labelSmall,
                    color = c.ink3,
                )
            }

            if (visibleCandles.isNotEmpty()) {
                val upColor = c.up
                val downColor = c.down
                val gridColor = c.line2
                Canvas(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(210.dp),
                ) {
                    val leftPad = 68f
                    val rightPad = 14f
                    val topPad = 12f
                    val bottomPad = 12f
                    val w = size.width - leftPad - rightPad
                    val h = size.height - topPad - bottomPad
                    if (w <= 0f || h <= 0f) return@Canvas

                    var lo = visibleCandles.minOf { it.l }
                    var hi = visibleCandles.maxOf { it.h }
                    overlayPlots.forEach { p ->
                        p.data.forEach { pt ->
                            if (pt.value != null && timeToIdx.containsKey(pt.time)) {
                                lo = min(lo, pt.value)
                                hi = max(hi, pt.value)
                            }
                        }
                    }
                    val span = (hi - lo).coerceAtLeast(1e-4)
                    val pLo = lo - span * 0.06
                    val pHi = hi + span * 0.06
                    val range = pHi - pLo
                    val n = visibleCandles.size
                    val step = w / n.toFloat()
                    val bodyW = (step * 0.62f).coerceIn(2f, 12f)

                    fun yOf(v: Double): Float = topPad + ((pHi - v) / range * h).toFloat()
                    fun xOf(i: Int): Float = leftPad + step * (i + 0.5f)

                    // Grid & Y-axis labels
                    for (k in 0..3) {
                        val frac = k / 3f
                        val y = topPad + h * frac
                        val price = pHi - range * frac
                        drawLine(gridColor, Offset(leftPad, y), Offset(size.width - rightPad, y), strokeWidth = 1f)
                        drawContext.canvas.nativeCanvas.drawText(
                            String.format("%.1f", price),
                            leftPad - 6f,
                            y + 8f,
                            axisPaint,
                        )
                    }

                    // Overlay hlines
                    val dash = PathEffect.dashPathEffect(floatArrayOf(8f, 6f))
                    overlayHLines.forEach { hl ->
                        val y = yOf(hl.price)
                        if (y in topPad..(topPad + h)) {
                            drawLine(
                                parsePineColor(hl.color, c.ink3),
                                Offset(leftPad, y),
                                Offset(size.width - rightPad, y),
                                strokeWidth = 1.5f,
                                pathEffect = dash,
                            )
                        }
                    }

                    // Candles
                    visibleCandles.forEachIndexed { idx, cd ->
                        val x = xOf(idx)
                        val isUp = cd.c >= cd.o
                        val clr = if (isUp) upColor else downColor
                        drawLine(clr, Offset(x, yOf(cd.h)), Offset(x, yOf(cd.l)), strokeWidth = 1.5f)
                        val topY = yOf(max(cd.o, cd.c))
                        val botY = yOf(min(cd.o, cd.c))
                        drawRect(
                            color = clr,
                            topLeft = Offset(x - bodyW / 2f, topY),
                            size = Size(bodyW, (botY - topY).coerceAtLeast(1.5f)),
                        )
                    }

                    // Overlay plots
                    overlayPlots.forEachIndexed { pIdx, plot ->
                        val lineColor = parsePineColor(plot.color, DefaultPlotPalette[pIdx % DefaultPlotPalette.size])
                        val path = Path()
                        var started = false
                        plot.data.forEach { pt ->
                            val idx = timeToIdx[pt.time] ?: return@forEach
                            val v = pt.value
                            if (v == null) {
                                started = false
                                return@forEach
                            }
                            val x = xOf(idx)
                            val y = yOf(v)
                            if (!started) {
                                path.moveTo(x, y)
                                started = true
                            } else {
                                path.lineTo(x, y)
                            }
                        }
                        drawPath(path, lineColor, style = Stroke(width = 2.4f))
                    }

                    // Markers
                    result.markers.forEach { mk ->
                        val idx = timeToIdx[mk.time] ?: return@forEach
                        val cd = visibleCandles[idx]
                        val x = xOf(idx)
                        val below = mk.position.contains("below", ignoreCase = true)
                        val y = if (below) yOf(cd.l) + 9f else yOf(cd.h) - 9f
                        val clr = parsePineColor(mk.color, if (below) upColor else downColor)
                        drawCircle(clr, radius = 4.5f, center = Offset(x, y.coerceIn(topPad, topPad + h)))
                    }
                }
            }

            if (separatePlots.isNotEmpty() || separateHLines.isNotEmpty()) {
                HorizontalDivider(color = c.line2)
                OscillatorPreviewPane(
                    plots = separatePlots,
                    hlines = separateHLines,
                    timeToIdx = timeToIdx,
                    barCount = visibleCandles.size,
                    axisPaint = axisPaint,
                )
            }

            // Legend
            val legendPlots = (overlayPlots + separatePlots).take(6)
            if (legendPlots.isNotEmpty()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    legendPlots.forEachIndexed { idx, p ->
                        val clr = parsePineColor(p.color, DefaultPlotPalette[idx % DefaultPlotPalette.size])
                        Text(
                            text = "● ${p.title}",
                            style = MaterialTheme.typography.labelSmall,
                            color = clr,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun OscillatorPreviewPane(
    plots: List<PinePlotSeries>,
    hlines: List<PineHLine>,
    timeToIdx: Map<Long, Int>,
    barCount: Int,
    axisPaint: Paint,
) {
    val c = TradingTheme.colors
    val gridColor = c.line2
    Canvas(
        modifier = Modifier
            .fillMaxWidth()
            .height(100.dp),
    ) {
        val leftPad = 68f
        val rightPad = 14f
        val topPad = 8f
        val bottomPad = 8f
        val w = size.width - leftPad - rightPad
        val h = size.height - topPad - bottomPad
        if (w <= 0f || h <= 0f || barCount == 0) return@Canvas

        var lo = Double.POSITIVE_INFINITY
        var hi = Double.NEGATIVE_INFINITY
        plots.forEach { p ->
            p.data.forEach { pt ->
                if (pt.value != null && timeToIdx.containsKey(pt.time)) {
                    lo = min(lo, pt.value)
                    hi = max(hi, pt.value)
                }
            }
        }
        hlines.forEach { hl ->
            lo = min(lo, hl.price)
            hi = max(hi, hl.price)
        }
        if (!lo.isFinite() || !hi.isFinite()) return@Canvas
        val span = (hi - lo).coerceAtLeast(1e-4)
        val pLo = lo - span * 0.08
        val pHi = hi + span * 0.08
        val range = pHi - pLo
        val step = w / barCount.toFloat()

        fun yOf(v: Double): Float = topPad + ((pHi - v) / range * h).toFloat()
        fun xOf(i: Int): Float = leftPad + step * (i + 0.5f)

        listOf(0f, 0.5f, 1f).forEach { frac ->
            val y = topPad + h * frac
            drawLine(gridColor, Offset(leftPad, y), Offset(size.width - rightPad, y), strokeWidth = 1f)
            drawContext.canvas.nativeCanvas.drawText(
                String.format("%.1f", pHi - range * frac),
                leftPad - 6f,
                y + 8f,
                axisPaint,
            )
        }

        val dash = PathEffect.dashPathEffect(floatArrayOf(6f, 5f))
        hlines.forEach { hl ->
            drawLine(
                parsePineColor(hl.color, c.ink3),
                Offset(leftPad, yOf(hl.price)),
                Offset(size.width - rightPad, yOf(hl.price)),
                strokeWidth = 1.4f,
                pathEffect = dash,
            )
        }

        plots.forEachIndexed { pIdx, plot ->
            val lineColor = parsePineColor(plot.color, DefaultPlotPalette[pIdx % DefaultPlotPalette.size])
            val path = Path()
            var started = false
            plot.data.forEach { pt ->
                val idx = timeToIdx[pt.time] ?: return@forEach
                val v = pt.value
                if (v == null) {
                    started = false
                    return@forEach
                }
                val x = xOf(idx)
                val y = yOf(v)
                if (!started) {
                    path.moveTo(x, y)
                    started = true
                } else {
                    path.lineTo(x, y)
                }
            }
            drawPath(path, lineColor, style = Stroke(width = 2.2f))
        }
    }
}
