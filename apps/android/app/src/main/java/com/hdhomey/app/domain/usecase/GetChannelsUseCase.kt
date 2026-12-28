package com.hdhomey.app.domain.usecase

import com.hdhomey.app.api.models.ChannelPreferenceUpdateResponse
import com.hdhomey.app.data.exception.ServerUnreachableException
import com.hdhomey.app.data.mapper.withMetadata
import com.hdhomey.app.data.model.Server
import com.hdhomey.app.data.repository.ChannelCacheRepository
import com.hdhomey.app.data.repository.ChannelRepository
import com.hdhomey.app.data.repository.PreferencesRepository
import com.hdhomey.app.data.repository.PreferencesResult
import com.hdhomey.app.domain.model.Channel
import com.hdhomey.app.domain.model.ChannelPreferences
import com.hdhomey.app.domain.model.ChannelWithMetadata
import com.hdhomey.app.domain.model.NowNextGuide
import javax.inject.Inject
import javax.inject.Singleton

sealed interface ChannelsResult {
    data class Success(
        val channels: List<ChannelWithMetadata>,
        val tunerName: String,
        val isOffline: Boolean
    ) : ChannelsResult

    data class Error(
        val message: String,
        val cause: Throwable? = null
    ) : ChannelsResult
}

@Singleton
class GetChannelsUseCase @Inject constructor(
    private val channelRepository: ChannelRepository,
    private val preferencesRepository: PreferencesRepository,
    private val channelCacheRepository: ChannelCacheRepository
) {

    suspend fun loadChannels(server: Server, tunerId: Int? = null): ChannelsResult {
        val resolvedTuner = try {
            resolveTuner(server, tunerId)
        } catch (e: ServerUnreachableException) {
            return offlineFallback(server, tunerId, e)
        } catch (e: Exception) {
            return ChannelsResult.Error(e.message ?: "Failed to discover tuners", e)
        } ?: return ChannelsResult.Error("No tuners available. Add an HDHomeRun device first.")

        val channels = try {
            channelRepository.getChannels(server, resolvedTuner.tunerId)
        } catch (e: ServerUnreachableException) {
            return offlineFallback(server, resolvedTuner.tunerId, e)
        } catch (e: Exception) {
            return ChannelsResult.Error(e.message ?: "Failed to load channels", e)
        }

        val mergedChannels = when (
            val preferencesResult = preferencesRepository.getPreferencesResult(server, resolvedTuner.tunerId)
        ) {
            is PreferencesResult.Success -> {
                val merged = mergeChannels(channels, preferencesResult.preferences)
                channelCacheRepository.saveSnapshot(
                    server = server,
                    tunerId = resolvedTuner.tunerId,
                    tunerName = resolvedTuner.tunerName,
                    channels = merged
                )
                merged
            }
            is PreferencesResult.Failure -> mergeChannels(channels, ChannelPreferences.EMPTY)
        }

        return ChannelsResult.Success(
            channels = mergedChannels,
            tunerName = resolvedTuner.tunerName,
            isOffline = false
        )
    }

    /**
     * Fetch the deferred now/next programme guide, keyed by guide number.
     * Loaded separately from the channel list so the list renders immediately
     * and a guide failure never blocks it (SPEC-019 FR-001/FR-008).
     */
    suspend fun loadNowNextGuide(server: Server): Map<String, NowNextGuide> =
        channelRepository.getNowNextGuide(server)

    suspend fun setFavorite(
        server: Server,
        channelId: Int,
        isFavorite: Boolean
    ): ChannelPreferenceUpdateResponse =
        preferencesRepository.setFavorite(server, channelId, isFavorite)

    suspend fun setHidden(
        server: Server,
        channelId: Int,
        isHidden: Boolean
    ): ChannelPreferenceUpdateResponse =
        preferencesRepository.setHidden(server, channelId, isHidden)

    private data class ResolvedTuner(val tunerId: Int, val tunerName: String)

    private suspend fun resolveTuner(server: Server, tunerId: Int?): ResolvedTuner? {
        val tuners = channelRepository.getTuners(server)
        if (tunerId != null) {
            val name = tuners.firstOrNull { it.first == tunerId }?.second ?: "Tuner $tunerId"
            return ResolvedTuner(tunerId, name)
        }
        val first = tuners.firstOrNull() ?: return null
        return ResolvedTuner(first.first, first.second)
    }

    private suspend fun offlineFallback(
        server: Server,
        tunerId: Int?,
        cause: Throwable
    ): ChannelsResult {
        val snapshot = if (tunerId != null) {
            channelCacheRepository.getSnapshot(server, tunerId)
        } else {
            channelCacheRepository.getLatestSnapshot(server)
        }
        return if (snapshot != null) {
            ChannelsResult.Success(
                channels = snapshot.toChannelsWithMetadata(),
                tunerName = snapshot.tunerName,
                isOffline = true
            )
        } else {
            ChannelsResult.Error(cause.message ?: "Server unreachable", cause)
        }
    }

    private fun mergeChannels(
        channels: List<Channel>,
        preferences: ChannelPreferences
    ): List<ChannelWithMetadata> =
        channels.map { it.withMetadata(preferences) }
            .sortedWith(
                compareByDescending<ChannelWithMetadata> { it.isFavorite }
                    .thenBy { it.channel.sortKey }
            )
}
