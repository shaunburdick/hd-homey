# Tasks: Android TV Preview Validation and GitHub Prerelease

**Feature**: `013-android-app` — TV Preview Release  
**Spec**: [`.specify/features/013-android-app.md`](../../.specify/features/013-android-app.md) v1.7 (FR-048–FR-050, AC-005–AC-007)  
**Plan**: [`plan.md`](plan.md)  
**Status**: Draft for Gate 2 — implementation not started. Task checkboxes are the live record.

Every task names the requirement/acceptance criterion it serves and the check that proves it.
`[P]` marks tasks independent of other ready tasks; dependencies below are mandatory.

- [ ] **T001 — Add Android TV AVD mode and TV-target validation to the harness** (FR-048; AC-005)  
  **Files**: `apps/android/scripts/android-harness.ts`, `apps/android/scripts/harness/emulator.ts`, `apps/android/scripts/harness/emulator.test.ts`  
  **Description**: Add `--mode tv|touch` with `tv` as the default, and a default TV AVD
  `hd_homey_tv_avd` (created locally from the `tv_1080p` device profile and
  `system-images;android-36;android-tv;x86_64`; `--avd` overrides). In TV mode verify the
  target is Android TV before launching: leanback feature present, television UI mode reported
  by `dumpsys uimode`, and the app resolves its `LEANBACK_LAUNCHER` activity. Fail with the
  exact `sdkmanager`/`avdmanager` setup commands if the TV AVD is missing or a phone AVD is
  selected in TV mode. Keep existing options (`--run-dir`, `--skip-build`, `--keep-emulator`,
  `--server-url`, `--real-tuner`) and retain `touch` mode for later touch-driven validation.  
  **Acceptance**: `cd apps/android && ./gradlew :app:testDebugUnitTest` still passes. Provision
  the local TV AVD and run `apps/android/scripts/run-harness.sh --help` (shows TV default);
  with the TV AVD the harness boots/reuses it and logs TV mode/AVD and leanback launcher; with
  `--mode tv --avd test_avd` it exits non-zero before app driving with the TV-mode error and
  setup commands. Emulator helper tests (including TV target selection/validation) pass with
  `node --import tsx --test apps/android/scripts/harness/emulator.test.ts` after `npm ci`.  
  **Dependencies**: none

- [ ] **T002 — Implement TV Remote-only input driver and touch guard** (FR-048; AC-005)  
  **Files**: `apps/android/scripts/harness/adb.ts`, `apps/android/scripts/android-harness.ts`, `apps/android/scripts/harness/adb.test.ts` (if command guard logic extracted)  
  **Description**: Add TV Remote-only primitives: bounded D-pad focus movement using UI-dump
  `focused` state, Center/Enter activation, Back, and focus-aware waiting. In TV mode, disable
  touch/pointer commands and fail if `input tap`, `swipe`, `motionevent`, `draganddrop`, or
  coordinate touch is attempted; write issued input commands to a per-run input log. For text
  fields, focus with D-pad, confirm the on-screen IME is shown, and enter text with key-event
  input only. Keep existing touch primitives functional only in `--mode touch`.  
  **Acceptance**: A focused test proves TV mode rejects a touch command and accepts D-pad
  keyevents; in the TV-mode harness run, the input log contains only keyevent/text commands
  (zero `tap`/`swipe`/`motionevent`/coordinate inputs), focus changes only via D-pad, and all
  driven interactions use Center/Back. Any attempt to use touch in TV mode fails the step and
  exits non-zero.  
  **Dependencies**: T001

- [ ] **T003 — Convert the main harness flow to TV Remote-only and fix exposed blockers** (FR-048; AC-005)  
  **Files**: `apps/android/scripts/android-harness.ts`, `apps/android/scripts/harness/adb.ts`, `apps/android/scripts/harness/server.ts`, and only the `apps/android/app/src/main/...` UI files (plus focused Compose tests where project logic is newly protected) needed for TV Remote-only blockers  
  **Description**: Drive the existing end-to-end flow entirely with the TV Remote-only driver:
  fresh launch empty server list, Add Server (focus/typing with D-pad, validation error),
  pairing code/QR screen and web authorization, success screen, View Channels, favorite
  toggle, playback start/controls/Back exit dialog/Stop, return to channel list, hide/reveal
  hidden/unhide, search by number/name and clear, account screen/back, offline cached reload
  with read-only controls, offline account/sign-out to the pending server list. Add a brief
  local-server pause/resume hook to hold network-backed loading states long enough to capture
  and verify. Fix only TV-mode focus/IME/TV Remote control defects the pass exposes; do not add
  features or touch fallbacks. Keep existing `--server-url` behavior (controlled offline
  scenarios skipped with notice).  
  **Acceptance**: `apps/android/scripts/run-harness.sh` (TV mode default) exits 0 with
  `Result: PASS` for all main-flow steps including the offline and final sign-out steps;
  `apps/android/scripts/run-harness.sh --skip-build` also passes. Artifacts under
  `apps/android/build/android-harness/runs/<timestamp>/` include per-step screenshots/UI
  dumps/logcat plus the input log with zero touch commands; loading is observed while the
  local server is paused, and failure of any expected screen/state/focus target fails the run
  non-zero. `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest :app:assembleDebug :app:lintDebug --no-daemon` exits 0.  
  **Dependencies**: T002

- [ ] **T004 — Add TV Remote-only state scenarios for empty, error, offline, and player states** (FR-048; AC-005)  
  **Files**: `apps/android/scripts/android-harness.ts`, `apps/android/scripts/harness/server.ts`, `apps/android/scripts/harness/adb.ts`, and TV UI fixes if exposed  
  **Description**: Extend local harness fixtures and scenario phases, each resetting app data
  and using a fresh local server/tuner, driven only by TV Remote inputs: (a) empty tuner lineup
  → paired flow → channel list Empty state (“No channels found”); (b) stopped server after
  saving the server but before pairing → pairing error state with Retry/Cancel, and (separately)
  stopped server after pairing before opening channels → channel list Error state with Try
  Again; (c) failing stream fixture → open channel → player error + Retry; (d) expiring the
  pending device code in the temporary database while the code screen is shown → Code expired
  state with Try Again/Cancel; (e) the
  main-flow offline cached state already covers offline and read-only controls. Verify
  loading states for authentication/channel list/player using the server pause/resume hook.
  External `--server-url` mode skips the server-controlled scenarios with a clear notice and
  still runs the TV Remote-only main flow.  
  **Acceptance**: Default `apps/android/scripts/run-harness.sh` exits 0 with `Result: PASS`
  including all state scenarios; artifacts capture each required state (empty channel list,
  channel-list error, pairing error, expired code, player error, offline cached list, plus loading states); tapping/activating
  controls during offline state changes nothing; all interactions remain TV Remote-only (input
  log has zero touch commands). Any missing expected state or failure exits non-zero. Run
  `--skip-build` rerun and confirm PASS.  
  **Dependencies**: T003

- [ ] **T005 — Add deterministic TV-mode screenshot capture for every screen/applicable state** (FR-049; AC-006)  
  **Files**: `apps/android/app/src/test/java/com/hdhomey/app/ui/screenshots/TvScreenshotCaptureTest.kt` (plus focused helper/test files under `src/test` if needed)  
  **Description**: Add a Robolectric Compose test using existing test dependencies and
  `@GraphicsMode(NATIVE)` with TV configuration/qualifiers. Render each screen from its real
  Composable entry point with mocked ViewModel state and capture PNGs by drawing the host
  `View` into an `ARGB_8888` bitmap (not `captureToImage`), writing them to the ignored
  `apps/android/app/build/outputs/screenshots/tv/` directory with stable screen/state names
  and an index file. Cover the matrix in `plan.md`: ServerList (loading, empty, populated,
  error), AddServer (initial, validation error, connecting, connection error), Authentication
  (loading, code/QR/waiting, expired, error), Success (connected), ChannelList (loading, empty,
  error, success, hidden section, search result/no results, offline), Account (populated), and
  Player resolution error (the real player error + Retry, live playing/controls/dialog states
  come from the TV emulator harness).
  Assert every expected screen/state file exists and is a non-empty PNG; no golden images or
  new dependencies.  
  **Acceptance**: `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest --tests '*TvScreenshotCaptureTest*' --no-daemon` exits 0; the index and
  one non-empty PNG exist for every required screen/state; removing an expected capture case
  makes the test fail. Confirm captured images are TV layout (no phone-sized output) and no
  PNG is tracked by git.  
  **Dependencies**: T003, T004

- [ ] **T006 — Capture all preview-candidate screenshots and perform assistant visual review** (FR-049; AC-006)  
  **Files**: untracked outputs under `apps/android/app/build/outputs/screenshots/tv/` and `apps/android/build/android-harness/runs/<timestamp>/` (no tracked screenshot files)  
  **Description**: On the completed preview candidate, run the TV Remote-only harness and the
  deterministic TV screenshot suite. Build the candidate review set from both outputs and
  ensure every screen/state in the `plan.md` matrix has a captured image (Player real playback,
  controls, exit dialog from the harness; static states from either). The assistant inspects
  every PNG for visual correctness: clipping/overflow, spacing, TV focus/contrast, text
  legibility, error/empty/offline notices, and controls. Record any findings; fix in-scope
  visual defects, recapture, and repeat review until clean. Record the review outcome and
  artifact paths in the implementation report.  
  **Acceptance**: Inventory proves coverage of all seven screens and every applicable
  loading/empty/error/offline state listed in the plan; the assistant has reviewed every
  captured image with findings/remediation recorded; no unreviewed screen/state remains; final
  run has `Result: PASS` and the screenshot test passes; `git status --porcelain` shows no
  committed screenshots or run artifacts.  
  **Dependencies**: T003, T004, T005

- [ ] **T007 — Add Android version source of truth and release signing configuration** (FR-050; AC-007)  
  **Files**: `apps/android/version.properties` (new), `apps/android/app/build.gradle.kts`  
  **Description**: Add `VERSION_NAME=0.1.0-alpha` and `VERSION_CODE=1` in
  `apps/android/version.properties`; read them in `app/build.gradle.kts` for `versionName` and
  `versionCode` (debug suffix unchanged). Add a release signing config driven by
  `ANDROID_KEYSTORE_FILE`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
  `ANDROID_KEY_PASSWORD`, applied only when supplied; keep minify/shrink enabled. Do not
  commit any keystore, password, or signed APK.  
  **Acceptance**: With a temporary keystore outside the repo and the four env vars set,
  `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:assembleRelease --no-daemon`
  exits 0, `app/build/outputs/apk/release/app-release.apk` exists, `apksigner verify
  --print-certs` exits 0 with the expected certificate, and `aapt2 dump badging` shows
  `versionName='0.1.0-alpha'`, `versionCode='1'` for `com.hdhomey.app`. Without signing env
  debug builds/tests remain unaffected; no keystore/secrets appear in `git status` or tracked
  files. Existing Android unit tests/lint/build remain green.  
  **Dependencies**: none

- [ ] **T008 — Provision preview signing secrets and add the Android prerelease workflow** (FR-050; AC-007)  
  **Files**: `.github/workflows/android-release.yml` (new); repository secrets (external)  
  **Description**: Generate the preview release keystore once outside the repository (keep
  owner backup) if absent, and set repository secrets `ANDROID_KEYSTORE_BASE64`,
  `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` via `gh secret set`
  without printing values. Add `.github/workflows/android-release.yml`: triggers on pushes to
  `main` for Android/version changes and `workflow_dispatch`; reads `VERSION_NAME`, computes
  `TAG=android-v<VERSION_NAME>`, skips if the release exists; otherwise runs reusable
  `test.yml`, builds signed `assembleRelease` using the secrets (decode keystore to
  `$RUNNER_TEMP`), verifies signature and version/code, and creates the tag plus GitHub
  **prerelease** with APK asset `hd-homey-android-<VERSION_NAME>.apk` and install notes
  (Android 9+, unknown sources, HD Homey 1.1.0+). Pin actions to commit SHAs consistent with
  existing workflows; minimal permissions (`contents: write`); fail before publishing on
  missing secrets/unsigned/mismatched APK. Do not add any Google Play steps or modify
  `release.yml`.  
  **Acceptance**: `gh secret list` shows the four secret names (no values); workflow YAML is
  valid and follows repo pinning/permissions conventions. Run the workflow for the release ref
  (push to `main` after merge or `workflow_dispatch`; if dispatch is unavailable before the
  workflow is on `main`, create the same `android-v0.1.0-alpha` tag/prerelease asset from the
  validated build with `gh release create --prerelease`). `gh release view
  android-v0.1.0-alpha --json tagName,isPrerelease,assets,url` shows a prerelease with the APK
  asset and URL. Re-running the workflow when the release exists skips without creating a
  duplicate. Downloading the asset and running `apksigner verify --print-certs` succeeds; no
  secrets/keystore/APK are tracked.  
  **Dependencies**: T007

- [ ] **T009 — Add `--apk` support and verify the published prerelease APK on TV** (FR-050, FR-048; AC-007, AC-005)  
  **Files**: `apps/android/scripts/android-harness.ts`, `apps/android/scripts/harness/adb.ts`  
  **Description**: Add `--apk <path>` (and package selection derived from the APK or given)
  so the harness installs the supplied APK with `adb install -r` instead of Gradle's debug
  install, then runs the TV Remote-only main flow against that package and writes artifacts.
  Download the published prerelease asset `hd-homey-android-0.1.0-alpha.apk`, verify it, install
  it on the TV AVD, and run the harness pass against the release APK. Also confirm a second
  install/update over the same package succeeds (same signing key) and the app launches via
  `LEANBACK_LAUNCHER`.  
  **Acceptance**: `gh release download android-v0.1.0-alpha --pattern
  'hd-homey-android-0.1.0-alpha.apk'` succeeds; `apksigner verify --print-certs` passes;
  `dumpsys package com.hdhomey.app` shows `versionName=0.1.0-alpha` and `versionCode=1`; the
  TV-mode harness `--apk <downloaded-path>` run exits 0 with `Result: PASS` and artifacts with
  zero touch commands; `adb install -r` of the same APK succeeds. Fix any R8/release-only
  failures in proguard/Gradle rules and re-run.  
  **Dependencies**: T003, T008

- [ ] **T010 — Update harness, screenshot-review, and release documentation** (FR-048–FR-050; AC-005–AC-007)  
  **Files**: `apps/android/README.md`, `.github/workflows/README.md`, `AGENTS.md`  
  **Description**: Document the TV AVD setup (`tv_1080p` + API 36 Android TV image), TV default
  mode, TV Remote-only behavior (no touch/tap; D-pad/IME), state scenarios, `--apk`, artifact
  locations, and the screenshot capture command + required assistant review after every
  material Android UI change. Document `version.properties` bump rules, signing secret names
  (never values), `android-v<version>` prerelease tags/asset/install steps, and the
  `android-release.yml` workflow. Update the root `AGENTS.md` Android testing section with the
  TV Remote-first and recurring screenshot review rule. Keep additions concise; no
  Google Play docs.  
  **Acceptance**: Documented commands match `run-harness.sh --help`/Gradle behavior; no secrets
  or private tuner config appear in docs; `git diff --check` passes; README/workflow README out
  of date statements relevant to these features are corrected; `AGENTS.md` states the
  TV Remote-first and screenshot-review requirement.  
  **Dependencies**: T006, T008, T009

- [ ] **T011 — Final verification and scope guard** (FR-048–FR-050; AC-005–AC-007)  
  **Description**: Run all checks after T001–T010 and verify the preview outcome end to end.
  Confirm no Google Play Store preparation/publishing or new spec was added; no new FRs or
  out-of-scope features (only TV Remote blockers and required release/harness/test changes);
  no keystore, APK, screenshot, run artifact, or private tuner configuration is tracked.  
  **Acceptance**: `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest :app:assembleDebug :app:lintDebug --no-daemon` exits 0;
  `cd apps/web && npm test` exits 0; default TV-mode `apps/android/scripts/run-harness.sh`
  reports `Result: PASS`; deterministic screenshot capture test passes and screenshot review
  evidence covers every screen/state; the published `android-v0.1.0-alpha` prerelease asset is
  downloadable, signature-verified, installable, and passes the TV Remote-only release-APK run;
  `git status --porcelain` shows only intended tracked changes and no artifacts/secrets.  
  **Dependencies**: T001–T010
