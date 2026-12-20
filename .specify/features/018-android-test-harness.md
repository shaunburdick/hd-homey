# Feature 018: Agent-Runnable Android App Testing

> Version: 1.0
> Last Updated: 2026-12-20
> Status: Draft
> Dependencies: Feature 013 (Android App), Feature 017 (Compose Migration)

## Problem Statement

Maintainers and agents need to run Android app tests repeatably using an Android emulator and mock backend, without depending on a real HDHomeRun tuner. A real tuner may be used for optional local testing when configured privately, but it must not be a prerequisite for CI.

## Done when

An agent can run Android app tests in a deterministic emulator against a mock backend, with optional local-only real-tuner use and no CI requirement for physical tuner hardware.

## Functional Requirements

- **FR-001**: The capability MUST let an operator run the Android app's owner-defined test suites without adding to their coverage: `testDebug`, including the existing ViewModel unit tests, the Compose UI tests required for each screen, and navigation route-transition tests; and `connectedDebugAndroidTest` on an Android emulator. Emulator instrumentation uses a mock backend and deterministic inputs and outcomes. Feature 018 owns running these suites repeatably; Features 013 and 017 retain ownership of app behavior and test coverage.
- **FR-002**: The capability MUST allow an operator to opt into applicable real-tuner testing through local-only, untracked configuration; real-tuner availability MUST NOT be required for mock-backed testing or CI use.

## Acceptance Criteria

- [ ] **AC-001**: An agent runs `./gradlew testDebug` and `./gradlew connectedDebugAndroidTest`; the latter runs on an Android emulator against the mock backend. The run passes only when both commands complete with all owner-defined tests executed and all assertions passing, and fails otherwise. The mock-backed run does not require a real tuner.
- [ ] **AC-002**: With local-only untracked tuner configuration present, an operator can opt into applicable real-tuner tests. Without that configuration, mock-backed tests remain runnable; tracked changes contain neither the local configuration nor its tuner address or secrets.

## Not doing

- Changing the Android app's user-facing behavior.
- Defining or changing Android app test coverage owned by Features 013 and 017.
- Requiring real-device or real-tuner coverage in CI.
- Committing device addresses, credentials, or other secrets.
- Prescribing an automation interface, implementation stack, or fixture architecture.
