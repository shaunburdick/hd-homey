package com.hdhomey.app.data.repository

import com.hdhomey.app.api.HdHomeyApiServiceProvider
import com.hdhomey.app.data.exception.ServerUnreachableException
import com.hdhomey.app.data.mapper.toDomainChannels
import com.hdhomey.app.data.model.Server
import com.hdhomey.app.domain.model.Channel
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
