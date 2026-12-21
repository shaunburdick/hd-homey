# Changelog: 013-android-app

## v1.6 — 2026-12-20

**Why**: Five deferred Android capabilities are now required: channel logos, an account screen with sign-out, hiding and unhiding channels, current-tuner channel search, and an offline channel-list cache. Hiding and unhiding reuse the existing channel preferences contract rather than a new sync mechanism; the offline cache is read-only metadata so live streaming still requires the server; search is scoped to the tuner on screen rather than all tuners. The logo source is left to planning; the requirement is observable logo-or-placeholder display.

**Changed**: +2 / ~3 / −0 FRs — FR-046, FR-047 (added); FR-009 (rewritten — session requirement now includes the account screen and Sign out clearing the stored session), FR-026 (rewritten — hidden channels can be revealed and unhidden and hidden state persists through channel preferences), FR-027 (rewritten — search filters only the tuner currently shown by channel number and name). AC-001…AC-005 (added).
