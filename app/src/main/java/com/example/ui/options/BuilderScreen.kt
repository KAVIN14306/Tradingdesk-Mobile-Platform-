package com.example.ui.options

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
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
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Remove
import androidx.compose.material.icons.outlined.ShowChart
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.core.BlackScholes
import com.example.core.Formatters
import com.example.data.api.TradeModeResponse
import com.example.data.repository.OptionsRepository
import com.example.ui.components.BannerTone
import com.example.ui.components.EmptyPlaceholder
import com.example.ui.components.FundsBox
import com.example.ui.components.StatusBanner
import com.example.ui.theme.TabularNumberStyle
import com.example.ui.theme.TradingTheme
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

@Composable
fun BuilderScreen(
    serverBaseUrl: String,
    tradeMode: TradeModeResponse?,
    optionsRepository: OptionsRepository,
    viewModel: BuilderViewModel,
    onShowMessage: (String) -> Unit,
    onNavigatePaper: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val state by viewModel.uiState.collectAsState()
    val isReal = tradeMode?.isReal == true

    var showUnderlyingPicker by remember { mutableStateOf(false) }
    var confirmRealPlace by remember { mutableStateOf(false) }

    DisposableEffect(serverBaseUrl) {
        viewModel.attach(serverBaseUrl)
        onDispose { }
    }

    LaunchedEffect(state.message) {
        state.message?.let { msg ->
            onShowMessage(msg)
            viewModel.clearMessage()
        }
    }

    val payoff = state.payoff
    val step = state.priced?.step ?: 50.0
    val spot = state.priced?.spot

    LazyColumn(
        modifier = modifier.fillMaxSize().background(c.bg).padding(horizontal = 14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        contentPadding = PaddingValues(top = 10.dp, bottom = 24.dp),
    ) {
        // Header + Underlying Picker + Width Stepper
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Surface(
                    onClick = { showUnderlyingPicker = true },
                    shape = RoundedCornerShape(10.dp),
                    color = c.surface,
                    border = BorderStroke(1.dp, c.line),
                    modifier = Modifier.weight(1f).height(48.dp).testTag("builder_underlying_picker"),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(state.underlyingName, style = MaterialTheme.typography.titleSmall, color = c.ink, maxLines = 1)
                            if (spot != null && spot > 0.0) {
                                Text(
                                    text = "Spot ${Formatters.number(spot, 2)} · Step ${Formatters.strike(step)}",
                                    style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                                    color = c.ink2,
                                )
                            }
                        }
                        Icon(Icons.Outlined.ExpandMore, contentDescription = "Change underlying", tint = c.ink2)
                    }
                }

                // Strike gap stepper
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = c.surface,
                    border = BorderStroke(1.dp, c.line),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = { viewModel.setWidthSteps(state.widthSteps - 1) }) {
                            Icon(Icons.Outlined.Remove, contentDescription = "Narrower gap", modifier = Modifier.size(18.dp))
                        }
                        Text(
                            text = "${state.widthSteps}w",
                            style = MaterialTheme.typography.labelLarge.merge(TabularNumberStyle),
                            color = c.ink,
                        )
                        IconButton(onClick = { viewModel.setWidthSteps(state.widthSteps + 1) }) {
                            Icon(Icons.Outlined.Add, contentDescription = "Wider gap", modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }
        }

        // 13 Strategy Template chips
        item {
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                BlackScholes.templates.forEach { tpl ->
                    FilterChip(
                        selected = false,
                        onClick = { viewModel.applyTemplate(tpl) },
                        label = { Text(tpl.name) },
                        modifier = Modifier.testTag("builder_tpl_${tpl.id}"),
                    )
                }
            }
        }

        if (!state.error.isNullOrBlank()) {
            item { StatusBanner(text = state.error!!, tone = BannerTone.ERROR) }
        }

        // Payoff Chart Card
        item {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = c.surface,
                border = BorderStroke(1.dp, c.line),
                modifier = Modifier.fillMaxWidth(),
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
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Payoff", style = MaterialTheme.typography.titleMedium, color = c.ink)
                            if (state.isPricing) {
                                CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp, color = c.accent)
                            }
                        }
                        if (payoff != null && payoff.minDays > 0.05) {
                            OutlinedButton(
                                onClick = viewModel::toggleTimeDecayPlayback,
                                contentPadding = PaddingValues(horizontal = 12.dp),
                                modifier = Modifier.height(48.dp).testTag("builder_time_decay_button"),
                            ) {
                                Icon(
                                    imageVector = if (state.isPlayingDecay) Icons.Outlined.Pause else Icons.Outlined.PlayArrow,
                                    contentDescription = null,
                                    modifier = Modifier.size(18.dp),
                                )
                                Spacer(Modifier.width(4.dp))
                                Text(if (state.isPlayingDecay) "Pause" else "Time decay")
                            }
                        }
                    }

                    when {
                        state.legs.isEmpty() -> EmptyPlaceholder(
                            icon = Icons.Outlined.ShowChart,
                            title = "No legs yet",
                            subtitle = "Pick one of the 13 strategy templates above or tap Add leg below.",
                        )
                        payoff == null -> Box(
                            modifier = Modifier.fillMaxWidth().height(220.dp),
                            contentAlignment = Alignment.Center,
                        ) { CircularProgressIndicator(color = c.accent) }
                        else -> {
                            PayoffCanvasChart(
                                data = payoff,
                                daysForward = state.daysForward,
                            )
                            // Sliders
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text("Days passed", style = MaterialTheme.typography.labelMedium, color = c.ink2)
                                    Text(
                                        "${Formatters.number(state.daysForward, 1)} of ${Formatters.number(payoff.minDays, 1)}",
                                        style = MaterialTheme.typography.labelMedium.merge(TabularNumberStyle),
                                        color = c.ink,
                                    )
                                }
                                Slider(
                                    value = state.daysForward.toFloat(),
                                    onValueChange = { viewModel.setDaysForward(it.toDouble()) },
                                    valueRange = 0f..max(0.1f, payoff.minDays.toFloat()),
                                )

                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text("Volatility change (IV)", style = MaterialTheme.typography.labelMedium, color = c.ink2)
                                    Text(
                                        "${if (state.ivShiftPts > 0) "+" else ""}${Formatters.number(state.ivShiftPts, 0)} pts",
                                        style = MaterialTheme.typography.labelMedium.merge(TabularNumberStyle),
                                        color = c.ink,
                                    )
                                }
                                Slider(
                                    value = state.ivShiftPts.toFloat(),
                                    onValueChange = { viewModel.setIvShift(it.toDouble()) },
                                    valueRange = -10f..10f,
                                    steps = 19,
                                )

                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text("Chart range", style = MaterialTheme.typography.labelMedium, color = c.ink2)
                                    Text(
                                        "±${state.rangePct}%",
                                        style = MaterialTheme.typography.labelMedium.merge(TabularNumberStyle),
                                        color = c.ink,
                                    )
                                }
                                Slider(
                                    value = state.rangePct.toFloat(),
                                    onValueChange = { viewModel.setRangePct(it.toInt()) },
                                    valueRange = 2f..20f,
                                    steps = 17,
                                )
                            }
                        }
                    }
                }
            }
        }

        // At-a-glance Analytics + Greeks + FundsBox
        if (payoff != null) {
            item {
                val an = payoff.analysis
                val g = payoff.greeks
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = c.surface,
                    border = BorderStroke(1.dp, c.line),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("At a glance", style = MaterialTheme.typography.titleMedium, color = c.ink)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            AnalyticsCell(
                                label = "Max profit",
                                value = if (an.maxProfit.isInfinite()) "Unlimited" else Formatters.rupees(an.maxProfit, signed = true),
                                valueColor = c.up,
                                modifier = Modifier.weight(1f),
                            )
                            AnalyticsCell(
                                label = "Max loss",
                                value = if (an.maxLoss.isInfinite()) "Unlimited" else Formatters.rupees(an.maxLoss, signed = true),
                                valueColor = c.down,
                                modifier = Modifier.weight(1f),
                            )
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            AnalyticsCell(
                                label = "Chance of profit",
                                value = "${Formatters.number(an.pop * 100.0, 0)}%",
                                valueColor = c.ink,
                                modifier = Modifier.weight(1f),
                            )
                            AnalyticsCell(
                                label = if (payoff.netPremium >= 0) "Net credit" else "Net debit",
                                value = Formatters.rupees(abs(payoff.netPremium)),
                                valueColor = c.ink,
                                modifier = Modifier.weight(1f),
                            )
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            AnalyticsCell(
                                label = if (an.breakevens.size == 1) "Breakeven" else "Breakevens",
                                value = if (an.breakevens.isEmpty()) "None in range" else an.breakevens.joinToString(", ") { Formatters.number(it, 0) },
                                valueColor = c.ink,
                                modifier = Modifier.weight(1.4f),
                            )
                            if (an.maxProfit.isFinite() && an.maxLoss.isFinite() && an.maxLoss < 0.0) {
                                AnalyticsCell(
                                    label = "Reward / Risk",
                                    value = Formatters.number(an.maxProfit / -an.maxLoss, 2),
                                    valueColor = c.ink,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }

                        HorizontalDivider(color = c.line2)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            GreekBadge("Delta", Formatters.number(g.delta, 1), c.ink)
                            GreekBadge("Gamma", Formatters.number(g.gamma, 3), c.ink)
                            GreekBadge("Theta", Formatters.number(g.theta, 0), if (g.theta > 0) c.up else if (g.theta < 0) c.down else c.ink)
                            GreekBadge("Vega", Formatters.number(g.vega, 0), c.ink)
                        }
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text("Projected P&L at spot", style = MaterialTheme.typography.bodySmall, color = c.ink2)
                            Text(
                                text = Formatters.rupees(payoff.valueNow, signed = true),
                                style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle),
                                color = if (payoff.valueNow > 0) c.up else if (payoff.valueNow < 0) c.down else c.ink,
                            )
                        }

                        FundsBox(funds = state.funds, failed = state.fundsError)
                    }
                }
            }
        }

        // Legs header
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Legs (${state.legs.size})", style = MaterialTheme.typography.titleMedium, color = c.ink)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (state.legs.isNotEmpty()) {
                        TextButton(onClick = viewModel::clearLegs, modifier = Modifier.height(48.dp)) {
                            Text("Clear")
                        }
                    }
                    OutlinedButton(
                        onClick = viewModel::addLeg,
                        modifier = Modifier.height(48.dp).testTag("builder_add_leg_button"),
                    ) {
                        Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Add leg")
                    }
                }
            }
        }

        itemsIndexed(state.legs, key = { _, leg -> leg.id }) { idx, leg ->
            val liveLtp = state.priced?.legs?.getOrNull(idx)?.ltp
            EditableLegCard(
                leg = leg,
                step = step,
                expiries = state.expiries,
                liveLtp = liveLtp,
                onChange = { next, reprice -> viewModel.updateLeg(next, reprice) },
                onRemove = { viewModel.removeLeg(leg.id) },
            )
        }

        // Action button
        if (state.legs.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (isReal) {
                        StatusBanner(
                            text = "REAL mode is active. Placing orders will route all option legs to ${tradeMode.execBrokerName ?: "your broker"}.",
                            tone = BannerTone.WARNING,
                        )
                    }
                    Button(
                        onClick = {
                            if (isReal) confirmRealPlace = true
                            else viewModel.placeAllLegs(isReal = false) { onNavigatePaper() }
                        },
                        enabled = !state.busy && state.priced != null,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = if (isReal) c.down else c.accent,
                            contentColor = Color.White,
                        ),
                        modifier = Modifier.fillMaxWidth().height(48.dp).testTag("builder_place_all_button"),
                    ) {
                        if (state.busy) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = Color.White)
                        } else {
                            Icon(Icons.Outlined.AccountBalanceWallet, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text(if (isReal) "Place strategy orders (REAL)" else "Place in paper account")
                        }
                    }
                    Text(
                        text = "Margin for short options is approximate. Probability of profit assumes a log-normal market and current implied volatility.",
                        style = MaterialTheme.typography.labelSmall,
                        color = c.ink3,
                    )
                }
            }
        }
    }

    if (showUnderlyingPicker) {
        UnderlyingPickerSheet(
            serverBaseUrl = serverBaseUrl,
            optionsRepository = optionsRepository,
            selectedKey = state.underlyingKey,
            onSelect = viewModel::selectUnderlying,
            onDismiss = { showUnderlyingPicker = false },
        )
    }

    if (confirmRealPlace) {
        val count = state.legs.count { it.type != "FUT" }
        AlertDialog(
            onDismissRequest = { confirmRealPlace = false },
            title = { Text("Confirm REAL strategy") },
            text = { Text("Send $count REAL market order(s) to your ${tradeMode?.execBrokerName ?: "broker"} account?") },
            confirmButton = {
                Button(
                    onClick = {
                        confirmRealPlace = false
                        viewModel.placeAllLegs(isReal = true) { onNavigatePaper() }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = c.down, contentColor = Color.White),
                ) { Text("Send REAL orders") }
            },
            dismissButton = { TextButton(onClick = { confirmRealPlace = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun AnalyticsCell(label: String, value: String, valueColor: Color, modifier: Modifier = Modifier) {
    val c = TradingTheme.colors
    Column(modifier = modifier) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = c.ink3)
        Text(value, style = MaterialTheme.typography.titleMedium.merge(TabularNumberStyle), color = valueColor)
    }
}

@Composable
private fun GreekBadge(label: String, value: String, color: Color) {
    val c = TradingTheme.colors
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = c.ink3)
        Text(value, style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle), color = color)
    }
}

@Composable
private fun EditableLegCard(
    leg: EditableLeg,
    step: Double,
    expiries: List<String>,
    liveLtp: Double?,
    onChange: (EditableLeg, repriceNeeded: Boolean) -> Unit,
    onRemove: () -> Unit,
) {
    val c = TradingTheme.colors
    var expiryMenuOpen by remember { mutableStateOf(false) }
    var premText by remember(leg.id, liveLtp, leg.strike, leg.expiry, leg.type) {
        mutableStateOf(
            leg.customPremium?.let { Formatters.number(it, 2) }
                ?: liveLtp?.let { String.format(java.util.Locale.US, "%.2f", it) }.orEmpty(),
        )
    }

    Surface(
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Surface(
                    onClick = { onChange(leg.copy(side = -leg.side), false) },
                    shape = RoundedCornerShape(8.dp),
                    color = if (leg.side > 0) c.up else c.down,
                    modifier = Modifier.height(48.dp),
                ) {
                    Box(modifier = Modifier.padding(horizontal = 14.dp), contentAlignment = Alignment.Center) {
                        Text(if (leg.side > 0) "BUY" else "SELL", style = MaterialTheme.typography.labelLarge, color = Color.White)
                    }
                }

                // Cycle CE / PE / FUT
                FilterChip(
                    selected = true,
                    onClick = {
                        val nextType = when (leg.type) {
                            "CE" -> "PE"
                            "PE" -> "FUT"
                            else -> "CE"
                        }
                        onChange(leg.copy(type = nextType, customPremium = null), true)
                    },
                    label = { Text(leg.type) },
                )

                if (leg.type != "FUT") {
                    Box {
                        OutlinedButton(
                            onClick = { expiryMenuOpen = true },
                            contentPadding = PaddingValues(horizontal = 10.dp),
                            modifier = Modifier.height(48.dp),
                        ) {
                            Text(Formatters.fmtExpiry(leg.expiry), style = MaterialTheme.typography.labelMedium)
                        }
                        DropdownMenu(expanded = expiryMenuOpen, onDismissRequest = { expiryMenuOpen = false }) {
                            expiries.forEach { exp ->
                                DropdownMenuItem(
                                    text = { Text(Formatters.fmtExpiry(exp)) },
                                    onClick = {
                                        expiryMenuOpen = false
                                        onChange(leg.copy(expiry = exp, customPremium = null), true)
                                    },
                                )
                            }
                        }
                    }
                } else {
                    Text("At spot", style = MaterialTheme.typography.bodySmall, color = c.ink2, modifier = Modifier.weight(1f))
                }

                Spacer(Modifier.weight(1f))

                IconButton(onClick = onRemove) {
                    Icon(Icons.Outlined.DeleteOutline, contentDescription = "Remove leg", tint = c.ink3)
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (leg.type != "FUT") {
                    // Strike stepper
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = c.surface2,
                        border = BorderStroke(1.dp, c.line),
                        modifier = Modifier.weight(1.3f),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                            IconButton(onClick = { onChange(leg.copy(strike = leg.strike - step, customPremium = null), true) }) {
                                Icon(Icons.Outlined.Remove, contentDescription = "Lower strike", modifier = Modifier.size(18.dp))
                            }
                            Text(
                                text = Formatters.strike(leg.strike),
                                style = MaterialTheme.typography.labelLarge.merge(TabularNumberStyle),
                                color = c.ink,
                            )
                            IconButton(onClick = { onChange(leg.copy(strike = leg.strike + step, customPremium = null), true) }) {
                                Icon(Icons.Outlined.Add, contentDescription = "Higher strike", modifier = Modifier.size(18.dp))
                            }
                        }
                    }
                }

                // Lots stepper
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = c.surface2,
                    border = BorderStroke(1.dp, c.line),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = { if (leg.lots > 1) onChange(leg.copy(lots = leg.lots - 1), true) }) {
                            Icon(Icons.Outlined.Remove, contentDescription = "Fewer lots", modifier = Modifier.size(18.dp))
                        }
                        Text("${leg.lots}L", style = MaterialTheme.typography.labelLarge.merge(TabularNumberStyle), color = c.ink)
                        IconButton(onClick = { onChange(leg.copy(lots = (leg.lots + 1).coerceAtMost(500)), true) }) {
                            Icon(Icons.Outlined.Add, contentDescription = "More lots", modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }

            if (leg.type != "FUT") {
                OutlinedTextField(
                    value = premText,
                    onValueChange = { txt ->
                        premText = txt
                        val parsed = txt.toDoubleOrNull()
                        onChange(leg.copy(customPremium = parsed), false)
                    },
                    label = { Text("Premium (override)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
private fun PayoffCanvasChart(
    data: PayoffCurveData,
    daysForward: Double,
) {
    val c = TradingTheme.colors
    var touchIdx by remember(data.xs) { mutableIntStateOf(-1) }

    val allYs = remember(data) {
        buildList {
            addAll(data.expiryYs)
            addAll(data.todayYs)
            data.futureYs?.let { addAll(it) }
            add(0.0)
        }
    }
    val yMinRaw = remember(allYs) { allYs.minOrNull() ?: -1000.0 }
    val yMaxRaw = remember(allYs) { allYs.maxOrNull() ?: 1000.0 }
    val pad = ((yMaxRaw - yMinRaw).coerceAtLeast(100.0)) * 0.14
    val yMin = yMinRaw - pad
    val yMax = yMaxRaw + pad

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        // Crosshair readout when dragging/tapping
        val inspect = if (touchIdx in data.xs.indices) touchIdx else null
        if (inspect != null) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(c.surface2)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = "Spot ${Formatters.number(data.xs[inspect], 0)}",
                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle),
                    color = c.ink,
                )
                val expV = data.expiryYs[inspect]
                Text(
                    text = "Exp ${Formatters.rupees(expV, signed = true)}",
                    style = MaterialTheme.typography.labelMedium.merge(TabularNumberStyle),
                    color = if (expV >= 0) c.up else c.down,
                )
                val t0V = data.todayYs[inspect]
                Text(
                    text = "T+0 ${Formatters.rupees(t0V, signed = true)}",
                    style = MaterialTheme.typography.labelMedium.merge(TabularNumberStyle),
                    color = c.accent,
                )
            }
        }

        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(230.dp)
                .pointerInput(data.xs) {
                    detectTapGestures { offset ->
                        if (size.width > 0 && data.xs.isNotEmpty()) {
                            touchIdx = ((offset.x / size.width) * data.xs.lastIndex).toInt().coerceIn(0, data.xs.lastIndex)
                        }
                    }
                }
                .pointerInput(data.xs) {
                    detectHorizontalDragGestures { change, _ ->
                        if (size.width > 0 && data.xs.isNotEmpty()) {
                            touchIdx = ((change.position.x / size.width) * data.xs.lastIndex).toInt().coerceIn(0, data.xs.lastIndex)
                        }
                    }
                },
        ) {
            if (data.xs.size < 2) return@Canvas
            val w = size.width
            val h = size.height
            val xSpan = (data.hi - data.lo).coerceAtLeast(1.0)
            val ySpan = (yMax - yMin).coerceAtLeast(1.0)

            fun px(x: Double): Float = (((x - data.lo) / xSpan) * w).toFloat()
            fun py(y: Double): Float = (((yMax - y) / ySpan) * h).toFloat()
            val zeroY = py(0.0).coerceIn(0f, h)

            // Green profit fill / red loss fill around ₹0 for At Expiry
            val profitPath = Path()
            val lossPath = Path()
            profitPath.moveTo(px(data.xs.first()), zeroY)
            lossPath.moveTo(px(data.xs.first()), zeroY)
            data.xs.indices.forEach { i ->
                val x = px(data.xs[i])
                val y = py(data.expiryYs[i])
                profitPath.lineTo(x, min(y, zeroY))
                lossPath.lineTo(x, max(y, zeroY))
            }
            profitPath.lineTo(px(data.xs.last()), zeroY)
            profitPath.close()
            lossPath.lineTo(px(data.xs.last()), zeroY)
            lossPath.close()
            drawPath(profitPath, color = c.up.copy(alpha = 0.16f))
            drawPath(lossPath, color = c.down.copy(alpha = 0.16f))

            // Zero line
            drawLine(color = c.line, start = Offset(0f, zeroY), end = Offset(w, zeroY), strokeWidth = 1.6f)

            // Spot vertical dashed line
            if (data.spot in data.lo..data.hi) {
                val sx = px(data.spot)
                drawLine(
                    color = c.ink3.copy(alpha = 0.7f),
                    start = Offset(sx, 0f),
                    end = Offset(sx, h),
                    strokeWidth = 1.5f,
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f)),
                )
            }

            // Today (T+0) dashed accent line
            val t0Path = Path()
            data.xs.indices.forEach { i ->
                val x = px(data.xs[i])
                val y = py(data.todayYs[i])
                if (i == 0) t0Path.moveTo(x, y) else t0Path.lineTo(x, y)
            }
            drawPath(
                path = t0Path,
                color = c.accent,
                style = Stroke(width = 3.5f, pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 8f))),
            )

            // Future T+days blue line
            data.futureYs?.let { fYs ->
                val fPath = Path()
                data.xs.indices.forEach { i ->
                    val x = px(data.xs[i])
                    val y = py(fYs[i])
                    if (i == 0) fPath.moveTo(x, y) else fPath.lineTo(x, y)
                }
                drawPath(path = fPath, color = c.blue, style = Stroke(width = 3.5f))
            }

            // At expiry solid line
            val expPath = Path()
            data.xs.indices.forEach { i ->
                val x = px(data.xs[i])
                val y = py(data.expiryYs[i])
                if (i == 0) expPath.moveTo(x, y) else expPath.lineTo(x, y)
            }
            drawPath(path = expPath, color = c.ink, style = Stroke(width = 4.5f))

            // Breakeven dots
            data.analysis.breakevens.filter { it in data.lo..data.hi }.forEach { be ->
                val bx = px(be)
                drawCircle(color = c.ink, radius = 7f, center = Offset(bx, zeroY))
                drawCircle(color = c.surface, radius = 4f, center = Offset(bx, zeroY))
            }

            // Touch crosshair
            if (inspect != null) {
                val tx = px(data.xs[inspect])
                drawLine(color = c.accent.copy(alpha = 0.6f), start = Offset(tx, 0f), end = Offset(tx, h), strokeWidth = 2f)
                drawCircle(color = c.ink, radius = 6f, center = Offset(tx, py(data.expiryYs[inspect])))
                drawCircle(color = c.accent, radius = 6f, center = Offset(tx, py(data.todayYs[inspect])))
            }
        }

        // X-axis range labels & legend
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text(Formatters.number(data.lo, 0), style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = c.ink3)
            Text("Spot ${Formatters.number(data.spot, 0)}", style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = c.ink2)
            Text(Formatters.number(data.hi, 0), style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = c.ink3)
        }
        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            LegendItem("At expiry", c.ink)
            LegendItem("Today", c.accent)
            if (data.futureYs != null) {
                LegendItem("After ${Formatters.number(daysForward, 1)}d", c.blue)
            }
        }
    }
}

@Composable
private fun LegendItem(label: String, color: Color) {
    val c = TradingTheme.colors
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
        Box(Modifier.size(width = 14.dp, height = 3.dp).clip(RoundedCornerShape(2.dp)).background(color))
        Text(label, style = MaterialTheme.typography.labelSmall, color = c.ink2)
    }
}
