package com.hdhomey.app.data.repository

import android.util.Log
import com.hdhomey.app.api.HdHomeyApiServiceProvider
import com.hdhomey.app.api.models.ChannelHiddenUpdateRequest
import com.hdhomey.app.api.models.ChannelPreferenceUpdateRequest
import com.hdhomey.app.api.models.ChannelPreferenceUpdateResponse
import com.hdhomey.app.data.mapper.toDomainPreferences
import com.hdhomey.app.data.model.Server
import com.hdhomey.app.domain.model.ChannelPreferences
import java.util.concurrent.ConcurrentHashMap
import javax.inject.Inject
import javax.inject.Singleton

sealed interface PreferencesResult {
    data class Success(val preferences: ChannelPreferences) : PreferencesResult
    data class Failure(val cause: Throwable) : PreferencesResult
}

/**
 * Repository for user channel preference operations.
 *
 * Fetches favorite and hidden channel preferences from the backend API and
 * caches them in memory for up to [CACHE_TTL_MS] milliseconds.
 * [getPreferences] falls back to [ChannelPreferences.EMPTY] on fetch errors
 * while [getPreferencesResult] reports the failure to callers.
 *
 * All methods take a [Server] parameter to target the correct server,
 * and use [HdHomeyApiServiceProvider] to obtain a per-server API client.
 *
 * All methods are suspend functions for coroutine-based usage.
 *
 * ## Cache keying
 *
 * The cache is keyed by `"$serverId|$username|$tunerId"` so that different servers,
 * different signed-in users on the same server, and different tuners each maintain an
 * independent, TTL-limited cache entry. Call [invalidateCache] to clear all entries, or
 * [invalidateCacheForServer] to clear entries for a specific server.
 */
@Singleton
class PreferencesRepository @Inject constructor(
    private val apiServiceProvider: HdHomeyApiServiceProvider
) {
    // In-memory cache keyed by "$serverId|$username|$tunerId"
    private data class CachedPreferences(
        val preferences: ChannelPreferences,
        val timestampMs: Long
    )

    private val preferenceCache = ConcurrentHashMap<String, CachedPreferences>()

    companion object {
        /** Cache TTL of 5 minutes (300,000 ms). */
        private const val CACHE_TTL_MS = 300_000L
    }

    /**
     * Fetch channel preferences, using a 5-minute in-memory cache keyed by
     * `"$serverId|$username|$tunerId"`. Different servers, users, and tuners never
     * share cache entries.
     *
     * On cache hit (stored ≤ 5 min ago), returns cached data immediately.
     * On cache miss or API failure, falls back to [ChannelPreferences.EMPTY]
     * so the UI never blocks on a preference-load failure.
     *
     * @param server The server to query (provides URL and JWT).
     * @param tunerId Optional tuner ID to filter preferences for a specific tuner;
     *   pass null (the default) to retrieve preferences across all tuners.
     * @return [ChannelPreferences] with sets of favorite and hidden channel IDs,
     *   or [ChannelPreferences.EMPTY] on error.
     */
    suspend fun getPreferences(server: Server, tunerId: Int? = null): ChannelPreferences =
        when (val result = getPreferencesResult(server, tunerId)) {
            is PreferencesResult.Success -> result.preferences
            is PreferencesResult.Failure -> ChannelPreferences.EMPTY
        }

    /**
     * Fetch channel preferences, preserving the difference between a legitimate
     * empty preference set and a failed fetch.
     *
     * @param server The server to query (provides URL and JWT).
     * @param tunerId Optional tuner ID to filter preferences for a specific tuner.
     * @return [PreferencesResult.Success] with the preferences, or
     *   [PreferencesResult.Failure] carrying the fetch error.
     */
    suspend fun getPreferencesResult(
        server: Server,
        tunerId: Int? = null
    ): PreferencesResult {
        val cacheKey = "${server.id}|${server.username}|$tunerId"
        val now = System.currentTimeMillis()

        // Check cache for this specific (server, user, tunerId) combination
        preferenceCache[cacheKey]?.let { cached ->
            if ((now - cached.timestampMs) < CACHE_TTL_MS) {
                return PreferencesResult.Success(cached.preferences)
            }
        }

        return try {
            val apiService = apiServiceProvider.getService(server.url, server.jwt)
            val response = apiService.getChannelPreferences(tunerId)
            val preferences = response.data.toDomainPreferences()
            preferenceCache[cacheKey] = CachedPreferences(preferences, now)
            PreferencesResult.Success(preferences)
        } catch (e: Exception) {
            Log.w("PreferencesRepository", "Failed to fetch preferences", e)
            PreferencesResult.Failure(e)
        }
    }

    /**
     * Persist a channel's favorite state on the server, clear cached preferences
     * for that server so the next read reflects the change, and return the
     * server-confirmed preference state.
     *
     * @param server The server to update (provides URL and JWT).
     * @param channelId ID of the channel to update.
     * @param isFavorite Desired favorite state.
     * @return [ChannelPreferenceUpdateResponse] echoing the stored favorite/hidden state.
     */
    suspend fun setFavorite(
        server: Server,
        channelId: Int,
        isFavorite: Boolean
    ): ChannelPreferenceUpdateResponse {
        val apiService = apiServiceProvider.getService(server.url, server.jwt)
        val response = apiService.setChannelFavorite(
            ChannelPreferenceUpdateRequest(channelId = channelId, isFavorite = isFavorite)
        )
        invalidateCacheForServer(server)
        return response
    }

    /**
     * Persist a channel's hidden state and invalidate cached preferences for that server.
     * @return [ChannelPreferenceUpdateResponse] echoing the server-confirmed state.
     */
    suspend fun setHidden(
        server: Server,
        channelId: Int,
        isHidden: Boolean
    ): ChannelPreferenceUpdateResponse {
        val apiService = apiServiceProvider.getService(server.url, server.jwt)
        val response = apiService.setChannelHidden(
            ChannelHiddenUpdateRequest(channelId = channelId, isHidden = isHidden)
        )
        invalidateCacheForServer(server)
        return response
    }

    /**
     * Clear all in-memory cache entries, forcing the next [getPreferences] call
     * to fetch fresh data from the server.
     */
    fun invalidateCache() {
        preferenceCache.clear()
    }

    /**
     * Clear cache entries for a specific server, regardless of user or tuner.
     *
     * @param server The server whose cache entries should be evicted.
     */
    fun invalidateCacheForServer(server: Server) {
        val prefix = "${server.id}|"
        val keysToRemove = preferenceCache.keys.filter { it.startsWith(prefix) }
        keysToRemove.forEach { preferenceCache.remove(it) }
    }
}
