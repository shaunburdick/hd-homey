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

- **FR-001**: The capability MUST run the Android test obligations defined by Feature 017: the `testDebug` suite, including existing ViewModel unit tests and Compose UI tests for ServerList, AddServer, Authentication, ChannelList, Player, and Success screens (rendering, key elements, and applicable loading/error/empty states), plus navigation route-transition tests; and the `connectedDebugAndroidTest` instrumentation suite on an Android emulator, including Compose replacements for the existing channel-selection, error-state, and channel-list-navigation instrumentation tests. Emulator instrumentation uses a mock backend and deterministic inputs and outcomes. Feature 018 owns running these tests; Features 013 and 017 remain the owners of app behavior and test coverage.
- **FR-002**: The capability MUST allow an operator to opt into applicable real-tuner testing through local-only, untracked configuration; real-tuner availability MUST NOT be required for mock-backed testing or CI use.

## Acceptance Criteria

- [ ] **AC-001**: An agent runs `./gradlew testDebug` and `./gradlew connectedDebugAndroidTest`, with the latter running on an emulator against the mock backend. The first command executes the existing ViewModel tests, each named screen's Compose UI test, and navigation transition tests; the second executes the Compose instrumentation tests named in FR-001. The run reports pass only when both commands complete with all required tests executed and all assertions passing, and reports fail otherwise. No real tuner is connected.
- [ ] **AC-002**: Repeating the same mock-backed test run with equivalent inputs produces the same assertion outcomes and pass/fail result.
- [ ] **AC-003**: The mock-backed emulator tests complete in an environment without a real tuner, tuner address, or network access to tuner hardware.
- [ ] **AC-004**: With local-only untracked tuner configuration present, an operator can opt into applicable real-tuner tests; without that configuration, mock-backed tests remain runnable.
- [ ] **AC-005**: After local tuner configuration is supplied, the tracked changes contain neither the local configuration nor its tuner address or secrets.

## Not doing

- Changing the Android app's user-facing behavior.
- Defining or changing Android app test coverage owned by Features 013 and 017.
- Requiring real-device or real-tuner coverage in CI.
- Committing device addresses, credentials, or other secrets.
- Prescribing an automation interface, implementation stack, or fixture architecture.
