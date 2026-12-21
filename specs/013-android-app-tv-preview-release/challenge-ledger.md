Pass 1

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
