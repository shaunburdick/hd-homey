package com.hdhomey.app.storage

import com.hdhomey.app.domain.model.Channel
import com.hdhomey.app.domain.model.ChannelWithMetadata
import kotlinx.serialization.Serializable

@Serializable
data class ChannelCacheScope(
    val schemaVersion: Int = CURRENT_SCHEMA_VERSION,
    val serverId: String,
    val username: String,
    val snapshots: Map<Int, CachedChannelList> = emptyMap()
) {
    companion object {
        const val CURRENT_SCHEMA_VERSION = 1
    }
}

@Serializable
data class CachedChannelList(
    val tunerId: Int,
    val tunerName: String,
    val savedAtEpochMs: Long,
    val channels: List<CachedChannel>
) {
    fun toChannelsWithMetadata(): List<ChannelWithMetadata> = channels.map { it.toDomain() }
}

@Serializable
data class CachedChannel(
    val id: Int,
    val tunerId: Int,
    val number: String,
    val name: String,
    val isHd: Boolean,
    val isFavorite: Boolean = false,
    val isHidden: Boolean = false
) {
    fun toDomain(): ChannelWithMetadata = ChannelWithMetadata(
        channel = Channel(
            id = id,
            tunerId = tunerId,
            number = number,
            name = name,
            isHd = isHd
        ),
        isFavorite = isFavorite,
        isHidden = isHidden
    )
}

fun List<ChannelWithMetadata>.toCachedChannelList(
    tunerId: Int,
    tunerName: String,
    savedAtEpochMs: Long
): CachedChannelList = CachedChannelList(
    tunerId = tunerId,
    tunerName = tunerName,
    savedAtEpochMs = savedAtEpochMs,
    channels = map { item ->
        CachedChannel(
            id = item.channel.id,
            tunerId = item.channel.tunerId,
            number = item.channel.number,
            name = item.channel.name,
            isHd = item.channel.isHd,
            isFavorite = item.isFavorite,
            isHidden = item.isHidden
        )
    }
)
