package com.hdhomey.app.ui.auth

import android.content.res.Configuration
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.delay
import com.hdhomey.app.ui.components.adaptiveValues
import com.hdhomey.app.ui.theme.HdHomeyBlue

/**
 * Authentication screen composable, branching by device type.
 *
 * On non-TV devices this shows a username/password sign-in form
 * ([UsernamePasswordSignInForm]) and never requests a device code. On TV it
 * implements the OAuth 2.0 Device Authorization Flow:
 * 1. Calls [AuthenticationViewModel.startPairing] on first composition to
 *    fetch a device code and QR code from the remote server.
 * 2. Displays the 6-character device code prominently on a [Surface] chip so
 *    the user can enter it on another device.
 * 3. Renders the QR code bitmap (when available) via [Image] +
 *    [BitmapPainter].
 * 4. Shows a live countdown timer ("Expires in X:XX") that ticks every second
 *    based on [AuthenticationUiState.expiresAt].
 * 5. Shows a subtle "Waiting for authorization..." text while [isPolling] is
 *    true.
 * 6. Reacts to state changes:
 *    - [isExpired]: Displays "Code expired" + a "Try Again" button.
 *    - [errorMessage]: Shows the error text with "Try Again" and "Cancel" buttons.
 *    - [isAuthorized]: Invokes [onAuthorized] callback with (serverId, serverName).
 * 7. [BackHandler] and the Cancel button call
 *    [AuthenticationViewModel.cancelPolling] and then [onBack] so the caller
 *    can navigate away cleanly and pair later.
 *
 * Adapts layout to TV vs phone form factors using [adaptiveValues] — TV screens
 * receive wider horizontal margins (48 dp) and larger content spacing.
 *
 * @param serverId The server ID to authenticate against (from the navigation route).
 * @param serverName The human-readable server name displayed in the title.
 * @param viewModel The [AuthenticationViewModel]; defaults to [hiltViewModel] injection.
 * @param onBack Callback invoked when the user presses back or cancels pairing.
 * @param onAuthorized Callback invoked with (serverId, serverName) when authorization
 *   succeeds, so the caller can navigate to the [com.hdhomey.app.ui.success.SuccessScreen].
 * @param isTvOverride Forces the TV or non-TV branch; null derives it from the configuration.
 */
@Composable
fun AuthenticationScreen(
    serverId: String,
    serverName: String,
    viewModel: AuthenticationViewModel = hiltViewModel(),
    onBack: () -> Unit = {},
    onAuthorized: (serverId: String, serverName: String) -> Unit = { _, _ -> },
    isTvOverride: Boolean? = null
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val adaptive = adaptiveValues()
    val configurationIsTv = LocalConfiguration.current.uiMode and
        Configuration.UI_MODE_TYPE_MASK == Configuration.UI_MODE_TYPE_TELEVISION
    val isTv = isTvOverride ?: configurationIsTv

    // Non-TV devices onboard with username/password instead of pairing: no
    // device code is requested and no QR/browser step is shown.
    if (!isTv) {
        UsernamePasswordSignInForm(
            serverId = serverId,
            serverName = serverName,
            viewModel = viewModel,
            uiState = uiState,
            onBack = onBack,
            onAuthorized = onAuthorized
        )
        return
    }

    val deviceCodeMaxFontSize = if (isTv) 64.sp else 96.sp
    val qrCodeSize = 140.dp
    val density = LocalDensity.current

    // ── Countdown state ──────────────────────────────────────────────────────
    var remainingMillis by remember { mutableStateOf(0L) }

    // ── Kick off pairing on first composition ────────────────────────────────
    LaunchedEffect(serverId) {
        viewModel.startPairing(serverId)
    }

    // ── Countdown ticker ─────────────────────────────────────────────────────
    // Restarts whenever expiresAt changes (e.g. on retry).
    LaunchedEffect(uiState.expiresAt) {
        if (uiState.expiresAt > 0L) {
            while (true) {
                val now = System.currentTimeMillis()
                val remaining = uiState.expiresAt - now
                if (remaining <= 0L) {
                    remainingMillis = 0L
                    break
                }
                remainingMillis = remaining
                delay(1000L)
            }
        }
    }

    // ── Navigate on authorization success ────────────────────────────────────
    LaunchedEffect(uiState.isAuthorized) {
        if (uiState.isAuthorized) {
            viewModel.cancelPolling()
            onAuthorized(serverId, serverName)
        }
    }

    // ── Back press handling ──────────────────────────────────────────────────
    BackHandler {
        viewModel.cancelPolling()
        onBack()
    }

    // ── Screen content ───────────────────────────────────────────────────────
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = adaptive.screenPadding),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        // ── Title ────────────────────────────────────────────────────────────
        Text(
            text = "Pair with $serverName",
            style = MaterialTheme.typography.headlineMedium,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.primary,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis
        )

        Spacer(modifier = Modifier.height(adaptive.contentSpacing))

        // ── Loading indicator (initial fetch) ────────────────────────────────
        if (uiState.deviceCode.isEmpty() && uiState.errorMessage == null && !uiState.isExpired) {
            CircularProgressIndicator(
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(48.dp)
            )
        }

        // ── Device code chip ─────────────────────────────────────────────────
        if (uiState.deviceCode.isNotEmpty()) {
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surfaceVariant
            ) {
                BoxWithConstraints(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 32.dp, vertical = 16.dp)
                ) {
                    // 0.65em per monospace character, so the code always fits
                    // on one line instead of wrapping at large font scales.
                    val fittedFontSize = (
                        maxWidth.value / (density.fontScale * 0.65f * uiState.deviceCode.length)
                        ).coerceIn(28f, deviceCodeMaxFontSize.value).sp
                    Text(
                        text = uiState.deviceCode,
                        style = TextStyle(
                            fontSize = fittedFontSize,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.Bold
                        ),
                        color = MaterialTheme.colorScheme.onSurface,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                        softWrap = false,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }

            Spacer(modifier = Modifier.height(adaptive.contentSpacing))
        }

        // ── QR code (TV only; a phone cannot scan its own screen) ────────────
        if (isTv) {
            uiState.qrCodeBitmap?.let { bitmap ->
                Image(
                    painter = BitmapPainter(bitmap.asImageBitmap()),
                    contentDescription = "Pairing QR code",
                    modifier = Modifier.size(qrCodeSize)
                )

                Spacer(modifier = Modifier.height(adaptive.contentSpacing))
            }
        }

        // ── Expired state ────────────────────────────────────────────────────
        if (uiState.isExpired) {
            Text(
                text = "Code expired",
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.error,
                textAlign = TextAlign.Center
            )

            Spacer(modifier = Modifier.height(16.dp))
        }

        // ── Error message ────────────────────────────────────────────────────
        val errorMessage = uiState.errorMessage
        if (errorMessage != null && !uiState.isExpired) {
            Text(
                text = errorMessage,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.error,
                textAlign = TextAlign.Center
            )

            Spacer(modifier = Modifier.height(16.dp))
        }

        // ── Countdown timer ──────────────────────────────────────────────────
        if (uiState.expiresAt > 0L && !uiState.isExpired && !uiState.isAuthorized) {
            val minutes = (remainingMillis / 60000).toInt().coerceAtLeast(0)
            val seconds = ((remainingMillis % 60000) / 1000).toInt().coerceAtLeast(0)
            Text(
                text = "Expires in $minutes:${seconds.toString().padStart(2, '0')}",
                style = MaterialTheme.typography.bodyMedium,
                color = if (remainingMillis < 60_000L) {
                    MaterialTheme.colorScheme.error
                } else {
                    MaterialTheme.colorScheme.onSurfaceVariant
                },
                textAlign = TextAlign.Center
            )

            Spacer(modifier = Modifier.height(8.dp))
        }

        // ── Polling status ───────────────────────────────────────────────────
        if (uiState.isPolling && !uiState.isExpired && uiState.errorMessage == null) {
            Text(
                text = "Waiting for authorization...",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center
            )
        }

        // ── Cancel (pairing deferred; the server stays saved for later) ──────
        if (!uiState.isExpired && uiState.errorMessage == null) {
            Spacer(modifier = Modifier.height(16.dp))

            OutlinedButton(onClick = {
                viewModel.cancelPolling()
                onBack()
            }) {
                Text("Cancel")
            }
        }

        // ── Action buttons (error / expired states) ──────────────────────────
        if (uiState.errorMessage != null || uiState.isExpired) {
            Spacer(modifier = Modifier.height(8.dp))

            Row(
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                OutlinedButton(onClick = {
                    viewModel.cancelPolling()
                    onBack()
                }) {
                    Text("Cancel")
                }

                Button(
                    onClick = { viewModel.retryPairing() },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = HdHomeyBlue
                    )
                ) {
                    Text("Try Again")
                }
            }
        }
    }
}

/**
 * Username/password sign-in form for non-TV devices.
 *
 * The username lives in [AuthenticationUiState.signInUsername] so it survives a
 * failed attempt; the password is held only in local composition state, cleared
 * on submit, and never passed anywhere but the sign-in call itself.
 */
@Composable
private fun UsernamePasswordSignInForm(
    serverId: String,
    serverName: String,
    viewModel: AuthenticationViewModel,
    uiState: AuthenticationUiState,
    onBack: () -> Unit,
    onAuthorized: (serverId: String, serverName: String) -> Unit
) {
    val adaptive = adaptiveValues()
    var password by remember { mutableStateOf("") }

    LaunchedEffect(uiState.isSignedIn) {
        if (uiState.isSignedIn) {
            onAuthorized(serverId, serverName)
        }
    }

    BackHandler { onBack() }

    fun submit() {
        val enteredPassword = password
        if (uiState.signInUsername.isBlank() || enteredPassword.isEmpty() || uiState.isSigningIn) {
            return
        }
        password = ""
        viewModel.signIn(serverId, enteredPassword)
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = adaptive.screenPadding),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Text(
            text = "Sign in to $serverName",
            style = MaterialTheme.typography.headlineMedium,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.primary,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis
        )

        Spacer(modifier = Modifier.height(8.dp))

        Text(
            text = "Enter your username and password for $serverName.",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center
        )

        Spacer(modifier = Modifier.height(adaptive.contentSpacing))

        OutlinedTextField(
            value = uiState.signInUsername,
            onValueChange = viewModel::onSignInUsernameChange,
            label = { Text("Username") },
            singleLine = true,
            enabled = !uiState.isSigningIn,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Next),
            modifier = Modifier
                .fillMaxWidth()
                .testTag("username_field")
        )

        Spacer(modifier = Modifier.height(16.dp))

        OutlinedTextField(
            value = password,
            onValueChange = { password = it },
            label = { Text("Password") },
            singleLine = true,
            enabled = !uiState.isSigningIn,
            visualTransformation = PasswordVisualTransformation(),
            keyboardOptions = KeyboardOptions(
                keyboardType = KeyboardType.Password,
                imeAction = ImeAction.Done
            ),
            keyboardActions = KeyboardActions(onDone = { submit() }),
            modifier = Modifier
                .fillMaxWidth()
                .testTag("password_field")
        )

        if (uiState.signInError != null) {
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = uiState.signInError,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.error,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth()
            )
        }

        if (uiState.isSigningIn) {
            Spacer(modifier = Modifier.height(16.dp))
            LinearProgressIndicator(
                modifier = Modifier.fillMaxWidth(),
                color = HdHomeyBlue,
                trackColor = MaterialTheme.colorScheme.surfaceVariant
            )
        }

        Spacer(modifier = Modifier.height(adaptive.contentSpacing))

        Button(
            onClick = { submit() },
            enabled = uiState.signInUsername.isNotBlank() && password.isNotEmpty() && !uiState.isSigningIn,
            colors = ButtonDefaults.buttonColors(containerColor = HdHomeyBlue),
            modifier = Modifier.fillMaxWidth()
        ) {
            Text(if (uiState.isSigningIn) "Signing in…" else "Sign in")
        }

        Spacer(modifier = Modifier.height(12.dp))

        OutlinedButton(
            onClick = onBack,
            enabled = !uiState.isSigningIn,
            modifier = Modifier.fillMaxWidth()
        ) {
            Text("Cancel")
        }
    }
}
