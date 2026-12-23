package com.example.ui.codespace

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.BookmarkBorder
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Save
import androidx.compose.material.icons.outlined.Search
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
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.repository.OptionsRepository
import com.example.data.repository.PineInputDef
import com.example.data.repository.TradingRepository
import com.example.ui.backtest.LabeledDropdown
import com.example.ui.charts.SymbolSearchSheet
import com.example.ui.components.BannerTone
import com.example.ui.components.StatusBanner
import com.example.ui.components.StatusPill
import com.example.ui.options.UnderlyingPickerSheet
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.TradingTheme

private val PineIntervals = listOf(
    "1" to "1m",
    "3" to "3m",
    "5" to "5m",
    "15" to "15m",
    "30" to "30m",
    "60" to "1h",
    "120" to "2h",
    "240" to "4h",
    "1440" to "1D",
)

private val PineSources = listOf("open", "high", "low", "close", "hl2", "hlc3", "ohlc4")
private val ExpiryOptions = listOf(
    "CURRENT_WEEK" to "Current Week",
    "NEXT_WEEK" to "Next Week",
    "CURRENT_MONTH" to "Current Month",
    "NEXT_MONTH" to "Next Month",
)
private val StrikeOptions = listOf(
    "ATM" to "ATM",
    "ITM" to "ITM",
    "OTM" to "OTM",
)
private val CountOptions = listOf("150" to "150 bars", "300" to "300 bars", "500" to "500 bars", "1000" to "1000 bars")

@Composable
fun CodespaceScreen(
    serverBaseUrl: String,
    optionsRepository: OptionsRepository,
    tradingRepository: TradingRepository,
    viewModel: CodespaceViewModel,
    onOpenResult: (String) -> Unit,
    onShowMessage: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val state by viewModel.uiState.collectAsState()
    var showUnderlyingPicker by remember { mutableStateOf(false) }
    var showInstrumentSearch by remember { mutableStateOf(false) }
    var showSaveDialog by remember { mutableStateOf(false) }
    var saveNameDraft by remember { mutableStateOf("") }
    var showSavedDialog by remember { mutableStateOf(false) }

    LaunchedEffect(serverBaseUrl) { viewModel.ensureLoaded(serverBaseUrl) }
    LaunchedEffect(state.lastMessage) {
        val msg = state.lastMessage ?: return@LaunchedEffect
        onShowMessage(msg)
        viewModel.clearMessage()
    }

    val lineCount = remember(state.activeSource) {
        state.activeSource.count { it == '\n' } + 1
    }
    val activeSamples = if (state.tab == CodespaceTab.STRATEGY) state.strategySamples else state.indicatorSamples

    Column(modifier = modifier.fillMaxSize().background(c.bg)) {
        // Header + Tabs
        Surface(color = c.surface, modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text(
                            text = "Codespace",
                            style = MaterialTheme.typography.titleLarge,
                            color = c.ink,
                        )
                        Text(
                            text = "Pine Script v4/v5/v6 editor & runner",
                            style = MaterialTheme.typography.bodySmall,
                            color = c.ink3,
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(
                            onClick = { showSavedDialog = true },
                            modifier = Modifier.testTag("codespace_saved_button"),
                        ) {
                            Icon(Icons.Outlined.BookmarkBorder, contentDescription = "Saved scripts", tint = c.ink2)
                        }
                        IconButton(
                            onClick = {
                                saveNameDraft = state.scriptName.ifBlank { state.parseMeta?.title.orEmpty() }
                                showSaveDialog = true
                            },
                            modifier = Modifier.testTag("codespace_save_button"),
                        ) {
                            Icon(Icons.Outlined.Save, contentDescription = "Save script", tint = c.accent)
                        }
                    }
                }

                SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
                    CodespaceTab.entries.forEachIndexed { idx, tab ->
                        SegmentedButton(
                            selected = state.tab == tab,
                            onClick = { viewModel.selectTab(tab) },
                            shape = SegmentedButtonDefaults.itemShape(index = idx, count = CodespaceTab.entries.size),
                            modifier = Modifier.testTag("codespace_tab_${tab.name.lowercase()}"),
                        ) {
                            Text(tab.label)
                        }
                    }
                }
            }
        }
        HorizontalDivider(color = c.line)

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Samples strip
            if (activeSamples.isNotEmpty()) {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("Samples", style = MaterialTheme.typography.labelMedium, color = c.ink2)
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            activeSamples.forEach { sample ->
                                FilterChip(
                                    selected = false,
                                    onClick = { viewModel.loadSample(sample) },
                                    label = { Text(sample.name, maxLines = 1) },
                                    modifier = Modifier.testTag("pine_sample_${sample.id}"),
                                )
                            }
                        }
                    }
                }
            }

            // Editor Card
            item {
                Surface(
                    color = c.surface,
                    shape = RoundedCornerShape(12.dp),
                    border = BorderStroke(1.dp, c.line),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            val meta = state.parseMeta
                            when {
                                state.parsing -> StatusPill("Parsing…", c.accent, c.accentSoft, c.accent)
                                meta != null && meta.errors.isNotEmpty() ->
                                    StatusPill("${meta.errors.size} syntax error(s)", c.down, c.downSoft, c.down)
                                meta != null -> {
                                    val ver = meta.version?.let { "v$it · " } ?: ""
                                    StatusPill("$ver${meta.kind}", c.up, c.upSoft, c.up)
                                }
                                else -> Text("Pine Script", style = MaterialTheme.typography.labelMedium, color = c.ink2)
                            }
                            Text(
                                text = "$lineCount lines",
                                style = MaterialTheme.typography.labelSmall,
                                color = c.ink3,
                            )
                        }

                        if (!state.parseMeta?.title.isNullOrBlank()) {
                            Text(
                                text = state.parseMeta?.title.orEmpty(),
                                style = MaterialTheme.typography.labelLarge,
                                color = c.ink,
                            )
                        }

                        OutlinedTextField(
                            value = state.activeSource,
                            onValueChange = viewModel::updateSource,
                            textStyle = TextStyle(
                                fontFamily = JetBrainsMonoFontFamily,
                                fontSize = 12.sp,
                                lineHeight = 18.sp,
                                color = c.ink,
                            ),
                            minLines = 10,
                            maxLines = 22,
                            placeholder = { Text("Paste Pine Script here…") },
                            modifier = Modifier.fillMaxWidth().testTag("codespace_editor_input"),
                        )
                    }
                }
            }

            // Parse errors / runtime errors
            val parseErrs = state.parseMeta?.errors.orEmpty()
            if (parseErrs.isNotEmpty()) {
                item {
                    StatusBanner(
                        text = parseErrs.joinToString("\n"),
                        tone = BannerTone.ERROR,
                    )
                }
            }
            if (!state.parseError.isNullOrBlank()) {
                item { StatusBanner(text = state.parseError!!, tone = BannerTone.WARNING) }
            }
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

            // Dynamic Inputs
            val inputs = state.parseMeta?.inputs.orEmpty()
            if (inputs.isNotEmpty()) {
                item {
                    PineInputsCard(
                        inputs = inputs,
                        values = state.inputValues,
                        bools = state.inputBools,
                        onTextChange = viewModel::setInputText,
                        onBoolChange = viewModel::setInputBool,
                    )
                }
            }

            // Tab-specific Config & Action
            if (state.tab == CodespaceTab.STRATEGY) {
                item {
                    StrategyConfigCard(
                        state = state,
                        onPickUnderlying = { showUnderlyingPicker = true },
                        onNameChange = viewModel::updateScriptName,
                        onInterval = { it.toIntOrNull()?.let(viewModel::setInterval) },
                        onFrom = viewModel::setFromDate,
                        onTo = viewModel::setToDate,
                        onLots = viewModel::setLots,
                        onMode = viewModel::setMode,
                        onExpiry = viewModel::setExpiry,
                        onStrikeType = viewModel::setStrikeType,
                        onStrikeSteps = viewModel::setStrikeSteps,
                        onSlippage = viewModel::setSlippagePoints,
                        onCharges = viewModel::setChargesOn,
                        onProcessOnClose = viewModel::setProcessOrdersOnClose,
                        onLongAction = viewModel::setLongAction,
                        onLongOptType = viewModel::setLongOptType,
                        onShortAction = viewModel::setShortAction,
                        onShortOptType = viewModel::setShortOptType,
                    )
                }
                item {
                    Button(
                        onClick = { viewModel.runStrategyBacktest(onSuccess = onOpenResult) },
                        enabled = !state.running,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                            .testTag("codespace_run_strategy_button"),
                    ) {
                        if (state.running) {
                            CircularProgressIndicator(
                                color = MaterialTheme.colorScheme.onPrimary,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(18.dp),
                            )
                            Spacer(Modifier.width(8.dp))
                            Text("Running backtest…")
                        } else {
                            Icon(Icons.Outlined.PlayArrow, contentDescription = null, modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Run Strategy Backtest")
                        }
                    }
                }
            } else {
                item {
                    Surface(
                        color = c.surface,
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, c.line),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Indicator Preview Settings", style = MaterialTheme.typography.titleSmall, color = c.ink)
                            OutlinedButton(
                                onClick = { showInstrumentSearch = true },
                                modifier = Modifier.fillMaxWidth().height(48.dp).testTag("codespace_pick_instrument"),
                            ) {
                                Icon(Icons.Outlined.Search, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(8.dp))
                                Text("Instrument: ${state.indicatorSymbol}")
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                LabeledDropdown(
                                    label = "Interval",
                                    value = state.indicatorInterval.toString(),
                                    options = PineIntervals,
                                    onSelect = { it.toIntOrNull()?.let(viewModel::setIndicatorInterval) },
                                    modifier = Modifier.weight(1f),
                                )
                                LabeledDropdown(
                                    label = "Candles",
                                    value = state.indicatorCount.toString(),
                                    options = CountOptions,
                                    onSelect = { it.toIntOrNull()?.let(viewModel::setIndicatorCount) },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
                item {
                    Button(
                        onClick = viewModel::runIndicatorPreview,
                        enabled = !state.running,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(50.dp)
                            .testTag("codespace_run_indicator_button"),
                    ) {
                        if (state.running) {
                            CircularProgressIndicator(
                                color = MaterialTheme.colorScheme.onPrimary,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(18.dp),
                            )
                            Spacer(Modifier.width(8.dp))
                            Text("Rendering…")
                        } else {
                            Icon(Icons.Outlined.PlayArrow, contentDescription = null, modifier = Modifier.size(20.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Plot Indicator")
                        }
                    }
                }
                state.indicatorResult?.let { res ->
                    item {
                        PineIndicatorPreviewChart(result = res)
                    }
                    if (res.warnings.isNotEmpty()) {
                        item {
                            StatusBanner(
                                text = "Warnings: ${res.warnings.joinToString(" · ")}",
                                tone = BannerTone.WARNING,
                            )
                        }
                    }
                    if (res.unsupported.isNotEmpty()) {
                        item {
                            StatusBanner(
                                text = "Unsupported calls skipped: ${res.unsupported.joinToString(", ")}",
                                tone = BannerTone.INFO,
                            )
                        }
                    }
                }
            }
            item { Spacer(Modifier.height(16.dp)) }
        }
    }

    if (showUnderlyingPicker) {
        UnderlyingPickerSheet(
            serverBaseUrl = serverBaseUrl,
            optionsRepository = optionsRepository,
            selectedKey = state.underlying,
            onSelect = { u ->
                viewModel.setUnderlying(u.key, u.name)
                showUnderlyingPicker = false
            },
            onDismiss = { showUnderlyingPicker = false },
        )
    }

    if (showInstrumentSearch) {
        SymbolSearchSheet(
            serverBaseUrl = serverBaseUrl,
            tradingRepository = tradingRepository,
            onSelect = { item ->
                viewModel.setIndicatorInstrument(item.id, item.symbol)
                showInstrumentSearch = false
            },
            onDismiss = { showInstrumentSearch = false },
        )
    }

    if (showSaveDialog) {
        AlertDialog(
            onDismissRequest = { showSaveDialog = false },
            title = { Text("Save Script Locally") },
            text = {
                OutlinedTextField(
                    value = saveNameDraft,
                    onValueChange = { saveNameDraft = it },
                    label = { Text("Script name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.saveCurrentScript(saveNameDraft)
                        showSaveDialog = false
                    },
                ) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { showSaveDialog = false }) { Text("Cancel") }
            },
        )
    }

    if (showSavedDialog) {
        AlertDialog(
            onDismissRequest = { showSavedDialog = false },
            title = { Text("Saved Scripts (${state.savedScripts.size})") },
            text = {
                if (state.savedScripts.isEmpty()) {
                    Text("No saved scripts yet. Tap the save icon to store scripts on this device.", color = c.ink2)
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        state.savedScripts.take(12).forEach { s ->
                            Surface(
                                color = c.surface2,
                                shape = RoundedCornerShape(8.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(s.name, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium), color = c.ink)
                                        Text(s.kind, style = MaterialTheme.typography.labelSmall, color = c.ink3)
                                    }
                                    TextButton(
                                        onClick = {
                                            viewModel.loadSavedScript(s)
                                            showSavedDialog = false
                                        },
                                    ) { Text("Load") }
                                    IconButton(onClick = { viewModel.deleteSavedScript(s.id) }) {
                                        Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete", tint = c.down)
                                    }
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showSavedDialog = false }) { Text("Close") }
            },
        )
    }
}

@Composable
private fun PineInputsCard(
    inputs: List<PineInputDef>,
    values: Map<String, String>,
    bools: Map<String, Boolean>,
    onTextChange: (String, String) -> Unit,
    onBoolChange: (String, Boolean) -> Unit,
) {
    val c = TradingTheme.colors
    Surface(
        color = c.surface,
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, c.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Script Inputs (${inputs.size})", style = MaterialTheme.typography.titleSmall, color = c.ink)
            inputs.forEach { inp ->
                when {
                    inp.type == "bool" -> {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(inp.title, style = MaterialTheme.typography.bodyMedium, color = c.ink, modifier = Modifier.weight(1f))
                            Switch(
                                checked = bools[inp.name] ?: inp.defaultBool,
                                onCheckedChange = { onBoolChange(inp.name, it) },
                            )
                        }
                    }
                    inp.type == "source" -> {
                        LabeledDropdown(
                            label = inp.title,
                            value = values[inp.name] ?: inp.defaultValue.ifBlank { "close" },
                            options = PineSources.map { it to it },
                            onSelect = { onTextChange(inp.name, it) },
                        )
                    }
                    inp.options.isNotEmpty() -> {
                        LabeledDropdown(
                            label = inp.title,
                            value = values[inp.name] ?: inp.defaultValue,
                            options = inp.options.map { it to it },
                            onSelect = { onTextChange(inp.name, it) },
                        )
                    }
                    else -> {
                        val isNum = inp.type == "int" || inp.type == "float"
                        OutlinedTextField(
                            value = values[inp.name] ?: inp.defaultValue,
                            onValueChange = { onTextChange(inp.name, it) },
                            label = { Text(inp.title) },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(
                                keyboardType = if (isNum) KeyboardType.Decimal else KeyboardType.Text,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun StrategyConfigCard(
    state: CodespaceUiState,
    onPickUnderlying: () -> Unit,
    onNameChange: (String) -> Unit,
    onInterval: (String) -> Unit,
    onFrom: (String) -> Unit,
    onTo: (String) -> Unit,
    onLots: (String) -> Unit,
    onMode: (String) -> Unit,
    onExpiry: (String) -> Unit,
    onStrikeType: (String) -> Unit,
    onStrikeSteps: (String) -> Unit,
    onSlippage: (String) -> Unit,
    onCharges: (Boolean) -> Unit,
    onProcessOnClose: (Boolean) -> Unit,
    onLongAction: (String) -> Unit,
    onLongOptType: (String) -> Unit,
    onShortAction: (String) -> Unit,
    onShortOptType: (String) -> Unit,
) {
    val c = TradingTheme.colors
    Surface(
        color = c.surface,
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, c.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Backtest Settings", style = MaterialTheme.typography.titleSmall, color = c.ink)
            OutlinedTextField(
                value = state.scriptName,
                onValueChange = onNameChange,
                label = { Text("Run name (optional)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedButton(
                onClick = onPickUnderlying,
                modifier = Modifier.fillMaxWidth().height(48.dp).testTag("codespace_pick_underlying"),
            ) {
                Text("Underlying: ${state.underlyingLabel} (${state.underlying})")
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                LabeledDropdown(
                    label = "Interval",
                    value = state.interval.toString(),
                    options = PineIntervals,
                    onSelect = onInterval,
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = state.lots,
                    onValueChange = onLots,
                    label = { Text("Lots") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.weight(0.8f),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = state.fromDate,
                    onValueChange = onFrom,
                    label = { Text("From (YYYY-MM-DD)") },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = state.toDate,
                    onValueChange = onTo,
                    label = { Text("To (YYYY-MM-DD)") },
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = state.mode == "underlying",
                    onClick = { onMode("underlying") },
                    label = { Text("Underlying / Futures") },
                )
                FilterChip(
                    selected = state.mode == "options",
                    onClick = { onMode("options") },
                    label = { Text("Map to Options") },
                )
            }
            if (state.mode == "options") {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    LabeledDropdown(
                        label = "Expiry",
                        value = state.expiry,
                        options = ExpiryOptions,
                        onSelect = onExpiry,
                        modifier = Modifier.weight(1f),
                    )
                    LabeledDropdown(
                        label = "Strike",
                        value = state.strikeType,
                        options = StrikeOptions,
                        onSelect = onStrikeType,
                        modifier = Modifier.weight(0.8f),
                    )
                }
                if (state.strikeType != "ATM") {
                    OutlinedTextField(
                        value = state.strikeSteps,
                        onValueChange = onStrikeSteps,
                        label = { Text("Strike steps") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    LabeledDropdown(
                        label = "Long → Action",
                        value = state.longAction,
                        options = listOf("BUY" to "BUY", "SELL" to "SELL"),
                        onSelect = onLongAction,
                        modifier = Modifier.weight(1f),
                    )
                    LabeledDropdown(
                        label = "Option",
                        value = state.longOptType,
                        options = listOf("CE" to "CE", "PE" to "PE"),
                        onSelect = onLongOptType,
                        modifier = Modifier.weight(0.7f),
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    LabeledDropdown(
                        label = "Short → Action",
                        value = state.shortAction,
                        options = listOf("BUY" to "BUY", "SELL" to "SELL"),
                        onSelect = onShortAction,
                        modifier = Modifier.weight(1f),
                    )
                    LabeledDropdown(
                        label = "Option",
                        value = state.shortOptType,
                        options = listOf("CE" to "CE", "PE" to "PE"),
                        onSelect = onShortOptType,
                        modifier = Modifier.weight(0.7f),
                    )
                }
            }
            OutlinedTextField(
                value = state.slippagePoints,
                onValueChange = onSlippage,
                label = { Text("Slippage (points)") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.fillMaxWidth(),
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Include charges", style = MaterialTheme.typography.bodyMedium, color = c.ink)
                Switch(checked = state.chargesOn, onCheckedChange = onCharges)
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Process orders on close", style = MaterialTheme.typography.bodyMedium, color = c.ink)
                Switch(checked = state.processOrdersOnClose, onCheckedChange = onProcessOnClose)
            }
        }
    }
}
