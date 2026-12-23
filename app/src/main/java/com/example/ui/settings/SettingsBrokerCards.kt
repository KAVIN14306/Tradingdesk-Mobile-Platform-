package com.example.ui.settings

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.OpenInBrowser
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.api.DhanCredsRequest
import com.example.data.api.IpCheckResponse
import com.example.data.api.MyIpResponse
import com.example.data.api.SettingsResponse
import com.example.ui.components.BannerTone
import com.example.ui.components.StatusBanner
import com.example.ui.components.StatusPill
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.TradingTheme

@Composable
fun MarketDataAndAngelCard(
    settings: SettingsResponse,
    busyKey: String?,
    onSetMode: (String) -> Unit,
    onSetFeed: (String) -> Unit,
    onSaveAngel: (String, String, String, String, () -> Unit) -> Unit,
    onRefreshInstruments: () -> Unit,
) {
    val c = TradingTheme.colors
    var apiKey by remember { mutableStateOf("") }
    var clientCode by remember { mutableStateOf("") }
    var pin by remember { mutableStateOf("") }
    var totpSecret by remember { mutableStateOf("") }

    val admin = settings.isAdmin
    val a = settings.angel
    val d = settings.dhan
    val feedSrc = settings.feed?.source ?: "shared"
    val src = settings.dataSource
    val srcOk = when {
        src == "demo" -> false
        admin -> if (src == "dhan") d.connected else a.connected
        feedSrc == "own" -> a.connected
        feedSrc == "own-dhan" -> d.connected
        else -> settings.dataFeed.connected
    }

    Surface(
        color = c.surface,
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, c.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Market Data", style = MaterialTheme.typography.titleMedium, color = c.ink)
                if (src == "demo") {
                    StatusPill("Simulator", c.amber, c.amberSoft, c.amber)
                } else {
                    val label = if (src == "dhan") "Dhan" else "Angel One"
                    StatusPill(
                        label = "$label ${if (srcOk) "live" else "offline"}",
                        dotColor = if (srcOk) c.up else c.amber,
                        backgroundColor = if (srcOk) c.upSoft else c.amberSoft,
                        textColor = if (srcOk) c.up else c.amber,
                    )
                }
            }

            if (admin) {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    listOf("demo" to "Simulator", "angel" to "Angel One", "dhan" to "Dhan").forEach { (k, lbl) ->
                        FilterChip(
                            selected = settings.mode == k,
                            onClick = { if (settings.mode != k) onSetMode(k) },
                            label = { Text(lbl) },
                            enabled = busyKey == null,
                        )
                    }
                }
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    listOf("shared" to "Shared feed", "own" to "My Angel One", "own-dhan" to "My Dhan").forEach { (k, lbl) ->
                        FilterChip(
                            selected = feedSrc == k,
                            onClick = { if (feedSrc != k) onSetFeed(k) },
                            label = { Text(lbl) },
                            enabled = busyKey == null,
                        )
                    }
                }
            }

            if (!a.error.isNullOrBlank()) {
                StatusBanner(text = a.error, tone = BannerTone.ERROR)
            }

            Text("Angel One SmartAPI Credentials", style = MaterialTheme.typography.titleSmall, color = c.ink)
            Text(
                text = if (a.configured) {
                    "Saved for client ${a.clientCode ?: "—"}. Encrypted on the server and never stored on this device. Enter all four fields to replace."
                } else {
                    "Credentials are encrypted on the Node.js backend and never saved on this phone."
                },
                style = MaterialTheme.typography.bodySmall,
                color = c.ink3,
            )

            OutlinedTextField(
                value = apiKey,
                onValueChange = { apiKey = it },
                label = { Text("API key") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = clientCode,
                onValueChange = { clientCode = it },
                label = { Text("Client code") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = pin,
                    onValueChange = { pin = it },
                    label = { Text("PIN") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = totpSecret,
                    onValueChange = { totpSecret = it },
                    label = { Text("TOTP secret") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    modifier = Modifier.weight(1f),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                val allFilled = apiKey.isNotBlank() && clientCode.isNotBlank() && pin.isNotBlank() && totpSecret.isNotBlank()
                Button(
                    onClick = {
                        onSaveAngel(apiKey, clientCode, pin, totpSecret) {
                            apiKey = ""
                            clientCode = ""
                            pin = ""
                            totpSecret = ""
                        }
                    },
                    enabled = allFilled && busyKey == null,
                    modifier = Modifier.weight(1f).height(48.dp).testTag("settings_save_angel_button"),
                ) {
                    Icon(Icons.Outlined.Bolt, contentDescription = null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("Save & test")
                }
                OutlinedButton(
                    onClick = onRefreshInstruments,
                    enabled = busyKey == null && settings.dataFeed.live,
                    modifier = Modifier.height(48.dp).testTag("settings_refresh_inst_button"),
                ) {
                    Icon(Icons.Outlined.Refresh, contentDescription = "Refresh instruments", modifier = Modifier.size(18.dp))
                }
            }
            settings.instruments?.let { inst ->
                Text(
                    text = if (inst.source == "builtin") "Instruments: built-in list" else "Instruments: ${inst.count ?: 0} loaded",
                    style = MaterialTheme.typography.labelSmall,
                    color = c.ink3,
                )
            }
        }
    }
}

@Composable
fun OrderBrokerAndDhanCard(
    settings: SettingsResponse,
    myIp: MyIpResponse?,
    ipCheck: IpCheckResponse?,
    ipCheckError: String?,
    consentUrl: String?,
    busyKey: String?,
    onSetExecBroker: (String) -> Unit,
    onSaveDhan: (DhanCredsRequest, () -> Unit) -> Unit,
    onFetchConsentUrl: () -> Unit,
    onConsumeConsentUrl: () -> Unit,
    onFinishConsent: (String, () -> Unit) -> Unit,
    onCheckMyIp: () -> Unit,
    onShowMessage: (String) -> Unit,
) {
    val c = TradingTheme.colors
    val context = LocalContext.current
    val d = settings.dhan
    val ex = settings.execBroker
    val exOk = if (ex == "dhan") d.connected else if (ex == "angel") settings.angel.connected else false

    var method by remember(d.method) { mutableStateOf(d.method ?: "totp") }
    var clientId by remember { mutableStateOf("") }
    var pin by remember { mutableStateOf("") }
    var totpSecret by remember { mutableStateOf("") }
    var apiKey by remember { mutableStateOf("") }
    var apiSecret by remember { mutableStateOf("") }
    var accessToken by remember { mutableStateOf("") }
    var tokenId by remember { mutableStateOf("") }

    LaunchedEffect(consentUrl) {
        val url = consentUrl ?: return@LaunchedEffect
        val parsed = runCatching { Uri.parse(url) }.getOrNull()
        if (parsed != null && (parsed.scheme == "https" || parsed.scheme == "http")) {
            runCatching {
                context.startActivity(Intent(Intent.ACTION_VIEW, parsed))
            }.onFailure {
                onShowMessage("Could not open browser for Dhan login.")
            }
        } else {
            onShowMessage("Blocked unexpected login URL scheme.")
        }
        onConsumeConsentUrl()
    }

    Surface(
        color = c.surface,
        shape = RoundedCornerShape(12.dp),
        border = BorderStroke(1.dp, c.line),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Order Broker (Real Mode)", style = MaterialTheme.typography.titleMedium, color = c.ink)
                if (ex == "none") {
                    StatusPill("Inactive", c.ink3, c.surface2, c.ink2)
                } else {
                    StatusPill(
                        label = if (ex == "dhan") "Dhan" else "Angel One",
                        dotColor = if (exOk) c.up else c.amber,
                        backgroundColor = if (exOk) c.upSoft else c.amberSoft,
                        textColor = if (exOk) c.up else c.amber,
                    )
                }
            }

            Text(
                text = "Paper trading never touches a broker. Broker execution stays inactive while market data uses the simulator.",
                style = MaterialTheme.typography.bodySmall,
                color = c.ink3,
            )

            // Non-admin static IP section
            if (!settings.isAdmin) {
                MyIpSection(
                    myIp = myIp,
                    ipCheck = ipCheck,
                    ipCheckError = ipCheckError,
                    checking = busyKey == "ipcheck",
                    onCheck = onCheckMyIp,
                    onCopy = { ip ->
                        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        cm.setPrimaryClip(ClipData.newPlainText("TradingDesk Static IP", ip))
                        onShowMessage("Static IP copied.")
                    },
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = ex == "angel",
                    onClick = { onSetExecBroker("angel") },
                    label = { Text("Angel One") },
                    enabled = ex != "none" && busyKey == null,
                )
                FilterChip(
                    selected = ex == "dhan",
                    onClick = { onSetExecBroker("dhan") },
                    label = { Text("Dhan") },
                    enabled = ex != "none" && busyKey == null,
                )
            }

            if (!d.error.isNullOrBlank()) {
                StatusBanner(text = d.error, tone = BannerTone.ERROR)
            }

            Text("DhanHQ v2 Token Method", style = MaterialTheme.typography.titleSmall, color = c.ink)
            if (d.configured) {
                val expTxt = d.expiresAt?.let { " · valid until ${Formatters.istDateTime(it / 1000L)}" }.orEmpty()
                Text(
                    text = "Saved for client ${d.clientId ?: "—"} (${d.method ?: "dhan"})$expTxt",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.ink2,
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                listOf("totp" to "PIN + TOTP", "apikey" to "API key", "token" to "Paste token").forEach { (k, lbl) ->
                    FilterChip(selected = method == k, onClick = { method = k }, label = { Text(lbl) })
                }
            }

            OutlinedTextField(
                value = clientId,
                onValueChange = { clientId = it },
                label = { Text("Dhan client ID") },
                placeholder = { Text(d.clientId ?: "") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )

            val hasClient = clientId.isNotBlank() || !d.clientId.isNullOrBlank()
            when (method) {
                "totp" -> {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedTextField(
                            value = pin,
                            onValueChange = { pin = it },
                            label = { Text("PIN") },
                            singleLine = true,
                            visualTransformation = PasswordVisualTransformation(),
                            modifier = Modifier.weight(1f),
                        )
                        OutlinedTextField(
                            value = totpSecret,
                            onValueChange = { totpSecret = it },
                            label = { Text("TOTP secret") },
                            singleLine = true,
                            visualTransformation = PasswordVisualTransformation(),
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Button(
                        onClick = {
                            onSaveDhan(
                                DhanCredsRequest(
                                    method = "totp",
                                    clientId = clientId.trim().ifBlank { null },
                                    pin = pin.trim(),
                                    totpSecret = totpSecret.trim(),
                                ),
                            ) { pin = ""; totpSecret = "" }
                        },
                        enabled = hasClient && pin.isNotBlank() && totpSecret.isNotBlank() && busyKey == null,
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                    ) { Text("Save & Renew Dhan Token") }
                }
                "apikey" -> {
                    OutlinedTextField(
                        value = apiKey,
                        onValueChange = { apiKey = it },
                        label = { Text("API key") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = apiSecret,
                        onValueChange = { apiSecret = it },
                        label = { Text("API secret") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = {
                                onSaveDhan(
                                    DhanCredsRequest(
                                        method = "apikey",
                                        clientId = clientId.trim().ifBlank { null },
                                        apiKey = apiKey.trim(),
                                        apiSecret = apiSecret.trim(),
                                    ),
                                ) { apiSecret = "" }
                            },
                            enabled = hasClient && apiKey.isNotBlank() && apiSecret.isNotBlank() && busyKey == null,
                            modifier = Modifier.weight(1f).height(48.dp),
                        ) { Text("Save keys") }
                        Button(
                            onClick = onFetchConsentUrl,
                            enabled = (d.apiKeySaved || (apiKey.isNotBlank() && apiSecret.isNotBlank())) && busyKey == null,
                            modifier = Modifier.weight(1f).height(48.dp),
                        ) {
                            Icon(Icons.Outlined.OpenInBrowser, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("1. Login")
                        }
                    }
                    OutlinedTextField(
                        value = tokenId,
                        onValueChange = { tokenId = it },
                        label = { Text("2. Paste tokenId or redirect URL") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = { onFinishConsent(tokenId) { tokenId = "" } },
                        enabled = tokenId.isNotBlank() && busyKey == null,
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                    ) { Text("Connect with tokenId") }
                }
                else -> {
                    OutlinedTextField(
                        value = accessToken,
                        onValueChange = { accessToken = it },
                        label = { Text("24h Access token") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = {
                            onSaveDhan(
                                DhanCredsRequest(
                                    method = "token",
                                    clientId = clientId.trim().ifBlank { null },
                                    accessToken = accessToken.trim(),
                                ),
                            ) { accessToken = "" }
                        },
                        enabled = hasClient && accessToken.isNotBlank() && busyKey == null,
                        modifier = Modifier.fillMaxWidth().height(48.dp),
                    ) { Text("Save & Test Dhan Token") }
                }
            }
        }
    }
}

@Composable
private fun MyIpSection(
    myIp: MyIpResponse?,
    ipCheck: IpCheckResponse?,
    ipCheckError: String?,
    checking: Boolean,
    onCheck: () -> Unit,
    onCopy: (String) -> Unit,
) {
    val c = TradingTheme.colors
    Surface(
        color = c.surface2,
        shape = RoundedCornerShape(10.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Your Static IP", style = MaterialTheme.typography.labelLarge, color = c.ink)
            val ip = myIp?.publicIp
            if (myIp?.assigned == true && !ip.isNullOrBlank()) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = ip,
                        fontFamily = JetBrainsMonoFontFamily,
                        fontWeight = FontWeight.SemiBold,
                        color = c.ink,
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedButton(onClick = { onCopy(ip) }, modifier = Modifier.height(48.dp)) {
                        Icon(Icons.Outlined.ContentCopy, contentDescription = "Copy IP", modifier = Modifier.size(16.dp))
                    }
                    OutlinedButton(onClick = onCheck, enabled = !checking, modifier = Modifier.height(48.dp)) {
                        Text(if (checking) "Checking…" else "Check")
                    }
                }
                if (ipCheckError != null) {
                    StatusBanner(text = ipCheckError, tone = BannerTone.ERROR)
                } else if (ipCheck != null) {
                    StatusBanner(
                        text = if (ipCheck.match) "Working: outbound requests leave from ${ipCheck.seen}."
                        else "Mismatch: seen ${ipCheck.seen ?: "unknown"}, expected ${ipCheck.expected}.",
                        tone = if (ipCheck.match) BannerTone.SUCCESS else BannerTone.ERROR,
                    )
                }
            } else {
                StatusBanner(
                    text = "No static IP assigned yet. Paper trading works normally; ask the admin to add IPs to the pool.",
                    tone = BannerTone.WARNING,
                )
            }
        }
    }
}
