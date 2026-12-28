package com.hdhomey.app.ui.channels

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.hdhomey.app.api.models.ChannelPreferenceUpdateResponse
import com.hdhomey.app.data.model.Server
import com.hdhomey.app.data.provider.CurrentServerProvider
import com.hdhomey.app.data.repository.ChannelCacheRepository
import com.hdhomey.app.domain.model.ChannelWithMetadata
import com.hdhomey.app.domain.usecase.ChannelsResult
import com.hdhomey.app.domain.usecase.GetChannelsUseCase
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch
import javax.inject.Inject

/**
 * ViewModel for the channel list screen.
 *
 * Orchestrates channel data loading and UI state management.
 * Uses [GetChannelsUseCase] to fetch channels merged with user preferences
 * and exposes the result as a [StateFlow] of [ChannelListUiState] for the
 * fragment to collect.
 *
 * The active server is obtained from [CurrentServerProvider] rather than from
 * [AppPreferences] directly, avoiding blocking reads on the API hot path.
 *
 * @property getChannelsUseCase Use case that returns channels with preference metadata.
 * @property channelCacheRepository Repository used to rewrite the cached snapshot after writes.
 * @property currentServerProvider In-memory holder for the currently active server.
 */
@HiltViewModel
class ChannelListViewModel @Inject constructor(
    private val getChannelsUseCase: GetChannelsUseCase,
    private val channelCacheRepository: ChannelCacheRepository,
    private val currentServerProvider: CurrentServerProvider
) : ViewModel() {

    private val _uiState = MutableStateFlow<ChannelListUiState>(ChannelListUiState.Loading)

    /**
     * Observable UI state for the channel list fragment.
     *
     * Starts as [ChannelListUiState.Loading] and transitions to
     * [ChannelListUiState.Success], [ChannelListUiState.Empty], or
     * [ChannelListUiState.Error] after [loadChannels] completes.
     */
    val uiState: StateFlow<ChannelListUiState> = _uiState.asStateFlow()

    init {
        // Reactively reset and reload channels when the active server changes.
        // The first emission is skipped because [loadChannels] handles the
        // initial server selection — we only want to react to *subsequent* swaps.
        viewModelScope.launch {
            currentServerProvider.activeServerFlow
                .drop(1) // Skip initial emission (handled by loadChannels)
                .collect {
                    loadChannels()
                }
        }
    }

    /** Tuner ID used by the most recent [loadChannels] call; used to support [retryLoad]. */
    private var activeTunerId: Int = -1

    /** Incremented on each load so in-flight mutation results from an old scope are ignored. */
    private var loadGeneration: Long = 0L

    /**
     * Load the channel list for the specified tuner.
     *
     * Transitions the state to [ChannelListUiState.Loading] immediately,
     * then to [ChannelListUiState.Success] or [ChannelListUiState.Empty] on success,
     * or [ChannelListUiState.Error] if the load fails.
     *
     * Called when the fragment starts or when retrying after an error.
     *
     * @param tunerId ID of the tuner whose channels should be loaded.
     */
    fun loadChannels(tunerId: Int) {
        activeTunerId = tunerId
        requestLoad(tunerId)
    }

    /**
     * Load channels by auto-detecting the first available tuner.
     *
     * Uses the use case's tuner discovery, which falls back to the newest
     * cached snapshot when the server is unreachable. Used when the fragment
     * was opened without a specific tuner ID (e.g., from the server list
     * rather than a tuner-specific entry point).
     */
    fun loadChannels() {
        activeTunerId = -1
        requestLoad(null)
    }

    private fun requestLoad(tunerId: Int?) {
        val generation = ++loadGeneration
        _uiState.value = ChannelListUiState.Loading

        viewModelScope.launch {
            val server = currentServerProvider.getActiveServer()
            if (server == null) {
                _uiState.value = ChannelListUiState.Error(
                    message = "No server selected. Please select a server first."
                )
                return@launch
            }

            val result = getChannelsUseCase.loadChannels(server, tunerId)
            if (generation != loadGeneration) return@launch

            when (result) {
                is ChannelsResult.Success -> {
                    applyLoadSuccess(result, tunerId)
                    if (!result.isOffline && result.channels.isNotEmpty()) {
                        loadGuideDeferred(server, generation)
                    }
                }
                is ChannelsResult.Error -> _uiState.value = ChannelListUiState.Error(
                    message = result.message.ifBlank { "Failed to load channels" }
                )
            }
        }
    }

    /**
     * Loads the now/next guide after the channel list has rendered and merges
     * it into the Success state (SPEC-019 FR-001). Any failure leaves the
     * list exactly as shown, with no guide lines (FR-008).
     */
    private fun loadGuideDeferred(server: Server, generation: Long) {
        viewModelScope.launch {
            try {
                val guide = getChannelsUseCase.loadNowNextGuide(server)
                if (generation != loadGeneration) return@launch
                val current = _uiState.value as? ChannelListUiState.Success ?: return@launch
                if (current.guide == guide) return@launch
                _uiState.value = current.copy(guide = guide)
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (_: Exception) {
                // Guide data is decorative: keep the plain channel list.
            }
        }
    }

    private fun applyLoadSuccess(result: ChannelsResult.Success, requestedTunerId: Int?) {
        val scopedChannels = if (requestedTunerId != null) {
            result.channels.filter { it.channel.tunerId == requestedTunerId }
        } else {
            result.channels
        }
        activeTunerId = requestedTunerId
            ?: scopedChannels.firstOrNull()?.channel?.tunerId
            ?: activeTunerId
        val sortedChannels = sortChannels(scopedChannels)

        _uiState.value = if (sortedChannels.isEmpty()) {
            ChannelListUiState.Empty
        } else {
            ChannelListUiState.Success(
                channels = sortedChannels,
                tunerName = result.tunerName,
                isOffline = result.isOffline
            )
        }
    }

    /**
     * Retries the last load using its tuner, or auto-detects again if none was resolved.
     * No-ops if [loadChannels] has never been called.
     */
    fun retryLoad() {
        if (loadGeneration == 0L) return
        if (activeTunerId > 0) {
            loadChannels(activeTunerId)
        } else {
            loadChannels()
        }
    }

    /**
     * Update the current-tuner search query matched case-insensitively on number or name.
     * @param query Search text.
     */
    fun setSearchQuery(query: String) {
        val current = _uiState.value as? ChannelListUiState.Success ?: return
        _uiState.value = current.copy(searchQuery = query)
    }

    /** Toggle whether hidden channels are revealed at the bottom of the list. */
    fun toggleShowHidden() {
        val current = _uiState.value as? ChannelListUiState.Success ?: return
        _uiState.value = current.copy(showHidden = !current.showHidden)
    }

    /**
     * Optimistically toggle a channel's favorite state and persist it to the server.
     *
     * Favoriting clears hidden; unfavoriting preserves hidden. The list is
     * re-sorted immediately and reverted if the server update fails.
     *
     * @param channelId ID of the channel whose favorite state to toggle.
     */
    fun toggleFavorite(channelId: Int) {
        mutateChannel(
            channelId = channelId,
            optimistic = { channel ->
                val newFavorite = !channel.isFavorite
                channel.copy(
                    isFavorite = newFavorite,
                    isHidden = if (newFavorite) false else channel.isHidden
                )
            },
            write = { server, channel ->
                getChannelsUseCase.setFavorite(server, channelId, !channel.isFavorite)
            }
        )
    }

    /**
     * Optimistically hide a channel (clears favorite) and persist it; reverts on failure.
     * @param channelId ID of the channel to hide.
     */
    fun hideChannel(channelId: Int) {
        mutateChannel(
            channelId = channelId,
            optimistic = { it.copy(isHidden = true, isFavorite = false) },
            write = { server, _ ->
                getChannelsUseCase.setHidden(server, channelId, true)
            }
        )
    }

    /**
     * Optimistically unhide a channel and persist it to the server.
     * @param channelId ID of the channel to reveal in the visible list.
     */
    fun unhideChannel(channelId: Int) {
        mutateChannel(
            channelId = channelId,
            optimistic = { it.copy(isHidden = false) },
            write = { server, _ ->
                getChannelsUseCase.setHidden(server, channelId, false)
            }
        )
    }

    private fun mutateChannel(
        channelId: Int,
        optimistic: (ChannelWithMetadata) -> ChannelWithMetadata,
        write: suspend (Server, ChannelWithMetadata) -> ChannelPreferenceUpdateResponse
    ) {
        val current = _uiState.value as? ChannelListUiState.Success ?: return
        if (current.isOffline) return
        val target = current.channels.firstOrNull { it.channel.id == channelId } ?: return
        val generation = loadGeneration

        _uiState.value = current.copy(
            channels = sortChannels(current.channels.map {
                if (it.channel.id == channelId) optimistic(target) else it
            })
        )

        viewModelScope.launch {
            val server = currentServerProvider.getActiveServer()
            if (server == null) {
                if (generation == loadGeneration) rollback(target)
                return@launch
            }
            try {
                val response = write(server, target)
                if (generation == loadGeneration) {
                    reconcile(server, response, target.channel.tunerId)
                }
            } catch (_: Exception) {
                if (generation == loadGeneration) rollback(target)
            }
        }
    }

    private suspend fun reconcile(
        server: Server,
        response: ChannelPreferenceUpdateResponse,
        tunerId: Int
    ) {
        val state = _uiState.value as? ChannelListUiState.Success ?: return
        val channels = sortChannels(state.channels.map {
            if (it.channel.id == response.channelId) {
                it.copy(isFavorite = response.isFavorite, isHidden = response.isHidden)
            } else {
                it
            }
        })
        _uiState.value = state.copy(channels = channels)
        channelCacheRepository.saveSnapshot(server, tunerId, state.tunerName, channels)
    }

    private fun rollback(original: ChannelWithMetadata) {
        val state = _uiState.value as? ChannelListUiState.Success ?: return
        _uiState.value = state.copy(
            channels = sortChannels(state.channels.map {
                if (it.channel.id == original.channel.id) original else it
            })
        )
    }

    private fun sortChannels(channels: List<ChannelWithMetadata>): List<ChannelWithMetadata> =
        channels.sortedWith(
            compareByDescending<ChannelWithMetadata> { it.isFavorite }
                .thenBy { it.channel.sortKey }
        )

    /**
     * Get the URL of the currently active server.
     *
     * Used when navigating to the player screen to provide the server URL
     * needed for stream URL generation.
     *
     * @return The active server's base URL, or `null` if no server is active.
     */
    fun getActiveServerUrl(): String? {
        return currentServerProvider.getActiveServerUrl()
    }
}
