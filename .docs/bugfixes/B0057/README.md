# B0057 — Use `ILlmProvider` for Vector AgentWork execution
## STATUS: IN_PROGRESS

## Objective

Replace the current AgentWorker model-execution seam, which is coupled to the Cline SDK
and an environment-only runtime fallback, with a Vector-owned adapter over the provider-
agnostic `ILlmProvider` contract from `/home/michael/src/github/llm/`.

The completed bugfix will let a trusted AgentWork definition provide a bounded task,
system prompt, task schema, output schema, and reviewed reference-file descriptors to one
model completion. The worker will validate the normalized structured result before trusted
AgentWork validation/materialization and will preserve existing lease, heartbeat, retry,
failure, and module-release fencing.

This is a generic execution prerequisite. It does not implement habits scoring, a habits
module AgentWork definition, or any domain-specific output materializer.

## Task-record policy

This bugfix does **not** require a `.docs/current-task/*` dossier. Implementing agents must
not create, refresh, or modify `/home/michael/src/personal/vector/.docs/current-task/todo.md`,
`notes.md`, or `review.md` for B0057. The B0057 README, selected step file, step completion
record, and cline-iterate run artifacts are the authoritative records for this bugfix. Any
pre-existing `.docs/current-task/*` files are unrelated repository state and must be preserved
without modification.

## Defect

The current worker path is:

```text
vector-agent-worker
  → WorkerControlClient
  → VectorWorkerControlProtocol
  → ClineAdapter
  → @cline/sdk / ClineCore
```

The current implementation has these gaps:

- `/home/michael/src/personal/vector/src/runner/AgentWorkerRuntimeFactory.ts` selects a
  provider/model/system prompt from environment variables and constructs a Cline SDK
  session.
- `/home/michael/src/personal/vector/src/runner/ClineAdapter.ts` receives a rendered prompt
  and tool manifest, but there is no generic `ILlmProvider` request boundary.
- `taskSchema`, `outputSchema`, and ordered `files` from the provider-agnostic LLM package
  are not carried through the AgentWorker manifest/runtime path.
- AgentWork's descriptor result schema is not yet connected to an actual provider response
  validator at the worker boundary.
- The Vector package does not declare a portable dependency/build boundary for the checked-
  out `/home/michael/src/github/llm/` package.

These gaps prevent a domain module from safely asking for one bounded structured completion
with the exact schema and scoring/reference document it requires.

## Scope

B0057 will:

- define a provider-neutral AgentWorker completion request/response adapter around
  `ILlmProvider`;
- make exact profile model selection and system instructions flow into the request;
- carry bounded task data, task schema, output schema, and reviewed file references;
- bind every request to the exact attempt, target, context digest, definition identity,
  profile identity, and module release;
- validate the provider response envelope and structured output before AgentWork validation;
- preserve sanitized diagnostics, lease heartbeats, timeout budgets, and terminal attempt
  disposition;
- define a portable dependency and container-build strategy for the `llm` package;
- retain an explicitly declared compatibility path for existing tool-oriented Cline roles
  until their migration is proven; and
- add provider-injected tests plus fresh worker/recovery evidence.

## Explicit non-goals

- No habits AgentWork definition, target provider, readiness provider, score schema change,
  command-file materializer, or `habit-score` persistence.
- No change to the `ILlmProvider` package contract in `/home/michael/src/github/llm/`.
- No provider-specific branch in generic Workflow or AgentWork core.
- No raw credentials, raw provider responses, private prompts, or full transcripts in
  durable Vector state, logs, manifests, or test fixtures.
- No arbitrary model-selected file paths; file references must be trusted, bounded, and
  resolved through the verified module/source boundary.
- No claim that unit/provider-injected tests prove live provider, restart, or operator
  behavior.
- No removal of Cline execution until an explicit compatibility/migration decision and
  regression evidence are complete.

## Dependencies and sequencing

- Vector repository: `/home/michael/src/personal/vector`.
- LLM package source: `/home/michael/src/github/llm/`.
- LLM public contract: `/home/michael/src/github/llm/src/types.ts` and its request/response
  schemas under `/home/michael/src/github/llm/schemas/`.
- Vector worker boundary: `src/runner/`, `src/server/workerControlProtocol.ts`, and
  `src/core/workflow/WorkflowAttemptManifestService.ts`.
- AgentWork descriptor/admission boundary: `src/core/agentWork/`.
- B0056 generic Workflow/AgentWork migration is an upstream prerequisite where its contract
  changes overlap this work. Do not silently fork or undo B0056's accepted generic scope.
- B0053 worker/lease runtime is the existing operational dependency. B0053's open evidence
  gates remain visible and must not be represented as closed by this design record.
- The current B0056 task dossier is blocked by its strict aggregate residual owners. This
  preparation record does not change that status or authorize starting later B0056 steps.

## Design decisions

### Provider boundary

Add one generic Vector adapter that depends on `ILlmProvider` for high-level completion.
The adapter must accept an injected `ILlmProvider` in unit tests. The network provider is
selected by the profile/model configuration and runtime deployment, not by domain code.

The adapter must convert the provider response into the existing AgentWork final-output
normalization path or a compatible generic result envelope. `status !== 'success'`, missing
structured output, schema mismatch, invalid JSON, and provider retry exhaustion are terminal
or retryable according to the existing attempt policy; they must never be treated as a
successful AgentWork result.

### Request contents

The normalized request must contain:

- exact definition ID/version and descriptor digest;
- exact module release identity and source integrity;
- exact target reference and target version digest;
- exact workflow context/input digest and selected input references;
- profile ID/declaration version and selected model;
- the bounded task document;
- `taskSchema` when the definition declares one;
- `outputSchema` for the definition's structured result; and
- ordered trusted `files` references whose contents are resolved within an approved root.

Only safe digests and bounded receipts are persisted. The actual prompt/task/file content is
transient unless a separately reviewed artifact policy says otherwise.

### Definition metadata versus executable code

The serializable AgentWork descriptor may carry schema identities, file-reference metadata,
and bounded execution parameters. Executable task/context/prompt/validation/materialization
handlers remain trusted module components identified by stable component IDs and exact module
release. YAML selection work belongs to B0058; B0057 must expose the generic request seam
without adding a second domain-specific execution engine.

### Compatibility

The implementation must make the execution mode explicit. Existing Cline/tool roles may
remain on the current path while structured completion roles use `ILlmProvider`, but the
selection and lifecycle must be generic. Do not silently route one role through both paths
or claim that changing the default provider preserves all tool semantics without tests.

## Ordered implementation steps

The independently deliverable implementation steps are the files under `steps/`:

1. `B0057-01-provider-boundary-and-dependency.md` — dependency, injected provider adapter,
   request/response DTOs, and compatibility mode.
2. `B0057-02-agentwork-request-composition.md` — carry schemas, prompt/system prompt, and
   trusted file references from exact AgentWork definitions into the provider request.
3. `B0057-03-worker-result-and-lease-lifecycle.md` — normalize/validate structured output,
   preserve heartbeats/timeouts, and connect successful/failing completion to attempt state.
4. `B0057-04-integration-and-recovery-gate.md` — fresh worker/provider-injected, provider-
   backed where authorized, lease-expiry, restart, redaction, and teardown evidence.

Each step is implemented and committed separately through file-mode `cline-iterate`. A step
must not implement a later step or habits behavior.

## Required evidence

- Static: exact LLM package/API review, dependency/build/container review, and manifest
  provenance review.
- Unit: injected `ILlmProvider` success, provider error, invalid output, schema mismatch,
  file-boundary rejection, redaction, timeout, and compatibility-path tests.
- Integration: worker control claim → context → provider adapter → normalized output →
  complete/fail, with PostgreSQL leases and idempotent retry.
- Operational/provider: only when explicitly authorized, use a fresh disposable database and
  bounded live-provider request; record provider/model/attempt receipts without credentials or
  raw prompts.
- Recovery: expired lease/replacement worker, stale token rejection, duplicate completion,
  and teardown/absence.

## Completion gate

B0057 is complete only when the generic AgentWorker path can use `ILlmProvider` with exact
schema/file/prompt provenance, existing Cline compatibility is explicit and regression-tested,
structured output cannot bypass trusted validation/materialization, lease recovery remains
safe, the dependency is portable in the built worker image, and all required evidence is
recorded. No habits scoring completion may be claimed by B0057.

## Current status

B0057 is in progress. B0057-01 has a committed provider adapter, portable dependency, closed
response validation, and explicit runtime-factory compatibility-mode selection. B0057-02 is proven
through `B0057-C03: Compose bounded AgentWork requests for ILlmProvider`. B0057-03 is proven
through `B0057-C04: Fence ILlmProvider results through AgentWork execution` and owns the
lifecycle/materialization integration; B0057-04 is blocked on the unresolved B0056 prerequisite
boundary and owns fresh worker, recovery, redaction, and teardown evidence. No live provider
execution or completed domain-specific AgentWork materialization is claimed.
