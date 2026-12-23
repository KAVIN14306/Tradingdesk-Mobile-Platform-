package com.example.ui.navigation

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.api.MarketOverviewItem
import com.example.data.api.MarketStatusResponse
import com.example.data.api.QuoteTick
import com.example.data.api.TradeFundsResponse
import com.example.data.api.TradeModeResponse
import com.example.data.repository.MarketRepository
import com.example.data.repository.TradingRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ShellUiState(
    val isLoading: Boolean = false,
    val overview: List<MarketOverviewItem> = emptyList(),
    val liveQuotes: Map<String, QuoteTick> = emptyMap(),
    val marketStatus: MarketStatusResponse? = null,
    val tradeMode: TradeModeResponse? = null,
    val funds: TradeFundsResponse? = null,
    val error: String? = null,
    val isStreaming: Boolean = false,
    val showRealModeSheet: Boolean = false,
    val realModeBusy: Boolean = false,
    val realModeError: String? = null,
)

class ShellViewModel(
    private val marketRepository: MarketRepository,
    private val tradingRepository: TradingRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ShellUiState())
    val uiState: StateFlow<ShellUiState> = _uiState.asStateFlow()

    private var activeBaseUrl: String = ""
    private var sseJob: Job? = null
    private var foreground: Boolean = true

    fun startFor(baseUrl: String) {
        if (baseUrl.isBlank()) return
        activeBaseUrl = baseUrl
        refresh()
    }

    fun setForeground(isForeground: Boolean) {
        foreground = isForeground
        if (isForeground) {
            startStreamIfReady()
        } else {
            sseJob?.cancel()
            _uiState.update { it.copy(isStreaming = false) }
        }
    }

    fun refresh() {
        val url = activeBaseUrl
        if (url.isBlank()) return

        _uiState.update { it.copy(isLoading = true, error = null) }
        viewModelScope.launch {
            val overviewRes = marketRepository.getMarketOverview(url)
            val statusRes = marketRepository.getMarketStatus(url)
            val modeRes = marketRepository.getTradeMode(url)
            val fundsRes = marketRepository.getTradeFunds(url)

            val firstError = listOfNotNull(
                overviewRes.exceptionOrNull(),
                statusRes.exceptionOrNull(),
            ).firstOrNull()?.let { marketRepository.readableError(it) }

            _uiState.update { current ->
                current.copy(
                    isLoading = false,
                    overview = overviewRes.getOrDefault(current.overview),
                    marketStatus = statusRes.getOrDefault(current.marketStatus),
                    tradeMode = modeRes.getOrDefault(current.tradeMode),
                    funds = fundsRes.getOrDefault(current.funds),
                    error = firstError,
                )
            }
            startStreamIfReady()
        }
    }

    fun refreshTradeState() {
        val url = activeBaseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            val modeRes = marketRepository.getTradeMode(url)
            val fundsRes = marketRepository.getTradeFunds(url)
            _uiState.update { current ->
                current.copy(
                    tradeMode = modeRes.getOrDefault(current.tradeMode),
                    funds = fundsRes.getOrDefault(current.funds),
                )
            }
        }
    }

    fun openRealModeSheet() {
        _uiState.update { it.copy(showRealModeSheet = true, realModeError = null) }
        refreshTradeState()
    }

    fun closeRealModeSheet() {
        _uiState.update { it.copy(showRealModeSheet = false, realModeBusy = false, realModeError = null) }
    }

    fun enableRealMode(password: String, confirm: String) {
        val url = activeBaseUrl
        if (url.isBlank()) return
        _uiState.update { it.copy(realModeBusy = true, realModeError = null) }
        viewModelScope.launch {
            tradingRepository.enableRealMode(url, password, confirm)
                .onSuccess { mode ->
                    _uiState.update {
                        it.copy(
                            tradeMode = mode,
                            showRealModeSheet = false,
                            realModeBusy = false,
                            realModeError = null,
                        )
                    }
                    refreshTradeState()
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(
                            realModeBusy = false,
                            realModeError = tradingRepository.readableError(err),
                        )
                    }
                }
        }
    }

    fun switchToPaper() {
        val url = activeBaseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            tradingRepository.setTradeModePaper(url)
                .onSuccess { mode ->
                    _uiState.update { it.copy(tradeMode = mode, realModeError = null) }
                    refreshTradeState()
                }
                .onFailure { err ->
                    _uiState.update { it.copy(error = tradingRepository.readableError(err)) }
                }
        }
    }

    private fun startStreamIfReady() {
        if (!foreground || activeBaseUrl.isBlank()) return
        val ids = _uiState.value.overview.mapNotNull { it.id }.distinct()
        if (ids.isEmpty()) return

        sseJob?.cancel()
        sseJob = viewModelScope.launch {
            _uiState.update { it.copy(isStreaming = true) }
            marketRepository.streamTicks(activeBaseUrl, ids).collect { delta ->
                _uiState.update { current ->
                    current.copy(
                        liveQuotes = current.liveQuotes + delta,
                        isStreaming = true,
                    )
                }
            }
            _uiState.update { it.copy(isStreaming = false) }
        }
    }

    fun stop() {
        sseJob?.cancel()
        sseJob = null
        activeBaseUrl = ""
        _uiState.value = ShellUiState()
    }

    override fun onCleared() {
        super.onCleared()
        sseJob?.cancel()
    }
}
