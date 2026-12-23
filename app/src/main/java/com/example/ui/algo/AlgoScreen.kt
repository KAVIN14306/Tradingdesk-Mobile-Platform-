package com.example.ui.algo

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.PowerSettingsNew
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.api.BacktestRunBriefDto
import com.example.data.api.TradeModeResponse
import com.example.ui.backtest.EquityCurveCanvas
import com.example.ui.backtest.LabeledDropdown
import com.example.ui.components.BannerTone
import com.example.ui.components.EmptyPlaceholder
import com.example.ui.components.StatusBanner
import com.example.ui.components.StatusPill
import com.example.ui.forward.KpiBox
import com.example.ui.forward.OpenCaseSection
import com.example.ui.forward.StatusBadge
import com.example.ui.theme.TabularNumberStyle
import com.example.ui.theme.TradingTheme

private val DayItems = listOf(1 to "Mon", 2 to "Tue", 3 to "Wed", 4 to "Thu", 5 to "Fri", 6 to "Sat", 0 to "Sun")

@Composable
fun AlgoListScreen(
    serverBaseUrl: String,
    tradeMode: TradeModeResponse?,
    viewModel: AlgoViewModel,
    onOpenDetail: (String) -> Unit,
    onOpenBacktest: () -> Unit,
    onShowMessage: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val state by viewModel.listState.collectAsState()
    var showDeploySheet by remember { mutableStateOf(false) }
    var confirmKillAll by remember { mutableStateOf(false) }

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
                    Text("Algo Automation", style = MaterialTheme.typography.titleLarge, color = c.ink)
                    Text(
                        text = "Automated execution with risk & schedule guards",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.ink3,
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    if (state.algos.any { it.status == "running" || it.status == "paused" }) {
                        IconButton(
                            onClick = { confirmKillAll = true },
                            modifier = Modifier.testTag("algo_kill_all_button"),
                        ) {
                            Icon(Icons.Outlined.PowerSettingsNew, contentDescription = "Kill all algos", tint = c.down)
                        }
                    }
                    Button(
                        onClick = {
                            viewModel.loadEligibleRuns()
                            showDeploySheet = true
                        },
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                        modifier = Modifier.height(48.dp).testTag("algo_deploy_button"),
                    ) {
                        Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Deploy")
                    }
                }
            }
        }
        HorizontalDivider(color = c.line)

        when {
            state.loading && state.algos.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = c.accent, strokeWidth = 2.5.dp)
            }
            state.algos.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    EmptyPlaceholder(
                        icon = Icons.Outlined.Bolt,
                        title = "No algos deployed",
                        subtitle = "Deploy any saved indicator backtest as an automated paper or live algo with daily loss caps and trading schedules.",
                        actionLabel = "Deploy Algo",
                        onAction = {
                            viewModel.loadEligibleRuns()
                            showDeploySheet = true
                        },
                        actionTestTag = "algo_empty_deploy_button",
                    )
                    TextButton(onClick = onOpenBacktest) { Text("Build a strategy in Backtest") }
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
                items(state.algos, key = { it.id }) { a ->
                    val pnlColor = if (a.total >= 0) c.up else c.down
                    Surface(
                        color = c.surface,
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, if (a.real) c.realGold.copy(alpha = 0.6f) else c.line),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { onOpenDetail(a.id) }
                            .testTag("algo_card_${a.id}"),
                    ) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = a.name,
                                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                    color = c.ink,
                                    modifier = Modifier.weight(1f),
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    ModePill(a.real)
                                    StatusBadge(a.status)
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = "${a.underlying} · ${a.interval}m",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = c.ink3,
                                )
                                Text(
                                    text = Formatters.rupees(a.total, 0, true),
                                    style = TabularNumberStyle.copy(fontWeight = FontWeight.SemiBold),
                                    color = pnlColor,
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                                Text("Closed: ${a.trades}", style = MaterialTheme.typography.labelSmall, color = c.ink2)
                                Text("Open: ${a.open.size}", style = MaterialTheme.typography.labelSmall, color = c.ink2)
                                a.risk.maxLoss?.let {
                                    Text("SL Cap: ${Formatters.rupees(it, 0)}", style = MaterialTheme.typography.labelSmall, color = c.down)
                                }
                                if (a.schedule.enabled) {
                                    Text("${a.schedule.from}-${a.schedule.to}", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                                }
                            }
                            if (!a.error.isNullOrBlank()) {
                                StatusBanner(text = a.error, tone = BannerTone.ERROR)
                            }
                        }
                    }
                }
            }
        }
    }

    if (showDeploySheet) {
        DeployAlgoSheet(
            runs = state.eligibleRuns,
            runsLoading = state.runsLoading,
            deploying = state.deploying,
            tradeMode = tradeMode,
            onDismiss = { showDeploySheet = false },
            onDeploy = { runId, name, real, maxLoss, maxProfit, schedOn, from, to, days ->
                viewModel.deployAlgo(
                    runId = runId,
                    name = name,
                    real = real,
                    maxLoss = maxLoss,
                    maxProfit = maxProfit,
                    scheduleEnabled = schedOn,
                    from = from,
                    to = to,
                    days = days,
                    onSuccess = { id ->
                        showDeploySheet = false
                        onOpenDetail(id)
                    },
                )
            },
        )
    }

    if (confirmKillAll) {
        AlertDialog(
            onDismissRequest = { confirmKillAll = false },
            title = { Text("Kill all running algos?") },
            text = { Text("This immediately stops every active algo and attempts to exit their open positions.") },
            confirmButton = {
                Button(
                    onClick = {
                        confirmKillAll = false
                        viewModel.killAll()
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = c.down),
                ) { Text("Kill all") }
            },
            dismissButton = { TextButton(onClick = { confirmKillAll = false }) { Text("Cancel") } },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DeployAlgoSheet(
    runs: List<BacktestRunBriefDto>,
    runsLoading: Boolean,
    deploying: Boolean,
    tradeMode: TradeModeResponse?,
    onDismiss: () -> Unit,
    onDeploy: (String, String, Boolean, Double?, Double?, Boolean, String, String, List<Int>) -> Unit,
) {
    val c = TradingTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var selectedRunId by remember(runs) { mutableStateOf(runs.firstOrNull()?.id.orEmpty()) }
    var nameDraft by remember { mutableStateOf("") }
    var isReal by remember { mutableStateOf(false) } // Paper by default
    var maxLossText by remember { mutableStateOf("5000") }
    var maxProfitText by remember { mutableStateOf("") }
    var scheduleEnabled by remember { mutableStateOf(true) }
    var fromTime by remember { mutableStateOf("09:15") }
    var toTime by remember { mutableStateOf("15:14") }
    var days by remember { mutableStateOf(setOf(1, 2, 3, 4, 5)) }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = c.surface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Deploy Automated Algo", style = MaterialTheme.typography.titleLarge, color = c.ink)

            when {
                runsLoading -> CircularProgressIndicator(color = c.accent, strokeWidth = 2.dp)
                runs.isEmpty() -> StatusBanner(
                    text = "No eligible saved indicator backtests found. Run a strategy in Backtest first (Pine runs cannot be deployed as algos).",
                    tone = BannerTone.INFO,
                )
                else -> {
                    LabeledDropdown(
                        label = "Saved backtest",
                        value = selectedRunId,
                        options = runs.map { it.id to "${it.name} (${it.underlying})" },
                        onSelect = { id ->
                            selectedRunId = id
                            if (nameDraft.isBlank()) {
                                nameDraft = runs.firstOrNull { it.id == id }?.name.orEmpty()
                            }
                        },
                    )
                    OutlinedTextField(
                        value = nameDraft,
                        onValueChange = { nameDraft = it },
                        label = { Text("Algo name") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Live Broker Execution (REAL)", style = MaterialTheme.typography.bodyMedium, color = c.ink)
                            Text("Keep OFF to run safely in Paper mode", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                        }
                        Switch(checked = isReal, onCheckedChange = { isReal = it })
                    }
                    if (isReal) {
                        StatusBanner(
                            text = if (tradeMode?.isReal == true) {
                                "REAL mode is active on ${tradeMode.execBrokerName ?: "your broker"}. Broker execution has not been verified against live accounts."
                            } else {
                                "REAL mode is currently OFF in the header. Turn on REAL mode before live broker orders can execute."
                            },
                            tone = BannerTone.WARNING,
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedTextField(
                            value = maxLossText,
                            onValueChange = { maxLossText = it },
                            label = { Text("Max loss (₹)") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = maxProfitText,
                            onValueChange = { maxProfitText = it },
                            label = { Text("Max profit (₹)") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Schedule trading window", style = MaterialTheme.typography.bodyMedium, color = c.ink)
                        Switch(checked = scheduleEnabled, onCheckedChange = { scheduleEnabled = it })
                    }
                    if (scheduleEnabled) {
                        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            OutlinedTextField(
                                value = fromTime,
                                onValueChange = { fromTime = it },
                                label = { Text("From (IST)") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                            )
                            OutlinedTextField(
                                value = toTime,
                                onValueChange = { toTime = it },
                                label = { Text("Square-off (IST)") },
                                singleLine = true,
                                modifier = Modifier.weight(1f),
                            )
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            DayItems.forEach { (dNum, label) ->
                                FilterChip(
                                    selected = days.contains(dNum),
                                    onClick = { days = if (days.contains(dNum)) days - dNum else days + dNum },
                                    label = { Text(label) },
                                )
                            }
                        }
                    }
                    Button(
                        onClick = {
                            if (selectedRunId.isNotBlank()) {
                                onDeploy(
                                    selectedRunId,
                                    nameDraft.trim(),
                                    isReal,
                                    maxLossText.toDoubleOrNull()?.takeIf { it > 0 },
                                    maxProfitText.toDoubleOrNull()?.takeIf { it > 0 },
                                    scheduleEnabled,
                                    fromTime.trim().ifBlank { "09:15" },
                                    toTime.trim().ifBlank { "15:14" },
                                    days.toList().sorted(),
                                )
                            }
                        },
                        enabled = !deploying && selectedRunId.isNotBlank(),
                        colors = ButtonDefaults.buttonColors(containerColor = if (isReal) c.realGold else c.accent),
                        modifier = Modifier.fillMaxWidth().height(50.dp).testTag("algo_confirm_deploy_button"),
                    ) {
                        Text(if (isReal) "Deploy REAL Algo" else "Deploy Paper Algo")
                    }
                }
            }
        }
    }
}

@Composable
fun AlgoDetailScreen(
    algoId: String,
    serverBaseUrl: String,
    viewModel: AlgoViewModel,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val state by viewModel.detailState.collectAsState()
    var confirmStop by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }

    DisposableEffect(serverBaseUrl, algoId) {
        viewModel.startDetailPolling(serverBaseUrl, algoId)
        onDispose { viewModel.stopDetailPolling() }
    }

    Column(modifier = modifier.fillMaxSize().background(c.bg)) {
        Surface(color = c.surface, modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = onBack, modifier = Modifier.testTag("algo_detail_back")) {
                    Icon(Icons.AutoMirrored.Outlined.ArrowBack, contentDescription = "Back", tint = c.ink)
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = state.detail?.name ?: "Algo",
                        style = MaterialTheme.typography.titleMedium,
                        color = c.ink,
                        maxLines = 1,
                    )
                    state.detail?.let { d ->
                        Text("${d.underlying} · ${d.interval}m", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                    }
                }
                state.detail?.let { d ->
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(end = 8.dp)) {
                        ModePill(d.real)
                        StatusBadge(d.status)
                    }
                }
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
                    text = state.error ?: "Algo not found.",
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

                item {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (d.status == "running") {
                            OutlinedButton(
                                onClick = { viewModel.setStatus(d.id, "paused") },
                                enabled = !state.busy,
                                modifier = Modifier.weight(1f).height(48.dp),
                            ) {
                                Icon(Icons.Outlined.Pause, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Pause")
                            }
                        } else if (d.status == "paused") {
                            Button(
                                onClick = { viewModel.setStatus(d.id, "running") },
                                enabled = !state.busy,
                                modifier = Modifier.weight(1f).height(48.dp),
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
                                modifier = Modifier.weight(1f).height(48.dp),
                            ) {
                                Icon(Icons.Outlined.Stop, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("Stop")
                            }
                        }
                        OutlinedButton(
                            onClick = { confirmDelete = true },
                            enabled = !state.busy,
                            modifier = Modifier.height(48.dp),
                        ) {
                            Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete", tint = c.down, modifier = Modifier.size(18.dp))
                        }
                    }
                }

                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            KpiBox("Total P&L", Formatters.rupees(d.total, 0, true), if (d.total >= 0) c.up else c.down, Modifier.weight(1f))
                            KpiBox("Realized", Formatters.rupees(d.realized, 0, true), if (d.realized >= 0) c.up else c.down, Modifier.weight(1f))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            KpiBox("Open MTM", Formatters.rupees(d.unrealized, 0, true), if (d.unrealized >= 0) c.up else c.down, Modifier.weight(1f))
                            KpiBox("Closed Trades", d.trades.toString(), c.ink, Modifier.weight(1f))
                        }
                    }
                }

                // Risk & Schedule Guardrails
                item {
                    Surface(
                        color = c.surface,
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, c.line),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text("Risk & Schedule", style = MaterialTheme.typography.titleSmall, color = c.ink)
                            Text(
                                text = "Max loss: ${d.risk.maxLoss?.let { Formatters.rupees(it, 0) } ?: "None"} · Max profit: ${d.risk.maxProfit?.let { Formatters.rupees(it, 0) } ?: "None"}",
                                style = MaterialTheme.typography.bodySmall,
                                color = c.ink2,
                            )
                            Text(
                                text = if (d.schedule.enabled) "Window: ${d.schedule.from} – ${d.schedule.to} IST" else "Schedule disabled (24x7 when market open)",
                                style = MaterialTheme.typography.bodySmall,
                                color = c.ink3,
                            )
                        }
                    }
                }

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

                val auditLog = d.audit.ifEmpty { d.events }
                if (auditLog.isNotEmpty()) {
                    item {
                        Surface(
                            color = c.surface,
                            shape = RoundedCornerShape(12.dp),
                            border = BorderStroke(1.dp, c.line),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text("Audit & Event Log", style = MaterialTheme.typography.titleSmall, color = c.ink)
                                auditLog.takeLast(30).reversed().forEach { ev ->
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Text(Formatters.istTime(ev.ts), style = MaterialTheme.typography.labelSmall, color = c.ink3)
                                        Text(
                                            text = ev.text ?: ev.msg ?: ev.type.orEmpty(),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = if (ev.type == "order-error") c.down else c.ink2,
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
            title = { Text("Stop algo?") },
            text = { Text("This stops the algo and sends exit orders for any open legs created by this algo.") },
            confirmButton = {
                Button(
                    onClick = {
                        confirmStop = false
                        viewModel.setStatus(algoId, "stopped")
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = c.down),
                ) { Text("Stop & exit") }
            },
            dismissButton = { TextButton(onClick = { confirmStop = false }) { Text("Cancel") } },
        )
    }

    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("Delete algo?") },
            text = { Text("This permanently removes the algo and its audit log.") },
            confirmButton = {
                Button(
                    onClick = {
                        confirmDelete = false
                        viewModel.deleteAlgo(algoId, onDeleted = onBack)
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = c.down),
                ) { Text("Delete") }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun ModePill(real: Boolean) {
    val c = TradingTheme.colors
    if (real) StatusPill("REAL", c.realGold, c.realGoldSoft, c.realGold)
    else StatusPill("PAPER", c.accent, c.accentSoft, c.accent)
}
