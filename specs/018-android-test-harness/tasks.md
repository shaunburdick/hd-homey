# Android Test Harness — Tasks

**Feature**: `018-android-test-harness`
**Total tasks**: 8

1. [x] **T001 — Build local backend fixture and server bootstrap** (FR-001, FR-006, FR-007)
   Add `apps/android/scripts/harness/server.ts`: initialize a temporary SQLite DB with the existing migrations, seed an admin user, tuner, and channels, run a fake tuner on port 5004 serving a tiny WebM fixture, start `next dev` on loopback, expose `http://10.0.2.2:<port>` to the emulator, and clean everything up. Support `--server-url` external mode with credential-based signing/authorization calls. Read optional real-tuner configuration only from ignored `local.properties` and never print/log the address.

2. [x] **T002 — Build emulator and ADB UI driver with per-step artifacts** (FR-001, FR-002, FR-003, FR-004)
   Add `apps/android/scripts/harness/adb.ts` and the emulator/build setup in `android-harness.ts`: reuse an online adb device or boot the requested AVD headless, build/install the debug APK, launch the real app, drive taps/text/keys via adb, parse `uiautomator dump`, take `screencap -p` PNGs, capture per-app `logcat -d`, and save `screenshot.png`, `ui.xml`, and `logcat.txt` per step. Stop an emulator the harness started unless `--keep-emulator` is passed.

3. [x] **T003 — Drive the real product flows and produce PASS/FAIL** (FR-002, FR-003, FR-004, FR-005)
   Implement the eight steps in `android-harness.ts`: launch app, open Add Server, submit server (health check + save + list refresh), open pairing and capture the displayed code, authorize the code via the web session/device-authorize endpoints and wait for the success screen, open channels, toggle a favorite (UI + server preference persistence), and play a channel (controls/channel label, no error UI, fake tuner request, and changing video frames). Give every wait a timeout, fail clearly on unreachable server, crash, wrong screen, or failed playback, write `report.txt` and `summary.json`, and exit non-zero on failure. Add the one-command wrapper `scripts/run-harness.sh`.

4. [x] **T004 — Wire the product gaps required by the flows** (FR-001, FR-002, FR-005)
   Fix the app/backend wiring needed for the real flows to complete: active-server selection and server-list refresh, channel list load on screen entry, favorite toggle persistence (`POST /api/preferences/channels` + Android API/repository/ViewModel/UI optimistic update and rollback), signed Better-Auth session token from device-code polling, and the Better-Auth Drizzle field-name compatibility fix with regression test. Add focused Android and web unit tests for the new persistence logic.

5. [x] **T005 — Document the harness command and local real-tuner option** (FR-007, FR-008)
   Update `apps/android/README.md` with the one-command invocation, options (`--server-url`, credentials, `--avd`, `--run-dir`, `--skip-build`, `--keep-emulator`, `--real-tuner`), default fake-tuner behavior, artifact directory contents, PASS/FAIL output, and untracked `local.properties` (`harness.tuner.address`) instructions. Update this plan and task list to match the implementation.

6. [x] **T006 — Add and update regression tests for touched logic** (AC-003)
   Add web route tests for the new preference POST handler and the Better-Auth schema regression test; add Android unit tests for favorite toggle sorting/rollback, preferences repository persistence/cache invalidation, and use-case delegation. Run the existing web and Android unit/lint/typecheck checks.

7. [x] **T007 — Run the harness end to end and verify artifacts** (AC-001, AC-002, AC-003, AC-004)
   Run the harness against the real debug app on the emulator (including a cold emulator boot with the emulator stopped afterward), inspect the per-step screenshots/UI dumps/logs to confirm the real screens and decoded video, confirm the PASS report and artifact layout, and verify no private tuner address or generated run artifacts are tracked.

8. [x] **T008 — Exercise the real tuner locally and fix exposed issues** (FR-002, FR-007, AC-003)
   Configure `harness.tuner.address` in ignored `local.properties`, run `--real-tuner` against the HDHomeRun lineup, and make the harness pick a receivable channel, enable HLS transcoding when FFmpeg exists, wait for real video frames, and fail on player errors. Fix the player bugs the run exposed: fallback to HLS when raw playback ends without supported tracks, do not cache live HLS manifests, and use 30-second HLS HTTP timeouts. Redact tuner addresses and stream tokens from server logs, replace unrelated tracked test-fixture occurrences of the LAN address, verify fake-tuner mode still passes, and leave the emulator stopped.

## Order and Dependencies

```text
T001 ──► T003 ──► T007
T002 ──► T003
T004 ──► T003
T005, T006 ──► T007
T007 ──► T008
```
