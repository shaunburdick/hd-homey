package com.hdhomey.app.data.repository

import com.hdhomey.app.api.HdHomeyApiServiceProvider
import com.hdhomey.app.data.exception.ServerUnreachableException
import com.hdhomey.app.data.mapper.toDomainChannels
import com.hdhomey.app.data.model.Server
import com.hdhomey.app.api.models.ChannelGuideDetailDto
import com.hdhomey.app.api.models.GuideProgramDto
import com.hdhomey.app.api.models.NowNextDto
import com.hdhomey.app.domain.model.Channel
import com.hdhomey.app.domain.model.ChannelGuideDetail
import com.hdhomey.app.domain.model.GuideProgram
import com.hdhomey.app.domain.model.NowNextGuide
import retrofit2.HttpException
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Repository for channel and tuner data operations.
 *
 * Fetches channel listings from the backend API and merges with
 * user preferences to produce display-ready channel metadata.
 *
 * All methods take a [Server] parameter to target the correct server,
 * and use [HdHomeyApiServiceProvider] to obtain a per-server API client
 * with the correct base URL and auth cookie baked in.
 *
 * All methods are suspend functions for coroutine-based usage.
 */
@Singleton
class ChannelRepository @Inject constructor(
    private val apiServiceProvider: HdHomeyApiServiceProvider
) {

    /**
     * Fetch all channels for a given tuner.
     *
     * @param server The server to query (provides URL and JWT).
     * @param tunerId ID of the tuner.
     * @return List of [Channel] domain entities.
     */
    suspend fun getChannels(server: Server, tunerId: Int): List<Channel> =
        classifyUnreachable {
            val apiService = apiServiceProvider.getService(server.url, server.jwt)
            val response = apiService.getChannels(tunerId)
            response.data.toDomainChannels()
        }

    /**
     * Fetch all active tuners.
     *
     * @param server The server to query (provides URL and JWT).
     * @return List of (id, name) pairs for each active tuner.
     */
    suspend fun getTuners(server: Server): List<Pair<Int, String>> =
        classifyUnreachable {
            val apiService = apiServiceProvider.getService(server.url, server.jwt)
            val response = apiService.getTuners()
            response.data.map { it.id to it.name }
        }

    /**
     * Fetch the deferred now/next program guide, keyed by guide number.
     *
     * @param server The server to query.
     * @return Map of guide number to its now/next entry; empty when the
     *   server returned no guide data.
     */
    suspend fun getNowNextGuide(server: Server): Map<String, NowNextGuide> =
        classifyUnreachable {
            val apiService = apiServiceProvider.getService(server.url, server.jwt)
            apiService.getNowNextGuide().data.mapValues { (_, entry) -> entry.toDomain() }
        }

    /**
     * Fetch the rich channel-detail guide entry for one guide number.
     *
     * @param server The server to query.
     * @param guideNumber Guide number of the channel (e.g. "3.1").
     * @return The detail entry, or null when the channel has no program airing now.
     */
    suspend fun getChannelGuideDetail(server: Server, guideNumber: String): ChannelGuideDetail? =
        classifyUnreachable {
            val apiService = apiServiceProvider.getService(server.url, server.jwt)
            apiService.getChannelGuideDetail(guideNumber).data?.toDomain()
        }

    private fun GuideProgramDto.toDomain(): GuideProgram = GuideProgram(
        title = title,
        startEpochSeconds = start,
        stopEpochSeconds = stop,
        episodeNumber = episodeNumber,
        episodeTitle = episodeTitle,
        synopsis = synopsis,
        seriesId = seriesId,
        genres = genres,
        posterUrl = posterUrl
    )

    private fun NowNextDto.toDomain(): NowNextGuide = NowNextGuide(
        now = now.toDomain(),
        next = next?.toDomain()
    )

    private fun ChannelGuideDetailDto.toDomain(): ChannelGuideDetail = ChannelGuideDetail(
        now = now.toDomain(),
        next = next?.toDomain(),
        tonight = tonight.map { it.toDomain() }
    )

    private suspend fun <T> classifyUnreachable(block: suspend () -> T): T {
        return try {
            block()
        } catch (e: IOException) {
            throw ServerUnreachableException(e.message ?: "Server unreachable", e)
        } catch (e: HttpException) {
            if (e.code() in 500..599) {
                throw ServerUnreachableException("Server error (${e.code()})", e)
            }
            throw e
        }
    }
}
