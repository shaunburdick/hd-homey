package com.hdhomey.app.player

import androidx.media3.common.C
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.Tracks
import com.hdhomey.app.ui.player.PlayerUiState
import kotlinx.coroutines.flow.MutableStateFlow

/**
 * ExoPlayer [Player.Listener] that translates playback events into
 * [PlayerUiState] transitions for the ViewModel to expose.
 *
 * This listener handles:
 * - [onPlaybackStateChanged]: Loading → Buffering → Playing state flow
 * - [onPlayerError]: Error state with diagnostics, or decoder-failure fallback
 * - [onIsPlayingChanged]: Play/pause toggle state
 *
 * @param uiState The ViewModel's mutable state flow to update
 * @param onDecoderInitFailed Optional callback invoked when the device cannot decode
 *   the stream format: decoder init/query failure, a format ExoPlayer reports as
 *   unsupported or exceeding device capabilities, or a video track ExoPlayer drops
 *   as unsupported (e.g., no hardware MPEG-2 decoder on phones — playback then
 *   continues audio-only over a black surface with no error). The ViewModel uses
 *   this hook to transparently fall back to HLS transcoding instead of showing an
 *   error to the user. When `null`, decoder failures surface as [PlayerUiState.Error].
 * @param onPlaybackEnded Optional callback invoked when playback reaches the end without
 *   becoming ready (for example, when all tracks are unsupported on this device). Allows the
 *   ViewModel to fall back to HLS when no decoder is available.
 */
class PlayerEventListener(
    private val uiState: MutableStateFlow<PlayerUiState>,
    private val onDecoderInitFailed: (() -> Unit)? = null,
    private val onPlaybackEnded: (() -> Unit)? = null
) : Player.Listener {

    override fun onPlaybackStateChanged(playbackState: Int) {
        when (playbackState) {
            Player.STATE_BUFFERING -> {
                uiState.value = PlayerUiState.Buffering
            }
            Player.STATE_READY -> {
                val current = uiState.value
                val isPlaying = (current as? PlayerUiState.Playing)?.isPlaying ?: true
                uiState.value = PlayerUiState.Playing(isPlaying = isPlaying)
            }
            Player.STATE_ENDED -> {
                onPlaybackEnded?.invoke()
            }
            Player.STATE_IDLE -> {
                // Initial state or after stop — ViewModel handles this.
            }
        }
    }

    override fun onTracksChanged(tracks: Tracks) {
        // ExoPlayer silently drops a video track the device cannot decode (no
        // decoder-init error, no STATE_ENDED) and plays audio over a black
        // surface, so an unsupported video track must be detected here.
        if (!tracks.containsType(C.TRACK_TYPE_VIDEO)) return
        if (tracks.isTypeSupported(C.TRACK_TYPE_VIDEO)) return
        val callback = onDecoderInitFailed
        if (callback != null) {
            callback()
        } else {
            uiState.value = PlayerUiState.Error(
                message = "Video format is not supported on this device",
                isRetryable = true
            )
        }
    }

    override fun onPlayerError(error: PlaybackException) {
        if (error.errorCode in DECODER_UNSUPPORTED_ERROR_CODES) {
            // Device cannot decode this stream format (e.g., MPEG-2).
            // Invoke the fallback callback so the ViewModel can switch to HLS rather than
            // surfacing an opaque error to the user. If no callback was provided, fall
            // through to the standard error path.
            val callback = onDecoderInitFailed
            if (callback != null) {
                callback()
            } else {
                uiState.value = PlayerUiState.Error(
                    message = error.localizedMessage ?: "Playback error: ${error.errorCodeName}",
                    isRetryable = true
                )
            }
        } else {
            uiState.value = PlayerUiState.Error(
                message = error.localizedMessage ?: "Playback error: ${error.errorCodeName}",
                isRetryable = true
            )
        }
    }

    override fun onIsPlayingChanged(isPlaying: Boolean) {
        val current = uiState.value
        if (current is PlayerUiState.Playing) {
            uiState.value = current.copy(isPlaying = isPlaying)
        }
    }

    private companion object {
        /** Decoder errors that mean "this device cannot decode this format". */
        val DECODER_UNSUPPORTED_ERROR_CODES = setOf(
            PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
            PlaybackException.ERROR_CODE_DECODER_QUERY_FAILED,
            PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES,
            PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED
        )
    }
}
