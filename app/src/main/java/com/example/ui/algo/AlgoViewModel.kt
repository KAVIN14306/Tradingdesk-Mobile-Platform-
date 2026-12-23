package com.example.ui.algo

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.api.AlgoDetailResponse
import com.example.data.api.AlgoSummaryItemDto
import com.example.data.api.BacktestRunBriefDto
import com.example.data.repository.AutomationRepository
import com.example.data.repository.BacktestRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

data class AlgoListUiState(
    val loading: Boolean = false,
    val algos: List<AlgoSummaryItemDto> = emptyList(),
    val eligibleRuns: List<BacktestRunBriefDto> = emptyList(),
    val runsLoading: Boolean = false,
    val deploying: Boolean = false,
    val error: String? = null,
    val lastMessage: String? = null,
)

data class AlgoDetailUiState(
    val loading: Boolean = false,
    val detail: AlgoDetailResponse? = null,
    val error: String? = null,
    val busy: Boolean = false,
)

class AlgoViewModel(
    private val automationRepository: AutomationRepository,
    private val backtestRepository: BacktestRepository,
) : ViewModel() {

    private val _listState = MutableStateFlow(AlgoListUiState())
    val listState: StateFlow<AlgoListUiState> = _listState.asStateFlow()

    private val _detailState = MutableStateFlow(AlgoDetailUiState())
    val detailState: StateFlow<AlgoDetailUiState> = _detailState.asStateFlow()

    private var listPollJob: Job? = null
    private var detailPollJob: Job? = null
    private var activeBaseUrl: String = ""

    fun startListPolling(baseUrl: String) {
        if (baseUrl.isBlank()) return
        activeBaseUrl = baseUrl
        listPollJob?.cancel()
        listPollJob = viewModelScope.launch {
            if (_listState.value.algos.isEmpty()) {
                _listState.update { it.copy(loading = true, error = null) }
            }
            while (isActive) {
                automationRepository.listAlgos(baseUrl)
                    .onSuccess { res ->
                        _listState.update { it.copy(loading = false, algos = res.algos, error = null) }
                    }
                    .onFailure { err ->
                        _listState.update { it.copy(loading = false, error = automationRepository.readableError(err)) }
                    }
                delay(3000)
            }
        }
    }

    fun stopListPolling() {
        listPollJob?.cancel()
        listPollJob = null
    }

    fun refreshList() {
        val url = activeBaseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            automationRepository.listAlgos(url)
                .onSuccess { res ->
                    _listState.update { it.copy(loading = false, algos = res.algos, error = null) }
                }
                .onFailure { err ->
                    _listState.update { it.copy(loading = false, error = automationRepository.readableError(err)) }
                }
        }
    }

    fun loadEligibleRuns() {
        val url = activeBaseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            _listState.update { it.copy(runsLoading = true) }
            backtestRepository.listBacktests(url)
                .onSuccess { res ->
                    val nonPine = res.runs.filter { it.kind != "pine" }
                    _listState.update { it.copy(runsLoading = false, eligibleRuns = nonPine) }
                }
                .onFailure { err ->
                    _listState.update { it.copy(runsLoading = false, error = backtestRepository.readableError(err)) }
                }
        }
    }

    fun deployAlgo(
        runId: String,
        name: String,
        real: Boolean,
        maxLoss: Double?,
        maxProfit: Double?,
        scheduleEnabled: Boolean,
        from: String,
        to: String,
        days: List<Int>,
        onSuccess: (String) -> Unit,
    ) {
        val url = activeBaseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            _listState.update { it.copy(deploying = true, error = null) }
            automationRepository.deployAlgo(
                baseUrl = url,
                runId = runId,
                name = name,
                real = real,
                maxLoss = maxLoss,
                maxProfit = maxProfit,
                scheduleEnabled = scheduleEnabled,
                from = from,
                to = to,
                days = days,
            )
                .onSuccess { id ->
                    _listState.update { it.copy(deploying = false, lastMessage = "Algo deployed (${if (real) "REAL" else "PAPER"}). ") }
                    refreshList()
                    onSuccess(id)
                }
                .onFailure { err ->
                    _listState.update { it.copy(deploying = false, error = automationRepository.readableError(err)) }
                }
        }
    }

    fun killAll() {
        val url = activeBaseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            automationRepository.killAllAlgos(url)
                .onSuccess {
                    _listState.update { it.copy(lastMessage = "Kill-all sent: stopping all algos.") }
                    refreshList()
                }
                .onFailure { err ->
                    _listState.update { it.copy(error = automationRepository.readableError(err)) }
                }
        }
    }

    fun startDetailPolling(baseUrl: String, id: String) {
        if (baseUrl.isBlank() || id.isBlank()) return
        activeBaseUrl = baseUrl
        detailPollJob?.cancel()
        _detailState.value = AlgoDetailUiState(loading = true)
        detailPollJob = viewModelScope.launch {
            while (isActive) {
                automationRepository.getAlgoDetail(baseUrl, id)
                    .onSuccess { d ->
                        _detailState.update { it.copy(loading = false, detail = d, error = null) }
                    }
                    .onFailure { err ->
                        _detailState.update { it.copy(loading = false, error = automationRepository.readableError(err)) }
                    }
                delay(2000)
            }
        }
    }

    fun stopDetailPolling() {
        detailPollJob?.cancel()
        detailPollJob = null
    }

    fun setStatus(id: String, status: String) {
        val url = activeBaseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            _detailState.update { it.copy(busy = true) }
            automationRepository.setAlgoStatus(url, id, status)
                .onSuccess {
                    _listState.update { it.copy(lastMessage = "Algo set to $status.") }
                    automationRepository.getAlgoDetail(url, id).onSuccess { d ->
                        _detailState.update { it.copy(detail = d, busy = false) }
                    }.onFailure {
                        _detailState.update { it.copy(busy = false) }
                    }
                    refreshList()
                }
                .onFailure { err ->
                    _detailState.update { it.copy(busy = false) }
                    _listState.update { it.copy(error = automationRepository.readableError(err)) }
                }
        }
    }

    fun deleteAlgo(id: String, onDeleted: () -> Unit) {
        val url = activeBaseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            _detailState.update { it.copy(busy = true) }
            automationRepository.deleteAlgo(url, id)
                .onSuccess {
                    _detailState.update { it.copy(busy = false) }
                    _listState.update { it.copy(lastMessage = "Algo deleted.") }
                    refreshList()
                    onDeleted()
                }
                .onFailure { err ->
                    _detailState.update { it.copy(busy = false, error = automationRepository.readableError(err)) }
                }
        }
    }

    fun clearMessage() = _listState.update { it.copy(lastMessage = null) }

    fun stop() {
        listPollJob?.cancel()
        listPollJob = null
        detailPollJob?.cancel()
        detailPollJob = null
        activeBaseUrl = ""
        _listState.value = AlgoListUiState()
        _detailState.value = AlgoDetailUiState()
    }
}
