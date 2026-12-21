# Feature 018: Agent-Runnable Android App Testing

> Version: 2.0
> Last Updated: 2026-12-20
> Status: Implemented
> Dependencies: Feature 013 (Android App), Feature 017 (Compose Migration)

## Problem Statement

Agents need to actually launch and test the Android app, see its screens, and confirm it is working. Existing automated checks do not let an agent boot the app on an emulator, drive it through its screens and user flows against a running HD Homey server, inspect what the app displayed, and get a clear answer about whether the app worked.

## Done when

An agent can launch the real Android app on an Android emulator against a running HD Homey server, drive it through its core screens and user flows, inspect captured screenshots, UI state, and logs, and get a clear result telling it whether the app is working.

## Functional Requirements

- **FR-001**: The harness MUST let an agent boot or use an Android emulator, launch the real Android app on it, and connect the app to a running HD Homey server reachable from the emulator.
- **FR-002**: The harness MUST let the agent drive the app through its screens and user flows, including adding or pairing a server, viewing the channel list, toggling favorites, and opening and playing a channel.
- **FR-003**: The harness MUST capture a screenshot, the UI state, and logs at each driven step.
- **FR-004**: The harness MUST leave those captured artifacts available for the agent to inspect and judge whether the app worked.
- **FR-005**: The harness MUST produce a clear pass/fail result for the run.
- **FR-006**: A locally running HD Homey server can be part of the setup as the server the app connects to.
- **FR-007**: A real tuner MAY be configured locally through untracked configuration to provide real channels; a real tuner or physical hardware MUST NOT be required for CI.
- **FR-008**: Tracked files MUST NOT contain the user's private tuner address or other private tuner configuration.

## Acceptance Criteria

- [x] **AC-001**: With a running HD Homey server reachable from an Android emulator, an agent can invoke the harness and it boots or uses the emulator, launches the real Android app, and drives it through adding or pairing a server, viewing the channel list, toggling a favorite, and opening and playing a channel.
- [x] **AC-002**: After a run, the agent can inspect a screenshot, UI state, and logs captured at each driven step and see what the app displayed and did at that step.
- [x] **AC-003**: The run ends with a clear pass/fail result; when the app cannot reach the server, crashes, fails to play the selected channel, or does not reach the expected screen/state for a step, the result is a failure rather than a pass.
- [x] **AC-004**: The harness runs against the locally running HD Homey server without any real-tuner configuration; when real-tuner channels are enabled through untracked local configuration, tracked files remain unchanged and do not contain the user's private tuner address.

## Not doing

- Requiring a mock-backend server.
- Making repeat-run comparison the goal of the harness.
- Treating re-running the existing Gradle test suites and comparing their results as the harness outcome.
- Changing the Android app's user-facing behavior.
- Changing CI workflows or requiring a real tuner or physical device in CI.
- Committing the user's private tuner address, credentials, or other private tuner configuration.
- Prescribing implementation design, including driver or interface mechanics and how the HD Homey server is started.

## Edge Cases

- **No HD Homey server reachable from the emulator**: The run reports a clear failure and preserves its captured artifacts rather than hanging or reporting a pass.
- **No real tuner configured or no channels available**: The harness still launches the app and attempts the flows; if a channel cannot be found or played, the step fails clearly rather than passing.
- **Emulator unavailable or fails to boot**: The run reports a clear failure with its captured output rather than hanging.
