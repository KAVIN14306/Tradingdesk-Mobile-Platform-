package com.example.ui.options

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.api.BasketOrderItem
import com.example.data.api.OptionChainResponse
import com.example.data.api.OptionLegQuote
import com.example.data.api.PlaceOrderRequest
import com.example.data.api.QuoteTick
import com.example.data.api.UnderlyingItem
import com.example.data.repository.MarketRepository
import com.example.data.repository.OptionsRepository
import com.example.data.repository.TradingRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class ChainViewMode { TABLE, OI, OI_CHANGE }
enum class ChainInteractionMode { STANDARD, INSTANT, BASKET }

enum class ChainColumn(val label: String) {
    BUILDUP("Buildup"),
    VOL("Vol"),
    IV("IV"),
    OI("OI / Δ"),
    DELTA("Δ"),
    THETA("Θ"),
    GAMMA("Γ"),
    VEGA("ν"),
}

data class ChainColumnConfig(
    val column: ChainColumn,
    val enabled: Boolean,
)

data class ChainSettings(
    val interactionMode: ChainInteractionMode = ChainInteractionMode.STANDARD,
    val perLot: Boolean = false,
    val showMsr: Boolean = true,
    val highlightOi: Boolean = true,
    val highlightVol: Boolean = true,
    val highlightIv: Boolean = true,
    val showOh: Boolean = false,
    val showOl: Boolean = false,
    val activeOnly: Boolean = false,
    val columns: List<ChainColumnConfig> = listOf(
        ChainColumnConfig(ChainColumn.BUILDUP, true),
        ChainColumnConfig(ChainColumn.VOL, true),
        ChainColumnConfig(ChainColumn.DELTA, false),
        ChainColumnConfig(ChainColumn.THETA, false),
        ChainColumnConfig(ChainColumn.IV, true),
        ChainColumnConfig(ChainColumn.OI, true),
        ChainColumnConfig(ChainColumn.GAMMA, false),
        ChainColumnConfig(ChainColumn.VEGA, false),
    ),
)

data class BasketLeg(
    val id: String,
    val symbol: String,
    val strike: Double,
    val optionType: String, // "CE" or "PE"
    val lot: Int,
    val ltp: Double,
    val side: String = "BUY",
    val lots: Int = 1,
)

data class ChainUiState(
    val underlyingKey: String = "NIFTY",
    val underlyingName: String = "Nifty 50",
    val expiry: String? = null,
    val range: Int = 10,
    val viewMode: ChainViewMode = ChainViewMode.TABLE,
    val settings: ChainSettings = ChainSettings(),
    val chain: OptionChainResponse? = null,
    val liveQuotes: Map<String, QuoteTick> = emptyMap(),
    val basket: List<BasketLeg> = emptyList(),
    val instantLots: Int = 1,
    val isLoading: Boolean = false,
    val busy: Boolean = false,
    val error: String? = null,
    val message: String? = null,
)

class ChainViewModel(
    private val optionsRepository: OptionsRepository,
    private val marketRepository: MarketRepository,
    private val tradingRepository: TradingRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ChainUiState())
    val uiState: StateFlow<ChainUiState> = _uiState.asStateFlow()

    private var baseUrl: String = ""
    private var pollJob: Job? = null
    private var sseJob: Job? = null
    private var streamKey: String = ""
    private var active = false

    fun attach(serverBaseUrl: String) {
        if (serverBaseUrl.isBlank()) return
        baseUrl = serverBaseUrl
        active = true
        startPolling()
    }

    fun detach() {
        active = false
        pollJob?.cancel()
        pollJob = null
        sseJob?.cancel()
        sseJob = null
        streamKey = ""
    }

    fun stop() {
        detach()
        baseUrl = ""
        _uiState.value = ChainUiState()
    }

    fun selectUnderlying(item: UnderlyingItem) {
        _uiState.update {
            it.copy(
                underlyingKey = item.key,
                underlyingName = item.name,
                expiry = null,
                chain = null,
                basket = emptyList(),
                liveQuotes = emptyMap(),
                error = null,
            )
        }
        streamKey = ""
        startPolling()
    }

    fun selectExpiry(expiry: String) {
        _uiState.update {
            it.copy(
                expiry = expiry,
                basket = emptyList(),
                error = null,
            )
        }
        streamKey = ""
        startPolling()
    }

    fun selectRange(range: Int) {
        _uiState.update { it.copy(range = range) }
        streamKey = ""
        startPolling()
    }

    fun selectViewMode(mode: ChainViewMode) {
        _uiState.update { it.copy(viewMode = mode) }
    }

    fun updateSettings(settings: ChainSettings) {
        _uiState.update { it.copy(settings = settings) }
    }

    fun togglePerLot() {
        _uiState.update { it.copy(settings = it.settings.copy(perLot = !it.settings.perLot)) }
    }

    fun toggleBuildup() {
        _uiState.update { current ->
            val cols = current.settings.columns.map {
                if (it.column == ChainColumn.BUILDUP) it.copy(enabled = !it.enabled) else it
            }
            current.copy(settings = current.settings.copy(columns = cols))
        }
    }

    fun setInstantLots(lots: Int) {
        _uiState.update { it.copy(instantLots = lots.coerceIn(1, 500)) }
    }

    fun toggleBasket(strike: Double, optionType: String, leg: OptionLegQuote) {
        _uiState.update { current ->
            val exists = current.basket.any { it.id == leg.id }
            val next = if (exists) {
                current.basket.filterNot { it.id == leg.id }
            } else {
                current.basket + BasketLeg(
                    id = leg.id,
                    symbol = leg.symbol,
                    strike = strike,
                    optionType = optionType,
                    lot = leg.lot.coerceAtLeast(1),
                    ltp = leg.ltp,
                )
            }
            current.copy(basket = next)
        }
    }

    fun updateBasketSide(id: String, side: String) {
        _uiState.update { current ->
            current.copy(basket = current.basket.map { if (it.id == id) it.copy(side = side) else it })
        }
    }

    fun updateBasketLots(id: String, lots: Int) {
        _uiState.update { current ->
            current.copy(
                basket = current.basket.map { if (it.id == id) it.copy(lots = lots.coerceIn(1, 500)) else it },
            )
        }
    }

    fun removeBasketItem(id: String) {
        _uiState.update { current ->
            current.copy(basket = current.basket.filterNot { it.id == id })
        }
    }

    fun clearBasket() {
        _uiState.update { it.copy(basket = emptyList()) }
    }

    fun clearMessage() {
        _uiState.update { it.copy(message = null) }
    }

    fun refreshNow() {
        if (baseUrl.isBlank()) return
        viewModelScope.launch { fetchOnce() }
    }

    fun placeInstantOrder(leg: OptionLegQuote, side: String, isReal: Boolean) {
        val url = baseUrl
        if (url.isBlank()) return
        val lots = _uiState.value.instantLots
        val qty = lots * leg.lot.coerceAtLeast(1)
        _uiState.update { it.copy(busy = true, error = null) }
        viewModelScope.launch {
            tradingRepository.placeOrder(
                url,
                PlaceOrderRequest(instId = leg.id, side = side, qty = qty, type = "MARKET"),
            ).onSuccess {
                val msg = if (isReal) {
                    "REAL order sent: $side $qty ${leg.symbol}"
                } else {
                    "${if (side == "BUY") "Bought" else "Sold"} $qty ${leg.symbol}"
                }
                _uiState.update { it.copy(busy = false, message = msg) }
            }.onFailure { err ->
                _uiState.update { it.copy(busy = false, error = tradingRepository.readableError(err)) }
            }
        }
    }

    fun executeBasket(isReal: Boolean, onDone: () -> Unit = {}) {
        val url = baseUrl
        val items = _uiState.value.basket
        if (url.isBlank() || items.isEmpty()) return
        _uiState.update { it.copy(busy = true, error = null) }
        viewModelScope.launch {
            val orders = items.map { BasketOrderItem(instId = it.id, side = it.side, qty = it.lots * it.lot) }
            optionsRepository.placeBasket(url, orders)
                .onSuccess {
                    val msg = if (isReal) {
                        "Sent ${orders.size} REAL orders"
                    } else {
                        "Placed ${orders.size} paper orders"
                    }
                    _uiState.update { it.copy(busy = false, basket = emptyList(), message = msg) }
                    onDone()
                }
                .onFailure { err ->
                    _uiState.update { it.copy(busy = false, error = optionsRepository.readableError(err)) }
                }
        }
    }

    private fun startPolling() {
        pollJob?.cancel()
        pollJob = viewModelScope.launch {
            if (_uiState.value.chain == null) {
                _uiState.update { it.copy(isLoading = true, error = null) }
            }
            while (active) {
                fetchOnce()
                delay(2_500L)
            }
        }
    }

    private suspend fun fetchOnce() {
        val url = baseUrl
        if (url.isBlank()) return
        val s = _uiState.value
        optionsRepository.getOptionChain(url, s.underlyingKey, s.expiry, s.range)
            .onSuccess { resp ->
                _uiState.update { current ->
                    current.copy(
                        chain = resp,
                        expiry = current.expiry ?: resp.expiry,
                        isLoading = false,
                        error = null,
                    )
                }
                ensureStream(url, resp)
            }
            .onFailure { err ->
                _uiState.update {
                    it.copy(isLoading = false, error = optionsRepository.readableError(err))
                }
            }
    }

    private fun ensureStream(url: String, resp: OptionChainResponse) {
        if (!active) return
        val key = "${resp.underlying.key}|${resp.expiry}|${resp.rows.size}"
        if (key == streamKey && sseJob?.isActive == true) return
        streamKey = key
        val ids = buildList {
            resp.underlying.id?.let { add(it) }
            resp.rows.forEach { r ->
                r.CE?.id?.takeIf { it.isNotBlank() }?.let { add(it) }
                r.PE?.id?.takeIf { it.isNotBlank() }?.let { add(it) }
            }
        }.distinct().take(180)
        if (ids.isEmpty()) return

        sseJob?.cancel()
        sseJob = viewModelScope.launch {
            marketRepository.streamTicks(url, ids).collect { delta ->
                _uiState.update { current ->
                    current.copy(liveQuotes = current.liveQuotes + delta)
                }
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        detach()
    }
}
