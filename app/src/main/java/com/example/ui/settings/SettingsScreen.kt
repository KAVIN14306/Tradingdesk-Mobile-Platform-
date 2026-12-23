package com.example.ui.settings

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.Logout
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.SettingsBrightness
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.api.UserDto
import com.example.ui.components.AccentSwatchRow
import com.example.ui.components.BannerTone
import com.example.ui.components.StatusBanner
import com.example.ui.theme.AccentPreset
import com.example.ui.theme.ThemeMode
import com.example.ui.theme.TradingTheme

@Composable
fun SettingsScreen(
    user: UserDto,
    serverBaseUrl: String,
    viewModel: SettingsViewModel,
    themeMode: ThemeMode,
    accentPreset: AccentPreset,
    onSelectThemeMode: (ThemeMode) -> Unit,
    onSelectAccent: (AccentPreset) -> Unit,
    onEditServerUrl: () -> Unit,
    onRefreshMarket: () -> Unit,
    onShowMessage: (String) -> Unit,
    onLogout: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = TradingTheme.colors
    val state by viewModel.uiState.collectAsState()
    var oldPw by remember { mutableStateOf("") }
    var newPw by remember { mutableStateOf("") }

    LaunchedEffect(serverBaseUrl) { viewModel.ensureLoaded(serverBaseUrl) }
    LaunchedEffect(state.lastMessage) {
        val msg = state.lastMessage ?: return@LaunchedEffect
        onShowMessage(msg)
        viewModel.clearMessage()
    }

    Column(modifier = modifier.fillMaxSize().background(c.bg)) {
        Surface(color = c.surface, modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Settings", style = MaterialTheme.typography.titleLarge, color = c.ink)
                    Text(
                        text = "Appearance, trading costs, brokers & account",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.ink3,
                    )
                }
                IconButton(
                    onClick = { viewModel.refreshAll(); onRefreshMarket() },
                    modifier = Modifier.testTag("settings_refresh_button"),
                ) {
                    Icon(Icons.Outlined.Refresh, contentDescription = "Refresh settings", tint = c.ink2)
                }
            }
        }
        HorizontalDivider(color = c.line)

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (!state.error.isNullOrBlank()) {
                item {
                    StatusBanner(
                        text = state.error!!,
                        tone = BannerTone.ERROR,
                        actionLabel = "Dismiss",
                        onAction = viewModel::clearError,
                    )
                }
            }

            // Appearance Card
            item {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = c.surface,
                    border = BorderStroke(1.dp, c.line),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Appearance", style = MaterialTheme.typography.titleMedium, color = c.ink)
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf(
                                Triple(ThemeMode.SYSTEM, "System", Icons.Outlined.SettingsBrightness),
                                Triple(ThemeMode.LIGHT, "Light", Icons.Outlined.LightMode),
                                Triple(ThemeMode.DARK, "Dark", Icons.Outlined.DarkMode),
                            ).forEach { (mode, label, icon) ->
                                FilterChip(
                                    selected = themeMode == mode,
                                    onClick = { onSelectThemeMode(mode) },
                                    label = { Text(label) },
                                    leadingIcon = { Icon(icon, contentDescription = null, modifier = Modifier.size(16.dp)) },
                                    modifier = Modifier.testTag("theme_mode_${mode.id}"),
                                )
                            }
                        }
                        Text("Accent Color", style = MaterialTheme.typography.labelMedium, color = c.ink2)
                        AccentSwatchRow(selected = accentPreset, onSelect = onSelectAccent)
                    }
                }
            }

            if (state.loading && state.settings == null) {
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(20.dp),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        CircularProgressIndicator(color = c.accent, strokeWidth = 2.5.dp, modifier = Modifier.size(22.dp))
                        Spacer(Modifier.width(10.dp))
                        Text("Loading server settings…", style = MaterialTheme.typography.bodySmall, color = c.ink2)
                    }
                }
            }

            state.settings?.let { s ->
                // Trading Costs & Capital
                item {
                    CostsAndCapitalCard(
                        isAdmin = s.isAdmin,
                        mode = s.mode,
                        form = state.form,
                        busy = state.busyKey == "gen",
                        onUpdate = viewModel::updateForm,
                        onApply2026Rates = viewModel::applyStandard2026Rates,
                        onSave = viewModel::saveGeneralSettings,
                    )
                }

                // Market Data & Angel One SmartAPI
                item {
                    MarketDataAndAngelCard(
                        settings = s,
                        busyKey = state.busyKey,
                        onSetMode = { viewModel.setMarketMode(it, onRefreshMarket) },
                        onSetFeed = { viewModel.setFeedSource(it, onRefreshMarket) },
                        onSaveAngel = viewModel::saveAngelCreds,
                        onRefreshInstruments = viewModel::refreshInstruments,
                    )
                }

                // Order Broker & DhanHQ v2
                item {
                    OrderBrokerAndDhanCard(
                        settings = s,
                        myIp = state.myIp,
                        ipCheck = state.ipCheck,
                        ipCheckError = state.ipCheckError,
                        consentUrl = state.dhanConsentUrl,
                        busyKey = state.busyKey,
                        onSetExecBroker = { viewModel.setExecBroker(it, onRefreshMarket) },
                        onSaveDhan = viewModel::saveDhanCreds,
                        onFetchConsentUrl = viewModel::fetchDhanConsentUrl,
                        onConsumeConsentUrl = viewModel::clearDhanConsentUrl,
                        onFinishConsent = viewModel::finishDhanConsent,
                        onCheckMyIp = viewModel::checkMyIp,
                        onShowMessage = onShowMessage,
                    )
                }

                // Admin-only sections
                if (s.isAdmin) {
                    item {
                        AdminUsersCard(
                            users = state.users,
                            busyKey = state.busyKey,
                            onApprove = viewModel::approveUser,
                            onDisable = viewModel::disableUser,
                            onDelete = viewModel::deleteUser,
                        )
                    }
                    item {
                        AdminIpPoolCard(
                            pool = state.ipPool,
                            busyKey = state.busyKey,
                            onAddPool = viewModel::addIpPool,
                            onRemoveEntry = viewModel::removeIpPool,
                        )
                    }
                }
            }

            // Account, Password & Connection
            item {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = c.surface,
                    border = BorderStroke(1.dp, c.line),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Account & Security", style = MaterialTheme.typography.titleMedium, color = c.ink)
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("Signed in as", style = MaterialTheme.typography.bodyMedium, color = c.ink2)
                            Text(
                                text = "${user.username} (${user.role})",
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = c.ink,
                            )
                        }
                        Text(
                            text = "Server: $serverBaseUrl",
                            style = MaterialTheme.typography.bodySmall,
                            color = c.ink3,
                        )
                        HorizontalDivider(color = c.line2)
                        Text("Change Password", style = MaterialTheme.typography.titleSmall, color = c.ink)
                        OutlinedTextField(
                            value = oldPw,
                            onValueChange = { oldPw = it },
                            label = { Text("Current password") },
                            singleLine = true,
                            visualTransformation = PasswordVisualTransformation(),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        OutlinedTextField(
                            value = newPw,
                            onValueChange = { newPw = it },
                            label = { Text("New password (8+ chars)") },
                            singleLine = true,
                            visualTransformation = PasswordVisualTransformation(),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Button(
                            onClick = { viewModel.changePassword(oldPw, newPw) { oldPw = ""; newPw = "" } },
                            enabled = oldPw.isNotEmpty() && newPw.length >= 8 && state.busyKey == null,
                            modifier = Modifier.fillMaxWidth().height(48.dp).testTag("settings_change_pw_button"),
                        ) { Text("Update Password") }

                        HorizontalDivider(color = c.line2)
                        Text(
                            text = "JWT sessions are encrypted with Android Keystore (AES-256-GCM). Broker secrets remain encrypted on your Node.js backend.",
                            style = MaterialTheme.typography.bodySmall,
                            color = c.ink3,
                        )
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            OutlinedButton(
                                onClick = onEditServerUrl,
                                modifier = Modifier.weight(1f).height(48.dp).testTag("settings_server_button"),
                            ) { Text("Server URL") }
                            Button(
                                onClick = onLogout,
                                modifier = Modifier.weight(1f).height(48.dp).testTag("sign_out_button"),
                            ) {
                                Icon(Icons.Outlined.Logout, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(stringResource(R.string.sign_out))
                            }
                        }
                    }
                }
            }

            item { Spacer(Modifier.height(18.dp)) }
        }
    }
}

@Composable
private fun CostsAndCapitalCard(
    isAdmin: Boolean,
    mode: String,
    form: CostsFormState,
    busy: Boolean,
    onUpdate: ((CostsFormState) -> CostsFormState) -> Unit,
    onApply2026Rates: () -> Unit,
    onSave: () -> Unit,
) {
    val c = TradingTheme.colors
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = c.surface,
        border = BorderStroke(1.dp, c.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Trading Costs & Capital", style = MaterialTheme.typography.titleMedium, color = c.ink)
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = form.capital,
                    onValueChange = { v -> onUpdate { it.copy(capital = v) } },
                    label = { Text("Capital (₹)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = form.slippagePct,
                    onValueChange = { v -> onUpdate { it.copy(slippagePct = v) } },
                    label = { Text("Slippage (%)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(0.8f),
                )
            }
            Text("Index Volume Source", style = MaterialTheme.typography.labelMedium, color = c.ink2)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = form.indexVolume == "tv",
                    onClick = { onUpdate { it.copy(indexVolume = "tv") } },
                    label = { Text("Stock sum (TV)") },
                )
                FilterChip(
                    selected = form.indexVolume == "future",
                    onClick = { onUpdate { it.copy(indexVolume = "future") } },
                    label = { Text("Near future") },
                )
            }
            if (isAdmin) {
                OutlinedTextField(
                    value = form.realMaxOrderValue,
                    onValueChange = { v -> onUpdate { it.copy(realMaxOrderValue = v) } },
                    label = { Text("Max real order value (₹)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Charge brokerage & taxes in backtests", style = MaterialTheme.typography.bodyMedium, color = c.ink, modifier = Modifier.weight(1f))
                Switch(
                    checked = form.costsEnabled,
                    onCheckedChange = { v -> onUpdate { it.copy(costsEnabled = v) } },
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = form.brokeragePerOrder,
                    onValueChange = { v -> onUpdate { it.copy(brokeragePerOrder = v) } },
                    label = { Text("Brokerage (₹)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = form.gstPct,
                    onValueChange = { v -> onUpdate { it.copy(gstPct = v) } },
                    label = { Text("GST (%)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(1f),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = form.sttSellPct,
                    onValueChange = { v -> onUpdate { it.copy(sttSellPct = v) } },
                    label = { Text("STT sell (%)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = form.sttExercisePct,
                    onValueChange = { v -> onUpdate { it.copy(sttExercisePct = v) } },
                    label = { Text("STT exer. (%)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(1f),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = form.exchangePct,
                    onValueChange = { v -> onUpdate { it.copy(exchangePct = v) } },
                    label = { Text("Exch. (%)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = form.stampBuyPct,
                    onValueChange = { v -> onUpdate { it.copy(stampBuyPct = v) } },
                    label = { Text("Stamp buy (%)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(1f),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = form.sebiPerCrore,
                    onValueChange = { v -> onUpdate { it.copy(sebiPerCrore = v) } },
                    label = { Text("SEBI (₹/Cr)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = form.ipftPerCrore,
                    onValueChange = { v -> onUpdate { it.copy(ipftPerCrore = v) } },
                    label = { Text("IPFT (₹/Cr)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(1f),
                )
            }

            if (isAdmin && mode == "demo") {
                HorizontalDivider(color = c.line2)
                Text("Simulator Clock", style = MaterialTheme.typography.titleSmall, color = c.ink)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    FilterChip(
                        selected = form.demoClockMode == "replay",
                        onClick = { onUpdate { it.copy(demoClockMode = "replay") } },
                        label = { Text("Replay") },
                    )
                    FilterChip(
                        selected = form.demoClockMode == "real",
                        onClick = { onUpdate { it.copy(demoClockMode = "real") } },
                        label = { Text("Real time") },
                    )
                    if (form.demoClockMode == "replay") {
                        OutlinedTextField(
                            value = form.demoClockSpeed,
                            onValueChange = { v -> onUpdate { it.copy(demoClockSpeed = v.filter { ch -> ch.isDigit() }) } },
                            label = { Text("Speed ×") },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = onApply2026Rates,
                    modifier = Modifier.weight(1f).height(48.dp).testTag("settings_2026_rates_button"),
                ) { Text("2026 NSE Rates") }
                Button(
                    onClick = onSave,
                    enabled = !busy,
                    modifier = Modifier.weight(1f).height(48.dp).testTag("settings_save_general_button"),
                ) { Text(if (busy) "Saving…" else "Save changes") }
            }
        }
    }
}
