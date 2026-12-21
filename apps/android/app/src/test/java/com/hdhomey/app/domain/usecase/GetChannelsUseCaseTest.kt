package com.hdhomey.app.domain.usecase

import com.hdhomey.app.api.models.ChannelPreferenceUpdateResponse
import com.hdhomey.app.data.exception.ServerUnreachableException
import com.hdhomey.app.data.model.Server
import com.hdhomey.app.data.repository.ChannelCacheRepository
import com.hdhomey.app.data.repository.ChannelRepository
import com.hdhomey.app.data.repository.PreferencesRepository
import com.hdhomey.app.data.repository.PreferencesResult
import com.hdhomey.app.domain.model.Channel
import com.hdhomey.app.domain.model.ChannelPreferences
import com.hdhomey.app.domain.model.ChannelWithMetadata
import com.hdhomey.app.storage.CachedChannel
import com.hdhomey.app.storage.CachedChannelList
import io.mockk.coEvery
import io.mockk.coVerify
import io.mockk.coVerifyOrder
import io.mockk.mockk
import io.mockk.slot
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.HttpException

/**
 * Unit tests for [GetChannelsUseCase].
 */
class GetChannelsUseCaseTest {

    private val channelRepository: ChannelRepository = mockk()
    private val preferencesRepository: PreferencesRepository = mockk()
    private val channelCacheRepository: ChannelCacheRepository = mockk()

    /** System under test — constructed directly (no DI framework needed in unit tests). */
    private val useCase = GetChannelsUseCase(
        channelRepository,
        preferencesRepository,
        channelCacheRepository
    )

    /** Test server fixture — used by all tests that need a server reference. */
    private val testServer = Server(
        id = "test-server",
        name = "Test Server",
        url = "http://192.168.1.100:3000",
        jwt = "test-jwt-token",
        expiresAt = System.currentTimeMillis() + 86_400_000L,
        userRole = "admin",
        username = "testuser"
    )

    private fun buildChannel(
        id: Int,
        tunerId: Int = 1,
        number: String = "$id.1",
        name: String = "Channel $id"
    ) = Channel(id = id, tunerId = tunerId, number = number, name = name, isHd = true)

    private fun cachedSnapshot(
        tunerId: Int = 2,
        tunerName: String = "Cached Tuner",
        savedAtEpochMs: Long = 100L,
        channelId: Int = 10,
        isFavorite: Boolean = false,
        isHidden: Boolean = false
    ) = CachedChannelList(
        tunerId = tunerId,
        tunerName = tunerName,
        savedAtEpochMs = savedAtEpochMs,
        channels = listOf(
            CachedChannel(
                id = channelId,
                tunerId = tunerId,
                number = "2.1",
                name = "Cached Channel",
                isHd = true,
                isFavorite = isFavorite,
                isHidden = isHidden
            )
        )
    )

    // ========== Online load ==========

    @Test
    fun `loadChannels resolves tuner name and saves snapshot with merged preferences`() = runTest {
        val tunerId = 2
        val channels = listOf(
            buildChannel(id = 10, tunerId = tunerId, number = "4.1"),
            buildChannel(id = 20, tunerId = tunerId, number = "2.1")
        )
        val preferences = ChannelPreferences(favorites = setOf(20), hidden = setOf(10))
        val savedChannels = slot<List<ChannelWithMetadata>>()

        coEvery { channelRepository.getTuners(testServer) } returns listOf(tunerId to "Living Room")
        coEvery { channelRepository.getChannels(testServer, tunerId) } returns channels
        coEvery {
            preferencesRepository.getPreferencesResult(testServer, tunerId)
        } returns PreferencesResult.Success(preferences)
        coEvery {
            channelCacheRepository.saveSnapshot(testServer, tunerId, "Living Room", capture(savedChannels), any())
        } returns Unit

        val result = useCase.loadChannels(testServer, tunerId)

        assertTrue(result is ChannelsResult.Success)
        result as ChannelsResult.Success
        assertEquals("Living Room", result.tunerName)
        assertFalse(result.isOffline)
        assertEquals(listOf(20, 10), result.channels.map { it.channel.id })
        assertTrue(result.channels.first { it.channel.id == 20 }.isFavorite)
        assertTrue(result.channels.first { it.channel.id == 10 }.isHidden)
        assertEquals(result.channels, savedChannels.captured)
        coVerify(exactly = 1) {
            channelCacheRepository.saveSnapshot(testServer, tunerId, "Living Room", any(), any())
        }
    }

    @Test
    fun `loadChannels picks first discovered tuner when tuner id is absent`() = runTest {
        coEvery { channelRepository.getTuners(testServer) } returns listOf(
            3 to "Bedroom",
            4 to "Den"
        )
        coEvery { channelRepository.getChannels(testServer, 3) } returns emptyList()
        coEvery {
            preferencesRepository.getPreferencesResult(testServer, 3)
        } returns PreferencesResult.Success(ChannelPreferences.EMPTY)
        coEvery {
            channelCacheRepository.saveSnapshot(testServer, 3, "Bedroom", emptyList(), any())
        } returns Unit

        val result = useCase.loadChannels(testServer)

        assertTrue(result is ChannelsResult.Success)
        result as ChannelsResult.Success
        assertEquals("Bedroom", result.tunerName)
        assertFalse(result.isOffline)
        coVerify(exactly = 1) { channelRepository.getChannels(testServer, 3) }
    }

    @Test
    fun `loadChannels fetches channels before preferences`() = runTest {
        coEvery { channelRepository.getTuners(testServer) } returns listOf(2 to "Living Room")
        coEvery { channelRepository.getChannels(testServer, 2) } returns emptyList()
        coEvery {
            preferencesRepository.getPreferencesResult(testServer, 2)
        } returns PreferencesResult.Success(ChannelPreferences.EMPTY)
        coEvery {
            channelCacheRepository.saveSnapshot(testServer, 2, "Living Room", emptyList(), any())
        } returns Unit

        useCase.loadChannels(testServer, 2)

        coVerifyOrder {
            channelRepository.getTuners(testServer)
            channelRepository.getChannels(testServer, 2)
            preferencesRepository.getPreferencesResult(testServer, 2)
        }
    }

    @Test
    fun `loadChannels sorts non-favorites by numeric channel number`() = runTest {
        val tunerId = 2
        val channels = listOf(
            buildChannel(id = 1, tunerId = tunerId, number = "11.1"),
            buildChannel(id = 2, tunerId = tunerId, number = "2.1"),
            buildChannel(id = 3, tunerId = tunerId, number = "4.1")
        )

        coEvery { channelRepository.getTuners(testServer) } returns listOf(tunerId to "Living Room")
        coEvery { channelRepository.getChannels(testServer, tunerId) } returns channels
        coEvery {
            preferencesRepository.getPreferencesResult(testServer, tunerId)
        } returns PreferencesResult.Success(ChannelPreferences.EMPTY)
        coEvery {
            channelCacheRepository.saveSnapshot(testServer, tunerId, "Living Room", any(), any())
        } returns Unit

        val result = useCase.loadChannels(testServer, tunerId) as ChannelsResult.Success

        assertEquals(listOf("2.1", "4.1", "11.1"), result.channels.map { it.channel.number })
    }

    // ========== Offline fallback ==========

    @Test
    fun `unreachable channel load returns exact-tuner snapshot offline`() = runTest {
        val snapshot = cachedSnapshot(tunerId = 2, tunerName = "Living Room", isFavorite = true)

        coEvery { channelRepository.getTuners(testServer) } returns listOf(2 to "Living Room")
        coEvery {
            channelRepository.getChannels(testServer, 2)
        } throws ServerUnreachableException("offline")
        coEvery { channelCacheRepository.getSnapshot(testServer, 2) } returns snapshot

        val result = useCase.loadChannels(testServer, 2)

        assertTrue(result is ChannelsResult.Success)
        result as ChannelsResult.Success
        assertTrue(result.isOffline)
        assertEquals("Living Room", result.tunerName)
        assertEquals(snapshot.toChannelsWithMetadata(), result.channels)
        coVerify(exactly = 0) { channelCacheRepository.getLatestSnapshot(any()) }
        coVerify(exactly = 0) { channelCacheRepository.saveSnapshot(any(), any(), any(), any(), any()) }
    }

    @Test
    fun `unreachable tuner discovery returns newest snapshot offline`() = runTest {
        val newest = cachedSnapshot(tunerId = 9, tunerName = "Newest Tuner")

        coEvery {
            channelRepository.getTuners(testServer)
        } throws ServerUnreachableException("offline")
        coEvery { channelCacheRepository.getLatestSnapshot(testServer) } returns newest

        val result = useCase.loadChannels(testServer)

        assertTrue(result is ChannelsResult.Success)
        result as ChannelsResult.Success
        assertTrue(result.isOffline)
        assertEquals(9, result.channels.single().channel.tunerId)
        assertEquals("Newest Tuner", result.tunerName)
        coVerify(exactly = 0) { channelCacheRepository.getSnapshot(any(), any()) }
    }

    @Test
    fun `unreachable failure with no cached snapshot returns error`() = runTest {
        val unreachable = ServerUnreachableException("offline")

        coEvery { channelRepository.getTuners(testServer) } returns listOf(2 to "Living Room")
        coEvery { channelRepository.getChannels(testServer, 2) } throws unreachable
        coEvery { channelCacheRepository.getSnapshot(testServer, 2) } returns null

        val result = useCase.loadChannels(testServer, 2)

        assertTrue(result is ChannelsResult.Error)
        result as ChannelsResult.Error
        assertSame(unreachable, result.cause)
        assertEquals("offline", result.message)
        coVerify(exactly = 0) { channelCacheRepository.saveSnapshot(any(), any(), any(), any(), any()) }
    }

    @Test
    fun `401 channel failure returns error without reading cache`() = runTest {
        val unauthorized = mockk<HttpException>(relaxed = true)

        coEvery { channelRepository.getTuners(testServer) } returns listOf(2 to "Living Room")
        coEvery { channelRepository.getChannels(testServer, 2) } throws unauthorized

        val result = useCase.loadChannels(testServer, 2)

        assertTrue(result is ChannelsResult.Error)
        assertSame(unauthorized, (result as ChannelsResult.Error).cause)
        coVerify(exactly = 0) { channelCacheRepository.getSnapshot(any(), any()) }
        coVerify(exactly = 0) { channelCacheRepository.getLatestSnapshot(any()) }
    }

    @Test
    fun `404 tuner discovery failure returns error without reading cache`() = runTest {
        val notFound = mockk<HttpException>(relaxed = true)

        coEvery { channelRepository.getTuners(testServer) } throws notFound

        val result = useCase.loadChannels(testServer)

        assertTrue(result is ChannelsResult.Error)
        assertSame(notFound, (result as ChannelsResult.Error).cause)
        coVerify(exactly = 0) { channelCacheRepository.getSnapshot(any(), any()) }
        coVerify(exactly = 0) { channelCacheRepository.getLatestSnapshot(any()) }
    }

    // ========== Preferences-only failure ==========

    @Test
    fun `preferences failure returns online channels with empty preferences and leaves snapshot unchanged`() = runTest {
        val channels = listOf(
            buildChannel(id = 10, tunerId = 2, number = "4.1"),
            buildChannel(id = 20, tunerId = 2, number = "2.1")
        )

        coEvery { channelRepository.getTuners(testServer) } returns listOf(2 to "Living Room")
        coEvery { channelRepository.getChannels(testServer, 2) } returns channels
        coEvery {
            preferencesRepository.getPreferencesResult(testServer, 2)
        } returns PreferencesResult.Failure(RuntimeException("Preferences unavailable"))

        val result = useCase.loadChannels(testServer, 2)

        assertTrue(result is ChannelsResult.Success)
        result as ChannelsResult.Success
        assertFalse(result.isOffline)
        assertEquals(listOf(20, 10), result.channels.map { it.channel.id })
        assertTrue(result.channels.none { it.isFavorite || it.isHidden })
        coVerify(exactly = 0) {
            channelCacheRepository.saveSnapshot(any(), any(), any(), any(), any())
        }
    }

    // ========== setFavorite / setHidden delegation ==========

    @Test
    fun `setFavorite delegates to preferencesRepository and returns confirmed response`() = runTest {
        val response = ChannelPreferenceUpdateResponse(
            success = true,
            channelId = 7,
            isFavorite = true,
            isHidden = false
        )
        coEvery { preferencesRepository.setFavorite(testServer, 7, true) } returns response

        val result = useCase.setFavorite(testServer, 7, true)

        assertEquals(response, result)
        coVerify(exactly = 1) { preferencesRepository.setFavorite(testServer, 7, true) }
    }

    @Test
    fun `setHidden delegates to preferencesRepository and returns confirmed response`() = runTest {
        val response = ChannelPreferenceUpdateResponse(
            success = true,
            channelId = 7,
            isFavorite = false,
            isHidden = true
        )
        coEvery { preferencesRepository.setHidden(testServer, 7, true) } returns response

        val result = useCase.setHidden(testServer, 7, true)

        assertEquals(response, result)
        coVerify(exactly = 1) { preferencesRepository.setHidden(testServer, 7, true) }
    }
}
