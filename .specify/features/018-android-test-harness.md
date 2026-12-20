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

- **FR-001**: The capability MUST let maintainers and agents run Android app tests using an Android emulator and a mock backend, with repeatable test assertions and outcomes for equivalent inputs.
- **FR-002**: An automated run MUST provide a completion result that identifies whether the Android app tests passed or failed.
- **FR-003**: The capability MUST allow an operator to opt into applicable real-tuner testing through local-only, untracked configuration; real-tuner availability MUST NOT be required for mock-backed testing or CI use.

## Acceptance Criteria

- [ ] **AC-001**: An agent runs the Android app tests against an emulator and mock backend and receives a pass/fail result based on the test assertions, without connecting to a real tuner.
- [ ] **AC-002**: Repeating the same mock-backed test run with equivalent inputs produces the same assertion outcomes and pass/fail result.
- [ ] **AC-003**: The mock-backed emulator tests complete in an environment without a real tuner, tuner address, or network access to tuner hardware.
- [ ] **AC-004**: With local-only untracked tuner configuration present, an operator can opt into applicable real-tuner tests; without that configuration, mock-backed tests remain runnable.
- [ ] **AC-005**: After local tuner configuration is supplied, the tracked changes contain neither the local configuration nor its tuner address or secrets.

## Not doing

- Implementing the testing capability in this specification pass.
- Changing the Android app's user-facing behavior.
- Requiring real-device or real-tuner coverage in CI.
- Committing device addresses, credentials, or other secrets.
- Prescribing an automation interface, implementation stack, or fixture architecture.
- Creating or updating a PR.

## Open Questions

- [ ] Which Android app workflows must the harness exercise, beyond running the app's applicable tests? This draft specifies the execution capability, not a coverage matrix.
