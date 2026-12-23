package com.example.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.ui.theme.BrandGreenCandle
import com.example.ui.theme.BrandNavyBottom
import com.example.ui.theme.BrandNavyTop
import com.example.ui.theme.OptionPutViolet

/**
 * Compact Iron Condor payoff preview displayed in the Login hero card.
 */
@Composable
fun IronCondorHeroCard(
    headline: String,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(
                Brush.linearGradient(
                    colors = listOf(BrandNavyTop, BrandNavyBottom),
                )
            )
            .padding(20.dp),
    ) {
        TradingDeskLogo(
            size = 38.dp,
            showWordmark = true,
            wordmarkColor = Color.White,
        )
        Spacer(Modifier.height(14.dp))
        Text(
            text = headline,
            style = MaterialTheme.typography.headlineMedium,
            color = Color.White,
        )
        Spacer(Modifier.height(12.dp))
        Box(modifier = Modifier.fillMaxWidth()) {
            Canvas(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(92.dp)
                    .semantics {
                        contentDescription = "Iron condor payoff chart showing capped profit and capped loss"
                    },
            ) {
                val w = size.width
                val h = size.height
                val zeroY = h * 0.56f
                val topY = h * 0.18f
                val botY = h * 0.88f

                // Dashed zero breakeven line
                drawLine(
                    color = Color.White.copy(alpha = 0.24f),
                    start = Offset(0f, zeroY),
                    end = Offset(w, zeroY),
                    strokeWidth = 2f,
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 10f)),
                )

                // Shaded max profit plateau
                val profitPath = Path().apply {
                    moveTo(w * 0.40f, zeroY)
                    lineTo(w * 0.40f, topY)
                    lineTo(w * 0.60f, topY)
                    lineTo(w * 0.60f, zeroY)
                    close()
                }
                drawPath(
                    path = profitPath,
                    color = BrandGreenCandle.copy(alpha = 0.18f),
                )

                // Iron condor payoff curve
                val linePath = Path().apply {
                    moveTo(w * 0.02f, botY)
                    lineTo(w * 0.28f, botY)
                    lineTo(w * 0.40f, topY)
                    lineTo(w * 0.60f, topY)
                    lineTo(w * 0.72f, botY)
                    lineTo(w * 0.98f, botY)
                }
                drawPath(
                    path = linePath,
                    color = OptionPutViolet,
                    style = Stroke(width = 6f, cap = StrokeCap.Round, join = StrokeJoin.Round),
                )

                // Peak marker
                drawCircle(
                    color = BrandGreenCandle,
                    radius = 9f,
                    center = Offset(w * 0.50f, topY),
                )
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "Max loss known before entry",
                style = MaterialTheme.typography.bodySmall,
                color = Color.White.copy(alpha = 0.72f),
            )
            Text(
                text = "Max profit",
                style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                color = BrandGreenCandle,
            )
        }
    }
}
