# Spec Amendment Changelog

## 2026-12-10 — Gate 1 re-review revision

- Defined the successful player authorization boundary in `002-channel-streaming`: the long-lived per-user key alone authorizes playlist and stream requests, while a valid existing 12-hour token remains accepted for streams through the same credential input; requests without a valid credential are rejected.
- Clarified in `003-user-authentication` that users can view/rotate only their own key and Admins can force another user's key to rotate without viewing it.
- Removed redundant product-summary text from both Done-when sections and removed the speculative playlist download/export question.
- Reconciled `003-user-authentication` with the constitution's Better-Auth/scrypt contract without changing the constitution.
- Left playlist membership, key storage/protection mechanics, and whether the same playlist entry can start a new playback session after 12 hours for the architect handoff.

## 2026-12-10 — Gate 1 draft for issue #40, item 1

- Drafted M3U playlist behavior in `.specify/features/002-channel-streaming.md`; that spec owns playlist contents and proxy stream URLs.
- Added the Settings playlist-key requirement to `.specify/features/003-user-authentication.md`; that spec owns the key's presence in admin Settings.
- Left key scope, storage/protection, lifecycle, and the interaction between playlist access and stream authorization open for Gate 1 and architect review.
- Excluded HDHomeRun emulation (issue #40, item 2).

## 2026-12-10 — Gate 1 revision

- Recorded the approved per-user key scope, missing/invalid-key rejection, user self-service rotation, and Admin-forced rotation in the existing authentication spec.
- Added the observable requirement that playlist playback continues beyond the existing 12-hour stream-link expiry; playback-extension, key-storage, and stream-authorization mechanics remain undecided.
- Removed duplicate playlist FRs from the streaming spec; its acceptance criteria remain the behavior source.
