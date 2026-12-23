package com.example.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.example.core.Formatters
import com.example.data.api.TradeModeResponse
import com.example.ui.theme.TradingTheme

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RealModeSheet(
    modeInfo: TradeModeResponse?,
    busy: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onConfirmReal: (password: String, confirmWord: String) -> Unit,
) {
    val c = TradingTheme.colors
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    var password by remember { mutableStateOf("") }
    var confirmWord by remember { mutableStateOf("") }
    val canGoReal = modeInfo?.canGoReal == true
    val ready = canGoReal && password.isNotEmpty() && confirmWord.trim().equals("REAL", ignoreCase = true) && !busy

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = c.surface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "Switch to REAL trading",
                style = MaterialTheme.typography.titleLarge,
                color = c.ink,
            )

            StatusBanner(
                text = "Orders will be sent to your ${modeInfo?.execBrokerName ?: "broker"} account using real money. Backtests and forward tests stay virtual. Real mode resets after 12 hours or server restart.",
                tone = BannerTone.WARNING,
            )

            if (!canGoReal) {
                StatusBanner(
                    text = modeInfo?.reason ?: "Real trading is not available right now.",
                    tone = BannerTone.ERROR,
                )
            } else {
                Text(
                    text = "Safety limit per order: ${Formatters.rupees(modeInfo.maxOrderValue ?: 500000.0)}. Orders are sent once and never retried automatically. Broker execution has not been verified against live accounts in this environment—start with a single lot.",
                    style = MaterialTheme.typography.bodySmall,
                    color = c.ink2,
                )

                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it },
                    label = { Text("Your TradingDesk password") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Password,
                        autoCorrectEnabled = false,
                        imeAction = ImeAction.Next,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("real_mode_password_input"),
                )

                OutlinedTextField(
                    value = confirmWord,
                    onValueChange = { confirmWord = it },
                    label = { Text("Type REAL to confirm") },
                    placeholder = { Text("REAL") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(
                        capitalization = KeyboardCapitalization.Characters,
                        autoCorrectEnabled = false,
                        imeAction = ImeAction.Done,
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("real_mode_confirm_input"),
                )

                if (!error.isNullOrBlank()) {
                    StatusBanner(text = error, tone = BannerTone.ERROR)
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedButton(
                    onClick = onDismiss,
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .testTag("real_mode_cancel_button"),
                ) {
                    Text("Stay on paper")
                }
                Button(
                    onClick = { onConfirmReal(password, confirmWord) },
                    enabled = ready,
                    shape = RoundedCornerShape(8.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = c.down,
                        contentColor = Color.White,
                    ),
                    modifier = Modifier
                        .weight(1f)
                        .height(48.dp)
                        .testTag("real_mode_enable_button"),
                ) {
                    if (busy) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp,
                            color = Color.White,
                        )
                    } else {
                        Text("Enable REAL")
                    }
                }
            }
        }
    }
}
