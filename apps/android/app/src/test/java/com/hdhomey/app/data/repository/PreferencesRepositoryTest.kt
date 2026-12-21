package com.hdhomey.app.data.repository

import com.hdhomey.app.api.HdHomeyApiService
import com.hdhomey.app.api.HdHomeyApiServiceProvider
import com.hdhomey.app.api.models.ChannelHiddenUpdateRequest
import com.hdhomey.app.api.models.ChannelPreferenceDto
import com.hdhomey.app.api.models.ChannelPreferenceUpdateRequest
import com.hdhomey.app.api.models.ChannelPreferenceUpdateResponse
import com.hdhomey.app.api.models.DataResponse
import com.hdhomey.app.data.model.Server
import com.hdhomey.app.domain.model.ChannelPreferences
import io.mockk.coEvery
import io.mockk.coVerify
import android.util.Log
import io.mockk.every
import io.mockk.mockk
import io.mockk.mockkStatic
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.serialization.json.Json
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

/**
 * Unit tests for [PreferencesRepository].
 *
 * Verifies that:
 * - The cache is keyed by `"$serverId|$username|$tunerId"` so different
 *   servers, users, and tuners never return stale data from each other.
 * - The cache TTL is respected (entries older than [CACHE_TTL_MS] are re-fetched).
 * - [invalidateCache] clears all entries.
 * - [invalidateCacheForServer] clears entries for a specific server only.
 * - API errors gracefully return [ChannelPreferences.EMPTY].
 * - Favorite and hidden writes return the confirmed state and invalidate cache.
 */
class PreferencesRepositoryTest {

    private val testDispatcher = UnconfinedTestDispatcher()

    private val mockApiServiceProvider: HdHomeyApiServiceProvider = mockk()
    private val repository = PreferencesRepository(mockApiServiceProvider)

    /** Test server fixtures — different URLs to verify cache keying. */
    private val serverA = Server(
        id = "server-a",
        name = "Server A",
        url = "http://192.168.1.100:3000",
        jwt = "jwt-a"
    )

    private val serverB = Server(
        id = "server-b",
        name = "Server B",
        url = "http://192.168.2.100:3000",
        jwt = "jwt-b"
    )

    /** A single DTO that the mapper will convert to a preference with channel 42 favourited. */
    private val favoriteDto = ChannelPreferenceDto(
        channelId = 42,
        tunerId = 1,
        guideNumber = "2.1",
        guideName = "CBS",
        isFavorite = true,
        isHidden = false,
        updatedAt = "2026-06-29T00:00:00Z"
    )

    @Before
    fun setUp() {
        // Mock android.util.Log so that Log.w() in the repository's catch block
        // does not throw "Method not mocked" on non-Robolectric test runners.
        mockkStatic(Log::class)
        every { Log.w(any<String>(), any<String>(), any<Throwable>()) } returns 0
        every { Log.w(any<String>(), any<String>()) } returns 0

        Dispatchers.setMain(testDispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    /** Creates a mock API service that returns the given DTOs. */
    private fun mockApiService(vararg dtos: ChannelPreferenceDto): HdHomeyApiService {
        val service: HdHomeyApiService = mockk()
        coEvery { service.getChannelPreferences(any()) } returns DataResponse(dtos.toList())
        return service
    }

    /** Sets up [mockApiServiceProvider] to return [service] for [server]. */
    private fun stubProvider(server: Server, service: HdHomeyApiService) {
        every { mockApiServiceProvider.getService(server.url, server.jwt) } returns service
    }

    // ========== Cache keying per server ==========

    @Test
    fun `getPreferences returns different results for different servers`() = runTest {
        val serviceA = mockApiService(favoriteDto) // channel 42 favorite on server A
        val serviceB = mockApiService()            // no favorites on server B
        stubProvider(serverA, serviceA)
        stubProvider(serverB, serviceB)

        val prefsA = repository.getPreferences(serverA)
        val prefsB = repository.getPreferences(serverB)

        assertEquals(setOf(42), prefsA.favorites)
        assertTrue(prefsB.favorites.isEmpty())
    }

    @Test
    fun `getPreferences caches per server so second call does not hit API`() = runTest {
        val service = mockApiService(favoriteDto)
        stubProvider(serverA, service)

        // First call — populates cache
        repository.getPreferences(serverA)
        // Second call — should use cache (same server)
        repository.getPreferences(serverA)

        // The API should have been called exactly once (second call served from cache)
        coVerify(exactly = 1) { service.getChannelPreferences(any()) }
    }

    @Test
    fun `getPreferences caches per tunerId under the same server`() = runTest {
        val service = mockApiService(favoriteDto)
        stubProvider(serverA, service)

        // First call with tunerId=1
        repository.getPreferences(serverA, tunerId = 1)
        // Second call with tunerId=2 — should be a different cache key
        repository.getPreferences(serverA, tunerId = 2)

        // Both should have hit the API (different cache keys)
        coVerify(exactly = 2) { service.getChannelPreferences(any()) }
    }

    @Test
    fun `getPreferences does not share cache across usernames on the same server`() = runTest {
        val aliceServer = serverA.copy(username = "alice", jwt = "jwt-alice")
        val bobServer = serverA.copy(username = "bob", jwt = "jwt-bob")
        val aliceService = mockApiService(favoriteDto)
        val bobService = mockApiService()
        stubProvider(aliceServer, aliceService)
        stubProvider(bobServer, bobService)

        val alicePrefs = repository.getPreferences(aliceServer)
        val bobPrefs = repository.getPreferences(bobServer)

        assertEquals(setOf(42), alicePrefs.favorites)
        assertTrue(bobPrefs.favorites.isEmpty())
        coVerify(exactly = 1) { aliceService.getChannelPreferences(any()) }
        coVerify(exactly = 1) { bobService.getChannelPreferences(any()) }
    }

    @Test
    fun `getPreferences does not share cache across server ids with the same URL and user`() = runTest {
        val aliceServer = serverA.copy(username = "alice", jwt = "jwt-alice")
        val otherIdServer = aliceServer.copy(id = "server-c", jwt = "jwt-c")
        val aliceService = mockApiService(favoriteDto)
        val otherIdService = mockApiService()
        stubProvider(aliceServer, aliceService)
        stubProvider(otherIdServer, otherIdService)

        val alicePrefs = repository.getPreferences(aliceServer)
        val otherIdPrefs = repository.getPreferences(otherIdServer)

        assertEquals(setOf(42), alicePrefs.favorites)
        assertTrue(otherIdPrefs.favorites.isEmpty())
        coVerify(exactly = 1) { aliceService.getChannelPreferences(any()) }
        coVerify(exactly = 1) { otherIdService.getChannelPreferences(any()) }
    }

    // ========== Cache invalidation ==========

    @Test
    fun `invalidateCache forces re-fetch on next call`() = runTest {
        val service = mockApiService(favoriteDto)
        stubProvider(serverA, service)

        repository.getPreferences(serverA)
        repository.invalidateCache()
        repository.getPreferences(serverA)

        coVerify(exactly = 2) { service.getChannelPreferences(any()) }
    }

    @Test
    fun `invalidateCacheForServer clears only the specified server's cache`() = runTest {
        val serviceA = mockApiService(favoriteDto)
        val serviceB = mockApiService()
        stubProvider(serverA, serviceA)
        stubProvider(serverB, serviceB)

        // Populate cache for both servers
        repository.getPreferences(serverA)
        repository.getPreferences(serverB)

        // Invalidate only server A
        repository.invalidateCacheForServer(serverA)

        // Request server A again — should re-fetch (cache cleared)
        repository.getPreferences(serverA)
        // Request server B again — should use cache (still valid)
        repository.getPreferences(serverB)

        // serviceA.getChannelPreferences called twice (first + re-fetch)
        // serviceB.getChannelPreferences called once (cache hit on second)
        coVerify(exactly = 2) { serviceA.getChannelPreferences(any()) }
        coVerify(exactly = 1) { serviceB.getChannelPreferences(any()) }
    }

    // ========== Error handling ==========

    @Test
    fun `getPreferencesResult returns Success for a legitimate empty preference set`() = runTest {
        val service = mockApiService()
        stubProvider(serverA, service)

        val result = repository.getPreferencesResult(serverA)

        assertEquals(PreferencesResult.Success(ChannelPreferences.EMPTY), result)
    }

    @Test
    fun `getPreferencesResult returns Failure on API error`() = runTest {
        val failure = RuntimeException("Network error")
        val service: HdHomeyApiService = mockk()
        coEvery { service.getChannelPreferences(any()) } throws failure
        stubProvider(serverA, service)

        val result = repository.getPreferencesResult(serverA)

        assertTrue(result is PreferencesResult.Failure)
        assertSame(failure, (result as PreferencesResult.Failure).cause)
    }

    @Test
    fun `getPreferences returns EMPTY on API error`() = runTest {
        val service: HdHomeyApiService = mockk()
        coEvery { service.getChannelPreferences(any()) } throws RuntimeException("Network error")
        stubProvider(serverA, service)

        val prefs = repository.getPreferences(serverA)

        assertEquals(ChannelPreferences.EMPTY, prefs)
    }

    @Test
    fun `getPreferences returns EMPTY and does not cache failed result`() = runTest {
        // First call fails, second call should try again (not serve a cached EMPTY)
        val service: HdHomeyApiService = mockk()
        coEvery { service.getChannelPreferences(any()) } throws RuntimeException("Network error")
        stubProvider(serverA, service)

        repository.getPreferences(serverA)

        // Change the service behaviour to succeed on second call
        coEvery { service.getChannelPreferences(any()) } returns DataResponse(listOf(favoriteDto))

        val prefs = repository.getPreferences(serverA)

        // Should have channel 42 as favorite (re-fetched, not from cache)
        assertEquals(setOf(42), prefs.favorites)
        coVerify(exactly = 2) { service.getChannelPreferences(any()) }
    }

    // ========== setFavorite ==========

    @Test
    fun `setFavorite calls the API, returns confirmed state, and invalidates cached preferences`() = runTest {
        val service = mockApiService(favoriteDto)
        stubProvider(serverA, service)
        repository.getPreferences(serverA)
        val response = ChannelPreferenceUpdateResponse(
            success = true,
            channelId = 42,
            isFavorite = false,
            isHidden = false
        )
        coEvery {
            service.setChannelFavorite(ChannelPreferenceUpdateRequest(channelId = 42, isFavorite = false))
        } returns response

        val result = repository.setFavorite(serverA, channelId = 42, isFavorite = false)
        repository.getPreferences(serverA)

        assertEquals(response, result)
        coVerify(exactly = 1) {
            service.setChannelFavorite(ChannelPreferenceUpdateRequest(channelId = 42, isFavorite = false))
        }
        coVerify(exactly = 2) { service.getChannelPreferences(any()) }
    }

    @Test
    fun `setHidden calls hidden endpoint with channelId and isHidden only and invalidates cache`() = runTest {
        val service = mockApiService(favoriteDto)
        stubProvider(serverA, service)
        repository.getPreferences(serverA)
        val request = ChannelHiddenUpdateRequest(channelId = 42, isHidden = true)
        val response = ChannelPreferenceUpdateResponse(
            success = true,
            channelId = 42,
            isFavorite = false,
            isHidden = true
        )
        coEvery { service.setChannelHidden(request) } returns response

        val result = repository.setHidden(serverA, channelId = 42, isHidden = true)
        repository.getPreferences(serverA)

        assertEquals(response, result)
        assertEquals(
            "{\"channelId\":42,\"isHidden\":true}",
            Json.encodeToString(ChannelHiddenUpdateRequest.serializer(), request)
        )
        coVerify(exactly = 1) { service.setChannelHidden(request) }
        coVerify(exactly = 0) { service.setChannelFavorite(any()) }
        coVerify(exactly = 2) { service.getChannelPreferences(any()) }
    }
}
