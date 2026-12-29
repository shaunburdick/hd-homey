# Video Transcoding

HD Homey automatically transcodes MPEG-2 streams from HDHomeRun devices into browser-compatible H.264/HLS format for universal playback.

## Overview

Most browsers cannot play MPEG-2 video natively. HD Homey solves this by:
- Detecting video format automatically
- Transcoding MPEG-2 to H.264 when needed
- Using HLS (HTTP Live Streaming) for delivery
- Sharing transcoding sessions between multiple viewers

## How It Works

### Browser Playback Always Uses the HLS Pipeline (When Enabled)

When you watch a channel in the browser and transcoding is enabled in settings, playback always goes through the FFmpeg → HLS pipeline — there is no raw-proxy bypass in the browser path. Codec efficiency happens **inside** the FFmpeg arguments:

- H.264 video is stream-copied (`-c:v copy`) instead of re-encoded
- AAC audio is stream-copied (`-c:a copy`)
- MPEG-2 and other incompatible codecs are transcoded to H.264/AAC

Raw MPEG-TS passthrough exists only on the direct stream URL (`/tuners/{id}/channel/{channelId}/stream`), which is what external players use. Whether transcoding runs at all depends on the settings toggle — it auto-enables at startup when FFmpeg is detected, and can be changed in **Settings → Transcoding**.

### Transcoding Process

```
HDHomeRun (MPEG-2) → FFmpeg (copy or transcode per codec) → HLS (H.264/AAC) → Browser
```

**Technical Details** (defaults — the medium preset):
- Video: H.264 at 2000 kbps (low preset 1000 kbps, high preset 4000 kbps; or custom)
- Audio: AAC at 128 kbps (low 96, high 192)
- Format: HLS with 2-second segments, 20-segment playlists by default
- GOP (keyframe interval): `framerate × segmentDuration` frames (default 30 fps × 2 s = 60)
- Latency: HLS typically trails live by a few seconds; exact delay depends on network and load

## Shared Sessions

Multiple viewers watching the same channel share a single transcoding process.

**Benefits**:
- Reduced CPU usage
- Efficient resource utilization
- Supports more concurrent viewers

**How It Works**:
- First viewer starts transcoding
- Additional viewers join existing session
- Sessions are reaped when viewers have been inactive for 30 seconds (checked by a periodic cleanup sweep)

::: tip Resource Efficiency
3 people watching the same channel use the CPU of 1 transcoding session, not 3!
:::

## Browser Compatibility

### Supported Browsers

Use a modern browser with HTML5 video and HLS support — HLS.js where needed, native HLS on Safari. A specific browser-version matrix is not published.

### Technology Used

- **HTML5 Video Player**: Standard browser video element
- **HLS.js**: JavaScript library for HLS playback
- **Native HLS**: Safari/iOS use built-in HLS support

## Performance

### Resource Usage

Transcoding cost depends on resolution, bitrate, codec copy-vs-encode, and how your CPU handles FFmpeg — no fixed CPU/memory figures are published here. Plan around these facts instead:

- Viewers of the **same** channel share one session, so cost scales with distinct channels watched, not viewers
- Stream-copied H.264/AAC sources cost far less CPU than full MPEG-2 transcodes
- Segments are temporary files, cleaned up automatically when the session ends

### Sizing Guidance

Start with a modern multi-core CPU and a few GB of RAM for a household deployment, watch actual load (`docker stats` or your host tooling) with your real channel mix, and scale from there. Hardware-acceleration encoder values exist in the settings model, but there is currently **no UI toggle** to select them (the setting is a hidden input), so assume software encoding (`libx264`, `superfast`) when sizing.

## Temporary Files

### Storage Location

Transcoded segments stored temporarily:
- Default: `./data/transcoding` relative to the working directory (independent of `HD_HOMEY_DB_PATH`); the shipped compose file sets `/tmp/transcoding` on tmpfs
- Configurable via `HD_HOMEY_TRANSCODE_DIR`
- Recommended: tmpfs (RAM disk) for best performance

### Automatic Cleanup

Files are automatically removed:
- When the transcoding session ends
- After the inactivity sweep reaps a session with no recent viewers
- No manual cleanup needed

## Troubleshooting

### Video Won't Play

**Check**:
1. FFmpeg is installed (`docker exec hd-homey ffmpeg -version`)
2. Transcoding directory is writable
3. Sufficient CPU resources available
4. Browser console for errors (F12 → Console)

**Solutions**:
- Refresh the page
- Check HD Homey logs for transcoding errors
- Verify HDHomeRun stream is accessible

### Audio Issues

**Symptoms**: Choppy, missing, or distorted audio

**Solutions**:
- Check the HD Homey log for transcoding errors while the stream plays
- Check source stream has audio
- Verify browser audio settings

### High CPU Usage

**Causes**:
- Multiple concurrent streams
- Insufficient CPU resources
- Software encoding (no hardware acceleration)

**Solutions**:
- Reduce the number of distinct channels transcoding at once (viewers of the same channel share one session)
- Lower the preset/bitrate in **Settings → Transcoding** (presets and custom bitrates are real settings today)
- Upgrade server CPU

### Playback Stops After Time

**Possible Causes**:
- Network interruption to HDHomeRun
- Transcoding process crashed
- Stream token expired

**Solutions**:
- Refresh the page to restart
- Check HDHomeRun device connectivity
- Review HD Homey logs for errors

## Configuration

### Environment Variables

```bash
# Transcoding output directory (optional - defaults to ./data/transcoding
# relative to the working directory; shipped compose.yml uses /tmp/transcoding)
HD_HOMEY_TRANSCODE_DIR=/tmp/transcoding

# FFmpeg binary path (optional - default: ffmpeg resolved via PATH)
# FFMPEG_PATH=/usr/bin/ffmpeg
```

::: warning FFMPEG_THREADS Has No Effect
The shipped compose file passes `FFMPEG_THREADS`, but the application does not read it — FFmpeg is started without a `-threads` argument. See [Environment Variables](/config/environment-variables#ffmpeg_threads).
:::

See [Environment Variables](/config/environment-variables) for details.

### Settings UI (already implemented)

Everything below already exists under **Settings → Transcoding** — there is no separate "future settings" list:

- **Quality presets**: Low / Medium / High, plus Custom bitrates and resolutions
- **Enable/disable toggle** for transcoding
- **Maximum concurrent sessions**
- **Segment duration and playlist size**
- Hardware-acceleration values (`qsv`/`nvenc`/`vaapi`/`videotoolbox`) exist in the settings model but have **no selector UI** today — the settings form carries a hidden input defaulting to `none`. Treat "hardware acceleration toggle" as not yet available in the UI.

## Technical Details

### FFmpeg Command

HD Homey uses FFmpeg with these key parameters:
- Preset: `superfast` (balances quality and CPU usage; no `zerolatency` tune, so B-frames and rate-control lookahead stay enabled)
- Profile: selected by the encoder for the output resolution/framerate (not forced)
- GOP size: `framerate × segmentDuration` frames (default 30 fps × 2 s = 60)

### HLS Configuration

- Segment duration: 2 seconds (default)
- Playlist size: 20 segments (default)
- Auto-delete old segments
- Program date time enabled

## Next Steps

- **[Channel Management](/features/channel-management)** - Accessing channels
- **[Environment Variables](/config/environment-variables)** - Transcoding configuration
- **[Troubleshooting](/troubleshooting/)** - General troubleshooting
