# Android Test Harness — Implementation Plan

**Feature**: `018-android-test-harness`
**Branch**: `018-android-test-harness`
**Date**: 2026-12-20
**Spec**: [`.specify/features/018-android-test-harness.md`](../../.specify/features/018-android-test-harness.md)

## Summary

Provide one local command that runs the Android owner-defined unit and
instrumentation suites twice, with the instrumentation app pointed at a
versioned mock backend and the same emulator kept online for both runs. Compare
the normalized JUnit results by test identity and outcome, not by timestamps or
durations. A separate opt-in reads a tuner URL only from ignored
`apps/android/local.properties`; mock-backed runs and CI do not read or require
it. Do not add or redefine app test scenarios owned by Features 013 and 017.

## Technical Context

- **Language/runtime**: Kotlin 2.2.10 / JDK; Python 3 standard library for the
  host-side fixture and repeatability driver.
- **Android build**: Gradle wrapper 9.4.1, Android Gradle Plugin 9.2.1, Compose
  BOM 2026.06.00.
- **Tests**: Existing `./gradlew testDebug` and
  `./gradlew connectedDebugAndroidTest`; instrumentation runs on the existing
  API 35 `google_apis` x86_64 emulator profile used by the local agent setup
  and GitHub Actions.
- **Backend inputs**: Static fixture responses checked into
  `apps/android/scripts/fixtures/`; no live web backend or tuner is contacted.
- **Local tuner configuration**: Optional `test.tuner.url` in
  `apps/android/local.properties`, which is already ignored by
  `apps/android/.gitignore`. The harness reads it only with explicit
  `--with-tuner`; it does not print the value or include it in mock-mode test
  arguments.
- **Storage**: No persistent test state. Test reports stay under Gradle's
  ignored `app/build/` tree.
- **Scope**: Harness infrastructure, deterministic fixture data, invocation
  instructions, and an existing CI instrumentation-job hookup. No app UI,
  owner-spec, or test-scenario changes.

## Constitution Check

- **Simplicity First**: Use two small Python standard-library scripts and the
  existing Gradle test tasks; add no Android runtime or test dependency.
- **Code Quality**: Keep Feature 013/017's existing suites as the source of app
  coverage. Test the harness comparison logic because a broken comparator
  would invalidate the feature's repeatability evidence.
- **Security by Default**: A tuner URL is local-only, ignored, opt-in, and not
  logged. CI uses the checked-in mock fixtures and has no tuner configuration.
- **Development Workflow**: Make the repeatability command and expected output
  directly checkable; keep Android builds independent of npm workspaces.

No constitutional exception is required.

## Decisions

### Automation interface: Python harness over a new Gradle aggregate task

The public entry point will be `python3 scripts/test_harness.py` from
`apps/android/`. It will start the fixture server, select one connected
emulator, run the two spec-named Gradle tasks twice, collect each run's XML
results, compare per-test statuses, and stop the fixture server on exit.
`./gradlew testDebug` and `./gradlew connectedDebugAndroidTest` remain the
underlying owner-defined tasks.

This is preferred over a custom Gradle lifecycle task because the driver must
manage a host process, hold one ADB serial constant across invocations, and
compare report files after each invocation. A Gradle task alias would still
need an external process or a more involved plugin, adding coupling without
replacing those responsibilities. The script will also support the existing
CI instrumentation job's one-pass invocation:
`python3 scripts/test_harness.py --task connectedDebugAndroidTest --runs 1`.

### Mock backend: host-side static HTTP fixture

`apps/android/scripts/mock_backend.py` will serve fixed API fixtures on a
local host port. The harness passes the selected port and the emulator-visible
host address to instrumentation test setup; existing owner-defined tests that
make API requests use that URL in their test-owned server fixtures. The app's
production networking and data layer remain unchanged. The current
`NavigationTest` is a launch smoke test and makes no HTTP request; no synthetic
request or additional screen scenario will be added just to exercise the
fixture. The Android Emulator documentation confirms that `10.0.2.2` reaches
the host loopback from the emulator
([networking documentation](https://developer.android.com/studio/run/emulator-networking-address)).

A host fixture is preferred over a real test backend, which would add mutable
database/service state, and over an in-process `MockWebServer`, which would
require test-process startup and coordination with the app's per-server URL
configuration. Python's standard library avoids a new runtime dependency and
does not couple Android test setup to the web app or npm. Fixtures cover only
requests made by owner-defined tests; they do not prescribe additional screen
or hardware scenarios.

### Tuner opt-in and CI

The normal command always uses mock fixtures and never reads a tuner URL. With
`--with-tuner`, the harness reads `test.tuner.url` from ignored
`apps/android/local.properties` and forwards it only to tests that already
declare a local tuner requirement. No tuner tests or assertions are added by
this feature. A missing local value makes the opt-in fail with a brief
configuration hint; it does not affect mock-mode execution.

The existing emulator instrumentation job will invoke the same harness once
with mock fixtures. The existing unit-test job and CI job boundaries otherwise
remain intact. There is no physical-device, real-tuner, or new mandatory
hardware gate.

## Verification Criteria

Run from `apps/android/`:

1. `./gradlew testDebug`
   **Pass**: exit status 0 and Gradle reports `BUILD SUCCESSFUL`; the JUnit XML
   under `app/build/test-results/testDebugUnitTest/` contains no failures,
   errors, or skipped owner-defined tests.
2. With the API 35 emulator booted,
   `./gradlew connectedDebugAndroidTest`
   **Pass**: exit status 0 and Gradle reports `BUILD SUCCESSFUL`; connected
   instrumentation XML under `app/build/outputs/androidTest-results/connected/debug/`
   contains no failures, errors, or skipped owner-defined tests.
3. `python3 scripts/test_harness.py`
   **Pass**: runs both Gradle commands twice against the same fixture process
   and emulator serial, confirms all tests passed, then prints
   `REPEATABILITY PASS: <N> test results match across 2 runs (testDebug, connectedDebugAndroidTest).`
   A missing emulator, Gradle failure, missing/empty report, failed/skipped
   test, or differing per-test outcome exits non-zero.
4. `python3 scripts/test_harness.py --task connectedDebugAndroidTest --runs 1`
   **Pass**: the CI emulator job uses fixtures, exits 0, and prints
   `MOCK BACKEND PASS: connectedDebugAndroidTest (<N> tests).`
5. `python3 -m unittest discover -s scripts/tests`
   **Pass**: harness comparator tests pass, including the regression case that
   different per-test outcomes are rejected.
6. With `test.tuner.url` set only in ignored `local.properties`,
   `python3 scripts/test_harness.py --with-tuner`
   **Pass**: exits 0 for applicable owner-defined tuner tests. Without that
   opt-in, mock mode remains runnable. `git check-ignore
   apps/android/local.properties` identifies the ignored file and
   `git diff --name-only` contains no local configuration or tuner address.

Counts are not pinned: the accepted result set is the complete set of
owner-defined tests at implementation time.

## Project Structure

```text
apps/android/
├── scripts/
│   ├── mock_backend.py              # Host fixture server
│   ├── test_harness.py              # Runs tasks and compares report results
│   ├── fixtures/                    # Static responses needed by owner tests
│   └── tests/                        # Harness comparator regression tests
├── app/
│   ├── build.gradle.kts              # Test-only mock/tuner argument plumbing
│   └── src/androidTest/              # Existing owner-defined tests; no new scenarios
├── local.properties                  # Optional local tuner URL; ignored, never committed
└── README.md                         # Operator command and local-only opt-in

.github/workflows/test.yml            # Existing emulator job calls the harness
```

**Structure decision**: Keep test-runner utilities beside the independent
Android Gradle project, fixture data versioned there, and use the repository's
existing emulator CI job rather than introducing a separate hardware workflow.

## Supporting Artifacts

No data model or external contract changes. The verified Android Emulator
networking premise and its official source are recorded above, so no separate
research file is needed. A separate quickstart is unnecessary because the
operator command and local-only configuration belong in the existing Android
README.
