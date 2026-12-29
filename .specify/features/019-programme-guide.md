# Feature Specification: Programme Guide — Now/Next Lines, Channel Detail and Player Sheet

**Feature ID**: `019-programme-guide`
**Created**: 2026-12-28
**Status**: In Progress
**Version**: 1.2
**Dependencies**: SPEC-001 (Tuner Management), SPEC-002 (Channel Streaming), SPEC-003 (User Authentication), SPEC-012 (Channel Favorites and Organization)

---

## Problem Statement

HD Homey shows channels and streams, but nothing says what is on now or what is next. The owner asked for "a new spec/feature for the program guide data and display" on this basis: immediate channel lists, guide data loaded deferred via a separate endpoint, and now/next lines on the existing channel lists and the web favourites home. This spec covers that first slice and the channel-detail slice that follows it: rich on-now detail (synopsis, episode, genre, poster), progress from start/stop, and a bounded up-next-tonight list for a single channel on its web detail page, plus a text-first guide sheet in the Android TV player. It does not add a guide page, a full or multi-day grid, a timeline strip, a stored programme database, or recording.

## Done when

An authenticated user opens any existing channel list or the web favourites home and the list appears immediately without waiting on SiliconDust, then shows the current and next programme title for each matched channel — with progress and rollover computed locally from supplied start/stop times, tap-to-watch unchanged, and a guide outage leaving the full list usable with no lines; a matched channel's web detail page additionally shows its rich on-now panel (poster or designed placeholder, synopsis/episode/genre, progress, bounded up-next-tonight list) above the unchanged Channel Information and Stream URL cards, the Android TV player shows the text guide sheet while controls are shown, and channels with no guide match show no panel or sheet and behave exactly as before.

---

## Functional Requirements

- **FR-001**: Existing channel lists (web and Android) and the web channel detail page MUST render immediately without waiting for guide data; guide data loads deferred, after the list or page.
- **FR-002**: The server MUST provide guide data through separate deferred endpoints, consumed identically by web and Android, and every guide endpoint MUST require the same authenticated session as the channel lists. Channel-detail guide data MUST be served from the same server in-memory cache as the list data (FR-004, FR-007).
- **FR-003**: Each channel with a guide match MUST show its currently airing programme and its next programme on the existing channel lists and on the web favourites home (unchanged from the first slice). On the web channel detail page the matched channel MUST additionally show a guide panel above the existing Channel Information and Stream URL cards — those cards stay unchanged — containing the rich on-now programme (FR-005), its progress (FR-006), and a bounded up-next-tonight list for that channel only. On the Android TV player the matched channel MUST show the guide as a sheet over the video while the player controls are shown; the sheet is text-first and no poster is required there, and it hides with the controls.
- **FR-004**: The server MUST fetch guide data live from the SiliconDust Guide API on demand, with no stored programme database, no background collection job, and no recording; parsed programmes MUST be retained only in the server in-memory cache (FR-007), which is the data source for both the lists and channel detail, and `DeviceAuth` MUST be read from a tuner by the server for each upstream fetch and MUST never be sent to clients.
- **FR-005**: Each now/next entry returned MUST carry the programme title and its start and stop times. The on-now programme used in channel detail MUST additionally carry, when supplied upstream: episode number and episode title, synopsis, genre (the Guide API `Filter` values), and poster (`ImageURL`). Each up-next-tonight entry MUST carry the programme title and its start and stop times.
- **FR-006**: Clients MUST be able to compute progress through the current programme and roll over to the next programme from the supplied start/stop times without a new request at the programme boundary, wherever progress is shown — list lines, the web detail panel, and the Android player sheet.
- **FR-007**: Guide responses MUST be cached in layers — server in-memory cache defaulting to around 30 minutes and browser cache defaulting to around 10 minutes — and both durations MUST be tunable constants. The server cache MUST retain the parsed programmes for each channel from the fetched window (not only the now/next pair), so the single-channel tonight list is served from the same cache with no programme database.
- **FR-008**: If the upstream guide fetch fails, is slow, or returns no match for a channel, that channel MUST show no guide lines and the list MUST remain fully usable; on the web detail page the panel MUST simply be absent with the existing cards unchanged, and in the Android player the sheet MUST simply be absent with playback and controls unchanged; no page or playback may be blocked or broken by guide data.
- **FR-009**: Tap-to-watch behaviour MUST be unchanged: activating a channel watches it exactly as before this feature, and Android player control behaviour MUST be unchanged by the guide sheet.
- **FR-010**: The web detail poster MUST use the programme poster URL when one is supplied and loads successfully; when the poster URL is missing or empty, or the image fails to load, the panel MUST render a designed placeholder showing the programme title instead — never a broken image, a broken layout, or a blocked page. This fallback is web-detail behaviour; the Android sheet needs no poster (FR-003).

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
- [ ] **AC-009**: Given a recorded Guide API sample fixture whose on-now programme contains `EpisodeNumber`, `EpisodeTitle`, `Synopsis`, `Filter`, and `ImageURL`, when channel-detail guide data is served, then the on-now entry carries the episode number/title, synopsis, genre/filter values, and poster URL mapped from the fixture, while list now/next entries still carry title, start time, and stop time. Verification: `npm test` (run in `apps/web`) with a rich-field fixture asserting the detail entry shape keyed by guide number.
- [ ] **AC-010**: Given a matched channel with rich-field fixture data, when the web channel detail page (`/tuners/[id]/channel/[channel_id]`) loads, then a guide panel appears above the Channel Information and Stream URL cards showing the on-now title, episode number/title, synopsis, genre, start–stop times, and progress, and both existing cards render unchanged. Verification: `npm test` (run in `apps/web`) rendering the channel detail page with fixture guide data.
- [ ] **AC-011**: Given an on-now programme whose poster URL is null, missing, or empty, when the web detail panel renders, then a designed placeholder showing the programme title is displayed instead of an image, with no broken-image element and the panel and page fully usable. Verification: `npm test` (run in `apps/web`) with a poster-less fixture.
- [ ] **AC-012**: Given an on-now programme with a poster URL whose image load fails, when the web detail panel renders, then the same programme-title placeholder replaces the image and no broken image or blocked page results. Verification: `npm test` (run in `apps/web`) simulating an image load error.
- [ ] **AC-013**: Given a fixture with a current programme and more later-tonight programmes for the same channel than the bound constant (plus a next-day programme for that channel), when the web detail panel renders, then it shows at most the bound number of entries in chronological order — title and start time, beginning with the immediate next programme — excluding the next-day programme, and serving the detail makes no additional upstream fetch while the server cache is fresh. Verification: `npm test` (run in `apps/web`) with a counting fake upstream and the bound constant imported at its default.
- [ ] **AC-014**: Given a channel with no guide match (separately, a failing guide fetch), when the web channel detail page loads, then no guide panel is shown, the existing Channel Information and Stream URL cards render exactly as before, and no error blocks the page. Verification: `npm test` (run in `apps/web`) rendering the detail page with absent/failing guide data.
- [ ] **AC-015**: Given the Android TV player playing a matched channel with rich-field fixture data, when the player controls are shown, then a text-first guide sheet over the video shows the on-now title, episode, synopsis, genre, and times plus the next programme (no poster required); when the controls hide, the sheet hides with them; and with no guide match no sheet appears and controls/playback are unchanged. Verification: `./gradlew testDebug` (run in `apps/android`) with player-sheet tests, plus `./gradlew :app:testDebugUnitTest --tests '*TvScreenshotCaptureTest*' --no-daemon` (run in `apps/android`) reviewed for the sheet over video with controls visible.
- [ ] **AC-016**: Given the channel-detail slice implemented, when the first-slice list behaviour is re-run, then AC-001–AC-008 still pass unchanged (immediate lists, deferred now/next shape, credential secrecy, caching, favourites lines, local rollover, authentication, tap-to-watch). Verification: `npm test` (run in `apps/web`) and `./gradlew testDebug` (run in `apps/android`) all passing.

---

## Not doing

Explicitly excluded, so nobody downstream adds them back:

- ❌ **Full programme grid UI** — no time-grid guide page or multi-hour listings view
- ❌ **Background XMLTV collection** — no scheduled/bulk download job; the XMLTV API is not used in this slice
- ❌ **Storing programmes** — no programme tables, migrations, or persisted listings database
- ❌ **Recording/DVR** — no recording rules, scheduling, or recorded-programme playback
- ❌ **Listings beyond now/next elsewhere** — no multi-channel or multi-day schedules, search, or recommendations; the only exception is the single channel's bounded up-next-tonight list on its own web detail page
- ❌ **Subscription dependence** — this slice MUST work within the free now/next window; the 14-day DVR window is not required
- ❌ **Changing tap-to-watch or streaming behaviour** — activation, playback, and player controls stay exactly as they are
- ❌ **Timeline-strip design** — explicitly deferred; no horizontal timeline strip on the web detail page or the Android player in this slice
- ❌ **Poster artwork in the Android player sheet** — the sheet is text-first in this slice; no poster is required or added there

---

## Edge Cases

- **Channel with no guide match**: the channel shows no guide lines; its number, name, and watch action are unchanged.
- **SiliconDust cloud or tuner unreachable/slow**: lists load and remain fully usable with no guide lines; lines may appear on a later load subject to the cache rules in FR-007.
- **Programme ends while the page is open**: displayed now/next lines roll over locally from the supplied times (FR-006) without waiting for a refresh.
- **Poster missing or failing to load (web detail)**: the panel shows the designed programme-title placeholder (FR-010); the rest of the panel and page are unaffected.
- **Rich fields absent on a matched programme**: fields not supplied upstream (e.g. no episode or synopsis) are omitted from the panel/sheet; supplied fields still show and the layout does not break.
- **No later programme tonight**: the panel shows the on-now programme (and next programme if any) with no tonight entries; no error is shown.
- **No guide match on detail/player**: the web detail page is exactly today's page with no panel, and the Android player shows no sheet (FR-008).

---

## Open Questions

Premises verified from the issue #77 live probe (FLEX 4K, 68 channels) and SiliconDust's published docs; unsettled items are recorded here rather than specified around.

**Verified for this slice:**

- Guide API (`GET /api/guide`) returns channels keyed directly by `GuideNumber` with per-programme `StartTime`, `EndTime`, and `Title` (probe: 2,286 programmes in a 24h window; docs parameters `Start`, `Duration`, `Channel`). Matching by guide number needs no fuzzy name matching.
- The free account window is about 2 days (probe at +7d/+13d returned HTTP 400), which covers now/next for this slice without a subscription.
- Guide API per-programme rich fields (SiliconDust Guide API Guide wiki, result-format example; corroborated by the issue #77 probe): `EpisodeNumber`, `EpisodeTitle`, `Synopsis`, `SeriesID`, programme poster `ImageURL`, and `Filter` (example value `"Drama"`), alongside `StartTime`/`EndTime`/`Title`. The channel-level `ImageURL` in the same payload is channel artwork, not the programme poster this slice uses.

**Resolved — owner decisions, 2026-12-28:**

- **Terms for per-load Guide API use (owner decision: "Keep Guide API per load")**: per-load Guide API use is accepted for this slice because nothing is stored — the slice fetches live on demand with layered caches and keeps no programme database (FR-004, FR-007). SiliconDust's Guide API docs say "Do not use this API to bulk download guide data" and direct apps maintaining guide data to XMLTV. Owner basis, verbatim: "Let's go with the Guide API for now as we are not "storing" it (yet anyways)".
- **ATSC 1.0/3.0 duplicates (owner decision: "Same listings on both numbers")**: ATSC 1.0/3.0 duplicate numbers showing the same listings is accepted for this slice. The probe found 4 duplicated XMLTV station IDs (likely simulcasts); this slice matches by `GuideNumber`, so the same listings show under both numbers and no deduplication is required.
- **Constitution conflict**: resolved by amending `.specify/memory/constitution.md`, following the SPEC-015 Video Quality Analytics precedent — the "EPG/Program Guide Integration — No TV guide" out-of-scope line is now struck through as *(now in-scope via Programme Guide feature)* (constitution v1.2.0).
- **Channel-detail surfaces (owner decision)** — verbatim: "I think that feels right, and I like the richer detail, maybe with a failover image if the image is missing or won't load?" affirming the web detail panel plus the Android TV player sheet with richer detail retained. Web: panel above the unchanged Channel Information and Stream URL cards, with on-now synopsis/episode/genre/poster, progress from start/stop, and a bounded up-next-tonight list for that channel. Android TV: sheet over the video when controls are shown, text-first, no poster required there.
- **Poster fallback (owner decision)**: poster artwork comes from the programme `ImageURL` and MUST fall back to a designed placeholder (e.g. gradient with the programme title) when missing or failing to load — never a broken image, broken layout, or blocked page (FR-010).
- **No-match and scope limits (owner decision)**: no-match channels keep today's detail page with the panel simply absent (likewise no sheet in the player); the timeline-strip design is explicitly deferred (see Not doing); still no stored programme database, background job, or recording — the server in-memory cache retaining parsed programmes is the data source for both lists and detail.

**Unsettled — recorded as premises for implementation to verify; do not treat as settled behaviour:**

- **Multiple tuners**: docs state `DeviceAuth` is the concatenation of all tuners; the probe covered a single tuner only, so multi-tuner concatenation is untested live.
- **Latency**: tuner read plus cloud call latency is unmeasured (probe recorded acceptance, not timings). This spec assumes no figure; FR-001/FR-008 degradation covers slow upstream behaviour.
- **Rich-field presence and `Filter` semantics**: the docs show one example programme; whether `EpisodeNumber`/`EpisodeTitle`/`Synopsis`/`Filter`/poster `ImageURL` are present on every programme (films, live sport) is unverified, and `Filter` is documented only by example (`["Drama"]`). This spec therefore requires graceful omission/fallback when fields are absent (FR-005, FR-008, FR-010) and treats `Filter` values as the displayed genre without interpreting the wider taxonomy; implementation should verify against a live/recorded sample.
- **Tonight bound value**: "bounded up-next-tonight" is specified as a finite bound for the one channel (FR-003, AC-013) following the tunable-constant pattern of FR-007; the exact default count/horizon and whether the retained fetched window (currently the fetch-window constants in server code) always reaches end-of-tonight are implementation constants to verify, not owner-set numbers. No new upstream window is specified.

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

**Version**: 1.2 | **Created**: 2026-12-28 | **Last Updated**: 2026-12-28 | **Status**: In Progress
