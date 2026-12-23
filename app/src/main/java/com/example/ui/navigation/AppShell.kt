package com.example.ui.navigation

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.Logout
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.example.R
import com.example.data.api.UserDto
import com.example.data.repository.AutomationRepository
import com.example.data.repository.BacktestRepository
import com.example.data.repository.MarketRepository
import com.example.data.repository.OptionsRepository
import com.example.data.repository.TradingRepository
import com.example.ui.algo.AlgoDetailScreen
import com.example.ui.algo.AlgoListScreen
import com.example.ui.algo.AlgoViewModel
import com.example.ui.backtest.BacktestScreen
import com.example.ui.backtest.BacktestViewModel
import com.example.ui.backtest.ResultsScreen
import com.example.ui.backtest.RunsScreen
import com.example.ui.backtest.RunsViewModel
import com.example.ui.charts.ChartViewModel
import com.example.ui.charts.ChartsScreen
import com.example.ui.codespace.CodespaceScreen
import com.example.ui.codespace.CodespaceViewModel
import com.example.ui.forward.ForwardDetailScreen
import com.example.ui.forward.ForwardListScreen
import com.example.ui.forward.ForwardViewModel
import com.example.ui.components.RealModeBanner
import com.example.ui.components.TickerTape
import com.example.ui.components.TradingDeskLogo
import com.example.ui.markets.MarketsScreen
import com.example.ui.markets.MarketsViewModel
import com.example.ui.options.BuilderScreen
import com.example.ui.options.BuilderViewModel
import com.example.ui.options.ChainScreen
import com.example.ui.options.ChainViewModel
import com.example.ui.paper.PaperScreen
import com.example.ui.paper.PaperViewModel
import com.example.ui.portfolio.PortfolioScreen
import com.example.ui.portfolio.PortfolioViewModel
import com.example.ui.screens.HomeScreen
import com.example.ui.settings.SettingsScreen
import com.example.ui.settings.SettingsViewModel
import com.example.ui.theme.AccentPreset
import com.example.ui.theme.ThemeMode
import com.example.ui.theme.TradingTheme
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppShell(
    user: UserDto,
    serverBaseUrl: String,
    shellState: ShellUiState,
    marketRepository: MarketRepository,
    tradingRepository: TradingRepository,
    optionsRepository: OptionsRepository,
    backtestRepository: BacktestRepository,
    automationRepository: AutomationRepository,
    marketsViewModel: MarketsViewModel,
    paperViewModel: PaperViewModel,
    chainViewModel: ChainViewModel,
    builderViewModel: BuilderViewModel,
    chartViewModel: ChartViewModel,
    backtestViewModel: BacktestViewModel,
    runsViewModel: RunsViewModel,
    portfolioViewModel: PortfolioViewModel,
    codespaceViewModel: CodespaceViewModel,
    forwardViewModel: ForwardViewModel,
    algoViewModel: AlgoViewModel,
    settingsViewModel: SettingsViewModel,
    themeMode: ThemeMode,
    accentPreset: AccentPreset,
    isDark: Boolean,
    onToggleTheme: () -> Unit,
    onSelectThemeMode: (ThemeMode) -> Unit,
    onSelectAccent: (AccentPreset) -> Unit,
    onRefresh: () -> Unit,
    onRefreshTradeState: () -> Unit,
    onRequestRealMode: () -> Unit,
    onSwitchToPaper: () -> Unit,
    onEditServerUrl: () -> Unit,
    onLogout: () -> Unit,
) {
    val c = TradingTheme.colors
    val navController = rememberNavController()
    val backStack by navController.currentBackStackEntryAsState()
    val currentRoute = TradingRoute.fromRoute(backStack?.destination?.route)
    var showMoreSheet by remember { mutableStateOf(false) }
    val snackbarHostState = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()

    val showMessage: (String) -> Unit = { msg ->
        scope.launch { snackbarHostState.showSnackbar(msg) }
        onRefreshTradeState()
    }

    fun navigateTo(dest: TradingRoute) {
        navController.navigate(dest.route) {
            popUpTo(navController.graph.findStartDestination().id) { saveState = true }
            launchSingleTop = true
            restoreState = true
        }
    }

    fun openChart(instId: String, symbol: String) {
        chartViewModel.openInstrument(instId, symbol)
        navigateTo(TradingRoute.CHARTS)
    }

    BoxWithConstraints(modifier = Modifier.fillMaxSize().background(c.bg)) {
        val isExpanded = maxWidth >= 840.dp

        if (isExpanded) {
            // Tablet / wide layout: graphite NavigationRail on left
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .windowInsetsPadding(WindowInsets.safeDrawing),
            ) {
                TradingDeskRail(
                    current = currentRoute,
                    isDark = isDark,
                    onSelect = ::navigateTo,
                    onToggleTheme = onToggleTheme,
                )
                Column(modifier = Modifier.weight(1f).fillMaxHeight()) {
                    TickerTape(
                        overview = shellState.overview,
                        liveQuotes = shellState.liveQuotes,
                        marketStatus = shellState.marketStatus,
                        tradeMode = shellState.tradeMode,
                        onRefresh = onRefresh,
                        onItemClick = { item ->
                            val id = item.id
                            if (!id.isNullOrBlank()) openChart(id, item.name)
                            else navigateTo(TradingRoute.CHARTS)
                        },
                    )
                    if (shellState.tradeMode?.isReal == true) {
                        RealModeBanner(
                            brokerName = shellState.tradeMode.execBrokerName,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                        )
                    }
                    Box(modifier = Modifier.weight(1f)) {
                        TradingNavHost(
                            navController = navController,
                            user = user,
                            serverBaseUrl = serverBaseUrl,
                            shellState = shellState,
                            marketRepository = marketRepository,
                            tradingRepository = tradingRepository,
                            optionsRepository = optionsRepository,
                            backtestRepository = backtestRepository,
                            automationRepository = automationRepository,
                            marketsViewModel = marketsViewModel,
                            paperViewModel = paperViewModel,
                            chainViewModel = chainViewModel,
                            builderViewModel = builderViewModel,
                            chartViewModel = chartViewModel,
                            backtestViewModel = backtestViewModel,
                            runsViewModel = runsViewModel,
                            portfolioViewModel = portfolioViewModel,
                            codespaceViewModel = codespaceViewModel,
                            forwardViewModel = forwardViewModel,
                            algoViewModel = algoViewModel,
                            settingsViewModel = settingsViewModel,
                            themeMode = themeMode,
                            accentPreset = accentPreset,
                            onSelectThemeMode = onSelectThemeMode,
                            onSelectAccent = onSelectAccent,
                            onRefresh = onRefresh,
                            onRequestRealMode = onRequestRealMode,
                            onSwitchToPaper = onSwitchToPaper,
                            onShowMessage = showMessage,
                            onEditServerUrl = onEditServerUrl,
                            onLogout = onLogout,
                            onNavigate = ::navigateTo,
                            onOpenChart = ::openChart,
                            modifier = Modifier.fillMaxSize(),
                        )
                        SnackbarHost(
                            hostState = snackbarHostState,
                            modifier = Modifier
                                .align(Alignment.BottomCenter)
                                .padding(16.dp),
                        )
                    }
                }
            }
        } else {
            // Phone layout: Top TickerTape + Content + M3 NavigationBar
            Scaffold(
                containerColor = c.bg,
                snackbarHost = { SnackbarHost(snackbarHostState) },
                contentWindowInsets = WindowInsets(0, 0, 0, 0),
                topBar = {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .background(c.surface)
                            .windowInsetsPadding(WindowInsets.statusBars),
                    ) {
                        TickerTape(
                            overview = shellState.overview,
                            liveQuotes = shellState.liveQuotes,
                            marketStatus = shellState.marketStatus,
                            tradeMode = shellState.tradeMode,
                            onRefresh = onRefresh,
                            onItemClick = { item ->
                                val id = item.id
                                if (!id.isNullOrBlank()) openChart(id, item.name)
                                else navigateTo(TradingRoute.CHARTS)
                            },
                        )
                    }
                },
                bottomBar = {
                    NavigationBar(
                        containerColor = c.surface,
                        tonalElevation = 0.dp,
                        windowInsets = WindowInsets.navigationBars,
                    ) {
                        TradingRoute.bottomTabs.forEach { tab ->
                            val selected = currentRoute == tab
                            NavigationBarItem(
                                selected = selected,
                                onClick = { navigateTo(tab) },
                                icon = {
                                    Icon(
                                        imageVector = if (selected) tab.selectedIcon else tab.unselectedIcon,
                                        contentDescription = tab.label,
                                    )
                                },
                                label = {
                                    Text(
                                        text = tab.label,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                },
                                colors = NavigationBarItemDefaults.colors(
                                    selectedIconColor = c.accent,
                                    selectedTextColor = c.ink,
                                    indicatorColor = c.accentSoft,
                                    unselectedIconColor = c.ink2,
                                    unselectedTextColor = c.ink2,
                                ),
                                modifier = Modifier.testTag("nav_${tab.route}"),
                            )
                        }
                        val moreSelected = currentRoute !in TradingRoute.bottomTabs
                        NavigationBarItem(
                            selected = moreSelected || showMoreSheet,
                            onClick = { showMoreSheet = true },
                            icon = {
                                Icon(
                                    imageVector = Icons.Outlined.MoreHoriz,
                                    contentDescription = stringResource(R.string.cd_more_menu),
                                )
                            },
                            label = { Text(stringResource(R.string.nav_more), maxLines = 1) },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = c.accent,
                                selectedTextColor = c.ink,
                                indicatorColor = c.accentSoft,
                                unselectedIconColor = c.ink2,
                                unselectedTextColor = c.ink2,
                            ),
                            modifier = Modifier.testTag("nav_more"),
                        )
                    }
                },
            ) { innerPadding ->
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(innerPadding),
                ) {
                    if (shellState.tradeMode?.isReal == true) {
                        RealModeBanner(
                            brokerName = shellState.tradeMode.execBrokerName,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                        )
                    }
                    TradingNavHost(
                        navController = navController,
                        user = user,
                        serverBaseUrl = serverBaseUrl,
                        shellState = shellState,
                        marketRepository = marketRepository,
                        tradingRepository = tradingRepository,
                        optionsRepository = optionsRepository,
                        backtestRepository = backtestRepository,
                        automationRepository = automationRepository,
                        marketsViewModel = marketsViewModel,
                        paperViewModel = paperViewModel,
                        chainViewModel = chainViewModel,
                        builderViewModel = builderViewModel,
                        chartViewModel = chartViewModel,
                        backtestViewModel = backtestViewModel,
                        runsViewModel = runsViewModel,
                        portfolioViewModel = portfolioViewModel,
                        codespaceViewModel = codespaceViewModel,
                        forwardViewModel = forwardViewModel,
                        algoViewModel = algoViewModel,
                        settingsViewModel = settingsViewModel,
                        themeMode = themeMode,
                        accentPreset = accentPreset,
                        onSelectThemeMode = onSelectThemeMode,
                        onSelectAccent = onSelectAccent,
                        onRefresh = onRefresh,
                        onRequestRealMode = onRequestRealMode,
                        onSwitchToPaper = onSwitchToPaper,
                        onShowMessage = showMessage,
                        onEditServerUrl = onEditServerUrl,
                        onLogout = onLogout,
                        onNavigate = ::navigateTo,
                        onOpenChart = ::openChart,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }

    if (showMoreSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showMoreSheet = false },
            sheetState = sheetState,
            containerColor = c.surface,
        ) {
            val secondary = TradingRoute.entries.filter { it !in TradingRoute.bottomTabs }
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp)
                    .padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    text = "More Modules",
                    style = MaterialTheme.typography.titleLarge,
                    color = c.ink,
                )
                secondary.chunked(3).forEach { rowItems ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        rowItems.forEach { item ->
                            Surface(
                                onClick = {
                                    showMoreSheet = false
                                    navigateTo(item)
                                },
                                shape = RoundedCornerShape(10.dp),
                                color = if (currentRoute == item) c.accentSoft else c.surface2,
                                border = BorderStroke(1.dp, if (currentRoute == item) c.accent else c.line),
                                modifier = Modifier
                                    .weight(1f)
                                    .testTag("more_${item.route}"),
                            ) {
                                Column(
                                    modifier = Modifier.padding(vertical = 14.dp, horizontal = 6.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Icon(
                                        imageVector = item.selectedIcon,
                                        contentDescription = item.label,
                                        tint = if (currentRoute == item) c.accent else c.ink,
                                        modifier = Modifier.size(22.dp),
                                    )
                                    Text(
                                        text = item.label,
                                        style = MaterialTheme.typography.labelMedium,
                                        color = c.ink,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                        repeat(3 - rowItems.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
                HorizontalDivider(color = c.line2)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(R.string.signed_in_as, user.username),
                        style = MaterialTheme.typography.bodySmall,
                        color = c.ink2,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = onToggleTheme,
                            modifier = Modifier.height(48.dp).testTag("more_theme_button"),
                        ) {
                            Icon(
                                imageVector = if (isDark) Icons.Outlined.LightMode else Icons.Outlined.DarkMode,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                            )
                            Spacer(Modifier.width(6.dp))
                            Text(if (isDark) "Light" else "Dark")
                        }
                        OutlinedButton(
                            onClick = {
                                showMoreSheet = false
                                onLogout()
                            },
                            modifier = Modifier.height(48.dp).testTag("more_sign_out_button"),
                        ) {
                            Icon(Icons.Outlined.Logout, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(stringResource(R.string.sign_out))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun TradingDeskRail(
    current: TradingRoute,
    isDark: Boolean,
    onSelect: (TradingRoute) -> Unit,
    onToggleTheme: () -> Unit,
) {
    val c = TradingTheme.colors
    Column(
        modifier = Modifier
            .width(82.dp)
            .fillMaxHeight()
            .background(c.railBg)
            .padding(vertical = 12.dp, horizontal = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        TradingDeskLogo(size = 38.dp)
        Spacer(Modifier.height(12.dp))
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(4.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            TradingRoute.railItems.forEach { item ->
                val active = current == item
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (active) c.accent.copy(alpha = 0.24f) else Color.Transparent)
                        .clickable { onSelect(item) }
                        .padding(vertical = 10.dp, horizontal = 4.dp)
                        .testTag("rail_${item.route}"),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Icon(
                        imageVector = if (active) item.selectedIcon else item.unselectedIcon,
                        contentDescription = item.label,
                        tint = if (active) Color.White else Color(0xFF98A3B8),
                        modifier = Modifier.size(20.dp),
                    )
                    Text(
                        text = item.label,
                        style = MaterialTheme.typography.labelSmall.copy(
                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                        ),
                        color = if (active) Color.White else Color(0xFF98A3B8),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        Spacer(Modifier.height(6.dp))
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(10.dp))
                .background(if (current == TradingRoute.SETTINGS) c.accent.copy(alpha = 0.24f) else Color.Transparent)
                .clickable { onSelect(TradingRoute.SETTINGS) }
                .padding(vertical = 10.dp)
                .testTag("rail_settings"),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(
                imageVector = TradingRoute.SETTINGS.selectedIcon,
                contentDescription = TradingRoute.SETTINGS.label,
                tint = if (current == TradingRoute.SETTINGS) Color.White else Color(0xFF98A3B8),
                modifier = Modifier.size(20.dp),
            )
            Text(
                text = TradingRoute.SETTINGS.label,
                style = MaterialTheme.typography.labelSmall,
                color = if (current == TradingRoute.SETTINGS) Color.White else Color(0xFF98A3B8),
            )
        }
        IconButton(onClick = onToggleTheme) {
            Icon(
                imageVector = if (isDark) Icons.Outlined.LightMode else Icons.Outlined.DarkMode,
                contentDescription = stringResource(R.string.cd_toggle_theme),
                tint = Color(0xFF98A3B8),
                modifier = Modifier.size(20.dp),
            )
        }
    }
}

@Composable
private fun TradingNavHost(
    navController: androidx.navigation.NavHostController,
    user: UserDto,
    serverBaseUrl: String,
    shellState: ShellUiState,
    marketRepository: MarketRepository,
    tradingRepository: TradingRepository,
    optionsRepository: OptionsRepository,
    backtestRepository: BacktestRepository,
    automationRepository: AutomationRepository,
    marketsViewModel: MarketsViewModel,
    paperViewModel: PaperViewModel,
    chainViewModel: ChainViewModel,
    builderViewModel: BuilderViewModel,
    chartViewModel: ChartViewModel,
    backtestViewModel: BacktestViewModel,
    runsViewModel: RunsViewModel,
    portfolioViewModel: PortfolioViewModel,
    codespaceViewModel: CodespaceViewModel,
    forwardViewModel: ForwardViewModel,
    algoViewModel: AlgoViewModel,
    settingsViewModel: SettingsViewModel,
    themeMode: ThemeMode,
    accentPreset: AccentPreset,
    onSelectThemeMode: (ThemeMode) -> Unit,
    onSelectAccent: (AccentPreset) -> Unit,
    onRefresh: () -> Unit,
    onRequestRealMode: () -> Unit,
    onSwitchToPaper: () -> Unit,
    onShowMessage: (String) -> Unit,
    onEditServerUrl: () -> Unit,
    onLogout: () -> Unit,
    onNavigate: (TradingRoute) -> Unit,
    onOpenChart: (String, String) -> Unit,
    modifier: Modifier = Modifier,
) {
    val scope = rememberCoroutineScope()
    NavHost(
        navController = navController,
        startDestination = TradingRoute.HOME.route,
        modifier = modifier,
    ) {
        composable(TradingRoute.HOME.route) {
            HomeScreen(
                user = user,
                shellState = shellState,
                serverBaseUrl = serverBaseUrl,
                onRefresh = onRefresh,
                onNavigate = onNavigate,
                onOpenChart = onOpenChart,
            )
        }
        composable(TradingRoute.MARKETS.route) {
            MarketsScreen(
                serverBaseUrl = serverBaseUrl,
                marketStatus = shellState.marketStatus,
                tradeMode = shellState.tradeMode,
                marketRepository = marketRepository,
                tradingRepository = tradingRepository,
                viewModel = marketsViewModel,
                onShowMessage = onShowMessage,
            )
        }
        composable(TradingRoute.CHARTS.route) {
            ChartsScreen(
                serverBaseUrl = serverBaseUrl,
                tradeMode = shellState.tradeMode,
                marketRepository = marketRepository,
                tradingRepository = tradingRepository,
                viewModel = chartViewModel,
                onShowMessage = onShowMessage,
            )
        }
        composable(TradingRoute.CHAIN.route) {
            ChainScreen(
                serverBaseUrl = serverBaseUrl,
                tradeMode = shellState.tradeMode,
                optionsRepository = optionsRepository,
                marketRepository = marketRepository,
                tradingRepository = tradingRepository,
                viewModel = chainViewModel,
                onSendToBuilder = { key, name, legs ->
                    builderViewModel.queueSeedFromChain(key, name, legs)
                    onNavigate(TradingRoute.BUILDER)
                },
                onShowMessage = onShowMessage,
            )
        }
        composable(TradingRoute.BUILDER.route) {
            BuilderScreen(
                serverBaseUrl = serverBaseUrl,
                tradeMode = shellState.tradeMode,
                optionsRepository = optionsRepository,
                viewModel = builderViewModel,
                onShowMessage = onShowMessage,
                onNavigatePaper = { onNavigate(TradingRoute.PAPER) },
            )
        }
        composable(TradingRoute.PAPER.route) {
            PaperScreen(
                serverBaseUrl = serverBaseUrl,
                tradeMode = shellState.tradeMode,
                marketRepository = marketRepository,
                tradingRepository = tradingRepository,
                viewModel = paperViewModel,
                onRequestRealMode = onRequestRealMode,
                onSwitchToPaper = onSwitchToPaper,
                onShowMessage = onShowMessage,
            )
        }
        composable(TradingRoute.SETTINGS.route) {
            SettingsScreen(
                user = user,
                serverBaseUrl = serverBaseUrl,
                viewModel = settingsViewModel,
                themeMode = themeMode,
                accentPreset = accentPreset,
                onSelectThemeMode = onSelectThemeMode,
                onSelectAccent = onSelectAccent,
                onEditServerUrl = onEditServerUrl,
                onRefreshMarket = onRefresh,
                onShowMessage = onShowMessage,
                onLogout = onLogout,
            )
        }
        composable(TradingRoute.BACKTEST.route) {
            BacktestScreen(
                serverBaseUrl = serverBaseUrl,
                optionsRepository = optionsRepository,
                viewModel = backtestViewModel,
                onOpenResult = { runId -> navController.navigate("backtest_result/$runId") },
                onOpenRuns = { onNavigate(TradingRoute.RUNS) },
                onShowMessage = onShowMessage,
            )
        }
        composable("backtest_result/{runId}") { entry ->
            val runId = entry.arguments?.getString("runId").orEmpty()
            ResultsScreen(
                runId = runId,
                serverBaseUrl = serverBaseUrl,
                backtestRepository = backtestRepository,
                onBack = { navController.popBackStack() },
                onCopyEdit = { name, def ->
                    backtestViewModel.queueSeed(name, def)
                    onNavigate(TradingRoute.BACKTEST)
                },
                onDeployForward = { id, name ->
                    scope.launch {
                        automationRepository.deployForward(serverBaseUrl, id, name)
                            .onSuccess { fwdId ->
                                onShowMessage("Deployed to forward testing.")
                                navController.navigate("forward_detail/$fwdId")
                            }
                            .onFailure { err ->
                                onShowMessage(automationRepository.readableError(err))
                            }
                    }
                },
                onShowMessage = onShowMessage,
            )
        }
        composable(TradingRoute.RUNS.route) {
            RunsScreen(
                serverBaseUrl = serverBaseUrl,
                viewModel = runsViewModel,
                onOpenResult = { runId -> navController.navigate("backtest_result/$runId") },
                onOpenStrategyInBuilder = { name, def ->
                    backtestViewModel.queueSeed(name, def)
                    onNavigate(TradingRoute.BACKTEST)
                },
                onNewBacktest = { onNavigate(TradingRoute.BACKTEST) },
                onOpenPortfolio = { onNavigate(TradingRoute.PORTFOLIO) },
                onShowMessage = onShowMessage,
            )
        }
        composable(TradingRoute.PORTFOLIO.route) {
            PortfolioScreen(
                serverBaseUrl = serverBaseUrl,
                viewModel = portfolioViewModel,
                onOpenBacktest = { onNavigate(TradingRoute.BACKTEST) },
                onShowMessage = onShowMessage,
            )
        }
        composable(TradingRoute.CODESPACE.route) {
            CodespaceScreen(
                serverBaseUrl = serverBaseUrl,
                optionsRepository = optionsRepository,
                tradingRepository = tradingRepository,
                viewModel = codespaceViewModel,
                onOpenResult = { runId -> navController.navigate("backtest_result/$runId") },
                onShowMessage = onShowMessage,
            )
        }
        composable(TradingRoute.FORWARD.route) {
            ForwardListScreen(
                serverBaseUrl = serverBaseUrl,
                viewModel = forwardViewModel,
                onOpenDetail = { fwdId -> navController.navigate("forward_detail/$fwdId") },
                onOpenBacktest = { onNavigate(TradingRoute.BACKTEST) },
                onOpenRuns = { onNavigate(TradingRoute.RUNS) },
                onShowMessage = onShowMessage,
            )
        }
        composable("forward_detail/{id}") { entry ->
            val fwdId = entry.arguments?.getString("id").orEmpty()
            ForwardDetailScreen(
                forwardId = fwdId,
                serverBaseUrl = serverBaseUrl,
                viewModel = forwardViewModel,
                onBack = { navController.popBackStack() },
            )
        }
        composable(TradingRoute.ALGO.route) {
            AlgoListScreen(
                serverBaseUrl = serverBaseUrl,
                tradeMode = shellState.tradeMode,
                viewModel = algoViewModel,
                onOpenDetail = { algoId -> navController.navigate("algo_detail/$algoId") },
                onOpenBacktest = { onNavigate(TradingRoute.BACKTEST) },
                onShowMessage = onShowMessage,
            )
        }
        composable("algo_detail/{id}") { entry ->
            val algoId = entry.arguments?.getString("id").orEmpty()
            AlgoDetailScreen(
                algoId = algoId,
                serverBaseUrl = serverBaseUrl,
                viewModel = algoViewModel,
                onBack = { navController.popBackStack() },
            )
        }
    }
}
