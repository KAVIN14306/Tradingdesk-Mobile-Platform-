package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.example.data.PrefsStore
import com.example.data.SecureTokenStore
import com.example.data.UserPreferences
import com.example.data.api.NetworkClient
import com.example.data.api.SseClient
import com.example.data.repository.AuthRepository
import com.example.data.repository.AutomationRepository
import com.example.data.repository.BacktestRepository
import com.example.data.repository.ChartRepository
import com.example.data.repository.MarketRepository
import com.example.data.repository.OptionsRepository
import com.example.data.repository.SavedPineScriptsStore
import com.example.data.repository.SettingsRepository
import com.example.data.repository.TradingRepository
import com.example.ui.algo.AlgoViewModel
import com.example.ui.auth.AuthViewModel
import com.example.ui.auth.LoginScreen
import com.example.ui.backtest.BacktestViewModel
import com.example.ui.backtest.RunsViewModel
import com.example.ui.charts.ChartViewModel
import com.example.ui.codespace.CodespaceViewModel
import com.example.ui.components.RealModeSheet
import com.example.ui.components.TradingDeskLogo
import com.example.ui.forward.ForwardViewModel
import com.example.ui.markets.MarketsViewModel
import com.example.ui.navigation.AppShell
import com.example.ui.navigation.ShellViewModel
import com.example.ui.options.BuilderViewModel
import com.example.ui.options.ChainViewModel
import com.example.ui.paper.PaperViewModel
import com.example.ui.portfolio.PortfolioViewModel
import com.example.ui.settings.SettingsViewModel
import com.example.ui.theme.ThemeMode
import com.example.ui.theme.TradingDeskTheme
import com.example.ui.theme.TradingTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {

    private lateinit var prefsStore: PrefsStore
    private lateinit var tokenStore: SecureTokenStore
    private lateinit var networkClient: NetworkClient
    private lateinit var sseClient: SseClient
    private lateinit var authViewModel: AuthViewModel
    private lateinit var shellViewModel: ShellViewModel
    private lateinit var marketsViewModel: MarketsViewModel
    private lateinit var paperViewModel: PaperViewModel
    private lateinit var chainViewModel: ChainViewModel
    private lateinit var builderViewModel: BuilderViewModel
    private lateinit var chartViewModel: ChartViewModel
    private lateinit var backtestViewModel: BacktestViewModel
    private lateinit var runsViewModel: RunsViewModel
    private lateinit var portfolioViewModel: PortfolioViewModel
    private lateinit var codespaceViewModel: CodespaceViewModel
    private lateinit var forwardViewModel: ForwardViewModel
    private lateinit var algoViewModel: AlgoViewModel
    private lateinit var settingsViewModel: SettingsViewModel

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        prefsStore = PrefsStore(applicationContext)
        tokenStore = SecureTokenStore(applicationContext)
        networkClient = NetworkClient(
            tokenStore = tokenStore,
            onUnauthorized = {
                runOnUiThread {
                    if (::authViewModel.isInitialized) {
                        authViewModel.onSessionExpired()
                    }
                    if (::shellViewModel.isInitialized) {
                        shellViewModel.stop()
                    }
                    if (::marketsViewModel.isInitialized) {
                        marketsViewModel.stop()
                    }
                    if (::paperViewModel.isInitialized) {
                        paperViewModel.stop()
                    }
                    if (::chainViewModel.isInitialized) {
                        chainViewModel.stop()
                    }
                    if (::builderViewModel.isInitialized) {
                        builderViewModel.stop()
                    }
                    if (::chartViewModel.isInitialized) {
                        chartViewModel.stop()
                    }
                    if (::backtestViewModel.isInitialized) {
                        backtestViewModel.stop()
                    }
                    if (::runsViewModel.isInitialized) {
                        runsViewModel.stop()
                    }
                    if (::portfolioViewModel.isInitialized) {
                        portfolioViewModel.stop()
                    }
                    if (::codespaceViewModel.isInitialized) {
                        codespaceViewModel.stop()
                    }
                    if (::forwardViewModel.isInitialized) {
                        forwardViewModel.stop()
                    }
                    if (::algoViewModel.isInitialized) {
                        algoViewModel.stop()
                    }
                    if (::settingsViewModel.isInitialized) {
                        settingsViewModel.stop()
                    }
                }
            },
        )
        sseClient = SseClient(networkClient)
        val authRepository = AuthRepository(networkClient, tokenStore)
        val marketRepository = MarketRepository(networkClient, sseClient)
        val tradingRepository = TradingRepository(networkClient)
        val optionsRepository = OptionsRepository(networkClient)
        val chartRepository = ChartRepository(networkClient)
        val backtestRepository = BacktestRepository(networkClient)
        val scriptsStore = SavedPineScriptsStore(applicationContext)
        val automationRepository = AutomationRepository(networkClient, scriptsStore)
        val settingsRepository = SettingsRepository(networkClient)

        authViewModel = AuthViewModel(authRepository, prefsStore)
        shellViewModel = ShellViewModel(marketRepository, tradingRepository)
        marketsViewModel = MarketsViewModel(marketRepository, tradingRepository)
        paperViewModel = PaperViewModel(tradingRepository)
        chainViewModel = ChainViewModel(optionsRepository, marketRepository, tradingRepository)
        builderViewModel = BuilderViewModel(optionsRepository, tradingRepository)
        chartViewModel = ChartViewModel(chartRepository, marketRepository)
        backtestViewModel = BacktestViewModel(backtestRepository)
        runsViewModel = RunsViewModel(backtestRepository)
        portfolioViewModel = PortfolioViewModel(backtestRepository)
        codespaceViewModel = CodespaceViewModel(automationRepository)
        forwardViewModel = ForwardViewModel(automationRepository)
        algoViewModel = AlgoViewModel(automationRepository, backtestRepository)
        settingsViewModel = SettingsViewModel(settingsRepository)

        setContent {
            val prefs by prefsStore.preferences.collectAsState(initial = UserPreferences())
            val authState by authViewModel.uiState.collectAsState()
            val shellState by shellViewModel.uiState.collectAsState()
            val scope = rememberCoroutineScope()

            val systemDark = isSystemInDarkTheme()
            val isDark = when (prefs.themeMode) {
                ThemeMode.LIGHT -> false
                ThemeMode.DARK -> true
                ThemeMode.SYSTEM -> systemDark
            }

            // Start/stop market overview + SSE when user signs in or switches server.
            LaunchedEffect(authState.authenticatedUser?.id, authState.serverBaseUrl) {
                if (authState.authenticatedUser != null && authState.serverBaseUrl.isNotBlank()) {
                    shellViewModel.startFor(authState.serverBaseUrl)
                } else {
                    shellViewModel.stop()
                    marketsViewModel.stop()
                    paperViewModel.stop()
                    chainViewModel.stop()
                    builderViewModel.stop()
                    chartViewModel.stop()
                    backtestViewModel.stop()
                    runsViewModel.stop()
                    portfolioViewModel.stop()
                    codespaceViewModel.stop()
                    forwardViewModel.stop()
                    algoViewModel.stop()
                    settingsViewModel.stop()
                }
            }

            // Pause SSE when app goes to background.
            val lifecycleOwner = LocalLifecycleOwner.current
            DisposableEffect(lifecycleOwner) {
                val observer = LifecycleEventObserver { _, event ->
                    when (event) {
                        Lifecycle.Event.ON_START -> shellViewModel.setForeground(true)
                        Lifecycle.Event.ON_STOP -> shellViewModel.setForeground(false)
                        else -> Unit
                    }
                }
                lifecycleOwner.lifecycle.addObserver(observer)
                onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
            }

            val toggleTheme = remember(isDark) {
                {
                    scope.launch {
                        prefsStore.setThemeMode(if (isDark) ThemeMode.LIGHT else ThemeMode.DARK)
                    }
                    Unit
                }
            }

            TradingDeskTheme(
                themeMode = prefs.themeMode,
                accentPreset = prefs.accentPreset,
            ) {
                val user = authState.authenticatedUser
                when {
                    authState.initializing -> SplashScreen()
                    user == null -> LoginScreen(
                        state = authState,
                        isDark = isDark,
                        onToggleTheme = toggleTheme,
                        onUsernameChange = authViewModel::onUsernameChange,
                        onPasswordChange = authViewModel::onPasswordChange,
                        onTogglePasswordVisibility = authViewModel::togglePasswordVisibility,
                        onToggleMode = authViewModel::toggleAuthMode,
                        onSubmit = authViewModel::submit,
                        onOpenServerSheet = authViewModel::openServerSheet,
                        onCloseServerSheet = authViewModel::closeServerSheet,
                        onServerDraftChange = authViewModel::onServerDraftChange,
                        onSaveServerUrl = authViewModel::saveServerUrl,
                    )
                    else -> {
                        AppShell(
                            user = user,
                            serverBaseUrl = authState.serverBaseUrl,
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
                            themeMode = prefs.themeMode,
                            accentPreset = prefs.accentPreset,
                            isDark = isDark,
                            onToggleTheme = toggleTheme,
                            onSelectThemeMode = { mode ->
                                scope.launch { prefsStore.setThemeMode(mode) }
                            },
                            onSelectAccent = { preset ->
                                scope.launch { prefsStore.setAccentPreset(preset) }
                            },
                            onRefresh = shellViewModel::refresh,
                            onRefreshTradeState = shellViewModel::refreshTradeState,
                            onRequestRealMode = shellViewModel::openRealModeSheet,
                            onSwitchToPaper = shellViewModel::switchToPaper,
                            onEditServerUrl = authViewModel::openServerSheet,
                            onLogout = {
                                shellViewModel.stop()
                                marketsViewModel.stop()
                                paperViewModel.stop()
                                chainViewModel.stop()
                                builderViewModel.stop()
                                chartViewModel.stop()
                                backtestViewModel.stop()
                                runsViewModel.stop()
                                portfolioViewModel.stop()
                                codespaceViewModel.stop()
                                forwardViewModel.stop()
                                algoViewModel.stop()
                                settingsViewModel.stop()
                                authViewModel.logout()
                            },
                        )

                        if (shellState.showRealModeSheet) {
                            RealModeSheet(
                                modeInfo = shellState.tradeMode,
                                busy = shellState.realModeBusy,
                                error = shellState.realModeError,
                                onDismiss = shellViewModel::closeRealModeSheet,
                                onConfirmReal = shellViewModel::enableRealMode,
                            )
                        }

                        if (authState.showServerSheet) {
                            ServerUrlBottomSheet(
                                draftUrl = authState.serverDraftUrl,
                                error = authState.serverDraftError,
                                onChange = authViewModel::onServerDraftChange,
                                onDismiss = authViewModel::closeServerSheet,
                                onSave = authViewModel::saveServerUrl,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SplashScreen() {
    val c = TradingTheme.colors
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            TradingDeskLogo(size = 56.dp, showWordmark = true, wordmarkColor = c.ink)
            CircularProgressIndicator(color = c.accent, strokeWidth = 2.5.dp)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ServerUrlBottomSheet(
    draftUrl: String,
    error: String?,
    onChange: (String) -> Unit,
    onDismiss: () -> Unit,
    onSave: () -> Unit,
) {
    val c = TradingTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = c.surface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = stringResource(R.string.server_sheet_title),
                style = MaterialTheme.typography.titleLarge,
                color = c.ink,
            )
            OutlinedTextField(
                value = draftUrl,
                onValueChange = onChange,
                label = { Text(stringResource(R.string.server_url_label)) },
                placeholder = { Text(stringResource(R.string.server_url_placeholder)) },
                singleLine = true,
                isError = error != null,
                supportingText = {
                    Text(error ?: stringResource(R.string.server_url_help))
                },
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Uri,
                    autoCorrectEnabled = false,
                    imeAction = ImeAction.Done,
                ),
                keyboardActions = KeyboardActions(onDone = { onSave() }),
                modifier = Modifier.fillMaxWidth().testTag("settings_server_url_input"),
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedButton(
                    onClick = onDismiss,
                    modifier = Modifier.weight(1f).height(48.dp),
                ) { Text(stringResource(R.string.server_cancel)) }
                Button(
                    onClick = onSave,
                    modifier = Modifier.weight(1f).height(48.dp),
                ) { Text(stringResource(R.string.server_save)) }
            }
        }
    }
}
