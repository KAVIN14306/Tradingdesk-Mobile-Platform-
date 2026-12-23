package com.example.ui.backtest

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.api.ExpiryKindDto
import com.example.data.api.IndicatorSpecDto
import com.example.data.repository.BacktestRepository
import com.example.data.repository.SavedStrategyItem
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class BacktestUiState(
    val def: StrategyDef = StrategyDef(),
    val runName: String = "",
    val folder: String = "Default",
    val folders: List<String> = listOf("Default"),
    val underlyingName: String = "NIFTY 50",
    val activeCaseIndex: Int = 0,
    val catalog: List<IndicatorSpecDto> = emptyList(),
    val expiryKinds: List<ExpiryKindDto> = listOf(
        ExpiryKindDto("CURRENT_WEEK", "Current week"),
        ExpiryKindDto("NEXT_WEEK", "Next week"),
        ExpiryKindDto("CURRENT_MONTH", "Current month"),
        ExpiryKindDto("NEXT_MONTH", "Next month"),
    ),
    val savedStrategies: List<SavedStrategyItem> = emptyList(),
    val running: Boolean = false,
    val saving: Boolean = false,
    val error: String? = null,
    val message: String? = null,
    val openResultRunId: String? = null,
)

class BacktestViewModel(
    private val backtestRepository: BacktestRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(BacktestUiState())
    val uiState: StateFlow<BacktestUiState> = _uiState.asStateFlow()

    private var baseUrl: String = ""
    private var pendingSeed: Pair<String?, StrategyDef>? = null

    fun attach(serverBaseUrl: String) {
        if (serverBaseUrl.isBlank()) return
        baseUrl = serverBaseUrl
        pendingSeed?.let { (seedName, seedDef) ->
            pendingSeed = null
            _uiState.update {
                it.copy(
                    def = seedDef,
                    runName = seedName ?: it.runName,
                    underlyingName = seedDef.underlying,
                    activeCaseIndex = 0,
                    error = null,
                )
            }
        }
        loadMeta()
    }

    fun stop() {
        baseUrl = ""
        pendingSeed = null
        _uiState.value = BacktestUiState()
    }

    fun queueSeed(name: String?, def: StrategyDef) {
        if (baseUrl.isBlank()) {
            pendingSeed = name to def
            return
        }
        _uiState.update {
            it.copy(
                def = def,
                runName = name ?: "",
                underlyingName = def.underlying,
                activeCaseIndex = 0,
                error = null,
            )
        }
    }

    private fun loadMeta() {
        val url = baseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            if (_uiState.value.catalog.isEmpty()) {
                backtestRepository.getCatalog(url).onSuccess { cat ->
                    _uiState.update {
                        it.copy(
                            catalog = cat.indicators,
                            expiryKinds = cat.expiryKinds.ifEmpty { it.expiryKinds },
                        )
                    }
                }
            }
            backtestRepository.listBacktests(url).onSuccess { list ->
                _uiState.update { it.copy(folders = list.folders.ifEmpty { listOf("Default") }) }
            }
        }
    }

    fun loadSavedStrategies(onLoaded: () -> Unit) {
        val url = baseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            backtestRepository.listStrategies(url)
                .onSuccess { payload ->
                    _uiState.update {
                        it.copy(
                            savedStrategies = payload.strategies,
                            folders = (it.folders + payload.folders).distinct().ifEmpty { listOf("Default") },
                        )
                    }
                    onLoaded()
                }
                .onFailure { err ->
                    _uiState.update { it.copy(error = backtestRepository.readableError(err)) }
                }
        }
    }

    fun updateDef(transform: (StrategyDef) -> StrategyDef) {
        _uiState.update { it.copy(def = transform(it.def)) }
    }

    fun setRunName(v: String) = _uiState.update { it.copy(runName = v) }
    fun setFolder(v: String) = _uiState.update { it.copy(folder = v) }
    fun setUnderlying(key: String, name: String) = _uiState.update {
        it.copy(def = it.def.copy(underlying = key), underlyingName = name)
    }

    fun selectCase(idx: Int) = _uiState.update {
        it.copy(activeCaseIndex = idx.coerceIn(0, (it.def.cases.size - 1).coerceAtLeast(0)))
    }

    fun addCase() = _uiState.update {
        val (next, idx) = addCaseTo(it.def.cases)
        it.copy(def = it.def.copy(cases = next), activeCaseIndex = idx)
    }

    fun removeCurrentCase() = _uiState.update {
        if (it.def.cases.size <= 1) return@update it
        val next = it.def.cases.filterIndexed { i, _ -> i != it.activeCaseIndex }
        it.copy(def = it.def.copy(cases = next), activeCaseIndex = (it.activeCaseIndex - 1).coerceAtLeast(0))
    }

    fun updateCurrentCase(transform: (StrategyCase) -> StrategyCase) = _uiState.update {
        val idx = it.activeCaseIndex.coerceIn(0, (it.def.cases.size - 1).coerceAtLeast(0))
        val nextCases = it.def.cases.mapIndexed { i, c -> if (i == idx) transform(c) else c }
        it.copy(def = it.def.copy(cases = nextCases))
    }

    fun createFolder(name: String) {
        val trimmed = name.trim()
        if (trimmed.isEmpty() || baseUrl.isBlank()) return
        viewModelScope.launch {
            backtestRepository.createFolder(baseUrl, trimmed)
                .onSuccess { list ->
                    _uiState.update { it.copy(folders = list, folder = trimmed, message = "Folder created") }
                }
                .onFailure { err -> _uiState.update { it.copy(error = backtestRepository.readableError(err)) } }
        }
    }

    fun saveStrategy() {
        val s = _uiState.value
        val url = baseUrl
        if (url.isBlank() || s.saving) return
        val name = s.runName.ifBlank { "${s.underlyingName} strategy" }
        _uiState.update { it.copy(saving = true, error = null) }
        viewModelScope.launch {
            backtestRepository.saveStrategy(url, name = name, folder = s.folder, def = s.def)
                .onSuccess {
                    _uiState.update { it.copy(saving = false, message = "Strategy saved") }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(saving = false, error = backtestRepository.readableError(err)) }
                }
        }
    }

    fun runBacktest() {
        val s = _uiState.value
        val url = baseUrl
        if (url.isBlank() || s.running) return
        val firstCase = s.def.cases.firstOrNull()?.name ?: "Strategy"
        val name = s.runName.ifBlank { "${s.underlyingName} $firstCase" }
        _uiState.update { it.copy(running = true, error = null) }
        viewModelScope.launch {
            backtestRepository.runBacktest(url, name = name, folder = s.folder, def = s.def)
                .onSuccess { runId ->
                    _uiState.update { it.copy(running = false, openResultRunId = runId) }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(running = false, error = backtestRepository.readableError(err)) }
                }
        }
    }

    fun consumeResultNavigation() = _uiState.update { it.copy(openResultRunId = null) }
    fun clearMessage() = _uiState.update { it.copy(message = null) }
    fun clearError() = _uiState.update { it.copy(error = null) }
}
