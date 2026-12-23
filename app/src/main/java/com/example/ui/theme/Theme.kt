package com.example.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.unit.dp

val TradingDeskShapes = Shapes(
    small = RoundedCornerShape(6.dp),
    medium = RoundedCornerShape(8.dp),
    large = RoundedCornerShape(10.dp),
    extraLarge = RoundedCornerShape(16.dp),
)

private val DefaultTradingColors = TradingColors(
    isDark = false,
    bg = LightBg,
    surface = LightSurface,
    surface2 = LightSurface2,
    surface3 = LightSurface3,
    ink = LightInk,
    ink2 = LightInk2,
    ink3 = LightInk3,
    line = LightLine,
    line2 = LightLine2,
    railBg = LightRailBg,
    accent = AccentPreset.VIOLET.lightPrimary,
    accentSoft = AccentPreset.VIOLET.lightSoft,
    up = LightUp,
    upSoft = LightUpSoft,
    down = LightDown,
    downSoft = LightDownSoft,
    amber = LightAmber,
    amberSoft = LightAmberSoft,
    blue = LightBlue,
    blueSoft = LightBlueSoft,
    realGold = LightRealGold,
    realGoldSoft = LightRealGoldSoft,
)

val LocalTradingColors = staticCompositionLocalOf { DefaultTradingColors }

object TradingTheme {
    val colors: TradingColors
        @Composable
        @ReadOnlyComposable
        get() = LocalTradingColors.current
}

@Composable
fun TradingDeskTheme(
    themeMode: ThemeMode = ThemeMode.SYSTEM,
    accentPreset: AccentPreset = AccentPreset.VIOLET,
    content: @Composable () -> Unit,
) {
    val darkTheme = when (themeMode) {
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }

    val colors = if (darkTheme) {
        TradingColors(
            isDark = true,
            bg = DarkBg,
            surface = DarkSurface,
            surface2 = DarkSurface2,
            surface3 = DarkSurface3,
            ink = DarkInk,
            ink2 = DarkInk2,
            ink3 = DarkInk3,
            line = DarkLine,
            line2 = DarkLine2,
            railBg = DarkRailBg,
            accent = accentPreset.darkPrimary,
            accentSoft = accentPreset.darkSoft,
            up = DarkUp,
            upSoft = DarkUpSoft,
            down = DarkDown,
            downSoft = DarkDownSoft,
            amber = DarkAmber,
            amberSoft = DarkAmberSoft,
            blue = DarkBlue,
            blueSoft = DarkBlueSoft,
            realGold = DarkRealGold,
            realGoldSoft = DarkRealGoldSoft,
        )
    } else {
        TradingColors(
            isDark = false,
            bg = LightBg,
            surface = LightSurface,
            surface2 = LightSurface2,
            surface3 = LightSurface3,
            ink = LightInk,
            ink2 = LightInk2,
            ink3 = LightInk3,
            line = LightLine,
            line2 = LightLine2,
            railBg = LightRailBg,
            accent = accentPreset.lightPrimary,
            accentSoft = accentPreset.lightSoft,
            up = LightUp,
            upSoft = LightUpSoft,
            down = LightDown,
            downSoft = LightDownSoft,
            amber = LightAmber,
            amberSoft = LightAmberSoft,
            blue = LightBlue,
            blueSoft = LightBlueSoft,
            realGold = LightRealGold,
            realGoldSoft = LightRealGoldSoft,
        )
    }

    val colorScheme = if (darkTheme) {
        darkColorScheme(
            primary = accentPreset.darkBtn,
            onPrimary = accentPreset.darkOnPrimary,
            primaryContainer = accentPreset.darkSoft,
            onPrimaryContainer = accentPreset.darkPrimary,
            secondary = DarkUp,
            onSecondary = DarkBg,
            secondaryContainer = DarkUpSoft,
            onSecondaryContainer = DarkUp,
            error = DarkDown,
            onError = DarkBg,
            errorContainer = DarkDownSoft,
            onErrorContainer = DarkDown,
            background = DarkBg,
            onBackground = DarkInk,
            surface = DarkSurface,
            onSurface = DarkInk,
            surfaceVariant = DarkSurface2,
            onSurfaceVariant = DarkInk2,
            surfaceContainerLowest = DarkBg,
            surfaceContainerLow = DarkSurface,
            surfaceContainer = DarkSurface2,
            surfaceContainerHigh = DarkSurface3,
            surfaceContainerHighest = DarkSurface3,
            outline = DarkLine,
            outlineVariant = DarkLine2,
        )
    } else {
        lightColorScheme(
            primary = accentPreset.lightPrimary,
            onPrimary = accentPreset.lightOnPrimary,
            primaryContainer = accentPreset.lightSoft,
            onPrimaryContainer = accentPreset.lightPrimary,
            secondary = LightUp,
            onSecondary = LightSurface,
            secondaryContainer = LightUpSoft,
            onSecondaryContainer = LightUp,
            error = LightDown,
            onError = LightSurface,
            errorContainer = LightDownSoft,
            onErrorContainer = LightDown,
            background = LightBg,
            onBackground = LightInk,
            surface = LightSurface,
            onSurface = LightInk,
            surfaceVariant = LightSurface2,
            onSurfaceVariant = LightInk2,
            surfaceContainerLowest = LightSurface,
            surfaceContainerLow = LightSurface2,
            surfaceContainer = LightSurface2,
            surfaceContainerHigh = LightSurface3,
            surfaceContainerHighest = LightSurface3,
            outline = LightLine,
            outlineVariant = LightLine2,
        )
    }

    CompositionLocalProvider(LocalTradingColors provides colors) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = TradingDeskTypography,
            shapes = TradingDeskShapes,
            content = content,
        )
    }
}
