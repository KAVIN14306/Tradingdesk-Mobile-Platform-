package com.example.ui.paper

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.api.PaperOrderDto
import com.example.data.api.PaperPositionDto
import com.example.data.api.PaperTradeDto
import com.example.data.api.SearchInstrumentItem
import com.example.data.api.TradeModeResponse
import com.example.data.repository.MarketRepository
import com.example.data.repository.TradingRepository
import com.example.ui.components.BannerTone
import com.example.ui.components.EmptyPlaceholder
import com.example.ui.components.OrderTicketSheet
import com.example.ui.components.StatusBanner
import com.example.ui.theme.TabularNumberStyle
import com.example.ui.theme.TradingTheme

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PaperScreen(
    serverBaseUrl: String,
    tradeMode: TradeModeResponse?,
    marketRepository: MarketRepository,
    tradingRepository: TradingRepository,
    viewModel: PaperViewModel,
    onRequestRealMode: () -> Unit,
    onSwitchToPaper: () -> Unit,
    onShowMessage: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val state by viewModel.uiState.collectAsState()
    val isReal = tradeMode?.isReal == true

    var ticketTarget by remember { mutableStateOf<Pair<SearchInstrumentItem, String>?>(null) }
    var bracketPos by remember { mutableStateOf<PaperPositionDto?>(null) }
    var showResetSheet by remember { mutableStateOf(false) }
    var confirmSquareOff by remember { mutableStateOf<Pair<String?, String>?>(null) } // instId to label

    DisposableEffect(serverBaseUrl) {
        viewModel.attach(serverBaseUrl)
        onDispose { viewModel.detach() }
    }

    LaunchedEffect(state.message) {
        state.message?.let { msg ->
            onShowMessage(msg)
            viewModel.clearMessage()
        }
    }

    val snap = state.snapshot
    val openPositions = snap?.positions?.filter { it.qty != 0 }.orEmpty()

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(c.bg)
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item { Spacer(Modifier.height(2.dp)) }

        // Header + Mode switcher + Reset
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (isReal) "Real trading" else "Paper trading",
                        style = MaterialTheme.typography.headlineMedium,
                        color = c.ink,
                    )
                    Text(
                        text = if (isReal) {
                            "Orders route to ${tradeMode.execBrokerName ?: "your broker"}"
                        } else {
                            "Virtual money on live prices with realistic charges"
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = c.ink2,
                    )
                }
                if (!isReal) {
                    OutlinedButton(
                        onClick = { showResetSheet = true },
                        modifier = Modifier.height(48.dp).testTag("paper_reset_button"),
                    ) {
                        Icon(Icons.Outlined.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.size(4.dp))
                        Text("Reset", style = MaterialTheme.typography.labelMedium)
                    }
                }
            }
        }

        // Prominent PAPER / REAL toggle card
        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(c.surface3)
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Surface(
                    onClick = { if (isReal) onSwitchToPaper() },
                    shape = RoundedCornerShape(8.dp),
                    color = if (!isReal) c.accent else Color.Transparent,
                    modifier = Modifier.weight(1f).height(48.dp).testTag("mode_switch_paper"),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
                        Text(
                            text = "PAPER (Default)",
                            style = MaterialTheme.typography.labelMedium,
                            color = if (!isReal) Color.White else c.ink2,
                        )
                    }
                }
                Surface(
                    onClick = { if (!isReal) onRequestRealMode() },
                    shape = RoundedCornerShape(8.dp),
                    color = if (isReal) c.realGold else Color.Transparent,
                    modifier = Modifier.weight(1f).height(48.dp).testTag("mode_switch_real"),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
                        Text(
                            text = "REAL",
                            style = MaterialTheme.typography.labelMedium,
                            color = if (isReal) Color.White else c.ink2,
                        )
                    }
                }
            }
        }

        if (!snap?.brokerError.isNullOrBlank()) {
            item {
                StatusBanner(text = snap!!.brokerError!!, tone = BannerTone.ERROR)
            }
        }

        if (!state.error.isNullOrBlank()) {
            item {
                StatusBanner(
                    text = state.error!!,
                    tone = BannerTone.ERROR,
                    actionLabel = "Retry",
                    onAction = viewModel::refreshNow,
                )
            }
        }

        // KPI 2x2 grid
        item {
            val realized = snap?.realized ?: 0.0
            val unreal = snap?.unrealized ?: 0.0
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KpiTile(
                        label = if (isReal) "Net funds" else "Equity",
                        value = if (snap != null) Formatters.rupees(snap.equity) else "—",
                        sub = if (snap != null) "Started ${Formatters.rupees(snap.capital)}" else null,
                        valueColor = c.ink,
                        modifier = Modifier.weight(1f),
                    )
                    KpiTile(
                        label = "Available",
                        value = if (snap != null) Formatters.rupees(snap.available) else "—",
                        sub = if (snap != null) "Margin ${Formatters.rupees(snap.margin)}" else null,
                        valueColor = c.ink,
                        modifier = Modifier.weight(1f),
                    )
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KpiTile(
                        label = "Realised P&L",
                        value = if (snap != null) Formatters.rupees(realized, signed = true) else "—",
                        sub = null,
                        valueColor = when {
                            realized > 0 -> c.up
                            realized < 0 -> c.down
                            else -> c.ink
                        },
                        modifier = Modifier.weight(1f),
                    )
                    KpiTile(
                        label = "Open P&L",
                        value = if (snap != null) Formatters.rupees(unreal, signed = true) else "—",
                        sub = null,
                        valueColor = when {
                            unreal > 0 -> c.up
                            unreal < 0 -> c.down
                            else -> c.ink
                        },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }

        // Quick instrument search to trade
        item {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                OutlinedTextField(
                    value = state.searchQuery,
                    onValueChange = viewModel::onSearchQueryChange,
                    placeholder = { Text("Trade stock or e.g. NIFTY 25000 CE") },
                    leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null, modifier = Modifier.size(20.dp)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().testTag("paper_search_input"),
                )
                if (state.searchResults.isNotEmpty()) {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = c.surface,
                        border = BorderStroke(1.dp, c.line),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column {
                            state.searchResults.forEach { item ->
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .clickable {
                                            viewModel.clearSearch()
                                            ticketTarget = item to "BUY"
                                        }
                                        .padding(horizontal = 14.dp, vertical = 12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(item.symbol, style = MaterialTheme.typography.titleSmall, color = c.ink)
                                        item.name?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.ink3) }
                                    }
                                    Text(item.exch.orEmpty(), style = MaterialTheme.typography.labelSmall, color = c.ink2)
                                }
                                HorizontalDivider(color = c.line2)
                            }
                        }
                    }
                }
            }
        }

        // Segmented tab bar
        item {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .background(c.surface3)
                    .padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                listOf(
                    PaperTab.POSITIONS to "Positions (${openPositions.size})",
                    PaperTab.ORDERS to "Orders (${snap?.orders?.size ?: 0})",
                    PaperTab.TRADES to "Trades (${snap?.trades?.size ?: 0})",
                ).forEach { (tab, label) ->
                    val selected = state.tab == tab
                    Surface(
                        onClick = { viewModel.selectTab(tab) },
                        shape = RoundedCornerShape(8.dp),
                        color = if (selected) c.surface else Color.Transparent,
                        modifier = Modifier.weight(1f).height(48.dp).testTag("paper_tab_${tab.name.lowercase()}"),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.Center) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelMedium,
                                color = if (selected) c.ink else c.ink2,
                            )
                        }
                    }
                }
            }
        }

        if (state.isLoading && snap == null) {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(24.dp),
                    horizontalArrangement = Arrangement.Center,
                ) { CircularProgressIndicator(color = c.accent) }
            }
        } else {
            when (state.tab) {
                PaperTab.POSITIONS -> {
                    if (openPositions.isEmpty()) {
                        item {
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = c.surface,
                                border = BorderStroke(1.dp, c.line),
                            ) {
                                EmptyPlaceholder(
                                    icon = Icons.Outlined.AccountBalanceWallet,
                                    title = "No open positions",
                                    subtitle = "Search for an instrument above or tap Trade from Markets.",
                                )
                            }
                        }
                    } else {
                        item {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("Open positions", style = MaterialTheme.typography.titleMedium, color = c.ink)
                                Button(
                                    onClick = { confirmSquareOff = null to "ALL open positions" },
                                    colors = ButtonDefaults.buttonColors(containerColor = c.down, contentColor = Color.White),
                                    modifier = Modifier.height(48.dp).testTag("paper_square_off_all"),
                                ) {
                                    Text("Square off all", style = MaterialTheme.typography.labelMedium)
                                }
                            }
                        }
                        items(openPositions, key = { it.instId }) { p ->
                            PositionCard(
                                pos = p,
                                isReal = isReal,
                                onBracket = { bracketPos = p },
                                onTrade = {
                                    ticketTarget = SearchInstrumentItem(
                                        id = p.instId,
                                        symbol = p.symbol,
                                        lot = p.lot ?: 1,
                                    ) to (if (p.qty > 0) "SELL" else "BUY")
                                },
                                onExit = { confirmSquareOff = p.instId to p.symbol },
                            )
                        }
                    }
                }
                PaperTab.ORDERS -> {
                    val orders = snap?.orders.orEmpty()
                    if (orders.isEmpty()) {
                        item {
                            Surface(shape = RoundedCornerShape(12.dp), color = c.surface, border = BorderStroke(1.dp, c.line)) {
                                EmptyPlaceholder(
                                    icon = Icons.Outlined.AccountBalanceWallet,
                                    title = "No orders yet",
                                    subtitle = "Market, limit, and stop orders appear here.",
                                )
                            }
                        }
                    } else {
                        items(orders, key = { it.id }) { o ->
                            OrderCard(order = o, onCancel = { viewModel.cancelOrder(o.id) })
                        }
                    }
                }
                PaperTab.TRADES -> {
                    val trades = snap?.trades.orEmpty()
                    if (trades.isEmpty()) {
                        item {
                            Surface(shape = RoundedCornerShape(12.dp), color = c.surface, border = BorderStroke(1.dp, c.line)) {
                                EmptyPlaceholder(
                                    icon = Icons.Outlined.AccountBalanceWallet,
                                    title = "No trades yet",
                                    subtitle = "Filled orders and realized charges appear here.",
                                )
                            }
                        }
                    } else {
                        items(trades, key = { it.id }) { t -> TradeCard(trade = t) }
                    }
                }
            }
        }

        item { Spacer(Modifier.height(16.dp)) }
    }

    ticketTarget?.let { (inst, side) ->
        OrderTicketSheet(
            inst = inst,
            initialSide = side,
            serverBaseUrl = serverBaseUrl,
            tradeMode = tradeMode,
            marketRepository = marketRepository,
            tradingRepository = tradingRepository,
            onDismiss = { ticketTarget = null },
            onOrderPlaced = { msg ->
                onShowMessage(msg)
                viewModel.refreshNow()
            },
        )
    }

    bracketPos?.let { p ->
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        var slText by remember(p.instId) { mutableStateOf(p.sl?.toString().orEmpty()) }
        var tpText by remember(p.instId) { mutableStateOf(p.tp?.toString().orEmpty()) }
        ModalBottomSheet(
            onDismissRequest = { bracketPos = null },
            sheetState = sheetState,
            containerColor = c.surface,
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text("SL / Target: ${p.symbol}", style = MaterialTheme.typography.titleLarge, color = c.ink)
                Text(
                    "Price levels. When the quote touches either level, the position closes at market. Leave blank to clear.",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.ink2,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = slText,
                        onValueChange = { slText = it },
                        label = { Text("Stop loss price") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f).testTag("bracket_sl_input"),
                    )
                    OutlinedTextField(
                        value = tpText,
                        onValueChange = { tpText = it },
                        label = { Text("Target price") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f).testTag("bracket_tp_input"),
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedButton(
                        onClick = { bracketPos = null },
                        modifier = Modifier.weight(1f).height(48.dp),
                    ) { Text("Cancel") }
                    Button(
                        onClick = {
                            viewModel.saveBracket(p.instId, slText.toDoubleOrNull(), tpText.toDoubleOrNull())
                            bracketPos = null
                        },
                        modifier = Modifier.weight(1f).height(48.dp).testTag("bracket_save_button"),
                    ) { Text("Save") }
                }
            }
        }
    }

    if (showResetSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        var capText by remember { mutableStateOf("1000000") }
        ModalBottomSheet(
            onDismissRequest = { showResetSheet = false },
            sheetState = sheetState,
            containerColor = c.surface,
        ) {
            Column(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text("Reset paper account", style = MaterialTheme.typography.titleLarge, color = c.ink)
                Text(
                    "Deletes all virtual positions, orders, and trades and starts again with fresh funds.",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.ink2,
                )
                OutlinedTextField(
                    value = capText,
                    onValueChange = { capText = it },
                    label = { Text("Starting capital (₹)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth().testTag("reset_capital_input"),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedButton(
                        onClick = { showResetSheet = false },
                        modifier = Modifier.weight(1f).height(48.dp),
                    ) { Text("Cancel") }
                    Button(
                        onClick = {
                            val cap = capText.toDoubleOrNull() ?: 1_000_000.0
                            viewModel.resetAccount(cap.coerceAtLeast(10_000.0))
                            showResetSheet = false
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = c.down, contentColor = Color.White),
                        modifier = Modifier.weight(1f).height(48.dp).testTag("reset_confirm_button"),
                    ) { Text("Erase & restart") }
                }
            }
        }
    }

    confirmSquareOff?.let { (instId, label) ->
        AlertDialog(
            onDismissRequest = { confirmSquareOff = null },
            title = { Text(if (isReal) "Confirm REAL exit" else "Close position") },
            text = {
                Text(
                    if (isReal) "Send real market exit order(s) to close $label?"
                    else "Close $label at market price?"
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        confirmSquareOff = null
                        viewModel.squareOff(instId, isReal)
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = c.down, contentColor = Color.White),
                    modifier = Modifier.testTag("confirm_squareoff_button"),
                ) { Text(if (isReal) "Exit (REAL)" else "Close") }
            },
            dismissButton = {
                TextButton(onClick = { confirmSquareOff = null }) { Text("Cancel") }
            },
        )
    }
}

@Composable
private fun KpiTile(
    label: String,
    value: String,
    sub: String?,
    valueColor: Color,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = c.ink3)
            Text(
                text = value,
                style = MaterialTheme.typography.titleLarge.merge(TabularNumberStyle),
                color = valueColor,
                maxLines = 1,
            )
            sub?.let {
                Text(it, style = MaterialTheme.typography.labelSmall, color = c.ink2, maxLines = 1)
            }
        }
    }
}

@Composable
private fun PositionCard(
    pos: PaperPositionDto,
    isReal: Boolean,
    onBracket: () -> Unit,
    onTrade: () -> Unit,
    onExit: () -> Unit,
) {
    val c = TradingTheme.colors
    val pnlColor = if (pos.unrealized > 0) c.up else if (pos.unrealized < 0) c.down else c.ink2
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(pos.symbol, style = MaterialTheme.typography.titleSmall, color = c.ink)
                    Text(
                        text = "Qty ${pos.qty} · Avg ${Formatters.number(pos.avg, 2)} · LTP ${Formatters.number(pos.ltp, 2)}",
                        style = MaterialTheme.typography.bodySmall.merge(TabularNumberStyle),
                        color = c.ink2,
                    )
                }
                Text(
                    text = Formatters.rupees(pos.unrealized, decimals = 2, signed = true),
                    style = MaterialTheme.typography.titleMedium.merge(TabularNumberStyle),
                    color = pnlColor,
                )
            }
            if (pos.sl != null || pos.tp != null) {
                Text(
                    text = "SL ${pos.sl?.let { Formatters.number(it, 2) } ?: "—"} / Target ${pos.tp?.let { Formatters.number(it, 2) } ?: "—"}",
                    style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                    color = c.ink3,
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (!isReal) {
                    OutlinedButton(onClick = onBracket, modifier = Modifier.weight(1f).height(48.dp)) {
                        Text("SL / TP", style = MaterialTheme.typography.labelMedium)
                    }
                }
                OutlinedButton(onClick = onTrade, modifier = Modifier.weight(1f).height(48.dp)) {
                    Text("Trade", style = MaterialTheme.typography.labelMedium)
                }
                Button(
                    onClick = onExit,
                    colors = ButtonDefaults.buttonColors(containerColor = c.down, contentColor = Color.White),
                    modifier = Modifier.weight(1f).height(48.dp),
                ) {
                    Text("Exit", style = MaterialTheme.typography.labelMedium)
                }
            }
        }
    }
}

@Composable
private fun OrderCard(
    order: PaperOrderDto,
    onCancel: () -> Unit,
) {
    val c = TradingTheme.colors
    val isBuy = order.side == "BUY"
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = order.side,
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                        color = if (isBuy) c.up else c.down,
                        modifier = Modifier
                            .clip(RoundedCornerShape(4.dp))
                            .background(if (isBuy) c.upSoft else c.downSoft)
                            .padding(horizontal = 6.dp, vertical = 2.dp),
                    )
                    Text(order.symbol, style = MaterialTheme.typography.titleSmall, color = c.ink)
                }
                Text(
                    text = "${order.type} · Qty ${order.qty} · ${Formatters.number(order.fillPrice ?: order.price ?: order.trigger, 2)}",
                    style = MaterialTheme.typography.bodySmall.merge(TabularNumberStyle),
                    color = c.ink2,
                )
                Text(
                    text = "${Formatters.istDateTime(order.ts)} · ${order.status}",
                    style = MaterialTheme.typography.labelSmall,
                    color = c.ink3,
                )
            }
            if (order.status == "OPEN") {
                OutlinedButton(onClick = onCancel, modifier = Modifier.height(48.dp)) {
                    Text("Cancel", style = MaterialTheme.typography.labelMedium)
                }
            }
        }
    }
}

@Composable
private fun TradeCard(trade: PaperTradeDto) {
    val c = TradingTheme.colors
    val isBuy = trade.side == "BUY"
    val pnlColor = if (trade.realized > 0) c.up else if (trade.realized < 0) c.down else c.ink2
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = trade.side,
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                        color = if (isBuy) c.up else c.down,
                        modifier = Modifier
                            .clip(RoundedCornerShape(4.dp))
                            .background(if (isBuy) c.upSoft else c.downSoft)
                            .padding(horizontal = 6.dp, vertical = 2.dp),
                    )
                    Text(trade.symbol, style = MaterialTheme.typography.titleSmall, color = c.ink)
                }
                Text(
                    text = "Qty ${trade.qty} @ ${Formatters.number(trade.price, 2)} · Charges ${Formatters.rupees(trade.charges, 2)}",
                    style = MaterialTheme.typography.bodySmall.merge(TabularNumberStyle),
                    color = c.ink2,
                )
                Text(
                    text = Formatters.istDateTime(trade.ts),
                    style = MaterialTheme.typography.labelSmall,
                    color = c.ink3,
                )
            }
            Text(
                text = if (trade.realized != 0.0) Formatters.rupees(trade.realized, 2, signed = true) else "—",
                style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle),
                color = pnlColor,
            )
        }
    }
}
