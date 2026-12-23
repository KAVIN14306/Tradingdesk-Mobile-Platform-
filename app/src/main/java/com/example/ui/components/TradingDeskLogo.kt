package com.example.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.R
import com.example.ui.theme.BrandGreenCandle
import com.example.ui.theme.BrandNavyBottom
import com.example.ui.theme.BrandNavyTop
import com.example.ui.theme.BrandRedCandle
import com.example.ui.theme.BrandWordTeal

/**
 * Exact Compose Canvas replica of TradingDesk's 3-rising-candles brand mark (Logo.jsx).
 * Tile colors are intentionally fixed so the logo stays consistent across all themes.
 */
@Composable
fun TradingDeskLogo(
    size: Dp = 40.dp,
    showWordmark: Boolean = false,
    wordmarkColor: Color = MaterialTheme.colorScheme.onBackground,
    modifier: Modifier = Modifier,
) {
    val cd = stringResource(R.string.cd_brand_logo)
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Canvas(
            modifier = Modifier
                .size(size)
                .semantics { contentDescription = cd },
        ) {
            val s = this.size.minDimension / 40f
            drawRoundRect(
                brush = Brush.linearGradient(
                    colors = listOf(BrandNavyTop, BrandNavyBottom),
                    start = Offset.Zero,
                    end = Offset(this.size.width, this.size.height),
                ),
                cornerRadius = CornerRadius(10f * s, 10f * s),
            )
            drawRoundRect(
                color = Color.White.copy(alpha = 0.14f),
                topLeft = Offset(0.6f * s, 0.6f * s),
                size = Size(38.8f * s, 38.8f * s),
                cornerRadius = CornerRadius(9.4f * s, 9.4f * s),
                style = Stroke(width = 1f * s),
            )

            // Candle 1: short coral red
            drawLine(
                color = BrandRedCandle,
                start = Offset(10.5f * s, 18.5f * s),
                end = Offset(10.5f * s, 28.5f * s),
                strokeWidth = 1.8f * s,
                cap = StrokeCap.Round,
            )
            drawRoundRect(
                color = BrandRedCandle,
                topLeft = Offset(8.2f * s, 21f * s),
                size = Size(4.6f * s, 5.4f * s),
                cornerRadius = CornerRadius(1.1f * s, 1.1f * s),
            )

            // Candle 2: medium mint green
            drawLine(
                color = BrandGreenCandle,
                start = Offset(20f * s, 14f * s),
                end = Offset(20f * s, 28f * s),
                strokeWidth = 1.8f * s,
                cap = StrokeCap.Round,
            )
            drawRoundRect(
                color = BrandGreenCandle,
                topLeft = Offset(17.7f * s, 17f * s),
                size = Size(4.6f * s, 8f * s),
                cornerRadius = CornerRadius(1.1f * s, 1.1f * s),
            )

            // Candle 3: tall mint green
            drawLine(
                color = BrandGreenCandle,
                start = Offset(29.5f * s, 8f * s),
                end = Offset(29.5f * s, 25f * s),
                strokeWidth = 1.8f * s,
                cap = StrokeCap.Round,
            )
            drawRoundRect(
                color = BrandGreenCandle,
                topLeft = Offset(27.2f * s, 11f * s),
                size = Size(4.6f * s, 11f * s),
                cornerRadius = CornerRadius(1.1f * s, 1.1f * s),
            )
        }

        if (showWordmark) {
            val fontSize = (size.value * 0.52f).sp
            Text(
                text = buildAnnotatedString {
                    withStyle(SpanStyle(color = wordmarkColor, fontWeight = FontWeight.Bold)) {
                        append(stringResource(R.string.brand_trading))
                    }
                    withStyle(SpanStyle(color = BrandWordTeal, fontWeight = FontWeight.Bold)) {
                        append(stringResource(R.string.brand_desk))
                    }
                },
                fontSize = fontSize,
                letterSpacing = (-0.3).sp,
                style = MaterialTheme.typography.titleLarge,
            )
        }
    }
}
