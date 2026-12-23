package com.example.core

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

data class OptionGreeks(
    val delta: Double,
    val gamma: Double,
    val theta: Double,
    val vega: Double,
    val rho: Double,
)

data class PayoffLeg(
    val type: String, // "CE", "PE", "FUT"
    val strike: Double,
    val side: Int, // +1 buy, -1 sell
    val qty: Int,
    val premium: Double,
    val iv: Double = 0.15,
    val tYears: Double = 0.0,
)

data class StrategyAnalysis(
    val breakevens: List<Double>,
    val maxProfit: Double, // Double.POSITIVE_INFINITY if unbounded
    val maxLoss: Double,   // Double.NEGATIVE_INFINITY if unbounded
    val pop: Double,       // 0.0..1.0
)

data class StrategyTemplateLeg(
    val type: String,
    val offsetSteps: Int,
    val side: Int,
    val lots: Int = 1,
)

data class StrategyTemplate(
    val id: String,
    val name: String,
    val build: (width: Int) -> List<StrategyTemplateLeg>,
)

/**
 * Exact Kotlin port of TradingDesk's web/src/lib/bs.js Black-Scholes pricing, Greeks,
 * payoff curves, probability of profit, and 13 option strategy templates.
 */
object BlackScholes {
    const val RISK_FREE = 0.065
    const val DIV_YIELD = 0.012
    private val SQRT_2PI = sqrt(2.0 * PI)

    fun pdf(x: Double): Double = exp(-0.5 * x * x) / SQRT_2PI

    fun cdf(x: Double): Double {
        // Abramowitz-Stegun 7.1.26 approximation (~1e-7 accuracy)
        val t = 1.0 / (1.0 + 0.2316419 * abs(x))
        val d = 0.3989423 * exp(-x * x / 2.0)
        val p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))))
        return if (x > 0.0) 1.0 - p else p
    }

    fun price(
        type: String,
        spot: Double,
        strike: Double,
        tYears: Double,
        sigma: Double,
        r: Double = RISK_FREE,
        q: Double = DIV_YIELD,
    ): Double {
        if (spot <= 0.0 || strike <= 0.0) return 0.0
        if (tYears <= 0.0 || sigma <= 0.0) {
            return if (type == "CE") max(0.0, spot - strike) else max(0.0, strike - spot)
        }
        val sq = sigma * sqrt(tYears)
        val d1 = (ln(spot / strike) + (r - q + 0.5 * sigma * sigma) * tYears) / sq
        val d2 = d1 - sq
        val df = exp(-r * tYears)
        val dq = exp(-q * tYears)
        return if (type == "CE") {
            spot * dq * cdf(d1) - strike * df * cdf(d2)
        } else {
            strike * df * cdf(-d2) - spot * dq * cdf(-d1)
        }
    }

    /** Theta per calendar day, vega per 1 vol point (1%), rho per 1%. */
    fun greeks(
        type: String,
        spot: Double,
        strike: Double,
        tYears: Double,
        sigma: Double,
        r: Double = RISK_FREE,
        q: Double = DIV_YIELD,
    ): OptionGreeks {
        if (tYears <= 0.0 || sigma <= 0.0 || spot <= 0.0 || strike <= 0.0) {
            val itm = if (type == "CE") spot > strike else spot < strike
            val d = if (itm) (if (type == "CE") 1.0 else -1.0) else 0.0
            return OptionGreeks(delta = d, gamma = 0.0, theta = 0.0, vega = 0.0, rho = 0.0)
        }
        val sqrtT = sqrt(tYears)
        val sq = sigma * sqrtT
        val d1 = (ln(spot / strike) + (r - q + 0.5 * sigma * sigma) * tYears) / sq
        val d2 = d1 - sq
        val df = exp(-r * tYears)
        val dq = exp(-q * tYears)
        val nd1 = pdf(d1)
        val gamma = (dq * nd1) / (spot * sq)
        val vega = (spot * dq * nd1 * sqrtT) / 100.0
        val delta: Double
        val theta: Double
        val rho: Double
        if (type == "CE") {
            delta = dq * cdf(d1)
            theta = (-(spot * dq * nd1 * sigma) / (2.0 * sqrtT) - r * strike * df * cdf(d2) + q * spot * dq * cdf(d1)) / 365.0
            rho = (strike * tYears * df * cdf(d2)) / 100.0
        } else {
            delta = -dq * cdf(-d1)
            theta = (-(spot * dq * nd1 * sigma) / (2.0 * sqrtT) + r * strike * df * cdf(-d2) - q * spot * dq * cdf(-d1)) / 365.0
            rho = (-strike * tYears * df * cdf(-d2)) / 100.0
        }
        return OptionGreeks(delta = delta, gamma = gamma, theta = theta, vega = vega, rho = rho)
    }

    fun impliedVol(
        type: String,
        spot: Double,
        strike: Double,
        tYears: Double,
        marketPrice: Double,
        r: Double = RISK_FREE,
        q: Double = DIV_YIELD,
    ): Double? {
        if (tYears <= 0.0 || marketPrice <= 0.0 || spot <= 0.0 || strike <= 0.0) return null
        val intrinsic = if (type == "CE") {
            max(0.0, spot * exp(-q * tYears) - strike * exp(-r * tYears))
        } else {
            max(0.0, strike * exp(-r * tYears) - spot * exp(-q * tYears))
        }
        if (marketPrice < intrinsic - 1e-6) return null
        var lo = 0.01
        var hi = 3.0
        if (price(type, spot, strike, tYears, hi, r, q) < marketPrice) return null
        repeat(60) {
            val mid = (lo + hi) / 2.0
            if (price(type, spot, strike, tYears, mid, r, q) > marketPrice) hi = mid else lo = mid
            if (hi - lo < 1e-5) return (lo + hi) / 2.0
        }
        return (lo + hi) / 2.0
    }

    fun legExpiryValue(leg: PayoffLeg, spot: Double): Double = when (leg.type) {
        "FUT" -> spot - leg.strike
        "CE" -> max(0.0, spot - leg.strike)
        else -> max(0.0, leg.strike - spot)
    }

    fun payoffAtExpiry(legs: List<PayoffLeg>, spot: Double): Double {
        var total = 0.0
        for (l in legs) {
            val entry = if (l.type == "FUT") 0.0 else l.premium
            total += l.side * l.qty * (legExpiryValue(l, spot) - entry)
        }
        return total
    }

    fun payoffAtTime(
        legs: List<PayoffLeg>,
        spot: Double,
        daysForward: Double = 0.0,
        ivShift: Double = 0.0,
    ): Double {
        var total = 0.0
        for (l in legs) {
            if (l.type == "FUT") {
                total += l.side * l.qty * (spot - l.strike)
                continue
            }
            val t = max(0.0, l.tYears - daysForward / 365.0)
            val iv = max(0.01, l.iv + ivShift)
            total += l.side * l.qty * (price(l.type, spot, l.strike, t, iv) - l.premium)
        }
        return total
    }

    fun strategyGreeks(legs: List<PayoffLeg>, spot: Double, ivShift: Double = 0.0): OptionGreeks {
        var d = 0.0
        var g = 0.0
        var th = 0.0
        var v = 0.0
        var rh = 0.0
        for (l in legs) {
            if (l.type == "FUT") {
                d += l.side * l.qty
                continue
            }
            val x = greeks(l.type, spot, l.strike, l.tYears, max(0.01, l.iv + ivShift))
            val mul = l.side * l.qty
            d += mul * x.delta
            g += mul * x.gamma
            th += mul * x.theta
            v += mul * x.vega
            rh += mul * x.rho
        }
        return OptionGreeks(d, g, th, v, rh)
    }

    fun analyseStrategy(
        legs: List<PayoffLeg>,
        spot: Double,
        lo: Double = spot * 0.7,
        hi: Double = spot * 1.3,
        n: Int = 800,
    ): StrategyAnalysis {
        if (legs.isEmpty() || spot <= 0.0) {
            return StrategyAnalysis(emptyList(), 0.0, 0.0, 0.0)
        }
        val xs = DoubleArray(n + 1)
        val ys = DoubleArray(n + 1)
        for (i in 0..n) {
            val x = lo + ((hi - lo) * i) / n
            xs[i] = x
            ys[i] = payoffAtExpiry(legs, x)
        }
        val breakevens = mutableListOf<Double>()
        for (i in 1..n) {
            if ((ys[i - 1] < 0.0 && ys[i] >= 0.0) || (ys[i - 1] > 0.0 && ys[i] <= 0.0)) {
                val frac = ys[i - 1] / (ys[i - 1] - ys[i])
                breakevens.add(xs[i - 1] + frac * (xs[i] - xs[i - 1]))
            }
        }
        val slopeHi = (ys[n] - ys[n - 5]) / (xs[n] - xs[n - 5])
        val slopeLo = (ys[5] - ys[0]) / (xs[5] - xs[0])
        val maxP = ys.maxOrNull() ?: 0.0
        val minP = ys.minOrNull() ?: 0.0
        val unboundedProfit = slopeHi > 1e-6 || slopeLo < -1e-6
        val unboundedLoss = slopeHi < -1e-6 || slopeLo > 1e-6

        val minOptT = legs.filter { it.type != "FUT" && it.tYears > 0.0 }.minOfOrNull { it.tYears }
        val t = max(1.0 / 365.0, minOptT ?: (7.0 / 365.0))
        val iv = legs.firstOrNull { it.type != "FUT" && it.iv > 0.0 }?.iv ?: 0.15
        val mu = (RISK_FREE - DIV_YIELD - 0.5 * iv * iv) * t
        val sd = iv * sqrt(t)
        var pop = 0.0
        for (i in 0 until n) {
            val a = xs[i]
            val b = xs[i + 1]
            if (a > 0.0 && b > 0.0 && (ys[i] + ys[i + 1]) / 2.0 > 0.0) {
                pop += cdf((ln(b / spot) - mu) / sd) - cdf((ln(a / spot) - mu) / sd)
            }
        }
        if (xs[0] > 0.0 && ys[0] > 0.0) pop += cdf((ln(xs[0] / spot) - mu) / sd)
        if (xs[n] > 0.0 && ys[n] > 0.0) pop += 1.0 - cdf((ln(xs[n] / spot) - mu) / sd)

        return StrategyAnalysis(
            breakevens = breakevens,
            maxProfit = if (unboundedProfit) Double.POSITIVE_INFINITY else maxP,
            maxLoss = if (unboundedLoss) Double.NEGATIVE_INFINITY else minP,
            pop = min(1.0, max(0.0, pop)),
        )
    }

    val templates: List<StrategyTemplate> = listOf(
        StrategyTemplate("long_straddle", "Long straddle") { _ ->
            listOf(StrategyTemplateLeg("CE", 0, 1), StrategyTemplateLeg("PE", 0, 1))
        },
        StrategyTemplate("short_straddle", "Short straddle") { _ ->
            listOf(StrategyTemplateLeg("CE", 0, -1), StrategyTemplateLeg("PE", 0, -1))
        },
        StrategyTemplate("long_strangle", "Long strangle") { w ->
            listOf(StrategyTemplateLeg("CE", w, 1), StrategyTemplateLeg("PE", -w, 1))
        },
        StrategyTemplate("short_strangle", "Short strangle") { w ->
            listOf(StrategyTemplateLeg("CE", w, -1), StrategyTemplateLeg("PE", -w, -1))
        },
        StrategyTemplate("iron_condor", "Iron condor") { w ->
            listOf(
                StrategyTemplateLeg("PE", -w, -1),
                StrategyTemplateLeg("PE", -2 * w, 1),
                StrategyTemplateLeg("CE", w, -1),
                StrategyTemplateLeg("CE", 2 * w, 1),
            )
        },
        StrategyTemplate("iron_fly", "Iron butterfly") { w ->
            listOf(
                StrategyTemplateLeg("CE", 0, -1),
                StrategyTemplateLeg("PE", 0, -1),
                StrategyTemplateLeg("CE", w, 1),
                StrategyTemplateLeg("PE", -w, 1),
            )
        },
        StrategyTemplate("bull_call", "Bull call spread") { w ->
            listOf(StrategyTemplateLeg("CE", 0, 1), StrategyTemplateLeg("CE", w, -1))
        },
        StrategyTemplate("bear_put", "Bear put spread") { w ->
            listOf(StrategyTemplateLeg("PE", 0, 1), StrategyTemplateLeg("PE", -w, -1))
        },
        StrategyTemplate("bull_put", "Bull put spread") { w ->
            listOf(StrategyTemplateLeg("PE", 0, -1), StrategyTemplateLeg("PE", -w, 1))
        },
        StrategyTemplate("bear_call", "Bear call spread") { w ->
            listOf(StrategyTemplateLeg("CE", 0, -1), StrategyTemplateLeg("CE", w, 1))
        },
        StrategyTemplate("call_fly", "Call butterfly") { w ->
            listOf(
                StrategyTemplateLeg("CE", -w, 1),
                StrategyTemplateLeg("CE", 0, -2),
                StrategyTemplateLeg("CE", w, 1),
            )
        },
        StrategyTemplate("long_call", "Long call") { _ ->
            listOf(StrategyTemplateLeg("CE", 0, 1))
        },
        StrategyTemplate("long_put", "Long put") { _ ->
            listOf(StrategyTemplateLeg("PE", 0, 1))
        },
    )
}
