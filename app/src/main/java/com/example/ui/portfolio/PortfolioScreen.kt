package com.example.ui.portfolio

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material.icons.outlined.Remove
import androidx.compose.material.icons.outlined.Save
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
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
import com.example.core.Formatters
import com.example.ui.backtest.CorrelationMatrixCard
import com.example.ui.backtest.LabeledDropdown
import com.example.ui.backtest.MonthHeatmapGrid
import com.example.ui.backtest.PortfolioEquityCanvas
import com.example.ui.backtest.PortfolioPalette
import com.example.ui.components.BannerTone
import com.example.ui.components.EmptyPlaceholder
import com.example.ui.components.StatusBanner
import com.example.ui.theme.TabularNumberStyle
import com.example.ui.theme.TradingTheme
import kotlin.math.abs

@Composable
fun PortfolioScreen(
    serverBaseUrl: String,
    viewModel: PortfolioViewModel,
    onOpenBacktest: () -> Unit,
    onShowMessage: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val state by viewModel.uiState.collectAsState()

    LaunchedEffect(serverBaseUrl) { viewModel.attach(serverBaseUrl) }
    LaunchedEffect(state.message) {
        val m = state.message ?: return@LaunchedEffect
        onShowMessage(m)
        viewModel.clearMessage()
    }

    var showSaveDialog by remember { mutableStateOf(false) }
    var saveName by remember { mutableStateOf("My portfolio") }

    val filteredRuns = remember(state.runs, state.searchQuery) {
        state.runs.filter { r ->
            state.searchQuery.isBlank() || r.name.contains(state.searchQuery, true) || r.underlying.contains(state.searchQuery, true)
        }
    }

    Column(modifier = modifier.fillMaxSize().background(c.bg)) {
        // Header
        Surface(color = c.surface, modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Portfolio Combiner", style = MaterialTheme.typography.titleLarge, color = c.ink)
                    Text("Joint equity, drawdown & correlation", style = MaterialTheme.typography.bodySmall, color = c.ink3)
                }
                if (state.activePortfolioId != null) {
                    IconButton(onClick = viewModel::deleteActivePortfolio) {
                        Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete saved portfolio", tint = c.down)
                    }
                }
                IconButton(
                    onClick = {
                        val existing = state.savedPortfolios.firstOrNull { it.id == state.activePortfolioId }
                        saveName = existing?.name ?: "My portfolio"
                        showSaveDialog = true
                    },
                    enabled = state.weights.isNotEmpty(),
                    modifier = Modifier.testTag("portfolio_save_button"),
                ) {
                    Icon(Icons.Outlined.Save, contentDescription = "Save portfolio", tint = if (state.weights.isNotEmpty()) c.accent else c.ink3)
                }
            }
        }
        HorizontalDivider(color = c.line)

        when {
            state.isLoading && state.runs.isEmpty() -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = c.accent, strokeWidth = 2.5.dp)
            }
            state.runs.isEmpty() -> Box(Modifier.fillMaxSize().padding(16.dp), contentAlignment = Alignment.Center) {
                EmptyPlaceholder(
                    icon = Icons.Outlined.Layers,
                    title = "No backtests to combine",
                    subtitle = "Run two or more strategies in Backtest Builder, then combine them here.",
                    actionLabel = "Run backtest",
                    onAction = onOpenBacktest,
                )
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize().padding(horizontal = 14.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    item { Spacer(Modifier.height(2.dp)) }

                    if (state.savedPortfolios.isNotEmpty()) {
                        item {
                            LabeledDropdown(
                                label = "Saved portfolios",
                                value = state.activePortfolioId.orEmpty(),
                                options = state.savedPortfolios.map { it.id to it.name },
                                onSelect = { id ->
                                    state.savedPortfolios.firstOrNull { it.id == id }?.let(viewModel::loadSavedPortfolio)
                                },
                            )
                        }
                    }

                    // 1. Selector card
                    item {
                        PortCard("1. Choose backtests (${state.weights.size} / ${state.runs.size})") {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(
                                    value = state.searchQuery,
                                    onValueChange = viewModel::setSearchQuery,
                                    placeholder = { Text("Search") },
                                    leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                                OutlinedTextField(
                                    value = state.capitalText,
                                    onValueChange = viewModel::setCapitalText,
                                    label = { Text("Capital ₹") },
                                    placeholder = { Text("Auto") },
                                    singleLine = true,
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    modifier = Modifier.weight(0.75f),
                                )
                            }
                            filteredRuns.forEach { run ->
                                val weight = state.weights[run.id]
                                val selected = weight != null
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = if (selected) c.accentSoft else c.surface2,
                                    border = BorderStroke(1.dp, if (selected) c.accent.copy(alpha = 0.5f) else c.line),
                                    modifier = Modifier.fillMaxWidth().clickable { viewModel.toggleRun(run.id) },
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Checkbox(checked = selected, onCheckedChange = { viewModel.toggleRun(run.id) })
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(run.name, style = MaterialTheme.typography.titleSmall, color = c.ink, maxLines = 1)
                                            Text(
                                                text = "${run.underlying} · ${Formatters.rupees(run.net, 0, signed = true)} · DD ${Formatters.rupees(-run.maxDrawdown, 0)}",
                                                style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                                                color = c.ink2,
                                            )
                                        }
                                        if (weight != null) {
                                            Row(verticalAlignment = Alignment.CenterVertically) {
                                                IconButton(onClick = { viewModel.setWeight(run.id, weight - 0.5) }) {
                                                    Icon(Icons.Outlined.Remove, contentDescription = "Decrease weight", modifier = Modifier.size(18.dp))
                                                }
                                                Text(
                                                    text = "${Formatters.number(weight, if (weight % 1.0 == 0.0) 0 else 2)}x",
                                                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle),
                                                    color = c.ink,
                                                )
                                                IconButton(onClick = { viewModel.setWeight(run.id, weight + 0.5) }) {
                                                    Icon(Icons.Outlined.Add, contentDescription = "Increase weight", modifier = Modifier.size(18.dp))
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (!state.error.isNullOrBlank()) {
                        item { StatusBanner(text = state.error!!, tone = BannerTone.ERROR) }
                    }

                    if (state.combining && state.result == null) {
                        item {
                            Box(Modifier.fillMaxWidth().height(90.dp), contentAlignment = Alignment.Center) {
                                CircularProgressIndicator(color = c.accent, strokeWidth = 2.5.dp)
                            }
                        }
                    }

                    state.result?.let { res ->
                        val s = res.summary
                        val div = res.diversification

                        // KPI summary
                        item {
                            PortCard("2. Combined summary") {
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    PortKpi("Net P&L", Formatters.rupees(s.net, 0, signed = true), if (s.net >= 0) c.up else c.down)
                                    PortKpi("Max DD", Formatters.rupees(-s.maxDrawdown, 0), c.down)
                                    PortKpi("Sharpe", Formatters.number(s.sharpe, 2))
                                }
                                HorizontalDivider(color = c.line2)
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    PortKpi("Win rate", "${Formatters.number(s.winRate, 1)}%")
                                    PortKpi("Calmar", s.calmar?.let { Formatters.number(it, 2) } ?: "—")
                                    PortKpi("Profit days", "${Formatters.number(s.profitDaysPct ?: 0.0, 0)}%")
                                }
                            }
                        }

                        // Joint Equity + Drawdown Chart
                        item {
                            PortCard("Equity & drawdown") {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    FilterChip(
                                        selected = state.showMembersOnChart,
                                        onClick = { viewModel.setShowMembers(true) },
                                        label = { Text("With strategies") },
                                    )
                                    FilterChip(
                                        selected = !state.showMembersOnChart,
                                        onClick = { viewModel.setShowMembers(false) },
                                        label = { Text("Portfolio only") },
                                    )
                                }
                                PortfolioEquityCanvas(daily = res.daily, showMembers = state.showMembersOnChart)
                            }
                        }

                        // Contribution
                        item {
                            PortCard("Contribution") {
                                res.members.forEachIndexed { idx, m ->
                                    val dot = PortfolioPalette[idx % PortfolioPalette.size]
                                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.weight(1f)) {
                                                Box(Modifier.size(8.dp).clip(CircleShape).background(dot))
                                                Text("${m.name} (${m.weight}x)", style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium), color = c.ink, maxLines = 1)
                                            }
                                            Text(
                                                text = "${Formatters.rupees(m.net, 0, signed = true)} (${Formatters.number(m.contribPct, 0)}%)",
                                                style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                                                color = if (m.net >= 0) c.up else c.down,
                                            )
                                        }
                                        val frac = (abs(m.contribPct) / 100.0).toFloat().coerceIn(0.02f, 1f)
                                        Box(modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(c.surface3)) {
                                            Box(
                                                modifier = Modifier
                                                    .fillMaxWidth(frac)
                                                    .height(6.dp)
                                                    .background(if (m.contribPct >= 0) c.up else c.down),
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        // Diversification & Correlation
                        item {
                            PortCard("Diversification") {
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                    PortKpi("Sum of DDs", Formatters.rupees(-div.sumIndividualDrawdown, 0), c.ink2)
                                    PortKpi("Combined DD", Formatters.rupees(-div.combinedDrawdown, 0), c.down)
                                    PortKpi("Reduction", "${Formatters.number(div.reducedPct, 1)}%", if (div.reducedPct > 0) c.up else c.amber)
                                }
                                StatusBanner(
                                    text = when {
                                        res.members.size < 2 -> "Select a second backtest to measure diversification."
                                        div.reducedPct > 0 -> "Combining these cuts worst drawdown by ${Formatters.number(div.reducedPct, 1)}%."
                                        else -> "Strategies tend to lose together; drawdown is not reduced."
                                    },
                                    tone = if (div.reducedPct > 0) BannerTone.INFO else BannerTone.WARNING,
                                )
                                HorizontalDivider(color = c.line2)
                                Text("Daily P&L correlation", style = MaterialTheme.typography.titleSmall, color = c.ink)
                                CorrelationMatrixCard(corr = res.correlation)
                            }
                        }

                        if (res.months.isNotEmpty()) {
                            item {
                                PortCard("Monthly P&L") {
                                    MonthHeatmapGrid(months = res.months)
                                }
                            }
                        }
                    }

                    item { Spacer(Modifier.height(14.dp)) }
                }
            }
        }
    }

    if (showSaveDialog) {
        AlertDialog(
            onDismissRequest = { showSaveDialog = false },
            title = { Text("Save portfolio") },
            text = {
                OutlinedTextField(
                    value = saveName,
                    onValueChange = { saveName = it },
                    label = { Text("Portfolio name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                Button(onClick = {
                    viewModel.savePortfolio(saveName)
                    showSaveDialog = false
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { showSaveDialog = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun PortCard(title: String, content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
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
private fun PortKpi(label: String, value: String, color: Color? = null) {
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
