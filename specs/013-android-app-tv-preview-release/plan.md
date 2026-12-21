# Implementation Plan: Android TV Preview Validation and GitHub Prerelease

**Feature**: `013-android-app` — TV Preview Release
**Branch**: `android-testing-publishing`
**Date**: 2026-12-21
**Spec**: [`.specify/features/013-android-app.md`](../../.specify/features/013-android-app.md) v1.7 (FR-048–FR-050, AC-005–AC-007)
**Status**: Gate 2 passed and user approved at the four-handoff checkpoint; Gate 3b review passed on afa2295; implementation and PM screenshot review complete locally; T007/T009/T010/T012 pending PR merge and gated publication

## Summary

Deliver the three approved preview-release outcomes, with no Google Play Store work:

1. **TV-mode validation (FR-048, AC-005)**: the local Android harness views the app on an
   Android TV emulator and drives TV Remote-only passes over pairing/connection, the server
   list, channel browsing and controls, account/sign-out, and playback, including every
   applicable loading, empty, error, and offline state and its applicable controls, before any
   touch-driven validation. The debug-app pass covers every applicable state, including two
   fixture-only `ServerList` loading/error states driven by a `BuildConfig.DEBUG`-guarded
   scenario; the signed-candidate pass covers every production-reachable flow and state,
   excluding only those two fixture-only states (the signed release APK contains no debug
   fixture or test-only path). All text is entered by operating the TV on-screen keyboard with
   TV Remote keys.
2. **Screenshot coverage and review (FR-049, AC-006)**: screenshots cover every app screen and
   its applicable loading, empty, error, and offline states for the initial preview candidate
   and every material UI update; the assistant reviews them for visual correctness before
   publication.
3. **First tester distribution (FR-050, AC-007)**: the first tester build is an installable,
   signed Android APK published as a versioned GitHub prerelease, with versioning and release
   automation kept separate from the web app (`v*`) release. Public publication is gated on
   the debug-app TV Remote pass including fixture-only states, the signed-candidate TV Remote
   pass over production-reachable states, and the assistant screenshot review.

Google Play Store preparation and publishing remain excluded (spec Not doing).

## Technical Context

- **Android app**: Kotlin 2.2.10, Compose Material3, Hilt, type-safe Navigation Compose.
  `minSdk = 28`, `targetSdk = 36`, AGP 9.2.1, Gradle 9.4.1 wrapper. Seven user-facing screens
  exist in `ui/navigation/Routes.kt`: `ServerList`, `AddServer`, `Authentication`, `Success`,
  `ChannelList`, `Player`, and `Account`.
- **Existing harness**: `apps/android/scripts/run-harness.sh` runs
  `android-harness.ts` (TypeScript via `tsx`). Helpers live in `scripts/harness/`:
  `adb.ts` (ADB/UI dump/input/capture), `emulator.ts` (emulator selection), `server.ts`
  (temporary HD Homey server, SQLite seed, fake tuner fixture, real-tuner option). The current
  harness uses `uiautomator`/`input tap` (touch coordinates) and defaults to the phone AVD
  `test_avd`; it captures screenshots, UI dumps, and logcat per step.
- **Local Android SDK**: `/opt/android-sdk` has `emulator`, `platform-tools`, `build-tools`
  35.0.0/36.0.0 (`apksigner`, `aapt2`), and API 35/36 phone system images. TV mode needs an
  Android TV AVD; `system-images;android-36;android-tv;x86_64` (with its TV on-screen
  keyboard/IME) and the `tv_1080p` device profile are available in the SDK manager. Only phone
  AVD `test_avd` exists today.
- **Release configuration**: `apps/android/app/build.gradle.kts` hardcodes
  `versionCode = 1` and `versionName = "0.1.0-alpha"`, enables minify/shrink on release, and
  has no signing configuration. `.github/workflows/release.yml` handles only the web/Docker
  release using root `package.json` and `v<version>` tags; `.github/workflows/test.yml`
  validates web and Android checks (Android unit tests, lint, and debug APK build) and is
  reusable via `workflow_call`. There is no Android release workflow, protected release
  environment, or keystore; `apps/android/.gitignore` ignores `local.properties`, `*.keystore`,
  `*.jks`, `*.apk`, and `build/`.
- **Verification commands** (after implementation):
  - TV Remote-only harness: `apps/android/scripts/run-harness.sh` (TV mode default) runs the
    debug-app pass over all applicable states including on-screen keyboard entry and
    fixture-only `ServerList` loading/error scenarios; `--skip-build` reruns it, and
    `--apk <path>` runs the production-reachable signed-candidate/published-APK pass
    (excluding the two fixture-only `ServerList` states).
  - Android checks: `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest :app:assembleDebug :app:lintDebug --no-daemon`.
  - Deterministic screenshot capture: `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest --tests '*TvScreenshotCaptureTest*' --no-daemon`.
  - Signed candidate build locally with a temporary keystore environment; `apksigner verify`
    and `aapt2 dump badging` checks.
  - Gated publication workflow: `.github/workflows/android-release.yml` runs validation, the
    debug-app TV Remote pass including fixture-only states, and the signed-candidate TV Remote
    pass over production-reachable states, then requires protected-environment approval before
    publishing; `gh release view` and post-publication asset checks verify the result.
- **Release publication**: GitHub Releases via the gated workflow using `GITHUB_TOKEN`;
  signing material comes from repository secrets and is never written into the repository.

## Constitution Check

- **Simplicity First**: no new Android or npm dependencies. Reuse the existing harness,
  Compose/Robolectric test setup, Gradle signing support, and GitHub CLI/actions patterns.
  The only debug-only app fixture is the minimal `ServerList` loading/error scenario needed
  because those two states cannot be induced through the real local storage/backend; it is
  `BuildConfig.DEBUG`-guarded and has no release behavior or path.
- **User Experience Excellence**: the debug-app TV-mode pass proves TV Remote-only 10-foot
  navigation, on-screen keyboard text entry, dialogs, and player controls in every applicable
  state; the signed-candidate pass proves every production-reachable flow/state; screenshot
  review catches visual regressions on every screen/state before testers receive the APK.
- **Code Quality (non-negotiable)**: Kotlin/TypeScript remain strictly typed with no lint
  suppressions; TV focus/input defects get focused tests where project logic would otherwise
  be unprotected; `test.yml` and the new candidate/publish workflow keep existing checks
  green.
- **Security by Default**: release signing uses a keystore stored only outside the repository
  and GitHub repository secrets; workflow permissions stay minimal; secrets are never printed
  or logged; publication requires a protected-environment approval; no auth or streaming
  behavior changes.
- **Data Integrity**: no database schema, migration, preference API, or cache behavior changes.
  Harness temporary databases and run artifacts remain untracked and are removed/ignored.
- **Development Workflow**: local harness and screenshot commands are documented; the
  candidate workflow validates the signed APK with both TV Remote and screenshot checks before
  any release job can run; Play Store work is not started.

## Key Decisions

### 1. TV-mode emulator and harness mode (FR-048, AC-005)

**Decision**: Add an explicit harness mode, with `--mode tv` as the default and `--mode touch`
available only for later touch-driven validation. In TV mode the harness uses a TV AVD
(`hd_homey_tv_avd` by default, created from the `tv_1080p` device profile and
`system-images;android-36;android-tv;x86_64`; `--avd` overrides) with a working TV on-screen
keyboard/IME, and verifies the target is really Android TV before launching: leanback feature
present, television UI mode reported by `dumpsys uimode`, and the app resolves its
`LEANBACK_LAUNCHER` activity. A phone AVD in TV mode fails setup with a clear error and the AVD
setup commands; the TV AVD/image itself is a local prerequisite, not committed. The harness
fails with a clear setup error if no TV on-screen keyboard/IME is available for text fields.

`touch` mode keeps the existing phone/touch behavior for post-TV validation, but is never run
before a TV Remote-only pass and is not part of this preview gate. The harness still honors
`--avd`, `--run-dir`, `--skip-build`, `--keep-emulator`, `--server-url`, and `--real-tuner`.

**Alternatives rejected**: booting the phone AVD and pretending it is TV (would not apply TV
UI mode/typography/leanback entry or validate D-pad); adding a new test dependency or TV
device emulator framework.

### 2. TV Remote-only input contract, including on-screen keyboard operation (FR-048, AC-005)

**Decision**: In TV mode, all focus movement, selection, activation, navigation, dialogs,
text entry, and playback controls are driven only by TV Remote key events:
`KEYCODE_DPAD_UP/DOWN/LEFT/RIGHT`, `KEYCODE_DPAD_CENTER`/`ENTER`, and `KEYCODE_BACK`. The
driver finds nodes by their focused state from `uiautomator` dumps and presses D-pad keys a
bounded number of times until the target is focused, then activates it. The driver records
every input command it issues in the run artifacts and fails the run if TV mode attempts
`input tap`, `swipe`, `motionevent`, `draganddrop`, `input text`, or any coordinate-touch or
injected-text command; touch/text helpers are disabled in TV mode.

Text entry is operated through the TV on-screen keyboard, never injected:
1. Focus the text field with D-pad and press Center to activate it and open the TV IME.
2. Wait for the IME window/keyboard nodes in `uiautomator`; if no TV keyboard appears or the
   field cannot be activated remotely, fail as a TV-mode defect (fix the app field/IME trigger
   or AVD IME selection; do not substitute `input text`).
3. Navigate the visible keyboard with D-pad, using the keyboard's own shift, symbol/number
   layout, space, and delete keys selected with Center, until each required character is
   entered.
4. Verify the resulting field value from the UI dump, then dismiss the keyboard with Back
   before continuing navigation.

The run's input log therefore contains only TV Remote keyevents (`KEYCODE_DPAD_*`,
`CENTER`/`ENTER`, `BACK`); it contains zero `tap`/`swipe`/`motionevent`/`text` commands.

**Alternatives rejected**: `adb shell input text` or key-character injection (checks field
acceptance of injected text, not that a user can enter text with the TV Remote); coordinate
taps for “just text entry” or buttons (would defeat the TV Remote-only requirement); a
separate TV-only app input mode.

### 3. TV Remote-only pass coverage and state scenarios (FR-048, AC-005)

**Decision**: Split AC-005 validation across two passes that together cover the full approved
scope. (1) The **debug-app TV Remote-only pass** (the default local harness/TV-dev run, T004)
covers every applicable state in the matrix below, including the two fixture-only `ServerList`
loading/error states driven by the `BuildConfig.DEBUG`-guarded scenario. (2) The
**signed-candidate TV Remote-only pass** (`--apk`, T007) covers every production-reachable
flow and state, excluding only those two fixture-only `ServerList` states; it verifies the
signed release APK contains no debug fixture or test-only path. Both passes exercise the
applicable controls in each state they cover; screenshots are complementary for AC-006 and
never the only coverage for an AC-005 state. Extend the existing harness flow (keeping its
seeded local HD Homey server, temporary SQLite database, fake tuner, artifact layout,
PASS/FAIL report, and external `--server-url` support) so the passes perform:

- **Pairing/connection**: fresh launch empty server list, Add Server initial form and
  validation error (text entered through the TV on-screen keyboard), connecting/loading (local
  server paused briefly), device-code screen loading → code/QR/waiting, authorize via the
  existing web flow, success screen, View Channels.
- **Server list**: empty, populated, authenticated/pending states, and the post-sign-out
  pending server card. Loading and error use the minimal debug-only harness fixture described
  below; controls exercised are the Add Server FAB navigation during loading and the focused
  Try Again retry during error (which reloads to the normal list).
- **Channel browsing and controls**: loading, success list, favorite toggle, hide/reveal
  hidden/unhide, search by number and name (queries entered through the TV on-screen
  keyboard), no-search-results, empty/error states, refresh, and the offline cached list with
  the offline notice and disabled preference controls followed by offline account/sign-out.
- **Account/sign-out**: account screen showing server/URL/user/role online and offline, back
  navigation, and Sign out returning to the server list with the server pending.
- **Playback**: open channel, loading state, real video playback (frame progression, controls
  overlay, play/pause, controls hide), Back → “Stop watching?” dialog with Keep Watching/Stop,
  stream error + Retry, and resolution error (server stopped after channel list load before
  selecting a channel) with Back returning to the channel list.

To make the required states deterministic rather than timing-dependent, the local harness
gains test-fixture controls in `harness/server.ts` and `android-harness.ts`:
- Pause/resume the local Next.js server (`SIGSTOP`/`SIGCONT`) to hold network-backed screens
  in their loading state while the screenshot/UI dump is captured and a TV Remote control is
  exercised (where present), then resume.
- Fixture scenarios for an **empty tuner lineup** (`ChannelListUiState.Empty`), a **failing
  stream** (player retryable error + Retry), an **unreachable Add Server URL** entered through
  the TV on-screen keyboard (connecting/loading then connection error, with Connect retry and
  Cancel/Back exercised), **pairing error** (local server stopped after saving the server but
  before pairing, with Retry/Cancel exercised), **channel-list error without cache** (server
  stopped after pairing before opening channels, with Try Again exercised), **player resolution
  error** (server stopped after channel list load before selecting a channel, with Back
  exercised), and **Code expired** (pending device code expired in the temporary database while
  the code screen is shown, with Try Again/Cancel exercised).
- **Minimal debug-only fixture for ServerList loading/error**: add a `BuildConfig.DEBUG`-guarded
  harness scenario value activated by a debug launch intent extra that can hold `ServerList` in
  Loading or show its Error state (retry then recovers to the normal load). The harness
  launches the debug app with the scenario, exercises the loading state's Add Server FAB via
  D-pad/Center (navigates to Add Server and back), then focuses and activates Try Again in the
  error state and verifies reload. Release builds have no fixture path or behavior.
- Each additional scenario resets app data and uses a fresh local server/tuner in the same
  run; external `--server-url` mode skips server-controlled scenarios and reports that clearly
  (as the existing offline steps do). The debug-app default run executes all scenarios
  including the two fixture-only `ServerList` states. The signed-candidate `--apk` pass runs
  only production-reachable scenarios and excludes those two fixture-only states; it also
  verifies the signed APK has no debug fixture or test-only path.

**Alternatives rejected**: covering any AC-005 state with screenshots only; injecting text with
`input text`; broad debug-only state injection beyond the two ServerList states that cannot be
externally induced; requiring debug-only fixture states to run in the signed release APK (would
put test hooks in release); letting the signed-candidate pass substitute for the debug-app
fixture-only coverage or vice versa; sleeping/timing races to catch loading screens; waiting
five minutes for code expiry; changing web TTL behavior for tests.

### 4. Deterministic TV-mode screenshot coverage (FR-049, AC-006)

**Decision**: Add a Robolectric Compose screenshot capture suite
(`TvScreenshotCaptureTest`, using existing test dependencies only) that renders every app
screen in TV configuration (TV UI mode/qualifiers, 10-foot layout/typography) from each
screen's public Compose entry point with mocked ViewModel state, and saves PNGs under an
ignored build output directory with a machine-readable index of screen/state → file. Use
Robolectric `@GraphicsMode(NATIVE)` and capture by drawing the host `View` into an
`ARGB_8888` bitmap (not `captureToImage()`, which depends on a frame callback that does not
run under Robolectric). The test asserts that every expected screen/state entry was captured
and that each PNG is non-empty; no golden images are committed, so visual correctness is
judged by the assistant's review rather than brittle pixel comparison.

The TV Remote-only harness separately captures real emulator screenshots of every screen
along its flow and state scenarios, including live playback frames, the controls overlay, the
exit dialog, and loading/empty/error/offline states. Together the two sets provide the AC-006
screenshot coverage for review; the TV Remote-only pass in Decision 3 provides the AC-005
control/flow validation.

**State/screenshot matrix**:

| Screen | Applicable states captured/reviewed | TV Remote-only pass (debug-app pass covers all; signed-candidate pass covers production-reachable only) |
| --- | --- | --- |
| `ServerList` | loading, empty (welcome), populated (Authenticated/Pending), error | empty on fresh launch; populated after pairing/back; Pending after Sign out; loading via debug-only fixture (fixture-only; debug-app pass only; Add Server FAB via D-pad/Center); error via debug-only fixture (fixture-only; debug-app pass only; Try Again focused/activated, reload verified) |
| `AddServer` | initial empty form, validation error, connecting/loading, connection error | initial form and validation error through on-screen keyboard (field focus/Cancel); connecting via paused server (Back exits to server list); connection error scenario via unreachable URL typed on-screen keyboard, with Connect retry and Cancel/Back |
| `Authentication` | loading, code + QR + waiting/timer, expired, error | loading via paused server, code/QR/waiting and authorize, error via stopped server with Retry/Cancel, expired via temp-DB expiry with Try Again/Cancel; loading Back exits/cancels |
| `Success` | connected | connected in main flow; View Channels/Back navigation |
| `ChannelList` | loading, empty, error (retryable), success visible/favorite, hidden section, search result/no results, offline cached + disabled controls | all driven with TV Remote inputs in main flow plus paused/empty/error/offline scenarios; loading/error/refresh/account/back actions and disabled offline controls exercised |
| `Account` | populated server/user/role | online and offline screens plus Sign out in main flow; back and Sign out exercised |
| `Player` | loading, playing (controls visible/hidden), exit dialog, error/retry, resolution error | loading via paused server with Back to channel list; real video playback/controls/dialog/Stop; retryable stream error with Retry and Back; resolution error with Back; deterministic suite covers static error rendering |

Screens without an applicable category are noted in the inventory (for example `Success` has
no loading/empty/error/offline state; `Player` has no empty/offline state; `Account` has no
separate offline layout). Only `ServerList` loading/error are fixture-only debug-app states;
every other listed state is production-reachable and is covered by both the debug-app pass
and the signed-candidate pass. The signed release APK must not include the debug fixture or
any test-only path.

### 5. Screenshot review and recurrence (FR-049, AC-006)

**Decision**: The canonical screenshot set for the preview candidate is:
- the deterministic TV-mode screenshot suite output,
- the debug-app TV Remote candidate run artifacts (including fixture-only `ServerList`
  loading/error states and real playback/player states), and
- the signed-candidate TV Remote run artifacts (production-reachable flows/states).

The assistant inspects every captured PNG before publication, records any visual correctness
findings, fixes defects in scope, recaptures, and re-reviews until clean. This review is the
basis for approving the protected-environment publication gate in Decision 7. No screenshots,
golden images, or run artifacts are committed. The same capture + assistant review step is
required after every material Android UI change; this is documented in
`apps/android/README.md` and the root `AGENTS.md` Android testing guidance so future changes
have a durable trigger. Screenshot capture is part of `testDebugUnitTest` (so CI produces the
evidence), while assistant review remains an explicit pre-publication/change step.

**Alternatives rejected**: committing PNG baselines or a screenshot-golden service (binary
churn and false failures from font/rendering changes); substituting screenshots for the TV
Remote control pass (does not verify TV Remote operation); leaving review undocumented
(breaks recurrence and the publication gate).

### 6. Android versioning and release signing (FR-050, AC-007)

**Decision**: Move the Android app version into a single explicit source of truth,
`apps/android/version.properties` (`VERSION_NAME=0.1.0-alpha`, `VERSION_CODE=1` for the first
preview), read by `app/build.gradle.kts` and the release workflow. Versions are independent
of the web package version; increments bump `VERSION_CODE` (positive integer, never reused)
and `VERSION_NAME`, and preview versions carry an `alpha`/`beta`/`rc` suffix so the GitHub
release is marked prerelease. The release tag is `android-v<VERSION_NAME>` (distinct from
web `v<VERSION>` tags).

Release signing is configured in Gradle only when the signing environment is present:
`ANDROID_KEYSTORE_FILE`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`,
`ANDROID_KEY_PASSWORD`. The release keystore is generated once, kept outside the repository
(owner backup), and stored in GitHub repository secrets (`ANDROID_KEYSTORE_BASE64`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`); the workflow
decodes the base64 keystore to `$RUNNER_TEMP` and passes the env vars. No keystore, password,
or signed APK is committed. The release build keeps R8 minify/shrink enabled; the workflow
verifies the resulting APK with `apksigner verify --print-certs` and checks `aapt2 dump
badging` package/version/code against `version.properties`, failing if unsigned or mismatched.

**Alternatives rejected**: reusing web release tags/version (breaks separate release
versioning and collides with `v1.0.2`); debug-signed APK (unstable signing across CI and not a
distributable preview); committed keystore or per-run generated key (security risk / testers
cannot install updates in place).

### 7. Gated candidate, validation, and prerelease workflow (FR-050, AC-007; AC-005; AC-006)

**Decision**: Add `.github/workflows/android-release.yml` (separate from the web/Docker
`release.yml`):
- Triggers on pushes to `main` touching `apps/android/**` or the workflow, and on
  `workflow_dispatch` with a boolean `publish` input (default `false`). Push-triggered and
  `publish=false` runs only build/validate a candidate; they never create a tag or GitHub
  Release.
- `validate` job calls the existing reusable `test.yml` workflow (web + Android checks,
  including the deterministic screenshot capture test).
- `build-candidate` job builds the signed `assembleRelease` APK using the repository secrets,
  verifies signature and version/code against `version.properties`, records its SHA-256 digest,
  and uploads it as a non-public candidate artifact with the commit/version metadata.
- `debug-app-tv-validation` job depends on `validate`, boots the TV AVD/IME on an Ubuntu
  runner, builds/installs the debug app, and runs the full debug-app TV Remote-only pass
  covering every applicable state, including the two fixture-only `ServerList` loading/error
  states driven by the `BuildConfig.DEBUG`-guarded scenario. It uploads the harness
  reports/screenshots/UI dumps/input log as validation artifacts for assistant review. It
  never creates a tag or Release.
- `tv-candidate-validation` job depends on `validate` and `build-candidate`, boots the TV AVD
  on an Ubuntu runner with KVM/emulator setup, downloads and installs the signed candidate
  APK, and runs the signed-candidate TV Remote-only pass (`--mode tv --apk <signed
  candidate>`) over every production-reachable flow and state, excluding only the two
  fixture-only `ServerList` loading/error states. It verifies the signed release APK contains
  no debug fixture or test-only path, runs the deterministic screenshot capture test, and
  uploads its reports/screenshots/UI dumps/input log and screenshot PNGs as validation
  artifacts for assistant review. It never creates a tag or Release.
- `publish-prerelease` job runs only when `github.event_name == 'workflow_dispatch'` and
  `inputs.publish == true`; it `needs` `validate`, `build-candidate`,
  `debug-app-tv-validation`, and `tv-candidate-validation`, and runs in a protected GitHub
  Environment (`android-preview-release`) configured with required reviewer approval. The
  approval is given only after both TV Remote passes are recorded and the assistant reviews
  the candidate validation/screenshot artifacts (AC-005/AC-006). The job downloads the exact
  validated candidate APK artifact, re-verifies its digest/signature/version, creates the
  `android-v<VERSION_NAME>` tag if needed, and publishes the GitHub **prerelease** with APK
  asset `hd-homey-android-<VERSION_NAME>.apk` and install notes (Android 9+, unknown sources,
  HD Homey 1.1.0+ server).
- Pinned action SHAs and minimal `contents: write` permissions follow existing workflow
  conventions. No Google Play/Play Console steps or metadata are added. There is no direct
  `gh release create` bypass: publication happens only through this gated workflow.
- The first preview is published by dispatching `publish=true` from `main` for
  `android-v0.1.0-alpha` after both TV Remote passes and assistant review pass, then
  approving the protected environment. Publication is not complete until the asset URL exists
  and the downloaded artifact passes Task T010.

**Alternatives rejected**: publishing on main pushes or a manual dispatch without candidate
validation/approval; letting the signed-candidate validation job claim fixture-only states or
requiring debug-only fixtures in the release APK; publishing with only one of the two TV
validation passes recorded; direct `gh release create` fallback (bypasses the gate); extending
web `release.yml` and coupling Android to `v<web version>`; temporary Actions artifact only
(spec selects versioned GitHub prerelease); Play Store internal testing track (excluded).

### 8. Verifying the signed candidate and published APK (FR-050, AC-007; AC-005 evidence)

**Decision**: Extend the harness with an `--apk <path>` option that installs the supplied APK
with `adb install -r`, derives/accepts its package name (`com.hdhomey.app` for release vs
`com.hdhomey.app.debug` for debug), and runs the production-reachable TV Remote-only pass
without rebuilding from Gradle; the two fixture-only `ServerList` states are excluded because
the signed release APK must not include the debug fixture or any test-only path. The option
is used twice for distinct purposes:
- Before publication, the candidate workflow runs it against the signed candidate APK
  (T007, `tv-candidate-validation`) over every production-reachable flow/state; the debug-app
  pass (`debug-app-tv-validation`) separately covers the fixture-only states and both results
  are required inputs to the publish gate.
- After publication, T010 downloads the actual GitHub prerelease asset and runs it to verify
  the distributed artifact, signature, version, and production-reachable TV Remote pass. No
  same-APK reinstall “update” check is claimed; the first preview is not an upgrade test.

**Alternatives rejected**: checking only that the release build produced a file or launching
it once without app flows (would miss release-only serialization/Hilt/player regressions);
requiring debug-only fixture states in the signed release APK; trusting the build artifact
without downloading the published asset (would miss upload/asset mismatch).

## Project Structure

### Files to add

```text
apps/android/version.properties                                      # Android VERSION_NAME/VERSION_CODE source
.github/workflows/android-release.yml                               # candidate validation, gated prerelease publish
apps/android/app/src/test/java/com/hdhomey/app/ui/screenshots/
└── TvScreenshotCaptureTest.kt                                      # deterministic TV-mode screen/state PNG capture + index
```

Tests/helpers may be split inside `apps/android/scripts/harness/` and
`apps/android/app/src/test/...` as needed to keep TypeScript/Kotlin helpers focused; no new
dependencies.

### Files to modify

```text
apps/android/scripts/android-harness.ts        # TV default mode, TV Remote-only steps, TV keyboard/state scenarios, --apk, reports
apps/android/scripts/harness/adb.ts            # keyevent focus driver, TV keyboard/IME operation, touch/text guard/input log, APK install
apps/android/scripts/harness/emulator.ts       # TV device validation, default TV AVD selection, TV IME availability (+ tests)
apps/android/scripts/harness/server.ts         # pause/resume and empty/failing-stream/unreachable fixture scenarios
apps/android/app/build.gradle.kts              # version.properties, release signing config from env
apps/android/app/src/main/... (UI/ViewModel)   # TV Remote focus/IME fixes and minimal BuildConfig.DEBUG-gated ServerList loading/error fixture
apps/android/app/src/test/...                  # focus regressions if logic protected; screenshot suite
apps/android/README.md                         # TV AVD/IME, TV Remote-only harness, screenshots/review, release candidate/publish gate/install
.github/workflows/README.md                    # document Android candidate/publish workflow and protected environment
AGENTS.md                                      # Android testing: TV Remote-first; recurring screenshot review
```

No changes to `.github/workflows/release.yml` (web/Docker release), `test.yml`, database
schema, web API contracts, or user data model.

## Supporting Artifacts

- **`data-model.md`** — not created: no schema, preference, cache, or data shape changes.
- **`research.md`** — not created: no new third-party library/API premise; TV image/AVD,
  Robolectric native graphics, and GitHub release approaches use existing repo tooling and
  are decided in this plan.
- **`contracts/`** — not created: no external API contract change; the harness CLI and release
  tag/asset/gate conventions are internal and recorded here and in README.
- **`quickstart.md`** — not created: verification commands are listed in the plan/tasks and
  documented in the existing `apps/android/README.md`.

## Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| TV AVD/image or TV IME missing on a machine or CI runner | Harness preflights TV device mode and TV on-screen keyboard availability and prints exact `sdkmanager`/`avdmanager` setup commands; candidate workflow fails closed (no publication) if the TV emulator/IME cannot be set up; implementation provisions the local `tv_1080p` API 36 TV AVD. |
| TV focus/IME gaps in existing Compose screens | T003/T004 include only the fixes the TV Remote-only pass exposes; no touch/injected-text fallback; on-screen keyboard keys are operated with D-pad/Center; repeat pass proves each blocker resolved. |
| On-screen keyboard navigation is slow/fragile on TV IME | Bounded D-pad focus search over visible keyboard keys, symbol/number/shift/delete keys selected via D-pad/Center, timeouts with clear failure and saved UI dumps; if layout changes or IME lacks focus, fix AVD IME/app field rather than injecting text. |
| Debug-only ServerList fixture leaking to release behavior | Guard with compile-time `BuildConfig.DEBUG` and a debug launch-only extra; no release code path; signed-candidate validation verifies the signed release APK contains no debug fixture or test-only path and confirms normal production-reachable behavior. |
| Split TV coverage gap or mismatch | Debug-app TV Remote pass covers every applicable state including fixture-only `ServerList` loading/error; signed-candidate TV Remote pass covers every production-reachable flow/state and explicitly excludes only those two fixture-only states; the workflow publish job requires both jobs plus assistant review/approval. |
| Loading states too transient to capture | Pause local Next.js server with SIGSTOP/SIGCONT for network-backed loading; debug-only fixture holds ServerList loading; deterministic TV screenshot suite covers static visuals; external-server mode reports skipped server-controlled scenarios. |
| Robolectric cannot capture via `captureToImage` | Use `@GraphicsMode(NATIVE)` and synchronous `View.draw(Canvas)` capture; assert non-empty PNGs; real player/video and TV Remote controls are captured on the TV emulator harness. |
| Screenshot inventory drifts from app screens after UI changes | Test asserts the expected screen/state inventory is complete; README/AGENTS require recapture and assistant review after material UI changes; visual defects fixed before publication approval. |
| Release signing secrets missing or keystore lost | Workflow checks secrets and `apksigner verify`; fails before candidate/publish steps; keystore stored only in GitHub secrets/owner backup, never committed; document update constraint (same key needed for upgrades). |
| R8 release build breaks runtime flows | Candidate workflow signed-candidate job and post-publication T010 both run the production-reachable TV Remote-only pass against the signed release APK; any ProGuard issue fixed and the gated candidate/publish flow repeated. |
| CI TV emulator cannot run (no KVM/emulator) | Candidate validation job fails closed and publish job never runs; validate emulator setup and keep local TV AVD runnable for diagnosis; fix runner setup before publishing. |
| Publication occurs before validation or review | Push triggers build/validate candidates only; publish job requires both `debug-app-tv-validation` (all states including fixture-only `ServerList`) and `tv-candidate-validation` (production-reachable signed candidate pass) plus protected `android-preview-release` environment approval after assistant screenshot review; no direct `gh release create` path; task sequence makes T004/T007/T008 prerequisites of T009. |
| Protected environment not configured | T007/T009 configure and verify required reviewer protection on `android-preview-release`; if it cannot be configured, publication is blocked rather than bypassed. |
| Tag/version collision with web releases | Separate `apps/android/version.properties` and `android-v<version>` tag/prefix; existing `v<version>` release workflow untouched. |
| Run artifacts/secrets accidentally committed | Keystores/APKs/`build/` remain ignored; README/output paths under `apps/android/build/...`; final task checks `git status` and scans diff for secrets/private tuner config. |

## Gate

`plan.md` and `tasks.md` are presented together for Gate 2 review. Implementation
(tasks T001–T012) does not begin until Gate 2 PASS and explicit user approval.
