package com.hdhomey.app.player

import androidx.media3.common.Player
import com.hdhomey.app.ui.player.PlayerUiState
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.Assert.assertEquals
import org.junit.Test

class PlayerEventListenerTest {

    @Test
    fun readyDuringActivePlaybackStartsPlaying() {
        val state = MutableStateFlow<PlayerUiState>(PlayerUiState.Loading)
        val listener = PlayerEventListener(state)

        listener.onPlaybackStateChanged(Player.STATE_BUFFERING)
        listener.onPlaybackStateChanged(Player.STATE_READY)

        assertEquals(PlayerUiState.Playing(isPlaying = true), state.value)
    }

    @Test
    fun readyAfterPauseDoesNotResumePlayback() {
        val state = MutableStateFlow<PlayerUiState>(PlayerUiState.Loading)
        val listener = PlayerEventListener(state)

        listener.onPlaybackStateChanged(Player.STATE_BUFFERING)
        state.value = PlayerUiState.Playing(isPlaying = false)
        listener.onPlaybackStateChanged(Player.STATE_READY)

        assertEquals(PlayerUiState.Playing(isPlaying = false), state.value)
    }
}
