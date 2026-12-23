package com.example.ui.forward

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Science
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.api.ForwardOpenCaseDto
import com.example.ui.backtest.EquityCurveCanvas
import com.example.ui.components.BannerTone
import com.example.ui.components.EmptyPlaceholder
import com.example.ui.components.StatusBanner
import com.example.ui.components.StatusPill
import com.example.ui.theme.TabularNumberStyle
import com.example.ui.theme.TradingTheme

@Composable
fun ForwardListScreen(
    serverBaseUrl: String,
    viewModel: ForwardViewModel,
    onOpenDetail: (String) -> Unit,
    onOpenBacktest: () -> Unit,
    onOpenRuns: () -> Unit,
    onShowMessage: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val state by viewModel.listState.collectAsState()

    DisposableEffect(serverBaseUrl) {
        viewModel.startListPolling(serverBaseUrl)
        onDispose { viewModel.stopListPolling() }
    }

    LaunchedEffect(state.lastMessage) {
        val msg = state.lastMessage ?: return@LaunchedEffect
        onShowMessage(msg)
        viewModel.clearMessage()
    }

    Column(modifier = modifier.fillMaxSize().background(c.bg)) {
        Surface(color = c.surface, modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Forward Tests", style = MaterialTheme.typography.titleLarge, color = c.ink)
                    Text(
                        text = "Live virtual runs mirroring backtest logic",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.ink3,
                    )
                }
                IconButton(
                    onClick = viewModel::refreshList,
                    modifier = Modifier.testTag("forward_refresh_button"),
                ) {
                    Icon(Icons.Outlined.Refresh, contentDescription = "Refresh forward tests", tint = c.ink2)
                }
            }
        }
        HorizontalDivider(color = c.line)

        when {
            state.loading && state.tests.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = c.accent, strokeWidth = 2.5.dp)
            }
            state.tests.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    EmptyPlaceholder(
                        icon = Icons.Outlined.Science,
                        title = "No forward tests running",
                        subtitle = "Open any saved indicator backtest result and tap Deploy Forward to track it live with virtual funds.",
                        actionLabel = "Open Saved Runs",
                        onAction = onOpenRuns,
                        actionTestTag = "forward_open_runs_button",
                    )
                    TextButton(onClick = onOpenBacktest) { Text("Build a new backtest") }
                }
            }
            else -> LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (!state.error.isNullOrBlank()) {
                    item { StatusBanner(text = state.error!!, tone = BannerTone.WARNING) }
                }
                items(state.tests, key = { it.id }) { t ->
                    val pnlColor = if (t.total >= 0) c.up else c.down
                    Surface(
                        color = c.surface,
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, c.line),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onOpenDetail(t.id) }
                            .testTag("forward_card_${t.id}"),
                    ) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = t.name,
                                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = c.ink,
                                    modifier = Modifier.weight(1f),
                                )
                                StatusBadge(t.status)
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = "${t.underlying} · ${t.interval}m${if (t.simulated) " · SIM" else ""}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = c.ink3,
                                )
                                Text(
                                    text = Formatters.rupees(t.total, decimals = 0, signed = true),
                                    style = TabularNumberStyle.copy(fontWeight = FontWeight.SemiBold),
                                    color = pnlColor,
                                )
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(16.dp),
                            ) {
                                Text("Closed: ${t.trades}", style = MaterialTheme.typography.labelSmall, color = c.ink2)
                                Text("Open: ${t.open.size}", style = MaterialTheme.typography.labelSmall, color = c.ink2)
                                if (t.spot > 0) {
                                    Text("Spot: ${Formatters.number(t.spot, 1)}", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                                }
                            }
                            if (!t.error.isNullOrBlank()) {
                                StatusBanner(text = t.error, tone = BannerTone.ERROR)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun ForwardDetailScreen(
    forwardId: String,
    serverBaseUrl: String,
    viewModel: ForwardViewModel,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val state by viewModel.detailState.collectAsState()
    var confirmStop by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }

    DisposableEffect(serverBaseUrl, forwardId) {
        viewModel.startDetailPolling(serverBaseUrl, forwardId)
        onDispose { viewModel.stopDetailPolling() }
    }

    Column(modifier = modifier.fillMaxSize().background(c.bg)) {
        Surface(color = c.surface, modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = onBack, modifier = Modifier.testTag("forward_detail_back")) {
                    Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Back", tint = c.ink)
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = state.detail?.name ?: "Forward Test",
                        style = MaterialTheme.typography.titleMedium,
                        color = c.ink,
                        maxLines = 1,
                    )
                    state.detail?.let { d ->
                        Text(
                            text = "${d.underlying} · ${d.interval}m${if (d.simulated) " · Simulated" else ""}",
                            style = MaterialTheme.typography.labelSmall,
                            color = c.ink3,
                        )
                    }
                }
                state.detail?.let { StatusBadge(it.status, modifier = Modifier.padding(end = 8.dp)) }
            }
        }
        HorizontalDivider(color = c.line)

        val d = state.detail
        when {
            state.loading && d == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = c.accent, strokeWidth = 2.5.dp)
            }
            d == null -> Box(Modifier.fillMaxSize().padding(16.dp), contentAlignment = Alignment.Center) {
                StatusBanner(
                    text = state.error ?: "Forward test not found.",
                    tone = BannerTone.ERROR,
                    actionLabel = "Back",
                    onAction = onBack,
                )
            }
            else -> LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (!d.error.isNullOrBlank()) {
                    item { StatusBanner(text = d.error, tone = BannerTone.ERROR) }
                }

                // Controls
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        if (d.status == "running") {
                            OutlinedButton(
                                onClick = { viewModel.setStatus(d.id, "paused") },
                                enabled = !state.busy,
                                modifier = Modifier.weight(1f).height(48.dp).testTag("forward_pause_button"),
                            ) {
                                Icon(Icons.Outlined.Pause, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Pause")
                            }
                        } else if (d.status == "paused") {
                            Button(
                                onClick = { viewModel.setStatus(d.id, "running") },
                                enabled = !state.busy,
                                modifier = Modifier.weight(1f).height(48.dp).testTag("forward_resume_button"),
                            ) {
                                Icon(Icons.Outlined.PlayArrow, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Resume")
                            }
                        }
                        if (d.status != "stopped") {
                            Button(
                                onClick = { confirmStop = true },
                                enabled = !state.busy,
                                colors = ButtonDefaults.buttonColors(containerColor = c.down),
                                modifier = Modifier.weight(1f).height(48.dp).testTag("forward_stop_button"),
                            ) {
                                Icon(Icons.Outlined.Stop, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Stop")
                            }
                        }
                        OutlinedButton(
                            onClick = { confirmDelete = true },
                            enabled = !state.busy,
                            modifier = Modifier.height(48.dp).testTag("forward_delete_button"),
                        ) {
                            Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete", tint = c.down, modifier = Modifier.size(18.dp))
                        }
                    }
                }

                // KPI Grid
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            KpiBox("Total P&L", Formatters.rupees(d.total, 0, true), if (d.total >= 0) c.up else c.down, Modifier.weight(1f))
                            KpiBox("Realized", Formatters.rupees(d.realized, 0, true), if (d.realized >= 0) c.up else c.down, Modifier.weight(1f))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            KpiBox("Open MTM", Formatters.rupees(d.unrealized, 0, true), if (d.unrealized >= 0) c.up else c.down, Modifier.weight(1f))
                            KpiBox("Closed / Spot", "${d.trades} · ${if (d.spot > 0) Formatters.number(d.spot, 1) else "—"}", c.ink, Modifier.weight(1f))
                        }
                    }
                }

                // Open Positions
                item {
                    Surface(
                        color = c.surface,
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, c.line),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Open Positions (${d.open.size})", style = MaterialTheme.typography.titleSmall, color = c.ink)
                            if (d.open.isEmpty()) {
                                Text("Waiting for entry signal…", style = MaterialTheme.typography.bodySmall, color = c.ink3)
                            } else {
                                d.open.forEach { oc -> OpenCaseSection(oc) }
                            }
                        }
                    }
                }

                // Equity Curve
                val curve = d.result?.curve.orEmpty()
                if (curve.size >= 2) {
                    item {
                        Surface(
                            color = c.surface,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, c.line),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("Equity Curve", style = MaterialTheme.typography.titleSmall, color = c.ink)
                                EquityCurveCanvas(curve = curve)
                            }
                        }
                    }
                }

                // Rules
                if (d.rules.isNotEmpty()) {
                    item {
                        Surface(
                            color = c.surface,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, c.line),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("Active Rules", style = MaterialTheme.typography.titleSmall, color = c.ink)
                                d.rules.forEach { r ->
                                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(r.name, style = MaterialTheme.typography.labelMedium, color = c.ink)
                                        if (!r.entry.isNullOrBlank()) Text("Entry: ${r.entry}", style = MaterialTheme.typography.bodySmall, color = c.ink2)
                                        if (!r.exit.isNullOrBlank()) Text("Exit: ${r.exit}", style = MaterialTheme.typography.bodySmall, color = c.ink3)
                                    }
                                    HorizontalDivider(color = c.line2)
                                }
                            }
                        }
                    }
                }

                // Event log
                if (d.events.isNotEmpty()) {
                    item {
                        Surface(
                            color = c.surface,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, c.line),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text("Event Log", style = MaterialTheme.typography.titleSmall, color = c.ink)
                                d.events.take(25).forEach { ev ->
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Text(
                                            text = Formatters.istTime(ev.ts),
                                            style = MaterialTheme.typography.labelSmall,
                                            color = c.ink3,
                                        )
                                        Text(
                                            text = ev.text ?: ev.msg ?: ev.type.orEmpty(),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = c.ink2,
                                            modifier = Modifier.weight(1f),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (confirmStop) {
        AlertDialog(
            onDismissRequest = { confirmStop = false },
            title = { Text("Stop forward test?") },
            text = { Text("This will stop the strategy and close any open virtual positions at current mark prices.") },
            confirmButton = {
                Button(
                    onClick = {
                        confirmStop = false
                        viewModel.setStatus(forwardId, "stopped")
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = c.down),
                ) { Text("Stop & close") }
            },
            dismissButton = { TextButton(onClick = { confirmStop = false }) { Text("Cancel") } },
        )
    }

    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("Delete forward test?") },
            text = { Text("This permanently removes the forward test history.") },
            confirmButton = {
                Button(
                    onClick = {
                        confirmDelete = false
                        viewModel.deleteForward(forwardId, onDeleted = onBack)
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = c.down),
                ) { Text("Delete") }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancel") } },
        )
    }
}

@Composable
internal fun StatusBadge(status: String, modifier: Modifier = Modifier) {
    val c = TradingTheme.colors
    when (status.lowercase()) {
        "running" -> StatusPill("RUNNING", c.up, c.upSoft, c.up, modifier)
        "paused" -> StatusPill("PAUSED", c.amber, c.amberSoft, c.amber, modifier)
        else -> StatusPill("STOPPED", c.ink3, c.surface2, c.ink2, modifier)
    }
}

@Composable
internal fun KpiBox(
    label: String,
    value: String,
    valueColor: androidx.compose.ui.graphics.Color,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    Surface(
        color = c.surface,
        shape = RoundedCornerShape(10.dp),
        border = BorderStroke(1.dp, c.line),
        modifier = modifier,
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = c.ink3)
            Text(value, style = TabularNumberStyle.copy(fontWeight = FontWeight.SemiBold), color = valueColor, maxLines = 1)
        }
    }
}

@Composable
internal fun OpenCaseSection(oc: ForwardOpenCaseDto) {
    val c = TradingTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(oc.case, style = MaterialTheme.typography.labelLarge, color = c.ink)
            Text(
                Formatters.rupees(oc.pnl, 0, true),
                style = TabularNumberStyle.copy(fontWeight = FontWeight.SemiBold),
                color = if (oc.pnl >= 0) c.up else c.down,
            )
        }
        oc.legs.forEach { l ->
            Surface(color = c.surface2, shape = RoundedCornerShape(8.dp), modifier = Modifier.fillMaxWidth()) {
                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text("${l.side} ${l.qty} ${l.label}", style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium), color = c.ink)
                        Text(
                            Formatters.rupees(l.pnl, 0, true),
                            style = TabularNumberStyle,
                            color = if (l.pnl >= 0) c.up else c.down,
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Entry ${Formatters.number(l.entry, 2)}", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                        Text("LTP ${Formatters.number(l.ltp, 2)}", style = MaterialTheme.typography.labelSmall, color = c.ink2)
                        if (l.sl != null) Text("SL ${Formatters.number(l.sl, 1)}", style = MaterialTheme.typography.labelSmall, color = c.down)
                        if (l.tp != null) Text("TP ${Formatters.number(l.tp, 1)}", style = MaterialTheme.typography.labelSmall, color = c.up)
                    }
                }
            }
        }
    }
}
