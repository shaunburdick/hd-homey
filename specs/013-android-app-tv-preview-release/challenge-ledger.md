Pass 2

## Pass 1 — Gate 1: TV preview spec

## Open findings

### Finding 1 — Remote-first validation has no bounded coverage

The user asked to “test that everything works with remotes first.” FR-048 and AC-005 require validating “supported app interactions” before touch-based validation (`.specify/features/013-android-app.md:305,318`), but neither defines which interactions, flows, or states count. “Supported” leaves the tested set to whoever runs the harness; a run could pass while omitting a screen or action the user meant by “everything.” The prior Phase 3 handoff also says the existing harness did not document remote-driven acceptance coverage (`specs/013-android-app-tv-preview-release/pm-handoff.json:8`).

Question for the author: Which app flows, screens, and interactions must the remote-first harness run cover, and does “before touch-based validation” mean before any touch validation of those same flows? The smallest safer alternative is to define the covered user-visible interaction set in observable terms, without prescribing harness implementation.

### Finding 2 — Screenshot coverage and review obligation are not testable or bounded

The user explicitly asked to “review screenshots of every screen,” so screenshot review is supported by a real need. But FR-049/AC-006 do not establish what is a screen (for example, whether loading/error states or app-owned dialogs count), who confirms visual correctness, or whether the all-screens review applies only to this first preview or to future app changes as well (`.specify/features/013-android-app.md:306,319`). The prior handoff says 17 screenshots were reported but are absent from this checkout and visual review remains outstanding (`specs/013-android-app-tv-preview-release/pm-handoff.json:9`). If this is an ongoing requirement, keeping every screen's screenshots current and reviewed after UI changes creates recurring work beyond the one-time preview request.

Question for the author: For this preview, what counts as an app screen and who performs the review; is the obligation limited to the first preview candidate or intended to recur for every future UI change? The smallest safer alternative is to scope review to the app-authored screens in the preview candidate and name the reviewer/observable sign-off.

## Decisions under challenge

### First tester distribution — DEFENDED

The user chose a versioned GitHub prerelease APK as the first tester distribution channel and asked to publish to the repository before Play Store work. FR-050/AC-007 state that testers can download and install that APK before Play Store publication work begins (`.specify/features/013-android-app.md:307,320`). This is a user-facing, observable outcome and does not add Play Store work; the explicit Not doing item excludes Play Store preparation/publishing for the initial preview (`.specify/features/013-android-app.md:642`). No contrary evidence found.

## Cut list

Fewer than three credible candidates:

1. **Overview “Done when” (`.specify/features/013-android-app.md:17`).** It summarizes AC-005–AC-007 without adding an outcome. Keeping it for a year means synchronizing another paraphrase whenever those criteria change; the planner added it, and no separate reader need is recorded.
2. **The three new User Validation checklist bullets (`.specify/features/013-android-app.md:590–592`).** They repeat AC-005–AC-007. Keeping them for a year means maintaining a second checklist copy; the planner added them, while the acceptance criteria already provide the canonical review targets.

The FRs, ACs, and changelog entry each have a distinct specification or history role; I found no third removal that would be a credible cut rather than removing the requested outcome or its traceability.

## Verdict

**HOLD.** The selected GitHub prerelease APK outcome is defended and the three requested outcomes are grounded in the user's verbatim request. AC-005 and AC-006 remain materially ambiguous: the remote-validation coverage cannot be reliably judged, and the screenshot obligation has no defined review boundary or duration. Resolve the two findings before Gate 1 approval. No constitution conflict identified.

## Author revision for second and final Gate 1 pass

### Finding 1 — Addressed in the draft

The product owner defined “all user-facing flows” as pairing/connection, server list, channel browsing and controls, account/sign-out, and playback, including the applicable loading, empty, error, and offline states. “Remote-first” means a TV Remote-only pass over that scope before any touch-driven validation. FR-048 and AC-005 now state this scope and order. The physical input is consistently named “TV Remote” to distinguish it from remote network access.

### Finding 2 — Addressed in the draft

The product owner defined screenshot coverage as every screen and its applicable loading, empty, error, and offline states, repeated for the initial preview candidate and every material UI update. The user explicitly requested the assistant as reviewer. FR-049 and AC-006 now record those boundaries.

### Cut list — Applied

- Removed the duplicate overview “Done when” sentence; AC-005–AC-007 remain the acceptance source.
- Removed the three redundant User Validation checklist bullets for TV Remote validation, screenshot review, and GitHub prerelease installation; the corresponding acceptance criteria retain each requested outcome.

### Verdict

Draft revised for the second and final Gate 1 pass. The original HOLD remains the prior-pass result; this entry records the author response and does not pre-empt the re-review verdict.

## Pass 2 — Gate 1 final review

### Finding 1 — TV Remote-only coverage: DEFENDED

The prior coverage finding is resolved. AC-005 now names the covered flows
(pairing/connection, server list, channel browsing and controls,
account/sign-out, and playback), includes applicable loading, empty, error,
and offline states, and requires a TV Remote-only pass before any
touch-driven validation (`.specify/features/013-android-app.md:316`). This
faithfully represents the product-owner decisions recorded in the handoff
(`specs/013-android-app-tv-preview-release/pm-handoff.json:21-22`) and
converts “everything” into a reviewable scope.

### Finding 2 — Screenshot coverage and recurrence: DEFENDED

The prior coverage/reviewer finding is resolved. AC-006 requires screenshots
for every app screen and its applicable loading, empty, error, and offline
states, for the initial preview candidate and after every material UI update;
it names the assistant as reviewer (`.specify/features/013-android-app.md:317`).
This matches the product-owner answer and the user's explicit reviewer
direction (`specs/013-android-app-tv-preview-release/pm-handoff.json:23,26`).
The recurring cost is recapturing and reviewing the app only after material
UI changes, rather than after every code change. That bounded cost is
proportionate to the user's stated goal of checking that every screen looks
right and reduces the risk of unreviewed visual regressions. “Applicable”
states sensibly avoids requiring inapplicable states on every screen.

### Decision — Cut-list removals preserve intent: DEFENDED

The overview “Done when” sentence and the three User Validation checklist
bullets identified in Pass 1 are removed. AC-005–AC-007 remain intact as the
canonical criteria for TV Remote validation, screenshot review, and first
tester distribution (`.specify/features/013-android-app.md:314-318`); the
changelog records both removals (`.specify/features/changelog.md:9`). No
requested outcome or its acceptance coverage was lost.

### Decision — First tester distribution: DEFENDED precedent

AC-007 still requires an installable, versioned GitHub prerelease APK before
Google Play Store publication work begins (`.specify/features/013-android-app.md:318`).
The user-selected distribution channel remains unchanged. The Not doing
exclusion of Play Store work for this preview remains in place
(`.specify/features/013-android-app.md:642`).

## Cut list

Fewer than three candidates; the two prior cut candidates are applied:

1. **Overview “Done when” sentence — removed.** Keeping it for a year would
   require synchronizing a summary with the three acceptance criteria; the
   planner added it, and no separate reader need was recorded.
2. **Three User Validation checklist bullets — removed.** Keeping them for a
   year would require maintaining a duplicate checklist; the planner added
   them, and the ACs remain the canonical review targets.

No third cut is justified: the remaining FRs, ACs, and changelog entry each
serve a distinct specification or history role.

## Verdict

**PASS.** Both prior findings are resolved in testable, user-aligned criteria;
the cut-list removals preserve all three requested outcomes; the GitHub
prerelease distribution decision is unchanged. The screenshot-review
recurrence has a bounded trigger and a proportionate maintenance cost. No
constitution conflict identified. This was a Gate 1 artifact review; no
implementation or screenshot verification was performed.

## Pass 1 — Gate 2: Plan and tasks

## Open findings

### Finding 1 — The TV Remote-only pass does not fully exercise remote input

The approved AC-005 requires a TV Remote-only pass over all user-facing flows
and applicable states. The plan says text fields will be focused with D-pad
but then populated with “key-event text input” rather than by operating the
TV on-screen keyboard with TV Remote keys (`plan.md:111-114`); T002 likewise
allows `text` commands in its pass log (`tasks.md:37-41`). That checks that
the field accepts injected text, not that a user can enter text using the TV
Remote. The plan also relegates some error/loading states, including
ServerList loading/error and AddServer connection error, to screenshot-only
coverage (`plan.md:154-157,182-186`); those images do not verify any
TV-Remote-operated controls in those states.

Question for the author: How will the plan exercise TV Remote text entry and
any actionable controls in states currently covered only by screenshots?
The smallest safer alternative is to drive the on-screen keyboard and
applicable retry/cancel/navigation controls with TV Remote key events, adding
only the emulator scenarios needed to expose those states.

### Finding 2 — A public prerelease can precede remote and visual verification

The plan says the first preview is published from a validated release commit,
but the task graph does not enforce that order. T008 publishes on a main-branch
push touching Android sources/version or by manual dispatch, and its only
declared dependency is T007 (`plan.md:242-261`; `tasks.md:142-166`). It does
not depend on the TV Remote pass (T003/T004) or screenshot review (T006).
The reusable `test.yml` runs unit/lint/build checks but not the TV harness or
assistant review (`.github/workflows/test.yml:113-250`). T009 tests the
downloaded APK only after T008 has published it (`tasks.md:168-183`), so a
broken or unreviewed APK can already be publicly downloadable.

The smallest safer alternative is to gate public publication on completed
AC-005/AC-006 checks and a TV Remote run of the signed candidate APK, then
retain T009 as a post-publication check of the actual downloaded asset.

### Pre-mortem

Three months on, reviewers may dread this feature because the release workflow
can publish before the manual TV Remote and visual checks, while the first
release-APK test happens only after publication. What in this plan prevents
that premature release, and how will the task sequence make the validation
gate unavoidable?

## Decisions under challenge

### Requirement/task traceability and scope — DEFENDED

FR-048/AC-005 map to T001-T004, T009, T010, and T011; FR-049/AC-006 map to
T005-T006, T010, and T011; FR-050/AC-007 map to T007-T011. Every task cites
at least one relevant requirement or acceptance criterion. No task implements
an item in Not doing, and no constitution conflict is apparent. The selected
TV AVD, test fixtures, signing, versioning, and separate Android release
workflow are tied to the accepted TV validation and GitHub prerelease outcomes.

### Documentation reader needs — DEFENDED

T010's three destinations answer distinct needs: `apps/android/README.md`
explains local TV AVD/harness use and APK installation; `.github/workflows/README.md`
is the existing workflow inventory and does not yet explain the Android
release workflow, its triggers, or signing secrets; root `AGENTS.md` gives
agents the mandatory TV Remote-first and recurring screenshot-review
instructions. The planned updates are justified; no standalone guide is
added.

## Cut list

Fewer than three credible candidates:

1. **The `apps/web && npm test` check in T011.** The plan makes no web changes,
   while T008 already runs the reusable `test.yml` release validation before
   publishing. Keeping this duplicate check for a year adds another full web
   test run per Android preview without unique coverage. The architect added
   it; no Android requirement or distinct failure it catches is named.
2. **T009's second install of the same APK as an “update” check.** T009 already
   verifies and installs the published APK. Reinstalling the identical
   version does not prove an upgrade from an earlier release; keeping it adds
   an extra emulator step without a distinct user outcome. The architect
   added it; the user asked for an installable first preview, not a same-file
   reinstall.

No third cut is justified: the remaining tasks support an accepted criterion,
cover a distinct state/reader need, or provide the final integration/release
check.

## Verdict

**HOLD.** The plan and tasks trace to the approved outcomes and stay within
Not doing, but T002 and the screenshot-only state coverage do not demonstrate
the approved TV Remote-only scope, and T008 can publish before T003/T004/T006
are complete. Resolve both findings and remove or justify the two cut-list
items before Gate 2 passes. No constitution conflict identified.

## Pass 2 — Gate 2 final review

## Decisions under challenge

### Prior Finding 1 — TV Remote text entry and applicable-state controls: DEFENDED

The revised plan now operates the TV on-screen keyboard with D-pad/Center,
explicitly rejects injected text and touch input, and checks field values
(`plan.md:117-145`; `tasks.md:31-50`). T004 exercises the listed applicable
states and their controls via TV Remote keys, including the debug-only
ServerList loading/error fixture (`plan.md:147-201`; `tasks.md:75-111`).
This resolves the first HOLD finding while keeping the fixture out of release
behavior.

### Prior Finding 2 — Publication ordering: DEFENDED

Push-triggered and `publish=false` workflow runs now build and validate
non-public candidates only. Publication requires a manual `publish=true`
dispatch, completed candidate validation, screenshot review, and protected
environment approval (`plan.md:283-322`; `tasks.md:150-221`). The dependency
chain T007 → T008 → T009 makes the review precede publication; the signed
candidate TV Remote run is a required job. This resolves the premature-publication
finding, subject to the separate candidate-state feasibility finding below.

### Requirement/task traceability and prior cuts — DEFENDED

The revised task list still assigns every task an FR/AC and a proving check;
T001–T004 cover FR-048/AC-005, T005 and T008 cover FR-049/AC-006, T006–T009
cover FR-050/AC-007, T010 verifies the distributed APK against AC-005/AC-007,
T011 documents the approved outcomes, and T012 closes across FR-048–FR-050
and AC-005–AC-007. Removing the duplicate web test leaves T007's reusable
`test.yml` validation as the test evidence; removing the same-APK reinstall
does not remove validation of the actual published asset (`tasks.md:150-186,
223-238,259-276`). No required outcome or its traceability was lost.

## Open findings

### Finding 1 — Signed candidate pass requires a debug-only fixture

The candidate workflow is specified to run the full TV Remote-only harness,
including all state scenarios, against the signed release APK
(`plan.md:296-301`; `tasks.md:163-186`). But ServerList loading/error can only
be induced through the `BuildConfig.DEBUG`-guarded launch fixture, which the
plan explicitly removes from release builds (`plan.md:188-193`; `tasks.md:92-96`).
The signed candidate therefore cannot run the “full” state scenario set as
written while also preserving the stated no-fixture release behavior. T004
covers those states on the debug app, but the plan does not partition that
coverage from T007's signed-candidate run.

The smallest safer alternative is to state that T004's TV Remote pass on the
debug app covers the two fixture-only states, while T007 runs the signed
candidate over production-reachable flows/states; make both results explicit
prerequisites of publication. Do not add the debug fixture to the release APK.

Question for the author: Which APK is expected to exercise the
ServerList-only fixture states, given that the signed candidate has no fixture
path?

## Cut list

Fewer than three candidates; both prior cut items are applied without losing
traceability:

1. **Duplicate web test in the final task — removed.** T012 relies on the
   reusable `test.yml` validation already run by T007 and explicitly avoids a
   second web test suite (`tasks.md:259-276`). Keeping it for a year would add
   a redundant web test run to each Android preview; the architect added it,
   and the plan makes no web changes.
2. **Same-APK reinstall as an update check — removed.** T010 verifies the
   actual published APK's download, signature, installation, and TV Remote
   pass; it explicitly makes no same-APK upgrade claim (`plan.md:329-334`;
   `tasks.md:223-238`). Keeping the extra install step would add recurring
   emulator work without testing an upgrade from a prior version; the
   architect added it, and the user asked for an installable first preview.

No third cut is justified: the remaining tasks trace to AC-005–AC-007, a
distinct reader need, or an end-to-end release check. No task enters the
approved Not doing scope.

## Stop notice and verdict

**HOLD.** The two prior HOLD findings are resolved, and both cut-list
removals preserve the approved acceptance coverage. However, the candidate
workflow still requires a full signed-APK state pass that cannot use the
debug-only ServerList fixture. Clarify the split between debug-only state
coverage and the signed-candidate pass, and require both before publication.
No constitution conflict identified.

This was Gate 2 pass 2, the final permitted pass for the plan/tasks artifact.
Do not run a third review pass; route this remaining task to the PM for the
user's approval decision.
