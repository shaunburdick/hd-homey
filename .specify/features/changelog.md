# Spec Changelog

## 019-program-guide — v1.2 implemented — 2026-12-28

**Why**: The channel-detail slice specified in v1.2 is implemented and verified: web detail panel with poster placeholder fallback and bounded up-next-tonight list, plus the Android TV player text guide sheet. The tonight bound chosen at implementation is `GUIDE_TONIGHT_LIMIT = 5` programs starting before local midnight (tunable constant in `apps/web/src/lib/guide/server.ts`). SPEC-019 status is Complete; AC-009–AC-016 checked. American spelling applied tree-wide, including this spec's file name.

## 019-program-guide — v1.2 — 2026-12-28

**Why**: The owner affirmed the channel-detail direction — verbatim: "I think that feels right, and I like the richer detail, maybe with a failover image if the image is missing or won't load?" — a web guide panel plus an Android TV player sheet, richer detail retained, with a designed poster fallback.

**Changed**: FR-001–FR-009 amended in place to extend the first slice to channel detail (net +1 FR: 9 → 10 with new FR-010 poster fallback; no duplicate FRs appended for surfaces already covered by FR-003/FR-005/FR-007/FR-008). AC-001–AC-008 unchanged; +8 ACs (AC total 8 → 16): AC-009 rich-field fixture shape, AC-010 web detail panel above unchanged cards, AC-011/AC-012 poster placeholder for missing URL and load error, AC-013 bounded single-channel tonight list from cache, AC-014 no-match/failure absence on the detail page, AC-015 Android sheet with controls, AC-016 first-slice list regression. Not doing: "Listings beyond now/next" narrowed to a single-channel tonight exception on the web detail page; timeline-strip design and Android sheet poster added as explicitly deferred. Rich-field names verified from SiliconDust's Guide API Guide result-format example (`EpisodeNumber`, `EpisodeTitle`, `Synopsis`, `Filter`, program `ImageURL`), corroborated by the issue #77 probe; `Filter` semantics, per-program field presence, exact tonight bound, and retained-window horizon recorded as unsettled premises. No product code changed.

## 019-program-guide — v1.1 — 2026-12-28

**Why**: Two Open Questions in SPEC-019 needed owner decisions before implementation: whether per-load Guide API use is acceptable given SiliconDust directs apps maintaining guide data to XMLTV, and whether ATSC 1.0/3.0 duplicate numbers may show the same listings. The owner decided "Keep Guide API per load" — "Let's go with the Guide API for now as we are not "storing" it (yet anyways)" — and "Same listings on both numbers". The constitution's "EPG/Program Guide Integration — No TV guide" out-of-scope line contradicted SPEC-019 and was amended following the SPEC-015 Video Quality Analytics precedent (constitution v1.2.0).

**Changed**: Open Questions only; no functional requirements or acceptance criteria changed. The Guide API terms and ATSC 1.0/3.0 duplicates items moved from unsettled to resolved owner decisions (per-load use accepted for this slice because nothing is stored; duplicate numbers showing the same listings accepted, matching by `GuideNumber`), and the constitution-conflict item is recorded as resolved by the v1.2.0 amendment. Multiple-tuner `DeviceAuth` concatenation and unmeasured latency remain recorded as unsettled premises for implementation to verify, unchanged.

## 013-android-app — v1.8 — 2026-12-27

**Why**: Phones and tablets have real keyboards, so forcing them through TV pairing (enter a code in a browser, or tap through to the pairing page) is slow when a standard username/password sign-in is faster there. TV onboarding stays exactly as it was — typing on a remote is still painful, so TV keeps QR/device-code pairing. Owner-confirmed layout: shared server entry, branch at the sign-in step, manual URL entry only for now, token storage unchanged in this work with encryption handled separately.

**Changed**: ~3 FRs / +4 ACs — FR-006/FR-007 scoped to TV devices; FR-008 rewritten from "username/password authentication as fallback" to the non-TV onboarding method against the existing `POST /api/auth/sign-in/username`, with the password itself never persisted (only the resulting session, per FR-009). Story 4's prose "easier" criterion replaced with route assertions; AC-008…AC-011 added (route taken per device type, successful non-TV sign-in reaches the channel list with no password stored, failed sign-in stays on the form with an error and the username retained, TV pairing unchanged). Server entry (FR-012) and token storage (FR-009/NFR-013) unchanged; no QR-scan/discovery or storage-encryption requirements added to this change.

## 013-android-app — v1.7 — 2026-12-21

**Why**: The Android app's first tester distribution is a versioned GitHub prerelease APK. The user also asked for a TV Remote-only validation pass over all user-facing flows before touch-driven validation and screenshot review for every screen and its applicable key states.

**Changed**: +3 FRs / +3 ACs — FR-048/AC-005 define a TV Remote-only pass covering pairing/connection, server list, channel browsing and controls, account/sign-out, and playback, including applicable loading, empty, error, and offline states. FR-049/AC-006 require screenshots of every screen and its applicable key states for the initial preview and every material UI update, reviewed by the assistant. FR-050/AC-007 establish the versioned GitHub prerelease APK as the first tester distribution. Clarified Phase 1 distribution as a GitHub prerelease and excluded Play Store preparation/publishing from this preview.

**Gate 1 revision**: Applied the product-owner answers on TV Remote-only order, flow/state coverage, screenshot coverage and recurrence; recorded the assistant as reviewer per the user's request. Removed the duplicate overview “Done when” sentence and the three redundant User Validation checklist bullets; AC-005–AC-007 remain the canonical acceptance criteria.

## 013-android-app — v1.6 — 2026-12-20

**Why**: Four deferred Android capabilities are now required: an account screen with sign-out, hiding and unhiding channels, current-tuner channel search, and an offline channel-list cache. Hidden state persists through the server channel-preferences API contract owned by SPEC-012, which is extended to accept hidden-state updates using its favorite/hidden transition rules. The offline cache is read-only metadata scoped per server and per signed-in user, cleared on sign out, so live streaming still requires the server; search is scoped to the tuner on screen rather than all tuners.

**Changed**: +1 / ~3 / −0 FRs — FR-047 (added); FR-009 (rewritten — account screen and Sign out clearing the active server's stored authentication), FR-026 (rewritten — hidden channels can be revealed and unhidden and hidden state persists per user through the extended channel-preferences API owned by SPEC-012), FR-027 (rewritten — search filters only the tuner currently shown by channel number and name). AC-001…AC-004 (added).

## 012-channel-favorites — v1.2 — 2026-12-20

**Why**: The channel-preferences API accepted favorite updates only, so hidden state set in the web app could not be stored through the API used by other clients. The existing favorite/hidden transition rules apply to hidden-state updates too.

**Changed**: +1 / ~0 / −0 FRs — FR-015 (added); User Story 2 acceptance scenario for hidden-state updates through the channel-preferences API (added).
