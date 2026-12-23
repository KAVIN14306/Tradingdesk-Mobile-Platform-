package com.example.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import com.example.data.api.MarketStatusResponse
import com.example.data.api.QuoteTick
import com.example.data.api.TradeModeResponse
import com.example.ui.theme.TabularNumberStyle
import com.example.ui.theme.TradingTheme

@Composable
fun TickerTape(
    overview: List<MarketOverviewItem>,
    liveQuotes: Map<String, QuoteTick>,
    marketStatus: MarketStatusResponse?,
    tradeMode: TradeModeResponse?,
    onRefresh: () -> Unit,
    onItemClick: (MarketOverviewItem) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors

    Column(modifier = modifier.fillMaxWidth().background(c.surface)) {
        // Top status header
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 12.dp, end = 4.dp, top = 4.dp, bottom = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            TradingDeskLogo(size = 26.dp, showWordmark = true, wordmarkColor = c.ink)
            Spacer(Modifier.weight(1f))

            val isReal = tradeMode?.isReal == true
            StatusPill(
                label = stringResource(if (isReal) R.string.mode_real else R.string.mode_paper),
                dotColor = if (isReal) c.realGold else c.accent,
                backgroundColor = if (isReal) c.realGoldSoft else c.accentSoft,
                textColor = if (isReal) c.realGold else c.accent,
            )

            marketStatus?.let { st ->
                val (label, dot, bg, fg) = when {
                    st.simulated -> listOf(
                        stringResource(R.string.market_simulated),
                        c.amber, c.amberSoft, c.amber,
                    )
                    st.open -> listOf(
                        stringResource(R.string.market_live),
                        c.up, c.upSoft, c.up,
                    )
                    else -> listOf(
                        stringResource(R.string.market_closed),
                        c.ink3, c.surface3, c.ink2,
                    )
                }
                StatusPill(
                    label = label as String,
                    dotColor = dot as androidx.compose.ui.graphics.Color,
                    backgroundColor = bg as androidx.compose.ui.graphics.Color,
                    textColor = fg as androidx.compose.ui.graphics.Color,
                )
            }

            IconButton(
                onClick = onRefresh,
                modifier = Modifier.testTag("ticker_refresh_button"),
            ) {
                Icon(
                    imageVector = Icons.Outlined.Refresh,
                    contentDescription = stringResource(R.string.cd_refresh),
                    tint = c.ink2,
                    modifier = Modifier.size(20.dp),
                )
            }
        }

        // Scrollable live quotes strip
        if (overview.isNotEmpty()) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                overview.forEach { item ->
                    val live = item.id?.let { liveQuotes[it] }
                    val ltp = live?.ltp ?: item.ltp
                    val chgPct = live?.changePct ?: item.changePct
                    val toneColor = when {
                        chgPct == null -> c.ink3
                        chgPct > 0 -> c.up
                        chgPct < 0 -> c.down
                        else -> c.ink2
                    }

                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .background(c.surface2)
                            .clickable { onItemClick(item) }
                            .padding(horizontal = 10.dp, vertical = 6.dp)
                            .testTag("ticker_item_${item.key.lowercase()}"),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            text = item.name,
                            style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = c.ink2,
                        )
                        if (ltp != null) {
                            Text(
                                text = Formatters.number(ltp, 2),
                                style = MaterialTheme.typography.labelMedium.merge(TabularNumberStyle),
                                color = c.ink,
                            )
                            Text(
                                text = Formatters.pct(chgPct),
                                style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                                color = toneColor,
                            )
                        } else {
                            Text(
                                text = "—",
                                style = MaterialTheme.typography.labelSmall,
                                color = c.ink3,
                            )
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(2.dp))
        HorizontalDivider(color = c.line, thickness = 1.dp)
    }
}
