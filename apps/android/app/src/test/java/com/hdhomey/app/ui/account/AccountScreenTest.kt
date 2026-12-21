package com.hdhomey.app.ui.account

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.hdhomey.app.ui.theme.HdHomeyTheme
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class AccountScreenTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    private val uiState = MutableStateFlow(
        AccountUiState(
            serverName = "Home Server",
            serverUrl = "http://192.168.1.100:3000",
            username = "alice",
            userRole = "admin"
        )
    )

    private val mockViewModel: AccountViewModel = mockk<AccountViewModel>(relaxed = true).apply {
        every { this@apply.uiState } returns this@AccountScreenTest.uiState.asStateFlow()
    }

    @Before
    fun setUp() {
        uiState.value = AccountUiState(
            serverName = "Home Server",
            serverUrl = "http://192.168.1.100:3000",
            username = "alice",
            userRole = "admin"
        )
    }

    @Test
    fun displaysServerNameUrlUsernameAndRole() {
        composeTestRule.setContent {
            HdHomeyTheme {
                AccountScreen(viewModel = mockViewModel)
            }
        }

        composeTestRule.onNodeWithText("Home Server").assertIsDisplayed()
        composeTestRule.onNodeWithText("http://192.168.1.100:3000").assertIsDisplayed()
        composeTestRule.onNodeWithText("alice").assertIsDisplayed()
        composeTestRule.onNodeWithText("admin").assertIsDisplayed()
    }

    @Test
    fun signOutButtonInvokesViewModel() {
        composeTestRule.setContent {
            HdHomeyTheme {
                AccountScreen(viewModel = mockViewModel)
            }
        }

        composeTestRule.onNodeWithText("Sign out").performScrollTo().performClick()

        verify { mockViewModel.signOut() }
    }

    @Test
    fun backButtonInvokesOnBack() {
        var backInvoked = false

        composeTestRule.setContent {
            HdHomeyTheme {
                AccountScreen(
                    viewModel = mockViewModel,
                    onBack = { backInvoked = true }
                )
            }
        }

        composeTestRule.onNodeWithContentDescription("Navigate back").performClick()

        assertTrue(backInvoked)
    }
}
