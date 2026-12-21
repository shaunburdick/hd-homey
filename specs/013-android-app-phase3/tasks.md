# Tasks: Android Phase 3 — Account, Hidden Channels, Search, Offline Cache

**Feature**: `013-android-app` Phase 3  
**Spec**: [`.specify/features/013-android-app.md`](../../.specify/features/013-android-app.md) v1.6  
**Plan**: [`plan.md`](plan.md) | **Data model**: [`data-model.md`](data-model.md)  
**Status**: Approved for implementation; T001 and T003 are complete. Task checkboxes are the live record.

Every task below names the requirement/acceptance criterion it serves and the check that proves it.
`[P]` marks tasks that are independent of other ready tasks, but all tasks in a dependency wave
should be verified before moving on.

- [x] **T001 — Extend the channel-preferences POST route for hidden-state updates** (FR-026; SPEC-012 FR-015, FR-002a/FR-002b/FR-003; AC-002)  
  **Files**: `apps/web/src/app/api/preferences/channels/route.ts`, `route.test.ts`  
  **Description**: Accept optional `isFavorite` and/or `isHidden` with required `channelId`; reject
  a request with neither flag and reject `isFavorite: true` + `isHidden: true` with `400`; apply
  the plan's transition table using the existing stored preference and `upsertPreference`;
  keep the response shape and existing favorite-only requests unchanged; keep `GET` unchanged.  
  **Acceptance**: `cd apps/web && npm test` exits 0. New route tests show: hiding a favorited channel
  returns `isFavorite=false, isHidden=true` and persists both; unhide clears hidden; favoriting a
  hidden channel clears hidden (existing); unfavoriting a hidden channel preserves hidden (existing);
  both-true/neither-flag return 400; GET read-back after hide returns `isHidden: true`. At least
  the hide-of-favorited test fails without the route change.  
  **Dependencies**: none

- [x] **T002 — Add Android hidden-state request and repository write** (FR-026; AC-002; depends on T001 contract)  
  **Files**: `api/models/ChannelPreferenceDto.kt`, `api/HdHomeyApiService.kt`,
  `data/repository/PreferencesRepository.kt`, `data/repository/PreferencesRepositoryTest.kt`  
  **Description**: Add `ChannelHiddenUpdateRequest(channelId, isHidden)` and
  `HdHomeyApiService.setChannelHidden` (same `POST api/preferences/channels` path); add
  `PreferencesRepository.setHidden(server, channelId, isHidden)` returning the confirmed
  favorite/hidden response; make `setFavorite` and `setHidden` return the response and invalidate
  preference cache for that server. Change the in-memory cache key to include `server.id` and
  `server.username` alongside `tunerId`.  
  **Acceptance**: `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest --no-daemon`
  passes. Repository tests prove `setHidden` calls the hidden endpoint with
  `{channelId, isHidden}` (no favorite field) and invalidates cache, and that preference cache
  entries do not cross server/user keys. The hidden-write test fails without the new method.  
  **Dependencies**: T001

- [x] **T003 — Add scoped offline channel cache storage** (FR-047; AC-004; `[P]` with T002)  
  **Files**: `storage/ChannelCacheDataStore.kt`, `data/repository/ChannelCacheRepository.kt`,
  `storage`/`data` model for `ChannelCacheScope`/`CachedChannelList`/`CachedChannel`,
  `data/repository/ChannelCacheRepositoryTest.kt`  
  **Description**: Create a dedicated `hd_homey_channel_cache` Preferences DataStore. Persist one
  JSON scope entry per `(serverId, username)` containing `schemaVersion`, `serverId`, `username`,
  and a map/list of tuner snapshots (`tunerId`, `tunerName`, `savedAtEpochMs`, channels with
  `id`, `tunerId`, `number`, `name`, `isHd`, `isFavorite`, `isHidden`). Provide save-snapshot
  (upsert one tuner), get-snapshot(tunerId), get-latest-snapshot, and clear-all; skip writes/reads
  when `server.username` is null; return null for corrupt or mismatched data and log it.  
  **Acceptance**: Android unit tests pass. Tests prove round-trip mapping to/from
  `ChannelWithMetadata` + `tunerName`, isolation between server IDs and usernames (same tuner ID on
  another scope returns its own/null, never the first scope), latest snapshot selection by
  `savedAtEpochMs`, and `clearAll` leaves no snapshot for any scope. Scope-isolation and clear tests
  fail without the scoped storage.  
  **Dependencies**: none

- [x] **T004 — Fold unreachable classification and snapshot fallback into GetChannelsUseCase** (FR-047; AC-004; FR-026; AC-002)  
  **Files**: `data/exception/ServerUnreachableException.kt`, `data/repository/ChannelRepository.kt`,
  `data/repository/PreferencesRepository.kt`, `data/repository/PreferencesRepositoryTest.kt`,
  `domain/usecase/GetChannelsUseCase.kt`, `test/.../GetChannelsUseCaseTest.kt`,
  `test/.../ChannelRepositoryTest.kt`  
  **Description**: Classify network I/O failures and HTTP 5xx from tuner/channel requests as
  `ServerUnreachableException`; leave 401/403/404 as ordinary errors. Add `PreferencesResult`
  (`Success(preferences)` / `Failure(cause)`) and
  `PreferencesRepository.getPreferencesResult(server, tunerId)` so a legitimate empty preference
  set is distinguishable from a failed fetch; keep `getPreferences` returning `EMPTY` on failure
  for existing callers. Fold load/snapshot/fallback into the existing `GetChannelsUseCase` (no
  second use case): resolve the tuner (explicit ID with tuner-name lookup or first tuner from
  discovery), fetch channels before preferences, merge/sort and save the snapshot only when
  channels and preferences both succeed, return online channels with empty preferences on a
  preferences-only failure without overwriting the snapshot, and on unreachable failure return the
  exact-tuner snapshot (or newest snapshot when tuner discovery failed) as offline; with no
  snapshot propagate an error. `setFavorite` and new `setHidden` delegate to
  `PreferencesRepository` and return the confirmed response.  
  **Acceptance**: Android unit tests pass. Tests prove: `getPreferencesResult` distinguishes a
  legitimate empty set from a failure while `getPreferences` still returns `EMPTY` on failure;
  successful load writes a snapshot with merged preference flags; unreachable channel load returns
  the exact snapshot; unreachable tuner discovery returns the newest snapshot; no cache returns an
  error; 401/404 does not use cache; preferences-only failure returns online channels with empty
  preferences and leaves the existing snapshot unchanged. Premise check: the unreachable-fallback
  and preferences-failure-preserves-snapshot tests fail without these changes.  
  **Dependencies**: T002, T003

- [ ] **T005 — Extend ChannelListUiState and ChannelListViewModel** (FR-026, FR-027, FR-047; AC-002, AC-003, AC-004)  
  **Files**: `ui/channels/ChannelListUiState.kt`, `ui/channels/ChannelListViewModel.kt`,
  `test/.../ChannelListViewModelTest.kt`  
  **Description**: Add `isOffline`, `searchQuery`, and `showHidden` to `Success`. Use the
  `GetChannelsUseCase` loader for loading; on server change reset state and reload for the new
  server's scope. Add `setSearchQuery` and `toggleShowHidden` plus a displayed-list derivation that
  filters by query on channel number/name (case-insensitive, current tuner only), hides hidden
  channels unless `showHidden`, orders visible favorites-first then numeric number and appends
  hidden channels by number. Add hide/unhide transitions and update favorite to apply the same
  transitions; keep optimistic update with rollback; on success reconcile from server response and
  rewrite the cached snapshot; when `isOffline` return early for favorite/hide/unhide so no write is
  sent.  
  **Acceptance**: Android unit tests pass. Tests prove: search matches number/name and clearing
  restores the current tuner list; channels from another tuner are never in the filtered state;
  show-hidden reveals hidden channels and unhide moves them back; hide clears favorite and favorite
  clears hidden; offline state ignores favorite/hide calls (no use-case/repository call) while
  search/reveal still work; successful mutation updates the snapshot; rollback restores the
  previous flags on API failure; server switch loads only the new scope's snapshot; an offline
  load after cache clear or for an uncached server/user scope emits `Error` and never shows the
  previous list or marks. The offline no-write, search-scope, and uncached-scope tests fail without
  the changes.  
  **Dependencies**: T004

- [x] **T006 — Add account screen, sign-out clearing, and navigation** (FR-009, FR-047; AC-001, AC-004)  
  **Files**: `ui/navigation/Routes.kt`, `ui/navigation/NavGraph.kt`,
  new `ui/account/AccountViewModel.kt`, `ui/account/AccountScreen.kt`,
  `test/.../AccountViewModelTest.kt`, `test/.../AccountScreenTest.kt`  
  **Description**: Add the serializable `Account` route and NavHost destination. `AccountViewModel`
  exposes the active server name/URL and signed-in username/role from `CurrentServerProvider` and
  performs Sign out: clear active server authentication via
  `ServerRepository.clearServerAuthentication`, clear active selection and invalidate
  `CurrentServerProvider`, clear legacy token via `TokenRepository.clearToken`, clear channel cache
  via `ChannelCacheRepository.clearAll`, clear `PreferencesRepository` cache, call
  `HdHomeyApiServiceProvider.invalidateAll()`, then emit a signed-out event. `AccountScreen`
  renders server/user info, Sign out, and back navigation; NavGraph handles the signed-out event
  with `navigate(ServerList) { popUpTo<ServerList> { inclusive = true } }`.  
  **Acceptance**: Android unit/Compose tests pass. `AccountViewModelTest` proves sign out calls every
  clear in the plan (including JWT/username/role cleared on the stored server and cache cleared)
  and emits one navigation event; `AccountScreenTest` proves server name, URL, username, and role
  are displayed and Sign out invokes the ViewModel. A sign-out test that omits the server-auth or
  cache clear fails without the implementation.  
  **Dependencies**: T002, T003


- [ ] **T007 — Update channel list UI for search, hidden controls, offline mode, and account entry** (FR-026, FR-027, FR-047, FR-009; AC-001, AC-002, AC-003, AC-004)  
  **Files**: `ui/components/ChannelCard.kt`, `ui/channels/ChannelListScreen.kt`,
  `test/.../ChannelListScreenTest.kt`  
  **Description**: Add a search `OutlinedTextField` under the top app bar bound to the ViewModel
  query; add the "Show hidden" toggle (no hidden count) and render a "Hidden channels" section at
  the bottom when enabled; add hide/unhide actions to `ChannelCard` (with accessible content
  descriptions) and a read-only state that disables favorite/hide/unhide controls with no click
  callback; show an offline notice/banner when `isOffline`; show a no-search-results message when
  the query filters everything out; add an account icon action to the top bar navigating to the
  `Account` route. Use stable test tags for Compose tests and stable visible notice text/content
  descriptions for the harness.  
  **Acceptance**: Android unit (Robolectric Compose) tests pass. `ChannelListScreenTest` proves:
  search text filters visible rows; toggling show-hidden renders hidden rows and unhide calls the
  ViewModel; offline banner renders and favorite/hide controls are disabled and invoke nothing;
  account icon navigates to `Account`; existing loading/error/success/empty tests still pass with
  updated state. Offline-disabled and hidden-reveal UI tests fail without the changes.  
  **Dependencies**: T005, T006

- [ ] **T008 — Extend the test harness for hidden channels, search, and account display** (FR-026, FR-027, FR-009; AC-002, AC-003, AC-001)  
  **Files**: `apps/android/scripts/android-harness.ts`, `apps/android/README.md`  
  **Description**: Keep the existing single seeded server/tuner fixture and existing `open-channels`
  and `toggle-favorite` steps intact; do not seed a second tuner. Add driven steps: hide a channel
  and verify it leaves the visible list while the server preference read-back reports
  `isHidden=true`; open "Show hidden", see the channel, unhide it, and verify it returns to the
  visible list and read-back reports `isHidden=false`; search the seeded tuner's channel by number
  and by name, verify the matching row is shown, and clear to restore the full tuner list; open the
  account screen from the channel list, verify the current server and signed-in user are shown,
  and navigate back to the channel list without signing out (T009 ends the run with Sign out).
  Update README for changed steps.  
  **Acceptance**: `apps/android/scripts/run-harness.sh` reports PASS for all existing and new
  steps with artifacts captured; if a hide/reveal/search/account expectation is not met or a step
  times out, the run writes its report and exits non-zero. Inspect saved screenshots/UI dumps for
  the hidden section, search result, account screen, and restored list. Cross-tuner exclusion is
  not a harness assertion here; T005's ViewModel test owns it.  
  **Dependencies**: T001, T006, T007

- [ ] **T009 — Extend the test harness for offline cache and final sign-out navigation** (FR-047, FR-009; AC-004, AC-001)  
  **Files**: `apps/android/scripts/android-harness.ts`, `apps/android/README.md`  
  **Description**: After the T008 steps, with the backend still running and the authenticated
  channel list loaded, stop the local backend and trigger a channel-list reload using the existing
  refresh action. Wait with a bounded timeout longer than the request timeout. Verify the cached
  channels for that tuner render with the visible offline notice and that favorite/hide/unhide
  controls are disabled (UI dump shows disabled semantics and tapping them leaves the list and
  marks unchanged). Then open the account screen from the still-shown offline channel list, verify
  server/user text, tap Sign out, and verify the app returns to the server list with the formerly
  signed-in server shown as unauthenticated/pending. Do not read the stopped backend's logs or
  temp DB; do not claim a server-side "no preference write" observation or an offline reload after
  sign-out/server switch — T003/T005/T006/T007 unit/Compose tests own no-write, sign-out cache
  clearing, and cross-user/server-switch scope isolation. Keep existing harness flags/default
  behavior working when the backend is running.  
  **Acceptance**: `apps/android/scripts/run-harness.sh` reports PASS for the offline and final
  sign-out steps; artifacts show the offline notice, cached rows, disabled controls, and the
  post-sign-out server list with the server pending. Failure to show the notice/cached rows or
  disabled controls, or failure to return to the pending server list after Sign out, makes the run
  exit non-zero. `apps/android/scripts/run-harness.sh --skip-build` still works for a rerun.  
  **Dependencies**: T008

- [ ] **T010 — Full verification and scope guard** (AC-001, AC-002, AC-003, AC-004; FR-009, FR-026, FR-027, FR-047)  
  **Description**: Run all checks after T001–T009; verify no out-of-scope feature (logos, EPG, PiP,
  token refresh, pre-buffering, offline write queue/sync, cross-tuner search/grouping, DVR,
  analytics, release work) was added; confirm generated/run artifacts are not tracked and no
  private tuner configuration/address was committed.  
  **Acceptance**: `cd apps/web && npm test` exits 0;
  `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest :app:assembleDebug :app:lintDebug --no-daemon`
  exits 0; `apps/android/scripts/run-harness.sh` reports `Result: PASS` including the new steps;
  `git status --porcelain` shows no harness run artifacts or private config staged.  
  **Dependencies**: T001–T009
