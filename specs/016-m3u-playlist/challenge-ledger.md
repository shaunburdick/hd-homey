Pass 1

## Open findings

### Finding 1 — The playback outcome is not acceptance-tested

The issue asks for a playlist users can use with compatible players, and Story 6 says the playlist is “so that I can use HD Homey's channels in a compatible player” (`.specify/features/002-channel-streaming.md`, lines 89–98). Its criteria establish that the playlist represents the unified list and links to proxy URLs, but do not establish that a player can play those links or keep doing so. The existing stream contract says generated links expire after 12 hours and require the user to revisit a channel page for a new URL (`.specify/features/003-user-authentication.md`, lines 123–130). The draft itself leaves the interaction between playlist access and stream authorization open (002, lines 218–223).

Question for the author: Is re-importing or refreshing the playlist every 12 hours an acceptable user outcome, or must a player keep playing after that period? Add the smallest observable acceptance criterion that settles this; leave the implementation approach open.

### Finding 2 — “Authorized” does not define the playlist-key contract

The new streaming criterion says only “when the request is authorized” and points to the key in the other spec (002, lines 95–99). The new authentication requirement and Done-when say the Admin Settings page provides a key (003, lines 160 and 311–313), but neither says what a client must present or what happens when the key is absent or wrong. “When authorized” therefore assumes the core security behavior instead of making it testable. Key scope and lifecycle are already explicitly unsettled in the handoff (pm-handoff.json, line 17) and 002 (line 221).

Question for the author: What observable access boundary does the approved “playlist key in Settings” direction require—at minimum, should missing or invalid keys be rejected, and who can view or replace the key? Record only the needed user-facing/security outcomes, not a storage design.

## Decisions under challenge

### Playlist membership — current unified channel list

DEFENDED for this draft. Story 6 and FR-010 deliberately define membership as the already specified unified channel list, rather than silently expanding “all stations” to hidden channels, inactive channels, or inactive tuners. That matches the existing Story 4 outcome (“all channels from all active tuners,” 002 lines 60–71), and is a reversible, bounded interpretation. The open question at 002 line 220 is appropriate for later confirmation if the product intends a broader list.

## Cut list

These are the three lowest-impact additions in the draft; each repeats its adjacent acceptance criterion without defining a separate outcome:

1. **FR-010** (002 line 113) repeats Story 6 AC 1 (line 96). Keeping both for a year means maintaining two copies of the playlist-membership behavior and resolving drift; the planner added it, and no separate user need for the duplicate is recorded.
2. **FR-011** (002 line 114) repeats Story 6 AC 2 (line 97). Keeping both means syncing the same proxy-URL rule in two places; the planner added it, and no separate reader or failure case is recorded.
3. **FR-012** (002 line 115) repeats Story 6 AC 3 (line 98). Keeping both means syncing the same key-access statement while the actual authorization contract remains undecided; the planner added it, and no separate user need for the duplicate is recorded.

## Verdict

HOLD. The request itself is evidenced by issue #40, and the draft stays within the approved M3U/key scope and excludes emulation. However, the core “use in a compatible player” outcome has no criterion that accounts for the existing 12-hour stream-token expiry, and the key requirement does not specify a testable authorization boundary. Resolve the two questions above in the acceptance criteria before Gate 1 can pass. No constitution conflict identified.
