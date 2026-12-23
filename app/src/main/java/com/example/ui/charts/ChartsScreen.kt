package com.example.ui.charts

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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Redo
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.material.icons.outlined.AutoGraph
import androidx.compose.material.icons.outlined.CandlestickChart
import androidx.compose.material.icons.outlined.DeleteSweep
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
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
import kotlin.math.abs

@Composable
fun ChartsScreen(
    serverBaseUrl: String,
    tradeMode: TradeModeResponse?,
    marketRepository: MarketRepository,
    tradingRepository: TradingRepository,
    viewModel: ChartViewModel,
    onShowMessage: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val state by viewModel.uiState.collectAsState()

    DisposableEffect(serverBaseUrl) {
        viewModel.attach(serverBaseUrl)
        onDispose { viewModel.detach() }
    }

    LaunchedEffect(state.message) {
        val msg = state.message ?: return@LaunchedEffect
        onShowMessage(msg)
        viewModel.clearMessage()
    }

    // Viewport state (reset when instrument or timeframe changes)
    var visibleCount by remember { mutableIntStateOf(80) }
    var endOffset by remember { mutableIntStateOf(0) }
    var crosshairIndex by remember { mutableStateOf<Int?>(null) }

    LaunchedEffect(state.instId, state.timeframe) {
        visibleCount = 80
        endOffset = 0
        crosshairIndex = null
    }

    // Sheet toggles
    var showSearchSheet by remember { mutableStateOf(false) }
    var showIndicatorsSheet by remember { mutableStateOf(false) }
    var showStyleSheet by remember { mutableStateOf(false) }
    var tradeInstrument by remember { mutableStateOf<SearchInstrumentItem?>(null) }
    var selectedMeta by remember { mutableStateOf<SearchInstrumentItem?>(null) }

    // Clear cached metadata when instrument switches externally (e.g. TickerTape / Home)
    LaunchedEffect(state.instId) {
        if (selectedMeta?.id != state.instId) {
            selectedMeta = null
        }
    }

    val effectiveType = selectedMeta?.type ?: state.liveQuote?.type
    val isIndex = effectiveType == "INDEX" ||
        state.instId.startsWith("NSE:999") ||
        state.instId.startsWith("BSE:999") ||
        (effectiveType == null && state.instId.endsWith("26000"))

    val canTrade = !isIndex && state.instId.isNotBlank() && state.candles.isNotEmpty()

    val lastBar = state.candles.lastOrNull()
    val ltp = state.liveQuote?.ltp ?: lastBar?.c
    val chgPct = state.liveQuote?.changePct ?: run {
        val prev = state.liveQuote?.prevClose
        if (ltp != null && prev != null && prev > 0.0) ((ltp - prev) / prev) * 100.0 else null
    }
    val chgColor = when {
        chgPct == null -> c.ink3
        chgPct > 0 -> c.up
        chgPct < 0 -> c.down
        else -> c.ink2
    }

    val overlayIndicators = remember(state.indicators) { state.indicators.filter { it.overlay } }
    val paneIndicators = remember(state.indicators, state.indicatorData) {
        state.indicators.filter { !it.overlay && !it.hidden && !state.indicatorData[it.id].isNullOrEmpty() }
    }

    val readoutIndex = crosshairIndex?.coerceIn(0, (state.candles.size - 1).coerceAtLeast(0))
        ?: (state.candles.size - 1).takeIf { it >= 0 }
    val readoutBar = readoutIndex?.let { state.candles.getOrNull(it) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(c.bg),
    ) {
        // Top controls bar
        Surface(
            color = c.surface,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Surface(
                    onClick = { showSearchSheet = true },
                    shape = RoundedCornerShape(10.dp),
                    color = c.surface2,
                    border = BorderStroke(1.dp, c.line),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .testTag("chart_symbol_button"),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = state.symbol,
                                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = c.ink,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = ltp?.let { Formatters.number(it, if (it >= 1000) 1 else 2) } ?: "—",
                                    style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                                    color = c.ink2,
                                    maxLines = 1,
                                )
                                if (chgPct != null) {
                                    Text(
                                        text = Formatters.pct(chgPct),
                                        style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                                        color = chgColor,
                                        maxLines = 1,
                                    )
                                }
                            }
                        }
                        Icon(
                            imageVector = Icons.Outlined.ExpandMore,
                            contentDescription = "Change symbol",
                            tint = c.ink2,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }

                if (canTrade) {
                    Surface(
                        onClick = {
                            val item = selectedMeta ?: SearchInstrumentItem(
                                id = state.instId,
                                symbol = state.symbol,
                                name = state.liveQuote?.name,
                                exch = state.liveQuote?.exch ?: state.instId.substringBefore(':'),
                                type = effectiveType ?: "EQ",
                                lot = 1,
                            )
                            tradeInstrument = item
                        },
                        shape = RoundedCornerShape(10.dp),
                        color = c.accent,
                        modifier = Modifier
                            .height(48.dp)
                            .testTag("chart_trade_button"),
                    ) {
                        Box(
                            modifier = Modifier.padding(horizontal = 12.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "Trade",
                                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = MaterialTheme.colorScheme.onPrimary,
                            )
                        }
                    }
                }

                IconButton(
                    onClick = { showIndicatorsSheet = true },
                    modifier = Modifier.testTag("chart_indicators_button"),
                ) {
                    BadgedBox(
                        badge = {
                            if (state.indicators.isNotEmpty()) {
                                Badge(containerColor = c.accent, contentColor = MaterialTheme.colorScheme.onPrimary) {
                                    Text("${state.indicators.size}")
                                }
                            }
                        },
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.AutoGraph,
                            contentDescription = "Indicators",
                            tint = c.ink,
                            modifier = Modifier.size(22.dp),
                        )
                    }
                }

                IconButton(
                    onClick = { showStyleSheet = true },
                    modifier = Modifier.testTag("chart_style_button"),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Tune,
                        contentDescription = "Chart style and display",
                        tint = c.ink2,
                        modifier = Modifier.size(22.dp),
                    )
                }

                IconButton(
                    onClick = viewModel::refreshNow,
                    modifier = Modifier.testTag("chart_refresh_button"),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.Refresh,
                        contentDescription = "Refresh chart",
                        tint = c.ink2,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
        }

        HorizontalDivider(color = c.line2, thickness = 1.dp)

        // Timeframes + Drawing tools strip
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(c.surface)
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 10.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            ChartTimeframe.entries.forEach { tf ->
                val selected = state.timeframe == tf
                FilterChip(
                    selected = selected,
                    onClick = { viewModel.selectTimeframe(tf) },
                    label = {
                        Text(
                            text = tf.label,
                            style = MaterialTheme.typography.labelMedium.copy(
                                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                            ),
                        )
                    },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = c.accentSoft,
                        selectedLabelColor = c.accent,
                    ),
                    modifier = Modifier.testTag("chart_tf_${tf.label.lowercase()}"),
                )
            }

            Spacer(
                modifier = Modifier
                    .width(1.dp)
                    .height(22.dp)
                    .background(c.line),
            )

            DrawingTool.entries.forEach { tool ->
                val selected = state.activeTool == tool
                FilterChip(
                    selected = selected,
                    onClick = { viewModel.selectTool(tool) },
                    label = { Text(tool.label, style = MaterialTheme.typography.labelMedium) },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = c.amberSoft,
                        selectedLabelColor = c.amber,
                    ),
                    modifier = Modifier.testTag("chart_tool_${tool.name.lowercase()}"),
                )
            }

            if (state.canUndo || state.canRedo || state.drawings.isNotEmpty()) {
                IconButton(
                    onClick = viewModel::undoDrawing,
                    enabled = state.canUndo,
                    modifier = Modifier.testTag("chart_undo_button"),
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Outlined.Undo,
                        contentDescription = "Undo drawing",
                        tint = if (state.canUndo) c.ink else c.ink3,
                        modifier = Modifier.size(18.dp),
                    )
                }
                IconButton(
                    onClick = viewModel::redoDrawing,
                    enabled = state.canRedo,
                    modifier = Modifier.testTag("chart_redo_button"),
                ) {
                    Icon(
                        imageVector = Icons.AutoMirrored.Outlined.Redo,
                        contentDescription = "Redo drawing",
                        tint = if (state.canRedo) c.ink else c.ink3,
                        modifier = Modifier.size(18.dp),
                    )
                }
                IconButton(
                    onClick = viewModel::clearDrawings,
                    enabled = state.drawings.isNotEmpty(),
                    modifier = Modifier.testTag("chart_clear_drawings_button"),
                ) {
                    Icon(
                        imageVector = Icons.Outlined.DeleteSweep,
                        contentDescription = "Clear drawings",
                        tint = if (state.drawings.isNotEmpty()) c.down else c.ink3,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }
        }

        HorizontalDivider(color = c.line, thickness = 1.dp)

        // Drawing tool hint banner
        if (state.activeTool != DrawingTool.NONE) {
            val hint = when {
                state.activeTool.pointsNeeded == 1 -> "Tap the chart to place ${state.activeTool.label}."
                state.pendingPoint == null -> "Tap the 1st point on the chart for ${state.activeTool.label}."
                else -> "Tap the 2nd point on the chart to complete ${state.activeTool.label}."
            }
            Box(modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)) {
                StatusBanner(
                    text = hint,
                    tone = BannerTone.INFO,
                    actionLabel = "Cancel",
                    onAction = { viewModel.selectTool(DrawingTool.NONE) },
                )
            }
        }

        if (!state.error.isNullOrBlank()) {
            Box(modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)) {
                StatusBanner(
                    text = state.error!!,
                    tone = BannerTone.ERROR,
                    actionLabel = "Retry",
                    onAction = viewModel::refreshNow,
                )
            }
        }

        // Scrollable chart area
        Column(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState()),
        ) {
            // OHLCV & overlay readout strip
            if (readoutBar != null && readoutIndex != null) {
                val barUp = readoutBar.c >= readoutBar.o
                val barTone = if (barUp) c.up else c.down
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(c.surface)
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        val dec = if (readoutBar.c >= 1000) 1 else 2
                        Text(
                            text = Formatters.istDateTime(readoutBar.t),
                            style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                            color = c.ink3,
                        )
                        OhlcChip("O", Formatters.number(readoutBar.o, dec), barTone)
                        OhlcChip("H", Formatters.number(readoutBar.h, dec), barTone)
                        OhlcChip("L", Formatters.number(readoutBar.l, dec), barTone)
                        OhlcChip("C", Formatters.number(readoutBar.c, dec), barTone)
                        if (readoutBar.v > 0.0) {
                            OhlcChip("V", Formatters.compact(readoutBar.v), c.ink2)
                        }
                        if (crosshairIndex != null) {
                            Text(
                                text = "Reset",
                                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                                color = c.accent,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(6.dp))
                                    .clickable { crosshairIndex = null }
                                    .padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                        }
                    }

                    // Active overlay indicator legend & values at readout bar
                    val visibleOverlays = overlayIndicators.filter { !it.hidden }
                    if (visibleOverlays.isNotEmpty()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            visibleOverlays.forEach { ind ->
                                val col = IndicatorPalette[ind.colorIndex % IndicatorPalette.size]
                                val vals = state.indicatorData[ind.id]
                                    ?.filterKeys { it !in HiddenOutputKeys }
                                    ?.entries
                                    ?.take(2)
                                    ?.mapNotNull { (_, arr) ->
                                        val v = arr.getOrNull(readoutIndex)
                                        if (v == null || !v.isFinite()) null
                                        else Formatters.number(v, if (abs(v) >= 1000) 1 else 2)
                                    }
                                    ?.joinToString(" / ")
                                    .orEmpty()
                                Text(
                                    text = if (vals.isNotEmpty()) "${ind.label}: $vals" else ind.label,
                                    style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                                    color = col,
                                )
                            }
                        }
                    }
                }
                HorizontalDivider(color = c.line2, thickness = 1.dp)
            }

            // Main price canvas
            when {
                state.isLoading && state.candles.isEmpty() -> {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(340.dp)
                            .background(c.surface),
                        contentAlignment = Alignment.Center,
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            CircularProgressIndicator(color = c.accent, strokeWidth = 2.5.dp)
                            Text("Loading ${state.symbol} candles…", style = MaterialTheme.typography.bodySmall, color = c.ink2)
                        }
                    }
                }
                state.candles.isEmpty() -> {
                    Surface(
                        color = c.surface,
                        modifier = Modifier.fillMaxWidth().padding(16.dp),
                        shape = RoundedCornerShape(12.dp),
                        border = BorderStroke(1.dp, c.line),
                    ) {
                        EmptyPlaceholder(
                            icon = Icons.Outlined.CandlestickChart,
                            title = "No candle data",
                            subtitle = "Check that your TradingDesk server feed is running, or pick another symbol.",
                            actionLabel = "Retry",
                            onAction = viewModel::refreshNow,
                            actionTestTag = "chart_empty_retry",
                        )
                    }
                }
                else -> {
                    MainPriceChartCanvas(
                        candles = state.candles,
                        style = state.style,
                        tfMinutes = state.timeframe.minutes,
                        display = state.display,
                        overlayIndicators = overlayIndicators,
                        indicatorData = state.indicatorData,
                        drawings = state.drawings,
                        activeTool = state.activeTool,
                        pendingPoint = state.pendingPoint,
                        visibleCount = visibleCount,
                        endOffset = endOffset,
                        crosshairIndex = crosshairIndex,
                        onViewportChange = { newVis, newOff ->
                            visibleCount = newVis
                            endOffset = newOff
                        },
                        onCrosshairChange = { crosshairIndex = it },
                        onDrawingTap = viewModel::onChartTapForDrawing,
                        onDoubleTapReset = {
                            visibleCount = 80
                            endOffset = 0
                            crosshairIndex = null
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(340.dp)
                            .testTag("chart_main_canvas"),
                    )

                    // Lower oscillator panes
                    paneIndicators.forEach { ind ->
                        val data = state.indicatorData[ind.id] ?: return@forEach
                        OscillatorPaneCanvas(
                            indicator = ind,
                            seriesMap = data,
                            totalBars = state.candles.size,
                            visibleCount = visibleCount,
                            endOffset = endOffset,
                            crosshairIndex = crosshairIndex,
                        )
                    }
                }
            }

            HorizontalDivider(color = c.line, thickness = 1.dp)

            // Bottom status & load more row
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(c.surface)
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = buildString {
                            append("${state.candles.size} bars · ${state.style.label}")
                            if (state.drawings.isNotEmpty()) append(" · ${state.drawings.size} drawings")
                        },
                        style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                        color = c.ink2,
                    )
                    when {
                        !state.volumeFrom.isNullOrBlank() -> Text(
                            text = "Volume from ${state.volumeFrom}",
                            style = MaterialTheme.typography.labelSmall,
                            color = c.ink3,
                        )
                        state.volumePending -> Text(
                            text = "Loading futures volume…",
                            style = MaterialTheme.typography.labelSmall,
                            color = c.ink3,
                        )
                        else -> Text(
                            text = "Pinch to zoom · Drag to pan · Double-tap reset",
                            style = MaterialTheme.typography.labelSmall,
                            color = c.ink3,
                        )
                    }
                }
                if (state.candles.isNotEmpty() && state.candleCount < 2400) {
                    OutlinedButton(
                        onClick = viewModel::loadMoreCandles,
                        modifier = Modifier
                            .height(48.dp)
                            .testTag("chart_load_more_button"),
                    ) {
                        Text("Load more")
                    }
                }
            }

            Spacer(Modifier.height(12.dp))
        }
    }

    if (showSearchSheet) {
        SymbolSearchSheet(
            serverBaseUrl = serverBaseUrl,
            tradingRepository = tradingRepository,
            onSelect = { item ->
                selectedMeta = item
                viewModel.selectInstrument(item)
            },
            onDismiss = { showSearchSheet = false },
        )
    }

    if (showIndicatorsSheet) {
        IndicatorsSheet(
            catalog = state.catalog,
            active = state.indicators,
            onAdd = viewModel::addIndicator,
            onToggleHidden = viewModel::toggleIndicatorHidden,
            onRemove = viewModel::removeIndicator,
            onUpdateParams = viewModel::updateIndicatorParams,
            onDismiss = { showIndicatorsSheet = false },
        )
    }

    if (showStyleSheet) {
        ChartStyleSheet(
            style = state.style,
            display = state.display,
            onSelectStyle = viewModel::selectStyle,
            onUpdateDisplay = viewModel::updateDisplay,
            onDismiss = { showStyleSheet = false },
        )
    }

    tradeInstrument?.let { inst ->
        OrderTicketSheet(
            inst = inst,
            serverBaseUrl = serverBaseUrl,
            tradeMode = tradeMode,
            marketRepository = marketRepository,
            tradingRepository = tradingRepository,
            onDismiss = { tradeInstrument = null },
            onOrderPlaced = onShowMessage,
        )
    }
}

@Composable
private fun OhlcChip(label: String, value: String, valueColor: androidx.compose.ui.graphics.Color) {
    val c = TradingTheme.colors
    Row(horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = c.ink3,
        )
        Text(
            text = value,
            style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
            color = valueColor,
        )
    }
}
