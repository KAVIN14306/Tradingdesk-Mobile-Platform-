package com.example.ui.markets

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.api.MarketStatusResponse
import com.example.data.api.QuoteTick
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

private val EXCHANGES = listOf("All", "NSE", "BSE", "NFO", "BFO", "MCX", "CDS")

@Composable
fun MarketsScreen(
    serverBaseUrl: String,
    marketStatus: MarketStatusResponse?,
    tradeMode: TradeModeResponse?,
    marketRepository: MarketRepository,
    tradingRepository: TradingRepository,
    viewModel: MarketsViewModel,
    onShowMessage: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val state by viewModel.uiState.collectAsState()
    var ticketItem by remember { mutableStateOf<SearchInstrumentItem?>(null) }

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

    val rows = if (state.tab == MarketsTab.WATCHLIST) state.watchlistItems else state.searchResults

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(c.bg)
            .padding(horizontal = 16.dp),
    ) {
        Spacer(Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text("Markets", style = MaterialTheme.typography.headlineMedium, color = c.ink)
                val srcInfo = marketStatus?.instruments
                Text(
                    text = if (srcInfo?.source == "angel" && srcInfo.count > 0) {
                        "${Formatters.number(srcInfo.count.toDouble(), 0)} instruments loaded"
                    } else {
                        "Indices & starter equities (simulator)"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = c.ink2,
                )
            }
            IconButton(
                onClick = viewModel::refresh,
                modifier = Modifier.testTag("markets_refresh_button"),
            ) {
                if (state.isLoading) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = c.accent)
                } else {
                    Icon(Icons.Outlined.Refresh, contentDescription = "Refresh markets", tint = c.ink2, modifier = Modifier.size(20.dp))
                }
            }
        }

        Spacer(Modifier.height(10.dp))

        // Segmented tabs: Watchlist / Browse all
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .background(c.surface3)
                .padding(4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            listOf(
                MarketsTab.WATCHLIST to "Watchlist (${state.watchlistIds.size})",
                MarketsTab.BROWSE to "Browse all",
            ).forEach { (tab, label) ->
                val selected = state.tab == tab
                Surface(
                    onClick = { viewModel.selectTab(tab) },
                    shape = RoundedCornerShape(8.dp),
                    color = if (selected) c.surface else Color.Transparent,
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .testTag("markets_tab_${tab.name.lowercase()}"),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelLarge,
                            color = if (selected) c.ink else c.ink2,
                        )
                    }
                }
            }
        }

        if (state.tab == MarketsTab.BROWSE) {
            Spacer(Modifier.height(10.dp))
            OutlinedTextField(
                value = state.query,
                onValueChange = viewModel::onQueryChange,
                placeholder = { Text("Search symbol or e.g. NIFTY 25000 CE") },
                leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null, modifier = Modifier.size(20.dp)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("markets_search_input"),
            )
            Spacer(Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                EXCHANGES.forEach { ex ->
                    FilterChip(
                        selected = state.exchange == ex,
                        onClick = { viewModel.onExchangeSelect(ex) },
                        label = { Text(ex) },
                        modifier = Modifier.testTag("markets_exch_${ex.lowercase()}"),
                    )
                }
            }
        }

        if (!state.error.isNullOrBlank()) {
            Spacer(Modifier.height(8.dp))
            StatusBanner(
                text = state.error!!,
                tone = BannerTone.ERROR,
                actionLabel = "Retry",
                onAction = viewModel::refresh,
            )
        }

        Spacer(Modifier.height(10.dp))

        if (rows.isEmpty() && !state.isLoading) {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = c.surface,
                border = BorderStroke(1.dp, c.line),
                modifier = Modifier.fillMaxWidth(),
            ) {
                EmptyPlaceholder(
                    icon = Icons.Outlined.Search,
                    title = if (state.tab == MarketsTab.WATCHLIST) "Your watchlist is empty" else "No matching instruments",
                    subtitle = if (state.tab == MarketsTab.WATCHLIST) {
                        "Star any index, stock, or option contract in Browse to pin it here."
                    } else {
                        "Try another exchange filter or a shorter query (like NIFTY 25000 CE)."
                    },
                    actionLabel = if (state.tab == MarketsTab.WATCHLIST) "Find instruments" else null,
                    onAction = if (state.tab == MarketsTab.WATCHLIST) ({ viewModel.selectTab(MarketsTab.BROWSE) }) else null,
                    actionTestTag = "markets_empty_browse_button",
                )
            }
        } else {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = c.surface,
                border = BorderStroke(1.dp, c.line),
                modifier = Modifier.weight(1f).fillMaxWidth(),
            ) {
                LazyColumn(modifier = Modifier.fillMaxSize()) {
                    items(rows, key = { it.id }) { item ->
                        MarketRow(
                            item = item,
                            quote = state.quotes[item.id],
                            starred = item.id in state.watchlistIds,
                            onToggleStar = { viewModel.toggleWatchlist(item) },
                            onTrade = { ticketItem = item },
                        )
                        HorizontalDivider(color = c.line2)
                    }
                }
            }
        }
        Spacer(Modifier.height(8.dp))
    }

    ticketItem?.let { item ->
        OrderTicketSheet(
            inst = item,
            serverBaseUrl = serverBaseUrl,
            tradeMode = tradeMode,
            marketRepository = marketRepository,
            tradingRepository = tradingRepository,
            onDismiss = { ticketItem = null },
            onOrderPlaced = { msg -> onShowMessage(msg) },
        )
    }
}

@Composable
private fun MarketRow(
    item: SearchInstrumentItem,
    quote: QuoteTick?,
    starred: Boolean,
    onToggleStar: () -> Unit,
    onTrade: () -> Unit,
) {
    val c = TradingTheme.colors
    val ltp = quote?.ltp
    val chgPct = quote?.changePct
    val toneColor = when {
        chgPct == null -> c.ink3
        chgPct > 0 -> c.up
        chgPct < 0 -> c.down
        else -> c.ink2
    }
    val canTrade = item.type != "INDEX"

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = canTrade, onClick = onTrade)
            .padding(start = 14.dp, end = 6.dp, top = 10.dp, bottom = 10.dp)
            .testTag("market_row_${item.id}"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = item.symbol,
                    style = MaterialTheme.typography.titleSmall,
                    color = c.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                item.exch?.let { ex ->
                    Text(
                        text = ex,
                        style = MaterialTheme.typography.labelSmall,
                        color = c.ink2,
                        modifier = Modifier
                            .clip(RoundedCornerShape(4.dp))
                            .background(c.surface3)
                            .padding(horizontal = 5.dp, vertical = 1.dp),
                    )
                }
            }
            if (!item.name.isNullOrBlank() && item.name != item.symbol) {
                Text(
                    text = item.name,
                    style = MaterialTheme.typography.bodySmall,
                    color = c.ink3,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        Column(horizontalAlignment = Alignment.End, modifier = Modifier.padding(end = 6.dp)) {
            Text(
                text = ltp?.let { Formatters.number(it, 2) } ?: "—",
                style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle),
                color = c.ink,
            )
            Text(
                text = chgPct?.let { Formatters.pct(it) } ?: "—",
                style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                color = toneColor,
            )
        }

        IconButton(
            onClick = onToggleStar,
            modifier = Modifier.testTag("star_${item.id}"),
        ) {
            Icon(
                imageVector = if (starred) Icons.Filled.Star else Icons.Outlined.StarOutline,
                contentDescription = if (starred) "Remove from watchlist" else "Add to watchlist",
                tint = if (starred) c.amber else c.ink3,
                modifier = Modifier.size(20.dp),
            )
        }

        if (canTrade) {
            Spacer(Modifier.width(2.dp))
            Button(
                onClick = onTrade,
                shape = RoundedCornerShape(8.dp),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 0.dp),
                colors = ButtonDefaults.buttonColors(containerColor = c.accent, contentColor = Color.White),
                modifier = Modifier.height(48.dp).testTag("trade_${item.id}"),
            ) {
                Text("Trade", style = MaterialTheme.typography.labelMedium)
            }
        }
    }
}
