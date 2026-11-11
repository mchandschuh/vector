# Phase 03 Interfaces and Ownership

## Ownership rule

`src/core/` owns generic temporal semantics. A module registers relationship
definitions containing data only; core validates and executes that data for every
module. Domain validators remain read-only observers of the candidate transition and
can reject it, but cannot mutate the plan or acquire a transaction.

Modules supply **declarative predicate policy only** and cannot execute or bypass core
lifecycle behavior. The core accepts no module-defined carry executor, expression,
repository, transaction, or temporal persistence callback.

## Generic core contracts

The following are proposed domain-neutral contracts. Names are illustrative; the
implemented surface must reconcile with `RecordService`, `RelationshipAssertionService`,
`RelationshipMutationCoordinator`, `MutationPlanService`, and existing public context
façades rather than copying these snippets blindly.

```ts
type CarryPolicy =
  | 'always'
  | 'untilInvalidated'
  | 'revalidate'
  | 'recompute'
  | 'never';

type TemporalState =
  | 'active'
  | 'pending-revalidation'
  | 'superseded'
  | 'closed'
  | 'invalidated'
  | 'disputed';

type SupportStatus =
  | 'direct'
  | 'inherited-verified'
  | 'inherited-unverified'
  | 'computed'
  | 'externally-observed'
  | 'unsubstantiated';

interface TemporalInterval {
  readonly from: string;
  /** Open-ended only when the segment is current on this axis. */
  readonly to?: string;
}

interface UnknownValidTime {
  readonly kind: 'unknown';
  readonly reason: string;
  readonly provenance: string;
}

/** Immutable identity and provenance; mutable temporal claims live in revisions. */
interface TemporalRelationshipSegment {
  readonly segmentId: string;
  readonly canonicalRelationshipId: string;
  readonly representation: 'direct' | 'asserted';
  readonly assertionId?: string;
  readonly namespace: string;
  readonly predicate: string;
  readonly category: 'logical' | 'evidentiary';
  readonly source: QualifiedRecordVersionRef;
  readonly target: QualifiedRecordVersionRef;
  readonly definition: CapturedTemporalDefinition;
  readonly inheritedFromSegmentId?: string;
  readonly supersedesSegmentId?: string;
}

/** Immutable governing policy for this segment, not a pointer to today's active rule. */
interface CapturedTemporalDefinition {
  readonly source: RelationshipDefinitionSource;
  readonly definitionRecordId: string;
  readonly policy: TemporalRelationshipPolicy;
  /** Digest of canonical JSON policy bytes, for replay/export/audit comparison. */
  readonly policyDigest: string;
}

/** Append-managed time-varying interpretation of one immutable segment. */
interface TemporalRelationshipRevision {
  readonly revisionId: string;
  readonly segmentId: string;
  readonly ordinal: number;
  readonly state: TemporalState;
  readonly supportStatus: SupportStatus;
  readonly validTime: TemporalInterval | UnknownValidTime;
  readonly transactionTime: TemporalInterval;
  readonly correctedFromRevisionId?: string;
  readonly lifecycleActor: AssertionActor;
}
```

`record_versions` receives equivalent append-managed temporal revisions keyed by exact
record version. Existing `createdAt` remains provenance; it does not silently become a
caller-provided valid time. All interval endpoint comparisons use one normalized UTC
representation and reject an end that is not strictly later than its start.

`CapturedTemporalDefinition` is written before any lifecycle decision becomes durable.
It prevents a historical read from calling the active-definition resolver and receiving
a later policy. Definition resolution remains necessary for a new relationship or new
transition, but it produces a *new* captured source/policy snapshot. An active owner
that is missing or incompatible causes new work to fail closed; it does not erase or
reclassify material already recorded under a captured definition.

## Declarative definition extension

The existing core `RelationshipTypeDefinition.carryPolicy` becomes mandatory for every
governed temporal-capable predicate after migration. A definition may add only
schema-validated data such as:

```ts
interface CarryDependencySelectors {
  readonly source?: readonly JsonPointer[];
  readonly target?: readonly JsonPointer[];
}

interface TemporalRelationshipPolicy {
  readonly carryPolicy: CarryPolicy;
  readonly dependencySelectors?: CarryDependencySelectors;
}
```

Selectors identify fields whose changes matter for `untilInvalidated` and `revalidate`.
They are normalized JSON Pointer strings with no expression language, code reference,
or module callback. Core computes the structured before/after difference and applies
the matching rules. Omitted selectors are conservatively treated as dependent for
policies that need a dependency decision.

## Lifecycle planning and application

```ts
interface VersionTransitionInput {
  readonly namespace: string;
  readonly logicalId: string;
  readonly expectedRecordId?: string;
  readonly nextRecord: ProposedRecordChange;
  readonly validFrom?: string;
  readonly actor: AssertionActor;
  readonly correlationId?: string;
  readonly explicitRelationshipActions?: readonly ExplicitRelationshipAction[];
  readonly dryRun?: boolean;
}

type TransitionDecision =
  | { readonly kind: 'preserve-old-only'; readonly segmentId: string; readonly reasonCode: string }
  | { readonly kind: 'close'; readonly segmentId: string; readonly reasonCode: string }
  | { readonly kind: 'continue-verified'; readonly segmentId: string; readonly reasonCode: string }
  | { readonly kind: 'continue-pending'; readonly segmentId: string; readonly reasonCode: string }
  | { readonly kind: 'recompute'; readonly segmentId: string; readonly reasonCode: string }
  | { readonly kind: 'replace'; readonly segmentId: string; readonly replacement: ExplicitRelationshipAction };

interface RelationshipTransitionPlan {
  readonly base: QualifiedRecordVersionRef;
  readonly successor: QualifiedRecordVersionRef;
  readonly changedFields: readonly JsonPointer[];
  readonly decisions: readonly TransitionDecision[];
  readonly projectionWork: readonly ProjectionWorkItem[];
  readonly policySources: readonly RelationshipDefinitionSource[];
}

interface RelationshipLifecycleService {
  classifyForNewRecordVersion(input: VersionTransitionInput): Promise<RelationshipTransitionPlan>;
  applyTransition(plan: RelationshipTransitionPlan): Promise<RelationshipTransitionReceipt>;
}
```

The service is the only temporal write orchestrator. `RecordService.update`,
`PostgresMutationPlanOperationExecutor`, direct/asserted relationship composition, and
the Phase 03 JSONL importer call it through core-only adapters or reject unsupported
temporal input. No public/module surface gets its transaction-aware helper. The service
locks namespace, logical-record, incident segment, and projection identities in one
documented total order, builds the
new record version and plan in one core-owned unit of work, runs generic validation and
applicable module validators against transaction-visible candidate state, then commits
or rolls back every record/segment/projection/receipt change together. `recompute`
creates durable generic projection work; it never invents a relationship successor.

## Module extension point

Core extends `ProposedMutation` with a `record-update-transition` candidate containing
the immutable plan summary. Existing module validators can select it by operation and
return stable violations. They may enforce that a domain predicate requires a human
actor, a specific evidence ref, or a named lifecycle gate before a core-generated
successor commits. They cannot alter `TransitionDecision`, write an alternative
successor, or turn `never` into another policy.

## Historical query and projection contracts

```ts
interface TemporalQueryScope {
  readonly validAt?: string;
  readonly recordedAt?: string;
  readonly consistency?: 'projection' | 'canonical';
  readonly expectedWatermark?: TemporalWatermark;
}

interface TemporalWatermark {
  readonly namespace: string;
  /** Decimal core-assigned sequence; comparison is numeric, not lexical event-ID order. */
  readonly sourceSequence: string;
  readonly eventId?: string;
}

interface TemporalQueryReceipt {
  readonly validAt: string;
  readonly recordedAt: string;
  readonly consistency: 'projection' | 'canonical';
  readonly sourceWatermark: TemporalWatermark;
  readonly projectionLag?: { readonly expected: TemporalWatermark; readonly actual: TemporalWatermark };
  readonly policyAvailability?: readonly { readonly definitionRecordId: string; readonly available: boolean; readonly reason?: string }[];
}

interface CurrentProjectionService {
  rebuild(input: { namespace: string; throughWatermark?: TemporalWatermark; dryRun?: boolean }): Promise<ProjectionRebuildReceipt>;
  verify(input: { namespace: string; atWatermark?: TemporalWatermark }): Promise<ProjectionVerificationReport>;
}
```

Core query filtering includes a segment only when its valid interval contains
`validAt`, its transaction interval contains `recordedAt`, its endpoints are visible at
the same cut, and its state is eligible for the requested view. Defaults are explicitly
documented current valid time and latest recorded knowledge; a response always states
the resolved cut and watermark. A revision with `validTime.kind: unknown` never matches
an explicit or default valid-time membership test. If the caller asks to include
indeterminate context, it is returned in a separately labelled collection with its
reason/provenance and never mixed into the matching relationship set or a healthy
projection result.

## Public façade rule

`VdbCommandContext` exposes only generic temporal façades, such as `lifecycle`,
`temporalQueries`, and `currentProjections`, after Phase 03 implementation. Module
commands can call those façades and compose their results with domain views. They never
receive `StorageProviderTx`, temporal repositories, or a `*InTransaction` method.