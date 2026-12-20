# Android Test Harness — Implementation Plan

**Feature**: `018-android-test-harness`
**Branch**: `018-android-test-harness`
**Date**: 2026-12-20
**Spec**: [`.specify/features/018-android-test-harness.md`](../../.specify/features/018-android-test-harness.md)

## Summary

Provide one local command that runs the Android owner-defined unit and
instrumentation suites twice with unchanged test inputs. Keep the same
deterministic emulator for both instrumentation runs and compare normalized
JUnit results by test identity and outcome, ignoring timing metadata. The
driver uses the suites' existing test inputs; it adds no backend, app URL
plumbing, test scenario, or CI integration. CI keeps its existing direct
Gradle invocations.

The approved spec also retains optional local-only real-tuner testing. The
current owner-defined suites have no applicable real-tuner test: unit tests use
test doubles, and `NavigationTest` only launches the initial screen without
making an HTTP request. Do not add tuner configuration or claim AC-002 is
implemented until the product owner resolves how that criterion applies
without changing Feature 013/017 coverage.

## Technical Context

- **Language/runtime**: Existing Android Kotlin/JDK project; Python 3 standard
  library for the repeatability driver and its comparator tests.
- **Android build**: Existing Gradle wrapper and Android Gradle Plugin.
- **Tests**: Existing `./gradlew testDebug` and
  `./gradlew connectedDebugAndroidTest`; instrumentation runs on the existing
  API 35 `google_apis` x86_64 emulator profile.
- **Inputs**: No host backend or external service. Use only inputs already
  defined by the owner suites.
- **Storage**: Keep per-run report snapshots in temporary storage; Gradle
  reports remain under the ignored `app/build/` tree.
- **Scope**: Local repeatability driver, comparator regression tests, and
  operator instructions. No app URL/configuration plumbing, owner-spec,
  test-scenario, or CI changes.

## Constitution Check

- **Simplicity First**: Use one small Python standard-library driver and the
  existing Gradle test tasks; add no Android runtime or test dependency.
- **Code Quality**: Keep Feature 013/017's existing suites as the source of app
  coverage. Test the comparison logic because a broken comparator would
  invalidate the feature's repeatability evidence.
- **Security by Default**: Do not add or log tuner configuration. CI has no
  physical-tuner requirement and remains on its current direct Gradle path.
- **Development Workflow**: Make the repeatability command and expected output
  directly checkable; keep Android builds independent of npm workspaces.

No constitutional exception is required. AC-002's real-tuner portion is an
unresolved product question, not a basis for adding test coverage or
configuration in this feature.

## Decisions

### Automation interface: Python driver over a new Gradle aggregate task

The public entry point will be `python3 scripts/test_harness.py` from
`apps/android/`. It will run `./gradlew testDebug` twice and
`./gradlew connectedDebugAndroidTest` twice. It will keep the same selected
emulator serial for both instrumentation runs, snapshot each invocation's XML
results before the next run, and compare the complete per-test identity and
outcome sets.

This is preferred over a custom Gradle lifecycle task because the driver must
manage repeated Gradle invocations, hold one ADB serial constant across
instrumentation runs, and compare report files after each invocation. A Gradle
task alias would still need an external process or a more involved plugin,
adding coupling without replacing those responsibilities. The driver is local
only; CI continues running its existing direct Gradle commands.

The driver must not set app URL arguments or start a backend. The currently
tracked instrumentation test, `NavigationTest`, launches the initial screen
and asserts its title; it makes no HTTP request. Existing unit tests exercise
their owner-defined behavior with test doubles. These facts make a mock
backend unnecessary and leave no applicable existing real-tuner test for
AC-002.

### Real-tuner option: pending product clarification

The spec's local-only tuner option cannot be connected to an applicable
existing owner-defined test based on the current test inventory. Do not invent
a test scenario, change Features 013/017, or add unused local URL plumbing.
Before claiming AC-002, ask whether the criterion should be deferred/removed
until an owner-defined tuner test exists, or whether the owner intends to
define applicable coverage separately. Until answered, implementation can
deliver AC-001 and the no-tuner-required behavior only; it cannot claim full
spec completion.

## Verification Criteria

Run from `apps/android/`:

1. `python3 -m unittest discover -s scripts/tests`
   **Pass**: comparator regression tests pass, including rejection of changed,
   missing, or failed per-test outcomes; unittest exits 0 and prints `OK`.
2. With one API 35 `google_apis` x86_64 emulator booted,
   `python3 scripts/test_harness.py`
   **Pass**: the driver runs each spec-named Gradle task twice, keeps the same
   emulator serial for both instrumentation runs, confirms all tests execute
   and pass, and prints
   `REPEATABILITY PASS: <N> test results match across 2 runs (testDebug, connectedDebugAndroidTest).`
   A missing emulator, Gradle failure, missing/empty report, failed/skipped
   test, or differing per-test identity/outcome exits non-zero.
3. Each driver invocation runs `./gradlew testDebug` and
   `./gradlew connectedDebugAndroidTest`; each must exit 0 and report
   `BUILD SUCCESSFUL`. The unit results are under
   `app/build/test-results/testDebugUnitTest/`; connected instrumentation
   results are under `app/build/outputs/androidTest-results/connected/debug/`.
   The driver snapshots these reports after each run before comparing.
4. The GitHub Actions workflow remains unchanged and continues its existing
   direct Gradle invocations: `./gradlew testDebugUnitTest` and
   `./gradlew connectedDebugAndroidTest`. CI must not invoke this local driver
   or require physical tuner hardware.
5. AC-002's local real-tuner opt-in is not verifiable from the current suites:
   no owner-defined test consumes a tuner endpoint. Treat it as unresolved;
   do not add configuration, claim this criterion passes, or add coverage
   without the product decision described above.

Test counts are not pinned. The driver compares the full owner-defined result
sets present at implementation time and requires each result to be successful.

## Project Structure

```text
apps/android/
├── scripts/
│   ├── test_harness.py              # Runs Gradle suites twice and compares results
│   └── tests/                       # Harness comparator regression tests
└── README.md                        # Local repeatability command and expected output

apps/android/app/src/                # Owner-defined suites, unchanged
.github/workflows/test.yml           # Existing direct Gradle invocations, unchanged
```

**Structure decision**: Keep the driver beside the independent Android Gradle
project. Do not add fixtures, change Android test configuration, or route CI
through the local repeatability command.

## Supporting Artifacts

No data model or external contract changes. The operator command and expected
output belong in the existing Android README. No additional backend or
configuration documentation is needed. AC-002 remains pending product
clarification because current owner-defined tests do not include a
real-tuner-applicable scenario.
