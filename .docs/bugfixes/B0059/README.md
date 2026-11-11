# B0059 — Support configured and all-namespace AgentWork processing
## STATUS: DESIGNED

## Objective

Make AgentWork readiness/discovery and worker pulling explicitly support either one configured
namespace or all namespaces, with durable per-namespace activation/cursor state and safe
bootstrap behavior.

The completed bugfix will support these explicit modes:

```text
configured namespace:
  process/pull only namespace N

all namespaces:
  enumerate namespaces and process/pull every eligible namespace
```

Existing exact target identity, leases, queue ordering, idempotency, and multiple-worker
concurrency remain authoritative. All-namespace mode must not mean one global serialized agent;
different exact targets may be leased and processed concurrently.

This is a generic prerequisite. It does not implement habits scoring or select a habits
definition by module ID.

## Task-record policy

This bugfix does **not** require a `.docs/current-task/*` dossier. Implementing agents must
not create, refresh, or modify `/home/michael/src/personal/vector/.docs/current-task/todo.md`,
`notes.md`, or `review.md` for B0059. The B0059 README, selected step file, step completion
record, and cline-iterate run artifacts are the authoritative records for this bugfix. Any
pre-existing `.docs/current-task/*` files are unrelated repository state and must be preserved
without modification.

## Defect

The current AgentWork readiness cycle is effectively single-namespace:

- `AgentWorkReadinessCycle` accepts one optional `namespace` and defaults to
  `VDB_AGENT_WORK_NAMESPACE` or `default`.
- The server constructs one cycle without a namespace-scope policy.
- Every definition activation/cursor is processed only for that namespace.
- Activation defaults to `from-current-head`, which is unsafe for a definition that must
  discover existing records across namespaces.
- Worker claim requests do not carry an explicit namespace selector; queue claims are global
  from the worker's perspective.
- There is no durable declaration distinguishing configured namespace scope from an explicit
  all-namespace scope.

This causes existing records in other namespaces to be skipped, makes historical backfill
ambiguous, and prevents operators from proving which namespace boundary a worker was authorized
to pull.

## Scope

B0059 will:

- define a generic namespace-scope policy with `configured` and `all` modes;
- enumerate namespaces through a core-owned service/repository;
- activate and process each eligible definition per namespace with independent activation
  generation and cursor state;
- support explicit bootstrap policies, including `from-current-head` and bounded
  `from-sequence` for historical processing;
- expose the namespace scope in trusted AgentWork YAML/configuration and runtime selection;
- add worker claim filtering and registration/provenance so a configured-scope worker cannot
  silently broaden to all namespaces;
- preserve all-namespace concurrency through independent queue leases and `SKIP LOCKED`;
- define behavior for namespace creation, deletion, disabled/unavailable definitions,
  mid-cycle failures, and empty namespaces; and
- prove configured and all modes with fresh multi-namespace tests and recovery evidence.

## Namespace policy

The normalized generic policy should be equivalent to:

```yaml
namespaceScope:
  mode: configured # configured | all
  namespace: default # required for configured; omitted for all
bootstrap:
  mode: from-current-head # from-current-head | from-sequence
  sequence: 0 # required for from-sequence; bounded non-negative integer
```

Rules:

- `configured` requires one validated namespace selected by explicit runtime/configuration
  policy; it must not silently fall back to `default` when the operator requested all.
- `all` enumerates current namespaces deterministically and processes each independently.
- `from-current-head` is appropriate for definitions that only process future changes.
- `from-sequence` is explicit historical/backfill behavior and starts at the exact declared
  sequence for each namespace. A definition that wants all existing records normally uses
  sequence zero, subject to bounded batches and retention/compaction checks.
- Namespace enumeration and activation are core mechanics; module semantics remain in the
  target/readiness providers.
- New namespaces after activation are included by the next all-scope cycle under an explicit
  bootstrap policy. They must not inherit another namespace's cursor.
- Namespace deletion/force purge must stop or clean namespace-scoped activation, cursor,
  queue, attempt, and receipt state according to existing retention/disable policy.

## Worker pull policy

Worker registration/claim must carry a normalized scope identity:

```text
scope mode: configured | all
configured namespace: exact namespace when mode=configured
scope digest: digest of the normalized scope and registration generation
```

The server validates the worker's claim scope against its registration and filters queue
selection when configured. All mode omits the namespace predicate but remains lease-fenced.
Workers cannot widen a configured registration by changing a claim request.

This policy does not serialize all-namespace work. Two workers may claim different exact targets
at the same time; the existing target/queue/lease uniqueness and token fencing remain the
authority for duplicate prevention.

## Explicit non-goals

- No habits AgentWork definition or habit-score materialization.
- No global concurrency lane or one-at-a-time execution policy.
- No module-ID branch in core.
- No silent scan-current behavior that can race the graph journal.
- No cross-namespace target or relationship authorization; existing relationship policies remain
  authoritative.
- No change to record journal event semantics.
- No replacement of B0058's common trigger/readiness/YAML contracts.

## Dependencies and sequencing

- Existing activation/cursor repositories under `src/core/agentWork/activation.ts`.
- `AgentWorkReadinessCycle` and supervisor under `src/server/`.
- Namespace service/storage under `src/core/namespaces/` and PostgreSQL namespace table.
- Workflow claim/control repositories and worker protocol under `src/core/workflow/`,
  `src/server/workerControlProtocol.ts`, and `src/runner/`.
- B0058 provides the normalized YAML namespace/bootstrap policy fields.
- B0056 generic contract migration must be reconciled before changing shared target/claim DTOs.
- B0057 is independent but worker request composition must preserve the namespace scope digest.
- Habits AgentWork remains deferred until B0059 and its gate are proven.

## Ordered implementation steps

1. `B0059-01-namespace-scope-and-bootstrap-contract.md` — scope DTO, validation, config
   selection, and activation/bootstrap contract.
2. `B0059-02-all-namespace-readiness-cycle.md` — enumeration, per-namespace activation/cursors,
   bounded failure isolation, and supervisor behavior.
3. `B0059-03-worker-claim-scope.md` — configured/all worker registration and queue-claim filtering.
4. `B0059-04-multinamespace-recovery-gate.md` — fresh PostgreSQL, concurrency, restart, purge,
   and teardown evidence.

## Completion gate

B0059 is complete only when configured and all namespace modes are explicit, independently
cursor/activation-bound, historically bootstrappable, claim-scope fenced, concurrently safe,
restart/recovery tested, and fully evidenced. No habits scoring implementation may be claimed.

## Current status

B0059 is designed only. No namespace runtime change or all-namespace evidence is claimed.
