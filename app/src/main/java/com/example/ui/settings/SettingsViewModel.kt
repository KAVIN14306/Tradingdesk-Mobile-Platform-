package com.example.ui.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.api.AdminUserDto
import com.example.data.api.AngelCredsRequest
import com.example.data.api.CostsConfigDto
import com.example.data.api.DemoClockDto
import com.example.data.api.DhanCredsRequest
import com.example.data.api.IpCheckResponse
import com.example.data.api.IpPoolEntryDto
import com.example.data.api.MyIpResponse
import com.example.data.api.SettingsResponse
import com.example.data.api.UpdateSettingsRequest
import com.example.data.repository.SettingsRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class CostsFormState(
    val capital: String = "500000",
    val slippagePct: String = "0",
    val indexVolume: String = "tv",
    val realMaxOrderValue: String = "500000",
    val costsEnabled: Boolean = true,
    val brokeragePerOrder: String = "20",
    val sttSellPct: String = "0.15",
    val sttExercisePct: String = "0.15",
    val exchangePct: String = "0.03553",
    val sebiPerCrore: String = "10",
    val ipftPerCrore: String = "50",
    val stampBuyPct: String = "0.003",
    val gstPct: String = "18",
    val demoClockMode: String = "replay",
    val demoClockSpeed: String = "60",
)

data class SettingsUiState(
    val loading: Boolean = false,
    val busyKey: String? = null,
    val settings: SettingsResponse? = null,
    val form: CostsFormState = CostsFormState(),
    val myIp: MyIpResponse? = null,
    val ipCheck: IpCheckResponse? = null,
    val ipCheckError: String? = null,
    val users: List<AdminUserDto> = emptyList(),
    val ipPool: List<IpPoolEntryDto> = emptyList(),
    val dhanConsentUrl: String? = null,
    val error: String? = null,
    val lastMessage: String? = null,
)

class SettingsViewModel(
    private val repository: SettingsRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(SettingsUiState())
    val uiState: StateFlow<SettingsUiState> = _uiState.asStateFlow()

    private var activeBaseUrl: String = ""
    private var loadedForUrl: String? = null

    fun ensureLoaded(baseUrl: String) {
        if (baseUrl.isBlank()) return
        activeBaseUrl = baseUrl
        if (loadedForUrl == baseUrl) return
        loadedForUrl = baseUrl
        refreshAll()
    }

    fun refreshAll() {
        val url = activeBaseUrl
        if (url.isBlank()) return
        viewModelScope.launch {
            _uiState.update { it.copy(loading = true, error = null) }
            repository.getSettings(url)
                .onSuccess { s ->
                    _uiState.update {
                        it.copy(
                            loading = false,
                            settings = s,
                            form = s.toForm(),
                        )
                    }
                    if (s.isAdmin) {
                        loadAdminData(url)
                    } else {
                        repository.getMyIp(url).onSuccess { ip ->
                            _uiState.update { it.copy(myIp = ip) }
                        }
                    }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(loading = false, error = repository.readableError(err)) }
                }
        }
    }

    private fun loadAdminData(url: String) {
        viewModelScope.launch {
            repository.getAdminUsers(url).onSuccess { r ->
                _uiState.update { it.copy(users = r.users) }
            }
            repository.getIpPool(url).onSuccess { r ->
                _uiState.update { it.copy(ipPool = r.pool) }
            }
        }
    }

    fun updateForm(transform: (CostsFormState) -> CostsFormState) {
        _uiState.update { it.copy(form = transform(it.form)) }
    }

    fun applyStandard2026Rates() {
        _uiState.update {
            it.copy(
                form = it.form.copy(
                    brokeragePerOrder = "20",
                    sttSellPct = "0.15",
                    sttExercisePct = "0.15",
                    exchangePct = "0.03553",
                    sebiPerCrore = "10",
                    ipftPerCrore = "50",
                    stampBuyPct = "0.003",
                    gstPct = "18",
                ),
                lastMessage = "2026 NSE standard rates loaded. Tap Save changes to apply.",
            )
        }
    }

    fun saveGeneralSettings() {
        val url = activeBaseUrl
        val st = _uiState.value
        val s = st.settings ?: return
        val f = st.form
        val req = UpdateSettingsRequest(
            capital = (f.capital.toDoubleOrNull() ?: 500000.0).coerceAtLeast(10000.0),
            slippagePct = (f.slippagePct.toDoubleOrNull() ?: 0.0).coerceIn(0.0, 5.0),
            costs = CostsConfigDto(
                enabled = f.costsEnabled,
                brokeragePerOrder = f.brokeragePerOrder.toDoubleOrNull() ?: 20.0,
                sttSellPct = f.sttSellPct.toDoubleOrNull() ?: 0.15,
                sttExercisePct = f.sttExercisePct.toDoubleOrNull() ?: 0.15,
                exchangePct = f.exchangePct.toDoubleOrNull() ?: 0.03553,
                sebiPerCrore = f.sebiPerCrore.toDoubleOrNull() ?: 10.0,
                ipftPerCrore = f.ipftPerCrore.toDoubleOrNull() ?: 50.0,
                stampBuyPct = f.stampBuyPct.toDoubleOrNull() ?: 0.003,
                gstPct = f.gstPct.toDoubleOrNull() ?: 18.0,
            ),
            indexVolume = if (f.indexVolume == "future") "future" else "tv",
            realMaxOrderValue = if (s.isAdmin) f.realMaxOrderValue.toDoubleOrNull()?.coerceAtLeast(1000.0) else null,
            demoClock = if (s.isAdmin) DemoClockDto(
                mode = if (f.demoClockMode == "real") "real" else "replay",
                speed = (f.demoClockSpeed.toIntOrNull() ?: 60).coerceIn(1, 3600),
            ) else null,
        )
        runBusy("gen") {
            repository.updateSettings(url, req).map { updated ->
                _uiState.update {
                    it.copy(
                        settings = updated.copy(isAdmin = s.isAdmin),
                        form = updated.copy(isAdmin = s.isAdmin).toForm(),
                        lastMessage = "Settings saved.",
                    )
                }
            }
        }
    }

    fun setMarketMode(mode: String, onChanged: () -> Unit) {
        val url = activeBaseUrl
        val isAdmin = _uiState.value.settings?.isAdmin == true
        runBusy("mode") {
            repository.setMarketMode(url, mode).map { updated ->
                _uiState.update {
                    it.copy(
                        settings = updated.copy(isAdmin = isAdmin),
                        lastMessage = updated.warning ?: "Market data switched to $mode.",
                    )
                }
                onChanged()
            }
        }
    }

    fun setFeedSource(source: String, onChanged: () -> Unit) {
        val url = activeBaseUrl
        val isAdmin = _uiState.value.settings?.isAdmin == true
        runBusy("feed") {
            repository.setFeedSource(url, source).map { updated ->
                _uiState.update {
                    it.copy(
                        settings = updated.copy(isAdmin = isAdmin),
                        lastMessage = "Feed switched to $source.",
                    )
                }
                onChanged()
            }
        }
    }

    fun saveAngelCreds(
        apiKey: String,
        clientCode: String,
        pin: String,
        totpSecret: String,
        onSaved: () -> Unit,
    ) {
        val url = activeBaseUrl
        val isAdmin = _uiState.value.settings?.isAdmin == true
        runBusy("angel") {
            repository.saveAngelCreds(
                url,
                AngelCredsRequest(
                    apiKey = apiKey.trim(),
                    clientCode = clientCode.trim(),
                    pin = pin.trim(),
                    totpSecret = totpSecret.trim(),
                ),
            ).map { updated ->
                _uiState.update {
                    it.copy(
                        settings = updated.copy(isAdmin = isAdmin),
                        lastMessage = "Angel One login verified and encrypted on server.",
                    )
                }
                onSaved()
            }
        }
    }

    fun refreshInstruments() {
        val url = activeBaseUrl
        val isAdmin = _uiState.value.settings?.isAdmin == true
        runBusy("inst") {
            repository.refreshInstruments(url).map { updated ->
                _uiState.update {
                    it.copy(
                        settings = updated.copy(isAdmin = isAdmin),
                        lastMessage = "Instrument list refreshed.",
                    )
                }
            }
        }
    }

    fun setExecBroker(broker: String, onChanged: () -> Unit) {
        val url = activeBaseUrl
        val isAdmin = _uiState.value.settings?.isAdmin == true
        runBusy("exec") {
            repository.setExecBroker(url, broker).map { updated ->
                _uiState.update {
                    it.copy(
                        settings = updated.copy(isAdmin = isAdmin),
                        lastMessage = if (broker == "dhan") "Order broker set to Dhan." else "Order broker set to Angel One.",
                    )
                }
                onChanged()
            }
        }
    }

    fun saveDhanCreds(req: DhanCredsRequest, onSaved: () -> Unit) {
        val url = activeBaseUrl
        val isAdmin = _uiState.value.settings?.isAdmin == true
        runBusy("dhan") {
            repository.saveDhanCreds(url, req).map { updated ->
                _uiState.update {
                    it.copy(
                        settings = updated.copy(isAdmin = isAdmin),
                        lastMessage = updated.masterWarning?.let { w -> "Dhan saved (instrument warning: $w)" }
                            ?: "Dhan saved and connected.",
                    )
                }
                onSaved()
            }
        }
    }

    fun fetchDhanConsentUrl() {
        val url = activeBaseUrl
        runBusy("consent") {
            repository.getDhanConsentUrl(url).map { res ->
                _uiState.update { it.copy(dhanConsentUrl = res.url) }
            }
        }
    }

    fun clearDhanConsentUrl() = _uiState.update { it.copy(dhanConsentUrl = null) }

    fun finishDhanConsent(tokenId: String, onDone: () -> Unit) {
        val url = activeBaseUrl
        val isAdmin = _uiState.value.settings?.isAdmin == true
        runBusy("finish") {
            repository.finishDhanConsent(url, tokenId).map { updated ->
                _uiState.update {
                    it.copy(
                        settings = updated.copy(isAdmin = isAdmin),
                        lastMessage = updated.masterWarning?.let { w -> "Dhan connected (warning: $w)" }
                            ?: "Dhan connected.",
                    )
                }
                onDone()
            }
        }
    }

    fun checkMyIp() {
        val url = activeBaseUrl
        viewModelScope.launch {
            _uiState.update { it.copy(busyKey = "ipcheck", ipCheck = null, ipCheckError = null) }
            repository.checkMyIp(url)
                .onSuccess { res ->
                    _uiState.update { it.copy(busyKey = null, ipCheck = res) }
                }
                .onFailure { err ->
                    _uiState.update { it.copy(busyKey = null, ipCheckError = repository.readableError(err)) }
                }
        }
    }

    fun changePassword(oldPw: String, newPw: String, onSuccess: () -> Unit) {
        val url = activeBaseUrl
        runBusy("pw") {
            repository.changePassword(url, oldPw, newPw).map {
                _uiState.update { it.copy(lastMessage = "Password changed.") }
                onSuccess()
            }
        }
    }

    fun approveUser(user: AdminUserDto) {
        val url = activeBaseUrl
        runBusy("u_${user.id}") {
            repository.approveUser(url, user.id).map {
                _uiState.update { it.copy(lastMessage = "${user.username} approved.") }
                loadAdminData(url)
            }
        }
    }

    fun disableUser(user: AdminUserDto) {
        val url = activeBaseUrl
        runBusy("u_${user.id}") {
            repository.disableUser(url, user.id).map {
                _uiState.update { it.copy(lastMessage = "${user.username} disabled.") }
                loadAdminData(url)
            }
        }
    }

    fun deleteUser(user: AdminUserDto) {
        val url = activeBaseUrl
        runBusy("u_${user.id}") {
            repository.deleteUser(url, user.id).map {
                _uiState.update { it.copy(lastMessage = "${user.username} removed.") }
                loadAdminData(url)
            }
        }
    }

    fun addIpPool(text: String, onAdded: () -> Unit) {
        val url = activeBaseUrl
        runBusy("pool_add") {
            repository.addIpPool(url, text).map { res ->
                val skippedInfo = if (res.skipped.isNotEmpty()) " (skipped: ${res.skipped.joinToString("; ")})" else ""
                _uiState.update {
                    it.copy(
                        ipPool = res.pool,
                        lastMessage = "${res.added ?: 0} IP(s) added$skippedInfo.",
                    )
                }
                onAdded()
            }
        }
    }

    fun removeIpPool(id: String) {
        val url = activeBaseUrl
        runBusy("pool_rm_$id") {
            repository.removeIpPool(url, id).map { res ->
                _uiState.update { it.copy(ipPool = res.pool, lastMessage = "IP removed from pool.") }
            }
        }
    }

    fun clearMessage() = _uiState.update { it.copy(lastMessage = null) }
    fun clearError() = _uiState.update { it.copy(error = null) }

    fun stop() {
        loadedForUrl = null
        activeBaseUrl = ""
        _uiState.value = SettingsUiState()
    }

    private fun runBusy(key: String, block: suspend () -> Result<Unit>) {
        viewModelScope.launch {
            _uiState.update { it.copy(busyKey = key, error = null) }
            block()
                .onFailure { err ->
                    _uiState.update { it.copy(error = repository.readableError(err)) }
                }
            _uiState.update { it.copy(busyKey = null) }
        }
    }

    private fun SettingsResponse.toForm() = CostsFormState(
        capital = fmtPlain(capital),
        slippagePct = fmtPlain(slippagePct),
        indexVolume = if (indexVolume == "future") "future" else "tv",
        realMaxOrderValue = fmtPlain(realMaxOrderValue),
        costsEnabled = costs.enabled,
        brokeragePerOrder = fmtPlain(costs.brokeragePerOrder),
        sttSellPct = fmtPlain(costs.sttSellPct),
        sttExercisePct = fmtPlain(costs.sttExercisePct),
        exchangePct = fmtPlain(costs.exchangePct),
        sebiPerCrore = fmtPlain(costs.sebiPerCrore),
        ipftPerCrore = fmtPlain(costs.ipftPerCrore),
        stampBuyPct = fmtPlain(costs.stampBuyPct),
        gstPct = fmtPlain(costs.gstPct),
        demoClockMode = demoClock.mode,
        demoClockSpeed = demoClock.speed.toString(),
    )

    private fun fmtPlain(v: Double): String =
        if (v == v.toLong().toDouble()) v.toLong().toString() else v.toString()
}
