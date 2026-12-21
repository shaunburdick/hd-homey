# Spec Changelog

## 013-android-app — v1.6 — 2026-12-20

**Why**: Four deferred Android capabilities are now required: an account screen with sign-out, hiding and unhiding channels, current-tuner channel search, and an offline channel-list cache. Hidden state persists through the server channel-preferences API contract owned by SPEC-012, which is extended to accept hidden-state updates using its favorite/hidden transition rules. The offline cache is read-only metadata scoped per server and per signed-in user, cleared on sign out, so live streaming still requires the server; search is scoped to the tuner on screen rather than all tuners.

**Changed**: +1 / ~3 / −0 FRs — FR-047 (added); FR-009 (rewritten — account screen and Sign out clearing the active server's stored authentication), FR-026 (rewritten — hidden channels can be revealed and unhidden and hidden state persists per user through the extended channel-preferences API owned by SPEC-012), FR-027 (rewritten — search filters only the tuner currently shown by channel number and name). AC-001…AC-004 (added).

## 012-channel-favorites — v1.2 — 2026-12-20

**Why**: The channel-preferences API accepted favorite updates only, so hidden state set in the web app could not be stored through the API used by other clients. The existing favorite/hidden transition rules apply to hidden-state updates too.

**Changed**: +1 / ~0 / −0 FRs — FR-015 (added); User Story 2 acceptance scenario for hidden-state updates through the channel-preferences API (added).
