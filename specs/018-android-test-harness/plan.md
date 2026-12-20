# Android Test Harness — Implementation Plan

**Feature**: `018-android-test-harness`
**Branch**: `018-android-test-harness`
**Date**: 2026-12-20
**Spec**: [`.specify/features/018-android-test-harness.md`](../../.specify/features/018-android-test-harness.md)

## Summary

Provide one agent-runnable command that boots or reuses an Android emulator, builds and installs the real debug app, starts a reachable HD Homey server (or uses `--server-url`), launches the app, and drives it through the product flows: adding a server, pairing via the device-code screen, viewing the channel list, toggling a favorite, and playing a channel. Each driven step saves a screenshot, UI hierarchy dump, and app logcat in a per-run artifact directory, and the run ends with a clear PASS/FAIL report and non-zero exit on failure.

A local fake tuner fixture serves a tiny VP8 WebM over the HD Homey raw stream proxy so playback works without physical tuner hardware. A real tuner can be selected via untracked `apps/android/local.properties` plus `--real-tuner`; the address is never printed or committed. CI workflows are not changed and do not require the harness or a tuner.

## Technical Context

- **Entry point**: `apps/android/scripts/run-harness.sh` invokes `apps/android/scripts/android-harness.ts` with the repository's `tsx` binary. Helpers live in `apps/android/scripts/harness/`.
- **Runtime**: Node.js standard library plus dependencies already present in the repo (`better-sqlite3`, `better-auth/crypto`) and the existing Android Gradle wrapper. No new npm or Gradle dependencies.
- **Android tooling**: `adb`, `uiautomator`, `screencap`, and `emulator` from `ANDROID_HOME`/`ANDROID_SDK_ROOT` or `/opt/android-sdk`. Uses an online adb device when present; otherwise boots the requested AVD (default `test_avd`) headless with a cold boot.
- **Backend**: For the default local mode, runs the web app's existing SQLite migrations into a temporary database, seeds one admin user, one tuner, and three channels, starts `next dev` on loopback, and exposes it to the emulator at `http://10.0.2.2:<port>`. A tiny tracked base64 WebM fixture is served by a fake tuner on `127.0.0.1:5004` for `/auto/v<guide>` requests. The temporary directory is removed on cleanup.
- **External server mode**: `--server-url` skips local server/fake-tuner setup and requires credentials via flags or `HD_HOMEY_HARNESS_USERNAME` / `HD_HOMEY_HARNESS_PASSWORD`. Requests to `10.0.2.2` are mapped to `127.0.0.1` for host-side sign-in and device authorization calls.
- **Driving interface**: `adb shell input` for taps/text/keys; `uiautomator dump` parsed into text/content-desc/bounds nodes; `adb exec-out screencap -p` for PNG screenshots; `adb logcat -d --pid=<app>` for per-step app logs. The product device-code flow completes against the real web server: the harness reads the code shown on screen, signs in, calls the device authorize endpoint with the session cookie, and waits for the app's polling to reach the success screen.
- **Artifact storage**: Default `apps/android/build/android-harness/runs/<timestamp>/` (ignored by `apps/android/.gitignore`); `--run-dir` overrides. Each step directory contains `screenshot.png`, `ui.xml`, and `logcat.txt`; extras such as `screenshot-playing.png` and failure captures are added as needed. Top-level `report.txt` and `summary.json` record step results.

## Constitution Check

- **Simplicity First**: One shell entry point plus small TypeScript helpers using existing repo tooling; no new dependencies, no mock backend framework, and the real web/app code paths stay in place.
- **User Experience Excellence**: The harness drives the actual Compose screens and reports what the agent would see; screenshots and UI dumps remain inspectable for every step.
- **Code Quality**: Type-safe TypeScript harness code with explicit error handling and timeouts; new backend favorite endpoint and Android favorite persistence are covered by focused unit tests; auth fixes keep existing tests passing.
- **Security by Default**: Real-tuner configuration is read only from ignored `local.properties`, is opt-in, and is never printed, logged, or committed. Temporary server credentials are generated/used only for the local harness database. Session cookie signing matches Better-Auth's expected format.
- **Data Integrity**: Uses the repo's migration pipeline on a temporary database and deletes it after the run.
- **Development Workflow**: The command, options, artifacts, and expected output are documented in the Android README; CI workflows remain on direct Gradle and web checks without requiring this harness or tuner hardware.

## Decisions

### Harness driver: TypeScript over `tsx` with existing web dependencies

The web workspace already provides `tsx`, `better-sqlite3`, and `better-auth`, and the smoke-m3u tests already boot a temporary DB and Next dev server in TypeScript. Reusing that shape avoids adding Python packaging or a second server bootstrap implementation. The wrapper script resolves the repository root and calls the local `tsx`, so the agent command is `apps/android/scripts/run-harness.sh`.

### Fake tuner fixture for hardware-free playback

The app requests raw MPEG-TS first and falls back to HLS on decoder-init failure. FFmpeg is unavailable in the default environment and transcoding is disabled, so the fake tuner serves a small VP8 WebM fixture instead. ExoPlayer sniffs the progressive WebM stream, decodes it with the emulator's VP8 decoder, and renders video through the existing player screen without changing app behavior. The fixture is generated test media stored as base64 under `apps/android/scripts/fixtures/`; it contains no tuning data.

### Playback success is verified by UI, request, and frame progression

The play step waits for the player controls and channel label, fails on player error/Retry UI or app exit, confirms the fake tuner received the channel's `/auto/v<guide>` request, waits for controls to hide, and compares two raw screencaps separated by 1.2 seconds. Identical frames fail the step, so a frozen or failed decode is not reported as a pass.

### Product wiring required for the flows

While inspecting the real app/web code, several broken links prevented the required flows from completing end-to-end and were fixed minimally:

- Server selection now updates `CurrentServerProvider` when a server card is tapped and after pairing authorization; the server list refreshes when returning from Add Server; the channel list triggers its load when the screen appears.
- Favorite toggling now persists through `POST /api/preferences/channels` (session-authenticated, reuses preference upsert rules, preserves hidden state when unfavoriting) and the Android channel list optimistically updates, re-sorts, and reverts on failure.
- Device-code pairing now returns a Better-Auth signed session token (`<token>.<signature>`), so the app's existing `better-auth.session_token` cookie interceptor authenticates API requests. The Drizzle user field-name overrides flagged by Better-Auth's schema validation were removed, with a regression test covering an auth request.

### Optional local real tuner

`--real-tuner` reads `harness.tuner.address` from the ignored `apps/android/local.properties`, fetches its `/lineup.json`, seeds the temporary database with the first three lineup channels plus the first channel that actually begins streaming (a short probe prevents choosing an unavailable channel), and skips the fake tuner. The address and any related error text are redacted from output and `server.log`, with stream tokens redacted as well. When `ffmpeg` is on `PATH` (or `FFMPEG_PATH` is set), the harness enables temporary-database transcoding settings so the emulator can use the app's raw-MPEG2 to HLS fallback; without FFmpeg, raw-only playback is required. The harness must work without this flag, and the default run does not use it; local verification may opt in when a tuner is available.

### Playback fixes exposed by the real tuner

The real-tuner run exposed two player bugs that blocked the documented fallback: ExoPlayer ends raw playback with all tracks marked unsupported instead of raising `ERROR_CODE_DECODER_INIT_FAILED`, and the app wrapped HLS playlists in the segment cache, causing live playlist reloads to go stale (plus the default HLS HTTP timeout was shorter than FFmpeg startup). The player now falls back on raw playback end, caches only HLS media data (not manifests), and uses 30-second HLS timeouts. The harness waits up to 75 seconds for real-tuner video frames and fails if player errors appear in the UI or logcat.

### Failure behavior and cleanup

Every wait has a timeout; missing emulator/AVD, unreachable server, add-server error text, pairing error, empty/error channel list, favorite persistence failure, player error, crash, or stalled playback produces a FAIL step, captures failure artifacts where possible, writes the report, stops the local server/fake tuner, and exits non-zero. An emulator started by the harness is stopped with `adb emu kill` unless `--keep-emulator` is passed; a pre-existing emulator is left running. The generated `apps/web/AGENTS.md` from `next dev` is removed afterward if it did not exist before the run.

## Verification Criteria

1. `cd apps/web && npm test` — lint, TypeScript typecheck, and all Vitest unit tests pass, including the new preference POST route tests and the auth schema regression test.
2. `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest --no-daemon` — all Android unit tests pass, including favorite toggle and repository tests.
3. With no emulator running: `apps/android/scripts/run-harness.sh` — boots the AVD, installs the debug APK, starts the temporary HD Homey server/fake tuner, and prints PASS for the eight steps: `launch-app`, `open-add-server`, `submit-server`, `open-pairing`, `authorize-pairing`, `open-channels`, `toggle-favorite`, `play-channel`, followed by `Result: PASS`. Inspect the saved screenshots to confirm the real screens (welcome, add-server form, pairing code/QR, success, channel list, filled favorite star, player overlay, and decoded video frame). Verify the emulator is stopped afterward.
4. Failure checks: an unreachable `--server-url` or missing pairing credentials fails setup clearly without hanging; missing AVD fails clearly; the report is still written and exit code is non-zero.
5. No private tuner address appears in tracked files or run artifacts; `local.properties` remains ignored and unchanged for the default run.

## Project Structure

```text
apps/android/
├── scripts/
│   ├── android-harness.ts            # CLI flow, steps, reporting
│   ├── run-harness.sh                # One-command entry point
│   ├── fixtures/tiny-video.webm.b64  # Small VP8 WebM served by fake tuner
│   └── harness/
│       ├── adb.ts                    # adb/emulator, UI dump, input, capture driver
│       └── server.ts                 # Temp DB, migrations, fake tuner, Next server, web auth calls
├── README.md                         # Harness command, options, artifacts, real-tuner config
└── build/android-harness/            # Ignored per-run artifacts (generated)

apps/android/app/src/main/...         # Minimal wiring fixes for active server, channel load, favorites
apps/android/app/src/test/...         # Favorite toggle/repository/use-case tests
apps/web/src/app/api/preferences/channels/route.ts       # GET + POST favorite persistence
apps/web/src/app/api/preferences/channels/route.test.ts  # Route tests
apps/web/src/lib/auth/device-auth-plugin.ts              # Signed session token for device flow
apps/web/src/lib/auth/auth.ts                            # Better-Auth Drizzle schema compatibility fix
apps/web/src/lib/auth/auth-schema.test.ts                # Regression test
specs/018-android-test-harness/plan.md                   # This plan
specs/018-android-test-harness/tasks.md                  # Task list
```

## Supporting Artifacts

No data-model or external-contract changes beyond the additive `POST /api/preferences/channels` request/response shape documented in the route. The harness command, options, artifact layout, external-server credentials, and local real-tuner configuration belong in `apps/android/README.md`.
