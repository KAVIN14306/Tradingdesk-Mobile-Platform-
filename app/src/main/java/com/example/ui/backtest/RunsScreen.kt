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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.CreateNewFolder
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.api.BacktestRunBriefDto
import com.example.data.repository.SavedStrategyItem
import com.example.ui.components.BannerTone
import com.example.ui.components.EmptyPlaceholder
import com.example.ui.components.StatusBanner
import com.example.ui.theme.TabularNumberStyle
import com.example.ui.theme.TradingTheme

private sealed class EditTarget {
    data class Run(val item: BacktestRunBriefDto) : EditTarget()
    data class Strategy(val item: SavedStrategyItem) : EditTarget()
}

private sealed class DeleteTarget {
    data class Run(val item: BacktestRunBriefDto) : DeleteTarget()
    data class Strategy(val item: SavedStrategyItem) : DeleteTarget()
}

@Composable
fun RunsScreen(
    serverBaseUrl: String,
    viewModel: RunsViewModel,
    onOpenResult: (String) -> Unit,
    onOpenStrategyInBuilder: (String, StrategyDef) -> Unit,
    onNewBacktest: () -> Unit,
    onOpenPortfolio: () -> Unit,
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

    var editTarget by remember { mutableStateOf<EditTarget?>(null) }
    var editName by remember { mutableStateOf("") }
    var editFolder by remember { mutableStateOf("Default") }
    var deleteTarget by remember { mutableStateOf<DeleteTarget?>(null) }
    var showNewFolder by remember { mutableStateOf(false) }
    var newFolderName by remember { mutableStateOf("") }

    val folderChips = remember(state.folders) { listOf("All") + state.folders }
    val filteredRuns = remember(state.runs, state.selectedFolder, state.query) {
        state.runs.filter { r ->
            (state.selectedFolder == "All" || r.folder == state.selectedFolder) &&
                (state.query.isBlank() || r.name.contains(state.query, true) || r.underlying.contains(state.query, true))
        }
    }
    val filteredStrats = remember(state.strategies, state.selectedFolder, state.query) {
        state.strategies.filter { s ->
            (state.selectedFolder == "All" || s.folder == state.selectedFolder) &&
                (state.query.isBlank() || s.name.contains(state.query, true) || s.def.underlying.contains(state.query, true))
        }
    }

    Column(modifier = modifier.fillMaxSize().background(c.bg)) {
        // Header
        Surface(color = c.surface, modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Saved Runs", style = MaterialTheme.typography.titleLarge, color = c.ink)
                        Text("Backtest reports & reusable strategies", style = MaterialTheme.typography.bodySmall, color = c.ink3)
                    }
                    IconButton(onClick = onOpenPortfolio, modifier = Modifier.testTag("runs_portfolio_button")) {
                        Icon(Icons.Outlined.Layers, contentDescription = "Combine in portfolio", tint = c.accent)
                    }
                    IconButton(onClick = onNewBacktest, modifier = Modifier.testTag("runs_new_backtest_button")) {
                        Icon(Icons.Outlined.Add, contentDescription = "New backtest", tint = c.ink)
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = state.tab == 0,
                        onClick = { viewModel.setTab(0) },
                        label = { Text("Backtests (${state.runs.size})") },
                    )
                    FilterChip(
                        selected = state.tab == 1,
                        onClick = { viewModel.setTab(1) },
                        label = { Text("Strategies (${state.strategies.size})") },
                    )
                }
                OutlinedTextField(
                    value = state.query,
                    onValueChange = viewModel::setQuery,
                    placeholder = { Text("Search by name or underlying") },
                    leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null, modifier = Modifier.size(18.dp)) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth().testTag("runs_search_input"),
                )
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    folderChips.forEach { f ->
                        FilterChip(
                            selected = state.selectedFolder == f,
                            onClick = { viewModel.selectFolder(f) },
                            leadingIcon = { Icon(Icons.Outlined.Folder, contentDescription = null, modifier = Modifier.size(15.dp)) },
                            label = { Text(f) },
                        )
                    }
                    IconButton(onClick = { newFolderName = ""; showNewFolder = true }) {
                        Icon(Icons.Outlined.CreateNewFolder, contentDescription = "New folder", tint = c.accent)
                    }
                }
            }
        }
        HorizontalDivider(color = c.line)

        if (!state.error.isNullOrBlank()) {
            Box(modifier = Modifier.padding(14.dp)) {
                StatusBanner(text = state.error!!, tone = BannerTone.ERROR, actionLabel = "Retry", onAction = viewModel::refresh)
            }
        }

        when {
            state.isLoading && state.runs.isEmpty() && state.strategies.isEmpty() -> {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = c.accent, strokeWidth = 2.5.dp)
                }
            }
            state.tab == 0 -> {
                if (filteredRuns.isEmpty()) {
                    Box(Modifier.fillMaxSize().padding(16.dp), contentAlignment = Alignment.Center) {
                        EmptyPlaceholder(
                            icon = Icons.Outlined.History,
                            title = "No backtests saved",
                            subtitle = "Run a strategy in the Backtest Builder to inspect its full report here.",
                            actionLabel = "New backtest",
                            onAction = onNewBacktest,
                            actionTestTag = "runs_empty_new_button",
                        )
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize().padding(horizontal = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        item { Spacer(Modifier.height(4.dp)) }
                        items(filteredRuns, key = { it.id }) { run ->
                            RunCard(
                                run = run,
                                onOpen = { onOpenResult(run.id) },
                                onEdit = {
                                    editName = run.name
                                    editFolder = run.folder
                                    editTarget = EditTarget.Run(run)
                                },
                                onDelete = { deleteTarget = DeleteTarget.Run(run) },
                            )
                        }
                        item { Spacer(Modifier.height(14.dp)) }
                    }
                }
            }
            else -> {
                if (filteredStrats.isEmpty()) {
                    Box(Modifier.fillMaxSize().padding(16.dp), contentAlignment = Alignment.Center) {
                        EmptyPlaceholder(
                            icon = Icons.Outlined.Folder,
                            title = "No saved strategies",
                            subtitle = "Use Save strategy inside the Backtest Builder to keep reusable templates.",
                            actionLabel = "Open builder",
                            onAction = onNewBacktest,
                        )
                    }
                } else {
                    LazyColumn(
                        modifier = Modifier.fillMaxSize().padding(horizontal = 14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        item { Spacer(Modifier.height(4.dp)) }
                        items(filteredStrats, key = { it.id }) { s ->
                            StrategyCard(
                                item = s,
                                onOpenInBuilder = { onOpenStrategyInBuilder(s.name, s.def) },
                                onEdit = {
                                    editName = s.name
                                    editFolder = s.folder
                                    editTarget = EditTarget.Strategy(s)
                                },
                                onDelete = { deleteTarget = DeleteTarget.Strategy(s) },
                            )
                        }
                        item { Spacer(Modifier.height(14.dp)) }
                    }
                }
            }
        }
    }

    editTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { editTarget = null },
            title = { Text("Rename or move") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = editName,
                        onValueChange = { editName = it },
                        label = { Text("Name") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    LabeledDropdown(
                        label = "Folder",
                        value = editFolder,
                        options = state.folders.map { it to it },
                        onSelect = { editFolder = it },
                    )
                }
            },
            confirmButton = {
                Button(onClick = {
                    when (target) {
                        is EditTarget.Run -> viewModel.renameMoveRun(target.item.id, editName, editFolder)
                        is EditTarget.Strategy -> viewModel.renameMoveStrategy(target.item, editName, editFolder)
                    }
                    editTarget = null
                }) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { editTarget = null }) { Text("Cancel") } },
        )
    }

    deleteTarget?.let { target ->
        val label = when (target) {
            is DeleteTarget.Run -> target.item.name
            is DeleteTarget.Strategy -> target.item.name
        }
        AlertDialog(
            onDismissRequest = { deleteTarget = null },
            title = { Text("Delete item?") },
            text = { Text("Delete \"$label\"? This cannot be undone.") },
            confirmButton = {
                Button(onClick = {
                    when (target) {
                        is DeleteTarget.Run -> viewModel.deleteRun(target.item.id)
                        is DeleteTarget.Strategy -> viewModel.deleteStrategy(target.item.id)
                    }
                    deleteTarget = null
                }) { Text("Delete") }
            },
            dismissButton = { TextButton(onClick = { deleteTarget = null }) { Text("Cancel") } },
        )
    }

    if (showNewFolder) {
        AlertDialog(
            onDismissRequest = { showNewFolder = false },
            title = { Text("New folder") },
            text = {
                OutlinedTextField(
                    value = newFolderName,
                    onValueChange = { newFolderName = it },
                    label = { Text("Folder name") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                Button(onClick = {
                    viewModel.createFolder(newFolderName)
                    showNewFolder = false
                }) { Text("Create") }
            },
            dismissButton = { TextButton(onClick = { showNewFolder = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun RunCard(
    run: BacktestRunBriefDto,
    onOpen: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
) {
    val c = TradingTheme.colors
    Surface(
        modifier = Modifier.fillMaxWidth().clickable { onOpen() },
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(run.name, style = MaterialTheme.typography.titleSmall, color = c.ink)
                    Text(
                        text = "${run.folder} · ${run.underlying} ${intervalLabel(run.interval)} · ${run.from} to ${run.to}",
                        style = MaterialTheme.typography.labelSmall,
                        color = c.ink3,
                    )
                }
                IconButton(onClick = onEdit) {
                    Icon(Icons.Outlined.Edit, contentDescription = "Rename or move", tint = c.ink2, modifier = Modifier.size(18.dp))
                }
                IconButton(onClick = onDelete) {
                    Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete run", tint = c.down, modifier = Modifier.size(18.dp))
                }
            }
            HorizontalDivider(color = c.line2)
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Column {
                    Text("Net P&L", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                    Text(
                        text = Formatters.rupees(run.net, 0, signed = true),
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold).merge(TabularNumberStyle),
                        color = if (run.net >= 0) c.up else c.down,
                    )
                }
                Column {
                    Text("Trades", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                    Text("${run.trades}", style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle), color = c.ink)
                }
                Column {
                    Text("Win %", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                    Text("${Formatters.number(run.winRate, 1)}%", style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle), color = c.ink)
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text("Max DD", style = MaterialTheme.typography.labelSmall, color = c.ink3)
                    Text(Formatters.rupees(-run.maxDrawdown, 0), style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle), color = c.down)
                }
            }
        }
    }
}

@Composable
private fun StrategyCard(
    item: SavedStrategyItem,
    onOpenInBuilder: () -> Unit,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
) {
    val c = TradingTheme.colors
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(item.name, style = MaterialTheme.typography.titleSmall, color = c.ink)
                    Text(
                        text = "${item.folder} · ${item.def.underlying} · ${item.def.cases.size} case(s)",
                        style = MaterialTheme.typography.labelSmall,
                        color = c.ink3,
                    )
                }
                IconButton(onClick = onEdit) {
                    Icon(Icons.Outlined.Edit, contentDescription = "Rename or move", tint = c.ink2, modifier = Modifier.size(18.dp))
                }
                IconButton(onClick = onDelete) {
                    Icon(Icons.Outlined.DeleteOutline, contentDescription = "Delete strategy", tint = c.down, modifier = Modifier.size(18.dp))
                }
            }
            OutlinedButton(onClick = onOpenInBuilder, modifier = Modifier.fillMaxWidth().height(48.dp)) {
                Icon(Icons.Outlined.PlayArrow, contentDescription = null, modifier = Modifier.size(18.dp))
                Text(" Open in backtest builder")
            }
        }
    }
}
