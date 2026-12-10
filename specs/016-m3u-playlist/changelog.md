# Spec Amendment Changelog

## 2026-12-10 — Gate 1 draft for issue #40, item 1

- Drafted M3U playlist behavior in `.specify/features/002-channel-streaming.md`; that spec owns playlist contents and proxy stream URLs.
- Added the Settings playlist-key requirement to `.specify/features/003-user-authentication.md`; that spec owns the key's presence in admin Settings.
- Left key scope, storage/protection, lifecycle, and the interaction between playlist access and stream authorization open for Gate 1 and architect review.
- Excluded HDHomeRun emulation (issue #40, item 2).

## 2026-12-10 — Gate 1 revision

- Recorded the approved per-user key scope, missing/invalid-key rejection, user self-service rotation, and Admin-forced rotation in the existing authentication spec.
- Added the observable requirement that playlist playback continues beyond the existing 12-hour stream-link expiry; playback-extension, key-storage, and stream-authorization mechanics remain undecided.
- Removed duplicate playlist FRs from the streaming spec; its acceptance criteria remain the behavior source.
