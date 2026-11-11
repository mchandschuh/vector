# Phase 06 Closed First-Slice Contracts (P6-02)

**Status:** Contract-only. No Phase 06 provider, command, migration, queue, lease,
runner, or ingestion coordinator is registered or runtime available.

## Reconciled ownership and availability

| Concern | Owner | Current seam | Availability rule |
| --- | --- | --- | --- |
| Target/provider protocol, operational state, queue, attempts, leases, context lifecycle | generic Workflow core | proposed addition to `src/core/`; DDL only through `migrationInventory.ts` | unavailable until core contracts, migration, service wiring, and tests exist |
| Planned-commit, semantic readiness/completion, policy/package selection | `modules/sdlc/` | `VdbDomainModule`, schemas, read-only Workflow readiness provider | P6-03/P6-04 make exact planned-commit registration and programmatic exact-readiness evaluation available through installed `phase-6-enabled` definitions/providers; durable projection/queue, runner, and Phase 02 bridge remain unavailable until their owning rows prove them |
| Workspace/tools, Git/build/test observation | external runner | transport-neutral CLI/library protocol | unavailable until a registered runner adapter and strict real-Git fixture exist |
| Snapshot/run/result durable observations | Phase 02 | existing SDLC ingestion via public façades | available only for existing Phase 02 operations; automatic Workflow bridge is unavailable |

A missing/incompatible provider, definition, command, migration, runner profile, or
fixture fails closed with `WORKFLOW_CAPABILITY_UNAVAILABLE`; no generic write,
in-memory fallback, synthetic receipt, or agent claim substitutes for it.

## Closed common values

```ts
type ExactRef = { readonly namespace: string; readonly logicalId: string; readonly recordId: string; readonly version: number };
type Digest = `sha256:${string}`;
type WorkflowCapability = 'target-provider'|'readiness'|'queue'|'lease'|'context-bundle'|'runner-result';
type WorkflowErrorCode =
  | 'WORKFLOW_CAPABILITY_UNAVAILABLE' | 'WORKFLOW_CONTRACT_INVALID'
  | 'WORKFLOW_TARGET_STALE' | 'WORKFLOW_NOT_DISPATCHABLE'
  | 'WORKFLOW_CLAIM_CONFLICT' | 'WORKFLOW_LEASE_INVALID'
  | 'WORKFLOW_RECEIPT_INCOMPLETE' | 'WORKFLOW_EXTERNAL_EFFECT_UNRECORDED';
type WorkflowReceipt = { readonly receiptId: string; readonly sourceIdempotencyKey: string; readonly inputDigest: Digest; readonly status: 'created'|'unchanged'|'rejected'; readonly exactRefs: readonly ExactRef[]; readonly error?: { readonly code: WorkflowErrorCode; readonly reasonCode: string; readonly recovery: string } };
```

`ExactRef` is the Phase 02 `QualifiedRecordVersionRef` identity: `version` is
immutable and a current-pointer, branch alias, or bare logical ID is never exact
evidence or Workflow target identity. All exact references and receipts are deterministic. A repeated identical source key
and digest returns `unchanged`; a changed digest is a non-mutating conflict. Existing
`MUTATION_PLAN_*`, `MODULE_UNAVAILABLE`, and Phase 02 result errors remain their own
public error families.

## Provider and readiness contracts

```ts
interface WorkflowTarget { readonly providerId: string; readonly target: ExactRef; readonly versionDigest: Digest; readonly repositoryScope: { readonly repository: ExactRef; readonly branch: string }; }
interface WorkflowTargetProvider {
  readonly providerId: string; readonly version: string;
  resolveTarget(ref: ExactRef): Promise<WorkflowTarget>;
}
type ReadinessOutcome = 'auto-dispatch'|'needs-human-question'|'needs-human-approval'|'needs-more-design'|'needs-smaller-planned-commit'|'blocked'|'stale'|'unverifiable';
interface WorkflowReadinessProvider { readonly providerId: string; readonly version: string; evaluateReadiness(target: WorkflowTarget, records: ExactRecordReader): Promise<ReadinessDecision>; findDirtyTargets(notification: DirtyTargetNotification): Promise<readonly ExactRef[]>; }
interface ReadinessDecision { readonly outcome: ReadinessOutcome; readonly target: WorkflowTarget; readonly policy: { readonly id: string; readonly version: string }; readonly evaluator: { readonly id: string; readonly version: string }; readonly inputDigest: Digest; readonly reasons: readonly { readonly code: string; readonly refs: readonly ExactRef[] }[]; readonly inference?: readonly { readonly producer: string; readonly profileVersion: string; readonly inputDigest: Digest; readonly uncertainty: string; readonly disposition: string }[]; readonly schedulingHint?: { readonly priority: number; readonly tieBreaker: string }; }
```

SDLC owns semantic evaluation and inference attribution. P6-04 makes this narrow
programmatic exact-readiness seam available through a checked-in provider and a
core-resolved read-only exact-record view; it has no CLI and no durable projection. Workflow
consumes the exact decision and never reinterprets it. Deterministic hard blocks precede inference
and scheduling; inference cannot supply approval or override a block.

## Queue, claim, and context contracts

```ts
interface QueueEntry { readonly target: WorkflowTarget; readonly readinessDigest: Digest; readonly orderKey: readonly [number, string]; }
interface LeaseCapability { readonly attemptId: string; readonly leaseId: string; readonly claimToken: string; readonly workerInstance: string; readonly expiresAt: string; }
interface ClaimRequest { readonly workerInstance: string; readonly sourceIdempotencyKey: string; }
interface ClaimReceipt extends WorkflowReceipt { readonly status: 'created'|'unchanged'|'rejected'; readonly capability?: LeaseCapability; readonly queueEntry?: QueueEntry; }
interface ContextBundle { readonly attemptId: string; readonly target: ExactRef; readonly inputDigest: Digest; readonly compiler: { readonly id: string; readonly version: string }; readonly selectionWatermark: string; readonly renderedDigest: Digest; readonly omitted: readonly { readonly ref: string; readonly reason: string }[]; readonly redactions: readonly { readonly rule: string; readonly reason: string }[]; }
```

Queue/lease state is durable generic operational state, not Phase 02 evidence. Context
compilation is deterministic; finalized SDLC package content may include attributed
inference but the compiler neither calls a model nor re-synthesizes it.

## Runner observation and candidate-completion contracts

```ts
interface RunnerCheckpoint { readonly capability: LeaseCapability; readonly candidate: { readonly sequence: number; readonly oid: string; readonly baseOid: string }; readonly observed: { readonly preSnapshot: ExactRef; readonly postSnapshot: ExactRef; readonly commandOutcomes: readonly { readonly commandDigest: Digest; readonly startedAt: string; readonly endedAt: string; readonly exitCode?: number; readonly timedOut: boolean; readonly outputDigest?: Digest }[] }; readonly phase02Receipts: readonly ExactRef[]; readonly externalEffect: 'not-started'|'captured'|'executed-not-recorded'; }
interface CandidateCompletionRequest { readonly checkpoint: RunnerCheckpoint; readonly sourceIdempotencyKey: string; }
```

Only the runner submits this protocol using its lease capability. Agent-reported fields
are separate, untrusted observations. Candidate completion requires all policy-required
Phase 02 receipts; `executed-not-recorded` retries only capture/ingestion reconciliation.

## Current-source reconciliation

- `src/core/modules/domainModule.ts`: modules contribute schemas, commands,
  validators, audit and applicability providers; P6 target providers require a future
  generic contribution, not an SDLC core branch.
- `src/core/mutations/contracts.ts`: SDLC uses declarative `MutationPlan` DTOs;
  `StorageProviderTx` and operation executors are core-internal.
- `src/core/cli/runtimeStartup.ts`: verified active modules are initialized before
  command registration; unavailable capabilities cannot be routed.
- `src/core/storage/postgres/migrationInventory.ts`: only numbered core migrations
  create generic Workflow operational persistence.
- Phase 02 `sdlc snapshot`/`run ingest` contracts own durable captured facts; the
  Phase 06 bridge may invoke them later but cannot make agent claims evidence.