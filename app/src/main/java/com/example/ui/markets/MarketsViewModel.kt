package com.example.ui.markets

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.api.QuoteTick
import com.example.data.api.SearchInstrumentItem
import com.example.data.repository.MarketRepository
import com.example.data.repository.TradingRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class MarketsTab { WATCHLIST, BROWSE }

data class MarketsUiState(
    val tab: MarketsTab = MarketsTab.WATCHLIST,
    val query: String = "",
    val exchange: String = "All",
    val watchlistIds: Set<String> = emptySet(),
    val watchlistItems: List<SearchInstrumentItem> = emptyList(),
    val searchResults: List<SearchInstrumentItem> = emptyList(),
    val quotes: Map<String, QuoteTick> = emptyMap(),
    val isLoading: Boolean = false,
    val error: String? = null,
    val message: String? = null,
)

class MarketsViewModel(
    private val marketRepository: MarketRepository,
    private val tradingRepository: TradingRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(MarketsUiState())
    val uiState: StateFlow<MarketsUiState> = _uiState.asStateFlow()

    private var baseUrl: String = ""
    private var searchJob: Job? = null
    private var sseJob: Job? = null
    private var active: Boolean = false

    fun attach(serverBaseUrl: String) {
        if (serverBaseUrl.isBlank()) return
        baseUrl = serverBaseUrl
        active = true
        loadWatchlist()
        if (_uiState.value.tab == MarketsTab.BROWSE) runSearch(immediate = true)
    }

    fun detach() {
        active = false
        sseJob?.cancel()
        sseJob = null
    }

    fun stop() {
        active = false
        searchJob?.cancel()
        searchJob = null
        sseJob?.cancel()
        sseJob = null
        baseUrl = ""
        _uiState.value = MarketsUiState()
    }

    fun selectTab(tab: MarketsTab) {
        _uiState.update { it.copy(tab = tab, error = null) }
        if (tab == MarketsTab.BROWSE) {
            runSearch(immediate = true)
        } else {
            refreshQuotesAndStream()
        }
    }

    fun onQueryChange(q: String) {
        _uiState.update { it.copy(query = q) }
        if (_uiState.value.tab == MarketsTab.BROWSE) {
            runSearch(immediate = false)
        }
    }

    fun onExchangeSelect(exch: String) {
        _uiState.update { it.copy(exchange = exch) }
        if (_uiState.value.tab == MarketsTab.BROWSE) {
            runSearch(immediate = true)
        }
    }

    fun clearMessage() {
        _uiState.update { it.copy(message = null) }
    }

    fun refresh() {
        if (_uiState.value.tab == MarketsTab.WATCHLIST) loadWatchlist()
        else runSearch(immediate = true)
    }

    private fun loadWatchlist() {
        val url = baseUrl
        if (url.isBlank()) return
        _uiState.update { it.copy(isLoading = true, error = null) }
        viewModelScope.launch {
            tradingRepository.getWatchlist(url)
                .onSuccess { res ->
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            watchlistIds = res.ids.toSet(),
                            watchlistItems = res.items,
                        )
                    }
                    refreshQuotesAndStream()
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isLoading = false, error = tradingRepository.readableError(err))
                    }
                }
        }
    }

    private fun runSearch(immediate: Boolean) {
        val url = baseUrl
        if (url.isBlank()) return
        searchJob?.cancel()
        searchJob = viewModelScope.launch {
            if (!immediate) delay(250)
            _uiState.update { it.copy(isLoading = true, error = null) }
            val s = _uiState.value
            tradingRepository.search(url, s.query, s.exchange)
                .onSuccess { items ->
                    _uiState.update { it.copy(isLoading = false, searchResults = items) }
                    refreshQuotesAndStream()
                }
                .onFailure { err ->
                    _uiState.update {
                        it.copy(isLoading = false, error = tradingRepository.readableError(err))
                    }
                }
        }
    }

    fun toggleWatchlist(item: SearchInstrumentItem) {
        val url = baseUrl
        if (url.isBlank()) return
        val current = _uiState.value.watchlistIds
        val removing = item.id in current
        val nextIds = if (removing) current - item.id else current + item.id

        viewModelScope.launch {
            tradingRepository.updateWatchlist(url, nextIds.toList())
                .onSuccess {
                    _uiState.update {
                        it.copy(
                            message = if (removing) "Removed ${item.symbol}" else "Added ${item.symbol} to watchlist"
                        )
                    }
                    loadWatchlist()
                }
                .onFailure { err ->
                    _uiState.update { it.copy(error = tradingRepository.readableError(err)) }
                }
        }
    }

    private fun refreshQuotesAndStream() {
        val url = baseUrl
        if (url.isBlank() || !active) return
        val rows = if (_uiState.value.tab == MarketsTab.WATCHLIST) _uiState.value.watchlistItems
        else _uiState.value.searchResults
        val ids = rows.take(60).map { it.id }.distinct()
        if (ids.isEmpty()) {
            sseJob?.cancel()
            return
        }

        viewModelScope.launch {
            marketRepository.getQuotes(url, ids).onSuccess { snap ->
                _uiState.update { it.copy(quotes = it.quotes + snap) }
            }
        }

        sseJob?.cancel()
        sseJob = viewModelScope.launch {
            marketRepository.streamTicks(url, ids).collect { delta ->
                _uiState.update { it.copy(quotes = it.quotes + delta) }
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        searchJob?.cancel()
        sseJob?.cancel()
    }
}
