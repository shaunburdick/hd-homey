# Spec Changelog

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
