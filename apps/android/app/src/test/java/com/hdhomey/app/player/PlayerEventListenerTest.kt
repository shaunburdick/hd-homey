package com.hdhomey.app.player

import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackGroup
import androidx.media3.common.Tracks
import com.hdhomey.app.ui.player.PlayerUiState
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

// Robolectric is required because Tracks/TrackGroup/PlaybackException
// touch android.text.TextUtils and android.os.Bundle stubs.
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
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

    // ========== Unsupported video track (no decoder on device) ==========
    //
    // When the device has no decoder for the stream's video format (e.g.
    // MPEG-2 on phones), ExoPlayer silently drops the video track instead of
    // raising ERROR_CODE_DECODER_INIT_FAILED: playback goes READY with audio
    // only and a black screen. The listener must still invoke the fallback
    // callback so the ViewModel can switch to the transcoded HLS stream, or
    // surface an error when no fallback callback is wired.

    private fun tracksWithVideo(videoSupport: Int, videoSelected: Boolean): Tracks {
        val videoFormat = Format.Builder()
            .setId("vid")
            .setSampleMimeType("video/mpeg2")
            .build()
        val audioFormat = Format.Builder()
            .setId("aud")
            .setSampleMimeType("audio/mp4a-latm")
            .build()
        return Tracks(
            listOf(
                Tracks.Group(
                    TrackGroup(videoFormat),
                    false,
                    intArrayOf(videoSupport),
                    booleanArrayOf(videoSelected)
                ),
                Tracks.Group(
                    TrackGroup(audioFormat),
                    false,
                    intArrayOf(C.FORMAT_HANDLED),
                    booleanArrayOf(true)
                )
            )
        )
    }

    @Test
    fun unsupportedVideoTrackInvokesFallbackCallback() {
        val state = MutableStateFlow<PlayerUiState>(PlayerUiState.Loading)
        var fallbackCount = 0
        val listener = PlayerEventListener(
            state,
            onDecoderInitFailed = { fallbackCount++ }
        )

        listener.onTracksChanged(
            tracksWithVideo(C.FORMAT_UNSUPPORTED_TYPE, videoSelected = false)
        )

        assertEquals(1, fallbackCount)
    }

    @Test
    fun unsupportedVideoTrackWithoutCallbackSurfacesError() {
        val state = MutableStateFlow<PlayerUiState>(PlayerUiState.Loading)
        val listener = PlayerEventListener(state)

        listener.onTracksChanged(
            tracksWithVideo(C.FORMAT_UNSUPPORTED_TYPE, videoSelected = false)
        )

        assertTrue(state.value is PlayerUiState.Error)
    }

    @Test
    fun supportedVideoTrackDoesNotInvokeFallback() {
        val state = MutableStateFlow<PlayerUiState>(PlayerUiState.Loading)
        var fallbackCount = 0
        val listener = PlayerEventListener(
            state,
            onDecoderInitFailed = { fallbackCount++ }
        )

        listener.onTracksChanged(
            tracksWithVideo(C.FORMAT_HANDLED, videoSelected = true)
        )

        assertEquals(0, fallbackCount)
        assertEquals(PlayerUiState.Loading, state.value)
    }

    @Test
    fun audioOnlyTracksDoNotInvokeFallback() {
        val state = MutableStateFlow<PlayerUiState>(PlayerUiState.Loading)
        var fallbackCount = 0
        val listener = PlayerEventListener(
            state,
            onDecoderInitFailed = { fallbackCount++ }
        )

        listener.onTracksChanged(Tracks.EMPTY)

        assertEquals(0, fallbackCount)
        assertEquals(PlayerUiState.Loading, state.value)
    }

    // ========== Decoder errors beyond init failure ==========

    @Test
    fun decoderQueryFailedErrorInvokesFallbackCallback() {
        val state = MutableStateFlow<PlayerUiState>(PlayerUiState.Loading)
        var fallbackCount = 0
        val listener = PlayerEventListener(
            state,
            onDecoderInitFailed = { fallbackCount++ }
        )

        listener.onPlayerError(
            PlaybackException(
                "Unable to query decoder",
                null,
                PlaybackException.ERROR_CODE_DECODER_QUERY_FAILED
            )
        )

        assertEquals(1, fallbackCount)
    }

    @Test
    fun decodingFormatUnsupportedErrorInvokesFallbackCallback() {
        val state = MutableStateFlow<PlayerUiState>(PlayerUiState.Loading)
        var fallbackCount = 0
        val listener = PlayerEventListener(
            state,
            onDecoderInitFailed = { fallbackCount++ }
        )

        listener.onPlayerError(
            PlaybackException(
                "Format unsupported",
                null,
                PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED
            )
        )

        assertEquals(1, fallbackCount)
    }

    @Test
    fun decoderQueryFailedWithoutCallbackSurfacesError() {
        val state = MutableStateFlow<PlayerUiState>(PlayerUiState.Loading)
        val listener = PlayerEventListener(state)

        listener.onPlayerError(
            PlaybackException(
                "Unable to query decoder",
                null,
                PlaybackException.ERROR_CODE_DECODER_QUERY_FAILED
            )
        )

        assertTrue(state.value is PlayerUiState.Error)
    }
}
