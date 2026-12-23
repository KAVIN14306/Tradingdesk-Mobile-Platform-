package com.example.ui.navigation

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.filled.CandlestickChart
import androidx.compose.material.icons.filled.Code
import androidx.compose.material.icons.filled.Folder
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Science
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.ShowChart
import androidx.compose.material.icons.filled.TableChart
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.CandlestickChart
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Layers
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Science
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.ShowChart
import androidx.compose.material.icons.outlined.TableChart
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.ui.graphics.vector.ImageVector

enum class TradingRoute(
    val route: String,
    val label: String,
    val selectedIcon: ImageVector,
    val unselectedIcon: ImageVector,
    val phaseLabel: String,
) {
    HOME("home", "Home", Icons.Filled.Home, Icons.Outlined.Home, "Live"),
    MARKETS("markets", "Markets", Icons.Filled.ShowChart, Icons.Outlined.ShowChart, "Live"),
    CHARTS("charts", "Charts", Icons.Filled.CandlestickChart, Icons.Outlined.CandlestickChart, "Live"),
    CHAIN("chain", "Chain", Icons.Filled.TableChart, Icons.Outlined.TableChart, "Live"),
    PAPER("paper", "Paper", Icons.Filled.AccountBalanceWallet, Icons.Outlined.AccountBalanceWallet, "Live"),
    BUILDER("builder", "Builder", Icons.Filled.Tune, Icons.Outlined.Tune, "Live"),
    CODESPACE("codespace", "Codespace", Icons.Filled.Code, Icons.Outlined.Code, "Live"),
    BACKTEST("backtest", "Backtest", Icons.Filled.Science, Icons.Outlined.Science, "Live"),
    PORTFOLIO("portfolio", "Portfolio", Icons.Filled.Layers, Icons.Outlined.Layers, "Live"),
    FORWARD("forward", "Forward", Icons.Filled.PlayArrow, Icons.Outlined.PlayArrow, "Live"),
    ALGO("algo", "Algo", Icons.Filled.Bolt, Icons.Outlined.Bolt, "Live"),
    RUNS("runs", "Saved", Icons.Filled.Folder, Icons.Outlined.Folder, "Live"),
    SETTINGS("settings", "Settings", Icons.Filled.Settings, Icons.Outlined.Settings, "Live");

    companion object {
        val bottomTabs = listOf(HOME, MARKETS, CHAIN, PAPER)
        val railItems = listOf(
            HOME, MARKETS, CHARTS, CHAIN, BUILDER, CODESPACE,
            BACKTEST, PORTFOLIO, FORWARD, ALGO, PAPER, RUNS,
        )
        fun fromRoute(route: String?): TradingRoute =
            entries.firstOrNull { it.route == route } ?: HOME
    }
}
