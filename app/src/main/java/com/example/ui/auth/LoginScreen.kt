package com.example.ui.auth

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DarkMode
import androidx.compose.material.icons.outlined.Dns
import androidx.compose.material.icons.outlined.LightMode
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.BuildConfig
import com.example.R
import com.example.ui.components.BannerTone
import com.example.ui.components.IronCondorHeroCard
import com.example.ui.components.StatusBanner
import com.example.ui.theme.TradingTheme

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LoginScreen(
    state: AuthUiState,
    isDark: Boolean,
    onToggleTheme: () -> Unit,
    onUsernameChange: (String) -> Unit,
    onPasswordChange: (String) -> Unit,
    onTogglePasswordVisibility: () -> Unit,
    onToggleMode: () -> Unit,
    onSubmit: () -> Unit,
    onOpenServerSheet: () -> Unit,
    onCloseServerSheet: () -> Unit,
    onServerDraftChange: (String) -> Unit,
    onSaveServerUrl: () -> Unit,
) {
    val c = TradingTheme.colors

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(c.bg)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .imePadding(),
        contentAlignment = Alignment.TopCenter,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .widthIn(max = 520.dp)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // Top bar: Server URL chip + Theme toggle
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    onClick = onOpenServerSheet,
                    shape = RoundedCornerShape(99.dp),
                    color = c.surface,
                    border = BorderStroke(1.dp, c.line),
                    modifier = Modifier
                        .weight(1f, fill = false)
                        .testTag("server_url_chip"),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.Dns,
                            contentDescription = stringResource(R.string.cd_server_settings),
                            tint = if (state.serverBaseUrl.isBlank()) c.amber else c.up,
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            text = if (state.serverBaseUrl.isBlank()) {
                                stringResource(R.string.server_configure_action)
                            } else {
                                state.serverBaseUrl.removePrefix("https://").removePrefix("http://")
                            },
                            style = MaterialTheme.typography.labelMedium,
                            color = c.ink,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                IconButton(
                    onClick = onToggleTheme,
                    modifier = Modifier.testTag("theme_toggle_button"),
                ) {
                    Icon(
                        imageVector = if (isDark) Icons.Outlined.LightMode else Icons.Outlined.DarkMode,
                        contentDescription = stringResource(R.string.cd_toggle_theme),
                        tint = c.ink2,
                        modifier = Modifier.size(22.dp),
                    )
                }
            }

            IronCondorHeroCard(
                headline = stringResource(R.string.login_headline),
            )

            // Main auth card
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp),
                color = c.surface,
                border = BorderStroke(1.dp, c.line),
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    val isRegister = state.mode == AuthMode.REGISTER
                    val noUsers = state.authStatus?.hasUsers == false

                    Text(
                        text = when {
                            !isRegister -> stringResource(R.string.login_title)
                            noUsers -> stringResource(R.string.register_first_title)
                            else -> stringResource(R.string.register_title)
                        },
                        style = MaterialTheme.typography.titleLarge,
                        color = c.ink,
                    )

                    if (isRegister && noUsers) {
                        Text(
                            text = stringResource(R.string.register_first_hint),
                            style = MaterialTheme.typography.bodySmall,
                            color = c.ink2,
                        )
                    } else if (isRegister && state.authStatus?.approvalRequired == true) {
                        Text(
                            text = stringResource(R.string.register_approval_hint),
                            style = MaterialTheme.typography.bodySmall,
                            color = c.ink2,
                        )
                    }

                    if (state.serverBaseUrl.isBlank()) {
                        StatusBanner(
                            text = stringResource(R.string.server_not_configured),
                            tone = BannerTone.WARNING,
                            actionLabel = "Set URL",
                            onAction = onOpenServerSheet,
                        )
                    }

                    OutlinedTextField(
                        value = state.username,
                        onValueChange = onUsernameChange,
                        label = { Text(stringResource(R.string.label_username)) },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(
                            capitalization = KeyboardCapitalization.None,
                            autoCorrectEnabled = false,
                            imeAction = ImeAction.Next,
                        ),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("username_input"),
                    )

                    OutlinedTextField(
                        value = state.password,
                        onValueChange = onPasswordChange,
                        label = { Text(stringResource(R.string.label_password)) },
                        supportingText = if (isRegister) {
                            { Text(stringResource(R.string.hint_password_register)) }
                        } else null,
                        singleLine = true,
                        visualTransformation = if (state.showPassword) {
                            VisualTransformation.None
                        } else {
                            PasswordVisualTransformation()
                        },
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Password,
                            autoCorrectEnabled = false,
                            imeAction = ImeAction.Done,
                        ),
                        keyboardActions = KeyboardActions(onDone = { onSubmit() }),
                        trailingIcon = {
                            IconButton(
                                onClick = onTogglePasswordVisibility,
                                modifier = Modifier.testTag("password_visibility_toggle"),
                            ) {
                                Icon(
                                    imageVector = if (state.showPassword) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                                    contentDescription = stringResource(R.string.cd_toggle_password),
                                    modifier = Modifier.size(20.dp),
                                )
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("password_input"),
                    )

                    // Approval / status / error messages
                    AnimatedVisibility(visible = state.approvalNotice != null) {
                        when (state.approvalNotice?.state) {
                            "active" -> StatusBanner(
                                text = stringResource(R.string.approval_active),
                                tone = BannerTone.SUCCESS,
                            )
                            "disabled" -> StatusBanner(
                                text = stringResource(R.string.approval_disabled),
                                tone = BannerTone.ERROR,
                            )
                            "pending" -> StatusBanner(
                                text = state.approvalNotice.username?.let {
                                    "Waiting for admin approval for $it. This screen updates automatically."
                                } ?: stringResource(R.string.approval_pending),
                                tone = BannerTone.INFO,
                            )
                        }
                    }

                    if (!state.infoMessage.isNullOrBlank() && state.approvalNotice == null) {
                        StatusBanner(text = state.infoMessage, tone = BannerTone.INFO)
                    }

                    if (!state.error.isNullOrBlank()) {
                        StatusBanner(text = state.error, tone = BannerTone.ERROR)
                    }

                    Button(
                        onClick = onSubmit,
                        enabled = !state.isSubmitting,
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .testTag("auth_submit_button"),
                    ) {
                        if (state.isSubmitting) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(20.dp),
                                strokeWidth = 2.dp,
                                color = MaterialTheme.colorScheme.onPrimary,
                            )
                        } else {
                            Text(
                                text = if (isRegister) {
                                    stringResource(R.string.action_create_account)
                                } else {
                                    stringResource(R.string.action_sign_in)
                                },
                                style = MaterialTheme.typography.labelLarge,
                            )
                        }
                    }

                    if (state.authStatus?.hasUsers == true && state.authStatus.signupOpen) {
                        TextButton(
                            onClick = onToggleMode,
                            modifier = Modifier
                                .fillMaxWidth()
                                .testTag("auth_mode_switch_button"),
                        ) {
                            Text(
                                text = if (isRegister) {
                                    stringResource(R.string.action_switch_to_login)
                                } else {
                                    stringResource(R.string.action_switch_to_register)
                                },
                            )
                        }
                    }
                }
            }

            Text(
                text = stringResource(R.string.disclaimer_simulated),
                style = MaterialTheme.typography.bodySmall,
                color = c.ink3,
                modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp),
            )
            Spacer(Modifier.height(8.dp))
        }
    }

    if (state.showServerSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = onCloseServerSheet,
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
                    text = stringResource(R.string.server_sheet_title),
                    style = MaterialTheme.typography.titleLarge,
                    color = c.ink,
                )
                Text(
                    text = stringResource(R.string.server_url_help),
                    style = MaterialTheme.typography.bodySmall,
                    color = c.ink2,
                )
                OutlinedTextField(
                    value = state.serverDraftUrl,
                    onValueChange = onServerDraftChange,
                    label = { Text(stringResource(R.string.server_url_label)) },
                    placeholder = { Text(stringResource(R.string.server_url_placeholder)) },
                    singleLine = true,
                    isError = state.serverDraftError != null,
                    supportingText = {
                        Text(
                            state.serverDraftError ?: if (BuildConfig.DEBUG) {
                                "Use https:// for production (http:// allowed in debug builds only)."
                            } else {
                                "HTTPS is required for secure connections."
                            }
                        )
                    },
                    keyboardOptions = KeyboardOptions(
                        keyboardType = KeyboardType.Uri,
                        autoCorrectEnabled = false,
                        imeAction = ImeAction.Done,
                    ),
                    keyboardActions = KeyboardActions(onDone = { onSaveServerUrl() }),
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("server_url_input"),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    OutlinedButton(
                        onClick = onCloseServerSheet,
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp)
                            .testTag("server_cancel_button"),
                    ) {
                        Text(stringResource(R.string.server_cancel))
                    }
                    Button(
                        onClick = onSaveServerUrl,
                        modifier = Modifier
                            .weight(1f)
                            .height(48.dp)
                            .testTag("server_save_button"),
                    ) {
                        Text(stringResource(R.string.server_save))
                    }
                }
            }
        }
    }
}
