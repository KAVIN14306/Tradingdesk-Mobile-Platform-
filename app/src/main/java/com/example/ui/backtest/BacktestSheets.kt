package com.example.ui.backtest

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
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.data.api.IndicatorSpecDto
import com.example.data.repository.SavedStrategyItem
import com.example.ui.charts.defaultParamsFor
import com.example.ui.components.BannerTone
import com.example.ui.components.StatusBanner
import com.example.ui.theme.TradingTheme
import java.util.UUID

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LabeledDropdown(
    label: String,
    value: String,
    options: List<Pair<String, String>>,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    var expanded by remember { mutableStateOf(false) }
    val selectedLabel = options.firstOrNull { it.first == value }?.second ?: value

    ExposedDropdownMenuBox(
        expanded = expanded,
        onExpandedChange = { expanded = it },
        modifier = modifier,
    ) {
        OutlinedTextField(
            value = selectedLabel,
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
            singleLine = true,
            modifier = Modifier
                .fillMaxWidth()
                .menuAnchor(MenuAnchorType.PrimaryNotEditable),
        )
        ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            options.forEach { (k, lbl) ->
                DropdownMenuItem(
                    text = { Text(lbl) },
                    onClick = {
                        onSelect(k)
                        expanded = false
                    },
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BacktestIndicatorSheet(
    catalog: List<IndicatorSpecDto>,
    existing: BacktestIndicator?,
    baseInterval: Int,
    onSave: (BacktestIndicator) -> Unit,
    onDismiss: () -> Unit,
) {
    val c = TradingTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var query by remember { mutableStateOf("") }
    var pickedSpec by remember(existing) {
        mutableStateOf(existing?.let { ex -> catalog.firstOrNull { it.type == ex.type } })
    }
    var params by remember(existing) { mutableStateOf(existing?.params ?: emptyMap()) }
    var interval by remember(existing, baseInterval) { mutableStateOf(existing?.interval ?: baseInterval) }
    var customName by remember(existing) { mutableStateOf(existing?.name.orEmpty()) }

    val filtered = remember(catalog, query) {
        catalog.filter {
            query.isBlank() || it.label.contains(query, true) || it.type.contains(query, true) || it.group.contains(query, true)
        }
    }

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = c.surface) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(if (existing != null) "Edit indicator" else "Add indicator", style = MaterialTheme.typography.titleLarge, color = c.ink)

            if (pickedSpec == null) {
                OutlinedTextField(
                    value = query,
                    onValueChange = { query = it },
                    placeholder = { Text("Search RSI, EMA, MACD, Supertrend…") },
                    leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                LazyColumn(modifier = Modifier.fillMaxWidth().heightIn(max = 360.dp)) {
                    items(filtered, key = { it.type }) { spec ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    pickedSpec = spec
                                    params = defaultParamsFor(spec)
                                    val pTag = params["period"]?.let { " ($it)" }.orEmpty()
                                    customName = "${spec.label}$pTag"
                                }
                                .padding(vertical = 12.dp, horizontal = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(spec.label, style = MaterialTheme.typography.titleSmall, color = c.ink)
                                Text(spec.group, style = MaterialTheme.typography.labelSmall, color = c.ink3)
                            }
                            Icon(Icons.Outlined.Add, contentDescription = "Pick", tint = c.accent)
                        }
                        HorizontalDivider(color = c.line2)
                    }
                }
            } else {
                val spec = pickedSpec!!
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    OutlinedTextField(
                        value = customName,
                        onValueChange = { customName = it },
                        label = { Text("Display name") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    LabeledDropdown(
                        label = "Candle interval",
                        value = interval.toString(),
                        options = BacktestIntervals.map { it.toString() to intervalLabel(it) },
                        onSelect = { it.toIntOrNull()?.let { m -> interval = m } },
                    )
                    params.forEach { (k, v) ->
                        val pSpec = spec.params.firstOrNull { it.key == k }
                        OutlinedTextField(
                            value = v,
                            onValueChange = { nv -> params = params.toMutableMap().apply { put(k, nv) } },
                            label = { Text(pSpec?.label ?: k) },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(
                                keyboardType = when (pSpec?.type) {
                                    "int" -> KeyboardType.Number
                                    "float" -> KeyboardType.Decimal
                                    else -> KeyboardType.Text
                                },
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = { if (existing == null) pickedSpec = null else onDismiss() },
                            modifier = Modifier.weight(1f).height(48.dp),
                        ) { Text(if (existing == null) "Back" else "Cancel") }
                        Button(
                            onClick = {
                                val id = existing?.id ?: "${spec.type}_${UUID.randomUUID().toString().take(4)}"
                                onSave(
                                    BacktestIndicator(
                                        id = id,
                                        type = spec.type,
                                        name = customName.ifBlank { spec.label },
                                        interval = interval,
                                        params = params,
                                    ),
                                )
                            },
                            modifier = Modifier.weight(1f).height(48.dp),
                        ) { Text("Save") }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RuleBuilderSheet(
    title: String,
    initial: RuleNode.Group,
    inds: List<BacktestIndicator>,
    catalog: List<IndicatorSpecDto>,
    onSave: (RuleNode.Group) -> Unit,
    onDismiss: () -> Unit,
) {
    val c = TradingTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var draft by remember(initial) { mutableStateOf(initial) }

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = c.surface) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(title, style = MaterialTheme.typography.titleLarge, color = c.ink)
            Text(
                text = "Leave empty to enter at the start of the window or exit at the end.",
                style = MaterialTheme.typography.bodySmall,
                color = c.ink3,
            )
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 430.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                RuleGroupEditor(
                    group = draft,
                    depth = 0,
                    inds = inds,
                    catalog = catalog,
                    onChange = { draft = it },
                    onRemove = null,
                )
            }
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = onDismiss, modifier = Modifier.weight(1f).height(48.dp)) { Text("Cancel") }
                Button(onClick = { onSave(draft) }, modifier = Modifier.weight(1f).height(48.dp)) { Text("Save rules") }
            }
        }
    }
}

@Composable
private fun RuleGroupEditor(
    group: RuleNode.Group,
    depth: Int,
    inds: List<BacktestIndicator>,
    catalog: List<IndicatorSpecDto>,
    onChange: (RuleNode.Group) -> Unit,
    onRemove: (() -> Unit)?,
) {
    val c = TradingTheme.colors
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = if (depth == 0) c.surface else c.surface2,
        border = BorderStroke(1.dp, if (depth == 0) c.line else c.accent.copy(alpha = 0.35f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("AND" to "All (AND)", "OR" to "Any (OR)").forEach { (k, lbl) ->
                        FilterChip(
                            selected = group.logic == k,
                            onClick = { onChange(group.copy(logic = k)) },
                            label = { Text(lbl) },
                        )
                    }
                }
                if (onRemove != null) {
                    IconButton(onClick = onRemove) {
                        Icon(Icons.Outlined.DeleteOutline, contentDescription = "Remove group", tint = c.down)
                    }
                }
            }

            group.conditions.forEachIndexed { idx, node ->
                when (node) {
                    is RuleNode.Group -> RuleGroupEditor(
                        group = node,
                        depth = depth + 1,
                        inds = inds,
                        catalog = catalog,
                        onChange = { next ->
                            onChange(group.copy(conditions = group.conditions.toMutableList().apply { set(idx, next) }))
                        },
                        onRemove = {
                            onChange(group.copy(conditions = group.conditions.filterIndexed { i, _ -> i != idx }))
                        },
                    )
                    is RuleNode.Condition -> ConditionEditor(
                        cond = node,
                        inds = inds,
                        catalog = catalog,
                        onChange = { next ->
                            onChange(group.copy(conditions = group.conditions.toMutableList().apply { set(idx, next) }))
                        },
                        onRemove = {
                            onChange(group.copy(conditions = group.conditions.filterIndexed { i, _ -> i != idx }))
                        },
                    )
                }
            }

            if (group.conditions.isEmpty()) {
                Text("No conditions yet.", style = MaterialTheme.typography.bodySmall, color = c.ink3)
            }

            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedButton(
                    onClick = {
                        val defaultLeft = if (inds.isNotEmpty()) {
                            Operand(type = "indicator", id = inds.first().id, output = "value")
                        } else Operand(type = "price", field = "close")
                        onChange(group.copy(conditions = group.conditions + RuleNode.Condition(left = defaultLeft)))
                    },
                    modifier = Modifier.height(48.dp),
                ) {
                    Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Text(" Condition")
                }
                if (depth == 0) {
                    OutlinedButton(
                        onClick = {
                            val sub = RuleNode.Group(logic = "OR", conditions = listOf(RuleNode.Condition()))
                            onChange(group.copy(conditions = group.conditions + sub))
                        },
                        modifier = Modifier.height(48.dp),
                    ) {
                        Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                        Text(" Group")
                    }
                }
            }
        }
    }
}

@Composable
private fun ConditionEditor(
    cond: RuleNode.Condition,
    inds: List<BacktestIndicator>,
    catalog: List<IndicatorSpecDto>,
    onChange: (RuleNode.Condition) -> Unit,
    onRemove: () -> Unit,
) {
    val c = TradingTheme.colors
    Surface(
        shape = RoundedCornerShape(8.dp),
        color = c.surface2,
        border = BorderStroke(1.dp, c.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Condition", style = MaterialTheme.typography.labelMedium, color = c.ink2)
                IconButton(onClick = onRemove) {
                    Icon(Icons.Outlined.Close, contentDescription = "Remove condition", tint = c.ink3, modifier = Modifier.size(18.dp))
                }
            }
            OperandEditor(label = "Left", op = cond.left, inds = inds, catalog = catalog) {
                onChange(cond.copy(left = it))
            }
            LabeledDropdown(
                label = "Operator",
                value = cond.op,
                options = RuleOps.entries.map { it.key to it.value },
                onSelect = { onChange(cond.copy(op = it)) },
            )
            OperandEditor(label = "Right", op = cond.right, inds = inds, catalog = catalog) {
                onChange(cond.copy(right = it))
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth().clickable {
                    onChange(cond.copy(trend = if (cond.trend == null) MomentumTrend() else null))
                },
            ) {
                Checkbox(
                    checked = cond.trend != null,
                    onCheckedChange = { checked -> onChange(cond.copy(trend = if (checked) MomentumTrend() else null)) },
                )
                Text("Momentum check (rising/falling streak)", style = MaterialTheme.typography.bodySmall, color = c.ink)
            }
            cond.trend?.let { tr ->
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    LabeledDropdown(
                        label = "Direction",
                        value = tr.dir,
                        options = listOf("UP" to "Rising", "DOWN" to "Falling"),
                        onSelect = { onChange(cond.copy(trend = tr.copy(dir = it))) },
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = tr.bars.toString(),
                        onValueChange = { v -> onChange(cond.copy(trend = tr.copy(bars = v.toIntOrNull()?.coerceIn(1, 50) ?: 1))) },
                        label = { Text("Bars") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(0.6f),
                    )
                }
            }
        }
    }
}

@Composable
private fun OperandEditor(
    label: String,
    op: Operand,
    inds: List<BacktestIndicator>,
    catalog: List<IndicatorSpecDto>,
    onChange: (Operand) -> Unit,
) {
    val allowedTypes = remember(inds) { OperandTypes.filter { it.first != "indicator" || inds.isNotEmpty() } }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        LabeledDropdown(
            label = "$label type",
            value = op.type,
            options = allowedTypes,
            onSelect = { t ->
                onChange(
                    when (t) {
                        "indicator" -> Operand(type = t, id = inds.firstOrNull()?.id, output = "value")
                        "price" -> Operand(type = t, field = "close")
                        "number" -> Operand(type = t, value = "0")
                        "time" -> Operand(type = t, value = "09:30")
                        "dateval" -> Operand(type = t, value = todayIstIso())
                        "dte" -> Operand(type = t, expiry = "WEEK")
                        else -> Operand(type = t)
                    },
                )
            },
        )
        when (op.type) {
            "indicator" -> {
                val ind = inds.firstOrNull { it.id == op.id }
                val outputs = catalog.firstOrNull { it.type == ind?.type }?.outputs?.takeIf { it.isNotEmpty() } ?: listOf("value")
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    LabeledDropdown(
                        label = "Indicator",
                        value = op.id.orEmpty(),
                        options = inds.map { it.id to it.name },
                        onSelect = { id ->
                            val picked = inds.firstOrNull { it.id == id }
                            val outs = catalog.firstOrNull { it.type == picked?.type }?.outputs?.takeIf { it.isNotEmpty() } ?: listOf("value")
                            onChange(op.copy(id = id, output = if (op.output in outs) op.output else outs.first()))
                        },
                        modifier = Modifier.weight(1f),
                    )
                    if (outputs.size > 1) {
                        LabeledDropdown(
                            label = "Output",
                            value = op.output,
                            options = outputs.map { it to it },
                            onSelect = { onChange(op.copy(output = it)) },
                            modifier = Modifier.weight(0.8f),
                        )
                    }
                }
            }
            "price" -> LabeledDropdown(
                label = "Field",
                value = op.field,
                options = PriceFields.map { it to it },
                onSelect = { onChange(op.copy(field = it)) },
            )
            "number" -> OutlinedTextField(
                value = op.value,
                onValueChange = { onChange(op.copy(value = it)) },
                label = { Text("Value") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.fillMaxWidth(),
            )
            "time" -> OutlinedTextField(
                value = op.value,
                onValueChange = { onChange(op.copy(value = it)) },
                label = { Text("Time (HH:mm)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            "dateval" -> OutlinedTextField(
                value = op.value,
                onValueChange = { onChange(op.copy(value = it)) },
                label = { Text("Date (YYYY-MM-DD)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            "dte" -> LabeledDropdown(
                label = "Expiry",
                value = op.expiry,
                options = listOf("WEEK" to "Weekly", "MONTH" to "Monthly"),
                onSelect = { onChange(op.copy(expiry = it)) },
            )
        }
        if (op.type in setOf("indicator", "price", "equity", "future", "oi", "volume")) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                OutlinedTextField(
                    value = op.ago.toString(),
                    onValueChange = { onChange(op.copy(ago = it.toIntOrNull()?.coerceIn(0, 50) ?: 0)) },
                    label = { Text("Bars ago") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = if (op.mult == 1.0) "1" else op.mult.toString(),
                    onValueChange = { onChange(op.copy(mult = it.toDoubleOrNull() ?: 1.0)) },
                    label = { Text("Mult") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = if (op.add == 0.0) "0" else op.add.toString(),
                    onValueChange = { onChange(op.copy(add = it.toDoubleOrNull() ?: 0.0)) },
                    label = { Text("Add") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LegTemplateSheet(
    onPick: (LegTemplate) -> Unit,
    onDismiss: () -> Unit,
) {
    val c = TradingTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = c.surface) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("Leg templates", style = MaterialTheme.typography.titleLarge, color = c.ink)
            Text("Replaces legs in the active case.", style = MaterialTheme.typography.bodySmall, color = c.ink3)
            Column(
                modifier = Modifier.heightIn(max = 380.dp).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                BacktestLegTemplates.chunked(2).forEach { pair ->
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        pair.forEach { tpl ->
                            Surface(
                                onClick = { onPick(tpl) },
                                shape = RoundedCornerShape(10.dp),
                                color = c.surface2,
                                border = BorderStroke(1.dp, c.line),
                                modifier = Modifier.weight(1f),
                            ) {
                                Column(modifier = Modifier.padding(12.dp)) {
                                    Text(tpl.name, style = MaterialTheme.typography.titleSmall, color = c.ink)
                                    Text(tpl.note, style = MaterialTheme.typography.bodySmall, color = c.ink3)
                                }
                            }
                        }
                        if (pair.size == 1) Spacer(Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PricingIvSheet(
    iv: IvSettings,
    onChange: (IvSettings) -> Unit,
    onDismiss: () -> Unit,
) {
    val c = TradingTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = c.surface) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Option pricing & volatility", style = MaterialTheme.typography.titleLarge, color = c.ink)
            StatusBanner(
                text = "Expired option premiums are modeled with Black-Scholes from underlying candles using the volatility mode below.",
                tone = BannerTone.INFO,
            )
            LabeledDropdown(
                label = "Volatility source",
                value = iv.mode,
                options = listOf("VIX" to "India VIX history (recommended)", "REALIZED" to "Realized volatility", "FIXED" to "Fixed IV %"),
                onSelect = { onChange(iv.copy(mode = it)) },
            )
            if (iv.mode == "FIXED") {
                OutlinedTextField(
                    value = iv.value.toString(),
                    onValueChange = { it.toDoubleOrNull()?.let { v -> onChange(iv.copy(value = v.coerceIn(3.0, 150.0))) } },
                    label = { Text("Implied volatility (%)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            OutlinedTextField(
                value = iv.skew.toString(),
                onValueChange = { it.toDoubleOrNull()?.let { s -> onChange(iv.copy(skew = s.coerceIn(0.0, 3.0))) } },
                label = { Text("Volatility skew (0 - 3)") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.fillMaxWidth(),
            )
            Button(onClick = onDismiss, modifier = Modifier.fillMaxWidth().height(48.dp)) { Text("Done") }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SavedStrategiesPickerSheet(
    strategies: List<SavedStrategyItem>,
    onPick: (SavedStrategyItem) -> Unit,
    onDismiss: () -> Unit,
) {
    val c = TradingTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState, containerColor = c.surface) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("Saved strategies", style = MaterialTheme.typography.titleLarge, color = c.ink)
            if (strategies.isEmpty()) {
                Text("No saved strategies yet. Use Save strategy on the builder form.", style = MaterialTheme.typography.bodyMedium, color = c.ink3)
            } else {
                LazyColumn(modifier = Modifier.fillMaxWidth().heightIn(max = 360.dp)) {
                    items(strategies, key = { it.id }) { s ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    onPick(s)
                                    onDismiss()
                                }
                                .padding(vertical = 12.dp, horizontal = 4.dp),
                        ) {
                            Text(s.name, style = MaterialTheme.typography.titleSmall, color = c.ink)
                            Text(
                                text = "${s.def.underlying} · ${s.def.cases.size} case(s) · ${s.folder}",
                                style = MaterialTheme.typography.labelSmall,
                                color = c.ink3,
                            )
                        }
                        HorizontalDivider(color = c.line2)
                    }
                }
            }
        }
    }
}
