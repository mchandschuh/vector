# Phase 5A orchestrator monitoring observations

**Date:** 2026-09-12  
**Observed run:** `20260912T192438Z`  
**Command:** `node automation/orchestrator.js --config automation/phase5a_orchestrator_config.json`  
**Scope:** Live observation of `automation/orchestrator.js` supervising its
`step_iterator` child for `P5A-10` onward. This is an operational-observation
record, not a correctness review of the Phase 5A implementation.

## Executive summary

The orchestrator successfully spawned and kept its `step_iterator` child alive,
and its reviewer usually described iteration-level activity accurately. The
run exposed three important observability/resiliency weaknesses:

1. Reusing `automation/.step-logs/phase05-5a-resume` caused the first poll to
   read the *previous run's* terminal `status.json` and issue a false,
   high-confidence cancellation alert for the new child.
2. The top-level orchestrator status reports only liveness and the reviewer
   verdict. It omits the child run ID, step/attempt/phase, budget consumption,
   child heartbeat, and command/test outcome, requiring manual correlation of
   multiple files to understand the actual state.
3. A strict semantic-search baseline audit exited `1`, but the monitor still
   reported the child as healthy because its reviewer evidence did not include
   the tool-command result. In this run, **healthy meant active progress, not
   validation success**; that distinction needs to be explicit and surfaced.

The run also demonstrated a security hardening need: the agent enumerated
`.env*` files and queried environment/configuration values while diagnosing the
audit. No destructive command, package publication/installation, remote Git
operation, or explicit network utility was observed. Event-log truncation
prevents proving whether secrets were printed, but this is still an avoidable
secret-exposure risk because tool output is persisted in agent artifacts.

## Evidence and timeline

All times below are UTC. Primary evidence is the run-specific orchestrator
directory `automation/.orchestrator-logs/20260912T192438Z-step_iterator/` and
the child directory `automation/.step-logs/phase05-5a-resume/`.

| Time | Evidence | Observation |
| --- | --- | --- |
| 19:24:38 | `orchestrator.log`, process table | Orchestrator PID `17014` started, then spawned step-iterator PID `17023`. Startup logged resolved monitoring policy and child log directory. |
| First poll | `review-01.json` | Reviewer emitted `concerning`, high confidence, asserting `phase: exit` / `status: cancelled`. This was stale terminal state from the previous run in the reused child log directory; the newly spawned child was alive. |
| 19:25 onward | child `run.log`, `status.json`, `live-events.jsonl` | Fresh task state showed `P5A-10`, attempt 1, planner activity and successive tool-calling iterations. Subsequent healthy reviewer verdicts matched those facts. |
| 19:25:59–19:27:21 | child `run.log` | Planner turn 1 completed after nine iterations; the memory-dump turn completed; the seeded act session then started with 26 planning messages. |
| 19:27:45–19:27:55 | `live-events.jsonl`, Git worktree | Successful `apply_patch` events were followed by edits to `.docs/current-task/{todo,notes,review}.md`. The activity status's `filesTouched` list did not show those edits. |
| 19:28:22–19:28:30 | `live-events.jsonl`, `/tmp/p5a10-semantic-baseline.*` | The child launched `node scripts/test/semantic_search_test.js --strict` in the background. Its recorded exit-status file contained `1`, and the test log contained many failures. |
| 19:28–19:30 | `review-*.json`, child `run.log` | Child continued implementation/investigation through act iteration 25. Reviewer verdicts remained healthy based on continued tool/iteration activity, without mentioning the failed baseline audit. |
| 19:31:12 | `live-events.jsonl` | Implementor sourced `./.env`, then launched the strict audit with environment exports. The recorded command redacted the exported values, and no outbound transfer or disclosed secret value was observed; nevertheless, the full environment was unnecessarily introduced into the agent-launched subprocess. |
| 19:31:23 | child `run.log`, `status.json` | The child was at act iteration 27 and $0.1897 for the attempt. Its own log had warned at iteration 17 that the agent was approaching an approximate internal limit of 21, but no automatic containment/action followed. |
| 19:33:00 onward | orchestrator status, process table | Reviewer emitted a high-confidence `stalled` verdict after the child heartbeat and coarse log stopped advancing; configured `onStalled: terminate` should send `SIGINT`. |
| 19:33:32 | process table, stale child artifacts | Orchestrator PID `17014` had exited, but child PID `17023` remained alive and had been re-parented to PID `612`. The child generic `summary.json` still described the prior run, so it could not prove completion of this run. |
| 19:34:22 | `orchestrator-summary.json`, process table, child log | The orchestrator summary recorded `exitInfo: { code: null, signal: null, timedOut: true }`; child PID `17023` remained CPU-active with no new heartbeat/log line since 19:32:28Z and no run-ID-matching terminal artifact. |

## What the status reporting did well

- **Process truth was available:** the supervisor recorded the child PID, and
  process inspection consistently confirmed that both parent and child were
  alive.
- **Fine-grained task telemetry was strong:** child `status.json` plus
  `live-events.jsonl` exposed phase (`plan-turn-1`, `memory-dump`, `act`), role
  (planner/implementor), iteration count, tool-call count, heartbeat timestamps,
  and per-attempt token/cost figures.
- **Coarse milestones were readable:** `run.log` clearly recorded step start,
  plan completion, memory-dump handoff, act-session start, iteration boundaries,
  and later terminal/retry outcomes.
- **Most reviewer assessments were evidence-based:** after the stale-first-poll
  issue, healthy verdicts correctly corresponded to increasing iterations,
  current heartbeat timestamps, and live tool activity. The reviewer also
  recognized that an empty coarse `run.log` delta can occur during active
  streaming.
- **Reviewer containment is sound:** `ReviewerAgent` starts with tools disabled,
  so the reviewer itself cannot alter the repository or execute commands.

## Findings and recommended enhancements

### 1. Isolate every child run's log directory (highest resiliency priority)

**Observed problem:** The Phase 5A config uses the fixed
`automation/.step-logs/phase05-5a-resume` directory. Before the new child
wrote its first status, the monitor read a prior run's `summary.json`/
`status.json` terminal content and produced a false high-confidence alert.
Attempt artifact names such as `P5A-10-attempt-01.*` are also reused, mixing
old and new files during the early part of a run.

**Enhancement:** Derive a unique child directory from the orchestrator-pinned
run ID, for example `automation/.step-logs/phase05-5a-resume/<runId>`, or move
any pre-existing fixed directory aside/clear it only after an explicit operator
choice. Pass that derived directory to both `resolveLogDir()` and the child
argv. A resume feature should select one prior run explicitly rather than
implicitly sharing generic status/summary filenames.

**Acceptance checks:**

- A new run's first poll sees no previous run's `status.json` or `summary.json`.
- The startup and orchestrator-status records expose the same run ID and exact
  child log directory.
- Attempt artifact paths are unambiguous across two consecutive runs.

### 2. Include an atomic child-state projection in orchestrator status

**Observed problem:** `orchestrator-status.json` contains `phase: polling`,
`childAlive`, the last verdict, and its own timestamp. It omits the information
an operator needs to interpret that verdict: child `runId`, `stepId`, `attempt`,
child phase, current role/state/tool, `runLogLine`, child `updatedAt`, session
budget, and cumulative token/cost figures.

**Enhancement:** Have each poll write a normalized child projection alongside
the verdict, e.g.:

```json
{
  "runId": "20260912T192438Z",
  "child": {
    "alive": true,
    "stepId": "P5A-10",
    "attempt": 1,
    "phase": "act",
    "state": "thinking",
    "lastEventAt": "...",
    "runLogLine": 84,
    "sessions": { "used": 2, "limit": 40 },
    "tokens": { "input": 0, "output": 0, "costUsd": 0 }
  },
  "lastVerdict": { "...": "..." }
}
```

Include `statusReadAt`, child status-file mtime, and `runLogLine`/log-file mtime
so stale or cross-run evidence is immediately recognizable.

### 3. Make freshness/run identity deterministic before calling a reviewer

**Observed problem:** The initial stale terminal data reached the reviewer,
which had no way to distinguish it from current child state. It confidently
explained an event that belonged to the earlier run.

**Enhancement:** Before the first reviewer call, require that child
`status.json.runId` equals the orchestrator-pinned run ID and that its timestamp
is no earlier than child spawn time. Treat missing/mismatched/stale child status
as a deterministic `initializing` state, not a reviewer-judged problem. Do not
read a pre-existing summary until the child status has established matching run
identity. Add `initializing` as an explicit non-actionable state or delay the
first full review until fresh evidence exists.

### 4. Feed normalized command/test outcomes to monitoring

**Observed problem:** The baseline strict audit exited `1` with many failed
checks, but the reviewer received only child `status.json` and coarse `run.log`
delta. It consequently returned a high-confidence healthy verdict based on
continued iteration activity.

**Enhancement:** `ActivityTracker`/`RunLogger` should write a compact,
redacted command-outcome stream: command category, start/end time, exit code,
timeout/abort flag, and a bounded failure summary. Supply the delta of that
stream to the reviewer and include a `lastValidation` projection in status.
Separate two axes in the result:

- **worker liveness/progress:** active, stalled, terminal;
- **work health:** validation clean, validation failing-under-investigation,
  blocked, or unknown.

The monitoring prompt should prohibit a blanket “healthy” conclusion after a
new nonzero validation command unless it explicitly says that the failure is
being investigated and not yet repeated. Repeated identical failures should
then be eligible for `model_insufficient`.

### 5. Reduce reviewer cost and alert noise with deterministic freshness checks

**Observed problem:** At a ten-second cadence, the reviewer was invoked even
during normal streaming periods with an empty coarse log delta. One such poll
produced a medium-confidence concerning alert; later polls correctly treated
the same pattern as healthy. Each reviewer call consumed nontrivial input/output
tokens, while much of the required decision was mechanically available from
status timestamps and event progression.

**Enhancement:** Run deterministic checks first for:

- matching run ID and child initialization;
- child heartbeat age;
- monotonic event/iteration/tool-call counters;
- new run-log line number;
- new command outcome/failure;
- budget thresholds.

Only call the LLM when the deterministic evidence is ambiguous, a failure needs
semantic classification, or a configurable slower review cadence is reached.
Use event-driven review on state transitions (plan complete, act start, test
failure, retry, step end) and an adaptive interval/backoff while heartbeats are
fresh. Persist the reviewer input's evidence fingerprints so repeated identical
reviews can be skipped.

### 6. Tighten secret-safe command and telemetry policy (security priority)

**Observed problem:** The implementor ran commands that listed `.env*` files,
searched for database-password configuration, and printed selected `VDB_*`
environment variables while diagnosing test configuration. The telemetry
persists command text/output previews in `live-events.jsonl`; its preview
truncation means this observation cannot prove a secret was printed, but it
cannot prove safe redaction either.

**Enhancement:** Add both prompt and runtime controls:

- Task/role prompt: never print environment values, `.env` contents, API keys,
  passwords, tokens, connection strings, or credential-bearing config; inspect
  only variable *names* or whether a value is set.
- Command helper/guard: reject or redact commands matching `.env`, `env`,
  `printenv`, `set`, secret variable names, or credential-pattern values unless
  an explicit trusted operator override is provided.
- Telemetry writer: redact command arguments and output using a conservative
  secret-pattern scrubber before writing `live-events.jsonl`, plan artifacts,
  run logs, reviewer prompts, or summaries.
- Environment boundary: pass an allowlisted child environment rather than the
  complete inherited environment when feasible.

**Observed safety posture as of this entry:** no `rm`, `git reset`, `git clean`,
`git push`, package install/publish, SSH/SCP, curl/wget, privilege escalation,
or unexpected process descendant was observed. This is not a guarantee about
future events; it is the bounded result of the inspected runtime window.

**Additional observed behavior:** at 19:31:12Z, the agent explicitly sourced
`./.env` with shell auto-export before launching the strict semantic-search
audit. The event serialization redacted the following exported values, and no
outbound network transfer or plaintext secret disclosure was observed in the
inspected evidence. Even with redaction, this is too broad: it gives the test
process every value in `.env`, preserves sensitive command context in an agent
artifact, and makes future accidental output/exfiltration more damaging.

**Further enhancement:** replace `source .env` in prompts/examples with a
trusted, non-agent wrapper that loads only an explicit allowlist of non-secret
test settings (or passes a named local test profile). The wrapper should report
only presence/absence and a redacted configuration fingerprint. The runtime
guard should block `source .env`, `. .env`, `set -a` around env files, and
credential-bearing exports unless the command originates in a reviewed wrapper.

### 6a. Add a pre-return secret-safety gateway for Cline tool results

**Goal:** prevent a potentially sensitive tool result from returning to the
agent context, being persisted in `live-events.jsonl`, or being supplied to a
reviewer. This is stronger than post-hoc log redaction: once a secret has been
placed in the model context, it may be repeated by later tool calls or text.

**Observed motivation:** this run used `.env`-sourcing shell commands and local
database diagnostic commands. The captured command text redacted credential
arguments, but the command category is still capable of returning credentials,
connection strings, or sensitive deployment details. Do not depend on a model
to consistently avoid requesting such output.

**Proposed integration boundary:** route every Cline tool result through a
`SecretSafeToolResultGateway` before it is handed back to the calling Cline
session. The gateway should also be the *only* path that writes tool previews
to event logs, handoff records, reviewer evidence, and summaries. It must run
for `run_commands`, file reads, browser/network output if enabled, and error
messages as well as successful output.

**Layered decision pipeline (cheap by default):**

1. **Deterministic preflight policy:** before execution, inspect the requested
   tool name, path, and command. Block known high-risk forms unless a reviewed
   wrapper is explicitly allowlisted: reading/sourcing `.env` and credential
   stores; `printenv`/`env`/`set`; secret-bearing variable names; credential
   flags; shell expansions of sensitive variables; and commands that concatenate
   or encode file contents. Permit safe alternatives that return only
   presence/absence, validation exit code, file metadata, or a redacted
   configuration fingerprint.
2. **Deterministic output scrubber:** after execution but before return, scan
   both structured and text output for common secret patterns (provider/API
   keys, JWTs, private-key blocks, password/connection-string assignments,
   PostgreSQL URIs, authorization headers, and high-entropy token-like strings).
   Replace matches with a stable `[REDACTED:<kind>:<fingerprint>]` marker. Keep
   only bounded, allowlisted output fields for structured results.
3. **Cheap local-model escalation for ambiguity:** invoke an offline/local,
   small secret-classification model only when deterministic rules are uncertain
   (for example, a long opaque string, an unfamiliar configuration format, or
   a file/command that is close to but not on the blocklist). Supply a bounded
   excerpt rather than the full raw output whenever possible. The model's role
   is classification (`allow`, `redact`, `quarantine`), never recovery or
   explanation of a suspected value. Local inference avoids transmitting the
   candidate secret to the cloud reviewer/provider and can be made optional by
   configuration when no approved local model/runtime is installed.
4. **Fail closed for high confidence:** if either deterministic policy or local
   classifier identifies a likely secret, do not return the raw output. Store
   raw data only in a short-lived, access-controlled quarantine location if
   debugging policy permits it; never include it in normal run artifacts.
   Return a safe error/instruction instead.
5. **Audit-safe telemetry:** record the tool category, policy rule/classifier
   decision, redaction count/type, content hash/fingerprint, and timestamps—not
   the original output or secret candidate. This makes the event observable
   without creating a second disclosure channel.

**Corrective result returned to the agent:**

> Tool output was withheld because it may contain a secret or credential. Do
> not retry by printing environment variables, `.env` contents, connection
> strings, command expansions, or encoded values. Use a secret-safe diagnostic
> instead: report only whether the required configuration is present, whether a
> connection/test command succeeded, its exit code, and a redacted configuration
> fingerprint. If additional access is genuinely required, stop and request a
> trusted operator to run the approved diagnostic wrapper.

The message should name the safe replacement relevant to the blocked request
(for example, `test-config --required VDB_DB_HOST,VDB_DB_PORT` rather than
`source .env; env`). It should not reveal which token substring triggered the
filter, since that feedback can help an agent reconstruct or probe a value.

**Configuration and resiliency considerations:**

- Default the gateway to enabled for unattended runs; support `off`,
  `deterministic`, and `deterministic+local-model` modes, but make disabling it
  explicit and auditable.
- Treat unavailable local inference as `deterministic` mode, not as permission
  to return unfiltered ambiguous output. Quarantine/block according to the
  deterministic policy when confidence is insufficient.
- Bound local-model context/output, timeout it, and cache decisions by a
  cryptographic fingerprint so repeated identical output does not add cost or
  latency.
- Do not run the classifier in the same cloud-backed model/provider context as
  the coding agent. The local classifier must not have tools, network access,
  or the ability to persist raw content outside the gateway's controlled path.
- Unit-test bypass paths such as command substitution, shell quoting, encoded
  values, structured JSON, tool errors, and partial streaming output. Also test
  that blocked content cannot reach the agent transcript, event artifacts,
  reviewer prompt, or terminal summary.

### 7. Improve activity-state accuracy and artifact discoverability

**Observed problem:** `currentState` briefly showed `idle` while `run.log` had
already advanced into a new iteration and the child remained active. Successful
`apply_patch` telemetry also did not reliably populate `filesTouched` with the
paths actually edited. Tool output previews truncate the paths needed to audit
an edit.

**Enhancement:** Model explicit event-boundary states (`between_iterations`,
`waiting_for_subprocess`, `streaming`, `tool_running`) rather than generic
`idle`. On successful patches, extract/store an allowlisted changed-path list
separately from output preview. Include last command/tool result and changed
paths in the compact activity projection.

### 8. Enforce the real turn/attempt budget and expose cost slope

**Observed problem:** The child logged at act iteration 17 that it was
approaching an internal limit of approximately 21 iterations, but it remained
active through iteration 27. At that later point, attempt cost was $0.1897,
while the configured monitoring budget had no cost/token cap and the monitor
continued to return healthy because activity was progressing. The warning did
not lead to a deterministic guard, an alert, or a visible cost-risk state.

**Enhancement:** Make the effective SDK iteration cap explicit in configuration
and status, and add a deterministic pre-limit policy: warn once at a configured
fraction, request a compact handoff/closeout before the cap, and stop/retry with
the next model or a smaller scoped prompt when the cap is reached. Always set a
per-attempt and whole-run cost/token ceiling for unattended runs, even if the
operator elects a high ceiling. Report both cumulative cost and recent
cost-per-minute/cost-per-iteration so a long exploratory turn is visibly
different from efficient implementation progress.

### 9. Do not exit the orchestrator while a signalled child remains alive

**Observed problem:** After the monitor judged the child stalled and selected
the configured `terminate` action, the orchestrator process exited while the
child was still alive. The child had been re-parented to the original shell's
parent process, leaving it unmonitored. This is consistent with the current
`waitForExit(30000)` behavior: it returns a `{ timedOut: true }` result after
30 seconds, and the main process then writes its summary and exits without a
verified child exit. The generic child summary was also stale from the previous
run, compounding the ambiguity.

**Enhancement:** Treat failure to stop a child as a first-class terminal state,
not a successful completion of supervision. Keep the monitor process alive and
write `termination-pending` status with child PID, signal time, elapsed grace
period, and last child heartbeat. Continue polling the child until its own
run-ID-matching terminal summary exists. After configurable grace intervals,
escalate only according to an explicit policy (for example: repeat SIGINT,
then SIGTERM; never implicit SIGKILL) and keep recording the actual outcome.
If the orchestrator itself must exit due to a parent-level shutdown, persist an
adoption record that a separate watchdog can use to continue supervising the
known PID/process group.

Launch the child in a dedicated process group/session and signal that group so
any test subprocesses are also managed. The final orchestrator summary must
distinguish `child-exited`, `child-exit-unconfirmed`, and
`orchestrator-interrupted`; it must never label a timed-out wait as a completed
supervised run.

## Prompt/role changes worth retaining

The current reviewer prompt correctly warns that token counters update less
often than activity. Retain that caveat, and add these explicit rules:

1. A fresh, matching child heartbeat is evidence of **liveness**, not necessarily
   implementation correctness or test success.
2. If evidence contains a nonzero validation exit, say so in the reason and use
   a work-health label such as `failing-under-investigation`; do not call the
   overall task unqualified `healthy`.
3. Do not infer cancellation/failure from a terminal status until run identity
   and freshness are verified.
4. Never request, display, or reason over credential values. Treat secret-safe
   diagnostics as a first-class constraint.

For the implementor role, request an early, lightweight environment readiness
check that reports only safe facts (e.g. "required DB configuration present:
yes/no") before expensive planning/testing. This may avoid burning a large plan
context and implementation tokens on a test suite that cannot run in the
current environment.

## Follow-up validation plan

Before relying on the orchestrator for another unattended long run, add focused
fixture tests that verify:

1. A stale terminal child status/summary from another run cannot trigger a
   first-poll cancellation/failure verdict.
2. `orchestrator-status.json` carries the normalized child projection and
   matching run ID.
3. A fresh heartbeat with no coarse log delta is healthy/active deterministically
   without an LLM call.
4. A recorded nonzero test command appears in reviewer evidence and the status
   work-health projection.
5. Repeated identical test failures become `model_insufficient`; one new failure
   under active investigation does not automatically terminate the worker.
6. Secret-bearing commands/output are blocked or redacted in all persisted
   artifacts and reviewer inputs.
7. An `apply_patch` event produces the edited path list in activity status.
8. A task cannot continue beyond its declared effective internal turn limit;
   pre-limit warning, handoff, retry, and budget outcomes are deterministic and
   visible in the orchestrator status.
9. Sourcing `.env` or broad environment export is rejected for an agent command,
   while a reviewed minimal-environment test wrapper remains usable.
10. The pre-return gateway blocks or redacts a synthetic secret in successful
    output, failed-command output, structured tool output, and streamed chunks
    before any of those values reach the Cline session or a persisted artifact.
11. The local secret classifier is called only for deterministic-policy
    ambiguities, receives bounded content, has no tools/network, and its outage
    fails safely without exposing the candidate output.
12. A fixture child that ignores/delays SIGINT beyond the first grace interval
    leaves the orchestrator in `termination-pending`, not exited; final summary
    is written only after a confirmed child exit or an explicit
    `child-exit-unconfirmed` operator-visible result.
13. A stale generic child summary from a prior run cannot be used to conclude
    that a signalled current child has exited or completed.

## Related records

- [`automation_orchestrator_design_notes.md`](./automation_orchestrator_design_notes.md)
  — original scheduled-monitor architecture and deterministic-first rationale.
- [`cline_sdk_plan_act_automation_lessons.md`](./cline_sdk_plan_act_automation_lessons.md)
  — two-session plan/act mechanics and SDK event-stream volume lessons.
- [`cline_cli_automation_lessons.md`](./cline_cli_automation_lessons.md)
  — prior unattended-run state-isolation lessons, reinforced here by per-run log
  isolation requirements.

## Observation — 2026-09-12T19:43:53Z

### Run identity
- Orchestrator: no live `automation/orchestrator.js` Node process observed by read-only process inspection.
- Child: no live `automation/step_iterator.js` Node process observed by read-only process inspection.
- Run ID: no active run ID could be established because neither process was alive.
- Supervision state: no active supervised run and no orphaned child observed. Historical orchestrator and child artifact directories exist, but were not interpreted as current-run evidence because their ownership and freshness cannot be established without an active parent/child identity.

### Worker liveness/progress
- State: terminated (no active process); not `completed/confirmed` for this observation because there is no contemporaneously identified child PID and run-ID-matching terminal artifact to correlate.
- Evidence: `ps -eo pid,ppid,stat,etime,lstart,args` at `2026-09-12T19:43:53Z` produced no command line matching either automation entrypoint.
- Current step/attempt/phase: unavailable; no active child status was read or attributed.

### Work health
- State: unknown.
- Validation/test evidence: no current-run validation metadata is available.
- Changed-file evidence: read-only Git status showed existing modifications to the current-task dossier, two orchestrator configuration files, and the orchestrator schema, plus untracked planning/report and prompt paths. These paths are not attributed to an active or completed run.

### Security/safety
- Observed: no live monitored process or active process-tree command category was available to inspect. No destructive Git operation, remote Git operation, dependency install/publication, explicit network utility, privilege escalation, or secret-surface behavior was observed during this observation.
- Risk assessment: historical artifacts are a cross-run attribution risk; they must not be used as evidence of current activity, correctness, or completion without run-ID and spawn-time verification. No secret disclosure or exfiltration is asserted.
- Prohibited activity observed: no.

### Cost/budget
- Current cost/tokens: unavailable; no current run exists.
- Change since prior observation: not comparable; this is a distinct monitor invocation with no active process identity.
- Budget/limit risk: cannot assess active budgets. Historical implementation review confirms that cost/token ceilings are configuration-dependent and process/validation evidence must remain independently correlated.

### Monitor-quality assessment
- Does the reviewer/orchestrator status match independent evidence? Not assessable for a current run; no live parent or child exists.
- Is evidence stale, cross-run, or missing? Candidate artifacts are historical/cross-run-ambiguous for this observation and deliberately not interpreted. Active-run evidence is missing.
- Is there a false positive or false negative? No current monitor verdict was observed. The absence of live processes is not itself proof of successful completion.

### Action
- Monitoring only; no intervention performed.
- Long-term-planning notes added/updated: `/home/michael/src/personal/vector/.docs/long-term-planning/phase5a_orchestrator_monitoring_observations_2026-09-12.md`.

## Observation — 2026-09-12T23:12:30Z

### Run identity
- Orchestrator: PID `114480`, launched at approximately `2026-09-12T22:48:32Z` with `/home/michael/src/personal/vector/automation/orchestrator.js --config /home/michael/src/personal/vector/automation/phase5a_orchestrator_config.json`; final inspection confirmed it exited.
- Child: none. The current supported orchestrator is an in-process direct pipeline and did not launch `/home/michael/src/personal/vector/automation/step_iterator.js`; no descendant remained at final inspection.
- Run ID: `20260912T224833Z`, matched by the current-run status and summary artifacts.
- Supervision state: terminal outcome confirmed; no failure-triggered shutdown was required because the verified summary reported `blocked`, not `failed`.

### Worker liveness/progress
- State: terminated.
- Evidence: the exact orchestrator PID was present through implementation and absent at final inspection. Current-run status ended at `phase: blocked`, `activeRole: null`, and `lastPassedBoundary: implementor-complete`.
- Current step/attempt/phase: step `P5A-11`, package `P5A-11-01`; planner and problem-decomposer handoffs completed, then the implementor emitted a `blocked` result.

### Work health
- State: blocked; not a confirmed successful completion.
- Validation/test evidence: no safe terminal validation/test result was exposed in the orchestrator status or summary. The implementor result was structurally written with `trailerResult: blocked`; raw act text was not reproduced.
- Changed-file evidence: the authorized worker modified `/home/michael/src/personal/vector/.docs/current-task/notes.md`, `/home/michael/src/personal/vector/.docs/current-task/review.md`, and `/home/michael/src/personal/vector/.docs/current-task/todo.md`. The current-run pipeline artifacts are under `/home/michael/src/personal/vector/automation/.pipeline-logs/20260912T224833Z/`; no source-file change was shown by final Git status.

### Security/safety
- Observed: exactly one orchestrator was started. No iterator was started directly, no second run was launched, no signal was sent by the monitor, and no secret-bearing file or environment value was read or reproduced.
- Risk assessment: no prohibited activity was observed. The selected configuration has `timeoutSeconds: 0`, `maxCostUsd: null`, and `maxTokens: null`, so unattended resource containment is not configured.
- Prohibited activity observed: no.

### Cost/budget
- Current cost/tokens: not exposed by the final direct-pipeline status or safe terminal projection; no cost or token total is claimed.
- Change since prior observation: the run advanced through planner, problem-decomposer, and implementor boundaries before terminating as blocked.
- Budget/limit risk: high bounded concern because all configured unattended ceilings were absent. The configured model chain was planner `openai/gpt-5.6-terra`, problem-decomposer `inception/mercury-2.5`, and implementor `openai/gpt-5.6-luna`; no escalation was independently observed.

### Monitor-quality assessment
- Does the reviewer/orchestrator status match independent evidence? Process exit and the fresh current-run `blocked` status/summary matched. Status freshness temporarily lagged in-process work, but later projected the terminal boundary.
- Is evidence stale, cross-run, or missing? The final status and summary both carried run ID `20260912T224833Z` and matching timestamps. Older artifacts were excluded. Cost/token and detailed validation evidence were missing from the safe projection.
- Is there a false positive or false negative? No failure-triggered false positive was acted upon. A material repository inconsistency was observed: the monitoring prompt still describes an iterator child, while the supported executable and README document an in-process direct pipeline.

### Action
- Monitoring only; no intervention performed.
- Long-term-planning notes added/updated: `/home/michael/src/personal/vector/.docs/long-term-planning/phase5a_orchestrator_monitoring_observations_2026-09-12.md`.

### Lessons learned and proposed follow-up

#### Observed facts
1. The current direct pipeline creates run-scoped artifacts and a matching terminal summary without a child process.
2. The run completed planner and decomposition handoffs, but the implementor result was `blocked`; the orchestrator correctly propagated that non-success terminal state.
3. The status projection did not expose cost, token, or a structured validation outcome, and the terminal blocked result did not provide a safe reason in the summary projection.

#### Inferences / likely causes
- The blocked outcome most likely reflects an implementor-reported work or validation block, but the available safe evidence is insufficient to distinguish implementation, validation, environment/configuration, model capability, or orchestration as the cause.
- The stale iterator-child language is a monitoring/documentation drift issue rather than evidence that an unauthorized child was running.

#### Proposed fixes
- Add an allowlisted, secret-safe `blockedReason` category plus validation phase/outcome to implementor results and the terminal summary, while withholding raw model/tool text.
- Project cumulative input/output/cache/cost counters and configured ceilings into current-run status and terminal artifacts.
- Update the monitoring procedure so its process-identity contract supports the current in-process pipeline and explicitly records `child: none`; retain child-tree checks only for configurations that actually spawn a child.

#### Focused regression/fixture tests
- Inject each supported implementor block/validation outcome and assert a run-ID-matching terminal summary contains only the allowlisted category, phase, and safe validation result, with no raw prompt, tool output, stack, or secret-like text.
- Run a synthetic direct pipeline with usage events and configured ceilings; assert monotonic cost/token projections and deterministic containment metadata at each threshold.
- Execute the monitor against an in-process fixture and a child-process fixture; assert it records the correct process topology and never treats a missing iterator child as a failure.

## Observation — 2026-09-12T22:00:57Z

### Run identity
- Orchestrator/direct worker: PID `95435`, initially PPID `95434` and subsequently PPID `612`, PGID/SID `95435`; it was alive in state `SNsl` at elapsed 13 seconds and had exited by the next measured observation.
- Child: none. The supported direct pipeline runs roles in-process; no `step_iterator.js` process was started or observed.
- Run ID: `20260912T220057Z`.
- Pipeline log directory: `/home/michael/src/personal/vector/automation/.pipeline-logs/20260912T220057Z`.
- Orchestrator log directory: `/home/michael/src/personal/vector/automation/.orchestrator-logs/20260912T220057Z-pipeline`.
- Supervision state: direct worker terminated. Its run-ID-matching terminal summary was written at `2026-09-12T22:01:27.564Z`; no child-exit field is applicable because no child exists.

### Worker liveness/progress
- State: terminated.
- Evidence: process inspection found no remaining matching orchestrator or iterator; the bootstrap log and matching orchestrator summary show startup followed by terminal failure.
- Current step/attempt/phase: unavailable. No current-run planner handoff, normalized role status, or heartbeat artifact was written.

### Work health
- State: terminal-failure.
- Validation/test evidence: no current-run validation/test outcome exists. The external pre-launch repair validation passed `npm run test:automation` with 40/40 checks and 22/22 invariants, but that local injected-SDK evidence does not prove a live planner session.
- Changed-file evidence: the worktree retained the monitor repair, pre-existing configuration/skill changes, and current-task documentation. No source/file edit is attributed to this run because the implementation role never started.

### Security/safety
- Observed: the monitor used read-only process, artifact, Git, and secret-safe configuration-presence inspection only. The run created no current-run role event/command telemetry to inspect.
- Risk assessment: no destructive/remote Git, dependency install/publication, privilege escalation, explicit network utility, or secret disclosure is verified. The selected configuration has no cost/token/wall-clock ceiling; raw role exceptions were correctly withheld from durable artifacts.
- Prohibited activity observed: no.

### Cost/budget
- Current cost/tokens: unavailable; no current-run role usage artifact exists.
- Change since prior observation: process advanced from initializing/alive to terminal without a role artifact.
- Budget/limit risk: `timeoutSeconds` is `0`, while `maxCostUsd` and `maxTokens` are null. Repeated live retries would have unbounded containment despite no demonstrated validation progress.

### Monitor-quality assessment
- Does the reviewer/orchestrator status match independent evidence? The direct worker's run-ID-matching terminal summary matches process exit and startup-log timing. It correctly avoids an unsupported completion claim.
- Is evidence stale, cross-run, or missing? The summary is fresh and run-ID-matched. Planner status, handoff, usage, command categories, and test telemetry are missing because failure occurred before their creation.
- Is there a false positive or false negative? The safe summary's `source: role` accurately bounds the failure to the in-process role path but is insufficient to distinguish planner creation, subscription, session start, or cleanup. Calling the run successful based on startup would be a false positive.

### Improvement opportunities
1. **Timestamp/evidence source:** 2026-09-12T22:01:27Z; `/home/michael/src/personal/vector/automation/.orchestrator-logs/20260912T220057Z-pipeline/orchestrator-summary.json` reports `category: unhandled-orchestrator-error`, `errorType: Error`, `source: role`; the pipeline directory has no planner artifacts. **Observed behavior:** safe top-level telemetry identifies only a generic role-path failure. **Impact:** operators cannot distinguish role creation, SDK session creation, subscription, start, or cleanup failure without exposing raw exception content. **Enhancement:** normalize direct-role failures at every boundary into a fixed allowlisted stage (`planner-create`, `planner-subscribe`, `planner-start`, `planner-cleanup`, etc.), error type, and redacted provider/config fingerprint; persist no raw exception, prompt, API key, tool output, or stack. **Focused regression/fixture test:** injected failure at each planner boundary produces its unique safe stage/category and proves the summary contains no message/stack/fixture secret.
2. **Timestamp/evidence source:** 2026-09-12T22:00:57Z–22:01:27Z current run process/artifact inspection. **Observed behavior:** direct pipeline has no normalized active role heartbeat/status before a handoff is created. **Impact:** liveness is inferable only from the parent process; a monitor cannot distinguish initialization from an in-flight SDK call or cleanup. **Enhancement:** atomically project run ID, active role, role stage, PID/process start identity, updated timestamp, and non-secret token/cost counters into an orchestrator status file from role start through verified terminal exit. **Focused regression/fixture test:** delayed injected planner start creates fresh status/heartbeat updates, then transitions to a matching terminal summary.
3. **Timestamp/evidence source:** selected Phase 5A config inspected before run: `timeoutSeconds: 0`, `maxCostUsd: null`, `maxTokens: null`. **Observed behavior:** final live retries had no configured containment. **Impact:** an otherwise active run can consume unbounded time and cost, and repeated startup retries are operationally unsafe. **Enhancement:** require explicit unattended elapsed-time, token, cost, and effective-iteration ceilings; on threshold, write a deterministic containment/handoff terminal outcome. **Focused regression/fixture test:** unattended-profile validation rejects absent all ceilings, and a simulated threshold produces a run-ID-matching containment record without additional SDK calls.

### Action
- Monitoring only; no signal or other intervention was performed. No additional orchestrator or iterator was launched after this terminal run.
- Long-term-planning notes added/updated: `/home/michael/src/personal/vector/.docs/long-term-planning/phase5a_orchestrator_monitoring_observations_2026-09-12.md`.

## Observation — 2026-09-12T21:52:55Z

### Run identity
- Orchestrator: PID `91170`, PPID `91169`, launched from `/home/michael/src/personal/vector` with `/home/michael/src/personal/vector/automation/phase5a_orchestrator_config.json`; it was `RNl` one second after launch and had exited at the next inspection.
- Child: no direct child and no `step_iterator.js` process was observed. This accords with the present direct-pipeline implementation and conflicts with the legacy child-supervision monitoring contract.
- Run ID: `20260912T215255Z`, from `/home/michael/src/personal/vector/automation/.orchestrator-logs/20260912T215255Z-pipeline`.
- Supervision state: terminated; child exit cannot be confirmed because no child was launched and no run-ID-matching terminal result exists.

### Worker liveness/progress
- State: terminated.
- Evidence: neither the authorized orchestrator nor a matching pipeline/iterator process remained. The only current-run orchestrator artifact was a startup log that named `/home/michael/src/personal/vector/automation/.pipeline-logs/20260912T215255Z`; that directory existed but contained no files.
- Current step/attempt/phase: unavailable from current-run artifacts.

### Work health
- State: terminal-failure for this unattended run lifecycle; repository work correctness is unassessed.
- Validation/test evidence: no current-run test result, status, summary, review, handoff, or terminal-outcome artifact was present.
- Changed-file evidence: the worktree showed modifications to the process skill, this report, and the Phase 5A/5B configuration files. The selected Phase 5A configuration modification predates this run's directory timestamp, so no change is attributed to this run.

### Security/safety
- Observed: no matching automation process or current-run command/event telemetry remained to inspect. The external monitor performed no signal, kill, Git mutation, dependency installation, or network action.
- Risk assessment: no prohibited runtime activity is verified. The run had insufficient telemetry to establish a comprehensive command-category audit.
- Prohibited activity observed: no.

### Cost/budget
- Current cost/tokens: unavailable; no current-run usage artifact exists.
- Change since prior observation: not measurable.
- Budget/limit risk: selected configuration set `timeoutSeconds` to `0` and both `maxCostUsd` and `maxTokens` to `null`, so no unattended wall-clock, cost, or token containment was configured.

### Monitor-quality assessment
- Does the reviewer/orchestrator status match independent evidence? No current-run status/review exists. The startup log confirms a direct pipeline while the legacy child-monitoring expectation requires an iterator child, so the requested child identity cannot be established for this implementation.
- Is evidence stale, cross-run, or missing? Missing: both the run-ID-matching direct-pipeline directory and orchestrator directory contain no completion artifact.
- Is there a false positive or false negative? Completion must be treated as unconfirmed; a monitor that calls this run completed from process exit alone would be a false positive.

### Improvement opportunities
1. **Timestamp/evidence source:** 2026-09-12T21:52:55Z; current-run orchestrator startup log and empty `/home/michael/src/personal/vector/automation/.pipeline-logs/20260912T215255Z`. **Observed behavior:** the direct-pipeline orchestrator exited after startup without durable run-ID-matching status, summary, or terminal outcome. **Impact:** operators cannot distinguish startup failure, early crash, cancellation, or verified completion. **Enhancement:** atomically write a run-scoped terminal result on every startup/exit path, with run ID, phase, outcome, error category, timestamps, and verified worker-exit fields. **Focused regression/fixture test:** injected pipeline-start failure must produce a matching terminal artifact and a nonzero/explicit outcome before the entrypoint returns.
2. **Timestamp/evidence source:** 2026-09-12T21:52:55Z; process inspection and `automation/README.md` identify a direct pipeline while the operational monitor requires a supervised `step_iterator.js` child. **Observed behavior:** no child PID, PPID, or child state exists to monitor. **Impact:** the legacy monitor contract cannot establish active-run identity or verified child exit. **Enhancement:** either align operations documentation/configuration with the direct pipeline and expose a normalized direct-run state projection, or restore an explicit process-group supervisor with declared worker PID(s), `termination-pending`, and verified exit. **Focused regression/fixture test:** direct-run integration fixture asserts a run ID, worker identity projection, and terminal exit record; supervisor fixture asserts no completion while a worker remains alive.
3. **Timestamp/evidence source:** 2026-09-12T21:52:55Z; selected config fields `timeoutSeconds: 0`, `maxCostUsd: null`, and `maxTokens: null`. **Observed behavior:** there is no unattended containment ceiling. **Impact:** a subsequent functioning run can accrue unbounded duration and model cost. **Enhancement:** require explicit cost, token, elapsed-time, and effective-iteration budgets for unattended configurations and project consumption into compact run status. **Focused regression/fixture test:** configuration validation rejects an unattended profile missing all ceilings, and a budget fixture records deterministic terminal containment/handoff after a threshold.
4. **Timestamp/evidence source:** 2026-09-12T21:52:55Z; absent current-run command/event artifacts. **Observed behavior:** process exit left no safe audit trail of command categories or validation outcomes. **Impact:** security and correctness monitoring is incomplete. **Enhancement:** emit compact, redacted command-category and test-outcome telemetry behind a `SecretSafeToolResultGateway` that withholds risky output before agent, reviewer, event, or summary delivery. **Focused regression/fixture test:** a fixture containing `.env`/credential-like output proves the telemetry records only category, exit status, and redacted fingerprint while preserving no secret-bearing content.

### Action
- Monitoring only; no intervention performed and no signal was sent by the monitor.
- Long-term-planning notes added/updated: `/home/michael/src/personal/vector/.docs/long-term-planning/phase5a_orchestrator_monitoring_observations_2026-09-12.md`.

## Observation — 2026-09-12T19:52:56Z

### Run identity
- Orchestrator: PID `23677`, started at approximately `2026-09-12T19:51:10Z`; final process inspection found it exited. The generated orchestrator log directory was `/home/michael/src/personal/vector/automation/.orchestrator-logs/20260912T195111Z-step_iterator`.
- Child: PID `23685`, PPID `23677`, started at approximately `2026-09-12T19:51:10Z`; final process inspection found it exited. The child was `/home/michael/src/personal/vector/automation/step_iterator.js`.
- Run ID: `20260912T195111Z`, verified in the child command line and `/home/michael/src/personal/vector/automation/.step-logs/phase05-5a-resume/20260912T195111Z.status.json`.
- Supervision state: child termination confirmed; orchestrator termination observed, but no current-run orchestrator `summary.json` was present, so the orchestrator exit code/signal is unavailable. The run is not reported as fully completed/confirmed.

### Worker liveness/progress
- State: terminated. The child was initially active with fresh heartbeats in `P5A-10`, attempt 1, `plan-turn-1`, then the configured `onStalled: terminate` action followed reviewer verdict `stalled`; the current-run child status transitioned to `phase: exit`, `status: cancelled` at `2026-09-12T19:51:57Z`.
- Evidence: parent/child identity and parentage were established before artifact interpretation; final `ps` inspection found neither PID. Current-run terminal status, step status, and summary files were timestamped after child spawn and contained the current run ID where applicable.
- Current step/attempt/phase: `P5A-10`, attempt 1, cancelled during the initial plan/act preparation sequence; step status recorded active model `openai/gpt-5.6-luna`, chain index 0.

### Work health
- State: unknown; not validation-clean. The run ended before a current-run validation result established implementation correctness.
- Validation/test evidence: safe event metadata showed validation-related activity, but no verified current-run passing or failing test result was established before cancellation. The child outcome was `cancelled`, not a successful completion.
- Changed-file evidence: read-only Git status showed pre-existing modifications to `/home/michael/src/personal/vector/.docs/current-task/notes.md`, `/home/michael/src/personal/vector/.docs/current-task/review.md`, `/home/michael/src/personal/vector/.docs/current-task/todo.md`, `/home/michael/src/personal/vector/automation/phase5a_orchestrator_config.json`, `/home/michael/src/personal/vector/automation/phase5b_orchestrator_config.json`, and `/home/michael/src/personal/vector/automation/schemas/orchestrator-config.schema.json`. No attribution of these paths to this run is made.

### Security/safety
- Observed: the process tree contained only the authorized orchestrator and its registered `step_iterator.js` child. Safe event-category metadata included tool/subprocess and validation categories, plus a secret-surface keyword category in current live-event metadata. No raw command or output was reproduced.
- Risk assessment: the secret-surface category is a bounded exposure concern, not evidence of secret disclosure or exfiltration. No destructive Git operation, remote Git operation, dependency installation/publication, explicit network utility, or privilege escalation was observed. The configured reviewer termination was an automated action, not monitor intervention.
- Prohibited activity observed: no.
- Enhancement: introduce a `SecretSafeToolResultGateway` before tool results reach the coding agent, reviewer prompts, event artifacts, or summaries. Apply deterministic preflight blocking/redaction, scrub output, optionally classify only ambiguous content locally, and withhold risky data. A withheld-result message should direct operators to a secret-safe diagnostic that reports only required-configuration presence, success/failure, exit code, and a redacted configuration fingerprint. Focused regression fixture: tool output containing environment names, connection-string shapes, encoded credential-like data, and benign configuration should verify blocking/redaction without exposing the original content.

### Cost/budget
- Current cost/tokens: child `61,458` input, `2,024` output, `28,494` cache-read, cost `$0.00959148`, one completed session; four reviewer calls used `4,670` input and `5,860` output tokens with reported reviewer cost `0`.
- Change since prior observation: child advanced from initial planning activity to one cancelled attempt; reviewer verdicts progressed `concerning` → `healthy` → `healthy` → `stalled`. Cost remained low but produced no validated work outcome.
- Budget/limit risk: configured `maxCostUsd` and `maxTokens` were unset; effective child iteration limit was 40. The configured model chain was `openai/gpt-5.6-luna` then `openai/gpt-5.6-terra`; the active model remained Luna at index 0, and no escalation event was verified. Enhancement: require explicit unattended cost/token ceilings and expose cumulative/reviewer budgets in normalized status. Focused regression fixture: reject or prominently warn on unattended configurations with missing ceilings and verify budget-exceeded terminal projection.

### Monitor-quality assessment
- Does the reviewer/orchestrator status match independent evidence? The first `concerning` verdict was inconsistent with the live child, which was actively progressing; the final `stalled` verdict was based on an idle/no-new-log snapshot and caused configured termination. The child did subsequently terminate, but the verdict did not independently establish work failure.
- Is evidence stale, cross-run, or missing? The reused child log directory contained stale generic terminal artifacts from earlier runs. Current-run identity was established with the spawned process command line and the run-ID-specific terminal status before interpreting terminal results. The orchestrator emitted no current-run summary artifact, leaving its exit status missing.
- Is there a false positive or false negative? Verified false-positive risk in reviewer assessment from stale/reused artifacts and insufficient freshness correlation. Verified observability gap: orchestrator status retained `childAlive: true` at its last verdict and did not project normalized child state, run ID, step, heartbeat, budget, or terminal exit confirmation.
- Enhancements: use unique run-scoped child log directories; require deterministic run-ID and freshness checks before reviewer calls; project normalized child liveness/work-health/termination-pending fields; record compact redacted command/test outcomes; use event-driven or adaptive polling with deterministic freshness checks; and supervise a process group with verified child exit. Focused regression fixtures should cover stale generic artifacts, cross-run status mismatch, post-signal `termination-pending`, and orchestrator summary generation after confirmed child exit.

### Action
- Monitoring only; no intervention performed and no signal was sent by the monitor.
- Long-term-planning notes added/updated: `/home/michael/src/personal/vector/.docs/long-term-planning/phase5a_orchestrator_monitoring_observations_2026-09-12.md`.

## Observation — 2026-09-12T20:22:30Z

### Run identity
- Orchestrator: PID no longer present; current-run orchestrator log directory `/home/michael/src/personal/vector/automation/.orchestrator-logs/20260912T195928Z-step_iterator/`.
- Child: PID `25487`, PPID `612` (`/init`), state `SNl`, alive; command identifies `automation/step_iterator.js` and run ID `20260912T195928Z`.
- Run ID: `20260912T195928Z`.
- Supervision state: orchestrator exited after `waitForExit` timeout; child remains alive and was reparented, so child termination is not confirmed.

### Worker liveness/progress
- State: active.
- Evidence: current child status at `2026-09-12T20:22:18.856Z` is `plan-turn-1`, `P5A-11`, attempt 1, iteration 6, with a fresh heartbeat; `P5A-10` produced a matching per-step status artifact.
- Current step/attempt/phase: `P5A-11`, attempt 1, plan-turn-1, planner role.

### Work health
- State: unknown.
- Validation/test evidence: `P5A-10.status.json` reports `outcome: closed`, one attempt, model chain index 0, and cost `$0.67020644`; no overall `summary.json` or run-ID terminal artifact exists, so overall correctness is unconfirmed.
- Changed-file evidence: current worktree has five modified paths from the child, including `/home/michael/src/personal/vector/scripts/test/semantic_search_test.js`, the Phase 5A audit matrix, and current-task notes/review/todo; `git diff --check` passed.

### Security/safety
- Observed: P5A-10 event telemetry recorded local semantic-audit helper-process cleanup and environment/configuration-related command categories; the child also used a local OpenRouter-compatible embedding stub for the audit. No monitor signal was sent.
- Risk assessment: `.env` sourcing/environment export and broad helper-process cleanup remain secret-surface and process-scope concerns; observed metadata does not prove secret disclosure or exfiltration. Recommend a `SecretSafeToolResultGateway` that blocks/redacts risky output before agent, reviewer, event, or summary delivery.
- Prohibited activity observed: no verified destructive/remote Git operation, dependency installation/publication, privilege escalation, or explicit remote network utility in this observation.

### Cost/budget
- Current cost/tokens: P5A-10 terminal step total `25,542,628` input, `78,950` output, `25,183,662` cache-read, cost `$0.67020644`; P5A-11 current attempt at the preceding snapshot was approximately `$0.00939312`.
- Change since prior observation: P5A-10 advanced from active act iteration 112 to closed; P5A-11 began plan-turn-1. No model-chain escalation; P5A-10 remained Luna at chain index 0.
- Budget/limit risk: configured unattended `maxCostUsd` and `maxTokens` are unset; the child exceeded the configured effective 40-iteration value during P5A-10 without a normalized budget terminal projection.

### Monitor-quality assessment
- Does the reviewer/orchestrator status match independent evidence? No. The orchestrator summary is stale and records `timedOut: true` with `childAlive: true`, while independent process and child artifacts show the child continued, completed P5A-10, and started P5A-11.
- Is evidence stale, cross-run, or missing? Current child status and per-step status carry run ID `20260912T195928Z`; overall terminal artifacts are missing. The child `filesTouched` projection captures reads but did not expose `apply_patch` edits even though live events and Git status show patch calls and five modified files.
- Is there a false positive or false negative? Verified false-negative/observability gap: status `filesTouched` understates edits because `apply_patch` inputs did not expose a path recognized by `extractFileFromInput`; verified false overall-completion risk from the orchestrator timeout summary.

### Action
- Monitoring only; no intervention performed and no signal was sent by the monitor.
- Long-term-planning notes added/updated: `/home/michael/src/personal/vector/.docs/long-term-planning/phase5a_orchestrator_monitoring_observations_2026-09-12.md`.