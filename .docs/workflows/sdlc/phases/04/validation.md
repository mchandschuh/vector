# Phase 04 Validation Contract — Cross-Namespace Assertion Creation

## Reconciliation against current source

This document reconciles [`interfaces.md`](./interfaces.md)'s `CrossNamespacePolicy`
flow and [P4-D2](./decisions.md#p4-d2--cross-namespace-policy-evaluation-is-generic-core-behavior)/
[P4-D3](./decisions.md#p4-d3--cross-namespace-links-are-assertions-not-direct-edges)
against `RelationshipAssertionService.createInTransaction` (`src/core/assertions/`) and
the module-registry read path (`src/core/modules/moduleRegistry.ts`). It governs
P4-04's write-path implementation only; CLI routing (P4-06), traversal authorization
(P4-07), and SDLC queries built on this path (P4-08/P4-09) remain out of scope.

`RelationshipAssertionService.createInTransaction` already accepts an
`AssertionInput` whose `source`/`target` `QualifiedRecordVersionRef` must currently
share the assertion's own `namespace` (`validateShape` in
`RelationshipAssertionService.ts`); the PostgreSQL schema enforces the same rule with
`chk_relationship_assertions_same_namespace`. This step adds an explicit, additive
`crossNamespace` opt-in to `AssertionInput`: when absent/false, same-namespace
behavior is exactly unchanged; when `true`, `validateShape` permits `source`/`target`
to name a different namespace than the assertion's own `namespace` (the source
namespace of record), and the relaxed database constraint (migration `033`) permits
the same. No same-namespace caller's behavior changes.

## Generic validation order for a cross-namespace assertion

1. Resolve both `QualifiedLogicalRef` endpoints via `resolveCrossNamespaceEndpoint`
   (P4-02); a bare local ID is rejected before any lookup or lock.
2. Open one root transaction (`StorageUnitOfWork`/`StorageProviderTx`).
3. Acquire namespace-scoped advisory lock(s) in ascending lexicographic namespace-ID
   order (see "Lock ordering" below) to prevent deadlock against a concurrent reverse
   pair. Exactly one lock is acquired when both endpoints resolve to the same
   namespace.
4. Resolve each endpoint's exact current record version inside the transaction
   (`PostgresValidationRecordRepository`, one call per namespace).
5. Evaluate `CrossNamespaceAuthorizationPolicy.canCreate` once, with the predicate and
   both qualified endpoints in one `CrossNamespaceRelationshipInput` (matching the
   P4-02 interface shape exactly); the policy's own implementation is responsible for
   reading both endpoint namespaces' loaded applicable modules internally. The
   decision must be `allowed: true`, or the whole operation rejects.
6. Resolve the governing relationship-type definition for the predicate in the
   assertion's namespace of record (the source namespace) and confirm its declarative
   `crossNamespace` field (`relationshipDefinition.ts`) is `'allow'` — this is the
   P4-03 declaration gate, independent from the P4-02 policy gate in step 5. Both
   gates must explicitly permit the pair; neither alone is sufficient.
7. Only if steps 5 and 6 both pass, build the `AssertionInput` (with
   `crossNamespace: true`) and call `RelationshipAssertionService.createInTransaction`
   with the caller-owned transaction and the internal `TransactionalAssertionRepository`.
8. Commit on success; any failure at any step rolls back the whole unit of work — no
   partial endpoint-resolution, lock, or assertion-persistence side effect survives.

## Lock ordering rule

To avoid a deadlock between two concurrent cross-namespace writes that name the same
namespace pair in opposite order (`A→B` and `B→A`), the coordinator always acquires its
namespace-scoped `pg_advisory_xact_lock` calls in ascending `String.localeCompare`
order of the two namespace IDs, not in source/target call order. This mirrors the
existing single-namespace lock precedent in `PostgresRelationshipAssertionRepository`
and `PostgresActiveRelationshipDefinitionRepository.lockSelectorOwner`, which already
use a deterministic hashed advisory-lock key scoped to one stable identity.

## Core invariants and rejection controls

| ID | Core invariant | Error/recovery evidence |
| --- | --- | --- |
| `XNS-CORE-01` | A bare local ID is never accepted as a cross-namespace endpoint. | `resolveCrossNamespaceEndpoint` throws `CrossNamespaceEndpointError`; no lock/transaction is opened. |
| `XNS-CORE-02` | A cross-namespace write is rejected unless both endpoint namespaces' policy evaluation and the governing definition's `crossNamespace` declaration explicitly permit the pair. | `CrossNamespaceAssertionRejectedError` with a stable `reasonCode`; read-after-rejection proves no assertion, evidence, or temporal segment/revision/event row persists. |
| `XNS-CORE-03` | A cross-namespace relationship is always an assertion, never a same-namespace-style direct edge. | Static/behavioral proof: the coordinator only calls `RelationshipAssertionService.createInTransaction`, never `RelationshipMutationCoordinator`. |
| `XNS-CORE-04` | Namespace-scoped locks are acquired in deterministic ascending namespace-ID order, regardless of source/target order in the call. | Focused unit test asserting lock-acquisition SQL order for both `A→B` and `B→A` inputs. |
| `XNS-CORE-05` | The whole operation is atomic: any rejection at any step rolls back the complete unit of work. | PostgreSQL integration test with policy rejection and definition rejection, each proving a read-after-rejection empty result. |
| `XNS-CORE-06` | The mechanism is portable to a non-SDLC module: no module-specific branch exists in the coordinator. | Synthetic non-SDLC module conformance test exercising the same coordinator. |

## Module validation boundary

A module never receives the coordinator's transaction, a namespace-authorization
bypass, or a raw cross-namespace repository handle (per `reconciliation-ledger.md`
"Boundary rules"). A module declares only its relationship-type definition's
`crossNamespace` posture (already declared for SDLC in P4-03); it cannot supply a
custom `CrossNamespaceAuthorizationPolicy` implementation through this write path in
this step — the fail-closed `DenyAllCrossNamespacePolicy` default, or an explicitly
injected policy supplied at composition time by core, is the only evaluator invoked.

## Federated traversal disclosure rules (P4-07)

This section governs the read-path authorization filter added over `traverseGraph`
(Phase 01 §7). It reconciles P4-D5 against the current traversal contract
(`src/core/traversal/GraphTraversalService.ts`): typed predicate allow-lists,
inverse labels, default depth/node/path caps, logical-ID deduplication, cycle
protection, and explicit truncation metadata — all of which remain exactly unchanged
for same-namespace traversal.

### Reconciliation against current source

`traverseGraph` is namespace-unaware: its `TraversalRequest.anchor`/`edges` are plain
opaque node-ID strings, and it never invents an edge. `FederatedTraversalService`
(`src/core/traversal/FederatedTraversalService.ts`) wraps it without modifying it: it
qualifies every node as a composite `namespace\u0000logicalId` key before handing the
merged edge list to `traverseGraph`, so `traverseGraph`'s own dedupe/cycle logic
(`Set`/`path.nodes.includes` on the node ID) is exercised unchanged across a
namespace boundary. `PostgresFederatedTraversalRepository` reads a namespace's own
current logical records and canonical direct `relationships` exactly as
`PostgresCurrentContextRepository` already does for one namespace, plus every
`relationship_assertions` row where the namespace is an endpoint and
`cross_namespace = true` (P4-D3: a cross-namespace link is always an assertion,
never a direct edge, so this is the only place a cross-namespace edge can come from).

### Envelope shape

A federated traversal result's `nodes` array is `FederatedTraversalNode[]`:

```ts
interface FederatedTraversalNode {
  readonly ref: QualifiedLogicalRef;        // { namespace, logicalId }
  readonly status: 'present' | 'denied' | 'unavailable';
  readonly logicalType?: string;            // present only when status === 'present'
  readonly reasonCode?: string;             // present only when status !== 'present'
}
```

| Status | Meaning | Trigger |
| --- | --- | --- |
| `present` | The node was returned with content (currently just `logicalType`; a richer read layer built on this façade may add more fields, always gated the same way). | The node's own namespace is the requesting namespace (no policy call), or `CrossNamespacePolicy.canTraverse` returned `allowed: true` and the namespace's graph loaded successfully. |
| `denied` | The policy explicitly refused this namespace pair. | `canTraverse` returned `allowed: false`; `reasonCode` is copied from the decision. The namespace's own graph is never loaded. |
| `unavailable` | The namespace is missing/expired/unreachable. | The policy allowed the pair (or the pair was already committed to expansion) but `FederatedTraversalRepository.loadNamespaceGraph` returned `null`. The namespace's own graph is never loaded (it does not exist to load). |

### Pre-expansion gate ordering (P4-D5)

For every namespace other than the one requesting the traversal:

1. `CrossNamespacePolicy.canTraverse({ requestingNamespace, target: { namespace, logicalId: '*' } })` is evaluated **before** that namespace's graph is ever read from storage.
2. If denied, the node is marked `denied` and no query against that namespace's `logical_records`/`relationships`/`relationship_assertions` tables happens at all for its own expansion.
3. If allowed, the namespace's graph is loaded. If the namespace does not exist (or is otherwise reported absent by the repository), the node is marked `unavailable` instead of `present`; still no expansion beyond it occurs.
4. Only a `present` namespace's own edges are merged into the graph handed to `traverseGraph`, so expansion can only ever proceed one namespace-hop past an already-authorized, available namespace.

This ordering guarantees "no graph or semantic expansion runs before authorization"
(P4-D5): a denied/unavailable namespace's content — its other current records, its
own further cross-namespace edges — is never fetched, so it cannot leak indirectly
through a later traversal step either.

### No-leakage and no-disappearance invariants

- A `denied`/`unavailable` `FederatedTraversalNode` has exactly the keys
  `{ ref, status }` or `{ ref, status, reasonCode }` — never `logicalType` and never
  any other content field. `reasonCode` is a stable machine-checkable code supplied
  by the policy decision, never free-text record content.
- Every node discoverable through an edge that survives the `allowedPredicates`
  filter is present in the final `nodes` array with one of the three statuses; none
  is silently dropped, including a node discovered only via an edge merged after its
  namespace was first evaluated (a final reconciliation pass resolves any such
  late-discovered reference to its namespace's already-decided status).
- `present`, `denied`, and `unavailable` nodes can all appear together in one
  response (proven by `tests/unit/traversal/FederatedTraversalService.test.ts` and
  `tests/integration/federatedTraversal.integration.test.ts` against real
  PostgreSQL).

### Regression guarantee

Same-namespace behavior is unchanged: the requesting namespace's own nodes are
always `present` without any policy call, and its edges pass through `traverseGraph`
exactly as before. `tests/unit/traversal/GraphTraversalService.test.ts` is rerun
unmodified to prove no regression to existing depth/node/path caps or cycle
protection.

---

## Repository alias / proxy detection and explicit merge rules (P4-10)

This section is **additive**: it governs the SDLC-module-owned proxy/alias
detection and explicit reconciliation path. It does not modify any prior
cross-namespace assertion-creation rule (the section above) or the federated
traversal disclosure rules (the section above that). It reconciles
[P4-D6](./decisions.md#p4-d6--proxyalias-merges-are-auditable-never-automatic)
against the P4-03 `repository-alias` record schema
(`modules/sdlc/schemas/definitions/records/sdlc-record-repository-alias.definition.json`).

### Reconciled `P4-D6` contract

`P4-D6` says: "A duplicated shared-library or component proxy (the same external
dependency represented by more than one local record) is detected deterministically
but is only merged through an explicit, auditable operation with before/after
identity and a recorded actor. No automatic silent merge or delete is permitted."

Mapped against the P4-03 schema:

| `P4-D6` requirement | P4-03 schema field(s) | Module mechanism |
| --- | --- | --- |
| Duplicated proxy detection is **deterministic** | `payload.provider` (non-empty string) + `payload.aliasUrl` (URI) + `payload.canonicalCandidate` (qualified logical ref) | Normalized `(provider, aliasUrl)` identity-key match against `component` / `external-dependency` / `repository` records in the same namespace (see "Deterministic detection criterion" below). |
| Status advances only via an **explicit** operation | `payload.reconciliationStatus` enum: `unreviewed` / `confirmed-duplicate` / `confirmed-distinct` | The `sdlc alias merge` command is the only path that may advance `reconciliationStatus` away from `unreviewed`. The detection command and audit provider never write. |
| Operation records **before/after identity** | `metadata.audit.*` (free-form; `metadata` has `additionalProperties: true`) | `metadata.audit.mergedInto = { canonicalRef, actor, reason, beforeIdentity, afterIdentity, mergedAt }` written on the new alias `record_version`; the previous version's row stays intact. |
| Operation records an **actor** | `metadata.audit.mergedInto.actor` | `--actor <id>` flag on the merge command; non-empty validated. |
| **No automatic silent merge** | n/a — a silence rule | Detection never opens a transaction, never calls `context.records.update` or `context.mutationPlans.execute`. The `RepositoryAliasAuditProvider` is read-only. |
| **No automatic silent delete** | n/a — a silence rule | Nothing in this section removes records or assertions; the merge forward-versions only the alias record and never rewrites `relationship_assertions` rows. |

### Deterministic detection criterion

A collision exists **iff** all of the following hold:

1. The candidate is a `repository-alias` record (logical type
   `repository-alias`) with `payload.reconciliationStatus === 'unreviewed'`.
2. The alias carries a non-empty `payload.provider` AND a non-empty
   `payload.aliasUrl`.
3. After normalization, the alias's identity key `(provider, aliasUrl)`
   matches the identity key of at least one other current
   `component` / `external-dependency` / `repository` record in the same
   namespace. (Records with `logicalType === 'repository-alias'` are
   excluded from the matching side; only the alias's candidates count.)

Normalization for `aliasUrl`:

- lowercases the scheme and the host (case-insensitive equality);
- trims a single trailing `/` from the path;
- leaves the rest of the path unchanged.

The match is **structural** (key equality on the normalized tuple). It is
not a semantic verification. The detection logic therefore reports the
candidate pair and the operator (the explicit merge command) decides.

Detection is **pure**: given a list of current records (the four logical
types in scope: `component`, `external-dependency`, `repository`,
`repository-alias`) plus the alias record itself, it returns a sorted list
of collision findings. It never reads from storage, never opens a
transaction, never writes, never deletes.

### Detection-as-audit-finding envelope

Detection is reported in two places, both read-only:

1. The `sdlc alias detect` command returns the envelope
   ```
   {
     status: 'detected',
     persisted: false,
     findings: [
       {
         aliasRef: { namespace, logicalId },
         canonicalCandidateRef: { namespace, logicalId },
         provider,
         normalizedUrl,
         matchKind: 'url-and-provider',
         reasonCode: 'ALIAS_COLLISION_DETECTED',
         recovery: 'Run `sdlc alias merge --alias <ns:logicalId> --into <ns:logicalId> --actor <id> --reason <text>` to advance reconciliation.'
       },
       ...
     ]
   }
   ```
   The envelope never carries a `recordId` or `recordVersion` field on
   the alias (only the qualified ref). The command never calls
   `context.records.update` or `context.mutationPlans.execute`.

2. The `RepositoryAliasAuditProvider` (registered in
   `modules/sdlc/index.mjs` `auditProviders`) emits one finding per
   unreviewed collision in the same shape as `EvidenceAuditProvider`
   findings. Findings carry `affectedRefs = [aliasRef, canonicalCandidateRef]`,
   `queryBasis`, and `recovery` referencing the merge command. The provider
   never emits a finding for an alias whose `reconciliationStatus` is
   `confirmed-duplicate` or `confirmed-distinct`.

### Explicit merge command required inputs

The `sdlc alias merge` command requires, and rejects without, **all four**
of the following inputs. Each rejection carries a distinct module-local
reason code on `details.reasonCode` of the generic
`MUTATION_PLAN_INVALID` envelope (no new `VdbErrorCode` is added; this
matches the P4-08/09 precedent):

| Input | Type | Rejection reason code when missing or invalid |
| --- | --- | --- |
| `--alias <namespace:logicalId>` | qualified ref of the alias to be reconciled | `ALIAS_MERGE_INPUT_INCOMPLETE` |
| `--into <namespace:logicalId>` | qualified ref of the candidate canonical | `ALIAS_MERGE_INPUT_INCOMPLETE` |
| `--actor <id>` | non-empty actor identity | `ALIAS_MERGE_INPUT_INCOMPLETE` |
| `--reason <text>` | non-empty human rationale | `ALIAS_MERGE_INPUT_INCOMPLETE` |

Additional rejections after the four inputs are validated:

| Condition | Rejection reason code |
| --- | --- |
| The alias's `payload.canonicalCandidate` does not equal `--into` after shape validation | `ALIAS_CANONICAL_MISMATCH` |
| The alias's `payload.reconciliationStatus` is already `confirmed-duplicate` | `ALIAS_ALREADY_MERGED` |

The shape validation inlines the P4-02 `resolveCrossNamespaceEndpoint`
rule (non-empty `namespace` and non-empty `logicalId`; bare local IDs are
rejected). This keeps the SDLC module from importing any `src/core/`
path and preserves the existing `scripts/test/sdlc_module_test.js`
portability invariant.

### Merge mechanics — forward-version only, never an edge rewrite

The merge command builds a `RecordService.update`-shaped DTO (NOT a
`MutationPlan`, because `MutationPlanService` does not currently support
an `update-record` op — see `src/core/mutations/contracts.ts:26–29`):

```
{
  namespace: alias.namespace,
  logicalId: alias.logicalId,
  expectedVersion: alias.version,
  payload: { ...alias.payload, reconciliationStatus: 'confirmed-duplicate' },
  metadata: { ...alias.metadata, audit: { ...alias.metadata.audit,
    mergedInto: {
      canonicalRef: { namespace: into.namespace, logicalId: into.logicalId },
      actor,
      reason,
      beforeIdentity: { namespace: alias.namespace, logicalId: alias.logicalId, version: alias.version },
      afterIdentity:  { namespace: alias.namespace, logicalId: alias.logicalId, version: alias.version + 1 },
      mergedAt: context.clock.now()
    }
  } },
  changeReason: reason
}
```

The command then calls
`context.records.update(logicalId, input, alias.namespace)` exactly
once. The existing public `records` façade on `VdbCommandContext` is
the same generic façade already used by `ClarificationCommands.mjs` to
forward-version clarification records; this preserves the public-façade
rule without requiring a `src/core/` edit.

Hard constraints enforced by the merge command:

- It **never** updates any record other than the alias itself.
- It **never** rewrites any `relationship_assertions` row, including the
  `dependsOn` (or other) edge pointing at the alias. Pre-existing edges
  survive byte-for-byte (the integration test asserts this read-after-merge).
- It **never** deletes the alias record. The previous `record_version`
  row stays; a new `record_version` row is appended.
- It **never** modifies the canonical candidate record.
- It does **not** create a new assertion linking alias to canonical
  (the existing edges are preserved verbatim; explicit edge additions
  remain a separate concern that any caller can perform as a normal
  cross-namespace `relationship_assertion` create, subject to the
  standard cross-namespace write path).

### Merge success envelope — before/after identity returned

The merge command returns:

```
{
  status: 'merged',
  persisted: true,
  alias: { namespace: alias.namespace, logicalId: alias.logicalId, versionId: '<new recordId>' },
  before: {
    aliasRef: { namespace: alias.namespace, logicalId: alias.logicalId },
    reconciliationStatus: 'unreviewed',
    version: alias.version
  },
  after: {
    aliasRef: { namespace: alias.namespace, logicalId: alias.logicalId },
    reconciliationStatus: 'confirmed-duplicate',
    version: alias.version + 1,
    mergedInto: {
      canonicalRef: { namespace: into.namespace, logicalId: into.logicalId },
      actor, reason,
      beforeIdentity: { namespace: alias.namespace, logicalId: alias.logicalId, version: alias.version },
      afterIdentity:  { namespace: alias.namespace, logicalId: alias.logicalId, version: alias.version + 1 },
      mergedAt: '<ISO instant from context.clock.now()>'
    }
  }
}
```

The dry-run path returns the same envelope with
`{ status: 'planned', persisted: false, dryRun: true, alias, before, after }`
and **never** calls `context.records.update`.

### Non-goal — audit-matrix rule IDs are deferred to P4-11

The audit provider in this step emits a placeholder `ruleId` for the
detection finding. The stable audit-matrix rule ID, the corresponding
row in `phases/04/audit-matrix.md`, and the `audit-manifest.json`
mapping are owned by **P4-11** ("Phase 04 audit matrix") and are out of
scope here. P4-11 will re-key the rule ID to the matrix row and add the
manifest mapping.

### Fixture evidence required by this section

- `modules/sdlc/tests/unit/RepositoryAliasDetection.test.ts` — pure unit:
  detection returns a sorted, deterministic finding list when collision
  exists; returns `[]` otherwise; stable across calls; never throws on
  empty input; no I/O side effects.
- `modules/sdlc/tests/unit/RepositoryAliasMergeMutationPlanBuilder.test.ts` —
  pure unit: rejects missing / mismatched inputs with the four reason
  codes; emits exactly one `update` DTO with the documented shape and
  deterministic `alias` and `mergedInto` payload.
- `modules/sdlc/tests/unit/RepositoryAliasCommands.test.ts` — unit on the
  command factory: closed `inputSchema`; `detect` calls
  `context.records.list` exactly the expected number of times and never
  `context.records.update` / `context.mutationPlans.execute`; `merge`
  calls `context.records.update` exactly once on a happy path and `0`
  times on `ALIAS_MERGE_INPUT_INCOMPLETE`; missing `context.records` /
  `context.clock` raises a structured error.
- `modules/sdlc/tests/unit/RepositoryAliasAuditProvider.test.ts` — unit:
  emits one finding per unreviewed collision; never emits when the alias
  is `confirmed-duplicate`; envelope shape mirrors `EvidenceAuditProvider`.
- `modules/sdlc/tests/integration/repositoryAliasCollisionAndMerge.integration.test.ts`
  — real PostgreSQL (`VDB_DB_*` from `.env`); isolated namespace fixture
  `isolated-repo-alias-collision`. Proves: (i) detection leaves row counts
  of `logical_records` / `record_versions` / `relationship_assertions` /
  `mutation_idempotency_keys` unchanged; (ii) a re-run of detection does
  not advance the alias's reconciliation status; (iii) the merge produces
  an attributed forward-version with before/after identity; (iv) the
  pre-existing `dependsOn` assertion targeting the alias is byte-for-byte
  intact post-merge; (v) namespace-absence teardown `COUNT(*) == 0`.

### Regression guarantee

Detection + merge are SDLC-module-only. No `src/core/` file is modified.
The static-boundary proof `grep -rnE 'sdlc|repository-alias|alias-collision|alias-merge' src/core/`
returns nothing new. The cross-namespace assertion-creation flow
(preceding section) and the federated traversal disclosure rules (the
section above that) are unchanged. `tests/unit/traversal/GraphTraversalService.test.ts`,
`tests/unit/relationships/CrossNamespacePolicy.test.ts`, and the
`tests/unit/assertions` regression reruns all pass unmodified.

