# Tasks: M3U Playlist for All Stations

Implementation is not approved by this draft. Start only after Gate 2 passes and the user approves the plan and tasks.

- [x] T001 Add the `playlist_keys` Drizzle table and SQL migration with one nullable-by-absence row per existing user, unique key digest, encrypted key envelope, and `user_id` ownership constraint. Verify migration against a database with existing users (003 FR-026; 003 Story 8 AC-1–3).
- [x] T002 Implement the playlist-key service: generate a long-lived random key, derive separate lookup/encryption keys from `AUTH_SECRET`, encrypt for owner display, find by keyed digest, reject inactive/deleted owners, and replace the old key on rotation without returning another user's value. A missing key row or envelope that cannot be decrypted must be replaced with a fresh key on owner settings access, not surfaced as an error (003 FR-026; 003 Story 8 AC-1–5).
- [x] T003 Add lifecycle tests for persisted owner key retrieval, successful decryption after reload, rotation invalidating the old key, digest lookup rejecting unknown keys, and no plaintext persisted. Change `AUTH_SECRET`, prove old keys stop authorizing, then prove a missing or undecryptable key is automatically replaced with a fresh usable key rather than producing a user-facing error (003 Story 8 AC-1–3). These catch regressions in the new key-storage behavior that the existing stream-token tests do not cover.
- [x] T004 Update raw stream credential validation so the existing `token` input accepts either the current resource-bound 12-hour HMAC token or a valid per-user playlist key, while rejecting missing, invalid, expired, and resource-mismatched credentials. Test both supported credential types and verify an admitted stream is not cut off at the 12-hour boundary (002 Story 6 AC-4, AC-6, AC-7).
- [x] T005 Add `GET /api/channels/playlist.m3u` as a session-independent, key-validated route; emit the agreed M3U shape and absolute proxy URLs for active, non-deleted tuner/channel membership in deterministic guide-number order, including channels hidden only in user preferences. Test valid playlist access, missing/invalid-key rejection, and that each entry requests the HD Homey proxy (002 Story 6 AC-1–3, AC-5).
- [x] T006 Add the all-role `/settings/playlist-key` page and navigation entry for owner view/rotation, plus an Admin-only force-rotate action on user management that never returns the target key. Test that owners can view/rotate their own key, other-user viewing is rejected for all roles, non-admin cross-user rotation is rejected, an Admin's force rotation invalidates the old key without exposing the new one, and an owner settings visit after `AUTH_SECRET` changes displays a fresh key without an error (003 Story 8 AC-1–5).
- [x] T007 Update the API reference, stream-security feature page, and feature index to answer how an external player imports the playlist, which credential appears in the playlist and stream URLs, how rotation/expiry affect playback, and how to recover after `AUTH_SECRET` changes. Explain that all configured players need the replacement key. Do not add a standalone guide (002 Story 6 AC-1–7; 003 Story 8 AC-1–5).

## Acceptance-criteria coverage

| Acceptance criterion | Task |
|---|---|
| 002 Story 6 AC-1 — valid M3U represents the unified channel list | T005 |
| 002 Story 6 AC-2 — entries point to HD Homey proxy streams | T005 |
| 002 Story 6 AC-3 — valid per-user key alone authorizes playlist | T005 |
| 002 Story 6 AC-4 — key or existing 12-hour token uses the same stream credential input | T004 |
| 002 Story 6 AC-5 — playlist without a valid key is rejected | T005 |
| 002 Story 6 AC-6 — stream without either valid credential is rejected | T004 |
| 002 Story 6 AC-7 — active playback continues past 12-hour expiry | T004 |
| 003 Story 8 AC-1 — signed-in user can view their own key | T002, T006 |
| 003 Story 8 AC-2 — owner rotation replaces and invalidates the old key | T002, T003, T006 |
| 003 Story 8 AC-3 — Admin can force-rotate another key without viewing it | T002, T003, T006 |
| 003 Story 8 AC-4 — user cannot view another user's key | T002, T006 |
| 003 Story 8 AC-5 — non-admin cannot rotate another user's key | T002, T006 |
