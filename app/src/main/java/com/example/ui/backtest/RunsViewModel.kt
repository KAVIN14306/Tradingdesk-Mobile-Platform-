package com.example.ui.backtest

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.api.BacktestRunBriefDto
import com.example.data.repository.BacktestRepository
import com.example.data.repository.SavedStrategyItem
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class RunsUiState(
    val runs: List<BacktestRunBriefDto> = emptyList(),
    val strategies: List<SavedStrategyItem> = emptyList(),
    val folders: List<String> = listOf("Default"),
    val tab: Int = 0, // 0 = Backtests, 1 = Strategies
    val selectedFolder: String = "All",
    val query: String = "",
    val isLoading: Boolean = false,
    val error: String? = null,
    val message: String? = null,
)

class RunsViewModel(
    private val backtestRepository: BacktestRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(RunsUiState())
    val uiState: StateFlow<RunsUiState> = _uiState.asStateFlow()

    private var baseUrl: String = ""

    fun attach(serverBaseUrl: String) {
        if (serverBaseUrl.isBlank()) return
        baseUrl = serverBaseUrl
        refresh()
    }

    fun stop() {
        baseUrl = ""
        _uiState.value = RunsUiState()
    }

    fun refresh() {
        val url = baseUrl
        if (url.isBlank()) return
        _uiState.update { it.copy(isLoading = true, error = null) }
        viewModelScope.launch {
            var runFolders = emptyList<String>()
            backtestRepository.listBacktests(url)
                .onSuccess { resp ->
                    runFolders = resp.folders
                    _uiState.update { it.copy(runs = resp.runs, isLoading = false) }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(isLoading = false, error = backtestRepository.readableError(err)) }
                }
            backtestRepository.listStrategies(url)
                .onSuccess { payload ->
                    val merged = (listOf("Default") + runFolders + payload.folders).distinct()
                    _uiState.update { it.copy(strategies = payload.strategies, folders = merged) }
                }
        }
    }

    fun setTab(tab: Int) = _uiState.update { it.copy(tab = tab) }
    fun selectFolder(f: String) = _uiState.update { it.copy(selectedFolder = f) }
    fun setQuery(q: String) = _uiState.update { it.copy(query = q) }

    fun createFolder(name: String) {
        val trimmed = name.trim()
        if (trimmed.isEmpty() || baseUrl.isBlank()) return
        viewModelScope.launch {
            backtestRepository.createFolder(baseUrl, trimmed)
                .onSuccess { list ->
                    _uiState.update { it.copy(folders = (listOf("Default") + list).distinct(), selectedFolder = trimmed, message = "Folder created") }
                }
                .onFailure { err -> _uiState.update { it.copy(error = backtestRepository.readableError(err)) } }
        }
    }

    fun renameMoveRun(id: String, name: String, folder: String) {
        if (baseUrl.isBlank()) return
        viewModelScope.launch {
            backtestRepository.patchBacktest(baseUrl, id, name.trim(), folder.trim().ifEmpty { "Default" })
                .onSuccess {
                    _uiState.update { it.copy(message = "Updated") }
                    refresh()
                }
                .onFailure { err -> _uiState.update { it.copy(error = backtestRepository.readableError(err)) } }
        }
    }

    fun renameMoveStrategy(item: SavedStrategyItem, name: String, folder: String) {
        if (baseUrl.isBlank()) return
        viewModelScope.launch {
            val result = if (item.rawDef != null) {
                backtestRepository.saveRawStrategy(baseUrl, item.id, name.trim(), folder.trim().ifEmpty { "Default" }, item.rawDef)
            } else {
                backtestRepository.saveStrategy(baseUrl, item.id, name.trim(), folder.trim().ifEmpty { "Default" }, item.def)
            }
            result
                .onSuccess {
                    _uiState.update { it.copy(message = "Updated") }
                    refresh()
                }
                .onFailure { err -> _uiState.update { it.copy(error = backtestRepository.readableError(err)) } }
        }
    }

    fun deleteRun(id: String) {
        if (baseUrl.isBlank()) return
        viewModelScope.launch {
            backtestRepository.deleteBacktest(baseUrl, id)
                .onSuccess {
                    _uiState.update { it.copy(message = "Backtest deleted") }
                    refresh()
                }
                .onFailure { err -> _uiState.update { it.copy(error = backtestRepository.readableError(err)) } }
        }
    }

    fun deleteStrategy(id: String) {
        if (baseUrl.isBlank()) return
        viewModelScope.launch {
            backtestRepository.deleteStrategy(baseUrl, id)
                .onSuccess {
                    _uiState.update { it.copy(message = "Strategy deleted") }
                    refresh()
                }
                .onFailure { err -> _uiState.update { it.copy(error = backtestRepository.readableError(err)) } }
        }
    }

    fun clearMessage() = _uiState.update { it.copy(message = null) }
}
