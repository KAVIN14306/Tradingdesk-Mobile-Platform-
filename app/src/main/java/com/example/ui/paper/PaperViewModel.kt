package com.example.ui.paper

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.api.PaperSnapshotResponse
import com.example.data.api.SearchInstrumentItem
import com.example.data.repository.TradingRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class PaperTab { POSITIONS, ORDERS, TRADES }

data class PaperUiState(
    val tab: PaperTab = PaperTab.POSITIONS,
    val snapshot: PaperSnapshotResponse? = null,
    val isLoading: Boolean = false,
    val error: String? = null,
    val message: String? = null,
    val searchQuery: String = "",
    val searchResults: List<SearchInstrumentItem> = emptyList(),
)

class PaperViewModel(
    private val tradingRepository: TradingRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(PaperUiState())
    val uiState: StateFlow<PaperUiState> = _uiState.asStateFlow()

    private var baseUrl: String = ""
    private var pollJob: Job? = null
    private var searchJob: Job? = null

    fun attach(serverBaseUrl: String) {
        if (serverBaseUrl.isBlank()) return
        baseUrl = serverBaseUrl
        startPolling()
    }

    fun detach() {
        pollJob?.cancel()
        pollJob = null
    }

    fun stop() {
        pollJob?.cancel()
        pollJob = null
        searchJob?.cancel()
        searchJob = null
        baseUrl = ""
        _uiState.value = PaperUiState()
    }

    private fun startPolling() {
        pollJob?.cancel()
        pollJob = viewModelScope.launch {
            if (_uiState.value.snapshot == null) {
                _uiState.update { it.copy(isLoading = true) }
            }
            while (true) {
                tradingRepository.getPaperSnapshot(baseUrl)
                    .onSuccess { snap ->
                        _uiState.update { it.copy(snapshot = snap, isLoading = false, error = null) }
                    }
                    .onFailure { err ->
                        _uiState.update {
                            it.copy(isLoading = false, error = tradingRepository.readableError(err))
                        }
                    }
                delay(2_500L)
            }
        }
    }

    fun refreshNow() {
        val url = baseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            tradingRepository.getPaperSnapshot(url)
                .onSuccess { snap -> _uiState.update { it.copy(snapshot = snap, isLoading = false, error = null) } }
                .onFailure { err -> _uiState.update { it.copy(error = tradingRepository.readableError(err)) } }
        }
    }

    fun selectTab(tab: PaperTab) {
        _uiState.update { it.copy(tab = tab) }
    }

    fun clearMessage() {
        _uiState.update { it.copy(message = null) }
    }

    fun onSearchQueryChange(q: String) {
        _uiState.update { it.copy(searchQuery = q) }
        searchJob?.cancel()
        if (q.trim().length < 2) {
            _uiState.update { it.copy(searchResults = emptyList()) }
            return
        }
        val url = baseUrl
        if (url.isBlank()) return
        searchJob = viewModelScope.launch {
            delay(250)
            tradingRepository.search(url, q)
                .onSuccess { items -> _uiState.update { it.copy(searchResults = items.take(8)) } }
        }
    }

    fun clearSearch() {
        _uiState.update { it.copy(searchQuery = "", searchResults = emptyList()) }
    }

    fun cancelOrder(orderId: String) {
        viewModelScope.launch {
            tradingRepository.cancelOrder(baseUrl, orderId)
                .onSuccess { snap -> _uiState.update { it.copy(snapshot = snap, message = "Order cancelled") } }
                .onFailure { err -> _uiState.update { it.copy(error = tradingRepository.readableError(err)) } }
        }
    }

    fun squareOff(instId: String? = null, isReal: Boolean) {
        viewModelScope.launch {
            tradingRepository.squareOff(baseUrl, instId)
                .onSuccess { snap ->
                    val msg = when {
                        instId == null && isReal -> "Square-off orders sent"
                        instId == null -> "All positions closed"
                        isReal -> "Exit order sent"
                        else -> "Position closed"
                    }
                    _uiState.update { it.copy(snapshot = snap, message = msg) }
                }
                .onFailure { err -> _uiState.update { it.copy(error = tradingRepository.readableError(err)) } }
        }
    }

    fun saveBracket(instId: String, sl: Double?, tp: Double?) {
        viewModelScope.launch {
            tradingRepository.setBracket(baseUrl, instId, sl, tp)
                .onSuccess { snap -> _uiState.update { it.copy(snapshot = snap, message = "SL / Target saved") } }
                .onFailure { err -> _uiState.update { it.copy(error = tradingRepository.readableError(err)) } }
        }
    }

    fun resetAccount(capital: Double) {
        viewModelScope.launch {
            tradingRepository.resetPaper(baseUrl, capital)
                .onSuccess { snap -> _uiState.update { it.copy(snapshot = snap, message = "Paper account reset") } }
                .onFailure { err -> _uiState.update { it.copy(error = tradingRepository.readableError(err)) } }
        }
    }

    override fun onCleared() {
        super.onCleared()
        pollJob?.cancel()
        searchJob?.cancel()
    }
}
