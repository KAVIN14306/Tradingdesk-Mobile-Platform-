package com.example.ui.settings

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.example.data.api.AdminUserDto
import com.example.data.api.IpPoolEntryDto
import com.example.ui.components.BannerTone
import com.example.ui.components.StatusBanner
import com.example.ui.components.StatusPill
import com.example.ui.theme.JetBrainsMonoFontFamily
import com.example.ui.theme.TradingTheme

@Composable
fun AdminUsersCard(
    users: List<AdminUserDto>,
    busyKey: String?,
    onApprove: (AdminUserDto) -> Unit,
    onDisable: (AdminUserDto) -> Unit,
    onDelete: (AdminUserDto) -> Unit,
) {
    val c = TradingTheme.colors
    var confirmRemove by remember { mutableStateOf<AdminUserDto?>(null) }
    val pendingCount = users.count { it.status == "pending" }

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
                Text("Users & Approvals", style = MaterialTheme.typography.titleMedium, color = c.ink)
                if (pendingCount > 0) {
                    StatusPill("$pendingCount waiting", c.amber, c.amberSoft, c.amber)
                }
            }
            if (pendingCount > 0) {
                StatusBanner(
                    text = "$pendingCount account(s) waiting for admin approval.",
                    tone = BannerTone.WARNING,
                )
            }
            if (users.isEmpty()) {
                Text("No users loaded.", style = MaterialTheme.typography.bodySmall, color = c.ink3)
            } else {
                users.forEachIndexed { idx, u ->
                    if (idx > 0) HorizontalDivider(color = c.line2)
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "${u.username} (${u.role})",
                                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                    color = c.ink,
                                )
                                Text(
                                    text = u.publicIp ?: if (u.role == "admin") "Server IP" else "No static IP",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = c.ink3,
                                )
                            }
                            when {
                                u.status == "pending" -> StatusPill("Pending", c.amber, c.amberSoft, c.amber)
                                u.status == "disabled" -> StatusPill("Disabled", c.down, c.downSoft, c.down)
                                u.online -> StatusPill("Online", c.up, c.upSoft, c.up)
                                else -> StatusPill("Offline", c.ink3, c.surface2, c.ink2)
                            }
                        }
                        if (u.role != "admin") {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                if (u.status != "active") {
                                    Button(
                                        onClick = { onApprove(u) },
                                        enabled = busyKey == null,
                                        modifier = Modifier.height(48.dp),
                                    ) { Text(if (u.status == "pending") "Approve" else "Enable") }
                                } else {
                                    OutlinedButton(
                                        onClick = { onDisable(u) },
                                        enabled = busyKey == null,
                                        modifier = Modifier.height(48.dp),
                                    ) { Text("Disable") }
                                }
                                OutlinedButton(
                                    onClick = { confirmRemove = u },
                                    enabled = busyKey == null,
                                    modifier = Modifier.height(48.dp),
                                ) { Text(if (u.status == "pending") "Reject" else "Remove", color = c.down) }
                            }
                        }
                    }
                }
            }
        }
    }

    confirmRemove?.let { u ->
        AlertDialog(
            onDismissRequest = { confirmRemove = null },
            title = { Text("Remove ${u.username}?") },
            text = { Text("Their account sign-in will be deleted and any assigned static IP returns to the pool.") },
            confirmButton = {
                Button(
                    onClick = {
                        confirmRemove = null
                        onDelete(u)
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = c.down),
                ) { Text("Remove") }
            },
            dismissButton = { TextButton(onClick = { confirmRemove = null }) { Text("Cancel") } },
        )
    }
}

@Composable
fun AdminIpPoolCard(
    pool: List<IpPoolEntryDto>,
    busyKey: String?,
    onAddPool: (String, () -> Unit) -> Unit,
    onRemoveEntry: (String) -> Unit,
) {
    val c = TradingTheme.colors
    var draft by remember { mutableStateOf("") }
    val freeCount = pool.count { it.userId == null }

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
                Text("Static IP Pool", style = MaterialTheme.typography.titleMedium, color = c.ink)
                StatusPill(
                    label = "$freeCount free / ${pool.size}",
                    dotColor = if (freeCount > 0) c.up else c.amber,
                    backgroundColor = if (freeCount > 0) c.upSoft else c.amberSoft,
                    textColor = if (freeCount > 0) c.up else c.amber,
                )
            }
            Text(
                text = "One entry per line: private IP, space, then reserved public IP.",
                style = MaterialTheme.typography.bodySmall,
                color = c.ink3,
            )
            OutlinedTextField(
                value = draft,
                onValueChange = { draft = it },
                placeholder = { Text("10.0.0.21 129.213.10.5") },
                textStyle = TextStyle(fontFamily = JetBrainsMonoFontFamily, fontSize = 12.sp, color = c.ink),
                minLines = 2,
                maxLines = 5,
                modifier = Modifier.fillMaxWidth(),
            )
            Button(
                onClick = { onAddPool(draft) { draft = "" } },
                enabled = draft.isNotBlank() && busyKey == null,
                modifier = Modifier.height(48.dp),
            ) {
                Icon(Icons.Outlined.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(4.dp))
                Text("Add to pool")
            }

            if (pool.isNotEmpty()) {
                HorizontalDivider(color = c.line2)
                pool.forEach { e ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(e.publicIp, fontFamily = JetBrainsMonoFontFamily, fontWeight = FontWeight.Medium, color = c.ink)
                            Text(
                                text = "priv ${e.privateIp} · ${e.username ?: "Free"}",
                                style = MaterialTheme.typography.labelSmall,
                                color = c.ink3,
                            )
                        }
                        if (e.userId == null) {
                            IconButton(
                                onClick = { onRemoveEntry(e.id) },
                                enabled = busyKey == null,
                            ) {
                                Icon(Icons.Outlined.DeleteOutline, contentDescription = "Remove IP", tint = c.down)
                            }
                        }
                    }
                }
            }
        }
    }
}
