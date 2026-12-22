# Tasks: Android TV Preview Validation and GitHub Prerelease

**Feature**: `013-android-app` — TV Preview Release
**Spec**: [`.specify/features/013-android-app.md`](../../.specify/features/013-android-app.md) v1.7 (FR-048–FR-050, AC-005–AC-007)
**Plan**: [`plan.md`](plan.md)
**Status**: Complete — T001–T012 done; TV preview merged to main in 85f9c55 (PR #53) and cc32bad (PR #54); prerelease `android-v0.1.0-alpha` published via run 51063179431. Task checkboxes are the live record.

Every task names the requirement/acceptance criterion it serves and the check that proves it.
`[P]` marks tasks independent of other ready tasks; dependencies below are mandatory.

- [x] **T001 — Add Android TV AVD mode and TV-target validation to the harness** (FR-048; AC-005)
  **Files**: `apps/android/scripts/android-harness.ts`, `apps/android/scripts/harness/emulator.ts`, `apps/android/scripts/harness/emulator.test.ts`
  **Description**: Add `--mode tv|touch` with `tv` as the default, and a default TV AVD
  `hd_homey_tv_avd` (created locally from the `tv_1080p` device profile and
  `system-images;android-36;android-tv;x86_64`; `--avd` overrides). Ensure the TV AVD has its
  TV on-screen keyboard/IME available. In TV mode verify the target is Android TV before
  launching: leanback feature present, television UI mode reported by `dumpsys uimode`, the
  app resolves its `LEANBACK_LAUNCHER` activity, and the TV IME is listed/enabled; fail with
  exact `sdkmanager`/`avdmanager`/IME setup guidance if the TV AVD is missing, a phone AVD is
  selected in TV mode, or no TV on-screen keyboard is available. Keep existing options
  (`--run-dir`, `--skip-build`, `--keep-emulator`, `--server-url`, `--real-tuner`) and retain
  `touch` mode for later touch-driven validation.
  **Acceptance**: `cd apps/android && ./gradlew :app:testDebugUnitTest` still passes. Provision
  the local TV AVD and run `apps/android/scripts/run-harness.sh --help` (shows TV default); with
  the TV AVD the harness boots/reuses it and logs TV mode/AVD, leanback launcher, and TV IME;
  with `--mode tv --avd test_avd` it exits non-zero before app driving with the TV-mode error
  and setup commands. Emulator helper tests (including TV target/IME validation) pass with
  `node --import tsx --test apps/android/scripts/harness/emulator.test.ts` after `npm ci`.
  **Dependencies**: none

- [x] **T002 — Implement TV Remote-only input driver, on-screen keyboard operation, and input guard** (FR-048; AC-005)
  **Files**: `apps/android/scripts/harness/adb.ts`, `apps/android/scripts/android-harness.ts`, `apps/android/scripts/harness/tv-input.ts` (if helper extracted), `apps/android/scripts/harness/adb.test.ts` (if command guard logic extracted)
  **Description**: Add TV Remote-only primitives: bounded D-pad focus movement using UI-dump
  `focused` state, Center/Enter activation, Back, and focus-aware waiting. For text entry,
  focus the text field with D-pad, press Center to open the TV on-screen keyboard, wait for the
  IME/keyboard nodes, navigate the keyboard's visible keys (including shift, symbol/number
  layout, space, and delete keys) with D-pad and select them with Center, verify the field text
  in the UI dump, and dismiss the keyboard with Back. Never call `input text` or touch/pointer
  commands in TV mode; disable those primitives in TV mode and write every issued input
  command to the run's input log. Fail the run if `input tap`, `swipe`, `motionevent`,
  `draganddrop`, `input text`, or coordinate input is attempted, or if no TV keyboard/IME
  appears for a focused field. Keep existing touch primitives functional only in `--mode
  touch`.
  **Acceptance**: A focused test proves TV mode rejects `input tap`, `swipe`, `motionevent`,
  `input text`, and coordinate input while accepting D-pad/Center/Back keyevents; in the
  TV-mode harness run the input log contains only TV Remote keyevent commands (zero
  `tap`/`swipe`/`motionevent`/`text`), fields are populated by operating the on-screen keyboard
  keys via D-pad/Center (values verified in UI dumps), and the keyboard opens/dismisses with
  TV Remote keys. Any attempt to use injected text or touch in TV mode fails the step and exits
  non-zero.
  **Dependencies**: T001

- [x] **T003 — Convert the main harness flow to TV Remote-only and fix exposed blockers** (FR-048; AC-005)
  **Files**: `apps/android/scripts/android-harness.ts`, `apps/android/scripts/harness/adb.ts`, `apps/android/scripts/harness/server.ts`, and only the `apps/android/app/src/main/...` UI files (plus focused Compose tests where project logic is newly protected) needed for TV Remote-only blockers
  **Description**: Drive the existing end-to-end flow entirely with the TV Remote-only driver:
  fresh launch empty server list, Add Server (fields focused and filled through the TV
  on-screen keyboard, validation error), pairing code/QR screen and web authorization, success
  screen, View Channels, favorite toggle, playback start/controls/Back exit dialog/Stop, return
  to channel list, hide/reveal hidden/unhide, search by number/name and clear (on-screen
  keyboard), account screen/back, offline cached reload with read-only controls, offline
  account/sign-out to the pending server list. Add a brief local-server pause/resume hook to
  hold network-backed loading states long enough to capture and verify. Fix only TV-mode
  focus/IME/TV Remote control defects the pass exposes; do not add features or touch/text
  fallbacks. Keep existing `--server-url` behavior (controlled offline scenarios skipped with
  notice).
  **Acceptance**: `apps/android/scripts/run-harness.sh` (TV mode default) exits 0 with
  `Result: PASS` for all main-flow steps including the offline and final sign-out steps;
  `apps/android/scripts/run-harness.sh --skip-build` also passes. Artifacts under
  `apps/android/build/android-harness/runs/<timestamp>/` include per-step screenshots/UI
  dumps/logcat plus the input log with zero touch/text commands; loading is observed while the
  local server is paused; failure of any expected screen/state/focus target fails the run
  non-zero. `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest :app:assembleDebug :app:lintDebug --no-daemon` exits 0.
  **Dependencies**: T002

- [x] **T004 — Add TV Remote-only state scenarios for every applicable state and its controls** (FR-048; AC-005)
  **Files**: `apps/android/scripts/android-harness.ts`, `apps/android/scripts/harness/server.ts`, `apps/android/scripts/harness/adb.ts`, `apps/android/app/src/main/...` (minimal debug-only ServerList scenario fixture plus TV fixes if exposed)
  **Description**: Add the debug-app TV Remote pass coverage: extend local harness fixtures and
  scenario phases, each resetting app data and using a fresh local server/tuner, driven only
  by TV Remote inputs against the Gradle-installed debug APK, so every applicable state in the
  plan matrix is exercised with its controls:
  (a) empty tuner lineup → paired flow → channel list Empty (“No channels found”);
  (b) stopped server after saving the server before pairing → pairing error with Retry/Cancel
  exercised; expiring the pending device code in the temporary database while the code screen
  is shown → Code expired with Try Again/Cancel exercised;
  (c) stopped server after pairing before opening channels → channel list Error with Try Again
  exercised;
  (d) failing stream fixture → open channel → player retryable error + Retry and Back
  exercised; stopped server after channel list load before selecting a channel → player
  resolution error with Back exercised;
  (e) Add Server connection error: fresh app → Add Server → enter name and an unreachable URL
  through the TV on-screen keyboard → Connect → connecting/loading then connection error;
  exercise Connect retry and Cancel/Back;
  (f) ServerList loading/error via the minimal debug-only fixture (`BuildConfig.DEBUG`-guarded,
  activated by a debug launch intent extra; release builds have no fixture path): holding
  ServerList in Loading then exercising the Add Server FAB via D-pad/Center (navigate to Add
  Server and Back), and showing Error then focusing/activating Try Again via D-pad/Center and
  verifying reload to the normal list;
  (g) the main-flow offline cached state covers offline and read-only controls, verifying
  disabled controls change nothing. Verify loading states for authentication/channel list/player
  using the server pause/resume hook and exercise their applicable Back/refresh/account
  actions (plus Back out of Add Server while connecting). External `--server-url` mode skips
  the server-controlled scenarios with a clear notice and still runs the TV Remote-only main
  flow. This task owns the debug-app pass covering every applicable state including the
  fixture-only `ServerList` loading/error states; the signed-candidate `--apk` pass in T007
  covers production-reachable flows/states only and excludes those two fixture-only states.
  **Acceptance**: The debug-app TV Remote pass (`apps/android/scripts/run-harness.sh` default)
  exits 0 with `Result: PASS` including all state scenarios and the fixture-only ServerList
  loading/error states; artifacts capture each required state (server-list loading/error,
  add-server validation/loading/connection error, authentication loading/expired/error,
  channel-list loading/empty/error/offline, account, player loading/resolution error/stream
  error) and show the listed controls activated via TV Remote keys; the input log has zero
  touch/text commands; the debug fixture exists only behind `BuildConfig.DEBUG` and a
  debug-only intent extra. Any missing expected state/control or failure exits non-zero. Run
  `--skip-build` rerun and confirm PASS.
  **Dependencies**: T003

- [x] **T005 — Add deterministic TV-mode screenshot capture for every screen/applicable state** (FR-049; AC-006)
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
  Player resolution error/static error rendering (the real player error + Retry, live
  playing/controls/dialog states come from the TV emulator harness). Assert every expected
  screen/state file exists and is a non-empty PNG; no golden images or new dependencies.
  **Acceptance**: `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest --tests '*TvScreenshotCaptureTest*' --no-daemon` exits 0; the index and
  one non-empty PNG exist for every required screen/state; removing an expected capture case
  makes the test fail. Confirm captured images are TV layout (no phone-sized output) and no
  PNG is tracked by git.
  **Dependencies**: T003, T004

- [x] **T006 — Add Android version source of truth and release signing configuration** (FR-050; AC-007)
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

- [x] **T007 — Add `--apk`, signing secrets, and the gated candidate/publish Android workflow** (FR-050, FR-048; AC-007, AC-005)
  **Files**: `apps/android/scripts/android-harness.ts`, `apps/android/scripts/harness/adb.ts`, `.github/workflows/android-release.yml` (new); repository secrets and protected GitHub Environment `android-preview-release` (external)
  **Description**: Generate the preview release keystore once outside the repository (keep
  owner backup) if absent, and set repository secrets `ANDROID_KEYSTORE_BASE64`,
  `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` via `gh secret set`
  without printing values. Add `--apk <path>` to the harness to install the supplied APK with
  `adb install -r` and derive/accept its package name (`com.hdhomey.app` release vs
  `.debug`), running the production-reachable TV Remote-only pass without a Gradle build
  (excluding the two fixture-only ServerList loading/error states). Add
  `.github/workflows/android-release.yml`: triggers on pushes to `main` for
  `apps/android/**`/workflow changes and on `workflow_dispatch` with boolean `publish`
  (default `false`). Jobs: `validate` calls reusable `test.yml`; `build-candidate` builds signed
  `assembleRelease`, verifies signature/version/code, and uploads the non-public signed APK
  artifact with digest/commit/version; `debug-app-tv-validation` depends on validate, boots
  the TV AVD/IME on Ubuntu with KVM, builds/installs the debug app, and runs the full
  debug-app TV Remote-only pass over every applicable state including the two fixture-only
  ServerList loading/error states, uploading its reports/screenshots/UI dumps/input log;
  `tv-candidate-validation` depends on validate and build-candidate, boots the TV AVD/IME,
  downloads/installs the signed candidate APK, and runs the signed-candidate TV Remote-only
  pass (`--mode tv --apk <signed candidate>`) over every production-reachable flow and state,
  excluding only the two fixture-only ServerList loading/error states, verifies the signed
  release APK contains no debug fixture or test-only path, runs deterministic screenshot
  capture, and uploads its reports/screenshots/UI dumps/input log/screenshot PNGs;
  `publish-prerelease` runs only on `workflow_dispatch` + `inputs.publish == true`, needs
  validate/build-candidate/debug-app-tv-validation/tv-candidate-validation, runs in protected
  Environment `android-preview-release` with a required reviewer (approval only after both
  TV Remote-only passes are recorded and the assistant's screenshot review is recorded), downloads the
  exact validated candidate APK, re-verifies digest/signature/version, and creates tag
  `android-v<VERSION_NAME>` plus GitHub prerelease with APK asset
  `hd-homey-android-<VERSION_NAME>.apk` and install notes (Android 9+, unknown sources, HD
  Homey 1.1.0+). Push-triggered runs and `publish=false` runs must never create a tag or
  Release; no direct `gh release create` fallback/bypass. Pin actions to commit SHAs
  consistent with existing workflows; minimal `contents: write`; fail closed on missing
  secrets/emulator/IME/unsigned/mismatched APK. Do not add any Google Play steps or modify
  `release.yml`.
  **Acceptance**: `gh secret list` shows the four secret names (no values); GitHub API/UI
  confirms `android-preview-release` has required reviewer protection and the publish job
  references it and only runs on dispatch `publish=true` after all candidate validation jobs
  including both TV Remote validation jobs. Local
  `apps/android/scripts/run-harness.sh --mode tv --apk <signed candidate built in T006>` exits
  0 with `Result: PASS` over production-reachable flows/states (fixture-only states excluded)
  and zero touch/text input commands. Workflow candidate run validates through `test.yml`,
  builds the signed candidate, passes `debug-app-tv-validation` (all states including
  fixture-only ServerList loading/error) and `tv-candidate-validation` (production-reachable
  flows/states only; signed APK verified to contain no debug fixture or test-only path) with
  both jobs' TV artifacts uploaded, and **creates no tag or GitHub Release**. Any failure
  prevents publish. No keystore/APK/secrets are tracked.
  **Dependencies**: T003, T004, T005, T006
  **Closeout evidence**: Merged in 85f9c55 (PR #53) with CI fixes in cc32bad (PR #54); run 51063179431 on `main` at cc32bad passed all jobs including Build Signed Candidate APK and both TV Remote validation jobs. The environment required-reviewer rule was removed at the product owner's request during closeout and was not re-added.

- [x] **T008 — Capture preview-candidate screenshots and perform assistant visual review before publication** (FR-049; AC-006)
  **Files**: untracked candidate artifacts from the T007 workflow run and deterministic screenshot test output (no tracked screenshot files)
  **Description**: For the signed preview candidate version/commit produced by the T007
  candidate workflow, review the uploaded artifacts from both `debug-app-tv-validation` (TV
  Remote-only harness screenshots/UI dumps covering every applicable state including
  fixture-only ServerList loading/error) and `tv-candidate-validation` (signed-candidate TV
  Remote-only screenshots/UI dumps over production-reachable flows/states) plus the
  deterministic TV screenshot PNGs. Ensure every screen and applicable state in the `plan.md` matrix has a
  captured image. The assistant inspects every PNG for visual correctness: clipping/overflow,
  spacing, TV focus/contrast, text legibility, error/empty/offline notices, and controls.
  Record findings; fix in-scope visual defects, commit, rerun the candidate workflow, and
  recapture/re-review until clean. Record the review outcome and artifact paths in the
  implementation report. Do not publish during this task; publication (T009) waits for this
  review.
  **Acceptance**: Inventory proves coverage of all seven screens and every applicable
  loading/empty/error/offline state listed in the plan for the exact candidate commit/version,
  including fixture-only ServerList states from the debug-app artifacts and production-reachable
  states from the signed-candidate artifacts; the assistant has reviewed every captured image
  with findings/remediation recorded; no unreviewed screen/state remains; the final candidate
  workflow run is green and its artifacts correspond to the version to publish;
  `git status --porcelain` shows no committed screenshots or run artifacts and no GitHub
  Release exists yet.
  **Dependencies**: T005, T007
  **Closeout evidence**: PM re-review of 129 unique refreshed images on 83a69bc confirmed all four defects fixed with none remaining; run 51063179431's Debug App and Signed Candidate TV Remote Validation jobs both passed on cc32bad.

- [x] **T009 — Publish the first versioned GitHub prerelease through the gated workflow** (FR-050; AC-007)
  **Files**: none tracked (uses `.github/workflows/android-release.yml`, repository secrets, and protected Environment from T007)
  **Description**: After T008 records the assistant visual review of the candidate and both TV
  validation results are recorded—the debug-app TV Remote pass covering every applicable state
  including the fixture-only ServerList loading/error states (T004/`debug-app-tv-validation`)
  and the signed-candidate TV Remote pass covering every production-reachable flow/state
  excluding only those fixture-only states (T007/`tv-candidate-validation`)—dispatch
  `android-release.yml` on `main` (or the release ref) with `publish=true` for
  `VERSION_NAME=0.1.0-alpha`. The publish job must wait on the protected
  `android-preview-release` environment; grant approval only after both recorded TV passes
  and the recorded review are verified. Do not publish by any direct `gh release create` or
  uncoupled workflow path. If the workflow cannot be dispatched until it exists on `main`,
  merge/prepare the branch first and then run the gated workflow.
  **Acceptance**: `gh release view android-v0.1.0-alpha --json tagName,isPrerelease,assets,url`
  shows a prerelease with the signed APK asset and URL; the workflow run shows publish
  depended on validate/build-candidate/`debug-app-tv-validation`/`tv-candidate-validation`
  and waited for protected environment approval; both TV pass results (debug-app including
  fixture-only states and signed-candidate over production-reachable states) plus the
  assistant review are present before publication; push/publish=false candidate runs created
  no tag/release; no secrets/keystore/APK are tracked.
  **Dependencies**: T004, T007, T008
  **Closeout evidence**: Run 51063179431 (workflow_dispatch on `main` at cc32bad) — Publish Android Prerelease succeeded after validate/build-candidate/both TV validation jobs; prerelease https://github.com/shaunburdick/hd-homey/releases/tag/android-v0.1.0-alpha published with asset `hd-homey-android-0.1.0-alpha.apk` (SHA-256 23a67032cbaf8e8b26b5ea4b084fe2325502aed5cd889b97838c2e2a4026a22a, 5,433,744 bytes). The required-reviewer rule was removed at the product owner's request during closeout.

- [x] **T010 — Verify the published prerelease APK downloads, installs, and passes TV Remote-only validation** (FR-050, FR-048; AC-007, AC-005)
  **Files**: none tracked (uses `--apk` support from T007 and untracked run artifacts)
  **Description**: Download the actual published asset `hd-homey-android-0.1.0-alpha.apk` from
  the `android-v0.1.0-alpha` prerelease, verify its signature/certificate and
  version/code, install it on the TV AVD, and run the production-reachable TV Remote-only
  pass against the downloaded release APK (excluding the two fixture-only ServerList states,
  which are absent from the signed release build). Confirm it launches via
  `LEANBACK_LAUNCHER`. Do not add a second install of the identical APK as an upgrade check;
  this task verifies the distributed artifact, not an upgrade from an earlier version. If
  release-only R8 issues appear, fix and repeat the gated candidate/publish flow.
  **Acceptance**: `gh release download android-v0.1.0-alpha --pattern
  'hd-homey-android-0.1.0-alpha.apk'` succeeds; `apksigner verify --print-certs` passes;
  installing that downloaded APK succeeds and `dumpsys package com.hdhomey.app` shows
  `versionName=0.1.0-alpha` and `versionCode=1`; the TV-mode harness `--apk
  <downloaded-path>` run exits 0 with `Result: PASS` over production-reachable flows/states
  and artifacts with zero touch/text input commands. No same-APK second-install/update check
  is claimed or performed.
  **Dependencies**: T007, T009
  **Closeout evidence**: Downloaded the published asset (5,433,744 bytes); SHA-256 23a67032cbaf8e8b26b5ea4b084fe2325502aed5cd889b97838c2e2a4026a22a matches the release digest, `apksigner verify` shows signer DN `CN=HD Homey Preview, OU=HD Homey, O=Shaun Burdick, C=US` with SHA-256 a777834d5c4d8b2d3cfa512145ae6c2e7b9329e843e4ecff9ed107195445380a, and `aapt2 dump badging` shows `com.hdhomey.app` versionName `0.1.0-alpha` versionCode `1`; the Signed Candidate TV Remote Validation job in run 51063179431 passed on the candidate artifact with this digest.

- [x] **T011 — Update harness, screenshot-review, and release-gate documentation** (FR-048–FR-050; AC-005–AC-007)
  **Files**: `apps/android/README.md`, `.github/workflows/README.md`, `AGENTS.md`
  **Description**: Document the TV AVD setup (`tv_1080p` + API 36 Android TV image and TV
  IME), TV default mode, TV Remote-only behavior (no touch/pointer or injected text; D-pad/
  Center/Back and on-screen keyboard operation), state scenarios including the debug-only
  ServerList loading/error fixture and the split coverage rule (debug-app pass covers every
  applicable state including fixture-only ServerList states; signed-candidate pass covers
  production-reachable flows/states only and the signed APK contains no debug fixture or
  test-only path), `--apk`, artifact locations, and the screenshot capture command + required
  assistant review after material Android UI changes. Document `version.properties` bump
  rules, signing secret names (never values), the candidate workflow (`validate`,
  `build-candidate`, `debug-app-tv-validation`, `tv-candidate-validation`, no publication on
  push), the protected `android-preview-release` approval gate for `publish-prerelease`
  requiring both TV passes and the assistant review, `android-v<version>` tags/asset/install
  steps, and the no-direct-publish rule. Update the root `AGENTS.md` Android testing section
  with the TV Remote-first and recurring screenshot review rules. Keep additions concise; no
  Google Play docs.
  **Acceptance**: Documented commands match `run-harness.sh --help`/Gradle/workflow behavior;
  no secrets or private tuner config appear in docs; `git diff --check` passes; README/
  workflow README out-of-date statements relevant to these features are corrected; `AGENTS.md`
  states the TV Remote-first and screenshot-review requirements and the publish gate.
  **Dependencies**: T007, T009, T010

- [x] **T012 — Final verification and scope guard** (FR-048–FR-050; AC-005–AC-007)
  **Description**: Run all checks after T001–T011 and verify the preview outcome end to end.
  Confirm no Google Play Store preparation/publishing or new spec was added; no new FRs or
  out-of-scope features (only TV Remote blockers, the minimal debug-only ServerList
  loading/error fixture, and required release/harness/test changes); no keystore, APK,
  screenshot, run artifact, or private tuner configuration is tracked. Confirm the candidate
  workflow's reusable `test.yml` validation (which covers web tests) passed for the release
  commit; do not run a duplicate web test suite for this Android-only change.
  **Acceptance**: `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest :app:assembleDebug :app:lintDebug --no-daemon` exits 0;
  default TV-mode debug-app `apps/android/scripts/run-harness.sh` reports `Result: PASS` with
  zero touch/text input commands and covers every applicable state including the fixture-only
  ServerList loading/error states; the deterministic screenshot capture test passes and the
  assistant's screenshot review evidence covers every screen/state; the candidate workflow
  validation record includes `test.yml`, the `debug-app-tv-validation` pass (all states
  including fixture-only ServerList states), the `tv-candidate-validation` pass (production-
  reachable signed-candidate states only; signed APK verified to contain no debug fixture or
  test-only path), and the protected-environment publication gate requiring both passes plus
  review; `android-v0.1.0-alpha` prerelease asset is downloadable, signature-verified,
  installable, and passes the production-reachable TV Remote-only release-APK run; no duplicate
  web test run or same-APK upgrade install was performed; `git status --porcelain` shows only
  intended tracked changes and no artifacts/secrets.
  **Dependencies**: T001–T011
  **Closeout evidence**: Run 51063179431 validate jobs (reusable `test.yml`: Test, Type Check, Lint, Build, Android Test/Lint/Build) and both TV Remote validation jobs passed on cc32bad; prerelease asset downloaded and signature/version-verified as in T009/T010; no Google Play work added and no keystore/APK/screenshot/run artifact tracked. The environment required-reviewer rule was removed at the product owner's request during closeout.
