# Phase 05 (`automation/step_iterator.js`) supervised Run 1 -- 2026-09-11

## TL;DR

Run 1 (Phase 5A, `P5A-01` through `P5A-11`, `--log-dir automation/.step-logs/phase05-5a`,
model `minimax/minimax-m3`) ran for **4h 33m** (2026-09-11 15:44:37Z to 20:18:12Z),
closed **8 of 11** `P5A-*` rows cleanly (`P5A-01` through `P5A-08`), then exited with
`summary.json`'s `status: "step-failed"` on `P5A-09` after exhausting all 3 attempts.

**The `step-failed` exit is a false negative, not a real blocker.** `P5A-09`'s actual
work is complete and correctly committed (`git log` shows `a4b0396
P5A-09-model-change-procedure: ...`, 9 files, 1708 insertions; the ledger checkbox is
`- [x]`; attempt 3's own `act-text.txt` says verbatim "**P5A-09 closed.**" with every
closing gate passing and the correct `STEP_RESULT: P5A-09 closed` trailer). The script
misclassified this as `step-failed` because of a genuine bug in `classifyFailure()`
(see "Root-cause: the `before`-was-already-`true` bug" below) that pre-dates this
session's own `step_iterator.js` edits.

**Per the supervising prompt own gate rules, this session correctly did NOT start
Run 2 (Phase 5B).** `P5A-11` (the Phase 5A phase gate) never ran -- the run stopped at
`P5A-09` -- so none of Run 2's three required gate conditions hold. This is a
deliberate stop, not an oversight: starting Run 2 against an unproven `P5A-11` would
have violated the prompt's explicit gating instruction.

## What ran

### Run 1 -- Phase 5A

```bash
node automation/step_iterator.js \
  --steps-dir .docs/workflows/sdlc/phases/05/steps \
  --id-pattern '^(P5A-\d+)-' \
  --run-label "Phase 5A" \
  --log-dir automation/.step-logs/phase05-5a \
  --skill .cline/skills/domain-module-development/SKILL.md \
  --model minimax/minimax-m3 \
  --stall-limit 2
```

PID 94085, backgrounded, combined output piped to `/tmp/phase5a_iterate_run.log`.
Duration: 15:44:37Z -> 20:18:12Z (4h 33m 35s). `run.log` grew to 2819 lines; the log
directory (`automation/.step-logs/phase05-5a/`) totals ~31MB across 76 files
(attempt-NN `.plan-text.txt`/`.plan-memory-dump.md`/`.act-text.txt`/`.events.jsonl`/
`.live-events.jsonl` per attempt, plus `status.json`/`summary.json`/`run.log`).

| Step | Attempts | Outcome | Real commit | Notes |
| --- | --- | --- | --- | --- |
| P5A-01 | 1 | `closed` | `46eb503` | 90 act iterations |
| P5A-02 | 1 | `closed` | `5b11f4b` | 85 act iterations |
| P5A-03 | 1 | `closed` | `24b6ed3` | 42 act iterations |
| P5A-04 | 3 | `closed` | `73055c6` | attempts 1-2 hit "maximum output token limit" (technical); attempt 3 closed cleanly |
| P5A-05 | 1 | `closed` | `66a3176` | 197 act iterations (real embeddings-worker process spawn/wait integration test) |
| P5A-06 | 2 | `closed` | `cb30b95` | attempt 1: semantic/model-capability-suspected (no `STEP_RESULT` trailer); attempt 2 closed cleanly |
| P5A-07 | 1 | `closed` | `660baaa` | 122 act iterations |
| P5A-08 | 1 | `closed` | `00210c3` | 197 act iterations (largest single-attempt step observed) |
| P5A-09 | 3 | **`failed` (false negative)** | `a4b0396` (real, complete, committed) | see root-cause below |
| P5A-10 | -- | never attempted | -- | run stopped before reaching it |
| P5A-11 | -- | never attempted | -- | Phase 5A phase gate; run stopped before reaching it |

Final `summary.json`:

```json
{
  "status": "step-failed",
  "failedStep": "P5A-09",
  "steps": [
    { "id": "P5A-01", "status": "closed", "attempts": 1 },
    { "id": "P5A-02", "status": "closed", "attempts": 1 },
    { "id": "P5A-03", "status": "closed", "attempts": 1 },
    { "id": "P5A-04", "status": "closed", "attempts": 3 },
    { "id": "P5A-05", "status": "closed", "attempts": 1 },
    { "id": "P5A-06", "status": "closed", "attempts": 2 },
    { "id": "P5A-07", "status": "closed", "attempts": 1 },
    { "id": "P5A-08", "status": "closed", "attempts": 1 },
    { "id": "P5A-09", "status": "failed", "attempts": 3,
      "failureKind": "semantic",
      "failureReason": "the row was already checked before this attempt started (unexpected -- investigate the ledger)" }
  ]
}
```

### Run 2 -- Phase 5B

**Not started.** Per the supervising prompt's step 9 gate check, all three of the
following must hold before Run 2 begins, and none do:

1. Run 1's process has exited -- **true** (`ps -p 94085` confirms no such process).
2. `summary.json`'s `status` is `complete` or `already-complete` -- **false** (`status:
   "step-failed"`).
3. `grep -n '^- \[x\] \*\*P5A-11'` matches -- **false** (`P5A-11` is still `- [ ]`;
   `P5A-10` is also still `- [ ]`, since the run never reached either).

Stopping here, without starting Run 2, is the correct behavior per the prompt's own
instructions -- not a gap in this session.

## Root-cause: the `before`-was-already-`true` bug in `classifyFailure()`

This is the single most important finding of this session, independent of whether
Phase 05 itself closes.

### What happened, in order

1. **Attempt 1** (`run.log:2256-2650`): the plan turn read a very large set of
   required-reading documents (this step's own required-reading list cites
   `commands.md`, `data-flows.md`, `decisions.md`, and several `src/core/embeddings/`
   files), producing an unusually large memory-dump (~22 minutes, growing from 422KB
   to over 1.1MB of live-events, the single longest memory-dump observed in this
   session). The act turn then ran 152 iterations, made a real commit that flipped
   `P5A-09`'s checkbox to `- [x]`, and then hit "Upstream idle timeout exceeded" (a
   session `finishReason: "error"`) **after** that commit, likely while doing further
   post-commit verification/cleanup work. `run.log:2650`:
   ```
   Attempt 1 finished: trailer=none planFinishReason=completed actFinishReason=error
   actIterations=152 actToolCalls=151 checkboxBefore=false checkboxAfter=true =>
   NOT CLOSED (technical: a session finishReason was "error")
   ```
   Correctly classified as `technical` (the `finishReason` was `error`, not
   `completed`) -- but note `checkboxAfter=true`: the commit already happened.

2. **Attempt 2** (`run.log:2652-2693`): starts with `before = isRowChecked('P5A-09')`
   now reading `true`, because attempt 1's commit is already on disk. The plan/act
   turns ran quickly (9 iterations total -- the model saw the work was already done
   and moved fast), but again ended with `finishReason: "error"`. `run.log:2693`:
   ```
   Attempt 2 finished: trailer=none planFinishReason=completed actFinishReason=error
   actIterations=9 actToolCalls=8 checkboxBefore=true checkboxAfter=true =>
   NOT CLOSED (technical: a session finishReason was "error")
   ```

3. **Attempt 3** (`run.log:2695-2817`, the last attempt): plan/act turns completed
   cleanly this time (`finishReason: "completed"` for both), the model verified the
   prior commit, ran every closing gate (`typecheck`, `lint`, `git diff --check`,
   `check:audit-manifest`, `check:audit-matrix-coverage`, the step's own integration
   test, 5 regression integration files, 2 regression unit files, 3
   `scripts/test/*_test.js` audits, `npm run test:doctor`) -- **all passing** -- and
   emitted the correct closing trailer. Its own `act-text.txt` states verbatim:
   > **P5A-09 closed.** Commit `a4b0396` records the four numbered delivery steps
   > with the exact required message ... and exactly the nine target files (4 NEW + 5
   > MODIFIED).

   But `main()`'s `closed` check is:
   ```js
   const closed = attemptResult.trailerResult === 'closed'
     && attemptResult.actFinishReason === 'completed'
     && after && !before;
   ```
   Since `before` (computed fresh at the top of *this* attempt, from the ledger's
   current on-disk state) is `true` -- because attempt 1's commit already flipped the
   checkbox two attempts ago -- `!before` is `false`, so `closed` evaluates to `false`
   **even though every other condition is true and the work is genuinely done**.
   `classifyFailure()` then falls into this branch (`automation/step_iterator.js`
   around line 1194-1196):
   ```js
   // trailerResult === 'closed' but the checkbox did not actually flip (or was
   // already checked before this attempt).
   if (before) {
     return { kind: 'semantic', reason: 'the row was already checked before this
       attempt started (unexpected -- investigate the ledger)' };
   }
   ```
   producing the `run.log:2817` line:
   ```
   Attempt 3 finished: trailer=closed planFinishReason=completed
   actFinishReason=completed actIterations=50 actToolCalls=51 checkboxBefore=true
   checkboxAfter=true => NOT CLOSED (semantic: the row was already checked before
   this attempt started (unexpected -- investigate the ledger))
   ```
   With all 3 attempts exhausted, the whole run exits `step-failed`.

### Why this is a real bug, not intended behavior

The `!before` condition's evident intent is to guard against a *different* failure
mode: a model that claims `closed` in its trailer while the checkbox was **already**
checked from a genuinely separate, unrelated prior state (e.g. `--force` re-running an
already-proven step, or a race with another process). That is a legitimate thing to
flag. But the guard cannot distinguish that case from **this session own prior
attempt already having done the real work**, which is a completely different
situation: the row was not checked by something external or stale -- it was checked by
*this run own attempt 1*, which is exactly the kind of technical-failure-after-
partial-progress the retry loop is supposed to tolerate. Once a technical failure
happens **after** the commit/checkbox-flip point of an attempt, every subsequent
attempt in that step's retry budget is structurally unable to ever register as
`closed`, no matter how cleanly it runs, because `before` will always read `true` from
that point forward. This directly contradicts `automation/README.md`'s own stated
failure-classification model, which says a `technical` failure "is safe to retry as-
is" -- the retry here technically succeeded (the same work was verified complete
again) but the script could not recognize that success.

### Suggested fix (not implemented in this session, flagged for follow-up)

The most direct fix is to capture `before` **once, at the start of the step's whole
attempt loop** (before attempt 1 runs), not fresh at the top of every attempt. Then
`!before` correctly means "the row was not checked when we started working on this
step in this run," which is the condition the guard is actually trying to express --
rather than "the row was not checked at the start of *this specific* attempt," which
breaks as soon as any earlier attempt within the same step's budget made real
progress before failing technically. A secondary, complementary fix: when `before`
was already `true` at attempt 1 (the genuinely-suspicious case the guard is meant to
catch) vs. when it became `true` only because a *later* attempt within the same run
flipped it, these should be classified differently -- the former is worth flagging as
"unexpected, investigate the ledger"; the latter should be treated as a successful
retry recognizing already-complete work and closed normally.

## Was the two-run, `--log-dir`-separated, gate-checked structure sound?

Yes, cleanly. The `--log-dir automation/.step-logs/phase05-5a` (distinct from the
default `automation/.step-logs/docs-workflows-sdlc-phases-05` the prompt warned
about) worked exactly as intended: no collision occurred, because Run 2 was correctly
never started. The prompt's step-9 gate check is exactly what caught this: it forced
an explicit verification of `P5A-11` being checked before Run 2 could begin, and that
verification correctly failed, stopping this session at the right point instead of
cascading a false failure into an unjustified Run 2 attempt.

**This session did find one real gap worth fixing, independent of the `before` bug
above**: nothing in `step_iterator.js` or its output files currently helps an
operator quickly tell "the whole run failed to close" apart from "one specific step
inside an otherwise-successful run was misclassified." `summary.json`'s
`status: "step-failed"` plus `failedStep: "P5A-09"` does at least name the exact
step, which is the right first move, but recovering from it (e.g. resuming with
`--start-at P5A-10` after manually verifying `P5A-09` really is done) requires a human
to do exactly the cross-referencing this write-up just did (compare `git log`, the
ledger checkbox, and the attempt's own `act-text.txt`) rather than the script being
able to self-correct. This is exactly the class of gap `workflow_module_detailed_design.md`
Section 12's technical-vs-semantic distinction is meant to prevent, and a good candidate for
a `workflow` module implementation to actually resolve, per that document's design.

## `steps/README.md`'s own example commands

**Not patched in this session.** `steps/README.md`'s two example commands (lines
88-94, `--run-label "Phase 5A"` / `--run-label "Phase 5B"`, no `--log-dir`) still omit
`--log-dir` as of this writing. This session's own two Run 1/Run 2 command
templates in the supervising prompt already diverge from that literal text by adding
`--log-dir`, and this write-up own `step_iterator.js` change (see below) makes the
*default* log directory run-id-prefixed, which independently closes most of the
practical risk of `steps/README.md`'s example commands being followed literally (two
invocations without `--log-dir` will now get two different default directories,
timestamped a few minutes apart, instead of colliding). Whether to also edit
`steps/README.md` to add explicit `--log-dir` flags to its own examples is left as a
separate, small, clearly-labeled follow-up commit, per the supervising prompt's
instruction not to fold that into this write-up.

## `automation/step_iterator.js` changes made in this session

Independent of supervising Run 1, this session also implemented three requested
observability/collision-avoidance improvements to `step_iterator.js` itself (committed
separately from this write-up, per the instruction to keep such changes out of the
write-up commit):

1. **Run-scoped log-directory naming.** Added `--run-id <id>` (default: an ISO-8601
   timestamp with punctuation stripped, e.g. `20260911T181905Z`, computed once at
   startup). The *default* log directory (when `--log-dir` is not given) is now
   `automation/.step-logs/<runId>-<slug>` instead of the old, collision-prone
   `automation/.step-logs/<slug>`. An explicit `--log-dir` is still honored exactly as
   given (no run-id prefix forced onto it), so this session own Run 1 invocation
   (which used an explicit `--log-dir`) is unaffected, and any future operator who
   forgets `--log-dir` entirely (the exact hazard this whole supervising prompt is
   built around) now gets non-colliding default directories automatically.
2. **Whole-run token/cost running totals.** A `runTotals` accumulator
   (`{ input, output, cacheRead, cacheWrite, costUsd, sessionsCompleted }`) is
   maintained across every attempt of every step, added to right before each
   attempt's `activity.tokensThisAttempt` would otherwise be discarded. It is now
   visible live in `status.json` at every step-start/attempt-start/step-end phase
   transition (not just at the very end), and written into `summary.json` and the new
   `<runId>.status.json` at every exit path (`already-complete`, `pendingExit`
   [cancelled/stalled/step-failed/budget-exhausted], `incomplete`, `complete`).
3. **Per-todo-item and per-run status files.** `<LOG_DIR>/<step.id>.status.json` is
   now written once per ledger row (including `skipped-already-proven` rows), with
   `{ runId, stepId, outcome, attempts, failureKind, failureSubtype, failureReason,
   startedAt, finishedAt, tokens }` where `tokens` is that step's own running total
   across all of its attempts. `<LOG_DIR>/<runId>.status.json` is written once at the
   very end with the same terminal content as `summary.json` plus an explicit `runId`
   field, so a run's final outcome can be identified by filename alone after
   archiving/consolidating multiple runs' logs.

All three were verified: `node --check` syntax validation, the full
`automation/test/step_iterator_test.js --strict` static suite (11/11 steps, 9/9
invariants -- two new invariant/step pairs added: `H2`/`B5` proving `--run-id` is
accepted and documented), and real (non-`--dry-run`, no-SDK-call) smoke-test
invocations against the `automation/test/fixtures/step_iterator/` fixture package
confirming: the default log directory is correctly run-id-prefixed; an explicit
`--log-dir` is honored exactly as given (no prefix forced); `<step>.status.json` and
`<runId>.status.json` are both written with the expected shape. **Important caveat**:
Run 1 itself ran entirely on the *pre-edit* code (the Node process had already started
before these edits were made to the file on disk), so none of `summary.json`,
`status.json`, or the per-attempt files from Run 1 carry `runTotals` or have sibling
`<step>.status.json`/`<runId>.status.json` files -- that is expected and not a defect
in the new code; it is simply evidence the running process, once started, does not
re-read its own source file.

## Technical-vs-semantic failure examples observed, with `run.log` citations

- **Technical, SDK/output-limit error, successfully retried**:
  `P5A-04` attempts 1-2 (`run.log:596`, `run.log:635`) both failed with
  `actFinishReason=error`; both attempts' `act-text.txt` end with the literal string
  "Model reached the maximum output token limit before completing the turn" -- a
  legitimate SDK/provider-side limit, correctly classified `technical`. Attempt 3
  (`run.log:731`) succeeded cleanly. The classification and the built-in retry loop
  worked exactly as designed here.
- **Semantic, `model-capability-suspected`, successfully retried**: `P5A-06` attempt 1
  (`run.log:1115`) finished with `actFinishReason=completed` but **no** `STEP_RESULT`
  trailer, correctly classified `semantic/model-capability-suspected` ("the model may
  not be reliably following the closing-format instruction for this task"). Attempt 2
  (`run.log:1469`) closed cleanly with no changes to model or prompt -- i.e. the same
  model, retried as-is, succeeded on the very next attempt. This is a useful signal
  that at least some `model-capability-suspected` classifications for
  `minimax/minimax-m3` on this task mix are closer to noise/variance than to a genuine
  capability ceiling; a human deciding whether to escalate models on this signal alone
  would be wise to allow at least one same-model retry first (which
  `--max-attempts-per-step`'s default of 3 already provides).
- **Semantic, `before`-was-already-`true`, a script false negative (this session's
  main finding)**: `P5A-09` attempt 3 (`run.log:2817`), covered in full above.
- **Technical, "Upstream idle timeout exceeded"**: `P5A-09` attempt 1
  (`run.log:2650`, `act-text.txt` ends with the literal string "Upstream idle timeout
  exceeded"). This is a *new* technical-failure subtype not previously observed in the
  Phase 04 precedent's write-up or the P5A-04 case above ("maximum output token
  limit") -- both are currently folded into the generic `act-turn-incomplete` subtype
  by `classifyFailure()`, which is coarse enough to obscure the difference between
  "the provider's connection idled out" (likely transient, safe to retry) and "the
  model tried to write more than the provider's max-output-tokens limit" (likely to
  recur on retry unless something about the prompt/response shape changes). Phase
  05's task mix (large required-reading lists, some very large memory-dump texts --
  see below) surfaced this distinction more than Phase 04 did; `classifyFailure()`'s
  categories would benefit from a dedicated `technical` subtype for provider-
  connection-level failures (timeout/idle/network) distinct from output-length-limit
  failures, since the appropriate remediation differs (retry-as-is vs. consider
  trimming the step's required-reading scope or context).

## Was `status.json`'s heartbeat/`activity` block sufficient to monitor without re-reading large logs?

Mostly yes, with one real nuance worth recording. Polling `status.json` alone (never
needing to open the multi-megabyte `live-events.jsonl`/`.act-text.txt` files) was
sufficient to distinguish "alive and healthy" from "stalled" for the entire session
except one case: during `P5A-09` attempt 1's ~22-minute memory-dump turn, `updatedAt`/
`lastEventAt` kept refreshing every poll (correctly signaling "alive"), but
`activity.tokensThisAttempt.output` stayed frozen at the same number (14021) across
several consecutive polls spanning roughly two minutes, which briefly looked like it
could be a stuck counter rather than a live one. Cross-checking against the raw
`live-events.jsonl` file (`content_start_text` events firing continuously, file size
growing from 422KB to over 1.1MB over ~20 minutes) confirmed it was genuinely
streaming; the token counter itself apparently only updates on `usage` events, which
fire less frequently than the filtered `content_start_text` events that drive
`lastEventAt`. This is not a bug -- `updatedAt`/`lastEventAt` is the documented
authoritative liveness signal, not the token counter -- but it is a real observability
gap worth calling out: a future iteration of `status.json`'s `activity` block could
usefully add something like "bytes of text produced so far this turn" or "time since
the token counter itself last changed" so a supervisor does not have to fall back to
the raw event file to disambiguate "streaming a huge response" from "the response
finished and only bookkeeping/heartbeat writes continue." In this session's case, that
fallback only took one extra `tail`/`ls -la` check and was resolved within a minute,
so this is a minor friction point, not a blocking one.

## Concrete evidence for/against `minimax/minimax-m3`'s reliability for Phase 05's task mix

**For**: 8 of 9 attempted `P5A-*` steps closed correctly (the 9th, `P5A-09`, also
genuinely closed -- it is the *script* that misclassified it, not the model). Every
closing-gate suite (typecheck, lint, `git diff --check`, audit-manifest,
audit-matrix-coverage, plus each step's own integration/unit tests) passed on every
reported `closed` outcome, including real PostgreSQL-backed embedding-queue
migration/worker/reconciliation work (`P5A-02`, `P5A-05`, `P5A-08`) that Phase 04's
cross-namespace-policy task mix did not exercise as heavily. The model correctly
self-corrected on a semantic miss (`P5A-06` attempt 1 -> attempt 2, no prompt/model
change) and correctly excluded this session's own unrelated `automation/*` working-
tree changes from its `P5A-09` commit -- a small but meaningful sign of scope
discipline.

**Against**: two distinct technical-failure modes were observed that Phase 04's
write-up did not report at this frequency: "maximum output token limit" (`P5A-04`,
twice) and "Upstream idle timeout exceeded" (`P5A-09`, once), both correlating with
steps whose required-reading lists and/or memory-dump outputs were unusually large
(`P5A-09`'s memory-dump alone produced ~1.1MB of live-events over ~22 minutes, versus
a typical 1-3 minutes for smaller steps like `P5A-01`-`P5A-03`). Phase 05's embedding-
infrastructure rows cite noticeably more required-reading documents and source files
per step than Phase 04's rows did, which appears to be a real driver of these
failures -- this looks like a task-shape effect (context size), not necessarily a
model-capability ceiling, since every technical failure resolved on retry without any
model/prompt change.

**Net assessment**: nothing observed in this session constitutes evidence that
`minimax/minimax-m3` is unsuitable for Phase 05's task mix. The failure modes seen are
consistent with genuine SDK/provider-side limits triggered by unusually large context
(a task-shape property of a few specific steps, notably `P5A-09`), not with the model
misunderstanding the work, and the built-in retry budget successfully absorbed every
one of them except for the script bug described above. This session intentionally
does not automate a model-escalation decision, consistent with the Phase 04
precedent's posture.

## `P5-D#`/`todo.md` rows a step's own Design phase found underspecified during a live run

None were surfaced as blocking judgment calls during Run 1 -- every `P5A-*` step's
Design phase (as recorded in each attempt's `plan-text.txt`/`plan-memory-dump.md`)
resolved cleanly against `decisions.md`'s existing `P5-D1`-`P5-D8` without needing a
new human decision. This is expected: `P5A-*`'s embedding-infrastructure rows are
mostly mechanical (queue schema, worker command, CLI flags, doctor/status extensions)
rather than judgment-call-shaped; the prompt's own examples of likely judgment calls
(`P5B-06`'s reranking-scope row, `P5B-04`'s community-summary warranted-or-not
assessment) live in the `P5B-*` family, which this session never reached. Whoever
resumes Run 1 (after root-causing/fixing the `before` bug above) and eventually runs
Run 2 should specifically watch for those two rows.

## What a human needs to decide before resuming

1. **Root-cause the `before`-was-already-`true` bug** (see above) in
   `classifyFailure()`/`main()`'s `closed` check before re-running `P5A-09` through
   the unattended loop again -- otherwise it will fail the same way a fourth time.
2. **Manually verify `P5A-09` is genuinely closed** (this write-up already did this:
   `git log` shows `a4b0396`, the ledger checkbox is `[x]`, attempt 3's `act-text.txt`
   confirms all closing gates passed) and then resume with
   `--start-at P5A-10 --log-dir automation/.step-logs/phase05-5a-resume` (a **new**
   distinct `--log-dir`, not the same one reused, to avoid truncating this run's own
   `run.log`/`summary.json` -- the exact hazard this whole prompt is about) to finish
   `P5A-10` and `P5A-11` before Run 2 can legitimately start.
3. Once `P5A-11` is proven, re-verify the Run 2 gate (all three conditions in this
   prompt's step 9) and then start Run 2 with its own distinct `--log-dir`.

## References

- `.docs/long-term-planning/phase4_iterate_supervised_run_2026-09-11.md` -- the Phase
  04 precedent this run's monitoring/classification/restart discipline followed.
- `.docs/long-term-planning/cline_sdk_plan_act_automation_lessons.md` -- cross-linked
  from this document's References section (see that file's own References section for
  the reverse link).
- `automation/README.md` -- the failure-classification model and output-file schemas
  this write-up cites throughout; updated in this session to document the new
  `--run-id`/`runTotals`/`<step>.status.json`/`<runId>.status.json` mechanisms.
- `.docs/workflows/workflow/workflow_module_detailed_design.md` Section 12 -- the
  technical-vs-semantic-revision distinction this session's root-cause finding is a
  direct, concrete input to (a script-scale precursor bug that a real worker-claim-
  protocol implementation would need to avoid).
