# Android Test Harness — Tasks

**Feature**: `018-android-test-harness`
**Total tasks**: 5

1. **T001 — Add the repeatability driver** (FR-001, AC-001)
   Add `scripts/test_harness.py` to run `./gradlew testDebug` twice and
   `./gradlew connectedDebugAndroidTest` twice, keeping the same emulator
   serial for both instrumentation runs. Snapshot each run's XML reports,
   require every owner-defined test to execute and pass, then compare test
   identity and outcome while ignoring timing metadata. Do not start a backend,
   pass app URL arguments, or change test inputs.

2. **T002 — Protect result comparison with regression tests** (FR-001,
   AC-001)
   Add Python standard-library unittest coverage proving matching successful
   results pass and changed, missing, or failed results are rejected. Add no
   Android test scenario.

3. **T003 — Document the local repeatability entry point** (FR-001, AC-001)
   Update `apps/android/README.md` with Python/SDK/emulator prerequisites, the
   driver command, the direct Gradle commands it runs, and expected pass output.
   Do not document a mock backend, CI harness invocation, or tuner option.

4. **T004 — Resolve real-tuner applicability before implementation claims**
   (FR-002, AC-002)
   The current unit tests use test doubles and the only instrumentation test
   (`NavigationTest`) makes no HTTP request. Ask the product owner whether
   AC-002 should be deferred/removed until an owner-defined real-tuner test
   exists, or whether applicable coverage will be defined separately. Do not
   add tuner configuration, test scenarios, or owner-spec coverage while this
   is unresolved.

5. **T005 — Verify repeatability and unchanged CI path** (AC-001; AC-002
   pending product decision)
   Run `python3 -m unittest discover -s scripts/tests`, then
   `python3 scripts/test_harness.py` with one booted API 35 emulator. Confirm
   both suites pass twice with matching per-test results and expected
   `REPEATABILITY PASS: <N> test results match across 2 runs (testDebug, connectedDebugAndroidTest).`
   output. Confirm `.github/workflows/test.yml` still uses its direct Gradle
   test invocations. Do not claim AC-002 passes until T004 is resolved.

## Order and Dependencies

```text
T001 ──► T002 ──► T003 ──► T005
T004 ────────────────────► T005 (AC-002 remains gated on product decision)
```

T004 is a product clarification, not an implementation task. No task changes
Feature 013/017 coverage, adds app scenarios, changes CI, or requires physical
tuner hardware.
