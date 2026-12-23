package com.example.ui.charts

import android.graphics.Paint
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.core.Formatters
import com.example.data.api.CandleDto
import com.example.ui.theme.TabularNumberStyle
import com.example.ui.theme.TradingTheme
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private val FibLevels = listOf(0.0, 0.236, 0.382, 0.5, 0.618, 0.786, 1.0)
private val IstTz = TimeZone.getTimeZone("Asia/Kolkata")

private fun formatBarAxisTime(epochSec: Long, tfMinutes: Int): String {
    val pattern = if (tfMinutes >= 1440) "dd MMM" else "HH:mm"
    val sdf = SimpleDateFormat(pattern, Locale("en", "IN")).apply { timeZone = IstTz }
    return sdf.format(Date(epochSec * 1000L))
}

@Composable
fun MainPriceChartCanvas(
    candles: List<CandleDto>,
    style: ChartStyle,
    tfMinutes: Int,
    display: ChartDisplayOptions,
    overlayIndicators: List<ActiveIndicator>,
    indicatorData: Map<String, Map<String, List<Double?>>>,
    drawings: List<ChartDrawing>,
    activeTool: DrawingTool,
    pendingPoint: Pair<Int, Double>?,
    visibleCount: Int,
    endOffset: Int, // 0 = anchored at latest bar
    crosshairIndex: Int?,
    onViewportChange: (newVisibleCount: Int, newEndOffset: Int) -> Unit,
    onCrosshairChange: (Int?) -> Unit,
    onDrawingTap: (barIndex: Int, price: Double) -> Unit,
    onDoubleTapReset: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val drawnCandles = remember(candles, style) {
        if (style == ChartStyle.HEIKIN_ASHI) toHeikinAshi(candles) else candles
    }

    val total = drawnCandles.size
    val safeVisible = visibleCount.coerceIn(18, max(18, total.coerceAtLeast(18)))
    val maxOffset = max(0, total - safeVisible)
    val safeOffset = endOffset.coerceIn(0, maxOffset)
    val endIdx = total - safeOffset
    val startIdx = max(0, endIdx - safeVisible)
    val sliceCount = max(1, endIdx - startIdx)

    // Compute price range across visible candles + visible overlays
    val (pMin, pMax, maxVol) = remember(drawnCandles, startIdx, endIdx, overlayIndicators, indicatorData, display.showVolume) {
        if (drawnCandles.isEmpty() || endIdx <= startIdx) {
            Triple(0.0, 100.0, 1.0)
        } else {
            var lo = Double.POSITIVE_INFINITY
            var hi = Double.NEGATIVE_INFINITY
            var mv = 1.0
            for (i in startIdx until endIdx) {
                val b = drawnCandles[i]
                if (b.l < lo) lo = b.l
                if (b.h > hi) hi = b.h
                if (b.v > mv) mv = b.v
            }
            overlayIndicators.filter { !it.hidden }.forEach { ind ->
                val outputs = indicatorData[ind.id] ?: return@forEach
                outputs.forEach { (k, arr) ->
                    if (k in HiddenOutputKeys) return@forEach
                    for (i in startIdx until min(endIdx, arr.size)) {
                        val v = arr[i]
                        if (v != null && v.isFinite()) {
                            if (v < lo) lo = v
                            if (v > hi) hi = v
                        }
                    }
                }
            }
            if (!lo.isFinite() || !hi.isFinite()) Triple(0.0, 100.0, 1.0)
            else {
                val pad = ((hi - lo).coerceAtLeast(lo * 0.002)).coerceAtLeast(1.0) * 0.08
                Triple(lo - pad, hi + pad, mv)
            }
        }
    }

    val labelPaint = remember(c.ink3) {
        Paint().apply {
            isAntiAlias = true
            color = c.ink3.toArgb()
            textSize = 27f
            textAlign = Paint.Align.LEFT
        }
    }
    val timePaint = remember(c.ink3) {
        Paint().apply {
            isAntiAlias = true
            color = c.ink3.toArgb()
            textSize = 25f
            textAlign = Paint.Align.CENTER
        }
    }
    val badgeTextPaint = remember {
        Paint().apply {
            isAntiAlias = true
            color = android.graphics.Color.WHITE
            textSize = 26f
            textAlign = Paint.Align.LEFT
            isFakeBoldText = true
        }
    }

    Canvas(
        modifier = modifier
            .fillMaxSize()
            .background(c.surface)
            .pointerInput(total, safeVisible, safeOffset, activeTool) {
                detectTransformGestures { _, pan, zoom, _ ->
                    if (total < 2 || activeTool != DrawingTool.NONE) return@detectTransformGestures
                    val newVis = if (abs(zoom - 1f) > 0.005f) {
                        (safeVisible / zoom).roundToInt().coerceIn(18, max(18, total))
                    } else safeVisible
                    val slotW = (size.width - 150f).coerceAtLeast(1f) / newVis
                    val deltaBars = (pan.x / slotW).roundToInt()
                    val newOff = (safeOffset + deltaBars).coerceIn(0, max(0, total - newVis))
                    if (newVis != safeVisible || newOff != safeOffset) {
                        onViewportChange(newVis, newOff)
                    }
                }
            }
            .pointerInput(total, startIdx, sliceCount, pMin, pMax, activeTool) {
                detectTapGestures(
                    onDoubleTap = { onDoubleTapReset() },
                    onTap = { offset ->
                        if (total == 0) return@detectTapGestures
                        val plotW = (size.width - 150f).coerceAtLeast(1f)
                        val plotH = (size.height - 46f).coerceAtLeast(1f)
                        val relIdx = ((offset.x / plotW) * sliceCount).toInt().coerceIn(0, sliceCount - 1)
                        val barIdx = (startIdx + relIdx).coerceIn(0, total - 1)
                        if (activeTool != DrawingTool.NONE) {
                            val yFrac = (offset.y / plotH).coerceIn(0f, 1f)
                            val price = pMax - yFrac * (pMax - pMin)
                            onDrawingTap(barIdx, price)
                        } else {
                            onCrosshairChange(if (crosshairIndex == barIdx) null else barIdx)
                        }
                    },
                )
            },
    ) {
        if (drawnCandles.isEmpty()) return@Canvas
        val rightAxisW = 150f
        val bottomAxisH = 46f
        val plotW = (size.width - rightAxisW).coerceAtLeast(10f)
        val plotH = (size.height - bottomAxisH).coerceAtLeast(10f)
        val volTop = plotH * 0.80f
        val priceBottom = if (display.showVolume) plotH * 0.96f else plotH * 0.96f
        val priceRange = (pMax - pMin).coerceAtLeast(1e-6)
        val slotW = plotW / sliceCount

        fun xAt(globalIdx: Int): Float = ((globalIdx - startIdx) + 0.5f) * slotW
        fun yAt(price: Double): Float = (((pMax - price) / priceRange) * (priceBottom - 16f) + 16f).toFloat()

        // Horizontal grid & price axis labels
        val gridRows = 5
        for (g in 0..gridRows) {
            val frac = g.toFloat() / gridRows
            val y = 16f + frac * (priceBottom - 16f)
            val priceVal = pMax - frac * priceRange
            if (display.showGrid) {
                drawLine(color = c.line2, start = Offset(0f, y), end = Offset(plotW, y), strokeWidth = 1f)
            }
            drawContext.canvas.nativeCanvas.drawText(
                Formatters.number(priceVal, if (priceVal >= 1000) 1 else 2),
                plotW + 10f,
                y + 9f,
                labelPaint,
            )
        }

        // Time axis labels
        val labelStep = max(1, sliceCount / 4)
        for (i in startIdx until endIdx step labelStep) {
            val x = xAt(i)
            if (display.showGrid) {
                drawLine(color = c.line2, start = Offset(x, 0f), end = Offset(x, plotH), strokeWidth = 1f)
            }
            if (x > 24f && x < plotW - 24f) {
                drawContext.canvas.nativeCanvas.drawText(
                    formatBarAxisTime(drawnCandles[i].t, tfMinutes),
                    x,
                    size.height - 14f,
                    timePaint,
                )
            }
        }

        clipRect(left = 0f, top = 0f, right = plotW, bottom = plotH) {
            // Volume histogram
            if (display.showVolume && maxVol > 0.0) {
                val volH = (plotH - volTop).coerceAtLeast(10f)
                val barW = max(1.5f, slotW * 0.62f)
                for (i in startIdx until endIdx) {
                    val b = drawnCandles[i]
                    if (b.v <= 0.0) continue
                    val h = ((b.v / maxVol) * volH).toFloat().coerceAtLeast(1.5f)
                    val x = xAt(i) - barW / 2f
                    val col = if (b.c >= b.o) c.up.copy(alpha = 0.25f) else c.down.copy(alpha = 0.25f)
                    drawRect(color = col, topLeft = Offset(x, plotH - h), size = Size(barW, h))
                }
            }

            // Candles / Hollow / Bars / Line / Area
            when (style) {
                ChartStyle.LINE, ChartStyle.AREA -> {
                    val linePath = Path()
                    val fillPath = Path()
                    var started = false
                    for (i in startIdx until endIdx) {
                        val x = xAt(i)
                        val y = yAt(drawnCandles[i].c)
                        if (!started) {
                            linePath.moveTo(x, y)
                            fillPath.moveTo(x, plotH)
                            fillPath.lineTo(x, y)
                            started = true
                        } else {
                            linePath.lineTo(x, y)
                            fillPath.lineTo(x, y)
                        }
                    }
                    if (style == ChartStyle.AREA && started) {
                        fillPath.lineTo(xAt(endIdx - 1), plotH)
                        fillPath.close()
                        drawPath(
                            path = fillPath,
                            brush = Brush.verticalGradient(
                                colors = listOf(c.accent.copy(alpha = 0.35f), Color.Transparent),
                                startY = 0f,
                                endY = plotH,
                            ),
                        )
                    }
                    drawPath(path = linePath, color = c.accent, style = Stroke(width = 3.2f))
                }
                ChartStyle.BARS -> {
                    val half = max(2f, slotW * 0.34f)
                    for (i in startIdx until endIdx) {
                        val b = drawnCandles[i]
                        val x = xAt(i)
                        val col = if (b.c >= b.o) c.up else c.down
                        drawLine(col, Offset(x, yAt(b.h)), Offset(x, yAt(b.l)), strokeWidth = 2.2f)
                        drawLine(col, Offset(x - half, yAt(b.o)), Offset(x, yAt(b.o)), strokeWidth = 2.2f)
                        drawLine(col, Offset(x, yAt(b.c)), Offset(x + half, yAt(b.c)), strokeWidth = 2.2f)
                    }
                }
                ChartStyle.CANDLES, ChartStyle.HOLLOW, ChartStyle.HEIKIN_ASHI -> {
                    val bodyW = max(2f, slotW * 0.64f)
                    val wickW = max(1.4f, min(2.4f, bodyW * 0.22f))
                    for (i in startIdx until endIdx) {
                        val b = drawnCandles[i]
                        val isUp = b.c >= b.o
                        val col = if (isUp) c.up else c.down
                        val x = xAt(i)
                        val yO = yAt(b.o)
                        val yC = yAt(b.c)
                        val yH = yAt(b.h)
                        val yL = yAt(b.l)
                        drawLine(col, Offset(x, yH), Offset(x, yL), strokeWidth = wickW)
                        val top = min(yO, yC)
                        val h = max(1.8f, abs(yC - yO))
                        if (style == ChartStyle.HOLLOW && isUp) {
                            drawRect(color = c.surface, topLeft = Offset(x - bodyW / 2f, top), size = Size(bodyW, h))
                            drawRect(color = col, topLeft = Offset(x - bodyW / 2f, top), size = Size(bodyW, h), style = Stroke(width = 2f))
                        } else {
                            drawRect(color = col, topLeft = Offset(x - bodyW / 2f, top), size = Size(bodyW, h))
                        }
                    }
                }
            }

            // Overlay indicators
            overlayIndicators.filter { !it.hidden }.forEach { ind ->
                val outputs = indicatorData[ind.id] ?: return@forEach
                val baseColor = IndicatorPalette[ind.colorIndex % IndicatorPalette.size]
                var outIdx = 0
                outputs.forEach { (key, arr) ->
                    if (key in HiddenOutputKeys) return@forEach
                    val lineCol = when {
                        key == "up" || key == "s1" || key == "s2" -> c.up
                        key == "down" || key == "r1" || key == "r2" -> c.down
                        outIdx == 0 -> baseColor
                        else -> baseColor.copy(alpha = (0.85f - outIdx * 0.16f).coerceAtLeast(0.4f))
                    }
                    if (ind.type == "psar") {
                        for (i in startIdx until min(endIdx, arr.size)) {
                            val v = arr[i] ?: continue
                            if (v.isFinite()) drawCircle(color = lineCol, radius = 3.2f, center = Offset(xAt(i), yAt(v)))
                        }
                    } else {
                        val path = Path()
                        var penDown = false
                        for (i in startIdx until min(endIdx, arr.size)) {
                            val v = arr[i]
                            if (v == null || !v.isFinite()) {
                                penDown = false
                            } else {
                                val x = xAt(i)
                                val y = yAt(v)
                                if (!penDown) {
                                    path.moveTo(x, y)
                                    penDown = true
                                } else {
                                    path.lineTo(x, y)
                                }
                            }
                        }
                        drawPath(path = path, color = lineCol, style = Stroke(width = 2.6f))
                    }
                    outIdx++
                }
            }

            // Drawings (H-Line, V-Line, Trend, Fib)
            drawings.forEach { d ->
                when (d.tool) {
                    DrawingTool.HLINE -> {
                        val y = yAt(d.price1)
                        drawLine(
                            color = c.amber,
                            start = Offset(0f, y),
                            end = Offset(plotW, y),
                            strokeWidth = 2.6f,
                            pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 6f)),
                        )
                    }
                    DrawingTool.VLINE -> {
                        val x = xAt(d.index1)
                        drawLine(
                            color = c.blue,
                            start = Offset(x, 0f),
                            end = Offset(x, plotH),
                            strokeWidth = 2.4f,
                            pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 6f)),
                        )
                    }
                    DrawingTool.TREND -> {
                        drawLine(
                            color = c.blue,
                            start = Offset(xAt(d.index1), yAt(d.price1)),
                            end = Offset(xAt(d.index2), yAt(d.price2)),
                            strokeWidth = 3f,
                        )
                        drawCircle(c.blue, 5f, Offset(xAt(d.index1), yAt(d.price1)))
                        drawCircle(c.blue, 5f, Offset(xAt(d.index2), yAt(d.price2)))
                    }
                    DrawingTool.FIB -> {
                        val x1 = xAt(min(d.index1, d.index2))
                        val x2 = max(plotW, xAt(max(d.index1, d.index2)))
                        val diff = d.price2 - d.price1
                        FibLevels.forEach { lvl ->
                            val price = d.price2 - diff * lvl
                            val y = yAt(price)
                            val col = if (lvl == 0.5 || lvl == 0.618) c.amber else c.blue.copy(alpha = 0.72f)
                            drawLine(col, Offset(x1, y), Offset(x2, y), strokeWidth = 1.8f)
                        }
                    }
                    DrawingTool.NONE -> Unit
                }
            }

            // Pending first point indicator for Trend / Fib
            pendingPoint?.let { (bi, bp) ->
                drawCircle(color = c.accent, radius = 8f, center = Offset(xAt(bi), yAt(bp)))
            }

            // Crosshair
            if (crosshairIndex != null && crosshairIndex in startIdx until endIdx) {
                val cx = xAt(crosshairIndex)
                val cy = yAt(drawnCandles[crosshairIndex].c)
                drawLine(
                    color = c.ink2.copy(alpha = 0.6f),
                    start = Offset(cx, 0f),
                    end = Offset(cx, plotH),
                    strokeWidth = 1.6f,
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f)),
                )
                drawLine(
                    color = c.ink2.copy(alpha = 0.6f),
                    start = Offset(0f, cy),
                    end = Offset(plotW, cy),
                    strokeWidth = 1.6f,
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f)),
                )
                drawCircle(color = c.accent, radius = 6f, center = Offset(cx, cy))
            }
        }

        // Last price dashed line + axis pill
        val lastBar = drawnCandles.last()
        if (display.showLastPriceLine) {
            val ly = yAt(lastBar.c).coerceIn(18f, plotH - 18f)
            val lColor = if (lastBar.c >= lastBar.o) c.up else c.down
            drawLine(
                color = lColor.copy(alpha = 0.75f),
                start = Offset(0f, ly),
                end = Offset(plotW, ly),
                strokeWidth = 1.6f,
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(7f, 6f)),
            )
            drawRoundRect(
                color = lColor,
                topLeft = Offset(plotW + 4f, ly - 17f),
                size = Size(rightAxisW - 8f, 34f),
                cornerRadius = androidx.compose.ui.geometry.CornerRadius(6f, 6f),
            )
            drawContext.canvas.nativeCanvas.drawText(
                Formatters.number(lastBar.c, if (lastBar.c >= 1000) 1 else 2),
                plotW + 10f,
                ly + 9f,
                badgeTextPaint,
            )
        }

        // Separator lines for axes
        drawLine(color = c.line, start = Offset(plotW, 0f), end = Offset(plotW, size.height), strokeWidth = 1f)
        drawLine(color = c.line, start = Offset(0f, plotH), end = Offset(size.width, plotH), strokeWidth = 1f)
    }
}

@Composable
fun OscillatorPaneCanvas(
    indicator: ActiveIndicator,
    seriesMap: Map<String, List<Double?>>,
    totalBars: Int,
    visibleCount: Int,
    endOffset: Int,
    crosshairIndex: Int?,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val safeVisible = visibleCount.coerceIn(18, max(18, totalBars.coerceAtLeast(18)))
    val safeOffset = endOffset.coerceIn(0, max(0, totalBars - safeVisible))
    val endIdx = totalBars - safeOffset
    val startIdx = max(0, endIdx - safeVisible)
    val sliceCount = max(1, endIdx - startIdx)

    val visibleSeries = remember(seriesMap) {
        seriesMap.filterKeys { it !in HiddenOutputKeys && !it.endsWith("Fill") }
    }

    val (vMin, vMax) = remember(visibleSeries, startIdx, endIdx, indicator.type) {
        var lo = Double.POSITIVE_INFINITY
        var hi = Double.NEGATIVE_INFINITY
        visibleSeries.values.forEach { arr ->
            for (i in startIdx until min(endIdx, arr.size)) {
                val v = arr[i]
                if (v != null && v.isFinite()) {
                    if (v < lo) lo = v
                    if (v > hi) hi = v
                }
            }
        }
        if (indicator.type == "rsi" || indicator.type == "mfi" || indicator.type == "stoch") {
            lo = min(lo, 0.0).coerceAtLeast(0.0)
            hi = max(hi, 100.0).coerceAtMost(100.0)
        }
        if (!lo.isFinite() || !hi.isFinite()) 0.0 to 100.0
        else {
            val pad = ((hi - lo).coerceAtLeast(0.1)) * 0.1
            (lo - pad) to (hi + pad)
        }
    }

    val axisPaint = remember(c.ink3) {
        Paint().apply {
            isAntiAlias = true
            color = c.ink3.toArgb()
            textSize = 23f
            textAlign = Paint.Align.LEFT
        }
    }

    Column(modifier = modifier.fillMaxWidth().background(c.surface)) {
        HorizontalDivider(color = c.line, thickness = 1.dp)
        Row(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(indicator.label, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = c.ink2)
            val readoutIdx = crosshairIndex ?: (totalBars - 1)
            val readout = visibleSeries.entries.take(2).mapNotNull { (k, arr) ->
                val v = arr.getOrNull(readoutIdx) ?: return@mapNotNull null
                if (!v.isFinite()) null else "$k ${Formatters.number(v, 2)}"
            }.joinToString("  ")
            if (readout.isNotBlank()) {
                Text(readout, style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = c.ink3)
            }
        }
        Canvas(modifier = Modifier.fillMaxWidth().height(92.dp)) {
            val rightAxisW = 150f
            val plotW = (size.width - rightAxisW).coerceAtLeast(10f)
            val plotH = size.height
            val span = (vMax - vMin).coerceAtLeast(1e-6)
            val slotW = plotW / sliceCount

            fun xAt(i: Int): Float = ((i - startIdx) + 0.5f) * slotW
            fun yAt(v: Double): Float = (((vMax - v) / span) * (plotH - 12f) + 6f).toFloat()

            // Reference lines (30/70 for RSI/MFI/Stoch, 0 for MACD/CCI/etc.)
            if (indicator.type == "rsi" || indicator.type == "mfi" || indicator.type == "stoch") {
                listOf(30.0, 70.0).forEach { lvl ->
                    val y = yAt(lvl)
                    drawLine(c.line2, Offset(0f, y), Offset(plotW, y), strokeWidth = 1.4f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f)))
                }
            } else if (vMin < 0.0 && vMax > 0.0) {
                val y0 = yAt(0.0)
                drawLine(c.line, Offset(0f, y0), Offset(plotW, y0), strokeWidth = 1.4f)
            }

            clipRect(0f, 0f, plotW, plotH) {
                var idx = 0
                visibleSeries.forEach { (k, arr) ->
                    val lineCol = IndicatorPalette[(indicator.colorIndex + idx) % IndicatorPalette.size]
                    if (k.contains("hist", ignoreCase = true)) {
                        val y0 = yAt(0.0).coerceIn(0f, plotH)
                        val barW = max(1.5f, slotW * 0.6f)
                        for (i in startIdx until min(endIdx, arr.size)) {
                            val v = arr[i] ?: continue
                            if (!v.isFinite()) continue
                            val y = yAt(v)
                            drawRect(
                                color = if (v >= 0) c.up.copy(alpha = 0.55f) else c.down.copy(alpha = 0.55f),
                                topLeft = Offset(xAt(i) - barW / 2f, min(y, y0)),
                                size = Size(barW, max(1.5f, abs(y - y0))),
                            )
                        }
                    } else {
                        val path = Path()
                        var pen = false
                        for (i in startIdx until min(endIdx, arr.size)) {
                            val v = arr[i]
                            if (v == null || !v.isFinite()) {
                                pen = false
                            } else {
                                if (!pen) { path.moveTo(xAt(i), yAt(v)); pen = true }
                                else path.lineTo(xAt(i), yAt(v))
                            }
                        }
                        drawPath(path, lineCol, style = Stroke(width = 2.4f))
                    }
                    idx++
                }

                if (crosshairIndex != null && crosshairIndex in startIdx until endIdx) {
                    val cx = xAt(crosshairIndex)
                    drawLine(c.ink2.copy(alpha = 0.5f), Offset(cx, 0f), Offset(cx, plotH), strokeWidth = 1.4f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(5f, 5f)))
                }
            }

            drawLine(c.line, Offset(plotW, 0f), Offset(plotW, plotH), strokeWidth = 1f)
            drawContext.canvas.nativeCanvas.drawText(Formatters.number(vMax, 1), plotW + 10f, 22f, axisPaint)
            drawContext.canvas.nativeCanvas.drawText(Formatters.number(vMin, 1), plotW + 10f, plotH - 6f, axisPaint)
        }
    }
}
