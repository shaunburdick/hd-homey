package com.hdhomey.app.ui.channels

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.click
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.navigation.NavController
import com.hdhomey.app.domain.model.Channel
import com.hdhomey.app.domain.model.ChannelWithMetadata
import com.hdhomey.app.domain.model.GuideProgramme
import com.hdhomey.app.domain.model.NowNextGuide
import com.hdhomey.app.ui.navigation.Account
import com.hdhomey.app.ui.theme.HdHomeyTheme
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * Compose UI tests for [ChannelListScreen].
 *
 * Tests each UI state (Loading, Error, Success, Empty) by providing a mock
 * [ChannelListViewModel] whose [ChannelListViewModel.uiState] property is
 * backed by a real [MutableStateFlow] so that
 * [androidx.lifecycle.compose.collectAsStateWithLifecycle] inside the screen
 * works correctly.
 *
 * Uses Compose 1.11 v2 test APIs ([createComposeRule]).
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class ChannelListScreenTest {

    @get:Rule
    val composeTestRule = createComposeRule()

    /**
     * Shared mock [ChannelListViewModel]. The `uiState` property is backed by
     * a real [MutableStateFlow] so that
     * [androidx.lifecycle.compose.collectAsStateWithLifecycle] inside
     * [ChannelListScreen] receives updates synchronously.
     */
    private val uiState = MutableStateFlow<ChannelListUiState>(ChannelListUiState.Loading)

    private val mockViewModel: ChannelListViewModel = mockk<ChannelListViewModel>(relaxed = true).apply {
        every { this@apply.uiState } returns this@ChannelListScreenTest.uiState.asStateFlow()
    }

    private val mockNavController: NavController = mockk(relaxed = true)

    @Before
    fun setUp() {
        // Reset the UI state to Loading before each test.
        uiState.value = ChannelListUiState.Loading
        every { mockViewModel.setSearchQuery(any()) } answers {
            val query = firstArg<String>()
            val current = uiState.value
            if (current is ChannelListUiState.Success) {
                uiState.value = current.copy(searchQuery = query)
            }
        }
        every { mockViewModel.toggleShowHidden() } answers {
            val current = uiState.value
            if (current is ChannelListUiState.Success) {
                uiState.value = current.copy(showHidden = !current.showHidden)
            }
        }
    }

    private fun setScreen() {
        composeTestRule.setContent {
            HdHomeyTheme {
                ChannelListScreen(
                    viewModel = mockViewModel,
                    navController = mockNavController
                )
            }
        }
    }

    private fun channel(
        id: Int,
        number: String,
        name: String,
        isFavorite: Boolean = false,
        isHidden: Boolean = false
    ) = ChannelWithMetadata(
        channel = Channel(id = id, tunerId = 1, number = number, name = name, isHd = true),
        isFavorite = isFavorite,
        isHidden = isHidden
    )

    // ── Loading state tests ─────────────────────────────────────────────────

    @Test
    fun loadingSkeletonRenders() {
        composeTestRule.setContent {
            HdHomeyTheme {
                ChannelListScreen(
                    viewModel = mockViewModel,
                    navController = mockNavController
                )
            }
        }

        // The loading skeleton (shimmer cards) is identified via a dedicated
        // test tag applied in the production composable's Loading branch.
        composeTestRule.onNodeWithTag("channel_list_loading").assertIsDisplayed()
    }

    // ── Error state tests ───────────────────────────────────────────────────

    @Test
    fun errorStateShowsMessageAndRetryButton() {
        uiState.value = ChannelListUiState.Error(
            message = "Failed to load channels",
            isRetryable = true
        )

        composeTestRule.setContent {
            HdHomeyTheme {
                ChannelListScreen(
                    viewModel = mockViewModel,
                    navController = mockNavController
                )
            }
        }

        // The error message text is rendered by ChannelListErrorContent.
        composeTestRule.onNodeWithText("Failed to load channels").assertIsDisplayed()
        // The retry button is shown when isRetryable is true.
        composeTestRule.onNodeWithText("Try Again").assertIsDisplayed()
    }

    @Test
    fun errorRetryButtonCallsRetryLoad() {
        uiState.value = ChannelListUiState.Error(
            message = "Network error",
            isRetryable = true
        )

        composeTestRule.setContent {
            HdHomeyTheme {
                ChannelListScreen(
                    viewModel = mockViewModel,
                    navController = mockNavController
                )
            }
        }

        // Clicking "Try Again" should invoke retryLoad() on the ViewModel.
        composeTestRule.onNodeWithText("Try Again").performClick()
        verify { mockViewModel.retryLoad() }
    }

    // ── Success state tests ─────────────────────────────────────────────────
    @Test
    fun channelCardsRenderWithNames() {
        val channels = listOf(
            ChannelWithMetadata(
                channel = Channel(id = 1, tunerId = 1, number = "2.1", name = "CBS", isHd = true),
                isFavorite = false,
                isHidden = false
            ),
            ChannelWithMetadata(
                channel = Channel(id = 2, tunerId = 1, number = "4.1", name = "NBC", isHd = false),
                isFavorite = true,
                isHidden = false
            )
        )
        uiState.value = ChannelListUiState.Success(
            channels = channels,
            tunerName = "Living Room"
        )

        composeTestRule.setContent {
            HdHomeyTheme {
                ChannelListScreen(
                    viewModel = mockViewModel,
                    navController = mockNavController
                )
            }
        }

        // Both channel names should be rendered as Text inside ChannelCard.
        composeTestRule.onNodeWithText("CBS").assertIsDisplayed()
        composeTestRule.onNodeWithText("NBC").assertIsDisplayed()
    }

    // ── Guide lines (SPEC-019) ───────────────────────────────────────────────

    @Test
    fun guideLinesShowNowAndNextTitlesOnChannelCard() {
        val nowSeconds = System.currentTimeMillis() / 1000
        uiState.value = ChannelListUiState.Success(
            channels = listOf(channel(id = 1, number = "2.1", name = "CBS")),
            tunerName = "Living Room",
            guide = mapOf(
                "2.1" to NowNextGuide(
                    now = GuideProgramme("Evening News", nowSeconds - 600, nowSeconds + 1800),
                    next = GuideProgramme("Late Show", nowSeconds + 1800, nowSeconds + 5400)
                )
            )
        )
        setScreen()

        composeTestRule.onNodeWithText("CBS").assertIsDisplayed()
        composeTestRule.onNodeWithText("Evening News").assertIsDisplayed()
        composeTestRule.onNodeWithText("Next: Late Show").assertIsDisplayed()
        composeTestRule.onNodeWithTag("guide_now_2.1", useUnmergedTree = true).assertIsDisplayed()
    }

    // ── Empty state tests ───────────────────────────────────────────────────

    @Test
    fun emptyStateShowsNoChannelsMessage() {
        uiState.value = ChannelListUiState.Empty

        composeTestRule.setContent {
            HdHomeyTheme {
                ChannelListScreen(
                    viewModel = mockViewModel,
                    navController = mockNavController
                )
            }
        }

        // The empty state composable renders the headline and explanation text.
        composeTestRule.onNodeWithText("No channels found").assertIsDisplayed()
        composeTestRule.onNodeWithText(
            "This tuner has no available channels."
        ).assertIsDisplayed()
    }

    // ── Search tests ─────────────────────────────────────────────────────────

    @Test
    fun searchTextFiltersVisibleRows() {
        uiState.value = ChannelListUiState.Success(
            channels = listOf(
                channel(id = 1, number = "2.1", name = "CBS"),
                channel(id = 2, number = "4.1", name = "NBC")
            ),
            tunerName = "Living Room"
        )
        setScreen()

        composeTestRule.onNodeWithTag("channel_row_1").assertIsDisplayed()
        composeTestRule.onNodeWithTag("channel_row_2").assertIsDisplayed()

        composeTestRule.onNodeWithTag("channel_search_field").performTextInput("CBS")
        composeTestRule.waitForIdle()

        verify { mockViewModel.setSearchQuery("CBS") }
        composeTestRule.onNodeWithTag("channel_row_1").assertIsDisplayed()
        composeTestRule.onNodeWithTag("channel_row_2").assertDoesNotExist()
    }

    @Test
    fun searchWithNoMatchesShowsNoResultsMessage() {
        uiState.value = ChannelListUiState.Success(
            channels = listOf(
                channel(id = 1, number = "2.1", name = "CBS"),
                channel(id = 2, number = "4.1", name = "NBC")
            ),
            tunerName = "Living Room"
        )
        setScreen()

        composeTestRule.onNodeWithTag("channel_search_field").performTextInput("zzz")
        composeTestRule.waitForIdle()

        composeTestRule.onNodeWithText("No channels match your search").assertIsDisplayed()
        composeTestRule.onNodeWithTag("channel_row_1").assertDoesNotExist()
        composeTestRule.onNodeWithTag("channel_row_2").assertDoesNotExist()
    }

    // ── Hidden channel tests ─────────────────────────────────────────────────

    @Test
    fun showHiddenRevealsHiddenSectionAndUnhideCallsViewModel() {
        uiState.value = ChannelListUiState.Success(
            channels = listOf(
                channel(id = 1, number = "2.1", name = "CBS"),
                channel(id = 2, number = "9.1", name = "Hidden Show", isHidden = true)
            ),
            tunerName = "Living Room"
        )
        setScreen()

        composeTestRule.onNodeWithText("Hidden Show").assertDoesNotExist()

        composeTestRule.onNodeWithTag("show_hidden_toggle").performClick()
        composeTestRule.waitForIdle()

        verify { mockViewModel.toggleShowHidden() }
        composeTestRule.onNodeWithText("Hidden channels").assertIsDisplayed()
        composeTestRule.onNodeWithText("Hidden Show").assertIsDisplayed()

        composeTestRule.onNodeWithContentDescription("Unhide Hidden Show").performClick()
        verify { mockViewModel.unhideChannel(2) }

        composeTestRule.onNodeWithContentDescription("Hide CBS").performClick()
        verify { mockViewModel.hideChannel(1) }
    }

    // ── Offline tests ────────────────────────────────────────────────────────

    @Test
    fun offlineBannerRendersAndPreferenceControlsAreDisabled() {
        uiState.value = ChannelListUiState.Success(
            channels = listOf(
                channel(id = 1, number = "2.1", name = "CBS"),
                channel(id = 2, number = "9.1", name = "Hidden Show", isHidden = true)
            ),
            tunerName = "Living Room",
            isOffline = true,
            showHidden = true
        )
        setScreen()

        composeTestRule.onNodeWithText("Offline - showing cached channels").assertIsDisplayed()
        composeTestRule.onNodeWithTag("channel_list_offline_banner").assertIsDisplayed()

        val favorite = composeTestRule.onNodeWithContentDescription("Add CBS to favorites")
        favorite.assertIsNotEnabled()
        favorite.performTouchInput { click() }

        val hide = composeTestRule.onNodeWithContentDescription("Hide CBS")
        hide.assertIsNotEnabled()
        hide.performTouchInput { click() }

        val unhide = composeTestRule.onNodeWithContentDescription("Unhide Hidden Show")
        unhide.assertIsNotEnabled()
        unhide.performTouchInput { click() }

        composeTestRule.waitForIdle()

        verify(exactly = 0) { mockViewModel.toggleFavorite(any()) }
        verify(exactly = 0) { mockViewModel.hideChannel(any()) }
        verify(exactly = 0) { mockViewModel.unhideChannel(any()) }
    }

    // ── Account entry test ───────────────────────────────────────────────────

    @Test
    fun accountToolbarActionNavigatesToAccount() {
        uiState.value = ChannelListUiState.Success(
            channels = listOf(channel(id = 1, number = "2.1", name = "CBS")),
            tunerName = "Living Room"
        )
        setScreen()

        composeTestRule.onNodeWithContentDescription("Account").performClick()
        verify { mockNavController.navigate(Account) }
    }
}
