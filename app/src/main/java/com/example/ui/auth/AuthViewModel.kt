package com.example.ui.auth

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.core.ServerUrlResult
import com.example.core.ServerUrlValidator
import com.example.data.PrefsStore
import com.example.data.api.AuthStatusResponse
import com.example.data.api.UserDto
import com.example.data.repository.AuthRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class AuthMode { LOGIN, REGISTER }

data class ApprovalNotice(
    val state: String, // "pending" | "active" | "disabled"
    val username: String? = null,
)

data class AuthUiState(
    val initializing: Boolean = true,
    val serverBaseUrl: String = "",
    val authenticatedUser: UserDto? = null,
    val authStatus: AuthStatusResponse? = null,
    val mode: AuthMode = AuthMode.LOGIN,
    val username: String = "",
    val password: String = "",
    val showPassword: Boolean = false,
    val isSubmitting: Boolean = false,
    val error: String? = null,
    val infoMessage: String? = null,
    val approvalNotice: ApprovalNotice? = null,
    val showServerSheet: Boolean = false,
    val serverDraftUrl: String = "",
    val serverDraftError: String? = null,
)

class AuthViewModel(
    private val authRepository: AuthRepository,
    private val prefsStore: PrefsStore,
) : ViewModel() {

    private val _uiState = MutableStateFlow(AuthUiState())
    val uiState: StateFlow<AuthUiState> = _uiState.asStateFlow()

    private var approvalJob: Job? = null

    init {
        bootstrap()
    }

    private fun bootstrap() {
        viewModelScope.launch {
            val prefs = prefsStore.preferences.first()
            val url = prefs.serverBaseUrl
            _uiState.update { it.copy(serverBaseUrl = url, serverDraftUrl = url) }

            if (url.isBlank()) {
                _uiState.update { it.copy(initializing = false) }
                return@launch
            }

            if (authRepository.hasSavedToken()) {
                val meResult = authRepository.validateSession(url)
                val user = meResult.getOrNull()
                if (user != null) {
                    _uiState.update {
                        it.copy(
                            initializing = false,
                            authenticatedUser = user,
                            error = null,
                        )
                    }
                    return@launch
                }
            }

            refreshAuthStatus(url)
            startApprovalPollingIfNeeded(url)
            _uiState.update { it.copy(initializing = false) }
        }
    }

    fun onSessionExpired() {
        authRepository.logout()
        _uiState.update {
            it.copy(
                authenticatedUser = null,
                error = "Your session expired. Please sign in again.",
                password = "",
            )
        }
    }

    fun logout() {
        authRepository.logout()
        _uiState.update {
            it.copy(
                authenticatedUser = null,
                password = "",
                error = null,
                infoMessage = null,
            )
        }
        val url = _uiState.value.serverBaseUrl
        if (url.isNotBlank()) {
            viewModelScope.launch { refreshAuthStatus(url) }
        }
    }

    fun onUsernameChange(value: String) {
        _uiState.update { it.copy(username = value, error = null) }
    }

    fun onPasswordChange(value: String) {
        _uiState.update { it.copy(password = value, error = null) }
    }

    fun togglePasswordVisibility() {
        _uiState.update { it.copy(showPassword = !it.showPassword) }
    }

    fun toggleAuthMode() {
        _uiState.update {
            val next = if (it.mode == AuthMode.LOGIN) AuthMode.REGISTER else AuthMode.LOGIN
            it.copy(mode = next, error = null, infoMessage = null)
        }
    }

    fun openServerSheet() {
        _uiState.update {
            it.copy(
                showServerSheet = true,
                serverDraftUrl = it.serverBaseUrl,
                serverDraftError = null,
            )
        }
    }

    fun closeServerSheet() {
        _uiState.update { it.copy(showServerSheet = false, serverDraftError = null) }
    }

    fun onServerDraftChange(value: String) {
        _uiState.update { it.copy(serverDraftUrl = value, serverDraftError = null) }
    }

    fun saveServerUrl() {
        val raw = _uiState.value.serverDraftUrl
        when (val result = ServerUrlValidator.normalizeAndValidate(raw)) {
            is ServerUrlResult.Invalid -> {
                _uiState.update { it.copy(serverDraftError = result.message) }
            }
            is ServerUrlResult.Valid -> {
                val url = result.normalizedUrl
                viewModelScope.launch {
                    prefsStore.setServerBaseUrl(url)
                    _uiState.update {
                        it.copy(
                            serverBaseUrl = url,
                            serverDraftUrl = url,
                            showServerSheet = false,
                            serverDraftError = null,
                            error = null,
                            infoMessage = null,
                        )
                    }
                    refreshAuthStatus(url)
                    startApprovalPollingIfNeeded(url)
                }
            }
        }
    }

    fun submit() {
        val s = _uiState.value
        if (s.serverBaseUrl.isBlank()) {
            openServerSheet()
            return
        }
        val cleanUser = s.username.trim()
        if (cleanUser.length < 3) {
            _uiState.update { it.copy(error = "Username must be at least 3 characters.") }
            return
        }
        if (s.mode == AuthMode.REGISTER && s.password.length < 8) {
            _uiState.update { it.copy(error = "Password must be at least 8 characters.") }
            return
        }
        if (s.password.isEmpty()) {
            _uiState.update { it.copy(error = "Enter your password.") }
            return
        }

        _uiState.update { it.copy(isSubmitting = true, error = null, infoMessage = null) }
        viewModelScope.launch {
            val result = if (s.mode == AuthMode.LOGIN) {
                authRepository.login(s.serverBaseUrl, cleanUser, s.password)
            } else {
                authRepository.register(s.serverBaseUrl, cleanUser, s.password)
            }

            result.onSuccess { res ->
                if (res.pending == true) {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            mode = AuthMode.LOGIN,
                            password = "",
                            infoMessage = res.message ?: "Waiting for admin approval.",
                            approvalNotice = ApprovalNotice(state = "pending", username = cleanUser),
                        )
                    }
                    startApprovalPollingIfNeeded(s.serverBaseUrl)
                } else if (res.user != null && !res.token.isNullOrBlank()) {
                    approvalJob?.cancel()
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            authenticatedUser = res.user,
                            password = "",
                            error = null,
                            infoMessage = null,
                            approvalNotice = null,
                        )
                    }
                } else {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            error = "Unexpected response from server.",
                        )
                    }
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(
                        isSubmitting = false,
                        error = authRepository.readableError(err),
                    )
                }
            }
        }
    }

    private suspend fun refreshAuthStatus(url: String) {
        authRepository.getStatus(url)
            .onSuccess { st ->
                _uiState.update {
                    it.copy(
                        authStatus = st,
                        mode = if (!st.hasUsers) AuthMode.REGISTER else it.mode,
                        error = null,
                    )
                }
            }
            .onFailure { err ->
                _uiState.update {
                    it.copy(
                        authStatus = null,
                        error = authRepository.readableError(err),
                    )
                }
            }
    }

    private fun startApprovalPollingIfNeeded(url: String) {
        approvalJob?.cancel()
        val token = authRepository.getApprovalToken() ?: return
        if (url.isBlank()) return

        approvalJob = viewModelScope.launch {
            while (true) {
                val res = authRepository.checkApproval(url, token)
                res.onSuccess { st ->
                    when (st.state) {
                        "active" -> {
                            _uiState.update {
                                it.copy(
                                    approvalNotice = ApprovalNotice("active", st.username),
                                    username = it.username.ifBlank { st.username.orEmpty() },
                                    infoMessage = null,
                                )
                            }
                            return@launch
                        }
                        "unknown" -> {
                            authRepository.clearApprovalToken()
                            _uiState.update { it.copy(approvalNotice = null) }
                            return@launch
                        }
                        "disabled" -> {
                            _uiState.update {
                                it.copy(approvalNotice = ApprovalNotice("disabled", st.username))
                            }
                            return@launch
                        }
                        else -> {
                            _uiState.update {
                                it.copy(approvalNotice = ApprovalNotice(st.state, st.username))
                            }
                        }
                    }
                }
                delay(8_000L)
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        approvalJob?.cancel()
    }
}
