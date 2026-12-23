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
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.CreateNewFolder
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.FolderOpen
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.data.api.ExpiryKindDto
import com.example.data.repository.OptionsRepository
import com.example.ui.components.BannerTone
import com.example.ui.components.StatusBanner
import com.example.ui.options.UnderlyingPickerSheet
import com.example.ui.theme.TradingTheme

@Composable
fun BacktestScreen(
    serverBaseUrl: String,
    optionsRepository: OptionsRepository,
    viewModel: BacktestViewModel,
    onOpenResult: (String) -> Unit,
    onOpenRuns: () -> Unit,
    onShowMessage: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val state by viewModel.uiState.collectAsState()
    val def = state.def
    val activeCase = def.cases.getOrElse(state.activeCaseIndex) { def.cases.first() }

    LaunchedEffect(serverBaseUrl) { viewModel.attach(serverBaseUrl) }
    LaunchedEffect(state.message) {
        val m = state.message ?: return@LaunchedEffect
        onShowMessage(m)
        viewModel.clearMessage()
    }
    LaunchedEffect(state.openResultRunId) {
        val id = state.openResultRunId ?: return@LaunchedEffect
        viewModel.consumeResultNavigation()
        onOpenResult(id)
    }

    var showUnderlyingPicker by remember { mutableStateOf(false) }
    var showIndicatorSheet by remember { mutableStateOf(false) }
    var editingIndicator by remember { mutableStateOf<BacktestIndicator?>(null) }
    var ruleEditorKind by remember { mutableStateOf<String?>(null) } // "entry" or "exit"
    var showTemplateSheet by remember { mutableStateOf(false) }
    var showIvSheet by remember { mutableStateOf(false) }
    var showSavedSheet by remember { mutableStateOf(false) }
    var showNewFolderDialog by remember { mutableStateOf(false) }
    var newFolderName by remember { mutableStateOf("") }

    Column(modifier = modifier.fillMaxSize().background(c.bg)) {
        // Header strip
        Surface(color = c.surface, modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Backtest Builder", style = MaterialTheme.typography.titleLarge, color = c.ink)
                    Text("Replay rules & options on historical data", style = MaterialTheme.typography.bodySmall, color = c.ink3)
                }
                IconButton(
                    onClick = { viewModel.loadSavedStrategies { showSavedSheet = true } },
                    modifier = Modifier.testTag("bt_open_saved_button"),
                ) {
                    Icon(Icons.Outlined.FolderOpen, contentDescription = "Open saved strategy", tint = c.ink2)
                }
                IconButton(onClick = onOpenRuns, modifier = Modifier.testTag("bt_saved_runs_button")) {
                    Icon(Icons.Outlined.History, contentDescription = "Saved runs", tint = c.ink2)
                }
            }
        }
        HorizontalDivider(color = c.line)

        LazyColumn(
            modifier = Modifier.weight(1f).padding(horizontal = 14.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item { Spacer(Modifier.height(2.dp)) }

            if (!state.error.isNullOrBlank()) {
                item {
                    StatusBanner(
                        text = state.error!!,
                        tone = BannerTone.ERROR,
                        actionLabel = "Dismiss",
                        onAction = viewModel::clearError,
                    )
                }
            }

            // 1. Run info & duration
            item {
                FormCard("Run & duration") {
                    OutlinedTextField(
                        value = state.runName,
                        onValueChange = viewModel::setRunName,
                        label = { Text("Run name (optional)") },
                        placeholder = { Text("e.g. 9:20 Short Straddle") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth().testTag("bt_name_input"),
                    )
                    val dur = durationText(def.fromDate, def.toDate)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedTextField(
                            value = def.fromDate,
                            onValueChange = { v -> viewModel.updateDef { it.copy(fromDate = v) } },
                            label = { Text(if (dur.isNotEmpty()) "From ($dur)" else "From") },
                            placeholder = { Text("YYYY-MM-DD") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = def.toDate,
                            onValueChange = { v -> viewModel.updateDef { it.copy(toDate = v) } },
                            label = { Text("To") },
                            placeholder = { Text("YYYY-MM-DD") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        LabeledDropdown(
                            label = "Folder",
                            value = state.folder,
                            options = state.folders.map { it to it },
                            onSelect = viewModel::setFolder,
                            modifier = Modifier.weight(1f),
                        )
                        IconButton(onClick = { newFolderName = ""; showNewFolderDialog = true }) {
                            Icon(Icons.Outlined.CreateNewFolder, contentDescription = "New folder", tint = c.accent)
                        }
                    }
                }
            }

            // 2. Underlying & candle size
            item {
                FormCard("Instrument & timeframe") {
                    Surface(
                        onClick = { showUnderlyingPicker = true },
                        shape = RoundedCornerShape(10.dp),
                        color = c.surface2,
                        border = BorderStroke(1.dp, c.line),
                        modifier = Modifier.fillMaxWidth().height(48.dp).testTag("bt_underlying_button"),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("Underlying: ${state.underlyingName} (${def.underlying})", style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium), color = c.ink)
                            Icon(Icons.Outlined.ExpandMore, contentDescription = null, tint = c.ink2)
                        }
                    }
                    LabeledDropdown(
                        label = "Strategy candle size",
                        value = def.interval.toString(),
                        options = BacktestIntervals.map { it.toString() to intervalLabel(it) },
                        onSelect = { v -> v.toIntOrNull()?.let { m -> viewModel.updateDef { it.copy(interval = m) } } },
                    )
                    if (def.interval <= 60) {
                        SwitchRow("Check SL/TP every 1 minute", def.minuteChecks) { checked ->
                            viewModel.updateDef { it.copy(minuteChecks = checked) }
                        }
                    }
                }
            }

            // 3. Capital, slippage & charges
            item {
                FormCard("Capital & costs") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = def.capital.toLong().toString(),
                            onValueChange = { v -> v.toDoubleOrNull()?.let { cap -> viewModel.updateDef { it.copy(capital = cap) } } },
                            label = { Text("Capital (₹)") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = if (def.slippagePct == 0.0) "0" else def.slippagePct.toString(),
                            onValueChange = { v -> v.toDoubleOrNull()?.let { s -> viewModel.updateDef { it.copy(slippagePct = s.coerceIn(0.0, 5.0)) } } },
                            label = { Text("Slippage %") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.weight(0.75f),
                        )
                    }
                    SwitchRow("Brokerage, taxes & charges", def.costsEnabled) { checked ->
                        viewModel.updateDef { it.copy(costsEnabled = checked) }
                    }
                    SwitchRow("Limit trades to available capital", def.capitalLimit) { checked ->
                        viewModel.updateDef { it.copy(capitalLimit = checked) }
                    }
                }
            }

            // 4. Indicators
            item {
                FormCard("Indicators") {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("${def.indicators.size} added", style = MaterialTheme.typography.bodySmall, color = c.ink3)
                        OutlinedButton(
                            onClick = { editingIndicator = null; showIndicatorSheet = true },
                            modifier = Modifier.height(48.dp).testTag("bt_add_indicator_button"),
                        ) {
                            Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Text(" Add")
                        }
                    }
                    def.indicators.forEach { ind ->
                        Surface(
                            shape = RoundedCornerShape(8.dp),
                            color = c.surface2,
                            border = BorderStroke(1.dp, c.line),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(ind.name, style = MaterialTheme.typography.titleSmall, color = c.ink)
                                    Text("${intervalLabel(ind.interval)} · ${ind.params.entries.joinToString { "${it.key}=${it.value}" }}", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                                }
                                IconButton(onClick = { editingIndicator = ind; showIndicatorSheet = true }) {
                                    Icon(Icons.Outlined.Edit, contentDescription = "Edit", tint = c.ink2, modifier = Modifier.size(18.dp))
                                }
                                IconButton(onClick = {
                                    viewModel.updateDef { it.copy(indicators = it.indicators.filterNot { x -> x.id == ind.id }) }
                                }) {
                                    Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete", tint = c.down, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            }

            // 5. Features
            item {
                FormCard("Features & pricing") {
                    Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        FilterChip(
                            selected = def.features.trailingSL,
                            onClick = { viewModel.updateDef { it.copy(features = it.features.copy(trailingSL = !it.features.trailingSL)) } },
                            label = { Text("Trailing SL") },
                        )
                        FilterChip(
                            selected = def.features.reEntry,
                            onClick = { viewModel.updateDef { it.copy(features = it.features.copy(reEntry = !it.features.reEntry)) } },
                            label = { Text("Re-entry") },
                        )
                        FilterChip(
                            selected = def.features.reExecute,
                            onClick = { viewModel.updateDef { it.copy(features = it.features.copy(reExecute = !it.features.reExecute)) } },
                            label = { Text("Re-execute") },
                        )
                    }
                    if (def.features.reExecute) {
                        OutlinedTextField(
                            value = def.reExecuteCount.toString(),
                            onValueChange = { v -> viewModel.updateDef { it.copy(reExecuteCount = v.toIntOrNull()?.coerceIn(1, 10) ?: 1) } },
                            label = { Text("Extra runs per day") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    OutlinedButton(onClick = { showIvSheet = true }, modifier = Modifier.fillMaxWidth().height(48.dp)) {
                        Icon(Icons.Outlined.Tune, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Pricing & IV (${def.iv.mode}, skew ${def.iv.skew})")
                    }
                }
            }

            // 6. Cases, Entry/Exit Rules & Legs
            item {
                FormCard("Cases & rules") {
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        def.cases.forEachIndexed { idx, kase ->
                            FilterChip(
                                selected = idx == state.activeCaseIndex,
                                onClick = { viewModel.selectCase(idx) },
                                label = { Text(kase.name) },
                            )
                        }
                        OutlinedButton(onClick = viewModel::addCase, modifier = Modifier.height(48.dp)) {
                            Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Text(" Case")
                        }
                        if (def.cases.size > 1) {
                            IconButton(onClick = viewModel::removeCurrentCase) {
                                Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete case", tint = c.down)
                            }
                        }
                    }

                    // Entry & Exit summary cards
                    RuleSummaryBox(
                        title = "Entry when",
                        description = describeRuleGroup(activeCase.entry, def.indicators).ifBlank { "Start of trading window each day" },
                        accentColor = c.up,
                        onEdit = { ruleEditorKind = "entry" },
                    )
                    RuleSummaryBox(
                        title = "Exit when",
                        description = describeRuleGroup(activeCase.exit, def.indicators).ifBlank { "End of window / SL / TP" },
                        accentColor = c.down,
                        onEdit = { ruleEditorKind = "exit" },
                    )

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text("Legs (${activeCase.legs.size})", style = MaterialTheme.typography.titleSmall, color = c.ink)
                        TextButton(onClick = { showTemplateSheet = true }) { Text("Templates") }
                    }

                    activeCase.legs.forEachIndexed { lIdx, leg ->
                        LegEditorCard(
                            leg = leg,
                            features = def.features,
                            expiryKinds = state.expiryKinds,
                            onChange = { next ->
                                viewModel.updateCurrentCase { k ->
                                    k.copy(legs = k.legs.toMutableList().apply { set(lIdx, next) })
                                }
                            },
                            onRemove = {
                                viewModel.updateCurrentCase { k ->
                                    k.copy(legs = if (k.legs.size > 1) k.legs.filterIndexed { i, _ -> i != lIdx } else k.legs)
                                }
                            },
                        )
                    }

                    OutlinedButton(
                        onClick = { viewModel.updateCurrentCase { k -> k.copy(legs = k.legs + StrategyLeg(action = "BUY")) } },
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                    ) {
                        Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                        Text(" Add leg")
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth().clickable {
                            viewModel.updateCurrentCase { k -> k.copy(moveSlToCost = !k.moveSlToCost) }
                        },
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Checkbox(
                            checked = activeCase.moveSlToCost,
                            onCheckedChange = { checked -> viewModel.updateCurrentCase { k -> k.copy(moveSlToCost = checked) } },
                        )
                        Text("Move remaining legs' SL to cost on any leg SL hit", style = MaterialTheme.typography.bodySmall, color = c.ink)
                    }
                }
            }

            // 7. Transaction & Daily Targets
            item {
                FormCard("Targets & limits") {
                    Text("Transaction SL / TP (whole case)", style = MaterialTheme.typography.labelMedium, color = c.ink2)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        LabeledDropdown(
                            label = "SL unit",
                            value = def.txnSl.unit,
                            options = TpUnits,
                            onSelect = { u -> viewModel.updateDef { it.copy(txnSl = it.txnSl.copy(unit = u)) } },
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = def.txnSl.value,
                            onValueChange = { v -> viewModel.updateDef { it.copy(txnSl = it.txnSl.copy(value = v)) } },
                            label = { Text("Txn SL") },
                            placeholder = { Text("None") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.weight(0.8f),
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        LabeledDropdown(
                            label = "TP unit",
                            value = def.txnTp.unit,
                            options = TpUnits,
                            onSelect = { u -> viewModel.updateDef { it.copy(txnTp = it.txnTp.copy(unit = u)) } },
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = def.txnTp.value,
                            onValueChange = { v -> viewModel.updateDef { it.copy(txnTp = it.txnTp.copy(value = v)) } },
                            label = { Text("Txn TP") },
                            placeholder = { Text("None") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                            modifier = Modifier.weight(0.8f),
                        )
                    }
                    HorizontalDivider(color = c.line2)
                    Text("Daily MTM limits (₹/day)", style = MaterialTheme.typography.labelMedium, color = c.ink2)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = def.dailySl,
                            onValueChange = { v -> viewModel.updateDef { it.copy(dailySl = v) } },
                            label = { Text("Daily SL ₹") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = def.dailyTp,
                            onValueChange = { v -> viewModel.updateDef { it.copy(dailyTp = v) } },
                            label = { Text("Daily TP ₹") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            // 8. Trading Window
            item {
                FormCard("Trading window") {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        listOf("INTRADAY" to "Intraday", "POSITIONAL" to "Positional").forEach { (k, lbl) ->
                            FilterChip(
                                selected = def.trade.type == k,
                                onClick = { viewModel.updateDef { it.copy(trade = it.trade.copy(type = k)) } },
                                label = { Text(lbl) },
                            )
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = def.trade.from,
                            onValueChange = { v -> viewModel.updateDef { it.copy(trade = it.trade.copy(from = v)) } },
                            label = { Text("From (HH:mm)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = def.trade.to,
                            onValueChange = { v -> viewModel.updateDef { it.copy(trade = it.trade.copy(to = v)) } },
                            label = { Text("To (HH:mm)") },
                            singleLine = true,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(
                            value = def.trade.maxTransactionsPerDay.toString(),
                            onValueChange = { v -> viewModel.updateDef { it.copy(trade = it.trade.copy(maxTransactionsPerDay = v.toIntOrNull()?.coerceIn(1, 50) ?: 1)) } },
                            label = { Text("Max txns / day") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.weight(1f),
                        )
                        if (def.trade.type == "POSITIONAL") {
                            OutlinedTextField(
                                value = def.trade.exitDaysBeforeExpiry.toString(),
                                onValueChange = { v -> viewModel.updateDef { it.copy(trade = it.trade.copy(exitDaysBeforeExpiry = v.toIntOrNull()?.coerceIn(0, 30) ?: 0)) } },
                                label = { Text("Exit DTE") },
                                singleLine = true,
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
            }

            item { Spacer(Modifier.height(10.dp)) }
        }

        // Bottom action bar
        HorizontalDivider(color = c.line)
        Surface(color = c.surface, modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedButton(
                    onClick = viewModel::saveStrategy,
                    enabled = !state.saving && !state.running,
                    modifier = Modifier.weight(0.9f).height(48.dp).testTag("bt_save_strategy_button"),
                ) {
                    Text(if (state.saving) "Saving…" else "Save strategy")
                }
                Button(
                    onClick = viewModel::runBacktest,
                    enabled = !state.running,
                    colors = ButtonDefaults.buttonColors(containerColor = c.up, contentColor = Color.White),
                    modifier = Modifier.weight(1.1f).height(48.dp).testTag("bt_run_button"),
                ) {
                    if (state.running) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = Color.White)
                        Spacer(Modifier.width(8.dp))
                        Text("Running…")
                    } else {
                        Text("Run backtest")
                    }
                }
            }
        }
    }

    if (showUnderlyingPicker) {
        UnderlyingPickerSheet(
            serverBaseUrl = serverBaseUrl,
            optionsRepository = optionsRepository,
            selectedKey = def.underlying,
            onSelect = { u -> viewModel.setUnderlying(u.key, u.name) },
            onDismiss = { showUnderlyingPicker = false },
        )
    }

    if (showIndicatorSheet) {
        BacktestIndicatorSheet(
            catalog = state.catalog,
            existing = editingIndicator,
            baseInterval = def.interval,
            onSave = { ind ->
                viewModel.updateDef { d ->
                    val exists = d.indicators.any { it.id == ind.id }
                    d.copy(indicators = if (exists) d.indicators.map { if (it.id == ind.id) ind else it } else d.indicators + ind)
                }
                showIndicatorSheet = false
            },
            onDismiss = { showIndicatorSheet = false },
        )
    }

    ruleEditorKind?.let { kind ->
        val isEntry = kind == "entry"
        RuleBuilderSheet(
            title = if (isEntry) "Entry rules (${activeCase.name})" else "Exit rules (${activeCase.name})",
            initial = if (isEntry) activeCase.entry else activeCase.exit,
            inds = def.indicators,
            catalog = state.catalog,
            onSave = { g ->
                viewModel.updateCurrentCase { k -> if (isEntry) k.copy(entry = g) else k.copy(exit = g) }
                ruleEditorKind = null
            },
            onDismiss = { ruleEditorKind = null },
        )
    }

    if (showTemplateSheet) {
        LegTemplateSheet(
            onPick = { tpl ->
                viewModel.updateCurrentCase { it.copy(legs = tpl.build()) }
                showTemplateSheet = false
                onShowMessage("Applied ${tpl.name}")
            },
            onDismiss = { showTemplateSheet = false },
        )
    }

    if (showIvSheet) {
        PricingIvSheet(
            iv = def.iv,
            onChange = { next -> viewModel.updateDef { it.copy(iv = next) } },
            onDismiss = { showIvSheet = false },
        )
    }

    if (showSavedSheet) {
        SavedStrategiesPickerSheet(
            strategies = state.savedStrategies,
            onPick = { s ->
                viewModel.queueSeed(s.name, s.def)
                viewModel.setFolder(s.folder)
            },
            onDismiss = { showSavedSheet = false },
        )
    }

    if (showNewFolderDialog) {
        AlertDialog(
            onDismissRequest = { showNewFolderDialog = false },
            title = { Text("New folder") },
            text = {
                OutlinedTextField(
                    value = newFolderName,
                    onValueChange = { newFolderName = it },
                    label = { Text("Folder name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                Button(onClick = {
                    viewModel.createFolder(newFolderName)
                    showNewFolderDialog = false
                }) { Text("Create") }
            },
            dismissButton = { TextButton(onClick = { showNewFolderDialog = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun FormCard(title: String, content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
    val c = TradingTheme.colors
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium, color = c.ink)
            content()
        }
    }
}

@Composable
private fun SwitchRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    val c = TradingTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().height(48.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium, color = c.ink)
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
private fun RuleSummaryBox(title: String, description: String, accentColor: Color, onEdit: () -> Unit) {
    val c = TradingTheme.colors
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = c.surface2,
        border = BorderStroke(1.dp, accentColor.copy(alpha = 0.45f)),
        modifier = Modifier.fillMaxWidth().clickable { onEdit() },
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold), color = accentColor)
                Text(description, style = MaterialTheme.typography.bodySmall, color = c.ink)
            }
            TextButton(onClick = onEdit) { Text("Edit") }
        }
    }
}

@Composable
private fun LegEditorCard(
    leg: StrategyLeg,
    features: StrategyFeatures,
    expiryKinds: List<ExpiryKindDto>,
    onChange: (StrategyLeg) -> Unit,
    onRemove: () -> Unit,
) {
    val c = TradingTheme.colors
    val isBuy = leg.action == "BUY"
    val isOpt = leg.segment == "OPTION"
    val st = leg.strike

    Surface(
        shape = RoundedCornerShape(10.dp),
        color = c.surface2,
        border = BorderStroke(1.dp, c.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Surface(
                    onClick = { onChange(leg.copy(action = if (isBuy) "SELL" else "BUY")) },
                    shape = RoundedCornerShape(8.dp),
                    color = if (isBuy) c.up else c.down,
                    modifier = Modifier.height(48.dp),
                ) {
                    Box(modifier = Modifier.padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                        Text(if (isBuy) "BUY" else "SELL", style = MaterialTheme.typography.labelLarge, color = Color.White)
                    }
                }
                if (isOpt) {
                    listOf("CE", "PE").forEach { ot ->
                        FilterChip(
                            selected = leg.optType == ot,
                            onClick = { onChange(leg.copy(optType = ot)) },
                            label = { Text(ot) },
                        )
                    }
                }
                Spacer(Modifier.weight(1f))
                IconButton(onClick = onRemove) {
                    Icon(Icons.Outlined.DeleteOutline, contentDescription = "Remove leg", tint = c.down)
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LabeledDropdown(
                    label = "Segment",
                    value = leg.segment,
                    options = listOf("OPTION" to "Option", "FUTURE" to "Future", "SPOT" to "Spot"),
                    onSelect = { onChange(leg.copy(segment = it)) },
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = leg.lots.toString(),
                    onValueChange = { v -> onChange(leg.copy(lots = v.toIntOrNull()?.coerceAtLeast(1) ?: 1)) },
                    label = { Text("Lots") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.weight(0.6f),
                )
            }

            if (leg.segment != "SPOT") {
                val expOpts = if (leg.segment == "FUTURE") {
                    listOf("CURRENT_MONTH" to "Current month", "NEXT_MONTH" to "Next month")
                } else {
                    expiryKinds.map { it.v to it.l }
                }
                LabeledDropdown(
                    label = "Expiry",
                    value = leg.expiry,
                    options = expOpts,
                    onSelect = { onChange(leg.copy(expiry = it)) },
                )
            }

            if (isOpt) {
                LabeledDropdown(
                    label = "Strike selector",
                    value = st.type,
                    options = StrikeTypes,
                    onSelect = { onChange(leg.copy(strike = st.copy(type = it, value = if (it == "PCT_SPOT_PREMIUM") "1" else st.value))) },
                )
                if (st.type == "ITM" || st.type == "OTM") {
                    OutlinedTextField(
                        value = st.steps.toString(),
                        onValueChange = { v -> onChange(leg.copy(strike = st.copy(steps = v.toIntOrNull()?.coerceIn(1, 60) ?: 1))) },
                        label = { Text("Steps from ATM") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth(),
                    )
                } else if (st.type != "ATM") {
                    val vLabel = when (st.type) {
                        "FIXED" -> "Strike price"
                        "DELTA" -> "Delta (0 - 1)"
                        "PCT_OTM" -> "% OTM"
                        "PCT_SPOT_PREMIUM" -> "Premium % of spot"
                        else -> "Premium (₹)"
                    }
                    OutlinedTextField(
                        value = st.value,
                        onValueChange = { v -> onChange(leg.copy(strike = st.copy(value = v))) },
                        label = { Text(vLabel) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LabeledDropdown(
                    label = "SL unit",
                    value = leg.sl.type,
                    options = SlUnits,
                    onSelect = { onChange(leg.copy(sl = leg.sl.copy(type = it))) },
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = leg.sl.value,
                    onValueChange = { v -> onChange(leg.copy(sl = leg.sl.copy(value = v))) },
                    label = { Text("Leg SL") },
                    placeholder = { Text("None") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(0.7f),
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                LabeledDropdown(
                    label = "TP unit",
                    value = leg.tp.type,
                    options = TpUnits,
                    onSelect = { onChange(leg.copy(tp = leg.tp.copy(type = it))) },
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = leg.tp.value,
                    onValueChange = { v -> onChange(leg.copy(tp = leg.tp.copy(value = v))) },
                    label = { Text("Leg TP") },
                    placeholder = { Text("None") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(0.7f),
                )
            }

            if (features.trailingSL) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    LabeledDropdown(
                        label = "Trail",
                        value = leg.trail.unit,
                        options = TrailUnits,
                        onSelect = { onChange(leg.copy(trail = leg.trail.copy(unit = it))) },
                        modifier = Modifier.weight(1.1f),
                    )
                    OutlinedTextField(
                        value = leg.trail.trigger,
                        onValueChange = { v -> onChange(leg.copy(trail = leg.trail.copy(trigger = v))) },
                        label = { Text("Every X") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(0.7f),
                    )
                    OutlinedTextField(
                        value = leg.trail.step,
                        onValueChange = { v -> onChange(leg.copy(trail = leg.trail.copy(step = v))) },
                        label = { Text("Move Y") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(0.7f),
                    )
                }
            }

            if (features.reEntry) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LabeledDropdown(
                        label = "Re-entry",
                        value = leg.reentry.on,
                        options = listOf("NONE" to "Never", "SL" to "After SL", "TP" to "After TP", "ANY" to "After either"),
                        onSelect = { onChange(leg.copy(reentry = leg.reentry.copy(on = it))) },
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = leg.reentry.count.toString(),
                        onValueChange = { v -> onChange(leg.copy(reentry = leg.reentry.copy(count = v.toIntOrNull()?.coerceIn(1, 10) ?: 1))) },
                        label = { Text("Max") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(0.55f),
                    )
                }
            }
        }
    }
}
