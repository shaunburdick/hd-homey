# Plan: M3U Playlist for All Stations

**Status:** Draft for Gate 2 review. This plan does not authorize implementation; wait for Gate 2 and user approval.

## Scope and context

Deliver issue #40, item 1 by amending the existing channel-streaming and authentication features. The playlist is for external players, so its playlist URL and each entry must work without a browser session. Keep HDHomeRun emulation (issue #40, item 2), unrelated repairs, and a standalone feature spec out of this change.

Relevant implementation surfaces are the stream handler at `apps/web/src/app/(protected)/tuners/[id]/channel/[channel_id]/stream/route.tsx`, route exemptions in `apps/web/src/proxy.ts`, the existing HMAC token utility at `apps/web/src/lib/stream-token.ts`, the Drizzle schema and SQL migrations under `apps/web/`, the protected Settings and user-detail pages, and the API/stream-security docs.

## Decisions

### Per-user key storage and management

Create one random 32-byte URL-safe key per user on first access to their key settings. Store it in a new `playlist_keys` table with `user_id` as its primary key and foreign key, a unique keyed digest for lookup, and an authenticated-encryption envelope for owner-only display. Derive separate lookup and encryption keys from the existing required `AUTH_SECRET` with distinct purposes; use Node's built-in crypto rather than adding a dependency. Never store or log the plaintext key. Existing users receive a key lazily when they first visit the settings page or are force-rotated.

Show and rotate the signed-in user's key at `/settings/playlist-key`, linked for all roles. The server action identifies the owner from the session; it does not accept a user ID for owner operations. Admins may force-rotate another user's key from that user's existing management page, but that operation returns no key value. Both operations replace the digest and encrypted value, so the prior key is rejected immediately. A key lookup must also reject inactive or soft-deleted owners, preserving the existing account-access boundary.

Choose a separate table over adding credential fields to Better-Auth's user record: this keeps key material out of auth-user/session shapes. Choose encrypted storage plus a keyed digest over plaintext storage or hash-only storage: encryption permits the owner to view the same key later, while the digest supports indexed validation without decrypting every user's key. Do not reuse the database-resident stream-signing secret as the encryption key; a database-only disclosure must not reveal every playlist key.

The table requires a Drizzle schema entry and an SQL migration, as required by the constitution. Keep the table empty for existing users until their key is first provisioned; do not generate or backfill credentials in the migration. The user accepts that changing `AUTH_SECRET` intentionally revokes every playlist key: existing digests no longer match and their envelopes cannot be decrypted. If a key row is missing or its envelope cannot be decrypted, the owner's next key-settings visit automatically creates and displays a fresh key instead of surfacing an error. An Admin may also force-rotate the key without viewing it; the owner then retrieves the replacement from their own settings page. Every configured player must be updated with the new key.

### Credential input for playlist and streams

Keep the existing `token` query parameter as the single credential input. `GET /api/channels/playlist.m3u?token=<playlist-key>` accepts only a valid per-user key. Each M3U entry points to the existing raw MPEG-TS route with the same `?token=<playlist-key>` value. That stream handler first preserves the current resource-bound, expiring HMAC-token behavior; if that does not validate, it checks whether the same input is a valid per-user key. A valid HMAC token remains limited to its tuner, channel, and 12-hour lifetime. Missing or invalid credentials retain the existing stream handler's 401/403 distinction.

The playlist route is exempted from session enforcement in `proxy.ts` just like the token-authenticated stream routes, and validates its key itself. Do not add a separate `key` parameter, cookie requirement, HTTP Basic/Bearer scheme, or key support to the HLS transcoding routes: a single query parameter can be embedded in the M3U entries and preserves existing stream URLs and players.

### Playlist URL, contents, and membership

Expose `GET /api/channels/playlist.m3u?token=<playlist-key>` as an M3U response with `Content-Type: audio/x-mpegurl; charset=utf-8` and `Cache-Control: no-store`. Emit `#EXTM3U`, then one `#EXTINF:-1,<guideNumber> - <guideName>` line and one absolute HD Homey raw-stream URL for each station. Use the existing proxy-host and base-path configuration so entries work behind the configured host and sub-path deployment. Keep the credential in the query parameter on every entry so the player can request streams without cookies or custom headers.

Use the unified channel-list membership: channels on active, non-deleted tuners that are active and not soft-deleted. Include channels hidden only in a user's presentation preferences; hiding a station does not remove it from the shared lineup. Sort by guide number, then tuner ID and channel ID for deterministic ties. Do not include inactive/deleted channels or stations on inactive/deleted tuners.

Choose a small Extended M3U title line with the guide number and name over player-specific metadata attributes or a vendor-specific playlist format. Do not add a separate download flow or a second playlist format. Reject missing playlist keys with 401 and invalid keys with 403; do not return a playlist or redirect to sign-in.

### Playback after 12 hours

Yes: the same playlist entry can start a new playback session after 12 hours, until its per-user key is rotated or its owner is inactive/deleted. Playlist entries carry the long-lived key, so new requests do not rely on the 12-hour HMAC token; this follows the approved requirement that a key authorizes stream requests and avoids a refresh/token-minting mechanism. Existing direct stream URLs continue to use their current 12-hour token. An already-open stream is not cut off when that token's admission window passes; the proxy checks credentials when the HTTP stream starts and then pipes the response.

Reject generating 12-hour tokens into playlist entries plus adding a refresh route: that would make the same playlist entry fail for a new playback after expiry and add state/refresh behavior not needed by the approved key contract.

## Implementation sequence

1. Add the isolated key table and migration, then implement the key service and prove persistence, owner lookup, rotation, and invalidation.
2. Extend raw-stream authorization to accept the per-user key through `token` while retaining the current signed-token path. Verify both credential types, failures, and uninterrupted streaming.
3. Add the M3U endpoint and its route-level checks for authorization, membership, ordering, response shape, and proxy URLs.
4. Add the owner key-settings page and navigation entry, plus Admin force rotation on user management. Keep all ownership and role decisions server-side.
5. Update the external-player/API and stream-security documentation for playlist setup, key handling, and rotation.

The key storage and stream credential boundary are sequenced before playlist rendering because a mistake there could either expose credentials or let unauthenticated players access streams.

## Constitution and verification

This design uses the existing SQLite/Drizzle and Node crypto stack, keeps client-side checks out of authorization, avoids plaintext secrets, and adds the required migration. No dependency, separate secret setting, or new credential protocol is needed. The external key is deliberately presented in the URL because compatible players must retrieve both the playlist and its stream entries without session cookies; documentation must tell users to treat the URL and playlist as secrets, to rotate a key if it is exposed, and to replace it in every configured player after `AUTH_SECRET` changes.

Implementation verification should include:

- Key lifecycle, owner/admin authorization, and credential-dispatch tests that fail if the new behavior is removed. A lifecycle test must change `AUTH_SECRET`, confirm old keys stop working, and prove that an owner settings visit recovers with a fresh visible key and no user-facing decryption error; also cover the Admin force-rotation recovery path.
- M3U route tests that assert its response format, membership, stable guide-number order, proxy-host/base-path URLs, and rejection of missing or invalid keys.
- A migration check against a database containing existing users, confirming those accounts remain usable and acquire no plaintext key during migration.
- `npm test` and `npm run docs:build` from the repository root.

The docs task answers the external player's question: “Which URL do I add, what credential does the player use, and what happens after expiry, key rotation, or an `AUTH_SECRET` change?” The API reference, stream-security feature page, and feature index are sufficient; no standalone playlist guide or quickstart is needed. A compact `data-model.md` and M3U contract are included because the approved design adds persisted credential state and exposes a player-consumed endpoint. No `research.md` is needed: the plan makes no unverified third-party API claim.
