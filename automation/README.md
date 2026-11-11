# `automation/` — direct planner → decomposer → implementor pipeline

This directory contains repository-local automation, deliberately separate
from the production/operator audit scripts under `scripts/`. The supported
automation entrypoint is `automation/orchestrator.js`.

## Audit scope and proof limits

`node automation/test/orchestrator_test.js --strict` is the evidence-backed
audit for the implemented direct pipeline. It uses CLI, injected-SDK,
synthetic-event, and temporary real-Git fixtures to prove deterministic local
contracts: configuration admission, role ordering and authority, validated
handoffs, step-branch isolation/recovery, safe run artifacts, and centralized
summarizer containment. Its output lists stable operation IDs and computes
each invariant as `PROVEN` only when every required evidence operation passed.

The audit does **not** call a live model/provider and therefore cannot prove
model quality, provider availability, autonomous work correctness, or that a
model followed a prompt. It also does not prove the proposed Phase 06 SDLC
role-runner, readiness, prompt-compilation, human-authority, or external-action
contracts; those remain deferred until their runtime surfaces and a dedicated
fresh-process audit exist. Summarizer commentary is observability only and is
never closure, validation, or health proof. The deferred Phase 06 invariant
catalog and promotion conditions are in
`.docs/workflows/sdlc/phases/06/audit-matrix.md`; this direct pipeline does not
serve as its executable audit owner.

## Interactive real-agent Hello World prototype

`npm run automation:hello-world` runs a deliberately narrow human-in-the-loop
example. It asks for an originating command such as `build a hello world app`,
asks the human which language to use, starts one real `@cline/sdk` ACT session in
a disposable Git worktree, and independently runs the candidate. The host owns
the candidate commit and terminal observation; the agent cannot answer the human
question or provide proof by assertion.

The prototype supports only JavaScript and Python, removes its temporary
repository on completion, and requires an authenticated/configured Cline model
(or `--model <id>`). The audit owners use shared `CLINE_PROVIDER` and
`CLINE_API_KEY` values plus checked-in owner model constants; legacy role/model
aliases and provider-specific keys are not live audit configuration. Values are
passed only to the in-memory SDK session and are never written to artifacts.

The prototype does not persist SDLC records, resume a durable workflow,
merge/push/deploy, or replace the deterministic P7-13 audit. It must not be used
as P8-18/P8-19 evidence; those audits require their separate explicit durable
fixture and live-provider opt-in.

The Phase 08 audit entry points use the same SDK loader:

```bash
# Safe preflight; does not contact a provider.
npm run audit:phase8-real-agent-javascript
npm run audit:phase8-real-agent-python

# Live execution is explicit and remains fail-closed until the durable fixture
# is implemented and the operator has supplied the shared configuration.
CLINE_PROVIDER=openrouter \
P8_PHASE8_DURABLE_FIXTURE=1 \
npm run audit:phase8-real-agent-javascript -- --run-live
```

The current P8-18/P8-19 scripts intentionally reject live execution before SDK
loading when the composed durable fixture is unavailable. The environment
configuration is now ready for that fixture; it does not convert the existing
process-local prototype or implementor-only smoke path into durable evidence.

For a non-prompted invocation, pass `--command`, `--language`, and optionally
`--provider`/`--model`. For example:

```bash
npm run automation:hello-world -- \
  --command "build a hello world app" \
  --language javascript
```

## Execution model

```text
planner → planner-memory-dump manifest
        → problem_decomposer → 1..n bounded ACT-memory-dump manifests
        → sequential implementors → implementor-result manifests
```

`orchestrator.js` constructs direct task classes in one Node process through
`AgenticTaskRegistry`; it does **not** fork, spawn, or shell out to run roles.
`InProcessTaskSupervisor` gives the active role an `AbortSignal` and the
common lifecycle operations required by the pipeline. Exactly one role is
active at a time, so sequential implementors cannot race over source files,
the task ledger, Git commits, or shared integration-test resources.

### Per-step Git branches

Before the planner starts an eligible step, the pipeline requires a clean
index/worktree on a named branch and creates/checks out:

```text
automation/step/<step-id>/<base-commit-12>
```

The name is deterministic for the step and exact starting commit. An existing
name is a fail-closed collision, never an implicit resume or overwrite. Every
planner, decomposer, and implementor mutation occurs on this branch.

After a verified step closure, the pipeline requires its step branch to be
clean, checks out the original branch, then runs `git merge --no-ff --no-edit`
against the step branch. Both the merge commit and step branch are retained.
On a blocked result, direct-role exception, timeout, or cancellation, it stages
and commits any non-ignored partial work as `automation: partial <step-id> work`,
retains that branch, and checks out the original branch without merging it.
No-change failures produce no partial commit.

The pipeline never force-deletes branches, pushes, rebases, resets, cleans, or
resolves a merge conflict. A conflict remains in Git's normal conflict state on
the original branch for explicit operator resolution. A dirty or detached
starting checkout is rejected before any role dispatch, so pre-existing user
work cannot be absorbed into a step branch or partial-work commit.

| Path | Purpose |
| --- | --- |
| `orchestrator.js` | Loads and validates a direct pipeline configuration, discovers eligible steps, and executes the role pipeline. |
| `lib/orchestrator/tasks/planner_task.js` | Plan-only role: produces plan text and a durable memory-dump manifest. |
| `lib/orchestrator/tasks/problem_decomposer_task.js` | Read-only, tools-disabled role: turns oversized plan dumps into semantic bounded ACT packages. |
| `lib/orchestrator/tasks/implementor_task.js` | ACT-only role: executes exactly one allocated package. |
| `lib/orchestrator/handoff_artifacts.js` | Versioned artifact kind, atomic JSON, SHA-256, UTF-8 byte, path-containment, and manifest validation utilities. |
| `lib/orchestrator/sequential_pipeline_runner.js` | Runs the three roles and packages in validated dependency/sequence order. |
| `lib/orchestrator/step_branch_workspace.js` | Creates deterministic step branches, merges verified completed work, and preserves failed partial work before restoring the base branch. |
| `step_iterator.js` | Retired migration wrapper; it does not execute planning or ACT work. |
| `test/orchestrator_test.js` | Static/injected-SDK suite for direct roles, pipeline ordering, manifests, and schema validation. |
| `test/step_iterator_test.js` | Migration-surface audit for the retired entrypoint. |

Run both automation suites:

```bash
npm run test:automation
```

## Configuration

Run a pipeline configuration from a file or standard input:

```bash
node automation/orchestrator.js --config automation/phase5b_orchestrator_config.json
cat pipeline.json | node automation/orchestrator.js
```

Normal runs print startup, discovered-step counts, direct-role boundary progress,
periodic active-role heartbeats during long SDK calls, terminal status, and the
summary/status/log artifact paths. Use `--quiet` to suppress progress and
heartbeat output while retaining terminal failure, final-status, and artifact
location messages:

```bash
node automation/orchestrator.js --quiet --config automation/phase5b_orchestrator_config.json
```

### Centralized summarizer

The optional root-level `summarizer` service emits approximately two terminal
lines describing the active pipeline stage from bounded, filtered event-log
excerpts. Pipeline roles do not call it and do not depend on its result; a
summarizer request can fail or overlap without failing the pipeline. It is
disabled when omitted. The maintained Phase 5A configuration enables it every
5 seconds with OpenRouter's free `nvidia/nemotron-3.5-lightning:free` model:

```json
{
  "summarizer": {
    "enabled": true,
    "intervalSeconds": 5,
    "provider": "openrouter",
    "model": "nvidia/nemotron-3.5-lightning:free"
  }
}
```

The service has tools, spawning, and agent teams disabled. It reads only safe
event excerpts, never writes the repository, and its commentary is not a
completion or health verdict. `--quiet` suppresses these summaries.

```json
{
  "pipeline": {
    "mode": "sequential",
    "agent": {
      "skills": [
        ".cline/skills/process/SKILL.md",
        ".cline/skills/domain-module-development/SKILL.md"
      ]
    },
    "planner": {
      "stepsDir": ".docs/workflows/sdlc/phases/05/steps",
      "idPattern": "^(P5A-\\d+)-",
      "runLabel": "Phase 5A",
      "settlementTimeoutSeconds": 120,
      "agent": { "model": "openai/gpt-5.6-luna" }
    },
    "problemDecomposer": {
      "thresholdBytes": 120000,
      "maxImplementors": 3,
      "maxActMemoryDumpBytes": 80000,
      "settlementTimeoutSeconds": 120,
      "agent": { "model": "inception/mercury-2.5" }
    },
    "implementor": {
      "settlementTimeoutSeconds": 120,
      "agent": { "model": "openai/gpt-5.6-terra" }
    }
  }
}
```

The authoritative closed Draft 2020-12 schema is
`automation/schemas/orchestrator-config.schema.json`.

Every direct role accepts `settlementTimeoutSeconds`, the maximum time for that
role to settle before the pipeline reports a direct-role wait timeout. It is a
positive integer with a default of 120 seconds. The maintained pipeline
configurations declare `120` explicitly for planner, problem decomposer, and
implementor roles.

### Common agent policy and stage overrides

`pipeline.agent` is required and applies to planner, problem decomposer, and
every implementor package. It accepts `provider`, `model`, `thinking`, and a
non-empty `skills` list. The host resolves each skill under the repository,
reads its exact content, and injects it into the role prompt. Every resolved
role always receives `.cline/skills/process/SKILL.md`, even if it is omitted
from configuration.

Each stage can declare `agent` with the same fields. Stage `provider`,
`model`, and `thinking` override their base values. A present stage
`agent.skills` list **replaces** the base skill list (with the process skill
still prepended and paths deduplicated). This lets an individual stage narrow
its instruction set without weakening the mandatory process policy. Skill
descriptors (path, UTF-8 byte count, SHA-256) are recorded in artifacts, but
raw skill content is not duplicated there.

### Planner

The planner selects an unchecked step, receives the common host-loaded skills,
runs the existing plan prompt followed
by its same-session memory-dump follow-up, and stops. It never starts an ACT
session. Its `planner-memory-dump` manifest records the selected step, plan and
dump paths, exact UTF-8 byte counts, and SHA-256 digests.

### Problem decomposer

The decomposer first validates and re-reads the planner manifest. If the dump
is **at or below** `thresholdBytes` and `maxActMemoryDumpBytes`, it
deterministically creates one final ACT package without a model call. If the
dump exceeds either bound, it invokes the
configured read-only decomposer with tools, subagent spawning, and agent teams
disabled. It receives host-loaded skills in its prompt; it does not call a
skills tool. The decomposer must return semantic packages, not arbitrary text
slices.

Each package has a safe stable ID, contiguous sequence, non-empty objective,
bounded durable ACT handoff, earlier-only dependencies, and `finalizesStep`.
Exactly one package must finalize the step and it must be last. Missing,
tampered, out-of-root, oversized, cyclic, forward-dependent, or otherwise
malformed handoffs fail closed before an implementor starts.

At every receiver boundary, the pipeline additionally binds a structurally
valid handoff to the active `runId`, exact selected step, and—where
applicable—allocated package. An allocation must cite the exact verified
planner memory-dump descriptor. This rejects substituted artifacts from a
different run, step, package, or planner source before a downstream role can
act on them.

### Implementors and closure

The pipeline runs package implementors in sequence after their dependencies
finish. An intermediate implementor is explicitly forbidden from checking the
ledger row, emitting `STEP_RESULT: <step> closed`, or making the final commit.
Only the final package receives the authority to run closing evidence, update
the dossier/ledger, make the scoped commit, and emit the final trailer.

The pipeline accepts step closure only when the final package returns a
`closed` trailer **and** the matching ledger row changed from unchecked to
checked during the pipeline. A model response alone is never proof of code
correctness or completed work.

## Migration from `step_iterator.js`

`automation/step_iterator.js` is retired and prints this migration target:

```bash
node automation/orchestrator.js --config <pipeline-config.json>
```

Use the maintained `automation/phase4_orchestrator_config.json`,
`automation/phase5a_orchestrator_config.json`, or
`automation/phase5b_orchestrator_config.json` as an appropriate starting
configuration. Each declares its shared process/domain skills at
`pipeline.agent.skills` and its role-specific model selection at nested stage
`agent.model` fields. The old `step_iterator` top-level orchestrator
configuration is recognized only so `orchestrator.js` can reject it with an
explicit migration error; it never starts a child process.

## Extending direct roles

1. Add a direct `AgenticTaskAdapter` subclass with `run`, cancellation, input,
   and output validation behavior. Every direct adapter must call
   `reportBoundary(context, event)` immediately before and after every material
   lifecycle boundary it owns: SDK load/creation, subscription, model turn,
   durable handoff/result write, and cleanup as applicable. The
   `InProcessTaskSupervisor` reports the input-validation boundary and converts
   an uncaught role error into a failed current boundary.
2. Register it in `automation/orchestrator.js`.
3. Extend the closed schema, including descriptions, examples for non-obvious
   fields, negative examples, and executable test fixtures.
4. Add its handoff artifacts to `handoff_artifacts.js` when it participates in
   a pipeline boundary; later roles must validate them before use.
5. Wire the role deliberately into `SequentialPipelineRunner`; do not add
   concurrent shared-checkout execution without worktree/branch ownership,
   merge policy, test-resource isolation, and review/gate design.

### Direct-role lifecycle telemetry

The direct pipeline owns one run-scoped status projection at:

```text
automation/.orchestrator-logs/<run-id>-pipeline/orchestrator-status.json
```

It is atomically updated for pipeline initialization, role dispatch, each
adapter-reported boundary, and terminal state. It includes `activeRole`,
`activeBoundary`, `activeBoundaryState`, and `lastPassedBoundary`; a failed
boundary also appears in `roleTelemetry`. Failed direct-role turns additionally
carry safe, allowlisted `error.details` when available: `finishReason`, session
identity, provider/model, timeout or exit context, and repository-relative
pointers to plan/ACT/event artifacts. Raw prompts, API keys, stacks, and provider
payloads are never persisted in the summary. This is liveness/progress evidence,
not proof that validation passed or a step closed.

### Per-role event transcripts

Each direct role also writes a filtered, secret-redacted SDK event transcript under
the current run's pipeline log directory:

```text
automation/.pipeline-logs/<run-id>/
  planner/<step-id>.events.jsonl
  problem-decomposer/<step-id>/events.jsonl
  implementor/<step-id>/<package-id>/events.jsonl
```

Every transcript has a sibling `*.meta.json` file containing the run ID, role,
step/package identity, session IDs, event counts, usage totals, timestamps, and
the logging status (`complete`, `partial`, `deterministic-bypass`, or another
explicit terminal state). Handoff manifests include hashed descriptors for the
transcript and metadata files so later roles can verify that the referenced log
was not replaced.

The JSONL envelope remains compatible with the retired `step_iterator.js`
recorder: each line has `ts` and `event`. Redundant `chunk` events and per-token
`content_start`/`content_update` deltas are omitted; complete content blocks,
tool lifecycle events, usage, errors, and session lifecycle events remain. Tool
inputs/outputs and text are redacted before persistence. A deterministic
problem-decomposer bypass writes an explicit empty transcript and metadata rather
than making the absence ambiguous. Event logging is finalized on success, blocked
results, SDK errors, and cleanup paths.

Adapter authors must report only stable lower-case boundary names using letters,
digits, hyphens, or underscores, and non-sensitive identifiers (for example,
`planner-sdk-create` or `problem_decomposer-manifest-write`). On failure the projection records an allowlisted
error category, error type, and up to three sanitized local source locations.
It records a short error message only when deterministic screening finds no
credential-like, environment, connection-string, encoded, or high-entropy
token content; otherwise it records `messageWithheld: true`. Never add raw
error stacks, prompt/model text, tool results, provider settings, API keys, or
environment values to these events. A focused injected test is required for
each new adapter boundary and failure path.