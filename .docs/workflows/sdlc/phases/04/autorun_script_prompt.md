# supervise `scripts/phase4_iterate.js`

You are supervising an autonomous run of scripts/phase4_iterate.js against
this repository's Phase 04 implementation ledger
(.docs/workflows/sdlc/phases/04/todo.md). Work through the numbered steps
below IN ORDER. Do not skip ahead. If any single numbered step fails or
stalls, STOP at that step and go to step 6 (root-cause it) before doing
anything else -- do not continue to later steps while a step is unresolved.

Starting the script (step 2) is NOT the deliverable of this session. Once it
is running, your job is to actually run and monitor it -- looping steps 3
and 4 -- until ONE of two things happens: (a) the background process exits
on its own with a terminal status (summary.json's `status` is one of
`complete`, `already-complete`, `incomplete`, `cancelled`, `stalled`,
`step-failed`, or `budget-exhausted` -- confirm with `ps -p <PID>` that the
process has actually exited, not just that a file was written), or (b) one
of step 3's stall/failure signs appears, in which case you go to step 5/6
instead of continuing to observe. The script auto-advances through every
remaining unclosed step on its own; one step closing is not a stopping
point -- do not disengage, declare success, or move on to step 8 just
because a single poll looked healthy or a single step closed while the
process is still running.

**Related reading the supervising session should already have context on,**
because this run is also a live rehearsal of concepts those documents
describe for a future, more formal implementation:
- `.docs/workflows/sdlc/phases/06/README.md` and `role-runners-cli.md` —
  proposed role-runner CLI contracts, receipt/idempotency model, and the
  explicit non-transactional treatment of external actions (LLM calls, file
  edits, commits).
- `.docs/workflows/workflow/workflow_module_detailed_design.md`, especially
  §12 (technical retry vs. semantic revision), §23-24 (worker claim protocol,
  leases/heartbeats), §35-37 (human waits, generic wait conditions,
  cancellation/supersession) — this script is a small, single-process
  precursor to that design, and gaps found while running it are direct input
  to it.
- `.docs/long-term-planning/cline_sdk_plan_act_automation_lessons.md` — prior
  lessons on the plan->act mechanism this script depends on.

1. Read scripts/phase4_iterate.js in full (the header doc comment explains
   the plan->act mechanism, the monitoring files it writes, and the
   technical/semantic failure classification). Read --help output too:
     node scripts/phase4_iterate.js --help
   Confirm you understand: --stall-limit, --max-attempts-per-step,
   --max-iterations, --start-at/--only, --skip-memory-dump, and where
   scripts/.phase4-logs/{status.json,run.log,summary.json} are written.

2. Confirm the next unclosed step and start the script in the background,
   piping combined output to a file you can tail, and record its PID:

     grep -n '^- \[' .docs/workflows/sdlc/phases/04/todo.md
     node scripts/phase4_iterate.js --model minimax/minimax-m3 \
       --stall-limit 2 > /tmp/phase4_run.log 2>&1 &
     echo "PID: $!"

   (minimax/minimax-m3 is this environment's currently configured default
   model, confirmed against ~/.cline/data/settings/providers.json and
   live-tested against @cline/sdk directly with real tool calls before this
   prompt was written -- see the lessons doc above for that test. Do not
   substitute a different model unless step 6 leads you to conclude that is
   the correct fix for a specific classified failure.)

3. Observe it running by polling, not busy-waiting faster than ~30-60s:
     cat scripts/.phase4-logs/status.json
     tail -n +<lastSeenRunLogLine+1> scripts/.phase4-logs/run.log
   status.json's `runLogLine` field tells you exactly how far into run.log
   the last heartbeat got, so you can tail only the new lines instead of
   re-reading the whole file each time. Cite specific findings as
   "run.log:<N>" rather than re-quoting long passages.

   Signs of poor performance (any one means: stop observing, go to step 5):
   - status.json's `updatedAt` is stale for longer than roughly 2x the
     --plan-timeout/--act-timeout you're running with (process likely hung,
     not just slow -- a live session doing real work still updates the
     heartbeat at each phase transition, not only at turn completion)
   - a step exhausts --max-attempts-per-step without closing
   - the process exits on its own with a "stalled" status in summary.json
   - run.log shows "zero tool calls" warnings or repeated identical
     failureKind/failureReason across attempts

   None of the above present? This is not a reason to stop monitoring --
   go to step 4.

4. If the script is still running and status.json looks healthy (recent
   heartbeat, steps closing), keep observing: wait ~30-60s, then return to
   step 3. Do not intervene just because a single turn is slow -- LLM turns
   commonly take 30-90+ seconds each. Do not intervene just because one step
   closed either -- the script moves on to the next unclosed step by
   itself, so a closed step is a reason to keep looping steps 3-4, not a
   reason to stop watching. Keep looping steps 3-4 until the background
   process itself exits (verify with `ps -p <PID>`) or step 3 surfaces a
   stall/failure sign; only then proceed past this loop.

5. If poor performance is observed while the process is still running: send
   SIGINT (not SIGKILL/-9), which triggers the script's own graceful
   cancellation (it calls cline.abort() on the in-flight session and writes
   a final "cancelled" status/summary rather than losing state):
     kill -INT <PID>
   Wait for the process to actually exit (poll `ps -p <PID>`) before reading
   scripts/.phase4-logs/summary.json.

   If the script already exited on its own (stalled/step-failed/budget-
   exhausted), skip straight to step 6 with whatever exit state you have.

6. Root-cause the failure using scripts/.phase4-logs/summary.json plus the
   specific attempt's *-plan-text.txt / *-plan-memory-dump.md / *-act-text.txt
   / *-events.jsonl (use --verbose-events on a rerun only if the filtered
   event log genuinely isn't enough -- it usually is). Classify what you
   find into exactly one of:

   a. SCRIPT BUG (a technical failureKind whose root cause is in
      scripts/phase4_iterate.js itself -- a crash, a wrong prompt, a
      mishandled SDK response, an incorrect flag default, etc., not the
      model's behavior). Fix it directly in the script. Keep the fix
      minimal and scoped to the actual defect. Re-verify with:
        node --check scripts/phase4_iterate.js
        node scripts/phase4_iterate.js --dry-run
      before restarting. Record what you changed and why.

   b. MODEL CAPABILITY (a semantic failureKind with
      failureSubtype "model-capability-suspected" -- the act session
      finished cleanly, made few/zero tool calls, or claimed "closed"
      without the checkbox/commit actually happening). Do NOT try to fix
      this by escalating to a different/stronger model yourself and do NOT
      edit the ledger or step file to force it through -- classification and
      reporting is the deliverable here, not remediation. State plainly in
      your findings that this step's evidence points to insufficient model
      capability for this task, cite the exact run.log lines/attempt files
      that show it, and stop.

   c. GENUINE BLOCKER (the step's own prerequisites are actually unmet, or
      the step file is ambiguous/wrong) -- this is not a script or model
      problem. Do not weaken the step's evidence bar to force it through.
      Record it as a real blocker with the exact missing prerequisite.

   Only category (a) warrants a code fix. For (b) and (c), your job is
   accurate classification and write-up, not a workaround.

7. If you fixed a script bug (6a), restart with --start-at pointed at the
   step that failed (so already-closed steps aren't redone):
     node scripts/phase4_iterate.js --model minimax/minimax-m3 \
       --stall-limit 2 --start-at <step-id> > /tmp/phase4_run.log 2>&1 &
   Return to step 3.

   If the SAME step fails again after this one fix-and-restart cycle
   (regardless of failureKind), STOP ENTIRELY. Do not attempt a second
   fix-and-restart cycle on the same step. Go straight to step 8.

   If you classified the failure as (b) model-capability or (c) a genuine
   blocker, do not restart automatically -- report it and stop; a human
   should decide whether to change the model, resolve the blocker, or
   accept the step needs different handling.

8. Do not reach this step while the background process from step 2/7 is
   still running. Confirm with `ps -p <PID>` that it has actually exited
   (or that scripts/.phase4-logs/summary.json already shows one of the
   terminal statuses listed near the top of this prompt) before writing up
   findings -- if it is still alive and healthy, go back to step 4 instead.

   Regardless of how this session ends (full success, a stop-after-one-
   retry, a model-capability finding, or a genuine blocker), write your
   findings to a NEW file in .docs/long-term-planning/ (do not overwrite
   cline_sdk_plan_act_automation_lessons.md -- add a new, dated file; cross-
   link it from that one's References section). This write-up is the primary
   deliverable of this session, independent of whether Phase 04 fully
   closes. Include, at minimum:

   - What ran, for how long, which steps closed, and the final
     scripts/.phase4-logs/summary.json status.
   - Concrete technical-vs-semantic failure examples you saw, with run.log
     line citations, and whether classifyFailure()'s categories were
     sufficient or need refinement.
   - Whether status.json's heartbeat (and its runLogLine cross-reference)
     was actually sufficient to monitor without re-reading large logs, and
     what it would need for a real Phase 06 role-runner's lease/heartbeat
     model (workflow_module_detailed_design.md #23-24).
   - Concrete evidence for/against minimax/minimax-m3's reliability as an
     act-mode execution model for this kind of task, independent of any
     escalation decision (which this run intentionally did not automate).
   - Any gap between this script's ad-hoc retry/cancellation logic and the
     more formal retry/revision/lease/cancellation model in
     workflow_module_detailed_design.md #12/#23/#24/#37 -- what a real
     Phase 06 role-runner would need that this script doesn't have (e.g., no
     distributed lease, no idempotency key, no separate reviewer role -- the
     act session self-reports its own success and nothing independently
     checks it beyond the checkbox-flip/tool-call signals already built in).

Be honest and specific. A short, accurate "it stalled on P4-09 because of X,
here is the run.log evidence" is a better outcome than an inflated success
claim or a vague summary.

## Notes for whoever launches this

- The script currently defaults to whatever model
  `~/.cline/data/settings/providers.json` has configured (confirmed to be
  `minimax/minimax-m3` in this environment as of this writing), so
  `--model minimax/minimax-m3` in the prompt above is belt-and-suspenders
  explicitness, not strictly required -- but keep it explicit so the run is
  reproducible even if that default changes later.
- Model escalation on repeated failure was intentionally deferred (tabled)
  per direction during this hardening pass. The script classifies a
  suspected model-capability failure and reports it; it does not
  auto-escalate to a stronger model. That remains a follow-up, not part of
  this run.
- `--stall-limit 2` (the script's default) means the whole run aborts after
  2 consecutive non-closing steps even with attempt/session budget left --
  this is deliberately conservative for a first supervised run.

