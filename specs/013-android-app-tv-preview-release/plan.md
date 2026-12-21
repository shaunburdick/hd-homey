# Implementation Plan: Android TV Preview Validation and GitHub Prerelease

**Feature**: `013-android-app` — TV Preview Release  
**Branch**: `android-testing-publishing`  
**Date**: 2026-12-21  
**Spec**: [`.specify/features/013-android-app.md`](../../.specify/features/013-android-app.md) v1.7 (FR-048–FR-050, AC-005–AC-007)  
**Status**: Draft for Gate 2 — no implementation started

## Summary

Deliver the three approved preview-release outcomes, with no Google Play Store work:

1. **TV-mode validation (FR-048, AC-005)**: the local Android harness views the app on an
   Android TV emulator and drives a TV Remote-only pass over pairing/connection, the server
   list, channel browsing and controls, account/sign-out, and playback, including the
   applicable loading, empty, error, and offline states, before any touch-driven validation.
2. **Screenshot coverage and review (FR-049, AC-006)**: screenshots cover every app screen and
   its applicable loading, empty, error, and offline states for the initial preview candidate
   and every material UI update; the assistant reviews them for visual correctness.
3. **First tester distribution (FR-050, AC-007)**: the first tester build is an installable,
   signed Android APK published as a versioned GitHub prerelease, with versioning and release
   automation kept separate from the web app (`v*`) release.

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
  Android TV AVD; `system-images;android-36;android-tv;x86_64` and the `tv_1080p` device
  profile are available in the SDK manager. Only phone AVD `test_avd` exists today.
- **Release configuration**: `apps/android/app/build.gradle.kts` hardcodes
  `versionCode = 1` and `versionName = "0.1.0-alpha"`, enables minify/shrink on release, and
  has no signing configuration. `.github/workflows/release.yml` handles only the web/Docker
  release using root `package.json` and `v<version>` tags; `.github/workflows/test.yml`
  validates web and Android checks (Android unit tests, lint, and debug APK build). There is
  no Android release workflow or keystore; `apps/android/.gitignore` ignores `local.properties`,
  `*.keystore`, `*.jks`, `*.apk`, and `build/`.
- **Verification commands** (after implementation):
  - TV Remote-only harness: `apps/android/scripts/run-harness.sh` (TV mode default), plus
    `--skip-build` and `--apk <path>` reruns.
  - Android checks: `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest :app:assembleDebug :app:lintDebug --no-daemon`.
  - Deterministic screenshot capture: `cd apps/android && ANDROID_HOME=/opt/android-sdk ./gradlew :app:testDebugUnitTest --tests '*TvScreenshotCaptureTest*' --no-daemon`.
  - Signed release build locally with a temporary keystore environment; `apksigner verify`
    and `aapt2 dump badging` checks.
  - Web checks unchanged for the release gate: `cd apps/web && npm test`.
- **Release publication**: GitHub Releases via a new workflow using `GITHUB_TOKEN`; signing
  material comes from repository secrets and is never written into the repository.

## Constitution Check

- **Simplicity First**: no new Android or npm dependencies. Reuse the existing harness,
  Compose/Robolectric test setup, Gradle signing support, and GitHub CLI/actions patterns.
  Do not add debug-only product hooks or a mock backend framework.
- **User Experience Excellence**: the TV-mode pass proves TV Remote-only 10-foot navigation,
  text entry, dialogs, and player controls; screenshot review catches visual regressions on
  every screen/state before testers receive the APK.
- **Code Quality (non-negotiable)**: Kotlin/TypeScript remain strictly typed with no lint
  suppressions; TV focus/input defects get focused tests where project logic would otherwise
  be unprotected; `test.yml` and the new release workflow keep existing checks green.
- **Security by Default**: release signing uses a keystore stored only outside the repository
  and GitHub repository secrets; workflow permissions stay minimal; secrets are never printed
  or logged; no auth or streaming behavior changes.
- **Data Integrity**: no database schema, migration, preference API, or cache behavior changes.
  Harness temporary databases and run artifacts remain untracked and are removed/ignored.
- **Development Workflow**: local harness and screenshot commands are documented; the Android
  prerelease workflow validates with the reusable `test.yml` before building/publishing; Play
  Store work is not started.

## Key Decisions

### 1. TV-mode emulator and harness mode (FR-048, AC-005)

**Decision**: Add an explicit harness mode, with `--mode tv` as the default and `--mode touch`
available only for later touch-driven validation. In TV mode the harness uses a TV AVD
(`hd_homey_tv_avd` by default, created from the `tv_1080p` device profile and
`system-images;android-36;android-tv;x86_64`; `--avd` overrides) and verifies the target is
really Android TV before launching: leanback feature present, television UI mode reported by
`dumpsys uimode`, and the app resolves its `LEANBACK_LAUNCHER` activity. A phone AVD in TV mode
fails setup with a clear error and the AVD setup commands; the TV AVD/image itself is a local
prerequisite, not committed.

`touch` mode keeps the existing phone/touch behavior for post-TV validation, but is never run
before a TV Remote-only pass and is not part of this preview gate. The harness still honors
`--avd`, `--run-dir`, `--skip-build`, `--keep-emulator`, `--server-url`, and `--real-tuner`.

**Alternatives rejected**: booting the phone AVD and pretending it is TV (would not apply TV
UI mode/typography/leanback entry or validate D-pad); adding a new test dependency or TV
device emulator framework.

### 2. TV Remote-only input contract (FR-048, AC-005)

**Decision**: In TV mode, all focus movement, selection, activation, navigation, dialogs, and
playback controls are driven only by TV Remote key events: `KEYCODE_DPAD_UP/DOWN/LEFT/RIGHT`,
`KEYCODE_DPAD_CENTER`/`ENTER`, and `KEYCODE_BACK`. The driver finds nodes by their focused
state from `uiautomator` dumps and presses D-pad keys a bounded number of times until the
target is focused, then activates it. The driver records every input command it issues in the
run artifacts and fails the run if TV mode attempts `input tap`, `swipe`, `motionevent`,
`draganddrop`, or any coordinate-touch command; touch helpers are disabled in TV mode.

Text entry is TV Remote-first: the target field is reached and focused with D-pad, the harness
confirms the on-screen IME/software keyboard is shown, and enters the value with key-event
text input (no pointer/touch input). If a text field or IME cannot be reached by TV Remote,
that is a TV-mode defect to fix in the app, not a reason to fall back to touch.

**Alternatives rejected**: using coordinate taps for “just text entry” or buttons (would
defeat the TV Remote-first requirement); inventing a separate TV-only app input mode.

### 3. TV Remote-only pass coverage and state scenarios (FR-048, AC-005)

**Decision**: Extend the existing harness flow (keeping its seeded local HD Homey server,
temporary SQLite database, fake tuner, artifact layout, PASS/FAIL report, and external
`--server-url` support) so the default TV run performs:

- **Pairing/connection**: fresh launch empty server list, Add Server initial form and
  validation error, connecting/loading (local server paused briefly), device-code screen
  loading → code/QR/waiting, authorize via the existing web flow, success screen, View
  Channels.
- **Server list**: empty, populated, authenticated/pending states, and the post-sign-out
  pending server card.
- **Channel browsing and controls**: loading, success list, favorite toggle, hide/reveal
  hidden/unhide, search by number and name, no-search-results, loading/empty/error states,
  refresh, and the offline cached list with the offline notice and disabled preference
  controls followed by offline account/sign-out.
- **Account/sign-out**: account screen showing server/URL/user/role online and offline, back
  navigation, and Sign out returning to the server list with the server pending.
- **Playback**: open channel, loading state, real video playback (frame progression, controls
  overlay, play/pause, controls hide), Back → “Stop watching?” dialog with Keep Watching/Stop,
  and player error + Retry.

To make the required states deterministic rather than timing-dependent, the local harness
gains test-fixture controls in `harness/server.ts`:
- Pause/resume the local Next.js server (`SIGSTOP`/`SIGCONT`) to hold network-backed screens
  in their loading state while the screenshot/UI dump is captured, then resume.
- Fixture scenarios for an **empty tuner lineup** (`ChannelListUiState.Empty`) and a
  **failing stream** (player error + Retry), stopping the local server after the server is
  saved but before pairing to reach **pairing error**, stopping it after pairing (before the
  channel load) to reach **channel-list error without cache**, and expiring the displayed
  device code in the temporary database to reach the **Code expired** state.
- Each additional scenario resets app data and uses a fresh local server/tuner in the same
  run; external `--server-url` mode skips server-controlled scenarios and reports that clearly
  (as the existing offline steps do).

States not externally inducible through the real app (server-list repository loading/error)
are covered by the deterministic TV screenshot suite in Decision 4; the TV Remote-only pass
covers every user-facing flow and includes loading, empty, error, and offline states through
the scenarios above.

**Alternatives rejected**: sleeping/timing races to catch loading screens; adding debug-only
state injection to production app code; waiting five minutes for code expiry; changing web
TTL behavior for tests.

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
along its flow, including live playback frames, the controls overlay, the exit dialog, and
real loading/empty/error/offline states. Together the two sets cover the matrix below.

**State/screenshot matrix**:

| Screen | Applicable states captured/reviewed | TV Remote-only pass coverage |
| --- | --- | --- |
| `ServerList` | loading, empty (welcome), populated (Authenticated/Pending), error | empty on fresh launch; populated after pairing/back; Pending after Sign out; loading/error in deterministic suite (local storage only, not externally inducible) |
| `AddServer` | initial empty form, validation error, connecting/loading, connection error | initial form, validation error, connecting via paused server; connection error in deterministic suite |
| `Authentication` | loading, code + QR + waiting/timer, expired, error | loading via paused server, code/QR/waiting and authorize, error via stopped server, expired via temp-DB expiry; deterministic suite for visual review |
| `Success` | connected | connected in main flow |
| `ChannelList` | loading, empty, error (retryable), success visible/favorite, hidden section, search result/no results, offline cached + disabled controls | all driven with TV Remote inputs in main flow plus paused/empty/error/offline scenarios |
| `Account` | populated server/user/role | online and offline screens plus Sign out in main flow; deterministic suite for visual review |
| `Player` | loading, playing (controls visible/hidden), exit dialog, error/retry | loading via paused server, real video playback/controls/dialog/Stop, failing-stream error; deterministic suite for static error rendering |

Screens without an applicable category are noted in the inventory (for example `Success` has
no loading/empty/error/offline state; `Player` has no empty/offline state; `Account` has no
separate offline layout).

### 5. Screenshot review and recurrence (FR-049, AC-006)

**Decision**: The canonical screenshot set for the preview candidate is:
- the deterministic TV-mode screenshot suite output, and
- the TV Remote-only harness run artifacts (including real playback/player states).

The assistant inspects every captured PNG before the preview is published, records any visual
correctness findings, fixes defects in scope, recaptures, and re-reviews until clean. No
screenshots, golden images, or run artifacts are committed. The same capture + assistant
review step is required after every material Android UI change; this is documented in
`apps/android/README.md` and the root `AGENTS.md` Android testing guidance so future changes
have a durable trigger. Screenshot capture is part of `testDebugUnitTest` (so CI produces the
evidence), while assistant review remains an explicit release/change step.

**Alternatives rejected**: committing PNG baselines or a screenshot-golden service (binary
churn and false failures from font/rendering changes); relying only on the emulator harness
(transient loading and storage-error states are not reliably observable); leaving review
undocumented (breaks recurrence after future UI updates).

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

### 7. GitHub prerelease workflow and distribution (FR-050, AC-007)

**Decision**: Add `.github/workflows/android-release.yml` (separate from the web/Docker
`release.yml`):
- Triggers on pushes to `main` touching `apps/android/version.properties`/Android sources and
  on `workflow_dispatch`; concurrency-grouped.
- Reads `VERSION_NAME` from `version.properties`; computes `TAG=android-v<VERSION_NAME>` and
  skips everything if `gh release view "$TAG"` already exists (idempotent like `release.yml`).
- When a new version exists, validates through the existing reusable `test.yml` workflow
  (web + Android checks, including the screenshot capture test), builds a signed
  `assembleRelease` APK using the repository secrets, verifies signature/version, and creates
  the tag and GitHub prerelease `android-v<VERSION_NAME>` with the APK asset
  (`hd-homey-android-<VERSION_NAME>.apk`) and install notes (Android 9+, enable unknown
  sources, HD Homey 1.1.0+ server). Pinned action SHAs and minimal `contents: write`
  permissions follow existing workflow conventions.
- No Google Play/Play Console steps or metadata are added.

The first preview is published from the validated release commit as `android-v0.1.0-alpha`
with the signed APK asset. If GitHub cannot dispatch the new workflow before it exists on
`main`, create the same tag/prerelease asset from the validated build with `gh release
create --prerelease`; subsequent candidates use the workflow. Publishing is not considered
complete until the asset URL exists and the downloaded artifact passes Task T009.

**Alternatives rejected**: extending web `release.yml` and coupling Android to `v<web
version>`; publishing via a temporary Actions artifact (spec selects versioned GitHub
prerelease); Play Store internal testing track (excluded).

### 8. Verifying the published APK itself (FR-050, AC-007; AC-005 evidence)

**Decision**: Extend the harness with an `--apk <path>` option that installs the supplied APK
with `adb install -r`, derives/accepts its package name (`com.hdhomey.app` for release vs
`com.hdhomey.app.debug` for debug), and runs the TV Remote-only main pass without rebuilding
from Gradle. After publishing, the task downloads the actual prerelease asset, verifies its
signature/certificate and version/code, installs it on the TV AVD, and runs the TV-mode pass
against it. This catches R8/ProGuard release-only breakage and proves testers can install and
use the distributed APK.

**Alternatives rejected**: checking only that the release build produced a file or launching
it once without app flows (would miss release-only serialization/Hilt/player regressions).

## Project Structure

### Files to add

```text
apps/android/version.properties                                      # Android VERSION_NAME/VERSION_CODE source
.github/workflows/android-release.yml                               # validate, sign, verify, publish APK prerelease
apps/android/app/src/test/java/com/hdhomey/app/ui/screenshots/
└── TvScreenshotCaptureTest.kt                                      # deterministic TV-mode screen/state PNG capture + index
```

Tests/helpers may be split inside `apps/android/scripts/harness/` and
`apps/android/app/src/test/...` as needed to keep TypeScript/Kotlin helpers focused; no new
dependencies.

### Files to modify

```text
apps/android/scripts/android-harness.ts        # TV default mode, TV Remote-only steps, state scenarios, --apk, reports
apps/android/scripts/harness/adb.ts            # key-event focus driver, touch guard/input log, package/APK install support
apps/android/scripts/harness/emulator.ts       # TV device validation and default TV AVD selection (+ unit test)
apps/android/scripts/harness/server.ts         # pause/resume and empty/failing-stream fixture scenarios
apps/android/scripts/harness/emulator.test.ts  # extend for TV mode/AVD validation where logic extracted
apps/android/app/build.gradle.kts              # version.properties, release signing config from env
apps/android/app/src/main/... (UI files)       # only TV focus/IME/D-pad blockers found by the pass
apps/android/app/src/test/...                  # focus regressions if logic protected; screenshot suite
apps/android/README.md                         # TV AVD, TV Remote-only harness, screenshots/review, release install/versioning
.github/workflows/README.md                    # document Android prerelease workflow
AGENTS.md                                      # Android testing: TV Remote-only first; screenshot review recurrence
```

No changes to `.github/workflows/release.yml` (web/Docker release), `test.yml`, database
schema, web API contracts, or user data model.

## Supporting Artifacts

- **`data-model.md`** — not created: no schema, preference, cache, or data shape changes.
- **`research.md`** — not created: no new third-party library/API premise; TV image/AVD,
  Robolectric native graphics, and GitHub release approaches use existing repo tooling and
  are decided in this plan.
- **`contracts/`** — not created: no external API contract change; the harness CLI and release
  tag/asset conventions are internal and recorded here and in README.
- **`quickstart.md`** — not created: verification commands are listed in the plan/tasks and
  documented in the existing `apps/android/README.md`.

## Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| TV AVD/image missing on a machine | Harness preflights TV device mode and prints exact `sdkmanager`/`avdmanager` setup commands; implementation provisions the local `tv_1080p` API 36 TV AVD and documents it. |
| TV focus/IME gaps in existing Compose screens | Dedicated T003/T004 include only the fixes the TV Remote-only pass exposes; no touch fallback; repeat pass proves each blocker resolved. |
| Loading states too transient to capture | Pause local Next.js server with SIGSTOP/SIGCONT for network-backed loading; deterministic TV screenshot suite covers remaining static states; external-server mode reports skipped server-controlled scenarios. |
| Robolectric cannot capture via `captureToImage` | Use `@GraphicsMode(NATIVE)` and synchronous `View.draw(Canvas)` capture; assert non-empty PNGs; real player/video states are captured on the TV emulator harness. |
| Screenshot inventory drifts from app screens after UI changes | Test asserts the expected screen/state inventory is complete; README/AGENTS require recapture and assistant review after material UI changes; visual defects fixed before release. |
| Release signing secrets missing or keystore lost | Workflow checks secrets and `apksigner verify`; fails before creating release; keystore stored only in GitHub secrets/owner backup, never committed; document update constraint (same key needed for upgrades). |
| R8 release build breaks runtime flows | T009 downloads the published APK and runs the TV Remote-only flow against it; any ProGuard issue fixed and re-released before sharing. |
| Tag/version collision with web releases | Separate `apps/android/version.properties` and `android-v<version>` tag/prefix; existing `v<version>` release workflow untouched. |
| Publishing first workflow from a non-default branch | Workflow supports push-to-main and `workflow_dispatch`; if dispatch is unavailable pre-merge, publish the same validated tag/asset via `gh release create --prerelease` and verify with T009. |
| Run artifacts/secrets accidentally committed | Keystores/APKs/`build/` remain ignored; README/output paths under `apps/android/build/...`; final task checks `git status` and scans diff for secrets/private tuner config. |

## Gate

`plan.md` and `tasks.md` are presented together for Gate 2 review. Implementation (tasks
T001–T011) does not begin until Gate 2 PASS and explicit user approval.
