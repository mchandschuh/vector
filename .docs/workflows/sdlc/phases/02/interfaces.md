# Phase 2 Interfaces and Ownership

## Ownership rule
Core contracts are domain-neutral protocols. Concrete SDLC commands, Git adapters, schemas, outcome interpretation, and policy decisions live in `modules/sdlc/`. A synthetic non-SDLC module must be able to use assertion and atomic-plan mechanics without importing SDLC code.

## Generic core contracts
`src/core/assertions/` may introduce:

```ts
interface QualifiedRecordVersionRef { namespace: string; logicalId: string; recordId: string }
interface AssertionInput {
  predicate: string; category: 'logical'|'evidentiary';
  source: QualifiedRecordVersionRef; target: QualifiedRecordVersionRef;
  definitionLogicalId: string; reason?: string; confidence?: number;
  evidenceRefs?: readonly QualifiedRecordVersionRef[]; snapshotRef?: QualifiedRecordVersionRef;
  actor: { kind: string; id: string }; metadata?: Readonly<Record<string, unknown>>;
}
interface RelationshipAssertionService {
  create(input: AssertionInput, options?: { dryRun?: boolean }): Promise<AssertionMutationResult>;
  get(id: string): Promise<RelationshipAssertionDto>;
  list(query: AssertionQuery): Promise<readonly RelationshipAssertionDto[]>;
}
```

The Phase 2 public assertion state is append-only `active`. Correction/closure/supersession lifecycle remains Phase 3; Phase 2 may append a separate `invalidatedBy` or `contradicts` assertion but never mutate prior recorded observation.

## Atomic declarative mutation plans
Convenience commands often create a snapshot, run, result, evidence, and several assertions together. Modules must not own transactions. Core therefore exposes a generic plan façade:

```ts
interface MutationPlan {
  operations: readonly (
    | { op:'create-record'; ref:string; input:GenericRecordInput }
    | { op:'create-relationship'; ref:string; input:GovernedRelationshipInput }
    | { op:'create-assertion'; ref:string; input:AssertionInputWithPlanRefs }
  )[];
}
interface MutationPlanService {
  validate(plan: MutationPlan): Promise<MutationPlanPreview>;
  execute(plan: MutationPlan): Promise<MutationPlanReceipt>;
}
```

Plan references are local deterministic aliases, resolved inside one core-owned unit of work. Validation, generated IDs, durable writes, and receipts are generic. The SDLC module constructs plans; it cannot call `*InTransaction` methods.

## Snapshot capture boundary
Core may define generic digest/locator DTOs and accept already-captured immutable payloads. The SDLC module owns a `SnapshotCaptureProvider` implementation because Git/worktree semantics are domain integration behavior:

```ts
interface SdlcSnapshotCaptureProvider {
  inspect(request:SdlcSnapshotCaptureRequest): Promise<SdlcSnapshotCandidate>;
  verify(candidate:SdlcSnapshotCandidate): Promise<SdlcSnapshotVerification>;
}
```

`SdlcSnapshotCaptureProvider` is a module-private collaborator, implemented beneath
`modules/sdlc/src/` and imported by the SDLC module entrypoint while it constructs its
own snapshot command closures. It is **not** a `VdbCommandContext` field, a
`VdbDomainModule` contribution, or a separately imported core plugin. Phase 1's
`TrustedModuleRuntimeLoader` verifies and imports exactly the one trusted module
entrypoint; that entrypoint is responsible for importing its colocated provider code.
The core loader therefore remains unaware of Git/worktree behavior while the existing
trusted module-tree integrity check covers the provider source. Tests inject the
provider through module-internal command/service factories rather than exposing a
transaction or repository to the module.

Inspection is read-only and occurs before the database transaction. Plan execution persists the validated candidate atomically with dependent run/review records. External process execution is explicit, bounded, argv-based (no shell interpolation), and returns redacted diagnostics.

## Evidence applicability protocol
Core owns only a generic request/result seam; the loaded definition owner supplies policy:

```ts
interface EvidenceApplicabilityRequest {
  assertion: AssertionInput;
  evidence: readonly RecordVersionView[];
  snapshot?: RecordVersionView;
  currentSubjects: readonly RecordVersionView[];
}
interface EvidenceApplicabilityDecision {
  state:'eligible'|'associated'|'stale'|'inapplicable'|'unverifiable';
  reasons: readonly { code:string; message:string; refs:readonly string[] }[];
  evaluatedBy:{ moduleId:string; moduleVersion:string; policyId:string };
}
```

Core validates identities, existence, ownership, immutable provenance, and atomicity. SDLC policy interprets runs, outcomes, tests, reviews, snapshots, and requirement kinds.

## Phase 1 reconciliation ledger

| Proposed Phase 2 seam | Actual Phase 1 contract | Phase 2-compatible implementation rule |
| --- | --- | --- |
| Core atomic plan | `StorageUnitOfWork` and `StorageProvider.withTransaction` are internal core composition; `RelationshipMutationCoordinator` already owns its transaction and private `*InTransaction` helpers. | `MutationPlanService` is another public core façade using the same internal unit-of-work pattern. Only core calls transaction helpers; modules submit declarative DTOs. |
| Module loading | `startCliRuntime` composes `TrustedModuleRuntimeLoader`, verified source import, command registry, and `InMemoryModuleRegistry`; `NodeModuleLoader` accepts exactly one `vdbDomainModule` export. | Keep the manifest shape as the single trusted entrypoint. A module-private capture provider is imported from that module tree, not registered or loaded independently. |
| Command context | `ContextFactory` owns generic service wiring and `VdbCommandContext` exposes only shared platform capabilities. | Add only generic `assertions` and `mutationPlans` façades to context. SDLC capture/applicability collaborators stay inside module command closures. |
| Relationship semantics | Phase 1 direct writes use `RelationshipMutationCoordinator`; `VdbDomainModule.relationshipDefinitions` contributes governed policies. | Preserve direct structural relationships. Introduce a separate append-only assertion repository/service; do not reinterpret or mutate Phase 1 direct rows. |
| Record/version references | Phase 1 relationship receipts already resolve logical ID, record ID, and version inside the transaction. | Assertion DTOs use namespace-qualified `{ logicalId, recordId }` exact refs; no proposed `current` or branch alias is persisted as proof scope. |
| Module tests | Phase 1 discovers colocated `modules/**/tests/**/*.test.ts` and root operator audits execute checked-in scripts. | Put SDLC provider/applicability tests under `modules/sdlc/tests/`; root audits invoke the real CLI only after the command is contributed by the trusted entrypoint. |

This ledger is normative over earlier illustrative snippets. A future Phase 2 change
must update the actual public contracts only where this table says a generic extension
is required, and it must not copy an example interface into production unchanged.

## Read/query contracts
Generic assertion queries support namespace, predicate, source/target logical/version IDs, evidence ref, snapshot ref, and deterministic pagination. SDLC trace/evidence commands compose these reads and add domain groupings; they do not create a second query store.

## Context additions
`VdbCommandContext` may expose `assertions` and `mutationPlans`. Git capture and SDLC workflow services are module-internal collaborators captured by command closures, not context fields named after SDLC.

## Error surface
Stable generic codes include `ASSERTION_CONTRACT_INVALID`, `ASSERTION_NOT_FOUND`, `MUTATION_PLAN_INVALID`, `MUTATION_PLAN_CONFLICT`, and `EVIDENCE_APPLICABILITY_REJECTED`. Module-specific details use stable reason codes such as `SNAPSHOT_DIGEST_MISMATCH`, `DIRTY_SNAPSHOT_NOT_COMMIT_PROOF`, and `REVIEW_HEAD_CHANGED` without teaching core their meaning.
