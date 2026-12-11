Pass 2

## Pass 1 — Previous review

## Open findings

### Finding 1 — The playback outcome is not acceptance-tested

The issue asks for a playlist users can use with compatible players, and Story 6 says the playlist is “so that I can use HD Homey's channels in a compatible player” (`.specify/features/002-channel-streaming.md`, lines 89–98). Its criteria establish that the playlist represents the unified list and links to proxy URLs, but do not establish that a player can play those links or keep doing so. The existing stream contract says generated links expire after 12 hours and require the user to revisit a channel page for a new URL (`.specify/features/003-user-authentication.md`, lines 123–130). The draft itself leaves the interaction between playlist access and stream authorization open (002, lines 218–223).

Question for the author: Is re-importing or refreshing the playlist every 12 hours an acceptable user outcome, or must a player keep playing after that period? Add the smallest observable acceptance criterion that settles this; leave the implementation approach open.

### Finding 2 — “Authorized” does not define the playlist-key contract

The new streaming criterion says only “when the request is authorized” and points to the key in the other spec (002, lines 95–99). The new authentication requirement and Done-when say the Admin Settings page provides a key (003, lines 160 and 311–313), but neither says what a client must present or what happens when the key is absent or wrong. “When authorized” therefore assumes the core security behavior instead of making it testable. Key scope and lifecycle are already explicitly unsettled in the handoff (pm-handoff.json, line 17) and 002 (line 221).

Question for the author: What observable access boundary does the approved “playlist key in Settings” direction require—at minimum, should missing or invalid keys be rejected, and who can view or replace the key? Record only the needed user-facing/security outcomes, not a storage design.

## Decisions under challenge

### Playlist membership — current unified channel list

DEFENDED for this draft. Story 6 and FR-010 deliberately define membership as the already specified unified channel list, rather than silently expanding “all stations” to hidden channels, inactive channels, or inactive tuners. That matches the existing Story 4 outcome (“all channels from all active tuners,” 002 lines 60–71), and is a reversible, bounded interpretation. The open question at 002 line 220 is appropriate for later confirmation if the product intends a broader list.

## Cut list

These are the three lowest-impact additions in the draft; each repeats its adjacent acceptance criterion without defining a separate outcome:

1. **FR-010** (002 line 113) repeats Story 6 AC 1 (line 96). Keeping both for a year means maintaining two copies of the playlist-membership behavior and resolving drift; the planner added it, and no separate user need for the duplicate is recorded.
2. **FR-011** (002 line 114) repeats Story 6 AC 2 (line 97). Keeping both means syncing the same proxy-URL rule in two places; the planner added it, and no separate reader or failure case is recorded.
3. **FR-012** (002 line 115) repeats Story 6 AC 3 (line 98). Keeping both means syncing the same key-access statement while the actual authorization contract remains undecided; the planner added it, and no separate user need for the duplicate is recorded.

## Verdict

HOLD. The request itself is evidenced by issue #40, and the draft stays within the approved M3U/key scope and excludes emulation. However, the core “use in a compatible player” outcome has no criterion that accounts for the existing 12-hour stream-token expiry, and the key requirement does not specify a testable authorization boundary. Resolve the two questions above in the acceptance criteria before Gate 1 can pass. No constitution conflict identified.

## Pass 2 — Gate 1 re-review

### Finding 1 — Successful playlist access still has no defined authorization boundary

The revised criteria now correctly reject missing or invalid keys (002, Story 6 AC 4, line 99), and 003 Story 8 specifies per-user viewing/rotation, Admin-forced rotation, and rejection of other-user access by non-admins (lines 138–141). The successful path remains undefined: 002 AC 3 returns the playlist for a valid key only “when the request satisfies any other required authorization” (line 98), while the open questions explicitly leave session-versus-key authorization and whether the key authorizes stream requests undecided (lines 221–222). Issue #40 asks for use in compatible players, and the issue owner explicitly identified authentication and the 12-hour token as the unresolved compatibility problem.

Question for the author: After a compatible player supplies a valid playlist key, what additional client-visible credential, if any, must it provide to retrieve the playlist and play its entries? State the access outcome without choosing a token or storage design.

The smallest safer alternative is to specify that successful player access condition; otherwise AC 3 cannot be tested as a success case and the key may not deliver the user-facing playlist use case.

### Finding 2 — Admin access may disclose other users’ keys without an approved need

The recorded decision authorizes Admins to force another user's key to rotate, not to view it (pm-handoff.json, lines 11 and 20). But 003 Story 8 AC 4 only rejects an attempt to view **or** rotate another user's key when the requester is a non-admin (line 141), which implies an Admin may view it. NFR-014 likewise says playlist-key settings are available to Admins “for any user's key” (line 189). A playlist key is a credential; viewing another user's value is materially broader than the recorded rotation authority.

Question for the author: Is Admin viewing of another user's key intentionally authorized, or is Admin authority limited to forcing rotation?

The smallest safer alternative is to state explicitly that only the owner can view a key, while Admins can force rotation without seeing its value.

### Finding 3 — The amended authentication spec still contradicts the constitution

The current 003 specification says the app uses NextAuth.js and bcrypt (Overview, line 13; FR-002, line 148; NFR-001, line 176; Technical Constraints, lines 207–210). The constitution requires Better-Auth and scrypt (Core Principle IV, lines 42–46; Authentication stack, lines 81–85). Those are mutually exclusive password/authentication contracts, and the spec's own current implementation direction also conflicts with the constitution. Constitution principles are invariants, so this cannot be defended as settled legacy context in an amended spec.

The smallest safe alternative is to reconcile the superseded authentication requirements in 003 with the constitution, or propose a constitution amendment through its governance process. Do not retain both incompatible contracts in the body.

### Decision — Playback beyond the 12-hour expiry: DEFENDED

The prior playback finding is resolved: 002 Story 6 AC 5 requires a compatible player's active playback to continue past the existing 12-hour expiry (line 100), and Done when repeats it (line 215). This matches the recorded user decision that playback must continue beyond 12 hours. The AC tests uninterrupted active playback; it does not promise that the same playlist entry can start a new playback session after expiry, which remains clearly identified as an open question at line 221. That narrower outcome is consistent with the decision recorded in the handoff and leaves implementation mechanics open.

### Decision — Playlist membership: DEFENDED precedent

The revised AC still defines membership by the unified channel list (002, line 96), the bounded interpretation defended in Pass 1. No new evidence reopens it.

### Decision — Key ownership and rotation: DEFENDED, subject to Finding 2

003 Story 8 ACs 1–3 (lines 138–140) now reflect the recorded decisions that users view and rotate their own keys and Admins can force another user's key to rotate. AC 4's inferred Admin viewing permission is separately challenged above.

## Cut list

1. **002 “Done when” (line 215).** It restates Story 6 ACs 1–5 (lines 96–100); retaining it for a year creates another copy to keep synchronized, with no distinct reader or failure case. The planner added it; no user asked for a separate summary.
2. **003 “Done when” (line 325).** It restates Story 8 ACs 1–3 (lines 138–140); retaining it costs recurring drift checks without adding an observable outcome. The planner added it; no separate user need is recorded.
3. **002 Open Question on playlist delivery (line 222).** It asks whether a separate download/export action is expected despite the request and AC already describing a retrievable playlist. Keeping this speculative choice open costs planning/review attention for a year; the planner added it, and issue #40 does not request a separate export action.

## Verdict

HOLD. The prior 12-hour playback criterion is now observable and the approved per-user key lifecycle is represented. The successful authorization condition for compatible-player retrieval/playback remains unspecified; the revised role criterion appears to grant Admins access to other users' secret keys beyond the recorded decision; and the authentication spec contradicts the constitution's required authentication/password contract. Resolve Findings 1–3 before Gate 1 can pass.

## Requested re-review — not run

The two challenge passes allowed for this specification have already been used (Pass 1 and Pass 2 above). A further Gate 1 challenge would be a prohibited third pass, so this is not a new pass: no new findings, decisions, cut list, or verdict are issued. The Pass 2 open findings above remain the task list for the project manager; the revised draft must not be treated as Gate 1-approved on the basis of this stop notice.

## Pass 1 — Gate 2: Plan and tasks

### Decision — Acceptance-criteria coverage and sequencing: DEFENDED

The task coverage table maps every new acceptance criterion to implementation work: 002 Story 6 AC-1–7 are covered by T004–T005, and 003 Story 8 AC-1–5 by T002–T003 and T006. Each task cites one or more of those criteria or 003 FR-026. The highest-risk key persistence and authorization work comes before playlist rendering and documentation (T001–T005); the user-facing interface and docs follow. The plan excludes HDHomeRun emulation and unrelated repairs as required by the handoff and issue #40 item 1. No task implements anything listed as Not doing.

The constitutional migration requirement supports T001, and the business-logic testing principle supports T003–T006. The requirements are testable through the planned persistence, authorization, membership, ordering, response, and playback checks. No FR/AC coverage gap found.

### Decision — Reuse of the `token` query credential for the playlist key: DEFENDED

The handoff records the approved product behavior: the per-user key authorizes playlist and stream requests, with existing 12-hour tokens retained through the same credential input. The plan reuses the established stream `token` query input instead of adding another credential protocol. The existing external-player contract already uses a URL token (003 Story 7 AC-2), while the M3U entries must be independently retrievable without browser session state. The consequence is that the playlist URL and its entries are bearer credentials; the plan calls them secrets, uses a high-entropy key, stores no plaintext, and provides owner rotation and admin-forced rotation. Given the recorded contract and the alternative burden of a second player-facing authentication mechanism, this choice is supported. It remains important that implementation never logs the key.

### Finding 1 — `AUTH_SECRET` rotation has no playlist-key recovery behavior

The plan derives both the lookup and encryption keys from `AUTH_SECRET` (plan.md:15; data-model.md:12–13). Existing authentication code explicitly identifies changing `AUTH_SECRET` as the way to invalidate sessions (`apps/web/src/lib/auth/auth.ts:55`). A change therefore also makes stored playlist-key digests unfindable and encrypted key envelopes undecryptable. The plan describes key rotation by owner/Admin, but not recovery when this global secret changes; that can silently revoke every playlist credential and prevent owners from viewing their current values.

**Ruling: DEFERRED.** Before implementation, verify the expected rotation behavior with an operational rehearsal or lifecycle test: change `AUTH_SECRET`, establish whether old keys are intentionally revoked, and prove how each owner can recover/reprovision without data loss. Record the user-visible consequence and recovery path. If rotation must preserve keys, the plan needs a versioned/re-encryption or other stable-key strategy instead of the current unqualified dependency.

Question for the author: Is global playlist-key invalidation, followed by user/admin reprovisioning, an acceptable consequence when `AUTH_SECRET` changes?

### Finding 2 — T007 adds a separate guide the plan says is unnecessary

T007 requires a “concise M3U playlist guide” in addition to the API reference and stream-security feature page. But plan.md:64 says those canonical sources answer the external player's setup, credential, expiry, and rotation questions, and explicitly says no separate quickstart is needed. The task names no additional reader question or failure that a separate guide prevents. This is a docs-only duplicate and makes the tasks contradict their plan.

**Ruling: CONCEDED.** Remove the standalone guide from T007; keep the API reference, stream-security feature page, and required feature-index update. Those canonical sources already answer the reader question.

### Pre-mortem

Three months on, this feature is the one reviewers dread touching: what in this plan caused it? The most plausible cause is the unversioned coupling of every long-lived playlist key to the global `AUTH_SECRET`, with no stated recovery behavior when it changes; the redundant standalone guide would add another copy to keep synchronized.

## Cut list

Fewer than three credible candidates:

1. **T007’s standalone concise M3U playlist guide.** Keeping it for a year means another copy of setup, credential, expiry, and rotation instructions to synchronize with the API reference and stream-security feature page. The architect added it; neither issue #40 nor the approved criteria ask for a separate guide, and plan.md:64 says the canonical docs suffice. Remove this subtask. The feature-index update remains because the repository guide asks for it when adding a feature.

The other plan/task work maps to an approved criterion or a constitutional migration/testing obligation. The data model and M3U contract each record a distinct implementation-facing decision (persisted credential constraints and the player-consumed endpoint contract), so no further cut is justified.

## Verdict

**HOLD.** Coverage and sequencing pass, and the `AUTH_SECRET` rotation consequence is deferred with a concrete verification plan. However, the task set still materially exceeds the plan's documented need by requiring a separate guide after the plan explicitly rejects one. Remove that guide from T007 (or identify a distinct reader question the canonical docs cannot answer) before Gate 2 passes. No constitution conflict found.

## Pass 2 — Gate 2 re-review

### Finding 1 — `AUTH_SECRET` rotation recovery: RESOLVED

The user decision is recorded in `pm-handoff.json:25`: changing `AUTH_SECRET` intentionally revokes all playlist keys, recovery happens when the owner next visits key settings or an Admin force-rotates, and every configured player must receive the replacement key. The revised plan states this consequence and recovery at lines 21 and 55, and requires a lifecycle test for key revocation and owner recovery at line 59. Tasks T002–T003 and T006 cover replacement and the owner settings visit; T007 requires documenting the player updates. The data model and endpoint contract also state the recovery behavior. This resolves the prior finding and its verification condition; no preservation mechanism is needed under the accepted decision.

### Finding 2 — Standalone M3U guide in T007: RESOLVED

T007 now limits the documentation work to the API reference, stream-security feature page, and feature index, and explicitly says not to add a standalone guide (tasks.md:11). This agrees with plan.md:64 and resolves the prior plan/task contradiction. The task remains tied to the accepted playlist and key-lifecycle criteria.

### Decision — Accepted global key revocation: DEFENDED

The product decision is explicit in the handoff and consistently represented in the plan, tasks, data model, and M3U contract. The replacement key becomes available through the owner's settings page, Admin force-rotation remains available without exposing the key, and configured players must be updated. The planned lifecycle test verifies that old keys stop working and owner recovery succeeds without a decryption error. No new issue found in this trade-off.

### Decision — Acceptance-criteria coverage and sequencing: DEFENDED

The revised task table still maps all 002 Story 6 AC-1–7 and 003 Story 8 AC-1–5 to tasks. The new recovery behavior is assigned to the key service, lifecycle tests, owner settings, and documentation. No task implements an item from Not doing, and no new dependency or unrelated repair was added. The key storage and authorization risks remain early in the sequence.

## Cut list

Fewer than three new cut candidates. The pass 1 cut is resolved: T007 no longer includes the standalone guide, whose annual synchronization cost and lack of a distinct reader need were recorded above. The remaining tasks support approved criteria or the accepted recovery decision; the data model and endpoint contract preserve separate implementation-facing constraints and are not reopened absent new evidence.

## Verdict

**PASS.** Both pass 1 findings are resolved in the revised artifacts, the accepted `AUTH_SECRET` recovery behavior has planned implementation and test coverage, and this revision introduces no new material issue. No constitution conflict found.
