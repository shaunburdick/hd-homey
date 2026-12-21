# Data Model: Android Phase 3 — Hidden Channels, Search, Offline Cache

**Feature**: `013-android-app` Phase 3  
**Spec**: [`.specify/features/013-android-app.md`](../../.specify/features/013-android-app.md)  
**Related**: [`.specify/features/012-channel-favorites.md`](../../.specify/features/012-channel-favorites.md) (channel-preferences contract)

This file covers the entities changed by this cut. Existing channel, tuner, server, and
preference-table models are unchanged.

---

## 1. Channel-preferences API write request (changed)

Owned by SPEC-012 (`POST /api/preferences/channels`). The existing favorite-only request remains
valid; the request gains optional hidden state.

| Field | Type | Rules |
|---|---|---|
| `channelId` | integer | required, positive, existing active channel |
| `isFavorite` | boolean | optional |
| `isHidden` | boolean | optional |

Validation:

- At least one of `isFavorite` or `isHidden` must be present, otherwise `400`.
- `isFavorite: true` with `isHidden: true` is rejected with `400` (SPEC-012 FR-003).
- An authenticated session is required (`401`); unknown/deleted channel is `404`.

Transition rules (applied by the route using the stored preference, if any):

| Input | Resulting preference |
|---|---|
| `isFavorite: true` only | `favorite=true, hidden=false` (auto-unhide, FR-002b) |
| `isFavorite: false` only | `favorite=false`, existing hidden unchanged |
| `isHidden: true` only | `hidden=true, favorite=false` (auto-unfavorite, FR-002a) |
| `isHidden: false` only | `hidden=false`, existing favorite unchanged |
| Both supplied (not both `true`) | Set both to the supplied values |

Response shape is unchanged:

```json
{ "success": true, "channelId": 12, "isFavorite": false, "isHidden": true }
```

Android client request DTOs mirror the two supported single-flag writes:

- `ChannelPreferenceUpdateRequest(channelId, isFavorite)` — unchanged existing favorite write.
- `ChannelHiddenUpdateRequest(channelId, isHidden)` — new hidden write to the same endpoint.

---

## 2. CachedChannelSnapshot (new, persisted)

Persisted locally on the Android device so the channel list can render when the server is
unreachable. It is a read-only offline copy of the last successfully loaded tuner list **merged
with the signed-in user's preference snapshot**.

### Scope

- **Server**: `serverId` (the configured server's UUID; avoids cross-server reuse).
- **Signed-in user**: `username` from the authenticated `Server` record. Writes/reads are skipped
  when `username` is null (unauthenticated server).
- **Tuner**: `tunerId`.

Preference state is stored inside the same snapshot so offline rendering shows the same
favorite/hidden marks that were last loaded, without a separate live preference fetch.

### Persisted shape

Storage: a dedicated Preferences DataStore file (`hd_homey_channel_cache`). One preference entry
per `(serverId, username)` scope; the entry key is derived deterministically from those two values
and the JSON value repeats `serverId` and `username` for validation.

```text
ChannelCacheScope
├── schemaVersion: Int = 1
├── serverId: String
├── username: String
└── snapshots: Map<tunerId: Int, CachedChannelList>

CachedChannelList
├── tunerId: Int
├── tunerName: String
├── savedAtEpochMs: Long
└── channels: List<CachedChannel>
    ├── id: Int
    ├── tunerId: Int
    ├── number: String
    ├── name: String
    ├── isHd: Boolean
    ├── isFavorite: Boolean
    └── isHidden: Boolean
```

### Lifecycle

- **Created/updated** after a successful online load of a tuner (channels fetched and preferences
  fetched) for the active server and signed-in user.
- **Updated** after a successful favorite/hide/unhide write so the offline snapshot reflects the
  latest accepted preference state.
- **Read** only when a network load fails as unreachable. Auto-detect (no tuner specified) uses the
  snapshot with the greatest `savedAtEpochMs` for the scope; an explicit tuner load uses that
  tuner's snapshot.
- **Not read** for another server, another username, or an unauthenticated server.
- **Deleted**: all entries on Sign out (`prefs.clear()`). A server switch reads only the new
  server's scope; an uncached scope returns no snapshot.
- **Retention**: one snapshot per tuner per scope, overwritten on each successful load/mutation; no
  TTL (offline may last arbitrarily long). Storage is bounded by configured servers × signed-in
  users × tuners, each holding one channel list.

### Domain mapping

A read snapshot maps back to `ChannelWithMetadata` (`Channel(id, tunerId, number, name, isHd)`,
`isFavorite`, `isHidden`) plus `tunerName`, so the ViewModel and UI consume cached and online lists
through the same state type. Cached state carries `isOffline = true`, which makes preference
mutations read-only and shows the offline notice.

---

## 3. ChannelListUiState.Success (changed, not persisted)

Adds fields needed to render the new behaviours without changing the persisted preference model:

| Field | Type | Purpose |
|---|---|---|
| `channels` | `List<ChannelWithMetadata>` | all channels loaded for the shown tuner (visible + hidden) |
| `tunerName` | `String` | existing toolbar label |
| `isOffline` | `Boolean` | offline notice + read-only favorites/hide |
| `searchQuery` | `String` | current-tuner search text |
| `showHidden` | `Boolean` | whether the hidden section is revealed |

Displayed list derivation: filter by `searchQuery` (case-insensitive contains on channel number or
name), exclude hidden unless `showHidden`, order visible channels favorites-first then numeric
channel number, and append hidden channels ordered by channel number when revealed.
