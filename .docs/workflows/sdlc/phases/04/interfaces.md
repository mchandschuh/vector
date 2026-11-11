# Phase 04 Interfaces — `QualifiedLogicalRef` and Cross-Namespace Policy

## Ownership rule

`src/core/` owns the qualified-reference primitive and the generic cross-namespace
authorization evaluation seam. No module receives an authorization bypass, a raw
cross-namespace repository handle, or a `StorageProviderTx`. This document only
defines the shapes and the fail-closed default; the write-path transaction (P4-04),
schema (P4-03), and CLI routing (P4-06) are explicit non-goals here.

## Reconciliation against current source

`plan.md` §9 sketches `QualifiedLogicalRef` and a `CrossNamespacePolicy` interface with
`canCreate`/`canTraverse`. Reconciling that sketch against the actual current source
surfaced one naming collision that the sketch does not mention:

- `src/core/relationships/relationshipDefinition.ts` already exports a type named
  `CrossNamespacePolicy` — `'allow' | 'deny' | 'inherit'` — which is the
  **definition-level declared posture** a relationship-type definition carries (used
  today by `RelationshipContractValidator` to reject same-namespace-only predicates
  used cross-namespace). That type is re-exported through
  `src/core/relationships/index.ts` and `src/core/contracts/index.ts` and is exercised
  by existing tests (`tests/unit/relationships/RelationshipContractValidator.test.ts`).
  Reusing the same name for the new **evaluation-seam interface** described by P4-D2
  would either collide at the barrel-export level or silently shadow the existing
  declarative type.
- Resolution: the new generic authorization seam is named
  **`CrossNamespaceAuthorizationPolicy`** in `src/core/`. It implements exactly the
  `canCreate`/`canTraverse` behavior P4-D2 describes; the existing declarative
  `CrossNamespacePolicy` type is unchanged and continues to answer "does this
  predicate's definition permit cross-namespace use at all," while
  `CrossNamespaceAuthorizationPolicy` answers "is this specific namespace pair
  currently authorized." Both are required: P4-D2 explicitly states core "enforces
  the [definition's] declaration and rejects any cross-namespace write or traversal
  that a module's policy **or** the definition does not explicitly permit" — two
  independent gates, not one renamed gate.
- The reconciliation-ledger's module-registry read path row states that policy
  evaluation "reads each namespace's loaded applicable modules through the existing
  registry read path; no new loader capability required." The default implementation
  below accepts an optional `ModuleRegistry` for that future read path but does not
  yet branch on its contents — the permission grammar remains an open operational
  question (`decision-adoption.json#openOperationalQuestions`), so no module can
  declare a permission in this step and the default must deny unconditionally.

## `QualifiedLogicalRef`

```ts
/** The only form of public cross-namespace reference (P4-D1). */
interface QualifiedLogicalRef {
  readonly namespace: string;
  readonly logicalId: string;
  readonly versionId?: string;
}
```

A bare local ID (a plain `string`) remains valid same-namespace shorthand elsewhere in
the system (e.g. existing `QualifiedLogicalRecordRef`-based endpoint resolution), but
`resolveCrossNamespaceEndpoint` below never accepts one as a cross-namespace endpoint —
core never infers a namespace from context.

```ts
function isQualifiedLogicalRef(value: unknown): value is QualifiedLogicalRef;

class CrossNamespaceEndpointError extends DomainError<{ readonly candidate: unknown }> {}

/**
 * Resolution-shape validation only — not authorization, not a write-path guarantee.
 * Throws CrossNamespaceEndpointError for a bare string (same-namespace shorthand only)
 * or a malformed candidate; returns the QualifiedLogicalRef unchanged otherwise.
 */
function resolveCrossNamespaceEndpoint(candidate: QualifiedLogicalRef | string): QualifiedLogicalRef;
```

## `PolicyDecision` and `CrossNamespaceAuthorizationPolicy`

```ts
interface PolicyDecision {
  readonly allowed: boolean;
  /** Present when allowed is false; a stable machine-checkable code. */
  readonly reasonCode?: string;
  readonly message?: string;
}

interface CrossNamespaceRelationshipInput {
  readonly predicate: string;
  readonly source: QualifiedLogicalRef;
  readonly target: QualifiedLogicalRef;
}

interface TraversalAuthorizationInput {
  readonly requestingNamespace: string;
  readonly target: QualifiedLogicalRef;
}

/** Generic core evaluation seam (P4-D2); no module-specific branch exists here. */
interface CrossNamespaceAuthorizationPolicy {
  canCreate(input: CrossNamespaceRelationshipInput): Promise<PolicyDecision>;
  canTraverse(input: TraversalAuthorizationInput): Promise<PolicyDecision>;
}
```

## Default fail-closed implementation

```ts
/**
 * Fail-closed default (P4-D2): denies every namespace pair until a future module
 * explicitly permits it. No module declares a permission in this step (P4-02
 * non-negotiable boundary) — the class accepts an optional ModuleRegistry only so a
 * later module-permission adapter (P4-04+) can extend evaluation without changing this
 * seam's public shape.
 */
class DenyAllCrossNamespacePolicy implements CrossNamespaceAuthorizationPolicy {
  constructor(modules?: ModuleRegistry);
  canCreate(input: CrossNamespaceRelationshipInput): Promise<PolicyDecision>; // always { allowed: false, reasonCode: 'CROSS_NAMESPACE_POLICY_DEFAULT_DENY' }
  canTraverse(input: TraversalAuthorizationInput): Promise<PolicyDecision>; // always { allowed: false, reasonCode: 'CROSS_NAMESPACE_POLICY_DEFAULT_DENY' }
}
```

## Public façade rule

None of the above is exposed as a `VdbCommandContext` façade in this step. P4-06 wires
CLI routing; P4-04 wires the write-path transaction. This step only adds the contracts
and the default implementation under `src/core/relationships/` (re-exported through
`src/core/relationships/index.ts` and `src/core/contracts/index.ts`), matching the
existing barrel-export convention used by `QualifiedLogicalRecordRef` and the
declarative `CrossNamespacePolicy` type in the same directory.

## Non-goals carried forward

No code path in this step executes a cross-namespace write or an authorization-scoped
traversal. `resolveCrossNamespaceEndpoint` and `DenyAllCrossNamespacePolicy` are pure,
side-effect-free, and are not wired into `RelationshipMutationCoordinator`,
`RelationshipAssertionService`, or any command in this step.
