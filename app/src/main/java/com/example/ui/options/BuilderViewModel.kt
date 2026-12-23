package com.example.ui.options

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.core.BlackScholes
import com.example.core.OptionGreeks
import com.example.core.PayoffLeg
import com.example.core.StrategyAnalysis
import com.example.core.StrategyTemplate
import com.example.data.api.BasketOrderItem
import com.example.data.api.RequiredFundsItem
import com.example.data.api.RequiredFundsResponse
import com.example.data.api.StrategyLegRequest
import com.example.data.api.StrategyLegsResponse
import com.example.data.api.UnderlyingItem
import com.example.data.repository.OptionsRepository
import com.example.data.repository.TradingRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round

data class EditableLeg(
    val id: String = UUID.randomUUID().toString().take(8),
    val type: String = "CE", // "CE", "PE", "FUT"
    val strike: Double = 25000.0,
    val expiry: String = "",
    val side: Int = 1, // +1 Buy, -1 Sell
    val lots: Int = 1,
    val customPremium: Double? = null,
)

data class PayoffCurveData(
    val spot: Double,
    val lo: Double,
    val hi: Double,
    val xs: List<Double>,
    val expiryYs: List<Double>,
    val todayYs: List<Double>,
    val futureYs: List<Double>?,
    val analysis: StrategyAnalysis,
    val greeks: OptionGreeks,
    val netPremium: Double,
    val valueNow: Double,
    val maxDays: Double,
    val minDays: Double,
)

data class BuilderSeedLeg(
    val type: String,
    val strike: Double,
    val expiry: String,
    val side: Int,
    val lots: Int = 1,
)

data class BuilderUiState(
    val underlyingKey: String = "NIFTY",
    val underlyingName: String = "Nifty 50",
    val expiries: List<String> = emptyList(),
    val legs: List<EditableLeg> = emptyList(),
    val priced: StrategyLegsResponse? = null,
    val widthSteps: Int = 2,
    val daysForward: Double = 0.0,
    val ivShiftPts: Double = 0.0,
    val rangePct: Int = 7,
    val isPlayingDecay: Boolean = false,
    val payoff: PayoffCurveData? = null,
    val funds: RequiredFundsResponse? = null,
    val fundsError: Boolean = false,
    val isPricing: Boolean = false,
    val busy: Boolean = false,
    val error: String? = null,
    val message: String? = null,
)

class BuilderViewModel(
    private val optionsRepository: OptionsRepository,
    private val tradingRepository: TradingRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(BuilderUiState())
    val uiState: StateFlow<BuilderUiState> = _uiState.asStateFlow()

    private var baseUrl: String = ""
    private var priceJob: Job? = null
    private var fundsJob: Job? = null
    private var playJob: Job? = null
    private var pendingSeed: Triple<String, String, List<BuilderSeedLeg>>? = null

    fun attach(serverBaseUrl: String) {
        if (serverBaseUrl.isBlank()) return
        baseUrl = serverBaseUrl
        val seed = pendingSeed
        if (seed != null) {
            pendingSeed = null
            applySeed(seed.first, seed.second, seed.third)
        } else {
            loadExpiriesAndSpot()
        }
    }

    fun stop() {
        priceJob?.cancel()
        fundsJob?.cancel()
        playJob?.cancel()
        pendingSeed = null
        baseUrl = ""
        _uiState.value = BuilderUiState()
    }

    fun queueSeedFromChain(underlyingKey: String, underlyingName: String, legs: List<BuilderSeedLeg>) {
        pendingSeed = Triple(underlyingKey, underlyingName, legs)
        if (baseUrl.isNotBlank()) {
            val seed = pendingSeed
            pendingSeed = null
            if (seed != null) applySeed(seed.first, seed.second, seed.third)
        }
    }

    private fun applySeed(key: String, name: String, seedLegs: List<BuilderSeedLeg>) {
        playJob?.cancel()
        _uiState.update {
            it.copy(
                underlyingKey = key,
                underlyingName = name,
                isPlayingDecay = false,
                daysForward = 0.0,
                legs = seedLegs.map { l ->
                    EditableLeg(
                        type = l.type,
                        strike = l.strike,
                        expiry = l.expiry,
                        side = l.side,
                        lots = l.lots.coerceAtLeast(1),
                    )
                },
                priced = null,
                payoff = null,
                error = null,
            )
        }
        loadExpiriesAndSpot(preserveLegs = true)
    }

    fun selectUnderlying(item: UnderlyingItem) {
        playJob?.cancel()
        _uiState.update {
            it.copy(
                underlyingKey = item.key,
                underlyingName = item.name,
                legs = emptyList(),
                priced = null,
                payoff = null,
                funds = null,
                isPlayingDecay = false,
                daysForward = 0.0,
                error = null,
            )
        }
        loadExpiriesAndSpot()
    }

    fun setWidthSteps(steps: Int) {
        _uiState.update { it.copy(widthSteps = steps.coerceIn(1, 20)) }
    }

    fun applyTemplate(template: StrategyTemplate) {
        val url = baseUrl
        if (url.isBlank()) return
        playJob?.cancel()
        _uiState.update { it.copy(isPlayingDecay = false, daysForward = 0.0, error = null) }
        viewModelScope.launch {
            var spot = _uiState.value.priced?.spot ?: 0.0
            var step = _uiState.value.priced?.step ?: 50.0
            var exps = _uiState.value.expiries
            if (exps.isEmpty()) {
                optionsRepository.getExpiries(url, _uiState.value.underlyingKey)
                    .onSuccess { exps = it.expiries }
            }
            if (spot <= 0.0) {
                optionsRepository.priceStrategyLegs(url, _uiState.value.underlyingKey, emptyList())
                    .onSuccess {
                        spot = it.spot
                        step = it.step
                        _uiState.update { st -> st.copy(priced = it) }
                    }
                    .onFailure { err ->
                        _uiState.update { st -> st.copy(error = optionsRepository.readableError(err)) }
                        return@launch
                    }
            }
            val exp = exps.firstOrNull() ?: return@launch
            val atm = round(spot / step) * step
            val w = _uiState.value.widthSteps
            val builtLegs = template.build(w).map { tl ->
                EditableLeg(
                    type = tl.type,
                    strike = atm + tl.offsetSteps * step,
                    expiry = exp,
                    side = tl.side,
                    lots = tl.lots,
                )
            }
            _uiState.update { it.copy(expiries = exps, legs = builtLegs) }
            schedulePricing(immediate = true)
        }
    }

    fun addLeg() {
        val s = _uiState.value
        val exp = s.expiries.firstOrNull().orEmpty()
        if (exp.isBlank()) return
        val step = s.priced?.step ?: 50.0
        val spot = s.priced?.spot ?: 25000.0
        val atm = round(spot / step) * step
        _uiState.update {
            it.copy(legs = it.legs + EditableLeg(type = "CE", strike = atm, expiry = exp, side = 1, lots = 1))
        }
        schedulePricing(immediate = true)
    }

    fun updateLeg(updated: EditableLeg, repriceNeeded: Boolean) {
        _uiState.update { current ->
            current.copy(legs = current.legs.map { if (it.id == updated.id) updated else it })
        }
        if (repriceNeeded) {
            schedulePricing(immediate = false)
        } else {
            recomputePayoffAndFunds()
        }
    }

    fun removeLeg(legId: String) {
        _uiState.update { current ->
            val next = current.legs.filterNot { it.id == legId }
            current.copy(
                legs = next,
                priced = if (next.isEmpty()) current.priced?.copy(legs = emptyList()) else current.priced,
                payoff = if (next.isEmpty()) null else current.payoff,
                funds = if (next.isEmpty()) null else current.funds,
            )
        }
        if (_uiState.value.legs.isNotEmpty()) schedulePricing(immediate = true)
    }

    fun clearLegs() {
        playJob?.cancel()
        _uiState.update {
            it.copy(
                legs = emptyList(),
                payoff = null,
                funds = null,
                isPlayingDecay = false,
                daysForward = 0.0,
            )
        }
    }

    fun setDaysForward(days: Double) {
        playJob?.cancel()
        _uiState.update {
            val maxD = it.payoff?.minDays ?: 0.0
            it.copy(isPlayingDecay = false, daysForward = days.coerceIn(0.0, max(0.0, maxD)))
        }
        recomputePayoff()
    }

    fun setIvShift(pts: Double) {
        _uiState.update { it.copy(ivShiftPts = pts.coerceIn(-10.0, 10.0)) }
        recomputePayoff()
    }

    fun setRangePct(pct: Int) {
        _uiState.update { it.copy(rangePct = pct.coerceIn(2, 20)) }
        recomputePayoff()
    }

    fun toggleTimeDecayPlayback() {
        val current = _uiState.value
        val maxD = current.payoff?.minDays ?: 0.0
        if (maxD <= 0.05) return
        if (current.isPlayingDecay) {
            playJob?.cancel()
            _uiState.update { it.copy(isPlayingDecay = false) }
            return
        }
        if (current.daysForward >= maxD - 0.05) {
            _uiState.update { it.copy(daysForward = 0.0) }
        }
        _uiState.update { it.copy(isPlayingDecay = true) }
        playJob = viewModelScope.launch {
            while (true) {
                delay(80L)
                val st = _uiState.value
                val next = st.daysForward + maxD / 40.0
                if (next >= maxD) {
                    _uiState.update { it.copy(daysForward = maxD, isPlayingDecay = false) }
                    recomputePayoff()
                    break
                } else {
                    _uiState.update { it.copy(daysForward = next) }
                    recomputePayoff()
                }
            }
        }
    }

    fun clearMessage() {
        _uiState.update { it.copy(message = null) }
    }

    fun placeAllLegs(isReal: Boolean, onPlaced: () -> Unit = {}) {
        val url = baseUrl
        val s = _uiState.value
        val priced = s.priced ?: return
        val orders = priced.legs.mapIndexedNotNull { i, p ->
            val leg = s.legs.getOrNull(i) ?: return@mapIndexedNotNull null
            if (leg.type == "FUT" || p.instId.isNullOrBlank()) null
            else BasketOrderItem(
                instId = p.instId,
                side = if (leg.side > 0) "BUY" else "SELL",
                qty = p.qty,
            )
        }
        if (url.isBlank() || orders.isEmpty()) return
        _uiState.update { it.copy(busy = true, error = null) }
        viewModelScope.launch {
            optionsRepository.placeBasket(url, orders)
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            busy = false,
                            message = if (isReal) {
                                "Sent ${orders.size} REAL strategy orders"
                            } else {
                                "Placed ${orders.size} strategy legs in paper account"
                            },
                        )
                    }
                    onPlaced()
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(busy = false, error = optionsRepository.readableError(err))
                    }
                }
        }
    }

    private fun loadExpiriesAndSpot(preserveLegs: Boolean = false) {
        val url = baseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            optionsRepository.getExpiries(url, _uiState.value.underlyingKey)
                .onSuccess { resp ->
                    _uiState.update { it.copy(expiries = resp.expiries) }
                }
            if (preserveLegs && _uiState.value.legs.isNotEmpty()) {
                schedulePricing(immediate = true)
            } else {
                optionsRepository.priceStrategyLegs(url, _uiState.value.underlyingKey, emptyList())
                    .onSuccess { p -> _uiState.update { it.copy(priced = p) } }
            }
        }
    }

    private fun schedulePricing(immediate: Boolean) {
        val url = baseUrl
        if (url.isBlank()) return
        priceJob?.cancel()
        priceJob = viewModelScope.launch {
            if (!immediate) delay(320L)
            val s = _uiState.value
            if (s.legs.isEmpty()) return@launch
            _uiState.update { it.copy(isPricing = true, error = null) }
            val req = s.legs.map {
                StrategyLegRequest(
                    type = it.type,
                    strike = it.strike,
                    expiry = it.expiry,
                    side = it.side,
                    lots = it.lots,
                )
            }
            optionsRepository.priceStrategyLegs(url, s.underlyingKey, req)
                .onSuccess { resp ->
                    _uiState.update { it.copy(priced = resp, isPricing = false) }
                    recomputePayoffAndFunds()
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isPricing = false, error = optionsRepository.readableError(err))
                    }
                }
        }
    }

    private fun recomputePayoffAndFunds() {
        recomputePayoff()
        scheduleFundsCheck()
    }

    private fun recomputePayoff() {
        val s = _uiState.value
        val priced = s.priced ?: return
        if (s.legs.isEmpty() || s.legs.size != priced.legs.size || priced.spot <= 0.0) {
            _uiState.update { it.copy(payoff = null) }
            return
        }
        val atmIv = priced.legs.firstOrNull { it.iv != null && it.iv > 0.0 }?.iv ?: 0.15
        val modelLegs = priced.legs.mapIndexed { i, p ->
            val l = s.legs[i]
            PayoffLeg(
                type = l.type,
                strike = if (l.type == "FUT") priced.spot else p.strike,
                side = l.side,
                qty = p.qty,
                premium = l.customPremium ?: (p.ltp ?: 0.0),
                iv = p.iv ?: atmIv,
                tYears = p.T,
            )
        }
        val maxDays = modelLegs.maxOfOrNull { it.tYears * 365.0 } ?: 0.0
        val minOptDays = modelLegs.filter { it.type != "FUT" }.minOfOrNull { it.tYears * 365.0 } ?: 0.0
        val safeDays = min(s.daysForward, max(0.0, floor(minOptDays * 10.0) / 10.0))

        val spot = priced.spot
        val lo = spot * (1.0 - s.rangePct / 100.0)
        val hi = spot * (1.0 + s.rangePct / 100.0)
        val n = 180
        val xs = List(n + 1) { i -> lo + ((hi - lo) * i) / n }
        val ivShift = s.ivShiftPts / 100.0
        val expYs = xs.map { BlackScholes.payoffAtExpiry(modelLegs, it) }
        val t0Ys = xs.map { BlackScholes.payoffAtTime(modelLegs, it, 0.0, ivShift) }
        val futureYs = if (safeDays > 0.01) {
            xs.map { BlackScholes.payoffAtTime(modelLegs, it, safeDays, ivShift) }
        } else null

        val analysis = BlackScholes.analyseStrategy(
            legs = modelLegs,
            spot = spot,
            lo = spot * 0.7,
            hi = spot * 1.3,
            n = 900,
        )
        val greeks = BlackScholes.strategyGreeks(modelLegs, spot, ivShift)
        val netPremium = modelLegs.sumOf { -it.side * it.qty * (if (it.type == "FUT") 0.0 else it.premium) }
        val valueNow = BlackScholes.payoffAtTime(modelLegs, spot, safeDays, ivShift)

        _uiState.update {
            it.copy(
                daysForward = safeDays,
                payoff = PayoffCurveData(
                    spot = spot,
                    lo = lo,
                    hi = hi,
                    xs = xs,
                    expiryYs = expYs,
                    todayYs = t0Ys,
                    futureYs = futureYs,
                    analysis = analysis,
                    greeks = greeks,
                    netPremium = netPremium,
                    valueNow = valueNow,
                    maxDays = maxDays,
                    minDays = minOptDays,
                ),
            )
        }
    }

    private fun scheduleFundsCheck() {
        val url = baseUrl
        if (url.isBlank()) return
        fundsJob?.cancel()
        fundsJob = viewModelScope.launch {
            delay(320L)
            val s = _uiState.value
            val priced = s.priced ?: return@launch
            val items = priced.legs.mapIndexedNotNull { i, p ->
                val leg = s.legs.getOrNull(i) ?: return@mapIndexedNotNull null
                val instId = p.instId ?: return@mapIndexedNotNull null
                if (leg.type == "FUT") null
                else RequiredFundsItem(
                    instId = instId,
                    side = if (leg.side > 0) "BUY" else "SELL",
                    qty = p.qty,
                    price = leg.customPremium ?: p.ltp,
                )
            }
            if (items.isEmpty()) {
                _uiState.update { it.copy(funds = null, fundsError = false) }
                return@launch
            }
            tradingRepository.getRequiredFunds(url, items)
                .onSuccess { res -> _uiState.update { it.copy(funds = res, fundsError = false) } }
                .onFailure { _uiState.update { it.copy(fundsError = true) } }
        }
    }

    override fun onCleared() {
        super.onCleared()
        priceJob?.cancel()
        fundsJob?.cancel()
        playJob?.cancel()
    }
}
