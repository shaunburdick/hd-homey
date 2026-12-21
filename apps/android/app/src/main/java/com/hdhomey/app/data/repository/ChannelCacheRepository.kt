package com.hdhomey.app.data.repository

import android.util.Log
import com.hdhomey.app.data.model.Server
import com.hdhomey.app.domain.model.ChannelWithMetadata
import com.hdhomey.app.storage.CachedChannelList
import com.hdhomey.app.storage.ChannelCacheDataStore
import com.hdhomey.app.storage.ChannelCacheScope
import com.hdhomey.app.storage.toCachedChannelList
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class ChannelCacheRepository @Inject constructor(
    private val dataStore: ChannelCacheDataStore
) {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
    }

    suspend fun saveSnapshot(
        server: Server,
        tunerId: Int,
        tunerName: String,
        channels: List<ChannelWithMetadata>,
        savedAtEpochMs: Long = System.currentTimeMillis()
    ) {
        val username = server.username ?: run {
            Log.w(TAG, "Skipping channel cache write for server without signed-in username")
            return
        }
        val key = ChannelCacheDataStore.scopeKey(server.id, username)
        val snapshot = channels.toCachedChannelList(tunerId, tunerName, savedAtEpochMs)
        try {
            dataStore.editScope(key) { existingJson ->
                val existing = existingJson
                    ?.let { decodeScope(it, server.id, username) }
                    ?: ChannelCacheScope(serverId = server.id, username = username)
                json.encodeToString(
                    existing.copy(snapshots = existing.snapshots + (tunerId to snapshot))
                )
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to save channel cache snapshot", e)
        }
    }

    suspend fun getSnapshot(server: Server, tunerId: Int): CachedChannelList? {
        val username = server.username ?: run {
            Log.w(TAG, "Skipping channel cache read for server without signed-in username")
            return null
        }
        return readScope(server.id, username)?.snapshots?.get(tunerId)
    }

    suspend fun getLatestSnapshot(server: Server): CachedChannelList? {
        val username = server.username ?: run {
            Log.w(TAG, "Skipping channel cache read for server without signed-in username")
            return null
        }
        return readScope(server.id, username)?.snapshots?.values?.maxByOrNull { it.savedAtEpochMs }
    }

    suspend fun clearAll() {
        try {
            dataStore.clearAll()
        } catch (e: Exception) {
            Log.e(TAG, "Failed to clear channel cache", e)
        }
    }

    private suspend fun readScope(serverId: String, username: String): ChannelCacheScope? {
        val key = ChannelCacheDataStore.scopeKey(serverId, username)
        return try {
            val stored = dataStore.readScope(key) ?: return null
            decodeScope(stored, serverId, username)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to read channel cache", e)
            null
        }
    }

    private fun decodeScope(
        jsonString: String,
        serverId: String,
        username: String
    ): ChannelCacheScope? {
        val scope = try {
            json.decodeFromString<ChannelCacheScope>(jsonString)
        } catch (e: Exception) {
            Log.w(TAG, "Discarding corrupt channel cache entry", e)
            return null
        }
        if (scope.schemaVersion != ChannelCacheScope.CURRENT_SCHEMA_VERSION) {
            Log.w(TAG, "Discarding channel cache entry with schema version ${scope.schemaVersion}")
            return null
        }
        if (scope.serverId != serverId || scope.username != username) {
            Log.w(TAG, "Discarding channel cache entry with mismatched scope")
            return null
        }
        if (scope.snapshots.any { (tunerId, snapshot) -> snapshot.tunerId != tunerId }) {
            Log.w(TAG, "Discarding channel cache entry with mismatched tuner snapshot")
            return null
        }
        return scope
    }

    companion object {
        private const val TAG = "ChannelCacheRepository"
    }
}
