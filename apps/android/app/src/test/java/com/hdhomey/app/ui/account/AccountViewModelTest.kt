package com.hdhomey.app.ui.account

import app.cash.turbine.test
import com.hdhomey.app.api.HdHomeyApiServiceProvider
import com.hdhomey.app.data.model.Server
import com.hdhomey.app.data.provider.CurrentServerProvider
import com.hdhomey.app.data.repository.ChannelCacheRepository
import com.hdhomey.app.data.repository.PreferencesRepository
import com.hdhomey.app.data.repository.ServerRepository
import com.hdhomey.app.data.repository.TokenRepository
import com.hdhomey.app.storage.AppPreferences
import io.mockk.coVerify
import io.mockk.every
import io.mockk.mockk
import io.mockk.slot
import io.mockk.verify
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class AccountViewModelTest {

    private val testDispatcher = UnconfinedTestDispatcher()

    private val serverRepository: ServerRepository = mockk(relaxed = true)
    private val currentServerProvider: CurrentServerProvider = mockk(relaxed = true)
    private val tokenRepository: TokenRepository = mockk(relaxed = true)
    private val channelCacheRepository: ChannelCacheRepository = mockk(relaxed = true)
    private val preferencesRepository: PreferencesRepository = mockk(relaxed = true)
    private val apiServiceProvider: HdHomeyApiServiceProvider = mockk(relaxed = true)

    private val testServer = Server(
        id = "server-1",
        name = "Home Server",
        url = "http://192.168.1.100:3000",
        jwt = "jwt-token",
        expiresAt = System.currentTimeMillis() + 60_000L,
        username = "alice",
        userRole = "admin"
    )

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        every { currentServerProvider.getActiveServer() } returns testServer
        every { currentServerProvider.activeServerFlow } returns MutableStateFlow(testServer)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    private fun createViewModel() = AccountViewModel(
        serverRepository = serverRepository,
        currentServerProvider = currentServerProvider,
        tokenRepository = tokenRepository,
        channelCacheRepository = channelCacheRepository,
        preferencesRepository = preferencesRepository,
        apiServiceProvider = apiServiceProvider
    )

    @Test
    fun `uiState exposes active server and signed-in user details`() = runTest {
        val viewModel = createViewModel()

        val state = viewModel.uiState.value

        assertEquals("Home Server", state.serverName)
        assertEquals("http://192.168.1.100:3000", state.serverUrl)
        assertEquals("alice", state.username)
        assertEquals("admin", state.userRole)
    }

    @Test
    fun `signOut clears every auth layer and cache and emits one signed-out event`() = runTest {
        val viewModel = createViewModel()

        viewModel.signedOutEvents.test {
            viewModel.signOut()

            assertEquals(Unit, awaitItem())
            expectNoEvents()
        }

        coVerify(exactly = 1) { serverRepository.clearServerAuthentication(testServer.id) }
        verify(exactly = 1) { serverRepository.clearActiveServer() }
        verify(exactly = 1) { currentServerProvider.invalidate() }
        coVerify(exactly = 1) { tokenRepository.clearToken() }
        coVerify(exactly = 1) { channelCacheRepository.clearAll() }
        verify(exactly = 1) { preferencesRepository.invalidateCache() }
        verify(exactly = 1) { apiServiceProvider.invalidateAll() }
    }

    @Test
    fun `signOut clears jwt username and role on the stored server and active selection`() = runTest {
        val prefs = mockk<AppPreferences>()
        val savedServers = slot<List<Server>>()
        every { prefs.getActiveServerId() } returns testServer.id
        every { prefs.loadServers() } returns listOf(testServer)
        every { prefs.saveServers(capture(savedServers)) } returns true
        every { prefs.clearActiveServer() } returns true

        val storedRepository = ServerRepository(prefs)
        val provider = CurrentServerProvider(storedRepository)
        val viewModel = AccountViewModel(
            serverRepository = storedRepository,
            currentServerProvider = provider,
            tokenRepository = tokenRepository,
            channelCacheRepository = channelCacheRepository,
            preferencesRepository = preferencesRepository,
            apiServiceProvider = apiServiceProvider
        )

        viewModel.signedOutEvents.test {
            viewModel.signOut()
            awaitItem()
        }

        val clearedServer = savedServers.captured.single()
        assertEquals(testServer.id, clearedServer.id)
        assertNull(clearedServer.jwt)
        assertNull(clearedServer.username)
        assertNull(clearedServer.userRole)
        assertNull(clearedServer.expiresAt)
        verify { prefs.clearActiveServer() }
        assertNull(provider.getActiveServer())
        coVerify { channelCacheRepository.clearAll() }
    }
}
