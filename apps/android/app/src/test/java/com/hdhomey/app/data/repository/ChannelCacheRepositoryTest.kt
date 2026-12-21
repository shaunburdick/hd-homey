package com.hdhomey.app.data.repository

import android.content.Context
import android.util.Log
import androidx.test.core.app.ApplicationProvider
import com.hdhomey.app.data.model.Server
import com.hdhomey.app.domain.model.Channel
import com.hdhomey.app.domain.model.ChannelWithMetadata
import com.hdhomey.app.storage.CachedChannelList
import com.hdhomey.app.storage.ChannelCacheDataStore
import com.hdhomey.app.storage.ChannelCacheScope
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLog

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class ChannelCacheRepositoryTest {

    private lateinit var context: Context
    private lateinit var dataStore: ChannelCacheDataStore
    private lateinit var repository: ChannelCacheRepository
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }

    private val serverA = Server(
        id = "server-a",
        name = "Home",
        url = "http://home.example:3000",
        jwt = "jwt-a",
        username = "alice"
    )

    private val serverB = Server(
        id = "server-b",
        name = "Cabin",
        url = "http://cabin.example:3000",
        jwt = "jwt-b",
        username = "alice"
    )

    private val serverAOtherUser = serverA.copy(username = "bob")
    private val anonymousServer = serverA.copy(jwt = null, expiresAt = null, userRole = null, username = null)

    @Before
    fun setUp() {
        ShadowLog.clear()
        context = ApplicationProvider.getApplicationContext()
        dataStore = ChannelCacheDataStore(context)
        repository = ChannelCacheRepository(dataStore)
        runBlocking { repository.clearAll() }
    }

    private fun channel(
        id: Int,
        tunerId: Int,
        number: String = "$id.1",
        name: String = "Channel $id",
        isHd: Boolean = true,
        isFavorite: Boolean = false,
        isHidden: Boolean = false
    ) = ChannelWithMetadata(
        channel = Channel(id = id, tunerId = tunerId, number = number, name = name, isHd = isHd),
        isFavorite = isFavorite,
        isHidden = isHidden
    )

    @Test
    fun `saveSnapshot round-trips channels and tuner metadata`() = runTest {
        val original = listOf(
            channel(id = 10, tunerId = 2, number = "2.1", name = "CBS", isHd = true, isFavorite = true),
            channel(id = 11, tunerId = 2, number = "2.2", name = "NBC", isHd = false, isHidden = true),
            channel(id = 12, tunerId = 2, number = "2.3", name = "ABC")
        )

        repository.saveSnapshot(
            server = serverA,
            tunerId = 2,
            tunerName = "Living Room",
            channels = original,
            savedAtEpochMs = 1_000L
        )

        val snapshot = repository.getSnapshot(serverA, 2)
        assertNotNull(snapshot)
        assertEquals(2, snapshot!!.tunerId)
        assertEquals("Living Room", snapshot.tunerName)
        assertEquals(1_000L, snapshot.savedAtEpochMs)
        assertEquals(original, snapshot.toChannelsWithMetadata())
    }

    @Test
    fun `saveSnapshot persists scope entry with schema version and identity`() = runTest {
        repository.saveSnapshot(serverA, 1, "Tuner 1", listOf(channel(1, 1)), savedAtEpochMs = 100L)

        val raw = dataStore.readScope(ChannelCacheDataStore.scopeKey(serverA.id, "alice"))
        assertNotNull(raw)

        val scope = json.decodeFromString<ChannelCacheScope>(raw!!)
        assertEquals(ChannelCacheScope.CURRENT_SCHEMA_VERSION, scope.schemaVersion)
        assertEquals(serverA.id, scope.serverId)
        assertEquals("alice", scope.username)
        assertEquals(setOf(1), scope.snapshots.keys)
        assertEquals("Tuner 1", scope.snapshots.getValue(1).tunerName)
    }

    @Test
    fun `saveSnapshot upserts one tuner without touching others`() = runTest {
        repository.saveSnapshot(serverA, 1, "Tuner 1", listOf(channel(1, 1)), savedAtEpochMs = 100L)
        repository.saveSnapshot(serverA, 2, "Tuner 2", listOf(channel(2, 2)), savedAtEpochMs = 200L)

        val updated = listOf(channel(3, 1, isFavorite = true))
        repository.saveSnapshot(serverA, 1, "Tuner One", updated, savedAtEpochMs = 300L)

        val tuner1 = repository.getSnapshot(serverA, 1)!!
        assertEquals("Tuner One", tuner1.tunerName)
        assertEquals(300L, tuner1.savedAtEpochMs)
        assertEquals(updated, tuner1.toChannelsWithMetadata())

        val tuner2 = repository.getSnapshot(serverA, 2)!!
        assertEquals("Tuner 2", tuner2.tunerName)
        assertEquals(200L, tuner2.savedAtEpochMs)
    }

    @Test
    fun `getSnapshot returns null for another server with the same tuner id`() = runTest {
        repository.saveSnapshot(serverA, 1, "Home Tuner", listOf(channel(1, 1)), savedAtEpochMs = 100L)

        assertNull(repository.getSnapshot(serverB, 1))
        assertNull(repository.getLatestSnapshot(serverB))
    }

    @Test
    fun `same tuner id on another server returns its own snapshot`() = runTest {
        repository.saveSnapshot(
            serverA, 1, "Home Tuner", listOf(channel(1, 1, name = "Home Channel")), savedAtEpochMs = 100L
        )
        repository.saveSnapshot(
            serverB, 1, "Cabin Tuner", listOf(channel(2, 1, name = "Cabin Channel")), savedAtEpochMs = 200L
        )

        val fromA = repository.getSnapshot(serverA, 1)!!
        val fromB = repository.getSnapshot(serverB, 1)!!
        assertEquals("Home Channel", fromA.toChannelsWithMetadata().single().channel.name)
        assertEquals("Cabin Channel", fromB.toChannelsWithMetadata().single().channel.name)
        assertEquals("Home Tuner", repository.getLatestSnapshot(serverA)!!.tunerName)
        assertEquals("Cabin Tuner", repository.getLatestSnapshot(serverB)!!.tunerName)
    }

    @Test
    fun `same tuner id under another username returns null until saved`() = runTest {
        repository.saveSnapshot(serverA, 1, "Alice Tuner", listOf(channel(1, 1)), savedAtEpochMs = 100L)

        assertNull(repository.getSnapshot(serverAOtherUser, 1))
        assertNull(repository.getLatestSnapshot(serverAOtherUser))

        repository.saveSnapshot(
            serverAOtherUser, 1, "Bob Tuner", listOf(channel(2, 1, isHidden = true)), savedAtEpochMs = 200L
        )

        val alice = repository.getSnapshot(serverA, 1)!!
        val bob = repository.getSnapshot(serverAOtherUser, 1)!!
        assertEquals("Alice Tuner", alice.tunerName)
        assertFalse(alice.toChannelsWithMetadata().single().isHidden)
        assertEquals("Bob Tuner", bob.tunerName)
        assertTrue(bob.toChannelsWithMetadata().single().isHidden)
    }

    @Test
    fun `getLatestSnapshot selects the snapshot with the greatest savedAtEpochMs`() = runTest {
        repository.saveSnapshot(serverA, 1, "Tuner 1", listOf(channel(1, 1)), savedAtEpochMs = 1_000L)
        repository.saveSnapshot(serverA, 2, "Tuner 2", listOf(channel(2, 2)), savedAtEpochMs = 3_000L)
        repository.saveSnapshot(serverA, 3, "Tuner 3", listOf(channel(3, 3)), savedAtEpochMs = 2_000L)

        assertEquals(2, repository.getLatestSnapshot(serverA)?.tunerId)

        repository.saveSnapshot(serverA, 1, "Tuner 1", listOf(channel(1, 1)), savedAtEpochMs = 4_000L)
        assertEquals(1, repository.getLatestSnapshot(serverA)?.tunerId)
    }

    @Test
    fun `null username skips writes and reads`() = runTest {
        repository.saveSnapshot(anonymousServer, 1, "Tuner", listOf(channel(1, 1)), savedAtEpochMs = 100L)

        assertNull(repository.getSnapshot(anonymousServer, 1))
        assertNull(repository.getLatestSnapshot(anonymousServer))
        assertNull(repository.getSnapshot(serverA, 1))
    }

    @Test
    fun `clearAll removes snapshots for every scope`() = runTest {
        repository.saveSnapshot(serverA, 1, "Alice Home", listOf(channel(1, 1)), savedAtEpochMs = 100L)
        repository.saveSnapshot(serverB, 1, "Alice Cabin", listOf(channel(2, 1)), savedAtEpochMs = 200L)
        repository.saveSnapshot(serverAOtherUser, 1, "Bob Home", listOf(channel(3, 1)), savedAtEpochMs = 300L)

        repository.clearAll()

        assertNull(repository.getSnapshot(serverA, 1))
        assertNull(repository.getSnapshot(serverB, 1))
        assertNull(repository.getSnapshot(serverAOtherUser, 1))
        assertNull(repository.getLatestSnapshot(serverA))
        assertNull(repository.getLatestSnapshot(serverB))
        assertNull(repository.getLatestSnapshot(serverAOtherUser))
    }

    @Test
    fun `corrupt cache entry returns null and logs`() = runTest {
        dataStore.editScope(ChannelCacheDataStore.scopeKey(serverA.id, "alice")) { "{not valid json" }

        assertNull(repository.getSnapshot(serverA, 1))
        assertNull(repository.getLatestSnapshot(serverA))
        assertTrue(ShadowLog.getLogs().any { it.tag == "ChannelCacheRepository" && it.type >= Log.WARN })
    }

    @Test
    fun `mismatched scope returns null and logs`() = runTest {
        val wrongServer = ChannelCacheScope(
            serverId = serverB.id,
            username = "alice",
            snapshots = mapOf(1 to CachedChannelList(1, "Wrong Server", 100L, emptyList()))
        )
        dataStore.editScope(ChannelCacheDataStore.scopeKey(serverA.id, "alice")) {
            json.encodeToString(wrongServer)
        }
        assertNull(repository.getSnapshot(serverA, 1))

        val wrongUser = wrongServer.copy(serverId = serverA.id, username = "bob")
        dataStore.editScope(ChannelCacheDataStore.scopeKey(serverA.id, "alice")) {
            json.encodeToString(wrongUser)
        }
        assertNull(repository.getSnapshot(serverA, 1))
        assertNull(repository.getLatestSnapshot(serverA))
        assertTrue(ShadowLog.getLogs().any { it.tag == "ChannelCacheRepository" })
    }

    @Test
    fun `unsupported schema version returns null and logs`() = runTest {
        val scope = ChannelCacheScope(
            schemaVersion = ChannelCacheScope.CURRENT_SCHEMA_VERSION + 1,
            serverId = serverA.id,
            username = "alice",
            snapshots = mapOf(1 to CachedChannelList(1, "Tuner", 100L, emptyList()))
        )
        dataStore.editScope(ChannelCacheDataStore.scopeKey(serverA.id, "alice")) {
            json.encodeToString(scope)
        }

        assertNull(repository.getSnapshot(serverA, 1))
        assertNull(repository.getLatestSnapshot(serverA))
        assertTrue(ShadowLog.getLogs().any { it.tag == "ChannelCacheRepository" })
    }
}
