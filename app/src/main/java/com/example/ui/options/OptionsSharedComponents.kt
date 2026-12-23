package com.example.ui.options

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.api.OptionChainRow
import com.example.data.api.OptionChainSummary
import com.example.data.api.UnderlyingItem
import com.example.data.repository.OptionsRepository
import com.example.ui.theme.TabularNumberStyle
import com.example.ui.theme.TradingTheme
import kotlinx.coroutines.delay
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

// --- Underlying Search Picker Sheet ---

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun UnderlyingPickerSheet(
    serverBaseUrl: String,
    optionsRepository: OptionsRepository,
    selectedKey: String,
    onSelect: (UnderlyingItem) -> Unit,
    onDismiss: () -> Unit,
) {
    val c = TradingTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var query by remember { mutableStateOf("") }
    var items by remember { mutableStateOf<List<UnderlyingItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(query, serverBaseUrl) {
        if (query.isNotEmpty()) delay(200)
        loading = true
        error = null
        optionsRepository.getUnderlyings(serverBaseUrl, query)
            .onSuccess {
                items = it
                loading = false
            }
            .onFailure {
                error = optionsRepository.readableError(it)
                loading = false
            }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = c.surface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "Select underlying",
                style = MaterialTheme.typography.titleLarge,
                color = c.ink,
            )
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("Search index or stock (e.g. NIFTY, RELIANCE)") },
                leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null, modifier = Modifier.size(20.dp)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("underlying_search_input"),
            )

            when {
                loading -> Box(
                    modifier = Modifier.fillMaxWidth().height(160.dp),
                    contentAlignment = Alignment.Center,
                ) { CircularProgressIndicator(color = c.accent, strokeWidth = 2.5.dp) }
                error != null -> Text(error.orEmpty(), style = MaterialTheme.typography.bodySmall, color = c.down)
                items.isEmpty() -> Text("No matching underlyings.", style = MaterialTheme.typography.bodyMedium, color = c.ink3)
                else -> LazyColumn(
                    modifier = Modifier.fillMaxWidth().heightIn(max = 360.dp),
                ) {
                    items(items, key = { "${it.type}_${it.key}" }) { item ->
                        val active = item.key.equals(selectedKey, ignoreCase = true)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .background(if (active) c.accentSoft else c.surface)
                                .clickable {
                                    onSelect(item)
                                    onDismiss()
                                }
                                .padding(horizontal = 12.dp, vertical = 14.dp)
                                .testTag("underlying_item_${item.key.lowercase()}"),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = item.name,
                                    style = MaterialTheme.typography.titleSmall,
                                    color = if (active) c.accent else c.ink,
                                )
                                Text(
                                    text = "${item.key} · ${item.type}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = c.ink3,
                                )
                            }
                            Text(
                                text = "Lot ${item.lot}",
                                style = MaterialTheme.typography.labelMedium.merge(TabularNumberStyle),
                                color = c.ink2,
                            )
                        }
                        HorizontalDivider(color = c.line2)
                    }
                }
            }
        }
    }
}

// --- OI Balance (7 strikes around ATM, exact port of web/src/components/OiBalance.jsx) ---

private data class OiBalanceLine(
    val strike: Double,
    val ceTag: String,
    val peTag: String,
    val ceOi: Double,
    val peOi: Double,
    val ceChg: Double,
    val peChg: Double,
)

private data class OiBalanceResult(
    val lines: List<OiBalanceLine>,
    val ceTotal: Double,
    val peTotal: Double,
    val ceChg: Double,
    val peChg: Double,
    val ratio: Double?,
    val diffPct: Double,
    val view: String,
    val complete: Boolean,
)

private fun computeOiBalance(rows: List<OptionChainRow>, atm: Double): OiBalanceResult? {
    if (rows.isEmpty()) return null
    val n = 3
    var idx = rows.indexOfFirst { abs(it.strike - atm) < 1e-6 }
    if (idx < 0) {
        idx = rows.indices.minByOrNull { abs(rows[it].strike - atm) } ?: 0
    }
    val start = max(0, idx - n)
    val end = min(rows.lastIndex, idx + n)
    val pick = rows.subList(start, end + 1)
    val atmOffset = min(n, idx)

    fun tag(pos: Int, itmBelow: Boolean): String {
        val d = pos - atmOffset
        return when {
            d == 0 -> "ATM"
            (d < 0) == itmBelow -> "ITM${abs(d)}"
            else -> "OTM${abs(d)}"
        }
    }

    val lines = pick.mapIndexed { pos, r ->
        OiBalanceLine(
            strike = r.strike,
            ceTag = tag(pos, itmBelow = true),
            peTag = tag(pos, itmBelow = false),
            ceOi = r.CE?.oi ?: 0.0,
            peOi = r.PE?.oi ?: 0.0,
            ceChg = r.CE?.oiChange ?: 0.0,
            peChg = r.PE?.oiChange ?: 0.0,
        )
    }
    val ce = lines.sumOf { it.ceOi }
    val pe = lines.sumOf { it.peOi }
    val ceChg = lines.sumOf { it.ceChg }
    val peChg = lines.sumOf { it.peChg }
    val d = if (ce + pe > 0.0) ((ce - pe) / ((ce + pe) / 2.0)) * 100.0 else 0.0
    val a = abs(d)
    val side = if (d > 0.0) "call" else "put"
    val view = when {
        ce + pe <= 0.0 -> "none"
        a < 2.0 -> "balanced"
        a < 5.0 -> "weak $side"
        a < 10.0 -> "moderate $side"
        else -> "strong $side"
    }
    return OiBalanceResult(
        lines = lines,
        ceTotal = ce,
        peTotal = pe,
        ceChg = ceChg,
        peChg = peChg,
        ratio = if (ce > 0.0) pe / ce else null,
        diffPct = d,
        view = view,
        complete = lines.size == n * 2 + 1,
    )
}

@Composable
fun OiBalanceCard(
    rows: List<OptionChainRow>,
    atm: Double,
    perLot: Int,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val b = remember(rows, atm) { computeOiBalance(rows, atm) } ?: return
    var expanded by remember { mutableStateOf(false) }

    val (label, toneColor, toneBg, explanation) = when {
        b.view == "none" -> listOf(
            "No data",
            c.ink2,
            c.surface3,
            "Open interest is not available for these strikes yet.",
        )
        b.view == "balanced" -> listOf(
            "Balanced",
            c.ink2,
            c.surface3,
            "Call and put OI are within 2% of each other, so neither side is clearly ahead.",
        )
        else -> {
            val parts = b.view.split(" ")
            val lvl = parts[0].replaceFirstChar { it.uppercase() }
            val side = parts[1]
            if (side == "call") {
                listOf(
                    "$lvl Call OI",
                    c.down,
                    c.downSoft,
                    "Call OI is higher, usually meaning call writers are capping levels above.",
                )
            } else {
                listOf(
                    "$lvl Put OI",
                    c.up,
                    c.upSoft,
                    "Put OI is higher, usually meaning put writers are defending levels below.",
                )
            }
        }
    }

    val div = if (perLot > 0) perLot.toDouble() else 1.0
    val callShare = if (b.ceTotal + b.peTotal > 0.0) {
        (b.ceTotal / (b.ceTotal + b.peTotal)).toFloat().coerceIn(0f, 1f)
    } else 0.5f

    Surface(
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "OI balance (7 strikes)",
                    style = MaterialTheme.typography.titleSmall,
                    color = c.ink,
                )
                Text(
                    text = label as String,
                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = toneColor as androidx.compose.ui.graphics.Color,
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(toneBg as androidx.compose.ui.graphics.Color)
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column {
                    Text("Call OI", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                    Text(
                        text = Formatters.compact(b.ceTotal / div),
                        style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle),
                        color = c.call,
                    )
                    Text(
                        text = "${if (b.ceChg > 0) "+" else ""}${Formatters.compact(b.ceChg / div)} today",
                        style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                        color = if (b.ceChg > 0) c.up else if (b.ceChg < 0) c.down else c.ink3,
                    )
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text("Put OI", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                    Text(
                        text = Formatters.compact(b.peTotal / div),
                        style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle),
                        color = c.put,
                    )
                    Text(
                        text = "${if (b.peChg > 0) "+" else ""}${Formatters.compact(b.peChg / div)} today",
                        style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                        color = if (b.peChg > 0) c.up else if (b.peChg < 0) c.down else c.ink3,
                    )
                }
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(8.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(c.surface3),
            ) {
                if (callShare > 0f) {
                    Box(modifier = Modifier.weight(callShare).fillMaxHeight().background(c.call))
                }
                if (1f - callShare > 0f) {
                    Box(modifier = Modifier.weight(1f - callShare).fillMaxHeight().background(c.put))
                }
            }

            Text(
                text = "OI diff ${if (b.diffPct > 0) "+" else ""}${Formatters.number(b.diffPct, 1)}%" +
                    (b.ratio?.let { " · PCR ${Formatters.number(it, 2)}" }.orEmpty()) +
                    " · ${explanation as String}",
                style = MaterialTheme.typography.bodySmall,
                color = c.ink2,
            )

            TextButton(
                onClick = { expanded = !expanded },
                modifier = Modifier.height(48.dp).testTag("oib_toggle_details"),
            ) {
                Text(if (expanded) "Hide strike details" else "Show strike details")
                Spacer(Modifier.width(4.dp))
                Icon(
                    imageVector = if (expanded) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
            }

            if (expanded) {
                HorizontalDivider(color = c.line2)
                Row(modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                    Text("Strike", Modifier.weight(1.2f), style = MaterialTheme.typography.labelSmall, color = c.ink3)
                    Text("CE", Modifier.weight(0.9f), style = MaterialTheme.typography.labelSmall, color = c.ink3)
                    Text("Call OI", Modifier.weight(1.2f), textAlign = TextAlign.End, style = MaterialTheme.typography.labelSmall, color = c.ink3)
                    Text("PE", Modifier.weight(0.9f), textAlign = TextAlign.Center, style = MaterialTheme.typography.labelSmall, color = c.ink3)
                    Text("Put OI", Modifier.weight(1.2f), textAlign = TextAlign.End, style = MaterialTheme.typography.labelSmall, color = c.ink3)
                }
                b.lines.forEach { l ->
                    val isAtm = l.ceTag == "ATM"
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(if (isAtm) c.accentSoft else c.surface)
                            .padding(vertical = 4.dp),
                    ) {
                        Text(
                            Formatters.strike(l.strike),
                            Modifier.weight(1.2f),
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = if (isAtm) FontWeight.Bold else FontWeight.Medium).merge(TabularNumberStyle),
                            color = c.ink,
                        )
                        Text(l.ceTag, Modifier.weight(0.9f), style = MaterialTheme.typography.labelSmall, color = c.ink2)
                        Text(Formatters.compact(l.ceOi / div), Modifier.weight(1.2f), textAlign = TextAlign.End, style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = c.call)
                        Text(l.peTag, Modifier.weight(0.9f), textAlign = TextAlign.Center, style = MaterialTheme.typography.labelSmall, color = c.ink2)
                        Text(Formatters.compact(l.peOi / div), Modifier.weight(1.2f), textAlign = TextAlign.End, style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = c.put)
                    }
                }
            }
        }
    }
}

// --- Interactive OI / Change in OI Canvas Chart ---

@Composable
fun OiBarChartCard(
    rows: List<OptionChainRow>,
    atm: Double,
    summary: OptionChainSummary,
    isChangeMetric: Boolean,
    perLot: Int,
    basis: String,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    var selectedIdx by remember(rows, isChangeMetric) {
        mutableIntStateOf(rows.indexOfFirst { abs(it.strike - atm) < 1e-6 }.coerceAtLeast(0))
    }
    val div = if (perLot > 0) perLot.toDouble() else 1.0
    val data = remember(rows, isChangeMetric) {
        rows.map { r ->
            Triple(
                r.strike,
                if (isChangeMetric) (r.CE?.oiChange ?: 0.0) else (r.CE?.oi ?: 0.0),
                if (isChangeMetric) (r.PE?.oiChange ?: 0.0) else (r.PE?.oi ?: 0.0),
            )
        }
    }
    val maxVal = remember(data) {
        max(1.0, data.maxOfOrNull { max(abs(it.second), abs(it.third)) } ?: 1.0)
    }
    val minVal = remember(data, isChangeMetric) {
        if (isChangeMetric) min(0.0, data.minOfOrNull { min(it.second, it.third) } ?: 0.0) else 0.0
    }
    val selected = data.getOrNull(selectedIdx)

    Surface(
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (isChangeMetric) "Change in OI by strike" else "Open interest by strike",
                    style = MaterialTheme.typography.titleSmall,
                    color = c.ink,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Box(Modifier.size(10.dp).clip(RoundedCornerShape(2.dp)).background(c.call))
                        Text("Calls", style = MaterialTheme.typography.labelSmall, color = c.ink2)
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Box(Modifier.size(10.dp).clip(RoundedCornerShape(2.dp)).background(c.put))
                        Text("Puts", style = MaterialTheme.typography.labelSmall, color = c.ink2)
                    }
                }
            }

            selected?.let { (st, ceV, peV) ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(8.dp))
                        .background(c.surface2)
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = "Strike ${Formatters.strike(st)}${if (abs(st - atm) < 1e-6) " (ATM)" else ""}",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle),
                        color = c.ink,
                    )
                    Text(
                        text = "CE ${Formatters.compact(ceV / div)}",
                        style = MaterialTheme.typography.labelMedium.merge(TabularNumberStyle),
                        color = c.call,
                    )
                    Text(
                        text = "PE ${Formatters.compact(peV / div)}",
                        style = MaterialTheme.typography.labelMedium.merge(TabularNumberStyle),
                        color = c.put,
                    )
                }
            }

            Canvas(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(220.dp)
                    .pointerInput(data) {
                        detectTapGestures { offset ->
                            if (data.isNotEmpty() && size.width > 0) {
                                val slotW = size.width.toFloat() / data.size
                                selectedIdx = (offset.x / slotW).toInt().coerceIn(0, data.lastIndex)
                            }
                        }
                    },
            ) {
                if (data.isEmpty()) return@Canvas
                val span = (maxVal - minVal).coerceAtLeast(1.0)
                val zeroY = ((maxVal / span) * size.height).toFloat().coerceIn(4f, size.height - 4f)
                val slotW = size.width / data.size
                val barW = ((slotW * 0.72f) / 2f).coerceAtLeast(2f)
                val gap = (slotW - barW * 2f) / 2f

                // Baseline
                drawLine(
                    color = c.line,
                    start = Offset(0f, zeroY),
                    end = Offset(size.width, zeroY),
                    strokeWidth = 1.5f,
                )

                data.forEachIndexed { idx, (strike, ceV, peV) ->
                    val x0 = idx * slotW
                    val isAtm = abs(strike - atm) < 1e-6
                    val isSel = idx == selectedIdx

                    if (isSel) {
                        drawRect(
                            color = c.accentSoft,
                            topLeft = Offset(x0, 0f),
                            size = Size(slotW, size.height),
                        )
                    } else if (isAtm) {
                        drawLine(
                            color = c.accent.copy(alpha = 0.45f),
                            start = Offset(x0 + slotW / 2f, 0f),
                            end = Offset(x0 + slotW / 2f, size.height),
                            strokeWidth = 1.5f,
                            pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f)),
                        )
                    }

                    fun drawBar(v: Double, left: Float, color: androidx.compose.ui.graphics.Color) {
                        val y = (((maxVal - v) / span) * size.height).toFloat()
                        val top = min(y, zeroY)
                        val h = max(2f, abs(y - zeroY))
                        drawRoundRect(
                            color = color.copy(alpha = if (isSel) 1f else 0.78f),
                            topLeft = Offset(left, top),
                            size = Size(barW, h),
                            cornerRadius = CornerRadius(2f, 2f),
                        )
                    }
                    drawBar(ceV, x0 + gap, c.call)
                    drawBar(peV, x0 + gap + barW, c.put)
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = data.firstOrNull()?.first?.let { Formatters.strike(it) }.orEmpty(),
                    style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                    color = c.ink3,
                )
                Text(
                    text = "Tap any bar · Max pain ${Formatters.strike(summary.maxPain)}",
                    style = MaterialTheme.typography.labelSmall,
                    color = c.ink3,
                )
                Text(
                    text = data.lastOrNull()?.first?.let { Formatters.strike(it) }.orEmpty(),
                    style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                    color = c.ink3,
                )
            }
            if (basis.isNotBlank()) {
                Text(basis, style = MaterialTheme.typography.labelSmall, color = c.ink3)
            }
        }
    }
}
