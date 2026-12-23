package com.example.ui.backtest

import android.graphics.Paint
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.api.CorrelationDto
import com.example.data.api.CurvePointDto
import com.example.data.api.DailyPnlDto
import com.example.data.api.HitMissRowDto
import com.example.data.api.MonthPnlDto
import com.example.data.api.PortfolioDailyDto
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

val PortfolioPalette = listOf(
    Color(0xFF5B8DEF),
    Color(0xFFE8833A),
    Color(0xFF2FB585),
    Color(0xFFB36AE2),
    Color(0xFFE5566D),
    Color(0xFF2BB7C9),
    Color(0xFFC9A227),
    Color(0xFF7C8AA5),
)

private val MonthLabels = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")

private fun fmtCurveDate(epochSec: Long): String {
    if (epochSec <= 0L) return ""
    val sdf = SimpleDateFormat("dd MMM", Locale("en", "IN")).apply { timeZone = TimeZone.getTimeZone("Asia/Kolkata") }
    return sdf.format(Date(epochSec * 1000L))
}

private fun fmtIsoShort(iso: String): String = runCatching {
    val inFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
    val outFmt = SimpleDateFormat("dd MMM yy", Locale("en", "IN"))
    val d = inFmt.parse(iso) ?: return iso
    outFmt.format(d)
}.getOrDefault(iso)

@Composable
fun EquityCurveCanvas(
    curve: List<CurvePointDto>,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    var selectedIdx by remember(curve) { mutableStateOf<Int?>(null) }

    val (lo, hi) = remember(curve) {
        if (curve.isEmpty()) 0.0 to 1.0
        else {
            var mn = 0.0
            var mx = 0.0
            curve.forEach {
                if (it.pnl < mn) mn = it.pnl
                if (it.pnl > mx) mx = it.pnl
            }
            val span = (mx - mn).coerceAtLeast(100.0)
            (mn - span * 0.08) to (mx + span * 0.08)
        }
    }

    val axisPaint = remember(c.ink3) {
        Paint().apply {
            isAntiAlias = true
            color = c.ink3.toArgb()
            textSize = 24f
            textAlign = Paint.Align.RIGHT
        }
    }
    val datePaint = remember(c.ink3) {
        Paint().apply {
            isAntiAlias = true
            color = c.ink3.toArgb()
            textSize = 23f
            textAlign = Paint.Align.CENTER
        }
    }

    Column(modifier = modifier.fillMaxWidth()) {
        val activePt = selectedIdx?.let { curve.getOrNull(it) } ?: curve.lastOrNull()
        if (activePt != null) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (selectedIdx != null) fmtCurveDate(activePt.t) else "Final cumulative P&L",
                    style = MaterialTheme.typography.labelSmall,
                    color = c.ink3,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = Formatters.rupees(activePt.pnl, 0, signed = true),
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle),
                        color = if (activePt.pnl >= 0) c.up else c.down,
                    )
                    if (activePt.dd < 0.0) {
                        Text(
                            text = "DD ${Formatters.rupees(activePt.dd, 0, signed = true)}",
                            style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                            color = c.down,
                        )
                    }
                }
            }
        }

        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(210.dp)
                .pointerInput(curve) {
                    detectTapGestures { pos ->
                        if (curve.size < 2) return@detectTapGestures
                        val leftPad = 128f
                        val rightPad = 16f
                        val plotW = (size.width - leftPad - rightPad).coerceAtLeast(1f)
                        val frac = ((pos.x - leftPad) / plotW).coerceIn(0f, 1f)
                        val idx = (frac * (curve.size - 1)).roundToInt().coerceIn(0, curve.lastIndex)
                        selectedIdx = if (selectedIdx == idx) null else idx
                    }
                },
        ) {
            if (curve.size < 2) return@Canvas
            val leftPad = 128f
            val rightPad = 16f
            val topPad = 14f
            val bottomPad = 38f
            val plotW = (size.width - leftPad - rightPad).coerceAtLeast(10f)
            val plotH = (size.height - topPad - bottomPad).coerceAtLeast(10f)
            val span = (hi - lo).coerceAtLeast(1.0)

            fun xAt(i: Int): Float = leftPad + (i.toFloat() / (curve.size - 1)) * plotW
            fun yAt(v: Double): Float = (topPad + ((hi - v) / span) * plotH).toFloat()

            // Horizontal grid + Y labels
            for (g in 0..4) {
                val frac = g / 4f
                val y = topPad + frac * plotH
                val value = hi - frac * span
                drawLine(c.line2, Offset(leftPad, y), Offset(leftPad + plotW, y), strokeWidth = 1f)
                drawContext.canvas.nativeCanvas.drawText(
                    Formatters.compact(value),
                    leftPad - 10f,
                    y + 8f,
                    axisPaint,
                )
            }

            // Zero line
            val yZero = yAt(0.0).coerceIn(topPad, topPad + plotH)
            drawLine(
                color = c.ink3.copy(alpha = 0.7f),
                start = Offset(leftPad, yZero),
                end = Offset(leftPad + plotW, yZero),
                strokeWidth = 1.6f,
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f)),
            )

            // Equity path + positive/negative fill
            val linePath = Path()
            val fillPath = Path()
            curve.forEachIndexed { idx, pt ->
                val x = xAt(idx)
                val y = yAt(pt.pnl)
                if (idx == 0) {
                    linePath.moveTo(x, y)
                    fillPath.moveTo(x, yZero)
                    fillPath.lineTo(x, y)
                } else {
                    linePath.lineTo(x, y)
                    fillPath.lineTo(x, y)
                }
            }
            fillPath.lineTo(xAt(curve.lastIndex), yZero)
            fillPath.close()

            val lastPositive = curve.last().pnl >= 0.0
            val mainColor = if (lastPositive) c.up else c.down
            drawPath(
                path = fillPath,
                brush = Brush.verticalGradient(
                    colors = listOf(mainColor.copy(alpha = 0.24f), Color.Transparent),
                    startY = topPad,
                    endY = topPad + plotH,
                ),
            )
            drawPath(path = linePath, color = mainColor, style = Stroke(width = 3.2f))

            // X-axis labels
            listOf(0, curve.size / 2, curve.lastIndex).distinct().forEach { idx ->
                drawContext.canvas.nativeCanvas.drawText(
                    fmtCurveDate(curve[idx].t),
                    xAt(idx).coerceIn(leftPad + 28f, size.width - 36f),
                    size.height - 8f,
                    datePaint,
                )
            }

            // Crosshair
            selectedIdx?.let { idx ->
                val cx = xAt(idx)
                val cy = yAt(curve[idx].pnl)
                drawLine(c.ink2, Offset(cx, topPad), Offset(cx, topPad + plotH), strokeWidth = 1.4f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f)))
                drawCircle(color = mainColor, radius = 6f, center = Offset(cx, cy))
            }
        }
    }
}

@Composable
fun PortfolioEquityCanvas(
    daily: PortfolioDailyDto,
    showMembers: Boolean,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    var selectedIdx by remember(daily) { mutableStateOf<Int?>(null) }

    val (lo, hi, ddLo) = remember(daily, showMembers) {
        if (daily.dates.isEmpty()) Triple(0.0, 1.0, -1.0)
        else {
            var mn = 0.0
            var mx = 0.0
            daily.combined.forEach { if (it < mn) mn = it; if (it > mx) mx = it }
            if (showMembers) {
                daily.series.forEach { s ->
                    s.values.forEach { if (it < mn) mn = it; if (it > mx) mx = it }
                }
            }
            val span = (mx - mn).coerceAtLeast(100.0)
            val dMin = (daily.drawdown.minOrNull() ?: 0.0).coerceAtMost(0.0)
            Triple(mn - span * 0.08, mx + span * 0.08, (dMin * 1.15).coerceAtMost(-1.0))
        }
    }

    val axisPaint = remember(c.ink3) {
        Paint().apply {
            isAntiAlias = true
            color = c.ink3.toArgb()
            textSize = 23f
            textAlign = Paint.Align.RIGHT
        }
    }
    val datePaint = remember(c.ink3) {
        Paint().apply {
            isAntiAlias = true
            color = c.ink3.toArgb()
            textSize = 22f
            textAlign = Paint.Align.CENTER
        }
    }

    Column(modifier = modifier.fillMaxWidth()) {
        val activeIdx = selectedIdx ?: (daily.dates.size - 1).takeIf { it >= 0 }
        if (activeIdx != null) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(bottom = 6.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = fmtIsoShort(daily.dates.getOrElse(activeIdx) { "" }),
                    style = MaterialTheme.typography.labelSmall,
                    color = c.ink3,
                )
                val combVal = daily.combined.getOrElse(activeIdx) { 0.0 }
                val ddVal = daily.drawdown.getOrElse(activeIdx) { 0.0 }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        text = Formatters.rupees(combVal, 0, signed = true),
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle),
                        color = if (combVal >= 0) c.up else c.down,
                    )
                    Text(
                        text = "DD ${Formatters.rupees(ddVal, 0, signed = true)}",
                        style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                        color = c.down,
                    )
                }
            }
        }

        if (daily.dates.size < 2) {
            Text("Not enough trading days to plot a curve.", style = MaterialTheme.typography.bodySmall, color = c.ink3)
            return
        }

        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(265.dp)
                .pointerInput(daily) {
                    detectTapGestures { pos ->
                        val leftPad = 124f
                        val rightPad = 16f
                        val plotW = (size.width - leftPad - rightPad).coerceAtLeast(1f)
                        val frac = ((pos.x - leftPad) / plotW).coerceIn(0f, 1f)
                        val idx = (frac * (daily.dates.size - 1)).roundToInt().coerceIn(0, daily.dates.lastIndex)
                        selectedIdx = if (selectedIdx == idx) null else idx
                    }
                },
        ) {
            val leftPad = 124f
            val rightPad = 16f
            val topPad = 12f
            val ddH = 62f
            val gap = 22f
            val eqBottom = size.height - ddH - gap - 22f
            val eqH = (eqBottom - topPad).coerceAtLeast(60f)
            val plotW = (size.width - leftPad - rightPad).coerceAtLeast(10f)
            val span = (hi - lo).coerceAtLeast(1.0)
            val n = daily.dates.size

            fun xAt(i: Int): Float = leftPad + (i.toFloat() / (n - 1)) * plotW
            fun yEq(v: Double): Float = (topPad + ((hi - v) / span) * eqH).toFloat()
            val ddTop = eqBottom + 28f
            fun yDd(v: Double): Float = (ddTop + ((0.0 - v) / (0.0 - ddLo)) * ddH).toFloat()

            // Grid
            for (g in 0..3) {
                val frac = g / 3f
                val y = topPad + frac * eqH
                drawLine(c.line2, Offset(leftPad, y), Offset(leftPad + plotW, y), strokeWidth = 1f)
                drawContext.canvas.nativeCanvas.drawText(Formatters.compact(hi - frac * span), leftPad - 8f, y + 7f, axisPaint)
            }
            val y0 = yEq(0.0).coerceIn(topPad, eqBottom)
            drawLine(c.line, Offset(leftPad, y0), Offset(leftPad + plotW, y0), strokeWidth = 1.4f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(5f, 5f)))

            // Individual strategy lines
            if (showMembers) {
                daily.series.forEachIndexed { sIdx, s ->
                    val p = Path()
                    s.values.forEachIndexed { i, v ->
                        if (i == 0) p.moveTo(xAt(i), yEq(v)) else p.lineTo(xAt(i), yEq(v))
                    }
                    drawPath(p, color = PortfolioPalette[sIdx % PortfolioPalette.size].copy(alpha = 0.8f), style = Stroke(width = 2.0f))
                }
            }

            // Combined equity line (bold ink)
            val cp = Path()
            daily.combined.forEachIndexed { i, v ->
                if (i == 0) cp.moveTo(xAt(i), yEq(v)) else cp.lineTo(xAt(i), yEq(v))
            }
            drawPath(cp, color = c.ink, style = Stroke(width = 3.6f))

            // X dates
            listOf(0, n / 2, n - 1).distinct().forEach { idx ->
                drawContext.canvas.nativeCanvas.drawText(
                    fmtIsoShort(daily.dates[idx]),
                    xAt(idx).coerceIn(leftPad + 30f, size.width - 34f),
                    eqBottom + 19f,
                    datePaint,
                )
            }

            // Drawdown strip
            val ddLine = Path()
            val ddFill = Path()
            daily.drawdown.forEachIndexed { i, v ->
                val x = xAt(i)
                val y = yDd(v)
                if (i == 0) {
                    ddLine.moveTo(x, y)
                    ddFill.moveTo(x, ddTop)
                    ddFill.lineTo(x, y)
                } else {
                    ddLine.lineTo(x, y)
                    ddFill.lineTo(x, y)
                }
            }
            ddFill.lineTo(xAt(n - 1), ddTop)
            ddFill.close()
            drawPath(ddFill, color = c.down.copy(alpha = 0.22f))
            drawPath(ddLine, color = c.down, style = Stroke(width = 2.0f))
            drawContext.canvas.nativeCanvas.drawText("0", leftPad - 8f, ddTop + 6f, axisPaint)
            drawContext.canvas.nativeCanvas.drawText(Formatters.compact(ddLo / 1.15), leftPad - 8f, ddTop + ddH, axisPaint)

            // Crosshair
            selectedIdx?.let { idx ->
                val cx = xAt(idx)
                drawLine(c.ink2, Offset(cx, topPad), Offset(cx, ddTop + ddH), strokeWidth = 1.4f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(5f, 5f)))
            }
        }
    }
}

@Composable
fun HitMissBarRow(row: HitMissRowDto, modifier: Modifier = Modifier) {
    val c = TradingTheme.colors
    val total = max(1, row.hit + row.miss)
    val hitFrac = row.hit.toFloat() / total
    val net = row.profit + row.loss

    Column(
        modifier = modifier.fillMaxWidth().padding(vertical = 4.dp),
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = row.key,
                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium),
                color = c.ink,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Text(
                text = "${row.hit}W / ${row.miss}L · ${Formatters.rupees(net, 0, signed = true)}",
                style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                color = if (net > 0) c.up else if (net < 0) c.down else c.ink2,
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)).background(c.surface3),
        ) {
            if (hitFrac > 0f) {
                Box(modifier = Modifier.weight(hitFrac.coerceAtLeast(0.01f)).height(8.dp).background(c.up))
            }
            val missFrac = 1f - hitFrac
            if (missFrac > 0f) {
                Box(modifier = Modifier.weight(missFrac.coerceAtLeast(0.01f)).height(8.dp).background(c.amber))
            }
        }
    }
}

@Composable
fun MonthHeatmapGrid(months: List<MonthPnlDto>, modifier: Modifier = Modifier) {
    val c = TradingTheme.colors
    if (months.isEmpty()) return

    val byYear = remember(months) {
        val m = sortedMapOf<String, MutableMap<Int, Double>>()
        months.forEach { entry ->
            val parts = entry.month.split('-')
            if (parts.size == 2) {
                val yr = parts[0]
                val mo = parts[1].toIntOrNull() ?: return@forEach
                m.getOrPut(yr) { mutableMapOf() }[mo] = entry.pnl
            }
        }
        m
    }
    val maxAbs = remember(months) {
        (months.maxOfOrNull { abs(it.pnl) } ?: 1.0).coerceAtLeast(1.0)
    }

    Column(
        modifier = modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        // Header
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Year", style = MaterialTheme.typography.labelSmall, color = c.ink3, modifier = Modifier.width(44.dp))
            MonthLabels.forEach { ml ->
                Text(ml, style = MaterialTheme.typography.labelSmall, color = c.ink3, modifier = Modifier.width(54.dp))
            }
        }
        byYear.forEach { (yr, values) ->
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(yr, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = c.ink, modifier = Modifier.width(44.dp))
                for (mo in 1..12) {
                    val v = values[mo]
                    val bg = when {
                        v == null -> c.surface2
                        v > 0 -> c.up.copy(alpha = (0.16f + 0.55f * (v / maxAbs).toFloat()).coerceIn(0.16f, 0.72f))
                        v < 0 -> c.down.copy(alpha = (0.16f + 0.55f * (abs(v) / maxAbs).toFloat()).coerceIn(0.16f, 0.72f))
                        else -> c.surface3
                    }
                    Box(
                        modifier = Modifier
                            .width(54.dp)
                            .height(30.dp)
                            .clip(RoundedCornerShape(6.dp))
                            .background(bg),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = v?.let { Formatters.compact(it) } ?: "—",
                            style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                            color = c.ink,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
    }
}

@Composable
fun DayPnlCalendarGrid(days: List<DailyPnlDto>, modifier: Modifier = Modifier) {
    val c = TradingTheme.colors
    if (days.isEmpty()) return
    val maxAbs = remember(days) { (days.maxOfOrNull { abs(it.pnl) } ?: 1.0).coerceAtLeast(1.0) }
    var picked by remember(days) { mutableStateOf<DailyPnlDto?>(null) }

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        picked?.let { d ->
            Text(
                text = "${fmtIsoShort(d.date)}: ${Formatters.rupees(d.pnl, 0, signed = true)}",
                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle),
                color = if (d.pnl >= 0) c.up else c.down,
            )
        }
        val rows = remember(days) { days.takeLast(120).chunked(12) }
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            rows.forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    row.forEach { d ->
                        val alpha = (0.22f + 0.7f * (abs(d.pnl) / maxAbs).toFloat()).coerceIn(0.22f, 0.92f)
                        val color = when {
                            d.pnl > 0 -> c.up.copy(alpha = alpha)
                            d.pnl < 0 -> c.down.copy(alpha = alpha)
                            else -> c.surface3
                        }
                        Box(
                            modifier = Modifier
                                .size(22.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .background(color)
                                .pointerInput(d) {
                                    detectTapGestures { picked = if (picked == d) null else d }
                                },
                        )
                    }
                }
            }
        }
        Text(
            text = "Showing last ${min(days.size, 120)} trading days · Tap any square for exact P&L",
            style = MaterialTheme.typography.labelSmall,
            color = c.ink3,
        )
    }
}

@Composable
fun CorrelationMatrixCard(corr: CorrelationDto, modifier: Modifier = Modifier) {
    val c = TradingTheme.colors
    if (corr.names.size < 2) {
        Text("Add a second backtest to view daily P&L correlation.", style = MaterialTheme.typography.bodySmall, color = c.ink3)
        return
    }
    Column(
        modifier = modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
            Spacer(Modifier.width(96.dp))
            corr.names.forEachIndexed { idx, name ->
                Row(
                    modifier = Modifier.width(64.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Box(Modifier.size(7.dp).clip(CircleShape).background(PortfolioPalette[idx % PortfolioPalette.size]))
                    Text(name.take(7), style = MaterialTheme.typography.labelSmall, color = c.ink2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        corr.matrix.forEachIndexed { i, row ->
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                Row(
                    modifier = Modifier.width(96.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Box(Modifier.size(7.dp).clip(CircleShape).background(PortfolioPalette[i % PortfolioPalette.size]))
                    Text(corr.names.getOrElse(i) { "" }, style = MaterialTheme.typography.labelSmall, color = c.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                row.forEachIndexed { j, v ->
                    val bg = when {
                        i == j -> c.surface3
                        v == null -> c.surface2
                        v >= 0 -> c.down.copy(alpha = (abs(v).toFloat() * 0.45f).coerceAtMost(0.55f))
                        else -> c.up.copy(alpha = (abs(v).toFloat() * 0.45f).coerceAtMost(0.55f))
                    }
                    Surface(
                        color = bg,
                        shape = RoundedCornerShape(6.dp),
                        modifier = Modifier.width(64.dp).height(30.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Text(
                                text = if (i == j) "1.00" else v?.let { Formatters.number(it, 2) } ?: "—",
                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle),
                                color = c.ink,
                            )
                        }
                    }
                }
            }
        }
        Text(
            text = "Green = offsetting (lower risk). Red = move together.",
            style = MaterialTheme.typography.labelSmall,
            color = c.ink3,
        )
    }
}
