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
