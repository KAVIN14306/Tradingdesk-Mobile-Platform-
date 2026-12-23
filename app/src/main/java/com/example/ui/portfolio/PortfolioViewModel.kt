package com.example.ui.portfolio

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.api.BacktestRunBriefDto
import com.example.data.api.PortfolioCombineItem
import com.example.data.api.PortfolioCombineResponse
import com.example.data.api.SavedPortfolioDto
import com.example.data.repository.BacktestRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class PortfolioUiState(
    val runs: List<BacktestRunBriefDto> = emptyList(),
    val savedPortfolios: List<SavedPortfolioDto> = emptyList(),
    val activePortfolioId: String? = null,
    val weights: Map<String, Double> = emptyMap(), // selected runId -> lot multiplier
    val capitalText: String = "",
    val searchQuery: String = "",
    val showMembersOnChart: Boolean = true,
    val result: PortfolioCombineResponse? = null,
    val isLoading: Boolean = false,
    val combining: Boolean = false,
    val error: String? = null,
    val message: String? = null,
)

class PortfolioViewModel(
    private val backtestRepository: BacktestRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(PortfolioUiState())
    val uiState: StateFlow<PortfolioUiState> = _uiState.asStateFlow()

    private var baseUrl: String = ""
    private var combineJob: Job? = null

    fun attach(serverBaseUrl: String) {
        if (serverBaseUrl.isBlank()) return
        baseUrl = serverBaseUrl
        refresh()
    }

    fun stop() {
        combineJob?.cancel()
        baseUrl = ""
        _uiState.value = PortfolioUiState()
    }

    fun refresh() {
        val url = baseUrl
        if (url.isBlank()) return
        _uiState.update { it.copy(isLoading = true, error = null) }
        viewModelScope.launch {
            backtestRepository.listBacktests(url)
                .onSuccess { resp ->
                    _uiState.update { it.copy(runs = resp.runs, isLoading = false) }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(isLoading = false, error = backtestRepository.readableError(err)) }
                }
            backtestRepository.listPortfolios(url)
                .onSuccess { resp ->
                    _uiState.update { it.copy(savedPortfolios = resp.portfolios) }
                }
        }
    }

    fun toggleRun(id: String) {
        _uiState.update { s ->
            val next = s.weights.toMutableMap()
            if (next.containsKey(id)) next.remove(id)
            else if (next.size < 20) next[id] = 1.0
            else return@update s.copy(message = "Maximum 20 backtests per portfolio")
            s.copy(weights = next)
        }
        scheduleCombine()
    }

    fun setWeight(id: String, weight: Double) {
        val safe = weight.coerceIn(0.25, 100.0)
        _uiState.update { s ->
            if (!s.weights.containsKey(id)) s
            else s.copy(weights = s.weights.toMutableMap().apply { put(id, safe) })
        }
        scheduleCombine()
    }

    fun setCapitalText(text: String) {
        _uiState.update { it.copy(capitalText = text) }
        scheduleCombine()
    }

    fun setSearchQuery(q: String) = _uiState.update { it.copy(searchQuery = q) }
    fun setShowMembers(show: Boolean) = _uiState.update { it.copy(showMembersOnChart = show) }

    fun loadSavedPortfolio(p: SavedPortfolioDto) {
        val existingIds = _uiState.value.runs.map { it.id }.toSet()
        val mapped = p.items.filter { it.id in existingIds }.associate { it.id to it.weight }
        _uiState.update {
            it.copy(
                activePortfolioId = p.id,
                weights = mapped,
                capitalText = p.capital?.toLong()?.toString().orEmpty(),
            )
        }
        scheduleCombine(immediate = true)
    }

    fun savePortfolio(name: String) {
        val s = _uiState.value
        val url = baseUrl
        if (url.isBlank() || s.weights.isEmpty()) return
        val items = s.weights.map { (id, w) -> PortfolioCombineItem(id = id, weight = w) }
        val cap = s.capitalText.toDoubleOrNull()?.takeIf { it > 0 }
        viewModelScope.launch {
            backtestRepository.savePortfolio(url, s.activePortfolioId, name.trim().ifEmpty { "My portfolio" }, items, cap)
                .onSuccess { saved ->
                    _uiState.update { it.copy(activePortfolioId = saved.id, message = "Portfolio saved") }
                    backtestRepository.listPortfolios(url).onSuccess { resp ->
                        _uiState.update { it.copy(savedPortfolios = resp.portfolios) }
                    }
                }
                .onFailure { err -> _uiState.update { it.copy(error = backtestRepository.readableError(err)) } }
        }
    }

    fun deleteActivePortfolio() {
        val id = _uiState.value.activePortfolioId ?: return
        val url = baseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            backtestRepository.deletePortfolio(url, id)
                .onSuccess {
                    _uiState.update { it.copy(activePortfolioId = null, message = "Portfolio deleted") }
                    backtestRepository.listPortfolios(url).onSuccess { resp ->
                        _uiState.update { it.copy(savedPortfolios = resp.portfolios) }
                    }
                }
                .onFailure { err -> _uiState.update { it.copy(error = backtestRepository.readableError(err)) } }
        }
    }

    private fun scheduleCombine(immediate: Boolean = false) {
        combineJob?.cancel()
        val s = _uiState.value
        val url = baseUrl
        if (url.isBlank() || s.weights.isEmpty()) {
            _uiState.update { it.copy(result = null, combining = false, error = null) }
            return
        }
        combineJob = viewModelScope.launch {
            if (!immediate) delay(300)
            _uiState.update { it.copy(combining = true, error = null) }
            val items = s.weights.map { (id, w) -> PortfolioCombineItem(id = id, weight = w) }
            val cap = s.capitalText.toDoubleOrNull()?.takeIf { it > 0 }
            backtestRepository.combinePortfolio(url, items, cap)
                .onSuccess { resp ->
                    _uiState.update { it.copy(result = resp, combining = false, error = null) }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(combining = false, error = backtestRepository.readableError(err)) }
                }
        }
    }

    fun clearMessage() = _uiState.update { it.copy(message = null) }
}
