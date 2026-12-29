# Changelog

All notable Android app changes will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.4-alpha] - 2026-12-28

### Added

- Program guide now/next lines (SPEC-019, first slice): channel rows on the channel list now show the currently airing program with a progress bar and the next program title, loaded deferred from the server after the list renders. A guide outage simply leaves the plain channel list, and tapping a channel still opens the player as before.
- Program guide player sheet (SPEC-019): while the player controls are shown, a text-first guide sheet over the video shows the current program's episode, synopsis, genre, times, and progress plus the next program; it hides with the controls and is simply absent when the channel has no guide match. Playback and player controls are unchanged.

## [0.1.3-alpha] - 2026-12-28

### Added

- Android sign-in on phones and other non-TV devices: after entering a server, sign in with username and password instead of pairing; TV onboarding and pairing are unchanged

### Fixed

- Android video playback on phones such as the Pixel: selecting a channel no longer shows a black screen with only playback controls — the device cannot decode the raw MPEG-2 video stream, so the app now switches to the transcoded stream automatically

## [0.1.2-alpha] - 2026-12-26

### Fixed

- Android channel loading after sign-in: send the session token using both Better-Auth cookie names so channel requests no longer fail with HTTP 401 on servers using secure cookie naming

## [0.1.1-alpha] - 2026-12-26

### Fixed

- Android pairing on phones and other non-TV devices: the device code no longer wraps mid-code on narrow screens, and a "Continue in browser" button opens the pairing link (code prefilled) instead of showing a QR code the phone cannot scan; TV keeps the QR code
- Android: adding a server now goes straight to that server's pairing screen, and the pairing screen has a Cancel button to finish pairing later from the server list
