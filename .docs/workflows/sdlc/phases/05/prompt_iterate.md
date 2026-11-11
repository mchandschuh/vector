# supervise `automation/step_iterator.js` against Phase 05

You are supervising unattended runs of `automation/step_iterator.js` against
this repository's Phase 05 implementation ledger
(`.docs/workflows/sdlc/phases/05/todo.md` and its
`.docs/workflows/sdlc/phases/05/steps/` package). Work through the numbered
steps below IN ORDER. Do not skip ahead. If any single numbered step fails
or stalls, STOP at that step and go to step 8 (root-cause it) before doing
anything else — do not continue to later steps while a step is unresolved.

Starting the script (step 3 or step 9) is NOT the deliverable of this
session. Once it is running, your job is to actually run and monitor it —
looping steps 4 and 5 — until ONE of two things happens: (a) the background
process exits on its own with a terminal status (`summary.json`'s `status`
is one of `complete`, `already-complete`, `incomplete`, `cancelled`,
`stalled`, `step-failed`, or `budget-exhausted` — confirm with `ps -p <PID>`
that the process has actually exited, not just that a file was written), or
(b) one of step 4's stall/failure signs appears, in which case you go to
step 6/7/8 instead of continuing to observe. The script auto-advances
through every remaining unclosed step in its targeted family on its own;
one step closing is not a stopping point — do not disengage, declare
success, or move on prematurely just because a single poll looked healthy
or a single step closed while the process is still running.

## Why two runs, not one

Phase 05 has **two ordered checkpoints sharing one `todo.md`/`steps/`
directory**: `P5A-*` (embedding infrastructure, 11 rows) and `P5B-*`
(retrieval optimization, 13 rows). `automation/step_iterator.js` fails
closed if a single invocation's discovered steps resolve to more than one
alphabetic id-family prefix (see `automation/README.md`'s "One prefix per
run" rule), so **this supervision covers two sequential invocations**, not
one:

- **Run 1 — Phase 5A** (`P5A-01` through `P5A-11`), scoped with
  `--id-pattern '^(P5A-\d+)-'`.
- **Run 2 — Phase 5B** (`P5B-01` through `P5B-13`), scoped with
  `--id-pattern '^(P5B-\d+)-' --start-at P5B-01`, and gated on Run 1's
  `P5A-11` (the Phase 5A phase gate) actually reaching `proven` — every
  `P5B-*` step file's own `Prerequisite:` line names `P5A-11` proven as a
  baseline, per `todo.md`'s "Two ordered checkpoints" section. **Do not
  start Run 2 until you have verified that, not merely that Run 1's
  process exited.**

## Critical operational hazard: distinct `--log-dir` per run

Both runs point at the same `--steps-dir .docs/workflows/sdlc/phases/05/steps`,
so `step_iterator.js`'s default log-directory slug (derived from
`dirname(--steps-dir)`) is identical for both runs
(`automation/.step-logs/docs-workflows-sdlc-phases-05`). The script
**truncates `run.log` and overwrites `status.json`/`summary.json` at the
start of every real (non-dry-run) invocation**. If you start Run 2 with the
same implicit default log directory as Run 1, **Run 2 will silently destroy
Run 1's run log and summary the moment it starts** — including if you
follow `steps/README.md`'s own example commands literally, which set only
`--run-label` and do not set `--log-dir`.

**You must pass an explicit, distinct `--log-dir` to each run**, e.g.:

- Run 1: `--log-dir automation/.step-logs/phase05-5a`
- Run 2: `--log-dir automation/.step-logs/phase05-5b`

Before starting Run 2, additionally copy or archive Run 1's log directory
somewhere durable (e.g. `.docs/long-term-planning/`) if you have not
already captured its findings — do not rely on the log directory surviving
past Run 2's start.

## Related reading the supervising session should already have context on

- `automation/README.md` in full — the generalized script's discovery/
  labeling/session/run-control flags, output-file schemas, failure
  classification model, and cancellation behavior. This is the direct
  successor to `scripts/phase4_iterate.js` and carries forward every
  load-bearing mechanism from it unchanged.
- `.docs/workflows/sdlc/phases/04/autorun_script_prompt.md` — the precedent
  this prompt is modeled on: a real, completed supervised run of the
  predecessor script against Phase 04's 13 rows in one invocation (Phase 05
  needs two, per above, but the per-run monitoring/classification/restart
  discipline is identical).
- `.docs/long-term-planning/phase4_iterate_supervised_run_2026-09-11.md` — a
  full supervised run of the predecessor script against every Phase 04
  step, including the observability enhancements, a real bugfix found
  live, and a ground-truth cost/tool-mix characterization of the plan vs.
  act sub-phases. Read this before your own run so you recognize normal
  variance versus a genuine new problem.
- `.docs/long-term-planning/cline_sdk_plan_act_automation_lessons.md` — why
  the script runs two sessions per attempt (a plan session, then a
  separate act session seeded with the plan session's transcript) rather
  than one session with a mid-conversation mode switch.
- `.docs/workflows/sdlc/phases/05/steps/README.md` — this phase's own
  execution-order table (all 24 IDs with dependencies), the two-id-family
  convention, and its own (incomplete — see the hazard above)
  `automation/step_iterator.js` usage note.
- `.docs/workflows/workflow/workflow_module_detailed_design.md` §12
  (technical retry vs. semantic revision), §23-24 (worker claim protocol,
  leases/heartbeats), §35-37 (human waits, generic wait conditions,
  cancellation/supersession) — this script is a small, single-process
  precursor to that design, and gaps found while running it are direct
  input to it.

1. Read `automation/step_iterator.js --help` and `automation/README.md` in
   full. Confirm you understand: `--steps-dir`/`--id-pattern`/
   `--checkbox-pattern` discovery and the one-prefix-per-run fail-closed
   rule; `--stall-limit`, `--max-attempts-per-step`, `--max-iterations`;
   `--start-at`/`--only`/`--force`; `--skill` (additive to the default
   `process` skill; Phase 05 also needs
   `.cline/skills/domain-module-development/SKILL.md`, per the same
   module-database-boundary rule Phase 04 needed it for); `--closing-gate`
   (additive to the five built-in defaults); and where
   `automation/.step-logs/<log-dir>/{status.json,run.log,summary.json,
   <step>-attempt-NN.*}` are written, including `status.json`'s `activity`
   block (`currentState`, `currentTool`, `iterationsSoFar`,
   `toolCallsSoFar`, `filesTouched`, `lastCliCalls`, `agentRole`) and
   `run.log`'s per-line numbering (cite `run.log:412` style references in
   your own findings write-up).

2. Confirm the next unclosed step and which run you are about to start:

   ```bash
   grep -n '^- \[' .docs/workflows/sdlc/phases/05/todo.md
   ```

   If every `P5A-*` row is already `[x]`, you are starting (or resuming)
   Run 2 — skip to step 9 after confirming `P5A-11` is checked. Otherwise
   you are starting (or resuming) Run 1.

3. Start Run 1 (Phase 5A) in the background, piping combined output to a
   file you can tail, and record its PID:

   ```bash
   node automation/step_iterator.js \
     --steps-dir .docs/workflows/sdlc/phases/05/steps \
     --id-pattern '^(P5A-\d+)-' \
     --run-label "Phase 5A" \
     --log-dir automation/.step-logs/phase05-5a \
     --skill .cline/skills/domain-module-development/SKILL.md \
     --model minimax/minimax-m3 \
     --stall-limit 2 > /tmp/phase5a_iterate_run.log 2>&1 &
   echo "PID: $!"
   ```

   (`minimax/minimax-m3` is this environment's currently configured default
   model, confirmed against `~/.cline/data/settings/providers.json`. Do not
   substitute a different model unless step 8 leads you to conclude that is
   the correct fix for a specific classified failure.)

4. Observe it running by polling, not busy-waiting faster than ~30-60s:

   ```bash
   cat automation/.step-logs/phase05-5a/status.json
   tail -n +<lastSeenRunLogLine+1> automation/.step-logs/phase05-5a/run.log
   ```

   `status.json`'s `runLogLine` field tells you exactly how far into
   `run.log` the last heartbeat got; compare `updatedAt`/`lastEventAt`
   against your own clock to tell "alive but slow" from "hung."

   Signs of poor performance (stop observing, go to step 6/7/8):
   - `updatedAt` stale for longer than ~2x your `--plan-timeout`/
     `--act-timeout` (both default to `0`/none in the command above, so use
     a generous wall-clock judgment — e.g. no heartbeat movement for
     10+ minutes on a step that has been making tool calls every few
     seconds).
   - A step exhausting `--max-attempts-per-step` (default 3) without
     closing.
   - The process exiting on its own with a `stalled` status in
     `summary.json` (this means `--stall-limit`, default 2 consecutive
     non-closing steps, tripped).
   - Repeated identical `failureKind`/`failureSubtype` across attempts at
     the same step.

5. Loop steps 3-4's observation (poll, don't busy-wait) until ONE of the
   two outcomes from this prompt's opening paragraph occurs. Do not
   disengage while the process is alive and healthy just because one step
   closed — the script keeps advancing through the remaining `P5A-*`
   backlog on its own.

6. If poor performance is observed while Run 1 is still running:
   `kill -INT <PID>` (not `-9`), then wait for `ps -p <PID>` to confirm
   actual exit before reading `summary.json` — a signal handler running
   does not mean the process has finished writing yet. `SIGINT`/`SIGTERM`
   trigger graceful cancellation: the script calls `cline.abort()` on
   whatever session is currently in-flight, then writes a final
   `status: "cancelled"` `summary.json` before exiting with code 130.

7. Do not reach this step while the background process from step 3 (or a
   step-6 restart) is still running. Confirm with `ps -p <PID>` that it has
   actually exited (or that `automation/.step-logs/phase05-5a/summary.json`
   already shows one of the terminal statuses listed near the top of this
   prompt) before proceeding — if it is still alive and healthy, go back to
   step 4 instead.

8. Root-cause any stall/failure using `summary.json`'s per-step
   `failureKind`/`failureSubtype` (see `automation/README.md`'s "Failure
   classification model") plus the relevant
   `<step>-attempt-NN.{plan-text.txt,act-text.txt,live-events.jsonl}`
   files, and classify it as one of:
   - (a) **`technical`** — an SDK/session error, timeout, or act-turn
     budget/mistake-limit/abort condition. This is safe to retry as-is: go
     to the restart half of step 6/7's cycle (`--start-at <step-id>`,
     confirmed via `grep -n '^- \[' .docs/workflows/sdlc/phases/05/todo.md`
     to find the first still-unchecked `P5A-*` id). Attempt at most one
     fix-and-restart cycle on the same step. If it fails again after that
     one restart, do not attempt a second cycle — go straight to step 10.
   - (b) **`semantic`**/**`model-capability-suspected`** — the session ran
     to completion but reported `blocked`, claimed `closed` without the
     checkbox flipping, made zero tool calls, or omitted the closing
     `STEP_RESULT:` trailer. Do not restart automatically — report it and
     stop; a human should decide whether to change the model, resolve the
     underlying step-file ambiguity, or accept the step needs different
     handling.
   - (c) **a genuine blocker** — e.g. the step file itself cites a
     document/prerequisite that doesn't reconcile with current source, or
     a step's own Design step surfaces an open question `decisions.md`
     hasn't resolved (see `P5B-06`'s reranking-scope row, which is designed
     to require exactly this kind of judgment call). Do not restart
     automatically — report it and stop.

9. **Gate check before starting Run 2.** Do not start this step until ALL
   of the following are independently true:
   - Run 1's background process has actually exited (`ps -p <PID>` confirms
     it, not just a file timestamp).
   - `automation/.step-logs/phase05-5a/summary.json`'s `status` is
     `complete` or `already-complete` — not `incomplete`, `stalled`,
     `step-failed`, `cancelled`, or `budget-exhausted`.
   - `grep -n '^- \[x\] \*\*P5A-11' .docs/workflows/sdlc/phases/05/todo.md`
     actually matches (the Phase 5A phase gate row is checked).

   If any of these is false, stop this session here and report the gap —
   do not start Run 2 against an unproven `P5A-11`; every `P5B-*` step file
   depends on it. Once all three are true, start Run 2 (Phase 5B) the same
   way as Run 1, with the Phase 5B id-pattern, its own `--start-at`, and a
   **different** `--log-dir`:

   ```bash
   node automation/step_iterator.js \
     --steps-dir .docs/workflows/sdlc/phases/05/steps \
     --id-pattern '^(P5B-\d+)-' \
     --start-at P5B-01 \
     --run-label "Phase 5B" \
     --log-dir automation/.step-logs/phase05-5b \
     --skill .cline/skills/domain-module-development/SKILL.md \
     --model minimax/minimax-m3 \
     --stall-limit 2 > /tmp/phase5b_iterate_run.log 2>&1 &
   echo "PID: $!"
   ```

   Then repeat steps 4-8 for Run 2, substituting `phase05-5b` for
   `phase05-5a` throughout, and `P5B-13` (the final Phase 05 gate, which
   itself cites all fourteen combined Phase 5A + 5B gate criteria) as the
   final row to watch close.

10. Do not reach this step while either run's background process is still
    running (recheck `ps -p <PID>` for whichever run is most recent).

    Regardless of how this session ends (full success on both runs, a
    stop-after-one-retry on either run, a model-capability finding, a
    genuine blocker, or a deliberate stop at the Run 1 → Run 2 gate), write
    your findings to a NEW file in `.docs/long-term-planning/` (do not
    overwrite `cline_sdk_plan_act_automation_lessons.md` or the Phase 04
    supervised-run write-up — add a new, dated file, e.g.
    `phase5_iterate_supervised_run_<date>.md`; cross-link it from
    `cline_sdk_plan_act_automation_lessons.md`'s References section). This
    write-up is the primary deliverable of this session, independent of
    whether Phase 05 fully closes. Include, at minimum:

    - What ran in each of the two runs, for how long, which steps closed in
      each, and the final `summary.json` status for each run.
    - Whether the two-run, `--log-dir`-separated, gate-checked structure
      this prompt describes actually worked cleanly, or whether it
      surfaced a real gap worth fixing in `automation/step_iterator.js`
      (e.g. a future `--next-id-pattern`/auto-chaining flag, or a
      `--log-dir` collision guard) or in `steps/README.md`'s own example
      commands (which currently omit `--log-dir` and would silently
      collide if followed literally — note whether you patched
      `steps/README.md` to add it, and if so, in a separate small commit
      clearly described as such, not folded into this write-up).
    - Concrete technical-vs-semantic failure examples you saw, with
      `run.log` line citations, and whether `classifyFailure()`'s
      categories were sufficient or need refinement for Phase 05's task
      mix (embedding infrastructure and retrieval-optimization rows are a
      different shape of work than Phase 04's cross-namespace rows — note
      anything that felt like a bad fit).
    - Whether `status.json`'s heartbeat/`activity` block was sufficient to
      monitor without re-reading large logs.
    - Concrete evidence for/against `minimax/minimax-m3`'s reliability as
      an act-mode execution model for Phase 05's task mix, independent of
      any escalation decision (which this run intentionally does not
      automate).
    - Any `P5-D#` decision or `todo.md` row that a step's own Design phase
      found genuinely underspecified during a live run (e.g. `P5B-06`'s
      reranking-scope open question, or `P5B-04`'s community-summary
      warranted-or-not assessment) — these are exactly the kind of
      judgment calls this unattended loop is not equipped to make alone;
      record where a human decision was actually required.

Be honest and specific. A short, accurate "it stalled on P5A-05 because of
X, here is the run.log evidence" is a better outcome than an inflated
success claim or a vague summary.

## Notes for whoever launches this

- The script currently defaults to whatever model
  `~/.cline/data/settings/providers.json` has configured (confirmed to be
  `minimax/minimax-m3` in this environment as of this writing), so
  `--model minimax/minimax-m3` in the commands above is belt-and-suspenders
  explicitness, not strictly required — but keep it explicit so the run is
  reproducible even if that default changes later.
- Model escalation on repeated failure remains intentionally deferred, same
  as the Phase 04 precedent. The script classifies a suspected
  model-capability failure and reports it; it does not auto-escalate to a
  stronger model. That remains a follow-up, not part of this run.
- `--stall-limit 2` (the script's default) means the whole run aborts after
  2 consecutive non-closing steps even with attempt/session budget left —
  this is deliberately conservative, matching the Phase 04 precedent's
  first-supervised-run posture.
- No `package.json` wrapper script (e.g. a `phase5a:iterate`/
  `phase5b:iterate` pair analogous to `phase4:iterate`) exists yet for
  Phase 05 as of this writing. Adding one is an optional convenience, not a
  requirement for this session — if you add one, pin the `--log-dir`
  distinction into the wrapper so a future operator cannot accidentally
  collide the two runs' logs by omitting it.
- `steps/README.md`'s own two example commands (`--run-label "Phase 5A"` /
  `--run-label "Phase 5B"`) do not set `--log-dir`, and following them
  literally would let Run 2 truncate Run 1's `run.log` and overwrite its
  `status.json`/`summary.json` the instant it starts. This prompt's step 3
  and step 9 commands add the missing `--log-dir` flag; treat that
  divergence from `steps/README.md`'s literal text as intentional and
  correct, not a mistake to "fix" by removing it.

