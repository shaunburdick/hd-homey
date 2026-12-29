package com.hdhomey.app.ui.channels

import app.cash.turbine.test
import com.hdhomey.app.api.models.ChannelPreferenceUpdateResponse
import com.hdhomey.app.data.model.Server
import com.hdhomey.app.data.provider.CurrentServerProvider
import com.hdhomey.app.data.repository.ChannelCacheRepository
import com.hdhomey.app.domain.model.Channel
import com.hdhomey.app.domain.model.ChannelWithMetadata
import com.hdhomey.app.domain.model.GuideProgramme
import com.hdhomey.app.domain.model.NowNextGuide
import com.hdhomey.app.domain.usecase.ChannelsResult
import com.hdhomey.app.domain.usecase.GetChannelsUseCase
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * Unit tests for [ChannelListViewModel].
 *
 * Uses MockK to mock use cases and Turbine to assert on [StateFlow] emissions.
 * [UnconfinedTestDispatcher] is installed as the main dispatcher so that
 * [kotlinx.coroutines.CoroutineScope.launch] blocks inside [viewModelScope] run
 * eagerly and synchronously within each [runTest] block.
 */
class ChannelListViewModelTest {

    private val testDispatcher = UnconfinedTestDispatcher()

    private val getChannelsUseCase: GetChannelsUseCase = mockk()
    private val channelCacheRepository: ChannelCacheRepository = mockk()
    private val currentServerProvider: CurrentServerProvider = mockk()

    /** Test server fixture returned by [currentServerProvider.getActiveServer]. */
    private val testServer = Server(
        id = "test-server",
        name = "Test Server",
        url = "http://192.168.1.100:3000",
        jwt = "test-jwt-token",
        expiresAt = System.currentTimeMillis() + 86_400_000L,
        userRole = "admin",
        username = "testuser"
    )

    @Before
    fun setUp() {
        // Install test dispatcher so viewModelScope coroutines execute eagerly.
        Dispatchers.setMain(testDispatcher)

        // Default: provide the test server. Individual tests can override.
        every { currentServerProvider.getActiveServer() } returns testServer

        // Stub activeServerFlow so the ViewModel's init block can collect it.
        // Using MutableStateFlow(null) ensures the drop(1) in ViewModel's init
        // skips the initial emission and no reload is triggered.
        every { currentServerProvider.activeServerFlow } returns MutableStateFlow(null)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    /** Convenience factory — keeps test bodies focused on behaviour, not construction. */
    private fun createViewModel() = ChannelListViewModel(
        getChannelsUseCase = getChannelsUseCase,
        channelCacheRepository = channelCacheRepository,
        currentServerProvider = currentServerProvider
    )

    private fun channel(
        id: Int,
        number: String,
        name: String,
        tunerId: Int = 1,
        isFavorite: Boolean = false,
        isHidden: Boolean = false
    ) = ChannelWithMetadata(
        channel = Channel(id = id, tunerId = tunerId, number = number, name = name, isHd = true),
        isFavorite = isFavorite,
        isHidden = isHidden
    )

    private fun success(
        channels: List<ChannelWithMetadata>,
        tunerName: String = "Living Room",
        isOffline: Boolean = false
    ) = ChannelsResult.Success(
        channels = channels,
        tunerName = tunerName,
        isOffline = isOffline
    )

    private fun preferenceResponse(
        channelId: Int,
        isFavorite: Boolean = false,
        isHidden: Boolean = false
    ) = ChannelPreferenceUpdateResponse(
        success = true,
        channelId = channelId,
        isFavorite = isFavorite,
        isHidden = isHidden
    )

    // ========== Initial state ==========

    @Test
    fun `initial state is Loading`() = runTest {
        val viewModel = createViewModel()
        assertEquals(ChannelListUiState.Loading, viewModel.uiState.value)
    }

    // ========== loadChannels — success path ==========

    @Test
    fun `loadChannels emits Success with channels`() = runTest {
        val channels = listOf(
            channel(id = 1, number = "2.1", name = "CBS")
        )
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(channels)

        val viewModel = createViewModel()

        viewModel.uiState.test {
            // Verify the ViewModel always starts in Loading state.
            assertEquals(ChannelListUiState.Loading, awaitItem())

            viewModel.loadChannels(1)

            // After the coroutine completes, expect a Success emission.
            val state = awaitItem()
            assertTrue(state is ChannelListUiState.Success)
            if (state is ChannelListUiState.Success) {
                assertEquals(channels.size, state.channels.size)
                assertEquals("2.1", state.channels[0].channel.number)
                assertEquals("CBS", state.channels[0].channel.name)
            }
        }
    }

    @Test
    fun `loadChannels Success contains tunerName from backend API`() = runTest {
        val channels = listOf(
            channel(id = 2, number = "4.1", name = "NBC", tunerId = 5, isFavorite = true)
        )
        coEvery { getChannelsUseCase.loadChannels(testServer, 5) } returns success(
            channels,
            tunerName = "Living Room"
        )

        val viewModel = createViewModel()

        viewModel.uiState.test {
            awaitItem() // Loading

            viewModel.loadChannels(5)

            val state = awaitItem()
            assertTrue(state is ChannelListUiState.Success)
            if (state is ChannelListUiState.Success) {
                assertEquals("Living Room", state.tunerName)
            }
        }
    }

    @Test
    fun `loadChannels Success falls back to Tuner N when tuner not found in list`() = runTest {
        val channels = listOf(
            channel(id = 3, number = "5.1", name = "FOX", tunerId = 7)
        )
        coEvery { getChannelsUseCase.loadChannels(testServer, 7) } returns success(
            channels,
            tunerName = "Tuner 7"
        )

        val viewModel = createViewModel()

        viewModel.uiState.test {
            awaitItem() // Loading

            viewModel.loadChannels(7)

            val state = awaitItem()
            assertTrue(state is ChannelListUiState.Success)
            if (state is ChannelListUiState.Success) {
                assertEquals("Tuner 7", state.tunerName)
            }
        }
    }

    @Test
    fun `loadChannels Success preserves channel metadata`() = runTest {
        val channels = listOf(
            channel(id = 10, number = "7.1", name = "ABC", isFavorite = true),
            channel(id = 11, number = "9.2", name = "PBS", isHidden = true)
        )
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(channels)

        val viewModel = createViewModel()

        viewModel.uiState.test {
            awaitItem() // Loading

            viewModel.loadChannels(1)

            val state = awaitItem()
            assertTrue(state is ChannelListUiState.Success)
            if (state is ChannelListUiState.Success) {
                assertEquals(2, state.channels.size)
                assertTrue(state.channels[0].isFavorite)
                assertTrue(state.channels[1].isHidden)
            }
        }
    }

    // ========== deferred guide load (SPEC-019) ==========

    @Test
    fun `guide load populates the guide map after channels render`() = runTest {
        val channels = listOf(channel(id = 1, number = "2.1", name = "CBS"))
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(channels)
        val guide = mapOf(
            "2.1" to NowNextGuide(
                now = GuideProgramme("Evening News", 1_700_000_000, 1_700_003_600),
                next = GuideProgramme("Late Show", 1_700_003_600, 1_700_007_200)
            )
        )
        coEvery { getChannelsUseCase.loadNowNextGuide(testServer) } returns guide

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()

        val state = viewModel.uiState.value as ChannelListUiState.Success
        assertEquals(guide, state.guide)
        assertEquals(listOf(1), state.channels.map { it.channel.id })
    }

    @Test
    fun `guide load failure leaves the channel list usable with no guide lines`() = runTest {
        val channels = listOf(channel(id = 1, number = "2.1", name = "CBS"))
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(channels)
        coEvery { getChannelsUseCase.loadNowNextGuide(testServer) } throws RuntimeException("network down")

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()

        val state = viewModel.uiState.value as ChannelListUiState.Success
        assertEquals(listOf(1), state.channels.map { it.channel.id })
        assertTrue(state.guide.isEmpty())
    }

    // ========== loadChannels — empty path ==========

    @Test
    fun `loadChannels emits Empty when no channels returned`() = runTest {
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(emptyList())

        val viewModel = createViewModel()

        viewModel.uiState.test {
            assertEquals(ChannelListUiState.Loading, awaitItem())

            viewModel.loadChannels(1)

            val state = awaitItem()
            assertEquals(ChannelListUiState.Empty, state)
        }
    }

    // ========== loadChannels — error path ==========

    @Test
    fun `loadChannels emits Error when loader returns error`() = runTest {
        coEvery {
            getChannelsUseCase.loadChannels(testServer, 1)
        } returns ChannelsResult.Error("Network error")

        val viewModel = createViewModel()

        viewModel.uiState.test {
            assertEquals(ChannelListUiState.Loading, awaitItem())

            viewModel.loadChannels(1)

            val state = awaitItem()
            assertTrue(state is ChannelListUiState.Error)
            if (state is ChannelListUiState.Error) {
                assertTrue(state.message.contains("Network error"))
                assertTrue(state.isRetryable)
            }
        }
    }

    @Test
    fun `loadChannels Error message falls back when loader message is blank`() = runTest {
        coEvery {
            getChannelsUseCase.loadChannels(testServer, 1)
        } returns ChannelsResult.Error("")

        val viewModel = createViewModel()

        viewModel.uiState.test {
            awaitItem() // Loading

            viewModel.loadChannels(1)

            val state = awaitItem()
            assertTrue(state is ChannelListUiState.Error)
            if (state is ChannelListUiState.Error) {
                assertEquals("Failed to load channels", state.message)
            }
        }
    }

    @Test
    fun `loadChannels emits Error when no server is active`() = runTest {
        // Override the default: no active server
        every { currentServerProvider.getActiveServer() } returns null

        val viewModel = createViewModel()

        viewModel.uiState.test {
            assertEquals(ChannelListUiState.Loading, awaitItem())

            viewModel.loadChannels(1)

            val state = awaitItem()
            assertTrue(state is ChannelListUiState.Error)
            if (state is ChannelListUiState.Error) {
                assertTrue(state.message.contains("No server selected"))
            }
        }
    }

    // ========== loadChannels — state transitions ==========

    @Test
    fun `loadChannels resets state to Loading on each call`() = runTest {
        val channels = listOf(
            channel(id = 1, number = "2.1", name = "CBS")
        )
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(channels)

        val viewModel = createViewModel()

        viewModel.uiState.test {
            awaitItem() // Initial Loading

            // First load succeeds
            viewModel.loadChannels(1)
            val firstSuccess = awaitItem()
            assertTrue(firstSuccess is ChannelListUiState.Success)

            // Second load should emit Loading before emitting Success again
            viewModel.loadChannels(1)
            val secondLoading = awaitItem()
            assertEquals(ChannelListUiState.Loading, secondLoading)

            val secondSuccess = awaitItem()
            assertTrue(secondSuccess is ChannelListUiState.Success)
        }
    }

    // ========== retryLoad ==========

    @Test
    fun `retryLoad re-uses last tunerId and succeeds after initial failure`() = runTest {
        val channels = listOf(
            channel(id = 1, number = "2.1", name = "CBS")
        )
        coEvery {
            getChannelsUseCase.loadChannels(testServer, 1)
        } returns ChannelsResult.Error("Network error") andThen success(channels)

        val viewModel = createViewModel()

        viewModel.uiState.test {
            awaitItem() // Initial Loading

            // First load — fails
            viewModel.loadChannels(1)
            val errorState = awaitItem()
            assertTrue(errorState is ChannelListUiState.Error)

            // Retry — transitions back to Loading then succeeds
            viewModel.retryLoad()
            val retryLoading = awaitItem()
            assertEquals(ChannelListUiState.Loading, retryLoading)

            val successState = awaitItem()
            assertTrue(successState is ChannelListUiState.Success)
            if (successState is ChannelListUiState.Success) {
                assertEquals(1, successState.channels.size)
            }
        }
    }

    @Test
    fun `retryLoad does nothing if loadChannels was never called`() = runTest {
        val viewModel = createViewModel()

        viewModel.uiState.test {
            awaitItem() // Initial Loading

            // retryLoad before any loadChannels — state should remain Loading
            viewModel.retryLoad()

            // No additional emission expected (state stays Loading)
            expectNoEvents()
        }
    }

    @Test
    fun `retryLoad after auto-detect error auto-detects again`() = runTest {
        val channels = listOf(
            channel(id = 1, number = "2.1", name = "CBS", tunerId = 3)
        )
        coEvery {
            getChannelsUseCase.loadChannels(testServer, null)
        } returns ChannelsResult.Error("No tuners available") andThen success(channels)

        val viewModel = createViewModel()

        viewModel.uiState.test {
            awaitItem() // Initial Loading

            viewModel.loadChannels()
            assertTrue(awaitItem() is ChannelListUiState.Error)

            viewModel.retryLoad()
            assertEquals(ChannelListUiState.Loading, awaitItem())

            val successState = awaitItem()
            assertTrue(successState is ChannelListUiState.Success)
            if (successState is ChannelListUiState.Success) {
                assertEquals(1, successState.channels.size)
            }
        }
    }

    @Test
    fun `retryLoad after auto-detect Empty auto-detects again`() = runTest {
        val channels = listOf(
            channel(id = 1, number = "2.1", name = "CBS", tunerId = 3)
        )
        coEvery {
            getChannelsUseCase.loadChannels(testServer, null)
        } returns success(emptyList()) andThen success(channels)

        val viewModel = createViewModel()

        viewModel.uiState.test {
            awaitItem() // Initial Loading

            viewModel.loadChannels()
            assertEquals(ChannelListUiState.Empty, awaitItem())

            viewModel.retryLoad()
            assertEquals(ChannelListUiState.Loading, awaitItem())

            val successState = awaitItem()
            assertTrue(successState is ChannelListUiState.Success)
            if (successState is ChannelListUiState.Success) {
                assertEquals(1, successState.channels.size)
            }
        }
    }

    // ========== search ==========

    @Test
    fun `search matches number and name case-insensitively and clearing restores the list`() = runTest {
        val channels = listOf(
            channel(id = 1, number = "2.1", name = "CBS"),
            channel(id = 2, number = "4.1", name = "NBC"),
            channel(id = 3, number = "9.1", name = "PBS")
        )
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(channels)

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()

        viewModel.setSearchQuery("4.1")
        assertEquals(
            listOf(2),
            (viewModel.uiState.value as ChannelListUiState.Success).displayedChannels.map { it.channel.id }
        )

        viewModel.setSearchQuery("cbs")
        assertEquals(
            listOf(1),
            (viewModel.uiState.value as ChannelListUiState.Success).displayedChannels.map { it.channel.id }
        )

        viewModel.setSearchQuery("")
        assertEquals(
            listOf(1, 2, 3),
            (viewModel.uiState.value as ChannelListUiState.Success).displayedChannels.map { it.channel.id }
        )
    }

    @Test
    fun `channels from another tuner are never in the filtered state`() = runTest {
        val tunerOneChannels = listOf(
            channel(id = 1, number = "2.1", name = "CBS", tunerId = 1),
            channel(id = 2, number = "4.1", name = "NBC", tunerId = 1),
            channel(id = 99, number = "4.2", name = "OTHER", tunerId = 2)
        )
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(tunerOneChannels)

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()

        val state = viewModel.uiState.value as ChannelListUiState.Success
        assertTrue(state.channels.all { it.channel.tunerId == 1 })

        viewModel.setSearchQuery("other")
        assertTrue((viewModel.uiState.value as ChannelListUiState.Success).displayedChannels.isEmpty())

        val tunerTwoChannels = listOf(
            channel(id = 3, number = "4.1", name = "ESPN", tunerId = 2)
        )
        coEvery { getChannelsUseCase.loadChannels(testServer, 2) } returns success(
            tunerTwoChannels,
            tunerName = "Bedroom"
        )
        viewModel.loadChannels(2)
        advanceUntilIdle()
        viewModel.setSearchQuery("4.1")

        val filtered = (viewModel.uiState.value as ChannelListUiState.Success).displayedChannels
        assertEquals(listOf(3), filtered.map { it.channel.id })
        assertTrue(filtered.all { it.channel.tunerId == 2 })
    }

    // ========== hidden channels ==========

    @Test
    fun `show hidden reveals hidden channels and unhide moves them back`() = runTest {
        val channels = listOf(
            channel(id = 1, number = "2.1", name = "CBS"),
            channel(id = 2, number = "4.1", name = "NBC", isHidden = true),
            channel(id = 3, number = "6.1", name = "ABC")
        )
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(channels)
        coEvery {
            getChannelsUseCase.setHidden(testServer, 2, false)
        } returns preferenceResponse(2, isHidden = false)
        coEvery {
            channelCacheRepository.saveSnapshot(testServer, 1, "Living Room", any(), any())
        } returns Unit

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()

        var state = viewModel.uiState.value as ChannelListUiState.Success
        assertEquals(listOf(1, 3), state.displayedChannels.map { it.channel.id })

        viewModel.toggleShowHidden()
        state = viewModel.uiState.value as ChannelListUiState.Success
        assertTrue(state.showHidden)
        assertEquals(listOf(1, 3, 2), state.displayedChannels.map { it.channel.id })

        viewModel.unhideChannel(2)
        advanceUntilIdle()

        state = viewModel.uiState.value as ChannelListUiState.Success
        assertEquals(listOf(1, 2, 3), state.displayedChannels.map { it.channel.id })
        assertFalse(state.channels.first { it.channel.id == 2 }.isHidden)
        coVerify(exactly = 1) { getChannelsUseCase.setHidden(testServer, 2, false) }
    }

    @Test
    fun `hide clears favorite and favorite clears hidden`() = runTest {
        val channels = listOf(
            channel(id = 1, number = "2.1", name = "CBS", isFavorite = true),
            channel(id = 2, number = "4.1", name = "NBC", isHidden = true)
        )
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(channels)
        coEvery {
            getChannelsUseCase.setHidden(testServer, 1, true)
        } returns preferenceResponse(1, isFavorite = false, isHidden = true)
        coEvery {
            getChannelsUseCase.setFavorite(testServer, 2, true)
        } returns preferenceResponse(2, isFavorite = true, isHidden = false)
        coEvery {
            channelCacheRepository.saveSnapshot(testServer, 1, "Living Room", any(), any())
        } returns Unit

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()

        viewModel.hideChannel(1)
        advanceUntilIdle()
        var state = viewModel.uiState.value as ChannelListUiState.Success
        val hiddenOne = state.channels.first { it.channel.id == 1 }
        assertTrue(hiddenOne.isHidden)
        assertFalse(hiddenOne.isFavorite)

        viewModel.toggleFavorite(2)
        advanceUntilIdle()
        state = viewModel.uiState.value as ChannelListUiState.Success
        val favoredTwo = state.channels.first { it.channel.id == 2 }
        assertTrue(favoredTwo.isFavorite)
        assertFalse(favoredTwo.isHidden)

        coVerify(exactly = 1) { getChannelsUseCase.setHidden(testServer, 1, true) }
        coVerify(exactly = 1) { getChannelsUseCase.setFavorite(testServer, 2, true) }
    }

    @Test
    fun `offline state ignores favorite and hide mutations while search and reveal still work`() = runTest {
        val channels = listOf(
            channel(id = 1, number = "2.1", name = "CBS"),
            channel(id = 2, number = "4.1", name = "NBC", isHidden = true)
        )
        coEvery {
            getChannelsUseCase.loadChannels(testServer, 1)
        } returns success(channels, isOffline = true)

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()

        viewModel.toggleFavorite(1)
        viewModel.hideChannel(1)
        viewModel.unhideChannel(2)
        advanceUntilIdle()

        coVerify(exactly = 0) { getChannelsUseCase.setFavorite(any(), any(), any()) }
        coVerify(exactly = 0) { getChannelsUseCase.setHidden(any(), any(), any()) }
        coVerify(exactly = 0) {
            channelCacheRepository.saveSnapshot(any(), any(), any(), any(), any())
        }

        var state = viewModel.uiState.value as ChannelListUiState.Success
        assertTrue(state.isOffline)
        assertFalse(state.channels.first { it.channel.id == 1 }.isFavorite)
        assertFalse(state.channels.first { it.channel.id == 1 }.isHidden)
        assertTrue(state.channels.first { it.channel.id == 2 }.isHidden)

        viewModel.setSearchQuery("cbs")
        state = viewModel.uiState.value as ChannelListUiState.Success
        assertEquals(listOf(1), state.displayedChannels.map { it.channel.id })

        viewModel.setSearchQuery("")
        viewModel.toggleShowHidden()
        state = viewModel.uiState.value as ChannelListUiState.Success
        assertTrue(state.showHidden)
        assertEquals(listOf(1, 2), state.displayedChannels.map { it.channel.id })
    }

    // ========== toggleFavorite ==========

    private fun favoriteTestChannels() = listOf(
        channel(id = 1, number = "2.1", name = "CBS"),
        channel(id = 2, number = "4.1", name = "NBC")
    )

    @Test
    fun `toggleFavorite persists the new state and sorts favorites first`() = runTest {
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(favoriteTestChannels())
        coEvery {
            getChannelsUseCase.setFavorite(testServer, 2, true)
        } returns preferenceResponse(2, isFavorite = true)
        coEvery {
            channelCacheRepository.saveSnapshot(testServer, 1, "Living Room", any(), any())
        } returns Unit

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()

        viewModel.toggleFavorite(2)
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertTrue(state is ChannelListUiState.Success)
        if (state is ChannelListUiState.Success) {
            assertEquals(2, state.channels.first().channel.id)
            assertTrue(state.channels.first().isFavorite)
        }
        coVerify(exactly = 1) { getChannelsUseCase.setFavorite(testServer, 2, true) }
    }

    @Test
    fun `toggleFavorite reverts the optimistic state when persistence fails`() = runTest {
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(favoriteTestChannels())
        coEvery {
            getChannelsUseCase.setFavorite(testServer, 2, true)
        } throws RuntimeException("Network error")

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()

        viewModel.toggleFavorite(2)
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertTrue(state is ChannelListUiState.Success)
        if (state is ChannelListUiState.Success) {
            assertEquals(1, state.channels.first().channel.id)
            assertTrue(state.channels.none { it.isFavorite })
        }
        coVerify(exactly = 1) { getChannelsUseCase.setFavorite(testServer, 2, true) }
        coVerify(exactly = 0) {
            channelCacheRepository.saveSnapshot(any(), any(), any(), any(), any())
        }
    }

    @Test
    fun `hide rollback restores previous favorite flag on API failure`() = runTest {
        val channels = listOf(
            channel(id = 1, number = "2.1", name = "CBS", isFavorite = true)
        )
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(channels)
        coEvery {
            getChannelsUseCase.setHidden(testServer, 1, true)
        } throws RuntimeException("Network error")

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()

        viewModel.hideChannel(1)
        advanceUntilIdle()

        val state = viewModel.uiState.value as ChannelListUiState.Success
        val channel = state.channels.single()
        assertTrue(channel.isFavorite)
        assertFalse(channel.isHidden)
        coVerify(exactly = 0) {
            channelCacheRepository.saveSnapshot(any(), any(), any(), any(), any())
        }
    }

    @Test
    fun `successful mutation reconciles server response and rewrites cached snapshot`() = runTest {
        val channels = listOf(
            channel(id = 1, number = "2.1", name = "CBS"),
            channel(id = 2, number = "4.1", name = "NBC", isHidden = true)
        )
        val savedChannels = slot<List<ChannelWithMetadata>>()
        coEvery { getChannelsUseCase.loadChannels(testServer, 1) } returns success(channels)
        coEvery {
            getChannelsUseCase.setHidden(testServer, 1, true)
        } returns preferenceResponse(1, isFavorite = false, isHidden = true)
        coEvery {
            channelCacheRepository.saveSnapshot(
                testServer,
                1,
                "Living Room",
                capture(savedChannels),
                any()
            )
        } returns Unit

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()

        viewModel.hideChannel(1)
        advanceUntilIdle()

        coVerify(exactly = 1) {
            channelCacheRepository.saveSnapshot(testServer, 1, "Living Room", any(), any())
        }
        val savedOne = savedChannels.captured.first { it.channel.id == 1 }
        assertTrue(savedOne.isHidden)
        assertFalse(savedOne.isFavorite)
        assertEquals(2, savedChannels.captured.size)
        assertTrue(savedChannels.captured.first { it.channel.id == 2 }.isHidden)
    }

    // ========== server switch and offline scope isolation ==========

    @Test
    fun `server switch resets state and loads only the new scope snapshot`() = runTest {
        val otherServer = Server(
            id = "other-server",
            name = "Other Server",
            url = "http://192.168.1.200:3000",
            jwt = "other-jwt",
            expiresAt = System.currentTimeMillis() + 86_400_000L,
            userRole = "viewer",
            username = "otheruser"
        )
        val activeServerFlow = MutableStateFlow<Server?>(null)
        every { currentServerProvider.activeServerFlow } returns activeServerFlow
        var activeServer = testServer
        every { currentServerProvider.getActiveServer() } answers { activeServer }

        coEvery {
            getChannelsUseCase.loadChannels(testServer, 1)
        } returns success(listOf(channel(id = 1, number = "2.1", name = "CBS", isFavorite = true)))
        coEvery {
            getChannelsUseCase.loadChannels(otherServer, null)
        } returns success(
            listOf(channel(id = 10, number = "9.1", name = "PBS", tunerId = 2)),
            tunerName = "Tuner B",
            isOffline = true
        )

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()

        activeServer = otherServer
        activeServerFlow.value = otherServer
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertTrue(state is ChannelListUiState.Success)
        state as ChannelListUiState.Success
        assertEquals("Tuner B", state.tunerName)
        assertTrue(state.isOffline)
        assertEquals(listOf(10), state.channels.map { it.channel.id })
        assertTrue(state.channels.none { it.isFavorite || it.isHidden })
        coVerify(exactly = 1) { getChannelsUseCase.loadChannels(otherServer, null) }
    }

    @Test
    fun `offline reload after cache clear emits Error and never shows previous list`() = runTest {
        val channels = listOf(
            channel(id = 1, number = "2.1", name = "CBS", isFavorite = true)
        )
        coEvery {
            getChannelsUseCase.loadChannels(testServer, 1)
        } returns success(channels) andThen ChannelsResult.Error("Server unreachable")

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()
        assertTrue(viewModel.uiState.value is ChannelListUiState.Success)

        viewModel.retryLoad()
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertTrue(state is ChannelListUiState.Error)
        state as ChannelListUiState.Error
        assertEquals("Server unreachable", state.message)
        assertTrue(state.isRetryable)
    }

    @Test
    fun `server switch to uncached offline scope emits Error and never shows previous list`() = runTest {
        val uncachedServer = Server(
            id = "uncached-server",
            name = "Uncached Server",
            url = "http://192.168.1.201:3000",
            jwt = "uncached-jwt",
            expiresAt = System.currentTimeMillis() + 86_400_000L,
            userRole = "viewer",
            username = "otheruser"
        )
        val activeServerFlow = MutableStateFlow<Server?>(null)
        every { currentServerProvider.activeServerFlow } returns activeServerFlow
        var activeServer = testServer
        every { currentServerProvider.getActiveServer() } answers { activeServer }

        coEvery {
            getChannelsUseCase.loadChannels(testServer, 1)
        } returns success(listOf(channel(id = 1, number = "2.1", name = "CBS", isFavorite = true)))
        coEvery {
            getChannelsUseCase.loadChannels(uncachedServer, null)
        } returns ChannelsResult.Error("Server unreachable")

        val viewModel = createViewModel()
        viewModel.loadChannels(1)
        advanceUntilIdle()

        activeServer = uncachedServer
        activeServerFlow.value = uncachedServer
        advanceUntilIdle()

        val state = viewModel.uiState.value
        assertTrue(state is ChannelListUiState.Error)
        state as ChannelListUiState.Error
        assertEquals("Server unreachable", state.message)
    }
}
