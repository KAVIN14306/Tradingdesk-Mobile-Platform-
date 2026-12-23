package com.example.ui.backtest

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.api.BacktestResultDto
import com.example.data.api.BacktestTxnDto
import com.example.data.repository.BacktestDetail
import com.example.data.repository.BacktestRepository
import com.example.ui.components.BannerTone
import com.example.ui.components.EmptyPlaceholder
import com.example.ui.components.StatusBanner
import com.example.ui.components.StatusPill
import com.example.ui.theme.TabularNumberStyle
import com.example.ui.theme.TradingTheme
import kotlinx.coroutines.launch

private val WeekdayChips = listOf(1 to "Mon", 2 to "Tue", 3 to "Wed", 4 to "Thu", 5 to "Fri")
private const val TXN_PAGE_SIZE = 20

@Composable
fun ResultsScreen(
    runId: String,
    serverBaseUrl: String,
    backtestRepository: BacktestRepository,
    onBack: () -> Unit,
    onCopyEdit: (String, StrategyDef) -> Unit,
    onDeployForward: ((String, String) -> Unit)? = null,
    onShowMessage: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val scope = rememberCoroutineScope()

    var detail by remember(runId) { mutableStateOf<BacktestDetail?>(null) }
    var activeResult by remember(runId) { mutableStateOf<BacktestResultDto?>(null) }
    var loading by remember(runId) { mutableStateOf(true) }
    var error by remember(runId) { mutableStateOf<String?>(null) }
    var busy by remember(runId) { mutableStateOf(false) }

    var selectedWeekdays by remember(runId) { mutableStateOf(emptySet<Int>()) }
    var slippageText by remember(runId) { mutableStateOf("0") }
    var dowMode by remember { mutableStateOf("weekdayEntry") }
    var showRenameDialog by remember { mutableStateOf(false) }
    var renameDraft by remember { mutableStateOf("") }
    var showDetailsDialog by remember { mutableStateOf(false) }
    var expandedTxnId by remember { mutableStateOf<Int?>(null) }
    var txnPage by remember { mutableIntStateOf(0) }

    LaunchedEffect(runId, serverBaseUrl) {
        loading = true
        error = null
        backtestRepository.getBacktestDetail(serverBaseUrl, runId)
            .onSuccess { d ->
                detail = d
                activeResult = d.result
                slippageText = d.def?.slippagePct?.toString() ?: "0"
                loading = false
            }
            .onFailure { err ->
                error = backtestRepository.readableError(err)
                loading = false
            }
    }

    // Apply weekday filter via backend /filter
    LaunchedEffect(selectedWeekdays, detail?.id) {
        val d = detail ?: return@LaunchedEffect
        if (selectedWeekdays.isEmpty()) {
            activeResult = d.result
            return@LaunchedEffect
        }
        backtestRepository.filterBacktest(serverBaseUrl, d.id, selectedWeekdays.sorted(), null)
            .onSuccess { activeResult = it }
            .onFailure { onShowMessage(backtestRepository.readableError(it)) }
    }

    Column(modifier = modifier.fillMaxSize().background(c.bg)) {
        // Header bar
        Surface(color = c.surface, modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = onBack, modifier = Modifier.testTag("results_back_button")) {
                    Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Back", tint = c.ink)
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = detail?.name ?: "Backtest Result",
                        style = MaterialTheme.typography.titleMedium,
                        color = c.ink,
                        maxLines = 1,
                    )
                    activeResult?.meta?.let { m ->
                        Text(
                            text = "${m.underlying} · ${intervalLabel(m.interval)} · ${m.from} to ${m.to}",
                            style = MaterialTheme.typography.labelSmall,
                            color = c.ink3,
                            maxLines = 1,
                        )
                    }
                }
                detail?.let { d ->
                    IconButton(onClick = { renameDraft = d.name; showRenameDialog = true }) {
                        Icon(Icons.Outlined.Edit, contentDescription = "Rename", tint = c.ink2, modifier = Modifier.size(20.dp))
                    }
                    if (d.def != null) {
                        IconButton(onClick = { onCopyEdit("${d.name} copy", d.def) }) {
                            Icon(Icons.Outlined.ContentCopy, contentDescription = "Copy and edit", tint = c.ink2, modifier = Modifier.size(20.dp))
                        }
                    }
                    if (d.kind != "pine" && onDeployForward != null) {
                        IconButton(
                            onClick = { onDeployForward(d.id, d.name) },
                            modifier = Modifier.testTag("results_deploy_forward_button"),
                        ) {
                            Icon(Icons.Outlined.PlayArrow, contentDescription = "Deploy Forward", tint = c.accent, modifier = Modifier.size(22.dp))
                        }
                    }
                    IconButton(onClick = { showDetailsDialog = true }) {
                        Icon(Icons.Outlined.Info, contentDescription = "Details", tint = c.ink2, modifier = Modifier.size(20.dp))
                    }
                }
            }
        }
        HorizontalDivider(color = c.line)

        when {
            loading -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = c.accent, strokeWidth = 2.5.dp)
            }
            error != null -> Box(Modifier.fillMaxSize().padding(16.dp), contentAlignment = Alignment.Center) {
                StatusBanner(text = error!!, tone = BannerTone.ERROR, actionLabel = "Back", onAction = onBack)
            }
            activeResult != null -> {
                val res = activeResult!!
                val s = res.summary
                val b = res.breakdown
                val meta = res.meta ?: detail?.result?.meta

                val txns = res.transactions
                val pageCount = ((txns.size + TXN_PAGE_SIZE - 1) / TXN_PAGE_SIZE).coerceAtLeast(1)
                val safePage = txnPage.coerceIn(0, pageCount - 1)
                val pageTxns = txns.drop(safePage * TXN_PAGE_SIZE).take(TXN_PAGE_SIZE)

                val cumMap = remember(txns) {
                    var sum = 0.0
                    txns.associate { t ->
                        sum += t.pnl
                        t.id to sum
                    }
                }

                LazyColumn(
                    modifier = Modifier.fillMaxSize().padding(horizontal = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item { Spacer(Modifier.height(2.dp)) }

                    if (selectedWeekdays.isNotEmpty()) {
                        item {
                            StatusBanner(
                                text = "Filtered view (not saved). Clear weekday chips to restore full run.",
                                tone = BannerTone.WARNING,
                                actionLabel = "Clear",
                                onAction = { selectedWeekdays = emptySet() },
                            )
                        }
                    }

                    // Hero summary
                    item {
                        SectionCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column {
                                    Text("Net P&L (after charges)", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                                    Text(
                                        text = Formatters.rupees(s.net, 0, signed = true),
                                        style = MaterialTheme.typography.headlineMedium.merge(TabularNumberStyle),
                                        color = if (s.net >= 0) c.up else c.down,
                                    )
                                }
                                Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    StatusPill(
                                        label = "${Formatters.number(s.returnPct, 1)}% ret",
                                        dotColor = if (s.returnPct >= 0) c.up else c.down,
                                        backgroundColor = if (s.returnPct >= 0) c.upSoft else c.downSoft,
                                        textColor = if (s.returnPct >= 0) c.up else c.down,
                                    )
                                    if (meta?.dataSource == "demo") {
                                        Text("Simulated prices", style = MaterialTheme.typography.labelSmall, color = c.amber)
                                    }
                                }
                            }
                            HorizontalDivider(color = c.line2, modifier = Modifier.padding(vertical = 4.dp))
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                MiniStat("Trades", "${s.trades}")
                                MiniStat("Win rate", "${Formatters.number(s.winRate, 1)}%", if (s.winRate >= 50) c.up else c.down)
                                MiniStat("Max DD", Formatters.rupees(-s.maxDrawdown, 0), c.down)
                                MiniStat("PF", s.profitFactor?.let { Formatters.number(it, 2) } ?: "∞")
                            }
                        }
                    }

                    // Slippage rerun & weekday filter bar
                    item {
                        SectionCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                OutlinedTextField(
                                    value = slippageText,
                                    onValueChange = { slippageText = it },
                                    label = { Text("Slippage %") },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                    modifier = Modifier.weight(1f),
                                )
                                Button(
                                    onClick = {
                                        val d = detail ?: return@Button
                                        val slip = slippageText.toDoubleOrNull()?.coerceIn(0.0, 5.0) ?: 0.0
                                        scope.launch {
                                            busy = true
                                            backtestRepository.rerunWithSlippage(serverBaseUrl, d.id, slip)
                                                .onSuccess { r ->
                                                    detail = d.copy(result = r)
                                                    activeResult = r
                                                    selectedWeekdays = emptySet()
                                                    onShowMessage("Recalculated at $slip% slippage")
                                                }
                                                .onFailure { onShowMessage(backtestRepository.readableError(it)) }
                                            busy = false
                                        }
                                    },
                                    enabled = !busy,
                                    modifier = Modifier.height(48.dp),
                                ) {
                                    Text(if (busy) "…" else "Recalc")
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                WeekdayChips.forEach { (num, lbl) ->
                                    val on = num in selectedWeekdays
                                    FilterChip(
                                        selected = on,
                                        onClick = {
                                            selectedWeekdays = if (on) selectedWeekdays - num else selectedWeekdays + num
                                        },
                                        label = { Text(lbl) },
                                    )
                                }
                            }
                        }
                    }

                    // Equity curve
                    item {
                        SectionCard {
                            Text("Equity curve", style = MaterialTheme.typography.titleMedium, color = c.ink)
                            if (s.trades > 0 && res.curve.size >= 2) {
                                EquityCurveCanvas(curve = res.curve)
                            } else {
                                EmptyPlaceholder(
                                    icon = Icons.Outlined.Info,
                                    title = "No trades in this period",
                                    subtitle = "Widen the date range or relax entry rules.",
                                )
                            }
                        }
                    }

                    if (s.trades > 0) {
                        // Detailed KPIs grid
                        item {
                            SectionCard {
                                Text("Statistics", style = MaterialTheme.typography.titleMedium, color = c.ink)
                                KpiPairRow("Win : Loss", s.winLossRatio, "Risk / trade", "${Formatters.number(s.riskPerTradePct, 2)}%")
                                KpiPairRow("Avg profit", Formatters.rupees(s.avgProfit, 0), "Avg loss", Formatters.rupees(kotlin.math.abs(s.avgLoss), 0), c.up, c.down)
                                KpiPairRow("Max profit", Formatters.rupees(s.maxProfit, 0), "Max loss", Formatters.rupees(kotlin.math.abs(s.maxLoss), 0), c.up, c.down)
                                KpiPairRow("Win streak", "${s.winStreak}", "Loss streak", "${s.lossStreak}")
                                KpiPairRow("DD days", "${s.drawdownDays}", "Expectancy", Formatters.rupees(s.expectancy, 0, signed = true), c.ink, if (s.expectancy >= 0) c.up else c.down)
                                KpiPairRow("Gross P&L", Formatters.rupees(s.gross, 0, signed = true), "Charges", Formatters.rupees(s.charges, 0))
                                KpiPairRow("Sharpe", Formatters.number(s.sharpe, 2), "Trading days", "${s.tradingDays}")
                            }
                        }

                        // Breakdown analytics
                        item {
                            SectionCard {
                                Text("Breakdowns", style = MaterialTheme.typography.titleMedium, color = c.ink)
                                if (b.tradeTypes.isNotEmpty()) {
                                    Text("Trade type", style = MaterialTheme.typography.labelMedium, color = c.ink2)
                                    b.tradeTypes.forEach { HitMissBarRow(it) }
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text("Day of week", style = MaterialTheme.typography.labelMedium, color = c.ink2)
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        FilterChip(selected = dowMode == "weekdayEntry", onClick = { dowMode = "weekdayEntry" }, label = { Text("Entry") })
                                        FilterChip(selected = dowMode == "weekdayExit", onClick = { dowMode = "weekdayExit" }, label = { Text("Exit") })
                                    }
                                }
                                val dowList = if (dowMode == "weekdayEntry") b.weekdayEntry else b.weekdayExit
                                dowList.forEach { HitMissBarRow(it) }
                                if (b.years.isNotEmpty()) {
                                    Text("By year", style = MaterialTheme.typography.labelMedium, color = c.ink2)
                                    b.years.forEach { HitMissBarRow(it) }
                                }
                            }
                        }

                        if (b.months.isNotEmpty()) {
                            item {
                                SectionCard {
                                    Text("Monthly P&L", style = MaterialTheme.typography.titleMedium, color = c.ink)
                                    MonthHeatmapGrid(months = b.months)
                                }
                            }
                        }

                        if (res.dailyPnl.isNotEmpty()) {
                            item {
                                SectionCard {
                                    Text("Day-wise P&L", style = MaterialTheme.typography.titleMedium, color = c.ink)
                                    DayPnlCalendarGrid(days = res.dailyPnl)
                                }
                            }
                        }

                        // Transactions list
                        item {
                            Text("Transactions (${txns.size})", style = MaterialTheme.typography.titleMedium, color = c.ink)
                        }
                        items(pageTxns.size) { idx ->
                            val t = pageTxns[idx]
                            TxnExpandCard(
                                txn = t,
                                cumPnl = cumMap[t.id] ?: t.pnl,
                                expanded = expandedTxnId == t.id,
                                onToggle = { expandedTxnId = if (expandedTxnId == t.id) null else t.id },
                            )
                        }
                        if (pageCount > 1) {
                            item {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    OutlinedButton(onClick = { txnPage = (safePage - 1).coerceAtLeast(0) }, enabled = safePage > 0, modifier = Modifier.height(48.dp)) { Text("Prev") }
                                    Text("Page ${safePage + 1} / $pageCount", style = MaterialTheme.typography.labelMedium, color = c.ink2)
                                    OutlinedButton(onClick = { txnPage = (safePage + 1).coerceAtMost(pageCount - 1) }, enabled = safePage < pageCount - 1, modifier = Modifier.height(48.dp)) { Text("Next") }
                                }
                            }
                        }
                    }

                    // Rules used
                    meta?.rules?.takeIf { it.isNotEmpty() }?.let { rules ->
                        item {
                            SectionCard {
                                Text("Rules used", style = MaterialTheme.typography.titleMedium, color = c.ink)
                                rules.forEach { r ->
                                    Text(r.name, style = MaterialTheme.typography.titleSmall, color = c.ink)
                                    Text(
                                        text = "Entry: ${r.entry ?: "window start"} · Exit: ${r.exit ?: "window end"}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = c.ink2,
                                    )
                                }
                            }
                        }
                    }

                    item { Spacer(Modifier.height(16.dp)) }
                }
            }
        }
    }

    if (showRenameDialog && detail != null) {
        AlertDialog(
            onDismissRequest = { showRenameDialog = false },
            title = { Text("Rename run") },
            text = {
                OutlinedTextField(
                    value = renameDraft,
                    onValueChange = { renameDraft = it },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                Button(onClick = {
                    val d = detail!!
                    val next = renameDraft.trim()
                    if (next.isNotEmpty()) {
                        scope.launch {
                            backtestRepository.patchBacktest(serverBaseUrl, d.id, name = next, folder = null)
                                .onSuccess {
                                    detail = d.copy(name = next)
                                    onShowMessage("Renamed")
                                }
                        }
                    }
                    showRenameDialog = false
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { showRenameDialog = false }) { Text("Cancel") } },
        )
    }

    if (showDetailsDialog && detail != null) {
        val meta = activeResult?.meta ?: detail?.result?.meta
        AlertDialog(
            onDismissRequest = { showDetailsDialog = false },
            title = { Text("Run details") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Type: ${if (detail!!.kind == "pine") "TradingView Pine" else "Indicator strategy"}")
                    Text("Folder: ${detail!!.folder}")
                    Text("Underlying: ${meta?.underlying ?: "—"}")
                    Text("Period: ${meta?.from ?: "—"} to ${meta?.to ?: "—"}")
                    Text("Days / Bars: ${meta?.days ?: 0} / ${meta?.bars ?: 0}")
                    meta?.runMs?.let { Text("Runtime: ${Formatters.number(it / 1000.0, 2)}s") }
                    meta?.notes?.take(3)?.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall) }
                }
            },
            confirmButton = { TextButton(onClick = { showDetailsDialog = false }) { Text("Close") } },
        )
    }
}

@Composable
private fun SectionCard(content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
    val c = TradingTheme.colors
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp), content = content)
    }
}

@Composable
private fun MiniStat(label: String, value: String, color: Color? = null) {
    val c = TradingTheme.colors
    Column {
        Text(label, style = MaterialTheme.typography.labelSmall, color = c.ink3)
        Text(
            text = value,
            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle),
            color = color ?: c.ink,
        )
    }
}

@Composable
private fun KpiPairRow(
    l1: String,
    v1: String,
    l2: String,
    v2: String,
    c1: Color? = null,
    c2: Color? = null,
) {
    val c = TradingTheme.colors
    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(modifier = Modifier.weight(1f)) {
            Text(l1, style = MaterialTheme.typography.labelSmall, color = c.ink3)
            Text(v1, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle), color = c1 ?: c.ink)
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(l2, style = MaterialTheme.typography.labelSmall, color = c.ink3)
            Text(v2, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle), color = c2 ?: c.ink)
        }
    }
}

@Composable
private fun TxnExpandCard(
    txn: BacktestTxnDto,
    cumPnl: Double,
    expanded: Boolean,
    onToggle: () -> Unit,
) {
    val c = TradingTheme.colors
    Surface(
        modifier = Modifier.fillMaxWidth().clickable { onToggle() },
        shape = RoundedCornerShape(10.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("#${txn.id} · ${txn.reason}", style = MaterialTheme.typography.titleSmall, color = c.ink)
                    Text("${Formatters.istDateTime(txn.entryTs)} → ${Formatters.istTime(txn.exitTs)}", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text(
                        text = Formatters.rupees(txn.pnl, 0, signed = true),
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle),
                        color = if (txn.pnl >= 0) c.up else c.down,
                    )
                    Text("Cum ${Formatters.compact(cumPnl)}", style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = c.ink3)
                }
                Spacer(Modifier.width(4.dp))
                Icon(if (expanded) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, contentDescription = null, tint = c.ink3)
            }
            if (expanded) {
                HorizontalDivider(color = c.line2)
                txn.legs.forEach { leg ->
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("${leg.side} ${leg.qty} ${leg.label}", style = MaterialTheme.typography.bodySmall, color = c.ink)
                            Text("${Formatters.number(leg.entry, 2)} → ${Formatters.number(leg.exit, 2)} · ${leg.reason.orEmpty()}", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                        }
                        Text(
                            text = Formatters.rupees(leg.pnl, 0, signed = true),
                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle),
                            color = if (leg.pnl >= 0) c.up else c.down,
                        )
                    }
                }
                Text(
                    text = "Gross ${Formatters.rupees(txn.gross, 0, signed = true)} · Charges ${Formatters.rupees(txn.charges, 0)} · Spot ${Formatters.number(txn.entrySpot, 1)} → ${Formatters.number(txn.exitSpot, 1)}",
                    style = MaterialTheme.typography.labelSmall,
                    color = c.ink3,
                )
            }
        }
    }
}
