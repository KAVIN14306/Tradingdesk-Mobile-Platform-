package com.example.ui.forward

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.api.ForwardDetailResponse
import com.example.data.api.ForwardSummaryItemDto
import com.example.data.repository.AutomationRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

data class ForwardListUiState(
    val loading: Boolean = false,
    val tests: List<ForwardSummaryItemDto> = emptyList(),
    val error: String? = null,
    val lastMessage: String? = null,
)

data class ForwardDetailUiState(
    val loading: Boolean = false,
    val detail: ForwardDetailResponse? = null,
    val error: String? = null,
    val busy: Boolean = false,
)

class ForwardViewModel(
    private val repository: AutomationRepository,
) : ViewModel() {

    private val _listState = MutableStateFlow(ForwardListUiState())
    val listState: StateFlow<ForwardListUiState> = _listState.asStateFlow()

    private val _detailState = MutableStateFlow(ForwardDetailUiState())
    val detailState: StateFlow<ForwardDetailUiState> = _detailState.asStateFlow()

    private var listPollJob: Job? = null
    private var detailPollJob: Job? = null
    private var activeBaseUrl: String = ""

    fun startListPolling(baseUrl: String) {
        if (baseUrl.isBlank()) return
        activeBaseUrl = baseUrl
        listPollJob?.cancel()
        listPollJob = viewModelScope.launch {
            if (_listState.value.tests.isEmpty()) {
                _listState.update { it.copy(loading = true, error = null) }
            }
            while (isActive) {
                repository.listForward(baseUrl)
                    .onSuccess { res ->
                        _listState.update { it.copy(loading = false, tests = res.tests, error = null) }
                    }
                    .onFailure { err ->
                        _listState.update { it.copy(loading = false, error = repository.readableError(err)) }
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
            repository.listForward(url)
                .onSuccess { res ->
                    _listState.update { it.copy(loading = false, tests = res.tests, error = null) }
                }
                .onFailure { err ->
                    _listState.update { it.copy(loading = false, error = repository.readableError(err)) }
                }
        }
    }

    fun startDetailPolling(baseUrl: String, id: String) {
        if (baseUrl.isBlank() || id.isBlank()) return
        activeBaseUrl = baseUrl
        detailPollJob?.cancel()
        _detailState.value = ForwardDetailUiState(loading = true)
        detailPollJob = viewModelScope.launch {
            while (isActive) {
                repository.getForwardDetail(baseUrl, id)
                    .onSuccess { d ->
                        _detailState.update { it.copy(loading = false, detail = d, error = null) }
                    }
                    .onFailure { err ->
                        _detailState.update { it.copy(loading = false, error = repository.readableError(err)) }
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
            repository.setForwardStatus(url, id, status)
                .onSuccess {
                    _listState.update { it.copy(lastMessage = "Forward test set to $status.") }
                    repository.getForwardDetail(url, id).onSuccess { d ->
                        _detailState.update { it.copy(detail = d, busy = false) }
                    }.onFailure {
                        _detailState.update { it.copy(busy = false) }
                    }
                    refreshList()
                }
                .onFailure { err ->
                    _detailState.update { it.copy(busy = false) }
                    _listState.update { it.copy(error = repository.readableError(err)) }
                }
        }
    }

    fun deleteForward(id: String, onDeleted: () -> Unit) {
        val url = activeBaseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            _detailState.update { it.copy(busy = true) }
            repository.deleteForward(url, id)
                .onSuccess {
                    _detailState.update { it.copy(busy = false) }
                    _listState.update { it.copy(lastMessage = "Forward test deleted.") }
                    refreshList()
                    onDeleted()
                }
                .onFailure { err ->
                    _detailState.update { it.copy(busy = false, error = repository.readableError(err)) }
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
        _listState.value = ForwardListUiState()
        _detailState.value = ForwardDetailUiState()
    }
}
