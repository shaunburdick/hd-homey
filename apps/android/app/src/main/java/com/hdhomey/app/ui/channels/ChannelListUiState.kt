package com.hdhomey.app.ui.channels

import com.hdhomey.app.domain.model.ChannelWithMetadata
import com.hdhomey.app.domain.model.NowNextGuide

/**
 * UI state for the channel list screen.
 *
 * Represents all possible states of the channel list screen as a sealed
 * interface so the UI layer can exhaustively handle every state without
 * an `else` branch.
 */
sealed interface ChannelListUiState {

    /** Initial state — loading channels from server. */
    object Loading : ChannelListUiState

    /**
     * Channels loaded successfully.
     *
     * @property channels All channels loaded for the shown tuner (visible + hidden)
     * @property tunerName Human-readable label for the tuner shown in the toolbar
     * @property isOffline Whether the list came from the offline cache and writes are read-only
     * @property searchQuery Current-tuner search text
     * @property showHidden Whether hidden channels are revealed
     * @property guide Deferred now/next guide entries keyed by guide number;
     *   empty until the deferred guide load completes (SPEC-019)
     */
    data class Success(
        val channels: List<ChannelWithMetadata>,
        val tunerName: String,
        val isOffline: Boolean = false,
        val searchQuery: String = "",
        val showHidden: Boolean = false,
        val guide: Map<String, NowNextGuide> = emptyMap()
    ) : ChannelListUiState {

        /**
         * Visible channels favorites-first then numeric; hidden channels appended by number when [showHidden].
         */
        val displayedChannels: List<ChannelWithMetadata>
            get() {
                val query = searchQuery.trim()
                val matching = if (query.isEmpty()) {
                    channels
                } else {
                    channels.filter { channel ->
                        channel.channel.number.contains(query, ignoreCase = true) ||
                            channel.channel.name.contains(query, ignoreCase = true)
                    }
                }
                val visible = matching
                    .filter { !it.isHidden }
                    .sortedWith(
                        compareByDescending<ChannelWithMetadata> { it.isFavorite }
                            .thenBy { it.channel.sortKey }
                    )
                if (!showHidden) return visible
                val hidden = matching
                    .filter { it.isHidden }
                    .sortedBy { it.channel.sortKey }
                return visible + hidden
            }
    }

    /**
     * Error occurred while loading channels.
     *
     * @property message Human-readable description of what went wrong
     * @property isRetryable Whether showing a retry button makes sense (default true)
     */
    data class Error(
        val message: String,
        val isRetryable: Boolean = true
    ) : ChannelListUiState

    /** No channels found for this tuner. */
    object Empty : ChannelListUiState
}
