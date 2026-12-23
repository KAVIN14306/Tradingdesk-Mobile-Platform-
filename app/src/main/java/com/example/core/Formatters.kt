package com.example.core

import java.text.NumberFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.abs

object Formatters {
    private val inLocale = Locale.forLanguageTag("en-IN")
    private val istZone = TimeZone.getTimeZone("Asia/Kolkata")

    fun number(value: Double?, decimals: Int = 2): String {
        if (value == null || value.isNaN() || value.isInfinite()) return "—"
        val safeDec = decimals.coerceAtLeast(0)
        val sign = if (value < 0) "-" else ""
        val formatted = String.format(Locale.US, "%.${safeDec}f", abs(value))
        val dotIdx = formatted.indexOf('.')
        val intPart = if (dotIdx >= 0) formatted.substring(0, dotIdx) else formatted
        val fracPart = if (dotIdx >= 0) formatted.substring(dotIdx) else ""
        val grouped = if (intPart.length <= 3) {
            intPart
        } else {
            val last3 = intPart.takeLast(3)
            val rest = intPart.dropLast(3)
            val sb = StringBuilder()
            var count = 0
            for (i in rest.length - 1 downTo 0) {
                sb.append(rest[i])
                count++
                if (count == 2 && i > 0) {
                    sb.append(',')
                    count = 0
                }
            }
            "${sb.reverse()},$last3"
        }
        return "$sign$grouped$fracPart"
    }

    fun rupees(value: Double?, decimals: Int = 0, signed: Boolean = false): String {
        if (value == null || value.isNaN() || value.isInfinite()) return "—"
        val prefix = when {
            value < 0 -> "-₹"
            signed && value > 0 -> "+₹"
            else -> "₹"
        }
        return prefix + number(abs(value), decimals)
    }

    fun pct(value: Double?, decimals: Int = 2, signed: Boolean = true): String {
        if (value == null || value.isNaN() || value.isInfinite()) return "—"
        val sign = when {
            signed && value > 0 -> "+"
            value < 0 -> "-"
            else -> ""
        }
        return "$sign${number(abs(value), decimals)}%"
    }

    /** Formats an epoch timestamp in seconds into IST date/time. */
    fun istDateTime(epochSec: Long?): String {
        if (epochSec == null || epochSec <= 0L) return "—"
        val sdf = SimpleDateFormat("dd MMM yyyy, HH:mm", inLocale).apply {
            timeZone = istZone
        }
        return sdf.format(Date(epochSec * 1000L))
    }

    fun istTime(epochSec: Long?): String {
        if (epochSec == null || epochSec <= 0L) return "—"
        val sdf = SimpleDateFormat("HH:mm:ss", inLocale).apply {
            timeZone = istZone
        }
        return sdf.format(Date(epochSec * 1000L))
    }

    /** Formats large quantities/OI in Indian compact notation (K / L / Cr). */
    fun compact(value: Double?): String {
        if (value == null || value.isNaN() || value.isInfinite()) return "—"
        val a = abs(value)
        val sign = if (value < 0) "-" else ""
        return when {
            a >= 1e7 -> "$sign${number(a / 1e7, if (a >= 1e8) 1 else 2)}Cr"
            a >= 1e5 -> "$sign${number(a / 1e5, if (a >= 1e6) 1 else 2)}L"
            a >= 1e3 -> "$sign${number(a / 1e3, if (a >= 1e4) 0 else 1)}K"
            else -> "$sign${number(a, 0)}"
        }
    }

    /** Formats ISO expiry YYYY-MM-DD as "29 Dec" (or "29 Dec 27" if another year). */
    fun fmtExpiry(isoDate: String?): String {
        if (isoDate.isNullOrBlank()) return "—"
        return runCatching {
            val parser = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = istZone }
            val date = parser.parse(isoDate) ?: return isoDate
            val outFmt = SimpleDateFormat("dd MMM", inLocale).apply { timeZone = istZone }
            outFmt.format(date)
        }.getOrDefault(isoDate)
    }

    /** Formats strike price without unnecessary trailing .0. */
    fun strike(value: Double?): String {
        if (value == null || value.isNaN() || value.isInfinite()) return "—"
        val rounded = kotlin.math.round(value)
        return if (abs(value - rounded) < 1e-6) rounded.toLong().toString() else number(value, 2)
    }
}
