# Implementation Plan: Android Phase 3 — Account, Hidden Channels, Search, Offline Cache

**Feature**: `013-android-app` Phase 3  
**Branch**: `android-phase-3`  
**Date**: 2026-12-20  
**Spec**: [`.specify/features/013-android-app.md`](../../.specify/features/013-android-app.md) v1.6  
**Related spec**: [`.specify/features/012-channel-favorites.md`](../../.specify/features/012-channel-favorites.md) v1.2 (FR-015 channel-preferences API)  
**Status**: Merged in PR #51 as commit `24e63f9`; implementation complete (T001–T010). Execution history is in `orchestration.md`.

## Summary

Deliver the four approved Phase 3 capabilities on top of the existing Compose Android app and
Next.js backend:

1. An account screen opened from the channel list toolbar that shows the active server and signed-in
   user and signs out by clearing the active server's stored authentication (FR-009, AC-001).
2. Hide/reveal/unhide on the channel list, with hidden state persisted per user through an extended
   SPEC-012 channel-preferences API that applies the web app's favorite/hidden transition rules
   (FR-026, AC-002).
3. Search by channel number or name scoped to the tuner currently shown (FR-027, AC-003).
4. A read-only offline channel-list cache with an offline notice, scoped per server and signed-in
   user, cleared on Sign out, and never showing another server's or user's data (FR-047, AC-004).

Channel logos, offline writes/sync, cross-tuner search/grouping, program guide, PiP, token refresh,
recording/DVR, analytics, and release work stay out of scope.

## Technical Context

- **Android**: Kotlin 2.2.10, Compose Material3, Navigation Compose with type-safe routes, Hilt,
  Retrofit + kotlinx-serialization, DataStore Preferences, Robolectric/Compose tests, Gradle 9.x
  wrapper. No new Gradle dependencies are needed: DataStore Preferences and kotlinx-serialization
  are already used for app preferences and API DTOs.
- **Web**: Next.js 16 App Router route handlers, Drizzle ORM + SQLite, Zod validation, Vitest.
  `user_channel_preferences` already has `is_favorite` and `is_hidden` columns with a per-user
  unique constraint; no database migration is needed.
- **Existing Android pieces reused**:
  - `Server` holds per-server `jwt`, `expiresAt`, `username`, `userRole`
    (`data/model/Server.kt`); `ServerRepository.clearServerAuthentication` and
    `clearActiveServer` already exist.
  - `CurrentServerProvider` holds the active server; `HdHomeyApiServiceProvider` caches per-server
    Retrofit clients keyed by URL + JWT.
  - `ChannelListViewModel`, `ChannelListScreen`, `ChannelCard`, `GetChannelsUseCase`,
    `ChannelRepository`, `PreferencesRepository` implement the current single-tuner list.
  - `AppPreferences` demonstrates DataStore Preferences + kotlinx-serialization JSON storage.
  - The Phase 2 feature `018-android-test-harness` runs the real debug app on an emulator against a
    temporary local HD Homey server with a fake tuner, screenshots/UI dumps/logcat per step, and a
    PASS/FAIL result.
- **Verification commands**:
  - Web: `cd apps/web && npm test` (ESLint, `tsc --noEmit`, Vitest).
  - Android unit/Compose tests: `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest --no-daemon`.
  - Android build/lint: `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:assembleDebug :app:lintDebug --no-daemon`.
  - Emulator E2E: `apps/android/scripts/run-harness.sh` and
    `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:connectedDebugAndroidTest --no-daemon`.

## Constitution Check

- **Simplicity First**: no new persistence framework or dependency. Offline cache uses a second
  DataStore Preferences file with JSON, matching `AppPreferences`; the API change is additive to
  the existing route. No queue/sync complexity.
- **User Experience Excellence**: offline explains itself with a notice and read-only controls;
  search and hidden controls stay on the existing channel list; sign out returns to the existing
  server list / sign-in path.
- **Code Quality (non-negotiable)**: Kotlin/TypeScript stay strictly typed, no lint suppressions;
  new behaviour that would otherwise be unprotected gets focused unit/route/Compose tests.
- **Security by Default**: auth remains server-side; sign out clears the per-server credential and
  cached user data; cache reads require a signed-in `Server.username` and are isolated per server
  and user; no offline preference writes are attempted.
- **Data Integrity**: no database schema change; preferences still go through existing
  `upsertPreference` and its rules; cache snapshots are validated on read and silently skipped if
  corrupt/mismatched.
- **Development Workflow**: web and Android checks run before PR; harness verifies the real app/web
  flow end to end; 018 harness documentation stays accurate if the harness gains steps.

## Key Decisions

### 1. Channel-preferences API extension (SPEC-012 FR-015, FR-026, AC-002)

**Decision**: Extend `POST /api/preferences/channels` to accept optional `isFavorite` and/or
`isHidden` alongside the required `channelId`, keeping the existing response
`{ success, channelId, isFavorite, isHidden }` and the existing `GET` contract unchanged.

- Validation with Zod: `channelId` positive int; at least one of `isFavorite`/`isHidden` present;
  rejecting `isFavorite: true && isHidden: true` with `400` (SPEC-012 FR-003).
- State calculation uses the stored preference:
  - only `isFavorite: true` → `favorite=true, hidden=false` (auto-unhide);
  - only `isFavorite: false` → `favorite=false`, existing hidden preserved;
  - only `isHidden: true` → `hidden=true, favorite=false` (auto-unfavorite);
  - only `isHidden: false` → `hidden=false`, existing favorite preserved;
  - both provided and not both true → set both to the supplied values.
- Persist through the existing `upsertPreference` helper (no transaction; constitution
  anti-pattern avoided). Existing web Server Actions keep using `toggleFavorite`/`toggleHidden`.
- Existing Android favorite POST body remains valid; no migration and no web UI change.

**Alternatives rejected**: an `action: "favorite"|"unfavorite"|"hide"|"unhide"` field (breaks the
current Android request shape and duplicates state); a separate `/api/preferences/channels/hidden`
endpoint (splits one preference resource and contradicts SPEC-012's single channel-preferences
API). **Trade-off**: set-style partial updates are idempotent and safe to retry, unlike toggles;
callers must send the target boolean rather than "flip it".

### 2. Android preference write path and hidden transitions (FR-026, AC-002)

**Decision**: Keep the favorite request DTO unchanged and add a separate
`ChannelHiddenUpdateRequest(channelId, isHidden)` plus `setChannelHidden` on `HdHomeyApiService`.
Add `PreferencesRepository.setHidden(server, channelId, isHidden)` and have both write methods
return the server-confirmed `isFavorite`/`isHidden` response and invalidate cached preferences for
that server.

- ViewModel mutations are optimistic with rollback on failure, matching the existing favorite
  behaviour. Local transitions mirror the server: hide clears favorite; favorite clears hidden;
  unhide preserves favorite; unfavorite preserves hidden.
- On success, reconcile the row from the response flags and update the cached snapshot; on failure
  restore the pre-mutation state.

**Alternatives rejected**: nullable fields on the existing DTO (needs nullable serialization
configuration and risks sending explicit `null` values to Zod); server-only transitions without
local optimistic consistency (visible lag and sorting jumps).

### 3. Hidden channel presentation (FR-026, AC-002)

**Decision**: The default visible list excludes hidden channels. The channel list toolbar gets a
"Show hidden" toggle that reveals a "Hidden channels" section at the bottom of the list. Visible cards get a hide action; revealed hidden cards get an unhide action. Hidden
channels sort after visible channels by channel number; visible channels keep favorites-first then
numeric order.

- Reveal state is local UI state (default off), not persisted; the requirement does not ask to
  persist it on Android.
- Hidden channels cannot be favorites; transition rules are enforced locally and by the API.

**Alternatives rejected**: a second screen for hidden channels (extra navigation and loses the
single-list context); filtering at the server (`GET /api/preferences/channels` already returns
`isHidden` and Android's channel endpoint returns all channels).

### 4. Account screen and Sign out (FR-009, AC-001)

**Decision**: Add a type-safe `Account` route and an account icon in the channel list top app bar.
The screen shows the active server name and URL, and the signed-in username and role from the
active `Server` record (via `AccountViewModel` observing `CurrentServerProvider`).

Sign out performs, in order, then navigates to the server list as the root destination (clearing
the channel/player back stack):

1. `ServerRepository.clearServerAuthentication(serverId)` — clears JWT, expiry, username, role.
2. `ServerRepository.clearActiveServer()` and `CurrentServerProvider.invalidate()` — no stale
   authenticated server remains active in memory or on disk.
3. `TokenRepository.clearToken()` — clears the legacy global token store.
4. `ChannelCacheRepository.clearAll()` — clears cached channel lists and preference snapshots.
5. `PreferencesRepository.invalidateCache()` and `HdHomeyApiServiceProvider.invalidateAll()` —
   clears in-memory preference/client state for all servers.
6. Navigate with `popUpTo<ServerList> { inclusive = true }` so the server list reloads and shows
   the formerly signed-in server as unauthenticated; tapping it opens the existing device-code
   sign-in screen.

**Alternatives rejected**: navigating straight to the pairing screen (starts pairing without the
user choosing the server and behaves poorly with multiple servers); only popping back to the
existing server list (its ViewModel would still hold the old authenticated `Server` objects).
"Setup/sign-in" is therefore the server list for setup plus the existing pairing screen for
sign-in.

### 5. Current-tuner search (FR-027, AC-003)

**Decision**: Add a search field beneath the channel list top app bar, with its query stored in
`ChannelListViewModel` (`setSearchQuery`). Filtering runs over the loaded list for the current
tuner only, matching channel number or name with case-insensitive `contains`; blank query restores
the list. Hidden channels appear in search results only when "Show hidden" is enabled, consistent
with their visibility. Navigating to a different tuner/server creates or reloads the ViewModel
state for that tuner, so another tuner's channels can never enter the filtered list.

**Alternatives rejected**: a separate search screen/results route (unnecessary navigation);
search in the web backend (the client already has the current tuner's list and search must work
offline on the cached list too).

### 6. Offline cache storage, scope, and lifecycle (FR-047, AC-004)

**Decision**: Add a dedicated DataStore Preferences file (`hd_homey_channel_cache`) managed by
`ChannelCacheDataStore` and `ChannelCacheRepository`, using kotlinx-serialization JSON. See
[`data-model.md`](data-model.md) for the entity shape.

- Each scope is `(serverId, signedInUsername)`. One preference entry holds a JSON scope blob with
  a map of `tunerId → CachedChannelList(tunerName, savedAtEpochMs, channels with favorite/hidden
  flags)`. Cache is skipped when `Server.username` is null.
- Save after a successful online channel + preferences load, and rewrite after each successful
  favorite/hide/unhide write. Cache write failures are logged and never break the UI.
- Read only on a network "unreachable" failure: an explicit tuner load uses that tuner's snapshot;
  auto-detect (no tuner known, because tuner discovery failed) uses the newest snapshot for the
  scope.
- Sign out clears the entire cache store. Server switching reads the new server's scope; an
  uncached scope yields no snapshot and the normal error state, never the previous server's data.

**Alternatives rejected**: Room database (new dependency, schema/migration overhead for one small
snapshot per tuner); file-based JSON directory (manual file lifecycle/threading; DataStore is
already the app's persistence pattern); in-memory only (does not survive app restart/reload while
offline).

**Retention rule**: overwrite one snapshot per `(serverId, username, tunerId)` on each successful
load/mutation; no TTL; clear all on Sign out; a server switch only reads its own scope.

### 7. Offline load flow, unreachable detection, and read-only mode (FR-047, AC-004)

**Decision**: Fold the load/snapshot/fallback orchestration into the existing
`GetChannelsUseCase`, which `ChannelListViewModel` already uses, rather than keeping a second loader
or putting cache logic in the ViewModel.

1. Resolve the tuner: if a tuner id is given, look up its name (fallback `"Tuner N"`); otherwise
   fetch the tuner list and pick the first tuner. If that request fails as unreachable, fall back
   to the cached snapshot (the exact tuner when the tuner id is known, otherwise the newest snapshot
   for the scope); if none, surface the error.
2. Fetch channels first, then preferences. This avoids waiting on a failed preferences request
   before discovering the server is unreachable.
3. **Preferences success/failure signal**: `PreferencesRepository.getPreferences` currently swallows
   failures and returns `ChannelPreferences.EMPTY`, so a preferences-only failure is
   indistinguishable from a legitimate empty preference set. Add `PreferencesResult` (sealed
   `Success(preferences)` / `Failure(cause)`) and
   `PreferencesRepository.getPreferencesResult(server, tunerId): PreferencesResult`; keep
   `getPreferences` as a compatibility wrapper returning `EMPTY` on failure for existing callers.
   `GetChannelsUseCase` uses the result form: on `Success`, merge preferences and save the snapshot;
   on `Failure`, return the online channel list with `EMPTY` preferences and leave any existing
   cached snapshot unchanged.
4. On a channels + preferences success, sort and save the snapshot and emit
   `Success(isOffline=false)`. On an unreachable channels/tuners request, read the exact-tuner
   snapshot (or newest snapshot when tuner discovery failed) and emit `Success(..., isOffline=true)`;
   with no snapshot, emit the existing `Error` state.
5. **Unreachable** means network I/O failure (connection refused/timeout/DNS) or HTTP 5xx from the
   service. HTTP 401/403/404 remain ordinary errors and never fall back to cached data.

`GetChannelsUseCase.setFavorite` and new `setHidden` delegate to `PreferencesRepository` and return
the confirmed response; `ChannelListViewModel` calls the one injected `GetChannelsUseCase` for both
loads and mutations. `ChannelListUiState.Success` gains `isOffline`, `searchQuery`, and `showHidden`
(see data-model). While `isOffline` is true, the screen shows an offline banner and disables
favorite/hide/unhide controls; the ViewModel also refuses those mutations so no preference write is
sent. Search and show-hidden remain usable offline because they operate on the cached list only.
Refreshing while offline retries the network and falls back to the snapshot again; no offline write
queue exists.

**Alternatives rejected**: a separate `LoadChannelListUseCase` (duplicates the existing loader and
its tests, leaving two load paths to keep in step); catching failures in the UI layer (hard to test
and duplicates cache keys); falling back to cache on 401 (would mask an expired sign-in with stale
data); keeping preferences-first order (doubles the offline wait before the cache appears).

### 8. PreferencesRepository cache scoping (FR-047, AC-004)

**Decision**: Change the in-memory preference cache key from `serverUrl|tunerId` to include the
server identity and signed-in username (`serverId|username|tunerId`), and ensure Sign out clears
it. This keeps live preference reads from crossing users on the same server and aligns the
in-memory cache with the persisted snapshot scope.

**Alternative rejected**: keying only by URL (existing behaviour) is sufficient while one user is
signed in per server, but leaks stale marks across a sign-out/re-sign-in as another user in the
same process.

### 9. Verification approach

- **Web route tests** (`apps/web/src/app/api/preferences/channels/route.test.ts`): hidden writes,
  both transition rules, invalid both-true rejection, auth/not-found, and GET read-back of hidden.
- **Android unit tests**: `PreferencesRepository` DTO/result/cache tests; cache
  scope/persistence/clear tests; `GetChannelsUseCase` online/offline/preferences-failure tests;
  `ChannelListViewModel` search (current-tuner-only, including no cross-tuner rows), hidden,
  read-only/no-write, rollback, server-switch and uncached-scope tests; `AccountViewModel`
  sign-out clear tests. Sign-out clearing and cross-user/server-switch scope isolation are proven
  here (and in Compose tests), not by the harness.
- **Compose UI tests**: channel list search filter, hidden reveal/unhide, offline notice and
  disabled controls, account screen content and sign-out callback.
- **Harness** (`018`): keeps the single existing seeded server/tuner fixture. New driven steps cover
  hide/reveal/unhide with server preference read-back, search by number/name and clear, account
  screen display, and then (after stopping the local backend) an offline reload showing the notice
  and cached rows with disabled favorite/hide/unhide controls, followed by opening the account
  screen from the offline channel list and signing out back to the server list with the server
  shown as pending. The stopped backend's deleted temp DB and empty logs are never read; no
  server-side "no write" assertion or offline reload after sign-out/server switch is claimed by
  the harness. The existing artifact/PASS-FAIL contract stays unchanged.

## Project Structure

### Files to add (Android)

```text
apps/android/app/src/main/java/com/hdhomey/app/
├── storage/ChannelCacheDataStore.kt               # DataStore file + JSON scope entries
├── data/repository/ChannelCacheRepository.kt      # Scoped snapshot read/write/clear
├── data/exception/ServerUnreachableException.kt   # Retryable unreachable classification
├── ui/account/AccountScreen.kt                    # Server/user display + Sign out
└── ui/account/AccountViewModel.kt                 # Sign-out clearing + navigation event
```

Tests added under `apps/android/app/src/test/java/com/hdhomey/app/`:
`ChannelCacheRepositoryTest`, `AccountViewModelTest`, `AccountScreenTest`, plus additions to
existing `ChannelListViewModelTest`, `ChannelListScreenTest`, `PreferencesRepositoryTest`, and
`GetChannelsUseCaseTest`.

### Files to modify

```text
apps/web/src/app/api/preferences/channels/route.ts          # optional isFavorite/isHidden + transitions
apps/web/src/app/api/preferences/channels/route.test.ts     # hidden/rejection/read-back tests
apps/android/.../api/models/ChannelPreferenceDto.kt         # ChannelHiddenUpdateRequest
apps/android/.../api/HdHomeyApiService.kt                   # setChannelHidden
apps/android/.../data/repository/PreferencesRepository.kt   # setHidden, result signal, scoped cache key
apps/android/.../data/repository/ChannelRepository.kt       # unreachable classification
apps/android/.../domain/usecase/GetChannelsUseCase.kt       # load/fallback/snapshot + setFavorite/setHidden
apps/android/.../ui/channels/ChannelListUiState.kt          # isOffline, searchQuery, showHidden
apps/android/.../ui/channels/ChannelListViewModel.kt        # search/hidden/offline/read-only/uses GetChannelsUseCase
apps/android/.../ui/channels/ChannelListScreen.kt           # search field, hidden toggle/section, offline banner, account action
apps/android/.../ui/components/ChannelCard.kt               # hide/unhide action, hidden/read-only state
apps/android/.../ui/navigation/Routes.kt                    # Account route
apps/android/.../ui/navigation/NavGraph.kt                  # Account destination + sign-out navigation
apps/android/scripts/android-harness.ts                     # Phase 3 E2E steps
apps/android/scripts/harness/server.ts                      # only if preference readback helper needs changes
apps/android/README.md                                      # harness steps/options if changed
```

No new database migration, no new Android dependency, no new web dependency.

## Supporting Artifacts

- **`data-model.md`** — created: persists a new cached channel snapshot entity and changes the
  channel-preferences write DTOs, so the data model is earned.
- **`research.md`** — skipped: no new third-party API or library premise; all persistence,
  networking, and Compose patterns are already in the repository.
- **`contracts/`** — skipped: the channel-preferences API is in this repository and consumed by
  the in-repo Android client; the contract is specified in this plan and data-model.
- **`quickstart.md`** — skipped: verification is covered by the existing test commands and the
  existing `018` harness command.

## Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Web route rejects old Android favorite requests | Schema keeps `isFavorite`-only requests valid; existing route tests stay green. |
| Missing flag serialized as `null` in Android request | Use a separate `ChannelHiddenUpdateRequest` DTO so each POST body has the exact fields. |
| Offline cache leaks across users/servers | Key scope by server UUID + signed-in username; require username; clear all on Sign out; unit/Compose tests cover sign-out clearing and server-switch/uncached scope isolation. |
| Preferences failure overwrites good offline snapshot | Save snapshot only when channels and preferences both succeed; preference-only failure keeps the previous snapshot. |
| Auth error mistaken for offline | Fall back only on I/O failures and HTTP 5xx; 401/403 stay errors. |
| Channel list ViewModel still holds old server after Sign out | Clear active server and recreate the server-list destination (`popUpTo(ServerList) { inclusive = true }`). |
| Existing `ChannelListScreenTest`/ViewModel tests break from new state fields | Update tests alongside the state change; keep defaults so unaffected call sites compile. |
| Harness offline simulation hangs on 30 s OkHttp timeout | Drive offline via a stopped local server and refresh action, with a bounded wait longer than the request timeout; never read the stopped fixture DB/logs. |

## Gate

Plan and `tasks.md` are presented together for Gate 2 review and user approval. Implementation does
not begin until Gate 2 PASS and explicit user approval.
