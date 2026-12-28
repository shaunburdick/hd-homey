package com.hdhomey.app.ui.auth

import android.graphics.Bitmap
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import com.hdhomey.app.ui.theme.HdHomeyTheme
import org.junit.Assert.assertEquals
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * Compose UI tests for [AuthenticationScreen].
 *
 * TV tests pin the device-code pairing behaviour ([isTvOverride] = true);
 * phone tests pin the username/password form shown instead on non-TV devices.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class AuthenticationScreenTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    private val uiState = MutableStateFlow(AuthenticationUiState())

    private val mockViewModel: AuthenticationViewModel = mockk<AuthenticationViewModel>(relaxed = true).apply {
        every { uiState } returns this@AuthenticationScreenTest.uiState.asStateFlow()
    }

    // ── TV pairing ─────────────────────────────────────────────────────────────

    @Test
    fun deviceCodeDisplaysProminentlyOnTv() {
        uiState.value = AuthenticationUiState(
            deviceCode = "ABC123",
            isPolling = true
        )

        composeTestRule.setContent {
            HdHomeyTheme {
                AuthenticationScreen(
                    serverId = "test-server",
                    serverName = "Test Server",
                    viewModel = mockViewModel,
                    isTvOverride = true
                )
            }
        }

        composeTestRule.onNodeWithText("ABC123").assertIsDisplayed()
    }

    @Test
    fun qrCodeShownOnTv() {
        val qrBitmap = Bitmap.createBitmap(100, 100, Bitmap.Config.ARGB_8888)
        uiState.value = AuthenticationUiState(
            deviceCode = "ABC123",
            pairingUrl = "http://test.example.com/pair?code=ABC123",
            qrCodeBitmap = qrBitmap,
            isPolling = true
        )

        composeTestRule.setContent {
            HdHomeyTheme {
                AuthenticationScreen(
                    serverId = "test-server",
                    serverName = "Test Server",
                    viewModel = mockViewModel,
                    isTvOverride = true
                )
            }
        }

        composeTestRule.onNodeWithContentDescription("Pairing QR code").assertIsDisplayed()
        composeTestRule.onNodeWithText("Continue in browser").assertDoesNotExist()
        verify(exactly = 1) { mockViewModel.startPairing("test-server") }
    }

    @Test
    fun expiryMessageShownWhenExpiresAtSet() {
        uiState.value = AuthenticationUiState(
            deviceCode = "ABC123",
            expiresAt = System.currentTimeMillis() + 300_000L,
            isPolling = true
        )

        composeTestRule.setContent {
            HdHomeyTheme {
                AuthenticationScreen(
                    serverId = "test-server",
                    serverName = "Test Server",
                    viewModel = mockViewModel,
                    isTvOverride = true
                )
            }
        }

        composeTestRule.waitForIdle()
        composeTestRule.onNodeWithText("Expires in", substring = true).assertIsDisplayed()
    }

    @Test
    fun cancelButtonInvokesOnBackWhilePairing() {
        var cancelled = false
        uiState.value = AuthenticationUiState(
            deviceCode = "ABC123",
            isPolling = true
        )

        composeTestRule.setContent {
            HdHomeyTheme {
                AuthenticationScreen(
                    serverId = "test-server",
                    serverName = "Test Server",
                    viewModel = mockViewModel,
                    onBack = { cancelled = true },
                    isTvOverride = true
                )
            }
        }

        composeTestRule.onNodeWithText("Cancel").assertIsDisplayed().performClick()
        assertTrue(cancelled)
    }

    @Test
    fun retryButtonVisibleWhenExpired() {
        uiState.value = AuthenticationUiState(
            deviceCode = "ABC123",
            isExpired = true
        )

        composeTestRule.setContent {
            HdHomeyTheme {
                AuthenticationScreen(
                    serverId = "test-server",
                    serverName = "Test Server",
                    viewModel = mockViewModel,
                    isTvOverride = true
                )
            }
        }

        composeTestRule.onNodeWithText("Code expired").assertIsDisplayed()
        composeTestRule.onNodeWithText("Try Again").assertIsDisplayed()
    }

    // ── Non-TV username/password form ──────────────────────────────────────────

    @Test
    fun phoneShowsUsernamePasswordFormAndNeverRequestsDeviceCode() {
        uiState.value = AuthenticationUiState(
            deviceCode = "ABC123",
            pairingUrl = "http://test.example.com/pair?code=ABC123",
            qrCodeBitmap = Bitmap.createBitmap(100, 100, Bitmap.Config.ARGB_8888),
            isPolling = true
        )

        composeTestRule.setContent {
            HdHomeyTheme {
                AuthenticationScreen(
                    serverId = "test-server",
                    serverName = "Test Server",
                    viewModel = mockViewModel,
                    isTvOverride = false
                )
            }
        }

        composeTestRule.onNodeWithTag("username_field").assertIsDisplayed()
        composeTestRule.onNodeWithTag("password_field").assertIsDisplayed()
        composeTestRule.onNodeWithText("Sign in").assertIsDisplayed()
        composeTestRule.onNodeWithText("ABC123").assertDoesNotExist()
        composeTestRule.onNodeWithContentDescription("Pairing QR code").assertDoesNotExist()
        composeTestRule.onNodeWithText("Continue in browser").assertDoesNotExist()
        verify(exactly = 0) { mockViewModel.startPairing(any()) }
    }

    @Test
    fun phoneShowsErrorAndRetainsEnteredUsername() {
        uiState.value = AuthenticationUiState(
            signInUsername = "alice",
            signInError = "Invalid username or password"
        )

        composeTestRule.setContent {
            HdHomeyTheme {
                AuthenticationScreen(
                    serverId = "test-server",
                    serverName = "Test Server",
                    viewModel = mockViewModel,
                    isTvOverride = false
                )
            }
        }

        composeTestRule.onNodeWithText("Invalid username or password").assertIsDisplayed()
        composeTestRule.onNodeWithTag("username_field").assertTextContains("alice")
    }

    @Test
    fun phoneSignInSubmitPassesEnteredCredentialsToViewModel() {
        uiState.value = AuthenticationUiState(signInUsername = "alice")

        composeTestRule.setContent {
            HdHomeyTheme {
                AuthenticationScreen(
                    serverId = "test-server",
                    serverName = "Test Server",
                    viewModel = mockViewModel,
                    isTvOverride = false
                )
            }
        }

        composeTestRule.onNodeWithTag("password_field").performTextInput("secret-pw-123")
        composeTestRule.onNodeWithText("Sign in").performClick()

        verify(exactly = 1) { mockViewModel.signIn("test-server", "secret-pw-123") }
        assertEquals("alice", uiState.value.signInUsername)
    }
}
