package com.example.ui.theme

import androidx.compose.runtime.Immutable
import androidx.compose.ui.graphics.Color

// Brand mark fixed colors (match web/src/components/Logo.jsx)
val BrandNavyTop = Color(0xFF1B3A78)
val BrandNavyBottom = Color(0xFF0C1A3D)
val BrandRedCandle = Color(0xFFFF8A96)
val BrandGreenCandle = Color(0xFF34E0B0)
val BrandWordTeal = Color(0xFF2FD0A2)

// Core surface palettes (match web/src/styles.css)
val LightBg = Color(0xFFF3F4F8)
val LightSurface = Color(0xFFFFFFFF)
val LightSurface2 = Color(0xFFF7F8FB)
val LightSurface3 = Color(0xFFECEEF4)
val LightInk = Color(0xFF12151C)
val LightInk2 = Color(0xFF424A5A)
val LightInk3 = Color(0xFF667085)
val LightLine = Color(0xFFD5D9E2)
val LightLine2 = Color(0xFFE6E9EF)
val LightRailBg = Color(0xFF14171F)

val DarkBg = Color(0xFF0D1117)
val DarkSurface = Color(0xFF151A22)
val DarkSurface2 = Color(0xFF1A212B)
val DarkSurface3 = Color(0xFF232B37)
val DarkInk = Color(0xFFECEFF5)
val DarkInk2 = Color(0xFFB0B8C6)
val DarkInk3 = Color(0xFF8089A0)
val DarkLine = Color(0xFF2B3441)
val DarkLine2 = Color(0xFF202833)
val DarkRailBg = Color(0xFF0A0D12)

// Semantic market colors
val LightUp = Color(0xFF0A9A68)
val LightUpSoft = Color(0xFFD9F3E8)
val LightDown = Color(0xFFD6354A)
val LightDownSoft = Color(0xFFFBE3E7)
val LightAmber = Color(0xFFC97400)
val LightAmberSoft = Color(0xFFFFF1D6)
val LightBlue = Color(0xFF2563EB)
val LightBlueSoft = Color(0xFFE3ECFF)
val LightRealGold = Color(0xFFB7791F)
val LightRealGoldSoft = Color(0xFFFDF3DD)

val DarkUp = Color(0xFF25CF96)
val DarkUpSoft = Color(0xFF0F3126)
val DarkDown = Color(0xFFFF6272)
val DarkDownSoft = Color(0xFF3D1821)
val DarkAmber = Color(0xFFF5A524)
val DarkAmberSoft = Color(0xFF3A2A0A)
val DarkBlue = Color(0xFF4D8BFF)
val DarkBlueSoft = Color(0xFF14264D)
val DarkRealGold = Color(0xFFE8B23A)
val DarkRealGoldSoft = Color(0xFF362A0D)

val OptionCallGold = Color(0xFFE9A81F)
val OptionPutViolet = Color(0xFF8B6FE0)

// 8 TradingDesk accent presets (Settings > Appearance)
enum class AccentPreset(
    val id: String,
    val label: String,
    val lightPrimary: Color,
    val lightSoft: Color,
    val lightOnPrimary: Color,
    val darkPrimary: Color,
    val darkBtn: Color,
    val darkSoft: Color,
    val darkOnPrimary: Color,
) {
    VIOLET(
        id = "violet",
        label = "Violet",
        lightPrimary = Color(0xFF5B3FE0),
        lightSoft = Color(0xFFECE8FF),
        lightOnPrimary = Color.White,
        darkPrimary = Color(0xFF9078FF),
        darkBtn = Color(0xFF7B5CFF),
        darkSoft = Color(0xFF261F52),
        darkOnPrimary = Color.White,
    ),
    EMBER(
        id = "ember",
        label = "Ember",
        lightPrimary = Color(0xFFD9480F),
        lightSoft = Color(0xFFFDEADF),
        lightOnPrimary = Color.White,
        darkPrimary = Color(0xFFFF7A3D),
        darkBtn = Color(0xFFF2692B),
        darkSoft = Color(0xFF3A2113),
        darkOnPrimary = Color.White,
    ),
    TEAL(
        id = "teal",
        label = "Teal",
        lightPrimary = Color(0xFF0F766E),
        lightSoft = Color(0xFFD9F2EE),
        lightOnPrimary = Color.White,
        darkPrimary = Color(0xFF2DD4BF),
        darkBtn = Color(0xFF14A89D),
        darkSoft = Color(0xFF0F2F2B),
        darkOnPrimary = Color.White,
    ),
    INDIGO(
        id = "indigo",
        label = "Indigo",
        lightPrimary = Color(0xFF3B4FD8),
        lightSoft = Color(0xFFE4E7FC),
        lightOnPrimary = Color.White,
        darkPrimary = Color(0xFF8B97FF),
        darkBtn = Color(0xFF5B6DF0),
        darkSoft = Color(0xFF1C2150),
        darkOnPrimary = Color.White,
    ),
    EMERALD(
        id = "emerald",
        label = "Emerald",
        lightPrimary = Color(0xFF0B7A4F),
        lightSoft = Color(0xFFD8F1E5),
        lightOnPrimary = Color.White,
        darkPrimary = Color(0xFF34D399),
        darkBtn = Color(0xFF12A56D),
        darkSoft = Color(0xFF10302A),
        darkOnPrimary = Color.White,
    ),
    ROSE(
        id = "rose",
        label = "Rose",
        lightPrimary = Color(0xFFC2185B),
        lightSoft = Color(0xFFFDE3EE),
        lightOnPrimary = Color.White,
        darkPrimary = Color(0xFFFF6AA3),
        darkBtn = Color(0xFFE0306F),
        darkSoft = Color(0xFF3D1630),
        darkOnPrimary = Color.White,
    ),
    OCEAN(
        id = "ocean",
        label = "Ocean",
        lightPrimary = Color(0xFF0B6BCB),
        lightSoft = Color(0xFFDCEBFB),
        lightOnPrimary = Color.White,
        darkPrimary = Color(0xFF5BB0FF),
        darkBtn = Color(0xFF1A82E6),
        darkSoft = Color(0xFF10263F),
        darkOnPrimary = Color.White,
    ),
    GRAPHITE(
        id = "graphite",
        label = "Graphite",
        lightPrimary = Color(0xFF2B3340),
        lightSoft = Color(0xFFE6E9EE),
        lightOnPrimary = Color.White,
        darkPrimary = Color(0xFFD6DBE3),
        darkBtn = Color(0xFF7A8699),
        darkSoft = Color(0xFF2A313B),
        darkOnPrimary = Color(0xFF0D1117),
    );

    companion object {
        fun fromId(id: String?): AccentPreset = entries.firstOrNull { it.id == id } ?: VIOLET
    }
}

enum class ThemeMode(val id: String) {
    SYSTEM("system"),
    LIGHT("light"),
    DARK("dark");

    companion object {
        fun fromId(id: String?): ThemeMode = entries.firstOrNull { it.id == id } ?: SYSTEM
    }
}

@Immutable
data class TradingColors(
    val isDark: Boolean,
    val bg: Color,
    val surface: Color,
    val surface2: Color,
    val surface3: Color,
    val ink: Color,
    val ink2: Color,
    val ink3: Color,
    val line: Color,
    val line2: Color,
    val railBg: Color,
    val accent: Color,
    val accentSoft: Color,
    val up: Color,
    val upSoft: Color,
    val down: Color,
    val downSoft: Color,
    val amber: Color,
    val amberSoft: Color,
    val blue: Color,
    val blueSoft: Color,
    val realGold: Color,
    val realGoldSoft: Color,
    val call: Color = OptionCallGold,
    val put: Color = OptionPutViolet,
)
