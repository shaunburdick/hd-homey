# M3U Playlist Contract

## Playlist request

- **Method and path:** `GET /api/channels/playlist.m3u?token={playlistKey}`
- **Authentication:** A valid long-lived per-user playlist key in the existing `token` query parameter. No session cookie is required.
- **Success:** `200`, `Content-Type: audio/x-mpegurl; charset=utf-8`, `Cache-Control: no-store`.
- **Missing credential:** `401`.
- **Invalid credential:** `403`.

The response begins with `#EXTM3U`. For each channel in the unified list, it contains one `#EXTINF:-1,<guideNumber> - <guideName>` line followed by an absolute HD Homey proxy stream URL. Entries use the configured proxy host and base path and are ordered by guide number, then tuner ID and channel ID. The list includes active, non-deleted channels on active, non-deleted tuners; user-hidden presentation preferences do not remove a channel.

## Stream entry

Each entry requests the raw stream route:

`GET /tuners/{tunerId}/channel/{channelId}/stream?token={credential}`

The credential may be the long-lived per-user playlist key or the existing resource-bound 12-hour HMAC stream token. The key allows the same entry to start new playback until that key is rotated or its owner is inactive/deleted. Existing HMAC tokens retain their current expiry and resource binding.

## Recovery after `AUTH_SECRET` changes

Changing `AUTH_SECRET` intentionally revokes every stored playlist key: old playlist and stream-entry requests are rejected. If the owner’s key is missing or its encrypted value cannot be decrypted, their next visit to `/settings/playlist-key` provisions and displays a fresh key without surfacing a decryption error. An Admin may instead force-rotate the key, but cannot view it; the owner retrieves the replacement from their own settings page. Update every configured player with the replacement key before its next request.
