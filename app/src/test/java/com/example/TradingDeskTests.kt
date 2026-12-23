package com.example

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import com.example.core.BlackScholes
import com.example.core.Formatters
import com.example.core.ServerUrlResult
import com.example.core.ServerUrlValidator
import com.example.data.repository.SavedPineScriptsStore
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.math.abs
import kotlin.math.exp

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class TradingDeskTests {

    @Test
    fun `server url validator enforces https in release mode and rejects bad urls`() {
        val valid = ServerUrlValidator.normalizeAndValidate("https://desk.example.com/", allowHttp = false)
        assertTrue(valid is ServerUrlResult.Valid)
        assertEquals("https://desk.example.com", (valid as ServerUrlResult.Valid).normalizedUrl)
        assertEquals("https://desk.example.com/", ServerUrlValidator.toRetrofitBaseUrl(valid.normalizedUrl))

        assertTrue(ServerUrlValidator.normalizeAndValidate("http://desk.example.com", allowHttp = false) is ServerUrlResult.Invalid)
        assertTrue(ServerUrlValidator.normalizeAndValidate("https://user:pass@desk.example.com", allowHttp = true) is ServerUrlResult.Invalid)
        assertTrue(ServerUrlValidator.normalizeAndValidate("https://desk.example.com?token=abc", allowHttp = true) is ServerUrlResult.Invalid)
        assertTrue(ServerUrlValidator.normalizeAndValidate("ftp://desk.example.com", allowHttp = true) is ServerUrlResult.Invalid)
        assertTrue(ServerUrlValidator.normalizeAndValidate("", allowHttp = true) is ServerUrlResult.Invalid)
    }

    @Test
    fun `formatters render indian rupees and compact sizes accurately`() {
        assertEquals("+₹1,25,000", Formatters.rupees(125000.0, decimals = 0, signed = true))
        assertEquals("-₹500", Formatters.rupees(-500.0, decimals = 0, signed = true))
        assertEquals("₹0", Formatters.rupees(0.0, decimals = 0, signed = false))
        assertEquals("1.50Cr", Formatters.compact(15_000_000.0))
        assertEquals("2.50L", Formatters.compact(250_000.0))
        assertEquals("24500", Formatters.strike(24500.0))
    }

    @Test
    fun `black scholes satisfies put call parity and valid greeks`() {
        val spot = 24500.0
        val strike = 24500.0
        val tYears = 14.0 / 365.0
        val sigma = 0.14
        val r = BlackScholes.RISK_FREE
        val q = BlackScholes.DIV_YIELD

        val call = BlackScholes.price("CE", spot, strike, tYears, sigma, r, q)
        val put = BlackScholes.price("PE", spot, strike, tYears, sigma, r, q)
        val rhs = spot * exp(-q * tYears) - strike * exp(-r * tYears)
        assertTrue("Expected put-call parity", abs((call - put) - rhs) < 0.05)

        val cg = BlackScholes.greeks("CE", spot, strike, tYears, sigma, r, q)
        val pg = BlackScholes.greeks("PE", spot, strike, tYears, sigma, r, q)
        assertTrue(cg.delta in 0.45..0.60)
        assertTrue(pg.delta in -0.55..-0.40)
        assertTrue(cg.gamma > 0.0 && cg.vega > 0.0 && cg.theta < 0.0)
    }

    @Test
    fun `saved pine scripts store supports save overwrite load and delete`() = runTest {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val store = SavedPineScriptsStore(context)

        val afterSave = store.save("EMA Test", "strategy", "//@version=5\nstrategy('EMA Test')")
        assertTrue(afterSave.any { it.name == "EMA Test" && it.kind == "strategy" })

        val id = afterSave.first { it.name == "EMA Test" }.id
        val updated = store.save("EMA Test", "strategy", "//@version=5\nstrategy('EMA Test v2')")
        assertEquals(1, updated.count { it.name == "EMA Test" && it.kind == "strategy" })
        assertTrue(updated.first { it.id == id }.source.contains("v2"))

        val afterDelete = store.delete(id)
        assertTrue(afterDelete.none { it.id == id })
    }
}
