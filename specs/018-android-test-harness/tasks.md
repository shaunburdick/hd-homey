# Android Test Harness — Tasks

**Feature**: `018-android-test-harness`
**Total tasks**: 8

1. **T001 — Add test-only backend configuration plumbing** (FR-001, AC-001)
   Add a Gradle property/Instrumentation argument path for the harness-provided
   mock URL without changing the app's production URL or default behavior.

2. **T002 — Add the static host mock backend** (FR-001, AC-001)
   Add a Python standard-library HTTP fixture server and checked-in responses
   for API requests made by the existing owner-defined tests. Keep responses
   deterministic and avoid adding test scenarios.

3. **T003 — Add repeatability harness and result normalization** (FR-001, AC-001)
   Add `scripts/test_harness.py` to hold one mock backend and one emulator
   serial while it runs `./gradlew testDebug` twice and
   `./gradlew connectedDebugAndroidTest` twice. Collect XML results after each
   run, require each suite to report at least one test and all tests to pass,
   and compare each test's identity and outcome while ignoring time/duration
   fields.

4. **T004 — Protect comparator behavior with a regression test** (FR-001,
   AC-001)
   Add a Python standard-library unittest proving that matching successful
   results pass and a changed/missing/failed result is rejected. This protects
   the harness's core repeatability assertion; it adds no Android scenario.

5. **T005 — Add local-only tuner opt-in** (FR-002, AC-002)
   Read the tuner URL only from ignored `apps/android/local.properties`, require
   explicit `--with-tuner`, and forward it only to applicable owner-defined
   tests. Keep the normal mock path independent of tuner configuration and do
   not print or track the value.

6. **T006 — Run the existing emulator CI job with mock fixtures** (FR-001,
   FR-002, AC-001)
   Change the existing Android instrumentation workflow step to invoke
   `python3 scripts/test_harness.py --task connectedDebugAndroidTest --runs 1`
   inside its current API 35 emulator runner. Do not add a hardware job or
   tuner requirement.

7. **T007 — Document the operator entry point** (FR-001, FR-002, AC-001,
   AC-002)
   Update `apps/android/README.md` with Python/SDK/emulator prerequisites,
   repeatability and CI commands, expected pass output, and the ignored
   local.properties tuner opt-in. Do not include a concrete tuner address.

8. **T008 — Verify repeatability and local-only boundary** (AC-001, AC-002)
   Run `python3 -m unittest discover -s scripts/tests`, then
   `python3 scripts/test_harness.py` on one booted emulator. Confirm two
   successful per-test result sets match, `apps/android/local.properties` is
   ignored, and no local configuration or tuner address appears in tracked
   changes.

## Order and Dependencies

```text
T001 ──► T002 ──► T003 ──► T004
                    ├────► T005
                    ├────► T006
                    └────► T007
T004 + T005 + T006 + T007 ──► T008
```

All tasks are sequential where indicated; no parallel work is needed for this
small harness. No task changes Feature 013/017 coverage, adds app scenarios,
requires a physical tuner, or adds a hardware CI gate.
