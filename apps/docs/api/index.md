# API Reference

HD Homey exposes JSON endpoints for its web interface, the Android app, and external players. Everything documented here exists in `apps/web/src/app/api/` — if a route is not listed, it is not implemented.

::: warning HDHomeRun emulation is not implemented
HD Homey does not serve `/discover.json`, `/lineup.json`, `/lineup_status.json`, or `/device.xml`, so it cannot be added to Plex or Jellyfin as a tuner device. Track that work in [issue #40](https://github.com/shaunburdick/hd-homey/issues/40).
:::

## Authentication

Four schemes are in use:

| Scheme | Applies to | How it travels |
|--------|-----------|----------------|
| Session cookie | Every route except the public and token routes | Better-Auth session cookie, set by signing in at `/users/signin` |
| Playlist key | M3U playlist and raw channel streams | Long-lived per-user key in `?token=`; each playlist entry repeats the key |
| Stream token | Raw channel streams, HLS playlists and segments | `?token=` query parameter, HMAC-SHA256, bound to one tuner and channel |
| None | `/api/health`, `/api/auth/*`, `/pair` | — |

Stream tokens are generated with `POST /api/stream-token` while holding a session. They expire after `HD_HOMEY_STREAM_TOKEN_EXPIRY` seconds (default 12 hours) and are only valid for the tuner and channel they were issued for. Raw channel streams accept either that token or the owner's playlist key in the same `token` query parameter. HLS playlists and segments continue to require a stream token.

Each user can view and rotate their playlist key from the Playlist Key section of their profile page. Admins can force-rotate another user's key from user management but cannot view it. Changing `AUTH_SECRET` intentionally revokes all playlist keys. The owner's next visit to their profile page automatically provisions and displays a replacement without a decryption error; an Admin can also force-rotate it. The owner must update every configured player with the replacement key.

## Endpoints

### System

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| `GET` | `/api/health` | None | Liveness and build metadata |

`GET /api/health` returns:

```json
{
  "status": "ok",
  "timestamp": "2026-06-20T13:00:00.000Z",
  "version": "<server-version>",
  "commit": "b8590cf",
  "branch": "main",
  "buildDate": "2026-06-20T12:55:53.650Z",
  "environment": "production"
}
```

`commit` may carry a `-dirty` suffix in development. `branch` is `null` on a detached HEAD.

### Tuners and channels

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| `GET` | `/api/tuners` | Session | All active tuners |
| `GET` | `/api/tuners/{id}` | Session | One tuner: `id`, `name`, `is_active` |
| `POST` | `/api/tuners/{id}` | Admin | Update a tuner from form data |
| `GET` | `/api/tuners/{id}/channels` | Session | Stored channels for a tuner |
| `GET` | `/api/tuners/{id}/poll` | Session | Re-read the device lineup and store changes |
| `GET` | `/api/preferences/channels?tunerId={id}` | Session | The signed-in user's favourites and hidden channels |
| `POST` | `/api/preferences/channels` | Session | Set a channel preference: `{ channelId, isFavorite?, isHidden? }` (at least one flag; both true is rejected) |

Responses wrap their payload in `data`:

```json
{
  "data": [
    {
      "id": 1,
      "name": "Garage",
      "path": "192.168.1.50",
      "is_active": true
    }
  ]
}
```

`/api/tuners/{id}/poll` talks to the device, so it takes as long as the tuner's lineup request and is rate-limited only by the client.

### Streaming

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| `GET` | `/api/channels/playlist.m3u?token={playlistKey}` | Playlist key | M3U playlist for all active channels |
| `POST` | `/api/stream-token` | Session | Mint a stream token |
| `GET` | `/tuners/{id}/channel/{channelId}/stream?token={credential}` | Playlist key or stream token | Raw MPEG-TS passthrough |
| `GET` | `/api/transcode/{tunerId}/{channelId}/playlist.m3u8?token={token}` | Stream token | HLS playlist |
| `GET` | `/api/transcode/{tunerId}/{channelId}/{segment}?token={token}` | Stream token | HLS segment |

Add this playlist URL to a compatible player's network-playlist or M3U source:

```bash
curl "http://localhost:3000/api/channels/playlist.m3u?token=$PLAYLIST_KEY"
```

The response starts with `#EXTM3U`. Each station has an `#EXTINF` line with its guide number and name, followed by an absolute HD Homey proxy stream URL. The playlist includes active, non-deleted channels on active, non-deleted tuners, including channels hidden only in channel preferences. Entries are ordered numerically by guide number, then by tuner and channel ID. The response is `audio/x-mpegurl; charset=utf-8` and is not cached.

Mint a token:

```bash
curl -X POST http://localhost:3000/api/stream-token \
  -H "Content-Type: application/json" \
  -b cookies.txt \
  -d '{"tunerId": 1, "channelId": 5}'
```

```json
{ "token": "MToxOjE3...", "expiresAt": 1750428800, "tunerId": 1, "channelId": 5 }
```

Then use it in the URL:

```bash
# Raw MPEG-TS — works in VLC and other players that accept a transport stream
curl -o channel.ts "http://localhost:3000/tuners/1/channel/5/stream?token=$TOKEN"

# HLS — what the in-browser player uses
curl "http://localhost:3000/api/transcode/1/5/playlist.m3u8?token=$TOKEN"
```

Transcoding must be enabled in settings for the HLS routes to work; when it is off, the playlist route returns `503 Transcoding not enabled` and `/tuners/{id}/channel/{channelId}/watch` tells the user playback is unavailable. Segment and playlist responses also accept `Access-Control-Allow-Origin: *`, which is what lets a player on another origin fetch them.

### Transcoding sessions

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| `GET` | `/api/transcode/status` | Admin | Active sessions and viewer counts |
| `DELETE` | `/api/transcode/status?sessionId={id}` | Admin | Stop one session |

### Signal and tuning

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| `GET` | `/api/signal/{tunerId}/stream` | Session | Server-Sent Events stream of signal readings |
| `POST` | `/api/signal/{tunerId}/tune` | Admin | Tune a physical slot to a channel |
| `POST` | `/api/signal/{tunerId}/clear` | Admin | Release a physical slot |

Tune and clear take a channel guide number and the physical slot resource in the JSON body. `force` is different: it is a **query parameter**, not a body field:

```bash
# Body: { "guideNumber": "5.1", "resource": "tuner0" }
# Add ?force=true to interrupt active viewers instead of receiving 409:
curl -X POST "http://localhost:3000/api/signal/1/tune?force=true" \
  -H "Content-Type: application/json" \
  -b cookies.txt \
  -d '{"guideNumber": "5.1", "resource": "tuner0"}'
```

A `409` means viewers are streaming from that tuner; add `?force=true` to interrupt them. A `502` means the device did not answer the native control protocol on port 65001. Tuning and clearing are admin-only.

### Device pairing

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| `POST` | `/api/auth/device/code` | None | Start pairing; returns a six-character code |
| `GET` | `/api/auth/device/validate?code={code}` | None | Liveness check: is the code still pending? |
| `POST` | `/api/auth/device/authorize` | Session | Approve a code |
| `GET` | `/api/auth/device/poll?code={code}` | None | Collect the outcome; on approval, returns a signed session token |

Token exchange is implemented: after approval, the device polls `GET /api/auth/device/poll?code={code}`. While pending it returns `{ "status": "pending" }` (also `denied`/`expired`). Once authorized it returns `{ "status": "authorized", "token": "<signed session token>", "expiresAt": <epoch milliseconds>, "user": { "username": ..., "role": ... } }`.

::: warning Polling mints a session each time
Every authorized poll creates a **new** session and does not consume the code, so polling twice creates two sessions. Stop polling as soon as you receive `authorized`, and treat the token as a credential. Note `validate` returning `409` is **not** the token path — the device must poll `/poll` to receive the token. See [Device Pairing API](/api/device-pairing).
:::

See [Device Pairing API](/api/device-pairing) for the full flow.

## Error format

Handlers return one of two shapes. Newer routes use the structured form:

```json
{ "error": "Not Found", "message": "Tuner 7 not found" }
```

Older ones return a bare string body with the status code, for example `Unauthorized`. Check the status code first and treat the body as a hint.

## Rate limiting and CORS

HD Homey implements no HTTP rate limiting — if you expose it to the internet, rate-limit at the reverse proxy. One exception: the signal SSE stream caps connections at 5 per user and 50 total, returning `429` beyond that.

CORS is wide open only on raw stream and HLS routes; the playlist endpoint is intended to be imported by external media players, not fetched as a cross-origin browser API. Its embedded key authorizes each raw stream entry without cookies.

## Versioning

Routes are unversioned. Breaking changes are called out in [CHANGELOG.md](https://github.com/shaunburdick/hd-homey/blob/main/apps/web/CHANGELOG.md) and, where they affect the Android app, accompany an app release.
