Pass 2

## Pass 1 — Gate 1: spec amendment (commit 5a7e8db, 013-android-app v1.6)

## Open findings

### Finding 1 — FR-026 says hidden state persists through the existing preferences API, but that API cannot store a hidden preference

`.specify/features/013-android-app.md:292` requires hidden state to persist "through the existing channel preferences API", and `.specify/features/changelog.md:5` claims hide/unhide reuses "the existing channel preferences contract". Neither is true today:

- `apps/web/src/app/api/preferences/channels/route.ts:83-86` validates a body of `{ channelId, isFavorite }` only. `updatePreference` (lines 111-133) sets `isHidden` only to `false` when favoriting or preserves the stored value; no request can set `isHidden: true`.
- The Android client mirrors that contract: `apps/android/app/src/main/java/com/hdhomey/app/api/models/ChannelPreferenceDto.kt:36-40` has no hidden field, and `PreferencesRepository` exposes only `setFavorite`.
- The web already has `toggleHidden()` logic (`apps/web/src/lib/preferences/preferences.ts:189-214`), but no route exposes it. Also, hiding a favourited channel or favouriting a hidden one must follow SPEC-012's automatic transitions (`.specify/features/012-channel-favorites.md:126-128`; the DB CHECK constraint in 012 `Key Entities` rejects both true).

The handoff notes the write path as an open plan item, but the requirement and changelog assert it already exists. As written, the plan can only satisfy FR-026 by silently changing the server API outside the spec, or fail FR-026.

**Ruling: CONCEDED.** Reword FR-026 to state the observable persistence outcome (hidden state persists per user across app restarts and matches the web) without calling the current endpoint sufficient, and state that extending the server's channel-preferences write path to accept hidden state (with SPEC-012's auto-unfavorite/auto-unhide transitions) is in scope; name which spec owns that server contract (012 or this feature). Correct the changelog sentence. Android currently fetches hidden flags but never filters on them (`ChannelWithMetadata.shouldDisplay` at `domain/model/ChannelWithMetadata.kt:25` is unused; `ChannelListScreen.kt` renders every `state.channels`), so this is new behaviour on both sides.

### Finding 2 — FR-046 can pass while no user ever sees a logo, and Not Doing excludes the only plausible source

`.specify/features/013-android-app.md:297` makes logos conditional: "when the server supplies one". The server supplies none, from any source:

- HDHomeRun `lineup.json` as consumed has no logo field: `apps/web/src/lib/hdhr/types.ts:1-8` (`ChannelInfo` = GuideNumber, GuideName, URL, optional codecs/HD) and the documented response fields in `skills/hdhomerun-api/SKILL.md:52-67`.
- `apps/web/src/lib/database/schema.ts` has no logo column; `apps/web/src/app/api/tuners/[id]/channels/route.ts:29-37` returns the channel rows as stored; Android `ChannelDto.kt` has no logo field.
- `apps/android/app/src/main/java/com/hdhomey/app/ui/channels/ChannelListScreen.kt:170` already passes `logoUrl = null`, and `ui/components/ChannelCard.kt:120-135` already renders the fallback icon when null. So AC-001 can pass — and every channel still shows the placeholder — using a fabricated test payload.

At the same time, line 643 excludes "Channel logo sources beyond HDHomeRun". The changelog (line 5) concedes "the logo source is left to planning". The user asked for channel logos on channel cards; as drafted, the spec grades a conditional placeholder while forbidding the source that could deliver one.

**Ruling: CONCEDED.** Question for the author: which source will actually supply channel logos (and therefore what server field/API change is in scope), or has the user accepted that every card shows the placeholder until some future source is added? Either state the source and the server-side delivery in the requirement and drop the source exclusion, or remove FR-046/AC-001 rather than keeping a requirement that users cannot observe.

### Finding 3 — The new "Not Doing" list contradicts FR-010 and Q6, and repeats existing exclusions

`.specify/features/013-android-app.md:633-644`:

- `❌ Token refresh` (line 637) contradicts FR-010 (line 268): "App MUST auto-refresh expired sessions when possible". The preamble says existing requirements elsewhere are unchanged, so the body both requires and excludes session refresh.
- `❌ Analytics` (line 644) prejudges Q6 (line 1141), which is still unanswered TBD.
- Picture-in-picture, Program guide, and Recording/DVR duplicate existing Out of Scope for v1 entries (lines 613, 614, 616) and Q4; "Channel pre-buffering" relates to none of the five Phase 3 capabilities.

Only the offline write queue/sync, search across tuners, cross-tuner grouping, and logo-source bullets relate to this amendment at all.

**Ruling: CONCEDED.** Remove the conflicting and duplicated bullets; keep the Phase 3-specific exclusions only. Do not leave "Token refresh" standing against FR-010.

### Finding 4 — AC-002 verifies sign-out against the legacy token store, not the credential the app actually uses

FR-009 (line 267) requires Sign out to "clear the stored session"; AC-002 (line 303) names `TokenRepositoryTest` as its data-layer check. But `apps/android/app/src/main/java/com/hdhomey/app/data/repository/TokenRepository.kt:15-20` states that the global token store is legacy, that the JWT now lives on each `Server` (`data/model/Server.kt:20-30`), and that the repository may be removed; `TokenRepositoryTest.kt:22-30` only proves delegation to `TokenDataStore`. The real credential is cleared by `ServerRepository.clearServerAuthentication` (`data/repository/ServerRepository.kt:184`). A plan could satisfy AC-002 while leaving the active server's JWT in place, and the user stays signed in.

**Ruling: CONCEDED.** State that Sign out clears the active server's stored authentication (JWT, username, role) as well as the legacy token store, and point AC-002's data-layer check at the repository that holds server authentication instead of `TokenRepositoryTest`.

### Finding 5 — The offline cache carries per-user favourite/hidden state, but FR-047 does not scope or clear it on sign-out or server switch

FR-047 (line 298) and AC-005 (line 306) require the cached list to render with favourites/hide read-only and no preference write. The list the app displays is channels merged with the current user's preference sets (`data/mapper/ChannelMapper.kt:37-60`; `ChannelWithMetadata`), so preserving favourite/hidden state offline means caching user-scoped data. On a shared TV, after Sign out (Finding 4) or switching server/account, the cached list for the previous user or server could still be shown offline. SPEC-012 NFR-007 requires preferences scoped per user, and the constitution's Data Integrity principle requires validation at boundaries.

**Ruling: DEFERRED.** Cache scope/retention itself may stay in the plan, but scope the requirement so the cache is keyed to its server (and user) and is not shown after sign-out or after switching to another server. Verification: an offline reload after sign-out, or after switching to a different server with no cache, must not show the previous server's list or the previous user's favourite/hidden marks. Record the chosen retention rule in the plan.

Question for the author: should sign-out and server switch delete the cached channel list (and preference snapshot), or is leaving it until overwritten acceptable? Name the rule in FR-047 and the plan.

## Decisions under challenge

### FR-027 — search scoped to the tuner currently shown: DEFENDED

Matches the user's recorded decision ("Current tuner only") and the implemented screen, which loads one tuner at a time (`ChannelListViewModel.loadChannels(tunerId)`; `ChannelListScreen.kt:69` "Displays all channels for the currently selected tuner"; toolbar shows `tunerName`). The requirement is observable and restricts to the current tuner without prescribing UI. Note for a separate repair, not this amendment: FR-028 (line 294) and Story 2 AC 4 (line 149) still describe per-tuner expand/collapse sections the app does not implement; the amendment neither causes nor needs to fix that drift.

### Account screen opened from the channel list toolbar: DEFENDED in principle

The data the screen must show already exists per server (`Server.url`, `Server.username` at `data/model/Server.kt:18-30`) and clearing authentication has an existing path (`ServerRepository.clearServerAuthentication`). The toolbar placement matches the user's recorded decision ("Account screen from channel list"). Subject to Finding 4's verification target.

### Hide/unhide and offline read-only scope: DEFENDED in intent

The user's verbatim decisions (hide/unhide channels; read-only offline cache with disabled favourite/hide buttons and an offline notice) are represented accurately in FR-026's behaviour and FR-047. The problem is the false claim about the existing server API (Finding 1) and cache user-scoping (Finding 5), not the capabilities.

### Amendment shape (+2 / ~3 / −0 FRs): DEFENDED

Three existing FRs were rewritten in place and no superseded text or "superseded by" note was left; `changelog.md` carries the provenance. No sibling FR exists to merge logo display or the offline cache into, so two new FRs stay within the triage guide's net-addition bound. The new "Phase 3 Deferred Capabilities" subheading is arrival-order grouping (logo display belongs with the channel-display features; the offline cache with reliability), but that is cosmetic and not a HOLD reason.

## Cut list

1. **The duplicate and conflicting bullets in `Not Doing (Phase 3 Deferred Capabilities)`** (`.specify/features/013-android-app.md:637, 644, 635-636, 643` — Token refresh, Analytics, PiP, EPG, Recording/DVR, Channel pre-buffering). Most restate exclusions already at lines 613-616 and Q4/Q6, and "Token refresh"/"Analytics" contradict FR-010 and open Q6. Keeping them for a year costs reconciliation against those existing clauses and invites a reader to enforce the wrong exclusion. The author added them; no user asked for a second exclusion list. Keep only the exclusions tied to these five capabilities.
2. **The per-AC `Verify with ./gradlew ... --tests "<TestClassName>"` clauses** (lines 302-306). Keeping these binds five acceptance criteria to current test class names and the Gradle task path; any rename or harness change makes the spec's stated verification stale. The author added them; the behavioural sentences in each AC already state what to verify, and the repo keeps the test-running procedure in its own tooling (Feature 018). Keep the outcome and drop the hard-coded command/class names.
3. **The `Channel logo sources beyond HDHomeRun` exclusion** (line 642). Nobody asked to restrict the source; HDHomeRun's lineup supplies no logo, so this author-added exclusion is what makes FR-046 deliverable only as a permanent placeholder. Removing it costs users nothing and lets the plan (or the "Not Doing" scope decision) name a real source.

## Verdict

**HOLD.** The capabilities trace to recorded user decisions, FR-027's single-tuner scope matches the implementation, and the amendment is a genuine in-place edit rather than an append. But: FR-026 and the changelog assert persistence through an API that cannot store a hidden preference; FR-046 is passable with a fabricated payload while no server or HDHomeRun path supplies a logo, and the Not Doing list forbids the only plausible source; the new Not Doing list contradicts FR-010 and Q6 and duplicates existing exclusions; AC-002 verifies sign-out against the legacy token store instead of the active server's credential; and the offline cache's per-user scope/clearing on sign-out is unstated. Resolve Findings 1-4 and state the cache scope rule (Finding 5) before Gate 1 passes. No constitution conflict found.

## Pass 2 — Gate 1 re-review (commit c011155)

### Finding 1 — FR-026 / server write path: RESOLVED

`013-android-app.md:292` no longer claims the existing endpoint suffices: FR-026 now requires per-user hidden-state persistence matching the web and states that extending the SPEC-012 channel-preferences API to accept hidden-state updates is in scope. `012-channel-favorites.md:142` (FR-015) requires hidden-state updates through the channel-preferences API applying FR-002a/FR-002b/FR-003, and the new User Story 2 scenario 6 (`012:49`) covers both transitions and read-back. The changelog records both amendments. The requirement-level gap is closed; ownership of the server contract is explicit in 012.

### Finding 2 — channel logos: RESOLVED (capability dropped by user decision)

The user decided to drop channel logos from this cut. FR-046 and AC-001 are removed, the "Channel logo sources beyond HDHomeRun" exclusion is gone, and the changelog records four capabilities (`changelog.md:5-9`). No logo requirement remains in the Requirements or Phase 3 AC sections. The logo mentions at `013:73, 80, 752` are pre-existing Phase 2 planning text, untouched by this amendment.

### Finding 3 — Not Doing list: RESOLVED

`013-android-app.md:631-634` now keeps only the three exclusions tied to this cut (offline write queue or sync, search across tuners, cross-tuner channel grouping). The conflicting Token refresh and Analytics bullets and the duplicates against existing Out of Scope items are removed; nothing in the list contradicts FR-010 or Q6.

### Finding 4 — Sign out and verification target: RESOLVED

`013:267` (FR-009) and `013:301` (AC-001) now require Sign out to clear the active server's stored authentication (JWT, username, and role) and return to setup/sign-in. The hard-coded `TokenRepositoryTest` verify clause is gone; AC-001 checks observable behaviour rather than the legacy token-store delegation test. The data-layer state named matches what `ServerRepository.clearServerAuthentication` clears (`Server.kt`/`ServerRepository.kt:184`); naming the repository class in the spec would be out of bounds, so its omission is correct.

### Finding 5 — Offline cache scope and clearing: RESOLVED

`013:297` (FR-047) now scopes the cached channel list and preference snapshot per server and per signed-in user, requires Sign out to clear them, and requires a server switch to show only the selected server's cache. `013:304` (AC-004) states the observable checks: an offline reload after Sign out or after switching to an uncached server shows neither the previous server's list nor the previous user's favourite/hidden marks, and Sign out clears the cached list and preference snapshot. This matches the user's read-only offline decision and closes the shared-device leakage path.

### Minor finding (non-blocking) — 012's amended Technical Constraint overreaches and contradicts its own Implementation Notes

`012-channel-favorites.md:219` now says "Must use the existing channel-preferences API for preference mutations", but the web UI's preference mutations actually go through Server Actions (`apps/web/src/components/ChannelSection.tsx:8-9, 233-235`; `apps/web/src/lib/actions/channel-preferences.ts:77, 119`), not the HTTP route. The same document still says under Implementation Notes `2. Server Actions: toggleFavorite(channelId) ... toggleHidden(channelId) ...` (`012:234-237`), directly contradicting the amended constraint. The API route is for API clients (the Android app); FR-015 is about the API accepting hidden-state updates and does not need the web UI migrated. This is a stale-guidance inconsistency, not a requirement-level conflict: FR-015 and the 013/012 acceptance criteria are correct and unaffected, and no user-observable outcome changes. When the plan touches 012, narrow line 219 so the API is required for API-client mutations rather than forbidding the existing web Server Actions, and reconcile or delete the Server Actions paragraph in Implementation Notes.

## Decisions under challenge

### FR-027 single-tuner search scope: DEFENDED

Unchanged from pass 1; matches the user's recorded decision and the single-tuner implemented screen.

### Account screen, hide/unhide, offline read-only cache: DEFENDED

FR-009, FR-026, FR-047 and AC-001…AC-004 now agree with each other, with the user's recorded decisions, and with SPEC-012's transition rules. No design or technology prescription beyond the user's own wording remains.

### Amendment shape (+1 / ~3 / −0 in 013; +1 / ~0 / −0 in 012): DEFENDED

The 013 amendment rewrote three FRs in place and added one, with FR-046 removed; no superseded text or "superseded by" note remains, and `changelog.md` carries the provenance for both specs. In 012, FR-015 adds the API write-surface requirement; a generalisation of FR-002 was possible, but FR-002 describes the user capability and FR-015 the client-facing API contract, which SPEC-013 depends on, so the addition is bounded and traceable.

## Cut list

Fewer than three credible candidates. Pass 1's three cuts are all resolved: Not Doing is trimmed, the per-AC Gradle commands are removed, and the logo-source exclusion is gone with FR-046.

1. **012 Implementation Notes, item 2 "Server Actions" (`012:234-237`).** Keeping it for a year leaves two contradictory mutation mechanisms in the same spec (Technical Constraints line 219 versus this paragraph) and costs an implementer a reconciliation. The original 012 author wrote it; the amendment made the constraint line disagree with it and no user asked for the stale paragraph. Removing or reconciling it changes nothing users get; it is covered by the minor finding above.

## Verdict

**PASS.** All five pass-1 findings are resolved with file evidence: FR-026 delegates to an explicitly amended SPEC-012 contract (FR-015), logos are dropped per the user's decision, the Not Doing list holds only applicable exclusions, Sign out and its criterion target the active server's stored authentication, and the offline cache is scoped per server and user and cleared on sign out. FR-027's scope, the account/hide/offline behaviours, and the amendment shape are DEFENDED. One non-blocking documentation inconsistency remains in `012-channel-favorites.md` (Technical Constraint line 219 versus Implementation Notes lines 234-237); reconcile it when 012 is next edited, or fold the wording fix into the implementation plan. No constitution conflict found.
