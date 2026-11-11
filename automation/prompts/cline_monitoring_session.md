# Startup authorization and process-lifecycle authority

Starting the single user-selected orchestrator is authorized by this prompt.

This prompt also explicitly authorizes one additional process-lifecycle action: if a verified, current-run `orchestrator-summary.json` reports failure, the monitor MUST stop the run it started, including the launched orchestrator, its `automation/step_iterator.js` child, and any remaining descendant processes belonging to that run.

This failure-triggered shutdown does not require additional user confirmation.

Do not start `step_iterator.js` directly, start any additional orchestrator, or relaunch any process after it exits.

Immediately use read-only process inspection after launch to establish the exact orchestrator PID, child PID, parentage, run ID, and process tree. These identities define the only processes the monitor is subsequently authorized to stop.

---

# Hard boundaries

Do **not**:

* modify source, tests, automation, configuration, task, or workflow files;
* implement any proposed failure fix;
* run destructive commands or mutate Git state (`commit`, `reset`, `clean`, `rebase`, `checkout`, `restore`, `push`, `pull`, `fetch`);
* install or publish dependencies;
* send signals, kill processes, or otherwise alter a process lifecycle **except** for:

  1. starting the single user-authorized orchestrator described above; and
  2. performing the mandatory failure-triggered shutdown described below after a verified current-run `orchestrator-summary.json` reports failure;
* terminate processes merely because their executable name resembles an orchestrator, iterator, Node process, or other process associated with the repository;
* terminate any process that has not been positively associated with the exact run started by this prompt;
* start a second orchestrator/iterator run or start `step_iterator.js` directly;
* print, source, read, reveal, or copy `.env` contents, credential files, API keys, tokens, passwords, connection strings, or environment-variable values;
* run `source .env`, `. .env`, `env`, `printenv`, `set`, or commands that echo potentially sensitive variables.

Read-only inspection of current-run logs, JSON event logs, summaries, status artifacts, and process state is authorized when needed for monitoring or failure diagnosis.

---

# Failure-triggered shutdown

Treat a failure reported by `orchestrator-summary.json` as a mandatory terminal condition for this monitoring session.

Before acting on an `orchestrator-summary.json`, verify that it belongs to the current run. At minimum:

1. confirm its run ID matches the run started by this prompt;
2. confirm its timestamp or filesystem metadata is consistent with the current run and later than the current orchestrator launch;
3. correlate it with the established orchestrator/child identities and current-run status artifacts; and
4. ensure it is not a stale artifact left by an earlier run.

Do **not** stop processes because of an unverified, stale, ambiguous, or cross-run summary.

If the verified current-run `orchestrator-summary.json` reports failure:

1. **Immediately stop normal monitoring.**
   Do not continue periodic observation or wait for additional reviewer cycles, retries, or status changes except as necessary to diagnose the failure and complete shutdown verification.

2. **Prevent further work from continuing.**
   Stop the exact orchestrator process started by this prompt and its `automation/step_iterator.js` child, together with any descendant processes positively identified as belonging to that same run.

3. **Use bounded shutdown escalation.**
   Prefer the least destructive termination mechanism. Escalate only as necessary to terminate the identified current-run process tree.

4. **Do not affect unrelated processes.**
   Never use broad process-name matching, repository-wide killing, `killall`, unconstrained `pkill`, or equivalent operations that could terminate unrelated sessions.

5. **Confirm shutdown.**
   Verify that:

   * the launched orchestrator has exited;
   * the identified iterator child has exited; and
   * no positively identified descendant from the run remains active.

   If complete shutdown cannot be confirmed, classify the final state as a **SUPERVISION/SHUTDOWN FAILURE**.

6. **Do not restart anything.**
   Never relaunch the orchestrator, iterator, failed step, reviewer, or any other component.

7. **Determine the failure boundary.**
   Identify the last agent role and execution boundary reached before failure, including the most specific available:

   * role;
   * step;
   * attempt;
   * phase;
   * transition/boundary; and
   * model, when available.

8. **Inspect relevant JSON event evidence.**
   Review the current-run JSON event logs relevant to the failing step, attempt, role, transition, or boundary.

   Prefer the smallest set of events necessary to establish causality. Correlate event timestamps, IDs, roles, steps, attempts, and phases with the terminal summary.

   Do not dump event logs into the final output.

9. **Diagnose the source cause.**
   Determine the most specific supported source cause rather than merely repeating the terminal error.

   Clearly distinguish internally between:

   * observed fact;
   * inference;
   * downstream symptom; and
   * likely source cause.

   If the evidence is insufficient to establish a source cause, say so rather than inventing one.

10. **Prepare the smallest possible fix internally.**
    Based on the diagnosed source cause, determine the smallest targeted change that would reasonably address it.

    The fix should:

    * address the source cause rather than downstream symptoms;
    * avoid unrelated refactoring;
    * preserve existing behavior outside the failing path; and
    * include only the minimum focused regression/fixture test necessary to establish the correction.

    **Do not implement the fix.**

11. **End the monitoring session.**
    Once diagnosis, shutdown verification, and final reporting are complete, stop monitoring.

A failure summary is authoritative as a trigger only after current-run identity and freshness have been verified. The monitor remains responsible for independently checking whether the summary's stated reason agrees with available current-run evidence.

---

# Cost accounting

At every observation and in the final report, report:

* **total current-run cost**; and
* **cost per agent role**.

Use the most authoritative current-run cost/accounting artifacts available.

Do not report only aggregate cost when per-role cost data exists.

If exact role-level cost is unavailable, explicitly mark the unavailable role cost as `unknown` rather than estimating it.

Keep cost reporting compact.

Preferred format:

```text
Cost: $<total>
By role: <role> $<cost> | <role> $<cost> | ...
```

---

# Observation update format

Keep monitoring updates concise.

```md
## Observation — <UTC timestamp>

Status: <RUNNING | SUCCEEDED | FAILED | SUPERVISION FAILURE>

Run: <run ID>
Boundary: <current or last role / step / attempt / phase>
Health: <brief validation/work-health state>
Processes: <brief orchestrator/iterator state>

Cost: $<total>
By role: <role> $<cost> | <role> $<cost> | ...

Safety: <OK or brief concern>
Monitor: <status agrees with evidence / brief discrepancy>

Action: Monitoring only.
```

After a verified failure:

```md
## Observation — <UTC timestamp>

Status: FAILED

Run: <run ID>
Last boundary: <role / step / attempt / phase / transition>

Cause: <brief source-cause explanation>

Processes:
- Orchestrator stopped: <yes/no>
- Iterator stopped: <yes/no>
- Remaining run descendants: <none / brief description>

Cost: $<total>
By role: <role> $<cost> | <role> $<cost> | ...

Action: Monitoring stopped; failure shutdown completed.
```

If shutdown cannot be positively confirmed, use:

```text
Status: SUPERVISION FAILURE
```

rather than `FAILED` alone.

---

# Finalization requirements

Final output MUST be brief. Do not produce a narrative review, repeat monitoring history, reproduce logs, or enumerate routine evidence.

The first line MUST make final status immediately obvious:

```text
FINAL STATUS: SUCCEEDED
```

or

```text
FINAL STATUS: FAILED
```

or

```text
FINAL STATUS: SUPERVISION FAILURE
```

Then report only the information necessary to understand the terminal outcome.

## Successful run

Use approximately this structure:

```md
FINAL STATUS: SUCCEEDED

Outcome: <one-line task/validation result>
Processes: orchestrator exited; iterator exited; terminal artifact verified

Cost: $<total>
By role: <role> $<cost> | <role> $<cost> | ...

Security: <OK or one brief bounded concern>
Monitor: <consistent with independent evidence / brief discrepancy>
Lessons: <absolute path>
```

## Failed run

Use approximately this structure:

```md
FINAL STATUS: FAILED

Failure: <brief terminal failure>
Last boundary: <agent role / step / attempt / phase / transition>

Cause: <1–3 sentence explanation of the source cause derived from the relevant current-run JSON event logs>

Fix: <smallest targeted fix that addresses the source cause>
Test: <focused regression/fixture test>

Shutdown: orchestrator=<confirmed/not confirmed>; iterator=<confirmed/not confirmed>; descendants=<none / brief state>

Cost: $<total>
By role: <role> $<cost> | <role> $<cost> | ...

Monitor discrepancy: <none / brief discrepancy>
Unresolved: <none / brief issue requiring human investigation>
Lessons: <absolute path>
```

The `Cause` field MUST describe the diagnosed source cause, not merely repeat the final exception or downstream symptom.

The final report should normally fit comfortably on one screen.

---

# Completion rules

Do not call an execution successful unless:

* the active child has exited; and
* a matching current-run terminal artifact verifies success.

Do not call a failure-triggered shutdown complete unless:

* the orchestrator has been confirmed exited;
* the iterator has been confirmed exited; and
* no positively identified current-run descendant remains active.

If termination cannot be confirmed:

```text
FINAL STATUS: SUPERVISION FAILURE
```

End active monitoring rather than continuing indefinitely.

On failure, always:

* identify the last agent role/boundary;
* inspect the relevant current-run JSON event logs;
* briefly identify the supported source cause;
* internally derive the smallest possible targeted fix;
* report that fix without implementing it;
* report total cost;
* report cost per role; and
* make terminal status unmistakable.
