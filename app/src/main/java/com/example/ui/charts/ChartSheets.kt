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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.data.api.IndicatorSpecDto
import com.example.data.api.SearchInstrumentItem
import com.example.data.repository.TradingRepository
import com.example.ui.theme.TradingTheme
import kotlinx.coroutines.delay

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SymbolSearchSheet(
    serverBaseUrl: String,
    tradingRepository: TradingRepository,
    onSelect: (SearchInstrumentItem) -> Unit,
    onDismiss: () -> Unit,
) {
    val c = TradingTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var query by remember { mutableStateOf("") }
    var results by remember { mutableStateOf<List<SearchInstrumentItem>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }

    LaunchedEffect(query, serverBaseUrl) {
        if (query.isNotEmpty()) delay(220)
        loading = true
        tradingRepository.search(serverBaseUrl, query)
            .onSuccess {
                results = it
                loading = false
            }
            .onFailure { loading = false }
    }

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = c.surface) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Select chart symbol", style = MaterialTheme.typography.titleLarge, color = c.ink)
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                placeholder = { Text("Search index, stock, or NIFTY 25000 CE") },
                leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null, modifier = Modifier.size(20.dp)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth().testTag("chart_symbol_search_input"),
            )
            if (loading) {
                Box(Modifier.fillMaxWidth().height(120.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = c.accent, strokeWidth = 2.5.dp)
                }
            } else {
                LazyColumn(modifier = Modifier.fillMaxWidth().heightIn(max = 360.dp)) {
                    items(results, key = { it.id }) { item ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    onSelect(item)
                                    onDismiss()
                                }
                                .padding(horizontal = 8.dp, vertical = 12.dp),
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun IndicatorsSheet(
    catalog: List<IndicatorSpecDto>,
    active: List<ActiveIndicator>,
    onAdd: (IndicatorSpecDto) -> Unit,
    onToggleHidden: (String) -> Unit,
    onRemove: (String) -> Unit,
    onUpdateParams: (String, Map<String, String>) -> Unit,
    onDismiss: () -> Unit,
) {
    val c = TradingTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var tab by remember { mutableStateOf(0) } // 0 = Add, 1 = Active
    var query by remember { mutableStateOf("") }
    var group by remember { mutableStateOf("All") }
    var editing by remember { mutableStateOf<ActiveIndicator?>(null) }

    val groups = remember(catalog) {
        listOf("All") + catalog.map { it.group }.distinct().sorted()
    }
    val filtered = remember(catalog, query, group) {
        catalog.filter { spec ->
            (group == "All" || spec.group == group) &&
                (query.isBlank() || spec.label.contains(query, true) || spec.type.contains(query, true))
        }
    }

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = c.surface) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("Indicators", style = MaterialTheme.typography.titleLarge, color = c.ink)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(selected = tab == 0, onClick = { tab = 0; editing = null }, label = { Text("Add (${catalog.size})") })
                FilterChip(selected = tab == 1, onClick = { tab = 1; editing = null }, label = { Text("Active (${active.size})") })
            }

            if (editing != null) {
                val target = editing!!
                val spec = catalog.firstOrNull { it.type == target.type }
                var draft by remember(target.id) { mutableStateOf(target.params) }
                Text("Edit ${target.label}", style = MaterialTheme.typography.titleMedium, color = c.ink)
                Column(modifier = Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    draft.forEach { (k, v) ->
                        val pLabel = spec?.params?.firstOrNull { it.key == k }?.label ?: k
                        val pType = spec?.params?.firstOrNull { it.key == k }?.type ?: "int"
                        OutlinedTextField(
                            value = v,
                            onValueChange = { nv -> draft = draft.toMutableMap().apply { put(k, nv) } },
                            label = { Text(pLabel) },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(
                                keyboardType = when (pType) {
                                    "int" -> KeyboardType.Number
                                    "float" -> KeyboardType.Decimal
                                    else -> KeyboardType.Text
                                },
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(onClick = { editing = null }, modifier = Modifier.weight(1f).height(48.dp)) { Text("Back") }
                        Button(
                            onClick = {
                                onUpdateParams(target.id, draft)
                                editing = null
                            },
                            modifier = Modifier.weight(1f).height(48.dp),
                        ) { Text("Apply") }
                    }
                }
            } else if (tab == 0) {
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = { Text("Search EMA, RSI, MACD, Supertrend…") },
                    leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().testTag("indicator_search_input"),
                )
                Row(modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    groups.forEach { g ->
                        FilterChip(selected = group == g, onClick = { group = g }, label = { Text(g) })
                    }
                }
                LazyColumn(modifier = Modifier.fillMaxWidth().heightIn(max = 320.dp)) {
                    items(filtered, key = { it.type }) { spec ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable { onAdd(spec) }
                                .padding(vertical = 10.dp, horizontal = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(spec.label, style = MaterialTheme.typography.titleSmall, color = c.ink)
                                Text(
                                    text = "${spec.group} · ${if (spec.overlay || spec.type in OverlayOutputKeys) "Overlay" else "Pane"}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = c.ink3,
                                )
                            }
                            Icon(Icons.Outlined.Add, contentDescription = "Add ${spec.label}", tint = c.accent)
                        }
                        HorizontalDivider(color = c.line2)
                    }
                }
            } else {
                if (active.isEmpty()) {
                    Text("No active indicators. Switch to Add to attach one.", style = MaterialTheme.typography.bodyMedium, color = c.ink3)
                } else {
                    LazyColumn(modifier = Modifier.fillMaxWidth().heightIn(max = 320.dp)) {
                        items(active, key = { it.id }) { ind ->
                            val dotCol = IndicatorPalette[ind.colorIndex % IndicatorPalette.size]
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clickable { if (ind.params.isNotEmpty()) editing = ind }
                                    .padding(vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Box(Modifier.size(10.dp).clip(RoundedCornerShape(999.dp)).background(dotCol))
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(ind.label, style = MaterialTheme.typography.titleSmall, color = c.ink)
                                    Text(
                                        text = if (ind.overlay) "Price overlay · tap to edit" else "Lower pane · tap to edit",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = c.ink3,
                                    )
                                }
                                IconButton(onClick = { onToggleHidden(ind.id) }) {
                                    Icon(
                                        imageVector = if (ind.hidden) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                                        contentDescription = if (ind.hidden) "Show" else "Hide",
                                        tint = c.ink2,
                                    )
                                }
                                IconButton(onClick = { onRemove(ind.id) }) {
                                    Icon(Icons.Outlined.DeleteOutline, contentDescription = "Remove", tint = c.down)
                                }
                            }
                            HorizontalDivider(color = c.line2)
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChartStyleSheet(
    style: ChartStyle,
    display: ChartDisplayOptions,
    onSelectStyle: (ChartStyle) -> Unit,
    onUpdateDisplay: (ChartDisplayOptions) -> Unit,
    onDismiss: () -> Unit,
) {
    val c = TradingTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = c.surface) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Chart style & display", style = MaterialTheme.typography.titleLarge, color = c.ink)
            ChartStyle.entries.chunked(3).forEach { row ->
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    row.forEach { st ->
                        val active = st == style
                        Surface(
                            onClick = { onSelectStyle(st) },
                            shape = RoundedCornerShape(10.dp),
                            color = if (active) c.accentSoft else c.surface2,
                            border = BorderStroke(1.dp, if (active) c.accent else c.line),
                            modifier = Modifier.weight(1f).height(48.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(
                                    text = st.label,
                                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium),
                                    color = if (active) c.accent else c.ink,
                                )
                            }
                        }
                    }
                }
            }
            HorizontalDivider(color = c.line2)
            DisplayToggleRow("Grid lines", display.showGrid) { onUpdateDisplay(display.copy(showGrid = it)) }
            DisplayToggleRow("Volume histogram", display.showVolume) { onUpdateDisplay(display.copy(showVolume = it)) }
            DisplayToggleRow("Last price line", display.showLastPriceLine) { onUpdateDisplay(display.copy(showLastPriceLine = it)) }
            Spacer(Modifier.height(4.dp))
        }
    }
}

@Composable
private fun DisplayToggleRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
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
