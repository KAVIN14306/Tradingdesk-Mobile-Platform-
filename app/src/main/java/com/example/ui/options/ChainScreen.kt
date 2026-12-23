package com.example.ui.options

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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.ArrowDownward
import androidx.compose.material.icons.outlined.ArrowUpward
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Remove
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.api.OptionChainResponse
import com.example.data.api.OptionChainRow
import com.example.data.api.OptionLegQuote
import com.example.data.api.QuoteTick
import com.example.data.api.SearchInstrumentItem
import com.example.data.api.TradeModeResponse
import com.example.data.repository.MarketRepository
import com.example.data.repository.OptionsRepository
import com.example.data.repository.TradingRepository
import com.example.ui.components.BannerTone
import com.example.ui.components.OrderTicketSheet
import com.example.ui.components.StatusBanner
import com.example.ui.theme.TabularNumberStyle
import com.example.ui.theme.TradingTheme
import kotlin.math.abs
import kotlin.math.max

private fun nearEqual(a: Double?, b: Double?): Boolean =
    a != null && b != null && abs(a - b) < 0.051

private fun rankTop(rows: List<OptionChainRow>, isCe: Boolean, selector: (OptionLegQuote) -> Double, n: Int = 5): Map<Double, Int> {
    return rows.mapNotNull { r ->
        val o = if (isCe) r.CE else r.PE
        val v = o?.let(selector) ?: 0.0
        if (v > 0.0) r.strike to v else null
    }.sortedByDescending { it.second }.take(n).mapIndexed { idx, p -> p.first to (idx + 1) }.toMap()
}

private fun buildupLabel(priceChg: Double?, oiChg: Double): Pair<String, Int>? {
    if (priceChg == null || priceChg == 0.0 || oiChg == 0.0) return null
    return when {
        priceChg > 0.0 && oiChg > 0.0 -> "LB" to 1 // Long Buildup (bullish)
        priceChg < 0.0 && oiChg > 0.0 -> "SB" to -1 // Short Buildup (bearish)
        priceChg > 0.0 && oiChg < 0.0 -> "SC" to 2 // Short Covering
        else -> "LU" to -2 // Long Unwinding
    }
}

private fun colWidth(col: ChainColumn): Dp = when (col) {
    ChainColumn.OI -> 92.dp
    ChainColumn.VOL -> 72.dp
    ChainColumn.BUILDUP -> 52.dp
    ChainColumn.IV -> 58.dp
    ChainColumn.DELTA -> 54.dp
    ChainColumn.THETA -> 54.dp
    ChainColumn.GAMMA -> 62.dp
    ChainColumn.VEGA -> 54.dp
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChainScreen(
    serverBaseUrl: String,
    tradeMode: TradeModeResponse?,
    optionsRepository: OptionsRepository,
    marketRepository: MarketRepository,
    tradingRepository: TradingRepository,
    viewModel: ChainViewModel,
    onSendToBuilder: (key: String, name: String, legs: List<BuilderSeedLeg>) -> Unit,
    onShowMessage: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val state by viewModel.uiState.collectAsState()
    val isReal = tradeMode?.isReal == true

    var showUnderlyingPicker by remember { mutableStateOf(false) }
    var showSettingsSheet by remember { mutableStateOf(false) }
    var showBasketSheet by remember { mutableStateOf(false) }
    var pickTarget by remember { mutableStateOf<Pair<OptionChainRow, String>?>(null) }
    var ticketTarget by remember { mutableStateOf<Pair<SearchInstrumentItem, String>?>(null) }
    var confirmInstantReal by remember { mutableStateOf<Pair<OptionLegQuote, String>?>(null) }
    var confirmBasketReal by remember { mutableStateOf(false) }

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

    val chain = state.chain
    val liveSpot = chain?.underlying?.id?.let { state.liveQuotes[it]?.ltp } ?: chain?.underlying?.spot
    val liveChgPct = chain?.underlying?.id?.let { state.liveQuotes[it]?.changePct } ?: chain?.underlying?.changePct

    Box(modifier = modifier.fillMaxSize().background(c.bg)) {
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(horizontal = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
            contentPadding = PaddingValues(top = 8.dp, bottom = if (state.basket.isNotEmpty()) 88.dp else 18.dp),
        ) {
            // Header + Underlying picker + Settings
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
                        modifier = Modifier.weight(1f).height(48.dp).testTag("chain_underlying_picker"),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = state.underlyingName,
                                    style = MaterialTheme.typography.titleSmall,
                                    color = c.ink,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (liveSpot != null) {
                                    Text(
                                        text = "${Formatters.number(liveSpot, 2)} (${Formatters.pct(liveChgPct)})",
                                        style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                                        color = if ((liveChgPct ?: 0.0) > 0) c.up else if ((liveChgPct ?: 0.0) < 0) c.down else c.ink2,
                                        maxLines = 1,
                                    )
                                }
                            }
                            Icon(Icons.Outlined.ExpandMore, contentDescription = "Change underlying", tint = c.ink2)
                        }
                    }

                    IconButton(
                        onClick = { showSettingsSheet = true },
                        modifier = Modifier.testTag("chain_settings_button"),
                    ) {
                        Icon(Icons.Outlined.Tune, contentDescription = "Chain settings", tint = c.ink)
                    }

                    IconButton(
                        onClick = viewModel::refreshNow,
                        modifier = Modifier.testTag("chain_refresh_button"),
                    ) {
                        if (state.isLoading) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = c.accent)
                        } else {
                            Icon(Icons.Outlined.Refresh, contentDescription = "Refresh chain", tint = c.ink2)
                        }
                    }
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

            if (chain != null) {
                // Expiry chips
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        chain.expiries.take(10).forEach { exp ->
                            FilterChip(
                                selected = exp == chain.expiry,
                                onClick = { viewModel.selectExpiry(exp) },
                                label = { Text(Formatters.fmtExpiry(exp)) },
                                modifier = Modifier.testTag("chain_expiry_$exp"),
                            )
                        }
                    }
                }

                // View toggle (Chain / OI / Δ OI) + Quick toggles
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        listOf(
                            ChainViewMode.TABLE to "Chain",
                            ChainViewMode.OI to "OI",
                            ChainViewMode.OI_CHANGE to "Δ OI",
                        ).forEach { (mode, label) ->
                            FilterChip(
                                selected = state.viewMode == mode,
                                onClick = { viewModel.selectViewMode(mode) },
                                label = { Text(label) },
                                modifier = Modifier.testTag("chain_view_${mode.name.lowercase()}"),
                            )
                        }
                        FilterChip(
                            selected = state.settings.perLot,
                            onClick = viewModel::togglePerLot,
                            label = { Text("Per Lot") },
                            modifier = Modifier.testTag("chain_per_lot_chip"),
                        )
                        val buOn = state.settings.columns.any { it.column == ChainColumn.BUILDUP && it.enabled }
                        FilterChip(
                            selected = buOn,
                            onClick = viewModel::toggleBuildup,
                            label = { Text("Buildup") },
                            modifier = Modifier.testTag("chain_buildup_chip"),
                        )
                        FilterChip(
                            selected = state.settings.interactionMode == ChainInteractionMode.BASKET,
                            onClick = {
                                val next = if (state.settings.interactionMode == ChainInteractionMode.BASKET) {
                                    ChainInteractionMode.STANDARD
                                } else ChainInteractionMode.BASKET
                                viewModel.updateSettings(state.settings.copy(interactionMode = next))
                            },
                            label = { Text("Basket") },
                            modifier = Modifier.testTag("chain_basket_mode_chip"),
                        )
                    }
                }

                // Summary Strip (PCR, Max Pain, Support, Resistance, ATM IV, Straddle)
                item {
                    ChainSummaryCard(chain = chain, showMsr = state.settings.showMsr)
                }

                // OI Balance (7 strikes around ATM)
                item {
                    val perLotDiv = if (state.settings.perLot && chain.lot > 0) chain.lot else 1
                    OiBalanceCard(rows = chain.rows, atm = chain.atm, perLot = perLotDiv)
                }

                if (state.settings.interactionMode == ChainInteractionMode.INSTANT) {
                    item {
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = if (isReal) c.realGoldSoft else c.accentSoft,
                            border = BorderStroke(1.dp, if (isReal) c.realGold.copy(alpha = 0.5f) else c.accent.copy(alpha = 0.4f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = if (isReal) "Instant mode (REAL)" else "Instant mode (Paper)",
                                        style = MaterialTheme.typography.labelLarge,
                                        color = if (isReal) c.realGold else c.accent,
                                    )
                                    Text(
                                        text = "${state.instantLots * chain.lot} qty per tap",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = c.ink2,
                                    )
                                }
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    IconButton(onClick = { viewModel.setInstantLots(state.instantLots - 1) }) {
                                        Icon(Icons.Outlined.Remove, contentDescription = "Fewer lots", modifier = Modifier.size(18.dp))
                                    }
                                    Text(
                                        text = "${state.instantLots}L",
                                        style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle),
                                        color = c.ink,
                                    )
                                    IconButton(onClick = { viewModel.setInstantLots(state.instantLots + 1) }) {
                                        Icon(Icons.Outlined.Add, contentDescription = "More lots", modifier = Modifier.size(18.dp))
                                    }
                                }
                            }
                        }
                    }
                }

                // Chain Mirror Table or OI Chart
                item {
                    val perLotDiv = if (state.settings.perLot && chain.lot > 0) chain.lot else 1
                    when (state.viewMode) {
                        ChainViewMode.OI -> OiBarChartCard(
                            rows = chain.rows,
                            atm = chain.atm,
                            summary = chain.summary,
                            isChangeMetric = false,
                            perLot = perLotDiv,
                            basis = chain.oiChangeBasis,
                        )
                        ChainViewMode.OI_CHANGE -> OiBarChartCard(
                            rows = chain.rows,
                            atm = chain.atm,
                            summary = chain.summary,
                            isChangeMetric = true,
                            perLot = perLotDiv,
                            basis = chain.oiChangeBasis,
                        )
                        ChainViewMode.TABLE -> ChainMirrorTable(
                            chain = chain,
                            liveSpot = liveSpot ?: chain.underlying.spot,
                            liveQuotes = state.liveQuotes,
                            settings = state.settings,
                            basketIds = state.basket.map { it.id }.toSet(),
                            busy = state.busy,
                            onTapLeg = { row, ot ->
                                val o = if (ot == "CE") row.CE else row.PE
                                if (o != null) {
                                    if (state.settings.interactionMode == ChainInteractionMode.BASKET) {
                                        viewModel.toggleBasket(row.strike, ot, o)
                                    } else {
                                        pickTarget = row to ot
                                    }
                                }
                            },
                            onToggleBasket = { row, ot, o -> viewModel.toggleBasket(row.strike, ot, o) },
                            onInstantOrder = { o, side ->
                                if (isReal) confirmInstantReal = o to side
                                else viewModel.placeInstantOrder(o, side, isReal = false)
                            },
                        )
                    }
                }

                item {
                    Text(
                        text = "${chain.oiChangeBasis} · Expiry in ${Formatters.number(chain.daysToExpiry, 1)} days · Lot ${chain.lot}" +
                            if (isReal) " · REAL mode active" else " · Paper mode",
                        style = MaterialTheme.typography.labelSmall,
                        color = c.ink3,
                        modifier = Modifier.padding(horizontal = 4.dp),
                    )
                }
            } else if (state.isLoading) {
                item {
                    Box(modifier = Modifier.fillMaxWidth().height(260.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = c.accent)
                    }
                }
            }
        }

        // Floating Basket Bar
        if (state.basket.isNotEmpty() && chain != null) {
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = c.railBg,
                shadowElevation = 6.dp,
                modifier = Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .padding(12.dp)
                    .testTag("chain_basket_bar"),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = "${state.basket.size} selected",
                            style = MaterialTheme.typography.titleSmall,
                            color = Color.White,
                        )
                        Text(
                            text = state.basket.take(3).joinToString(", ") { "${Formatters.strike(it.strike)} ${it.optionType}" } +
                                if (state.basket.size > 3) "…" else "",
                            style = MaterialTheme.typography.labelSmall,
                            color = Color.White.copy(alpha = 0.72f),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    TextButton(
                        onClick = viewModel::clearBasket,
                        modifier = Modifier.height(48.dp),
                    ) {
                        Text("Clear", color = Color.White.copy(alpha = 0.85f))
                    }
                    OutlinedButton(
                        onClick = { showBasketSheet = true },
                        border = BorderStroke(1.dp, Color.White.copy(alpha = 0.35f)),
                        modifier = Modifier.height(48.dp).testTag("chain_basket_open"),
                    ) {
                        Text("Basket", color = Color.White)
                    }
                    Button(
                        onClick = {
                            onSendToBuilder(
                                state.underlyingKey,
                                state.underlyingName,
                                state.basket.map {
                                    BuilderSeedLeg(
                                        type = it.optionType,
                                        strike = it.strike,
                                        expiry = chain.expiry,
                                        side = if (it.side == "BUY") 1 else -1,
                                        lots = it.lots,
                                    )
                                },
                            )
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = c.accent, contentColor = Color.White),
                        contentPadding = PaddingValues(horizontal = 12.dp),
                        modifier = Modifier.height(48.dp).testTag("chain_basket_to_builder"),
                    ) {
                        Text("Builder")
                    }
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

    if (showSettingsSheet) {
        ChainSettingsSheet(
            current = state.settings,
            currentRange = state.range,
            onSave = { nextSettings, nextRange ->
                viewModel.updateSettings(nextSettings)
                if (nextRange != state.range) viewModel.selectRange(nextRange)
                showSettingsSheet = false
            },
            onDismiss = { showSettingsSheet = false },
        )
    }

    if (showBasketSheet && chain != null) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showBasketSheet = false },
            sheetState = sheetState,
            containerColor = c.surface,
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("Basket (${state.basket.size})", style = MaterialTheme.typography.titleLarge, color = c.ink)
                state.basket.forEach { b ->
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = c.surface2,
                        border = BorderStroke(1.dp, c.line),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            modifier = Modifier.padding(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text("${Formatters.strike(b.strike)} ${b.optionType}", style = MaterialTheme.typography.titleSmall, color = c.ink)
                                Text("LTP ${Formatters.number(b.ltp, 2)} · lot ${b.lot}", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                            }
                            Surface(
                                onClick = { viewModel.updateBasketSide(b.id, if (b.side == "BUY") "SELL" else "BUY") },
                                shape = RoundedCornerShape(6.dp),
                                color = if (b.side == "BUY") c.up else c.down,
                                modifier = Modifier.height(48.dp),
                            ) {
                                Box(modifier = Modifier.padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                                    Text(b.side, style = MaterialTheme.typography.labelMedium, color = Color.White)
                                }
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                IconButton(onClick = { viewModel.updateBasketLots(b.id, b.lots - 1) }) {
                                    Icon(Icons.Outlined.Remove, contentDescription = "Fewer lots", modifier = Modifier.size(18.dp))
                                }
                                Text("${b.lots}", style = MaterialTheme.typography.labelLarge.merge(TabularNumberStyle), color = c.ink)
                                IconButton(onClick = { viewModel.updateBasketLots(b.id, b.lots + 1) }) {
                                    Icon(Icons.Outlined.Add, contentDescription = "More lots", modifier = Modifier.size(18.dp))
                                }
                            }
                            IconButton(onClick = { viewModel.removeBasketItem(b.id) }) {
                                Icon(Icons.Outlined.Close, contentDescription = "Remove", modifier = Modifier.size(18.dp))
                            }
                        }
                    }
                }
                if (isReal) {
                    StatusBanner(
                        text = "REAL mode: executing sends market orders to your ${tradeMode.execBrokerName ?: "broker"} account.",
                        tone = BannerTone.ERROR,
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(
                        onClick = {
                            showBasketSheet = false
                            onSendToBuilder(
                                state.underlyingKey,
                                state.underlyingName,
                                state.basket.map {
                                    BuilderSeedLeg(
                                        type = it.optionType,
                                        strike = it.strike,
                                        expiry = chain.expiry,
                                        side = if (it.side == "BUY") 1 else -1,
                                        lots = it.lots,
                                    )
                                },
                            )
                        },
                        modifier = Modifier.weight(1f).height(48.dp),
                    ) { Text("See in builder") }
                    Button(
                        onClick = {
                            if (isReal) confirmBasketReal = true
                            else viewModel.executeBasket(isReal = false) { showBasketSheet = false }
                        },
                        enabled = !state.busy && state.basket.isNotEmpty(),
                        colors = ButtonDefaults.buttonColors(containerColor = if (isReal) c.down else c.accent, contentColor = Color.White),
                        modifier = Modifier.weight(1f).height(48.dp).testTag("chain_basket_execute"),
                    ) {
                        Text(if (isReal) "Execute (REAL)" else "Execute (paper)")
                    }
                }
            }
        }
    }

    pickTarget?.let { (row, ot) ->
        val o = if (ot == "CE") row.CE else row.PE
        if (o != null && chain != null) {
            val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
            ModalBottomSheet(
                onDismissRequest = { pickTarget = null },
                sheetState = sheetState,
                containerColor = c.surface,
            ) {
                Column(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        text = "${state.underlyingName} ${Formatters.strike(row.strike)} $ot",
                        style = MaterialTheme.typography.titleLarge,
                        color = c.ink,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        MiniStatTile("LTP", Formatters.number(o.ltp, 2), Modifier.weight(1f))
                        MiniStatTile("IV", o.iv?.let { "${Formatters.number(it, 1)}%" } ?: "—", Modifier.weight(1f))
                        MiniStatTile("OI", Formatters.compact(o.oi), Modifier.weight(1f))
                    }
                    Row(horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                        Text("Δ ${Formatters.number(o.delta, 2)}", style = MaterialTheme.typography.bodySmall.merge(TabularNumberStyle), color = c.ink2)
                        Text("Γ ${Formatters.number(o.gamma, 4)}", style = MaterialTheme.typography.bodySmall.merge(TabularNumberStyle), color = c.ink2)
                        Text("Θ ${Formatters.number(o.theta, 1)}", style = MaterialTheme.typography.bodySmall.merge(TabularNumberStyle), color = c.ink2)
                        Text("ν ${Formatters.number(o.vega, 1)}", style = MaterialTheme.typography.bodySmall.merge(TabularNumberStyle), color = c.ink2)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Button(
                            onClick = {
                                pickTarget = null
                                ticketTarget = SearchInstrumentItem(
                                    id = o.id,
                                    symbol = o.symbol,
                                    lot = o.lot,
                                    type = "OPT",
                                    exch = "NFO",
                                    strike = row.strike,
                                    expiry = chain.expiry,
                                ) to "BUY"
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = c.up, contentColor = Color.White),
                            modifier = Modifier.weight(1f).height(48.dp).testTag("chain_pick_buy"),
                        ) { Text("Buy") }
                        Button(
                            onClick = {
                                pickTarget = null
                                ticketTarget = SearchInstrumentItem(
                                    id = o.id,
                                    symbol = o.symbol,
                                    lot = o.lot,
                                    type = "OPT",
                                    exch = "NFO",
                                    strike = row.strike,
                                    expiry = chain.expiry,
                                ) to "SELL"
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = c.down, contentColor = Color.White),
                            modifier = Modifier.weight(1f).height(48.dp).testTag("chain_pick_sell"),
                        ) { Text("Sell") }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = {
                                pickTarget = null
                                onSendToBuilder(
                                    state.underlyingKey,
                                    state.underlyingName,
                                    listOf(BuilderSeedLeg(type = ot, strike = row.strike, expiry = chain.expiry, side = 1, lots = 1)),
                                )
                            },
                            modifier = Modifier.weight(1f).height(48.dp).testTag("chain_pick_builder_long"),
                        ) { Text("Long in builder", maxLines = 1) }
                        OutlinedButton(
                            onClick = {
                                pickTarget = null
                                onSendToBuilder(
                                    state.underlyingKey,
                                    state.underlyingName,
                                    listOf(BuilderSeedLeg(type = ot, strike = row.strike, expiry = chain.expiry, side = -1, lots = 1)),
                                )
                            },
                            modifier = Modifier.weight(1f).height(48.dp).testTag("chain_pick_builder_short"),
                        ) { Text("Short in builder", maxLines = 1) }
                    }
                }
            }
        }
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
            onOrderPlaced = { msg -> onShowMessage(msg) },
        )
    }

    confirmInstantReal?.let { (leg, side) ->
        AlertDialog(
            onDismissRequest = { confirmInstantReal = null },
            title = { Text("Confirm REAL order") },
            text = { Text("Send REAL market order: $side ${state.instantLots * leg.lot} ${leg.symbol}?") },
            confirmButton = {
                Button(
                    onClick = {
                        confirmInstantReal = null
                        viewModel.placeInstantOrder(leg, side, isReal = true)
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = c.down, contentColor = Color.White),
                ) { Text("Send REAL") }
            },
            dismissButton = { TextButton(onClick = { confirmInstantReal = null }) { Text("Cancel") } },
        )
    }

    if (confirmBasketReal) {
        AlertDialog(
            onDismissRequest = { confirmBasketReal = false },
            title = { Text("Confirm REAL basket") },
            text = { Text("Send ${state.basket.size} REAL market orders to your ${tradeMode?.execBrokerName ?: "broker"} account?") },
            confirmButton = {
                Button(
                    onClick = {
                        confirmBasketReal = false
                        viewModel.executeBasket(isReal = true) { showBasketSheet = false }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = c.down, contentColor = Color.White),
                ) { Text("Execute REAL") }
            },
            dismissButton = { TextButton(onClick = { confirmBasketReal = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun ChainSummaryCard(chain: OptionChainResponse, showMsr: Boolean) {
    val c = TradingTheme.colors
    val s = chain.summary
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 14.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            SummaryMetric("PCR", Formatters.number(s.pcr, 2), if ((s.pcr ?: 1.0) > 1.2) c.up else if ((s.pcr ?: 1.0) < 0.8) c.down else c.ink)
            SummaryMetric("Call OI", Formatters.compact(s.ceOi), c.call)
            SummaryMetric("Put OI", Formatters.compact(s.peOi), c.put)
            if (showMsr) {
                SummaryMetric("Max Pain", Formatters.strike(s.maxPain), c.ink)
                SummaryMetric("Support", Formatters.strike(s.support?.strike), c.up)
                SummaryMetric("Resist.", Formatters.strike(s.resistance?.strike), c.down)
            }
            SummaryMetric("ATM IV", s.atmIv?.let { "${Formatters.number(it, 1)}%" } ?: "—", c.ink)
            SummaryMetric(
                "Straddle",
                s.straddle?.let { "${Formatters.number(it, 1)} (${Formatters.number(s.impliedMovePct, 1)}%)" } ?: "—",
                c.ink,
            )
        }
    }
}

@Composable
private fun SummaryMetric(label: String, value: String, valueColor: Color) {
    val c = TradingTheme.colors
    Column {
        Text(label, style = MaterialTheme.typography.labelSmall, color = c.ink3)
        Text(value, style = MaterialTheme.typography.labelLarge.merge(TabularNumberStyle), color = valueColor)
    }
}

@Composable
private fun MiniStatTile(label: String, value: String, modifier: Modifier = Modifier) {
    val c = TradingTheme.colors
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = c.surface2,
        border = BorderStroke(1.dp, c.line),
        modifier = modifier,
    ) {
        Column(modifier = Modifier.padding(10.dp)) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = c.ink3)
            Text(value, style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle), color = c.ink)
        }
    }
}

@Composable
private fun ChainMirrorTable(
    chain: OptionChainResponse,
    liveSpot: Double,
    liveQuotes: Map<String, QuoteTick>,
    settings: ChainSettings,
    basketIds: Set<String>,
    busy: Boolean,
    onTapLeg: (OptionChainRow, String) -> Unit,
    onToggleBasket: (OptionChainRow, String, OptionLegQuote) -> Unit,
    onInstantOrder: (OptionLegQuote, String) -> Unit,
) {
    val c = TradingTheme.colors
    val cols = remember(settings.columns) { settings.columns.filter { it.enabled }.map { it.column } }
    val perLot = if (settings.perLot && chain.lot > 0) chain.lot.toDouble() else 1.0
    val rows = remember(chain, settings.activeOnly) {
        if (!settings.activeOnly) chain.rows
        else {
            val ai = chain.rows.indexOfFirst { abs(it.strike - chain.atm) < 1e-6 }.coerceAtLeast(0)
            chain.rows.subList((ai - 6).coerceAtLeast(0), (ai + 7).coerceAtMost(chain.rows.size))
        }
    }
    val maxOi = remember(chain.rows) {
        max(1.0, chain.rows.flatMap { listOf(it.CE?.oi ?: 0.0, it.PE?.oi ?: 0.0) }.maxOrNull() ?: 1.0)
    }
    val maxVol = remember(chain.rows) {
        max(1.0, chain.rows.flatMap { listOf(it.CE?.volume ?: 0.0, it.PE?.volume ?: 0.0) }.maxOrNull() ?: 1.0)
    }
    val ceOiRank = remember(chain.rows) { rankTop(chain.rows, true, { it.oi }) }
    val peOiRank = remember(chain.rows) { rankTop(chain.rows, false, { it.oi }) }
    val ceVolRank = remember(chain.rows) { rankTop(chain.rows, true, { it.volume }) }
    val peVolRank = remember(chain.rows) { rankTop(chain.rows, false, { it.volume }) }
    val ceIvRank = remember(chain.rows) { rankTop(chain.rows, true, { it.iv ?: 0.0 }) }
    val peIvRank = remember(chain.rows) { rankTop(chain.rows, false, { it.iv ?: 0.0 }) }

    val spotAfterStrike = rows.lastOrNull { it.strike <= liveSpot }?.strike
    val ltpWidth = if (settings.interactionMode == ChainInteractionMode.INSTANT) 108.dp else 72.dp
    val showTick = settings.interactionMode == ChainInteractionMode.BASKET
    val tickWidth = 48.dp
    val strikeWidth = 82.dp

    Surface(
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
        ) {
            Column {
                // Header
                Row(
                    modifier = Modifier.background(c.surface2).padding(vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    cols.forEach { col ->
                        Text(
                            text = col.label,
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = c.call,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.width(colWidth(col)),
                        )
                    }
                    Text("CE LTP", Modifier.width(ltpWidth), textAlign = TextAlign.Center, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = c.call)
                    if (showTick) Spacer(Modifier.width(tickWidth))
                    Text("Strike", Modifier.width(strikeWidth), textAlign = TextAlign.Center, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold), color = c.ink)
                    if (showTick) Spacer(Modifier.width(tickWidth))
                    Text("PE LTP", Modifier.width(ltpWidth), textAlign = TextAlign.Center, style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold), color = c.put)
                    cols.asReversed().forEach { col ->
                        Text(
                            text = col.label,
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = c.put,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.width(colWidth(col)),
                        )
                    }
                }
                HorizontalDivider(color = c.line)

                rows.forEach { row ->
                    val isAtm = abs(row.strike - chain.atm) < 1e-6
                    val ceItm = row.strike < liveSpot
                    val peItm = row.strike > liveSpot
                    val ceBg = if (ceItm) c.call.copy(alpha = 0.08f) else Color.Transparent
                    val peBg = if (peItm) c.put.copy(alpha = 0.08f) else Color.Transparent
                    val pcrk = if ((row.CE?.oi ?: 0.0) > 0.0) (row.PE?.oi ?: 0.0) / (row.CE?.oi ?: 1.0) else null

                    Row(
                        modifier = Modifier
                            .background(if (isAtm) c.accentSoft.copy(alpha = 0.45f) else Color.Transparent)
                            .height(52.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        // CE outer -> inner
                        cols.forEach { col ->
                            MetricCell(
                                col = col,
                                leg = row.CE,
                                live = row.CE?.id?.let { liveQuotes[it] },
                                isCe = true,
                                bg = ceBg,
                                perLot = perLot,
                                maxOi = maxOi,
                                maxVol = maxVol,
                                oiRank = if (settings.highlightOi) ceOiRank[row.strike] else null,
                                volRank = if (settings.highlightVol) ceVolRank[row.strike] else null,
                                ivRank = if (settings.highlightIv) ceIvRank[row.strike] else null,
                            )
                        }
                        LtpCell(
                            leg = row.CE,
                            live = row.CE?.id?.let { liveQuotes[it] },
                            bg = ceBg,
                            width = ltpWidth,
                            selected = row.CE?.id in basketIds,
                            settings = settings,
                            busy = busy,
                            onTap = { onTapLeg(row, "CE") },
                            onInstant = { side -> row.CE?.let { onInstantOrder(it, side) } },
                        )
                        if (showTick) {
                            Box(Modifier.width(tickWidth), contentAlignment = Alignment.Center) {
                                row.CE?.let { ce ->
                                    Checkbox(
                                        checked = ce.id in basketIds,
                                        onCheckedChange = { onToggleBasket(row, "CE", ce) },
                                    )
                                }
                            }
                        }

                        // Strike column
                        Column(
                            modifier = Modifier
                                .width(strikeWidth)
                                .background(c.surface2)
                                .padding(vertical = 4.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                        ) {
                            Text(
                                text = Formatters.strike(row.strike),
                                style = MaterialTheme.typography.labelLarge.copy(fontWeight = if (isAtm) FontWeight.Bold else FontWeight.SemiBold).merge(TabularNumberStyle),
                                color = if (isAtm) c.accent else c.ink,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    text = pcrk?.let { Formatters.number(it, 2) } ?: "—",
                                    style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                                    color = c.ink3,
                                )
                                if (settings.showMsr) {
                                    if (chain.summary.maxPain == row.strike) BadgePill("M", c.amber)
                                    if (chain.summary.support?.strike == row.strike) BadgePill("S", c.up)
                                    if (chain.summary.resistance?.strike == row.strike) BadgePill("R", c.down)
                                }
                            }
                        }

                        if (showTick) {
                            Box(Modifier.width(tickWidth), contentAlignment = Alignment.Center) {
                                row.PE?.let { pe ->
                                    Checkbox(
                                        checked = pe.id in basketIds,
                                        onCheckedChange = { onToggleBasket(row, "PE", pe) },
                                    )
                                }
                            }
                        }
                        LtpCell(
                            leg = row.PE,
                            live = row.PE?.id?.let { liveQuotes[it] },
                            bg = peBg,
                            width = ltpWidth,
                            selected = row.PE?.id in basketIds,
                            settings = settings,
                            busy = busy,
                            onTap = { onTapLeg(row, "PE") },
                            onInstant = { side -> row.PE?.let { onInstantOrder(it, side) } },
                        )
                        // PE inner -> outer
                        cols.asReversed().forEach { col ->
                            MetricCell(
                                col = col,
                                leg = row.PE,
                                live = row.PE?.id?.let { liveQuotes[it] },
                                isCe = false,
                                bg = peBg,
                                perLot = perLot,
                                maxOi = maxOi,
                                maxVol = maxVol,
                                oiRank = if (settings.highlightOi) peOiRank[row.strike] else null,
                                volRank = if (settings.highlightVol) peVolRank[row.strike] else null,
                                ivRank = if (settings.highlightIv) peIvRank[row.strike] else null,
                            )
                        }
                    }

                    // Spot divider pill row
                    if (spotAfterStrike != null && abs(row.strike - spotAfterStrike) < 1e-6) {
                        Row(
                            modifier = Modifier.fillMaxWidth().background(c.accentSoft.copy(alpha = 0.3f)).padding(vertical = 3.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            val totalW = cols.sumOf { colWidth(it).value.toDouble() }.dp * 2 + ltpWidth * 2 + strikeWidth + (if (showTick) tickWidth * 2 else 0.dp)
                            Box(modifier = Modifier.width(totalW), contentAlignment = Alignment.Center) {
                                HorizontalDivider(color = c.accent, thickness = 1.dp)
                                Text(
                                    text = "SPOT ${Formatters.number(liveSpot, 2)}",
                                    style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold).merge(TabularNumberStyle),
                                    color = Color.White,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(c.accent)
                                        .padding(horizontal = 10.dp, vertical = 2.dp),
                                )
                            }
                        }
                    } else {
                        HorizontalDivider(color = c.line2)
                    }
                }
            }
        }
    }
}

@Composable
private fun BadgePill(text: String, color: Color) {
    Text(
        text = text,
        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
        color = color,
        modifier = Modifier
            .clip(RoundedCornerShape(3.dp))
            .background(color.copy(alpha = 0.16f))
            .padding(horizontal = 3.dp),
    )
}

@Composable
private fun LtpCell(
    leg: OptionLegQuote?,
    live: QuoteTick?,
    bg: Color,
    width: Dp,
    selected: Boolean,
    settings: ChainSettings,
    busy: Boolean,
    onTap: () -> Unit,
    onInstant: (String) -> Unit,
) {
    val c = TradingTheme.colors
    val px = live?.ltp ?: leg?.ltp
    val chg = live?.change ?: leg?.change
    val oh = settings.showOh && nearEqual(leg?.open, leg?.high)
    val ol = settings.showOl && nearEqual(leg?.open, leg?.low)
    Box(
        modifier = Modifier
            .width(width)
            .height(52.dp)
            .background(if (selected) c.accentSoft else bg)
            .clickable(enabled = leg != null && !busy, onClick = onTap)
            .padding(horizontal = 4.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (leg == null) {
            Text("—", color = c.ink3, style = MaterialTheme.typography.labelSmall)
        } else if (settings.interactionMode == ChainInteractionMode.INSTANT) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                Column(modifier = Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(Formatters.number(px, 1), style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle), color = c.ink, maxLines = 1)
                    Text(chg?.let { Formatters.number(it, 1) }.orEmpty(), style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = if ((chg ?: 0.0) > 0) c.up else if ((chg ?: 0.0) < 0) c.down else c.ink3, maxLines = 1)
                }
                Box(
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .size(28.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .background(c.up)
                        .clickable(enabled = !busy) { onInstant("BUY") },
                    contentAlignment = Alignment.Center,
                ) { Text("B", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold), color = Color.White) }
                Box(
                    modifier = Modifier
                        .minimumInteractiveComponentSize()
                        .size(28.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .background(c.down)
                        .clickable(enabled = !busy) { onInstant("SELL") },
                    contentAlignment = Alignment.Center,
                ) { Text("S", style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold), color = Color.White) }
            }
        } else {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(Formatters.number(px, 1), style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle), color = c.ink, maxLines = 1)
                Row(horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = chg?.let { (if (it > 0) "+" else "") + Formatters.number(it, 1) } ?: "",
                        style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                        color = if ((chg ?: 0.0) > 0) c.up else if ((chg ?: 0.0) < 0) c.down else c.ink3,
                        maxLines = 1,
                    )
                    if (oh) BadgePill("O=H", c.down)
                    else if (ol) BadgePill("O=L", c.up)
                }
            }
        }
    }
}

@Composable
private fun MetricCell(
    col: ChainColumn,
    leg: OptionLegQuote?,
    live: QuoteTick?,
    isCe: Boolean,
    bg: Color,
    perLot: Double,
    maxOi: Double,
    maxVol: Double,
    oiRank: Int?,
    volRank: Int?,
    ivRank: Int?,
) {
    val c = TradingTheme.colors
    Box(
        modifier = Modifier.width(colWidth(col)).height(52.dp).background(bg).padding(horizontal = 4.dp),
        contentAlignment = Alignment.Center,
    ) {
        if (leg == null) {
            Text("—", color = c.ink3, style = MaterialTheme.typography.labelSmall)
            return@Box
        }
        when (col) {
            ChainColumn.OI -> {
                val frac = (leg.oi / maxOi).toFloat().coerceIn(0f, 1f)
                Column(horizontalAlignment = if (isCe) Alignment.End else Alignment.Start, modifier = Modifier.fillMaxWidth()) {
                    Row(horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(Formatters.compact(leg.oi / perLot), style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Medium).merge(TabularNumberStyle), color = c.ink, maxLines = 1)
                        oiRank?.let { BadgePill("$it", if (isCe) c.call else c.put) }
                    }
                    Text(
                        text = (if (leg.oiChange > 0) "+" else "") + Formatters.compact(leg.oiChange / perLot),
                        style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                        color = if (leg.oiChange > 0) c.up else if (leg.oiChange < 0) c.down else c.ink3,
                        maxLines = 1,
                    )
                    Box(modifier = Modifier.fillMaxWidth(frac).height(3.dp).clip(RoundedCornerShape(2.dp)).background((if (isCe) c.call else c.put).copy(alpha = 0.65f)))
                }
            }
            ChainColumn.VOL -> {
                val frac = (leg.volume / maxVol).toFloat().coerceIn(0f, 1f)
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.fillMaxWidth()) {
                    Text(Formatters.compact(leg.volume / perLot), style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = c.ink2, maxLines = 1)
                    volRank?.let { BadgePill("V$it", c.blue) }
                    Box(modifier = Modifier.fillMaxWidth(frac).height(2.dp).background(c.blue.copy(alpha = 0.5f)))
                }
            }
            ChainColumn.BUILDUP -> {
                val bu = buildupLabel(live?.change ?: leg.change, leg.oiChange)
                if (bu != null) {
                    val color = when (bu.second) {
                        1 -> c.up
                        -1 -> c.down
                        2 -> c.blue
                        else -> c.amber
                    }
                    Text(
                        text = bu.first,
                        style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                        color = color,
                        modifier = Modifier.clip(RoundedCornerShape(4.dp)).background(color.copy(alpha = 0.14f)).padding(horizontal = 5.dp, vertical = 2.dp),
                    )
                } else Text("—", color = c.ink3, style = MaterialTheme.typography.labelSmall)
            }
            ChainColumn.IV -> Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(leg.iv?.let { Formatters.number(it, 1) } ?: "—", style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = c.ink2, maxLines = 1)
                ivRank?.let { BadgePill("I$it", c.amber) }
            }
            ChainColumn.DELTA -> Text(Formatters.number(leg.delta, 2), style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = c.ink2)
            ChainColumn.THETA -> Text(Formatters.number(leg.theta, 1), style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = c.ink2)
            ChainColumn.GAMMA -> Text(Formatters.number(leg.gamma, 4), style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = c.ink2)
            ChainColumn.VEGA -> Text(Formatters.number(leg.vega, 1), style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle), color = c.ink2)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChainSettingsSheet(
    current: ChainSettings,
    currentRange: Int,
    onSave: (ChainSettings, Int) -> Unit,
    onDismiss: () -> Unit,
) {
    val c = TradingTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var draft by remember { mutableStateOf(current) }
    var range by remember { mutableStateOf(currentRange) }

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
            Text("Chain settings", style = MaterialTheme.typography.titleLarge, color = c.ink)

            Text("Mode", style = MaterialTheme.typography.labelLarge, color = c.ink2)
            listOf(
                Triple(ChainInteractionMode.STANDARD, "Standard", "Tap any price for Greeks, Buy/Sell ticket, or Builder."),
                Triple(ChainInteractionMode.INSTANT, "Instant", "1-tap B/S buttons (asks confirmation in Real mode)."),
                Triple(ChainInteractionMode.BASKET, "Basket", "Tick multiple strikes to execute together or build a strategy."),
            ).forEach { (m, title, desc) ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (draft.interactionMode == m) c.accentSoft else c.surface2)
                        .clickable { draft = draft.copy(interactionMode = m) }
                        .padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    RadioButton(selected = draft.interactionMode == m, onClick = { draft = draft.copy(interactionMode = m) })
                    Column {
                        Text(title, style = MaterialTheme.typography.titleSmall, color = c.ink)
                        Text(desc, style = MaterialTheme.typography.bodySmall, color = c.ink2)
                    }
                }
            }

            Text("Strikes loaded", style = MaterialTheme.typography.labelLarge, color = c.ink2)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(6 to "13", 10 to "21", 16 to "33", 30 to "61").forEach { (v, l) ->
                    FilterChip(selected = range == v, onClick = { range = v }, label = { Text(l) })
                }
            }

            Text("Insights", style = MaterialTheme.typography.labelLarge, color = c.ink2)
            Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = draft.showMsr, onClick = { draft = draft.copy(showMsr = !draft.showMsr) }, label = { Text("M/S/R") })
                FilterChip(selected = draft.highlightOi, onClick = { draft = draft.copy(highlightOi = !draft.highlightOi) }, label = { Text("Top OI") })
                FilterChip(selected = draft.highlightVol, onClick = { draft = draft.copy(highlightVol = !draft.highlightVol) }, label = { Text("Top Vol") })
                FilterChip(selected = draft.highlightIv, onClick = { draft = draft.copy(highlightIv = !draft.highlightIv) }, label = { Text("Top IV") })
                FilterChip(selected = draft.showOh, onClick = { draft = draft.copy(showOh = !draft.showOh) }, label = { Text("O=H") })
                FilterChip(selected = draft.showOl, onClick = { draft = draft.copy(showOl = !draft.showOl) }, label = { Text("O=L") })
                FilterChip(selected = draft.activeOnly, onClick = { draft = draft.copy(activeOnly = !draft.activeOnly) }, label = { Text("Near ATM") })
            }

            Text("Columns (outer → inner on Calls, mirrored on Puts)", style = MaterialTheme.typography.labelLarge, color = c.ink2)
            draft.columns.forEachIndexed { idx, colCfg ->
                Row(
                    modifier = Modifier.fillMaxWidth().height(48.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Checkbox(
                        checked = colCfg.enabled,
                        onCheckedChange = { checked ->
                            val next = draft.columns.toMutableList()
                            next[idx] = colCfg.copy(enabled = checked)
                            draft = draft.copy(columns = next)
                        },
                    )
                    Text(colCfg.column.label, style = MaterialTheme.typography.bodyMedium, color = c.ink, modifier = Modifier.weight(1f))
                    IconButton(
                        enabled = idx > 0,
                        onClick = {
                            val next = draft.columns.toMutableList()
                            val tmp = next[idx - 1]
                            next[idx - 1] = next[idx]
                            next[idx] = tmp
                            draft = draft.copy(columns = next)
                        },
                    ) { Icon(Icons.Outlined.ArrowUpward, contentDescription = "Move up", modifier = Modifier.size(18.dp)) }
                    IconButton(
                        enabled = idx < draft.columns.lastIndex,
                        onClick = {
                            val next = draft.columns.toMutableList()
                            val tmp = next[idx + 1]
                            next[idx + 1] = next[idx]
                            next[idx] = tmp
                            draft = draft.copy(columns = next)
                        },
                    ) { Icon(Icons.Outlined.ArrowDownward, contentDescription = "Move down", modifier = Modifier.size(18.dp)) }
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                OutlinedButton(onClick = onDismiss, modifier = Modifier.weight(1f).height(48.dp)) { Text("Cancel") }
                Button(onClick = { onSave(draft, range) }, modifier = Modifier.weight(1f).height(48.dp)) { Text("Save") }
            }
        }
    }
}
