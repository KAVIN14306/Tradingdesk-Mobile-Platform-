package com.example.ui.screens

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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.Logout
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.SettingsBrightness
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.core.Formatters
import com.example.data.api.MarketOverviewItem
import com.example.data.api.QuoteTick
import com.example.data.api.UserDto
import com.example.ui.components.AccentSwatchRow
import com.example.ui.components.BannerTone
import com.example.ui.components.EmptyPlaceholder
import com.example.ui.components.StatusBanner
import com.example.ui.components.StatusPill
import com.example.ui.navigation.ShellUiState
import com.example.ui.navigation.TradingRoute
import com.example.ui.theme.AccentPreset
import com.example.ui.theme.TabularNumberStyle
import com.example.ui.theme.ThemeMode
import com.example.ui.theme.TradingTheme

@Composable
fun HomeScreen(
    user: UserDto,
    shellState: ShellUiState,
    serverBaseUrl: String,
    onRefresh: () -> Unit,
    onNavigate: (TradingRoute) -> Unit,
    onOpenChart: (String, String) -> Unit = { _, _ -> onNavigate(TradingRoute.CHARTS) },
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors

    LazyColumn(
        modifier = modifier
            .fillMaxSize()
            .background(c.bg)
            .padding(horizontal = 16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        item { Spacer(Modifier.height(2.dp)) }

        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "Welcome, ${user.username}",
                        style = MaterialTheme.typography.headlineMedium,
                        color = c.ink,
                    )
                    Text(
                        text = if (shellState.marketStatus?.simulated == true) {
                            "Simulator feed · Paper trading default"
                        } else if (shellState.marketStatus?.open == true) {
                            "Live feed · NSE/BSE market open"
                        } else {
                            serverBaseUrl.removePrefix("https://").removePrefix("http://")
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = c.ink2,
                    )
                }
                if (shellState.isLoading) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(20.dp),
                        strokeWidth = 2.dp,
                        color = c.accent,
                    )
                }
            }
        }

        if (!shellState.error.isNullOrBlank()) {
            item {
                StatusBanner(
                    text = shellState.error,
                    tone = BannerTone.ERROR,
                    actionLabel = stringResource(R.string.retry),
                    onAction = onRefresh,
                )
            }
        }

        // Real account snapshot from /api/trade/funds
        item {
            val isReal = shellState.tradeMode?.isReal == true
            val funds = shellState.funds
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(12.dp),
                color = c.surface,
                border = BorderStroke(1.dp, if (isReal) c.realGold.copy(alpha = 0.5f) else c.line),
            ) {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = if (isReal) "Real Broker Account" else "Paper Account (Virtual)",
                            style = MaterialTheme.typography.titleSmall,
                            color = c.ink2,
                        )
                        StatusPill(
                            label = if (isReal) "REAL" else "PAPER",
                            dotColor = if (isReal) c.realGold else c.accent,
                            backgroundColor = if (isReal) c.realGoldSoft else c.accentSoft,
                            textColor = if (isReal) c.realGold else c.accent,
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Equity", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                            Text(
                                text = Formatters.rupees(funds?.equity, decimals = 0),
                                style = MaterialTheme.typography.headlineMedium.merge(TabularNumberStyle),
                                color = c.ink,
                            )
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Available", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                            Text(
                                text = Formatters.rupees(funds?.available, decimals = 0),
                                style = MaterialTheme.typography.titleLarge.merge(TabularNumberStyle),
                                color = c.up,
                            )
                        }
                    }
                }
            }
        }

        // Market Overview cards
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "Market Overview",
                    style = MaterialTheme.typography.titleMedium,
                    color = c.ink,
                )
                if (shellState.isStreaming) {
                    StatusPill(
                        label = "Streaming",
                        dotColor = c.up,
                        backgroundColor = c.upSoft,
                        textColor = c.up,
                    )
                }
            }
        }

        if (shellState.overview.isEmpty() && !shellState.isLoading) {
            item {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = c.surface,
                    border = BorderStroke(1.dp, c.line),
                ) {
                    EmptyPlaceholder(
                        icon = Icons.Outlined.CloudOff,
                        title = "No market quotes yet",
                        subtitle = "Verify your TradingDesk server is running and reachable, then retry.",
                        actionLabel = stringResource(R.string.retry),
                        onAction = onRefresh,
                        actionTestTag = "home_retry_button",
                    )
                }
            }
        } else {
            val rows = shellState.overview.chunked(2)
            items(rows.size) { rowIdx ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    rows[rowIdx].forEach { item ->
                        IndexQuoteCard(
                            item = item,
                            live = item.id?.let { shellState.liveQuotes[it] },
                            onClick = {
                                val id = item.id
                                if (!id.isNullOrBlank()) onOpenChart(id, item.name)
                                else onNavigate(TradingRoute.CHARTS)
                            },
                            modifier = Modifier.weight(1f),
                        )
                    }
                    if (rows[rowIdx].size == 1) {
                        Spacer(Modifier.weight(1f))
                    }
                }
            }
        }

        // Quick launch modules
        item {
            Spacer(Modifier.height(2.dp))
            Text(
                text = "Workspace Modules",
                style = MaterialTheme.typography.titleMedium,
                color = c.ink,
            )
        }

        val quickModules = listOf(
            TradingRoute.CHARTS,
            TradingRoute.CHAIN,
            TradingRoute.BUILDER,
            TradingRoute.BACKTEST,
            TradingRoute.CODESPACE,
            TradingRoute.PORTFOLIO,
        ).chunked(2)
        items(quickModules.size) { idx ->
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                quickModules[idx].forEach { route ->
                    Surface(
                        onClick = { onNavigate(route) },
                        shape = RoundedCornerShape(10.dp),
                        color = c.surface,
                        border = BorderStroke(1.dp, c.line),
                        modifier = Modifier
                            .weight(1f)
                            .testTag("home_quick_${route.route}"),
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(36.dp)
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(c.accentSoft),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = route.selectedIcon,
                                    contentDescription = route.label,
                                    tint = c.accent,
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                            Column {
                                Text(
                                    text = route.label,
                                    style = MaterialTheme.typography.labelLarge,
                                    color = c.ink,
                                )
                                Text(
                                    text = route.phaseLabel,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = c.ink3,
                                )
                            }
                        }
                    }
                }
            }
        }

        item { Spacer(Modifier.height(16.dp)) }
    }
}

@Composable
private fun IndexQuoteCard(
    item: MarketOverviewItem,
    live: QuoteTick?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val ltp = live?.ltp ?: item.ltp
    val change = live?.change ?: item.change
    val changePct = live?.changePct ?: item.changePct
    val toneColor = when {
        changePct == null -> c.ink3
        changePct > 0 -> c.up
        changePct < 0 -> c.down
        else -> c.ink2
    }

    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
        modifier = modifier.testTag("overview_card_${item.key.lowercase()}"),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = item.name,
                style = MaterialTheme.typography.labelMedium,
                color = c.ink2,
                maxLines = 1,
            )
            Text(
                text = if (ltp != null) Formatters.number(ltp, 2) else "—",
                style = MaterialTheme.typography.titleLarge.merge(TabularNumberStyle),
                color = c.ink,
            )
            Text(
                text = if (changePct != null) {
                    val chgStr = change?.let {
                        (if (it > 0) "+" else "") + Formatters.number(it, 2) + " "
                    }.orEmpty()
                    "$chgStr(${Formatters.pct(changePct)})"
                } else if (item.unavailable == true) {
                    "Unavailable"
                } else {
                    "Waiting for tick"
                },
                style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                color = toneColor,
                maxLines = 1,
            )
        }
    }
}

