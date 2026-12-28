# Feature Specification: Programme Guide — Now/Next Lines (First Slice)

**Feature ID**: `019-programme-guide`
**Created**: 2026-12-28
**Status**: Complete
**Version**: 1.1
**Dependencies**: SPEC-001 (Tuner Management), SPEC-002 (Channel Streaming), SPEC-003 (User Authentication), SPEC-012 (Channel Favorites and Organization)

---

## Problem Statement

HD Homey shows channels and streams, but nothing says what is on now or what is next. The owner asked for "a new spec/feature for the program guide data and display" on this basis: immediate channel lists, guide data loaded deferred via a separate endpoint, and now/next lines on the existing channel lists and the web favourites home. This spec covers that first slice only: current and next programme titles on lists the app already has, fetched live on demand. It does not add a guide page, a stored programme database, or recording.

## Done when

An authenticated user opens any existing channel list or the web favourites home and the list appears immediately without waiting on SiliconDust, then shows the current and next programme title for each matched channel — with progress and rollover computed locally from supplied start/stop times, tap-to-watch unchanged, and a guide outage leaving the full list usable with no lines.

---

## Functional Requirements

- **FR-001**: Existing channel lists (web and Android) MUST render immediately without waiting for guide data; guide data loads deferred, after the list.
- **FR-002**: The server MUST provide guide data through a separate deferred now/next endpoint, consumed identically by web and Android, and the endpoint MUST require the same authenticated session as the channel lists.
- **FR-003**: Each channel with a guide match MUST show its currently airing programme and its next programme on the existing channel lists and on the web favourites home.
- **FR-004**: The server MUST fetch guide data live from the SiliconDust Guide API on demand, with no stored programme database and no background collection job; `DeviceAuth` MUST be read from a tuner by the server for each upstream fetch and MUST never be sent to clients.
- **FR-005**: Each now/next entry returned MUST carry the programme title and its start and stop times.
- **FR-006**: Clients MUST be able to compute progress through the current programme and roll over to the next programme from the supplied start/stop times without a new request at the programme boundary.
- **FR-007**: Guide responses MUST be cached in layers — server in-memory cache defaulting to around 30 minutes and browser cache defaulting to around 10 minutes — and both durations MUST be tunable constants.
- **FR-008**: If the upstream guide fetch fails, is slow, or returns no match for a channel, that channel MUST show no guide lines and the list MUST remain fully usable; no page may be blocked or broken by guide data.
- **FR-009**: Tap-to-watch behaviour MUST be unchanged: activating a channel watches it exactly as before this feature.

---

## Acceptance Criteria

- [x] **AC-001**: Given the deferred guide request is delayed or failing, when a channel list loads, then all channels render with working watch actions and no guide lines. Verification: `npm test` (run in `apps/web`) includes a case with the guide fetch mocked to fail/time out asserting list content and watch actions present.
- [x] **AC-002**: Given a recorded Guide API sample, when the deferred endpoint responds, then each matched channel entry contains now and next objects each with title, start time, and stop time. Verification: `npm test` (run in `apps/web`) with a recorded-sample fixture asserting the entry shape keyed by guide number.
- [x] **AC-003**: Given a fixture `DeviceAuth` value used upstream, when the deferred endpoint responds, then neither the response body nor headers contain that value. Verification: `npm test` (run in `apps/web`) asserting the credential string is absent from body and headers.
- [x] **AC-004**: Given two guide requests within the server cache window, when the second request is served, then the upstream Guide API is fetched once. Verification: `npm test` (run in `apps/web`) with a counting fake upstream and the cache constant at its default.
- [x] **AC-005**: Given a favourited channel with a guide match, when the web favourites home loads and guide data arrives, then that channel shows its now/next lines. Verification: `npm test` (run in `apps/web`) rendering the favourites home with fixture guide data.
- [x] **AC-006**: Given now/next entries with stop/start times straddling a programme boundary, when local time passes the boundary with no new request, then the displayed current programme becomes the former next programme. Verification: `npm test` (run in `apps/web`) with fake timers advancing past the boundary.
- [x] **AC-007**: Given no authenticated session, when the deferred guide endpoint is requested, then access is rejected the same way as other protected routes. Verification: `curl -i <deferred guide endpoint>` without a session returns the proxy's unauthenticated response (redirect/401), not guide data.
- [x] **AC-008**: Given existing watch behaviour, when a channel is activated on a list showing guide lines, then it watches exactly as before. Verification: `npm test` (run in `apps/web`) — existing channel/watch tests still pass, plus Android `./gradlew testDebug` (run in `apps/android`) for the Android channel list.

---

## Not doing

Explicitly excluded from this slice, so nobody downstream adds them back:

- ❌ **Full programme grid UI** — no time-grid guide page or multi-hour listings view
- ❌ **Background XMLTV collection** — no scheduled/bulk download job; the XMLTV API is not used in this slice
- ❌ **Storing programmes** — no programme tables, migrations, or persisted listings database
- ❌ **Recording/DVR** — no recording rules, scheduling, or recorded-programme playback
- ❌ **Listings beyond now/next** — no later-today or multi-day schedules, search, or recommendations
- ❌ **Subscription dependence** — this slice MUST work within the free now/next window; the 14-day DVR window is not required
- ❌ **Changing tap-to-watch or streaming behaviour** — activation and playback stay exactly as they are

---

## Edge Cases

- **Channel with no guide match**: the channel shows no guide lines; its number, name, and watch action are unchanged.
- **SiliconDust cloud or tuner unreachable/slow**: lists load and remain fully usable with no guide lines; lines may appear on a later load subject to the cache rules in FR-007.
- **Programme ends while the page is open**: displayed now/next lines roll over locally from the supplied times (FR-006) without waiting for a refresh.

---

## Open Questions

Premises verified from the issue #77 live probe (FLEX 4K, 68 channels) and SiliconDust's published docs; unsettled items are recorded here rather than specified around.

**Verified for this slice:**

- Guide API (`GET /api/guide`) returns channels keyed directly by `GuideNumber` with per-programme `StartTime`, `EndTime`, and `Title` (probe: 2,286 programmes in a 24h window; docs parameters `Start`, `Duration`, `Channel`). Matching by guide number needs no fuzzy name matching.
- The free account window is about 2 days (probe at +7d/+13d returned HTTP 400), which covers now/next for this slice without a subscription.

**Resolved — owner decisions, 2026-12-28:**

- **Terms for per-load Guide API use (owner decision: "Keep Guide API per load")**: per-load Guide API use is accepted for this slice because nothing is stored — the slice fetches live on demand with layered caches and keeps no programme database (FR-004, FR-007). SiliconDust's Guide API docs say "Do not use this API to bulk download guide data" and direct apps maintaining guide data to XMLTV. Owner basis, verbatim: "Let's go with the Guide API for now as we are not "storing" it (yet anyways)".
- **ATSC 1.0/3.0 duplicates (owner decision: "Same listings on both numbers")**: ATSC 1.0/3.0 duplicate numbers showing the same listings is accepted for this slice. The probe found 4 duplicated XMLTV station IDs (likely simulcasts); this slice matches by `GuideNumber`, so the same listings show under both numbers and no deduplication is required.
- **Constitution conflict**: resolved by amending `.specify/memory/constitution.md`, following the SPEC-015 Video Quality Analytics precedent — the "EPG/Program Guide Integration — No TV guide" out-of-scope line is now struck through as *(now in-scope via Programme Guide feature)* (constitution v1.2.0).

**Unsettled — recorded as premises for implementation to verify; do not treat as settled behaviour:**

- **Multiple tuners**: docs state `DeviceAuth` is the concatenation of all tuners; the probe covered a single tuner only, so multi-tuner concatenation is untested live.
- **Latency**: tuner read plus cloud call latency is unmeasured (probe recorded acceptance, not timings). This spec assumes no figure; FR-001/FR-008 degradation covers slow upstream behaviour.

---

## Dependencies

**Depends On**: SPEC-001 (tuners/channels exist to label), SPEC-002 (existing channel lists and watch flow), SPEC-003 (authenticated sessions), SPEC-012 (favourites home and channel organisation).

**Does Not Block**: No other spec depends on this slice.

---

## References

- Issue #77 and its live-probe comment: https://github.com/shaunburdick/hd-homey/issues/77
- Guide API: https://github.com/Silicondust/documentation/wiki/Guide-API-Guide
- XMLTV Guide Data: https://github.com/Silicondust/documentation/wiki/XMLTV-Guide-Data
- HTTP API: https://info.hdhomerun.com/info/http_api

---

**Version**: 1.1 | **Created**: 2026-12-28 | **Last Updated**: 2026-12-28 | **Status**: Complete
