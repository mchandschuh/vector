# `automation/orchestrator.js` design notes — scheduled monitoring, OOP prefactor, and cheap-reviewer evidence

**Date:** 2026-09-11/12
**Context:** Following the Phase 05 Run 1 supervision session (see
[`phase5_iterate_supervised_run_2026-09-11.md`](./phase5_iterate_supervised_run_2026-09-11.md)),
which required a human/agent to continuously poll `automation/step_iterator.js`'s
`status.json`/`run.log` for 4h33m, this document records why and how
`automation/orchestrator.js` was built to replace that continuous polling
with a cheap, scheduled review loop.
**Predecessors:**
[`cline_sdk_plan_act_automation_lessons.md`](./cline_sdk_plan_act_automation_lessons.md)
(why `step_iterator.js` uses `@cline/sdk` and two sessions per attempt) and
[`phase5_iterate_supervised_run_2026-09-11.md`](./phase5_iterate_supervised_run_2026-09-11.md)
(the concrete monitoring-cost pain point this design answers, and the
`classifyFailure()` false-negative that motivates a conservative default
action posture below).

## Why a `Monitor`, not just a longer polling loop

The Phase 05 Run 1 write-up's own "Was `status.json`'s heartbeat sufficient
to monitor without re-reading large logs?" section concluded: mostly yes,
but it still required a human/agent to be the one doing the polling,
continuously, for hours. `automation/orchestrator.js` replaces that
continuous supervision with a **scheduled** reviewer: a new, short, cheap
`@cline/sdk` session every `monitoring.intervalSeconds` (default: 120s)
reads a condensed status snapshot + `run.log` delta and reports a verdict.
This collapses "N hours of continuous supervision" into "N/2min short,
bounded-cost review calls" — directly answering the "reduce monitoring
costs" requirement this feature was scoped against.

## Two-layer verdict taxonomy: deterministic first, reviewer-judged only when needed

A naive design would call the reviewer LLM on every poll. Instead,
`VerdictEvaluator` runs free, deterministic checks first — computed
directly from the monitored task's own `status.json`/`summary.json`
content and process/wall-clock facts, no LLM call involved:

- `process_crashed` — child exited without a terminal summary file.
- `iteration_budget_exhausted` — task's own `totalSessions >= maxIterations`
  while still running (progress *was* happening; distinct from a silent
  stall).
- `cost_budget_exceeded` / `token_budget_exceeded` — `runTotals` crossed a
  configured ceiling.
- `timeout_exceeded` — wall-clock crossed `monitoring.timeoutSeconds`
  (**ignored by default**, `timeoutSeconds: 0`, matching `step_iterator.js`'s
  own `--plan-timeout`/`--act-timeout` `0 = none` convention — per explicit
  user direction, "by default we ignore the timeout").
- `child_reported_terminal_failure` — the task's own `summary.json.status`
  is already `step-failed`/`stalled`/`budget-exhausted`.

Only when none of these fire does `Monitor` consult a `ReviewerAgent` for a
reviewer-judged verdict: `healthy`, `stalled` (no meaningful new activity,
no clear failure signal), `model_insufficient` (a *repeating* failure
pattern — the same test failing, the same tool error recurring — suggesting
the model is stuck, not merely slow or still working), or `concerning`
(reviewer isn't confident which applies). This distinction was explicitly
requested: "iteration max while making progress is failure due to max
iterations" (a deterministic check) vs. "unable to complete task -- tests
keep failing... until iteration max" (a reviewer-judged
`model_insufficient` pattern) are different causes requiring different
evidence, and conflating them would lose exactly the signal a real
operator needs to decide what to do next.

## Default actions: auto-cancel on failed/stalled, never on merely "concerning"

Per explicit direction, `onStalled`/`onFailed` default to `"terminate"`
(auto-cancel, not opt-in) — sending `SIGINT` to the monitored child,
mirroring `step_iterator.js`'s own graceful `cline.abort()`-then-confirm-exit
cancellation posture. `onConcerning` defaults to `"alert"` only: an
ambiguous reviewer read must never silently kill a process that might
actually be fine. This asymmetry is a direct, deliberate response to this
session's own prefactor work happening immediately after discovering a
**real `classifyFailure()` false negative** in the Phase 05 Run 1 write-up
(`P5A-09` was fully closed and committed, but the pre-existing script
misclassified it as `failed` because `before` read `true` on a later
attempt after an earlier attempt's real commit) — a fresh, concrete
reminder that an automated verdict can be wrong, so acting on genuine
uncertainty (`concerning`) more aggressively than acting on high-confidence
failure signals would compound that risk, not reduce it.

## Why the default reviewer model is `inception/mercury-2.5`

The reviewer never edits the repo (`enableTools: false`) — its only job is
reading text handed to it in the prompt and emitting a short verdict
trailer. It does not need `step_iterator.js`'s own act-turn model tier
(e.g. `minimax/minimax-m3`, $0.23/$0.96 per 1M input/output tokens, per
OpenRouter's model page as of this writing). A live pricing/capability
check against OpenRouter found `inception/mercury-2.5` at **$0.04/$0.15
per 1M input/output tokens** — confirmed via OpenRouter's own model-page
FAQ to "accept tools and tool_choice for function calling" (i.e. genuinely
agentic-capable, not merely a chat model) — roughly 6x cheaper than
`minimax/minimax-m3` for a task that needs far less capability than full
agentic coding. This was verified as the correct choice for the static
test suite's own model too (per the explicit direction to find "a cheaper
model [that] exists that can perform the necessary operations/tool calls"
for tests), and is `orchestrator.js`'s default `monitoring.reviewerModel`.

## OOP design: `AgenticTaskAdapter`/`AgenticTaskRegistry` as the sole extension seam

Per explicit direction, this design anticipates the automation process
extending beyond `step_iterator` (and eventually informing SDLC Phase 06's
workflow task streams), so the shape had to be right from the start, not
merely functional for one task:

- `AgenticTaskAdapter` (abstract base, in `automation/lib/orchestrator/agentic_task_adapter.js`)
  is the ENTIRE surface a new agentic task must implement: `taskName()`,
  `scriptPath()`, `buildArgv()`, `resolveLogDir()`, `statusFilePath()`,
  `summaryFilePath()`, `runLogPath()`, `describeForPrompt()`. Every method
  throws by default so an incomplete adapter fails loudly at first use.
- `AgenticTaskRegistry` maps a config-object task key (e.g. `"step_iterator"`)
  to its adapter class. `automation/orchestrator.js` is the extension point
  — register a new adapter there, extend the JSON Schema, and nothing in
  `Monitor`, `ChildProcessSupervisor`, `Verdict`/`VerdictEvaluator`, or
  `ReviewerAgent` needs to change.
- `Monitor` is deliberately **not** abstracted further — per explicit
  direction, "the monitor per agentic task design is fine, we don't need
  to abstract this further" — it always pairs 1:1 with exactly one running
  `{adapter, supervisor}` pair. The orchestrator, not the monitor, is the
  seam for supporting multiple concurrent or multiple *kinds* of monitored
  tasks in a future iteration.

`StepIteratorTaskAdapter` (the first, and as of this writing only,
registered adapter) is a direct proof of this seam's soundness: rather than
re-implementing `step_iterator.js`'s `--log-dir` default-derivation logic a
second time (which could silently drift from the real script's own logic),
`resolveLogDir()` constructs and calls the EXACT SAME `RunConfigResolver`
class `step_iterator.js`'s own thin CLI entrypoint uses (see the OOP
prefactor below) — proven correct in `orchestrator_test.js`'s `U2` case. A
single `runId` is pinned once in `automation/orchestrator.js`'s `main()`
before both `buildArgv()` (which becomes the spawned child's real
`--run-id`) and `resolveLogDir()` are called, closing a real race that a
naive per-call `defaultRunId()` (timestamp-based) would otherwise introduce
between the orchestrator's guess at the child's log directory and the
child's own actual one.

## OOP prefactor of `step_iterator.js` (prerequisite for the above)

Before building the orchestrator, `automation/step_iterator.js` itself was
refactored from a single 2000-line file with module-level mutable globals
(`LOG_DIR`, `RUN_ID`, `ID_PATTERN`, `args`, etc., set once at load time and
closed over by nearly every function) into independently constructed,
dependency-injected classes under `automation/lib/`: `ArgParser`/
`RunConfigResolver` (`config.js`), `StepDiscovery`/`GlobResolver`
(`step_discovery.js`), `Ledger`, `PromptBuilder`, `FailureClassifier`,
`ActivityTracker`, `RunLogger`, `TokenTotals`, `SessionRunner`, and
`sdk_loader` helpers. `step_iterator.js` itself is now a thin CLI
entrypoint that wires these together.

This was a genuine SRP/DIP violation worth fixing on its own merits, but
became load-bearing for the orchestrator specifically because
`StepIteratorTaskAdapter.resolveLogDir()` needs to call the real
log-directory-derivation logic directly, not a copy of it. Verified
behavior-preserving: the full pre-existing static suite
(`automation/test/step_iterator_test.js --strict`) passes 11/11 steps / 9/9
invariants against the refactored file with **zero test-file changes**;
`--dry-run` and `--help` output are byte-for-byte identical to the
pre-refactor script; and a real, live SDK smoke run (one plan+act attempt
against an isolated fixture copy, model `inception/mercury-2.5`, ~$0.03)
produced correct `status.json`/`summary.json`/`<step>.status.json`/
`<runId>.status.json` output and a correctly classified outcome.

## JSON Schema validation

`automation/schemas/orchestrator-config.schema.json` (Draft 2020-12) is
validated via `Ajv2020` with `allErrors: true`/`strict: false` —
deliberately the exact same construction this repository already uses for
schema validation elsewhere (`src/core/schemas/SchemaValidator.ts`), so
`OrchestratorConfigValidator` (`automation/lib/orchestrator/config_schema.js`)
introduces no new validation-library convention. A secondary, code-side
check (exactly one registered task key besides `monitoring`) covers what
JSON Schema alone cannot express cleanly against an open-ended, registry-
driven set of valid top-level keys. See `automation/README.md`'s "Keeping
the orchestrator config schema up to date" section for the maintenance
procedure this design depends on being followed for every future config
change.

## References

- [`phase5_iterate_supervised_run_2026-09-11.md`](./phase5_iterate_supervised_run_2026-09-11.md)
  — the 4h33m continuous-supervision session and the `classifyFailure()`
  false negative this design's conservative default-action posture responds to.
- [`cline_sdk_plan_act_automation_lessons.md`](./cline_sdk_plan_act_automation_lessons.md)
  — the plan/act two-session mechanism `step_iterator.js`'s `SessionRunner`
  (unchanged by the OOP prefactor) implements, and the addendum
  cross-linking `automation/step_iterator.js` as its successor.
- `automation/README.md` — the authoritative, always-current config
  schema reference, verdict/action table, and extension/schema-maintenance
  procedures this document's design rationale supports.
- `.docs/workflows/workflow/workflow_module_detailed_design.md` §12
  (technical-vs-semantic-revision), §23-24 (worker claim/lease protocol),
  §37 (cancellation states) — `Monitor`/`Verdict`/`ChildProcessSupervisor`
  are a small, single-process precursor to those sections' concepts,
  intended (per explicit user direction) to inform a future Phase 06
  workflow task-stream implementation.
