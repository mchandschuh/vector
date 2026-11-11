# Phase 04 Data Flows

## Normative flow contract

Each flow below defines the target-state behavior of one Phase 04 lifecycle
operation. An implementation must specify and test the following elements before its
command, schema, or query is promoted to `phase-N-enabled`:

1. **Entry and inputs** — command/API, normalized closed input, actor/source
   provenance, and every required logical or exact record-version reference.
2. **Read boundary** — trusted external reads, records/definitions resolved, and
   redaction/canonicalization that occurs before any durable transaction (or, for
   read-only flows, before the response is composed).
3. **Plan and validation** — deterministic aliases/operations, idempotency identity,
   governing definitions, and validation against transaction-visible candidate state.
4. **Commit boundary** — the one core-owned transaction, durable records, direct
   relationships, assertions, and observation/reuse behavior it may produce. A
   read-only flow has no commit boundary; this is stated explicitly.
5. **Receipt and recovery** — exact IDs/versions/digests, applicability or warnings,
   external-side-effect state, stable rejection code, and safe retry/read-after-
   rejection requirement (where applicable). Read-only flows return the receipt
   shape itself.

Specialized documents remain normative for their concerns: [interfaces.md](./interfaces.md)
(qualified reference, policy seam), [persistence.md](./persistence.md) (durable
tables/projections), [commands.md](./commands.md) (CLI grammar and error contract),
[validation.md](./validation.md) (authorization/disclosure invariants), and
[decisions.md](./decisions.md) (P4-D1..P4-D6).

## Cross-namespace authorization gate (P4-D2 / P4-D5) applies to every flow

Every flow in Phase 04 that touches a non-requesting namespace goes through
`CrossNamespaceAuthorizationPolicy.canTraverse` (P4-D5/P4-07) or
`canCreate` (P4-D2/P4-04). No flow in this phase may bypass this seam, and no
module command may receive a `StorageProviderTx`, a repository handle, or a
namespace-authorization bypass (per
[reconciliation-ledger.md](./reconciliation-ledger.md)). This is the load-bearing
authorization invariant of the phase.

## Shared relationship storage

Cross-namespace edges are always persisted as **assertions**, never as direct
edges (P4-D3). Each assertion carries the governed predicate's source/target
record-version identity, the governing relationship-type definition
[`logicalId`](../01/relationship-catalog.md), and a source-authority / actor
identity. A cross-namespace edge appears in a federated traversal only when
`relationship_assertions.cross_namespace = true` and the requesting or target
namespace is the namespace being loaded — see
[`PostgresFederatedTraversalRepository`](../../../src/core/traversal/PostgresFederatedTraversalRepository.ts).

| Flow | Asserted relationships | Direct relationships |
| --- | --- | --- |
| Cross-namespace relationship create (P4-04) | `dependsOn`, `requires`, `implements`, `builtAs`, `deployedAs`, `compatibleWith`, `providedBy`, `consumes`, `releaseContains` between namespaces, when the predicate's `crossNamespace` declaration is `inherit` or `allow` and the `CrossNamespaceAuthorizationPolicy.canCreate` decision for both endpoints is `allowed` | None; a cross-namespace write is never expressed as a same-namespace-style direct edge |
| Federated traversal disclosure (P4-07) | None; read existing assertions only (with `cross_namespace = true`) | None; read existing direct links only within the requesting namespace |
| Workspace snapshot composition (P4-05) | None; binds per-repository Phase 02 snapshots | None |
| Shared-library impact query (P4-08) | None; read-only | None; read-only |
| Release/deployment manifest ingestion (P4-09) | `releaseContains`, `deployedAs`, `builtAs` (declared) | None |
| Namespace collision / proxy-alias merge (P4-10) | `providedBy`, plus auditable merge records | None |

## 1. Shared-library/component impact query (P4-08)

**Entry and inputs:** `sdlc impact depends-on <logical-id>` accepts the requesting
namespace (derived from `context.namespace`; never a CLI flag), the anchor's
logical identifier, an optional `anchorNamespace` (must equal the requesting
namespace — see validation), an optional `maxDepth` (default `2`, capped at
`DEFAULT_TRAVERSAL_BOUNDS.maxDepth = 3`), an optional `predicates` list (default
`['dependsOn', 'requires', 'implements']`), and an optional `anchorType` discriminator.
The command follows the closed-input, `supportsCommandFile: true` contract defined
in [commands.md](./commands.md) and in the Phase 02 [`commands.md`](../02/commands.md)
precedent. The SDLC vocabulary is anchored on the `Component` and
`ExternalDependency` schemas defined in [domain-model.md](./domain-model.md#records),
both of which participate in the `dependsOn` / `requires` / `implements` predicates
as source or target with `crossNamespace: 'inherit'`.

**Read boundary:** The flow calls `context.federatedTraversal.traverse({...})`
exactly once. **No other read path is permitted.** The command does not call
`traverseGraph` directly, does not receive a `StorageProvider`, a
`StorageProviderTx`, a repository handle, or any namespace-authorization bypass
([reconciliation-ledger.md](./reconciliation-ledger.md) boundary rule); it does
not call `context.records.get`, `context.relationshipMutations`, or
`context.crossNamespaceAssertions`. Every cross-namespace node the traversal
returns was either evaluated by `CrossNamespaceAuthorizationPolicy.canTraverse`
**before** its namespace's graph was loaded (P4-D5) or carries the P4-07
`unavailable` status because the repository reported `null` for that namespace.
The P4-07 envelope shape is the only authoritative disclosure form:
`{ ref, status, logicalType? }` for `present`; exactly `{ ref, status, reasonCode? }`
for `denied`/`unavailable`. See [validation.md](./validation.md#federated-traversal-disclosure-rules-p4-07)
for the no-leakage invariants this flow inherits.

**Plan and validation:** Three validation steps run strictly before the traversal
is dispatched:

1. **Anchor shape.** `anchorNamespace` and `anchorLogicalId` must be non-empty
   strings; `anchorNamespace` must equal the requesting namespace
   (`context.namespace`); otherwise the command rejects with a stable error
   (`CROSS_NAMESPACE_ANCHOR_NOT_OWNED`). This keeps the authorization model
   simple — the operator asks "what depends on this thing I can already name in
   my own namespace," and the P4-07 filter handles every cross-namespace
   expansion that the traversal discovers.
2. **Predicate allow-list.** Each predicate in `input.predicates` must be
   resolvable through `context.relationshipDefinitionResolver`; an unknown or
   uninstalled predicate is rejected before traversal. The default
   `['dependsOn', 'requires', 'implements']` matches the deep-research note
   that "an impact query may use `dependsOn` and code-index candidates but
   should not traverse arbitrary association edges"
   ([sdlc_deep_research.md](../../sdlc_deep_research.md#1715)).
3. **Traversal options.** `maxDepth` is clamped to `[1, 3]`; `maxNodes` and
   `maxPaths` inherit `DEFAULT_TRAVERSAL_BOUNDS` (`100`, `100`).

The pure `composeImpactResult({ anchor, traversalResult, options })` function then
partitions `traversalResult.nodes` into `dependents` (`status === 'present'`),
`denied` (`status === 'denied'`), and `unavailable` (`status === 'unavailable'`),
sorts each partition by `(namespace, logicalId)` for determinism, sorts
`traversalResult.paths` lexicographically by node sequence then by
`relationshipId`, and returns the receipt shape defined below. The function is
**pure** (no I/O, no transaction, no clock), and never mutates the P4-07
envelope — a denied/unavailable entry in the receipt is byte-for-byte identical
to its P4-07 input.

**Commit boundary:** This flow is **read-only**. It never creates, updates,
deletes, or asserts anything; never opens a transaction; never calls
`crossNamespaceAssertions` or `relationshipMutations`. The receipt is the
structured response itself, and an identical query against an unchanged database
snapshot returns an identical structure (idempotency).

**Receipt and recovery:**

```ts
interface ImpactResult {
  readonly anchor: QualifiedLogicalRef;
  readonly dependentCount: number;             // counts only status === 'present'
  readonly dependents: FederatedTraversalNode[]; // sorted (namespace, logicalId); present only
  readonly paths: TraversalPath[];             // sorted; same as traversalResult.paths
  readonly denied: FederatedTraversalNode[];   // sorted (namespace, logicalId); exactly {ref,status,reasonCode?} per entry
  readonly unavailable: FederatedTraversalNode[]; // sorted (namespace, logicalId); exactly {ref,status} per entry
  readonly bounds: { readonly maxDepth: number; readonly maxNodes: number; readonly maxPaths: number };
  readonly truncated: readonly ('depth' | 'nodes' | 'paths')[];
  readonly anchorLogicalType?: string;         // present only when anchor is present in the requesting namespace
}
```

A `denied` or `unavailable` entry never carries `logicalType`, title, or payload
content beyond its status envelope (P4-D5). `dependentCount` counts only
`present` nodes, so a denied/unavailable cross-namespace node cannot leak into
the impact count. No further expansion past a denied/unavailable namespace
happens — the P4-07 filter ensures its own graph is never loaded, so its
transitive dependents do not appear in any partition.

**Non-goals for this flow (carried forward):**

- Release/deployment manifest ingestion (P4-09) — implemented by the SDLC
  module's `sdlc release-deployment ingest` command (see the new section
  below), not by this read-only impact flow.
- Proxy/alias collision detection and merge (P4-10) — not in scope here.
- A new operator audit script — the impact command flows through the generic
  `vdbDomainModule.createCommands` registration; existing audits cover it.

## 4. Release/deployment manifest ingestion (P4-09)

The release/deployment manifest ingestion command is the SDLC-module-owned
write path for `Release`, `Deployment`, and their `releaseContains` /
`deployedAs` / `builtAs` relationships. It is an atomic declarative
mutation plan submitted to the existing generic core façade
`context.mutationPlans.execute` (per D9 item 4 / P2-D5 /
[`reconciliation-ledger.md`](./reconciliation-ledger.md)). It does **not**
introduce a second, bespoke transaction path.

### 4.1 Entry and inputs

- Command: `sdlc release-deployment ingest --input <manifest-json>` (also
  reachable via `--command-file`). Registered through the generic
  `vdbDomainModule.createCommands` chain in `modules/sdlc/index.mjs`. The
  command supports `--json`, `--dry-run`, `--namespace`, and `--command-file`
  exactly like every other SDLC command.
- The closed JSON-schema envelope (also embedded in the command's
  `inputSchema` and re-checked at parse time) is:

  ```json
  {
    "manifestId": "string (stable, used in idempotency key)",
    "capturedAt": "ISO-8601 UTC string",
    "sourceAuthority": {
      "system": "string",
      "externalId": "string"
    },
    "actorKind": "human|agent|service",
    "actorId": "string",
    "release": {
      "namespace": "string (default = context.namespace)",
      "logicalId": "string",
      "title": "string",
      "summary": "string?",
      "payload": {
        "version": "string (required, non-empty)",
        "status": "draft|published|withdrawn",
        "publishedAt": "ISO-8601 UTC string?",
        "extensions": "object?"
      }
    },
    "contains": [
      { "predicate": "releaseContains", "target": { "namespace": "string", "logicalId": "string" } }
    ],
    "deployments": [
      {
        "logicalId": "string",
        "payload": {
          "environment": "string",
          "status": "planned|running|succeeded|failed|rolled-back|cancelled",
          "externalReferences": [{ "system": "string", "externalId": "string" }],
          "deployedAt": "ISO-8601 UTC string?"
        },
        "deployedRelease": { "namespace": "string", "logicalId": "string" }
      }
    ],
    "builtAs": [
      {
        "source": { "namespace": "string", "logicalId": "string" },
        "target": { "namespace": "string", "logicalId": "string" }
      }
    ]
  }
  ```

- Provenance (`actorKind`/`actorId`/`sourceAuthority`) is required;
  secret-bearing manifest text is rejected by the same `safeText` regex
  the existing `RunIngestionCommands.mjs` uses.

### 4.2 Read boundary

- The manifest is parsed in pure code (no I/O during plan construction).
- Every qualified reference is shape-validated through the existing
  `resolveCrossNamespaceEndpoint`
  (`src/core/relationships/crossNamespacePolicy.ts`, P4-02). A bare
  `string` is rejected with `RELEASE_MANIFEST_REFERENCE_UNRESOLVED`; a
  missing `namespace` or `logicalId` is rejected with the same code.
- Predicate existence is validated against the existing
  `context.relationshipDefinitionResolver.resolve(...)` (the same seam
  `SharedLibraryImpactCommands.mjs:93–101` uses). An unknown predicate is
  rejected with `RELEASE_MANIFEST_PREDICATE_UNDEFINED` **before** the plan
  is submitted — no DB transaction is opened for an unknown predicate.
- No record reads happen before the plan is submitted; the SDLC module
  never receives `StorageProvider`, `StorageProviderTx`, or
  `MutationPlanOperationExecutor` (per `reconciliation-ledger.md`'s
  module-receives-façades-only rule).

### 4.3 Plan and validation

- The plan-builder
  (`modules/sdlc/src/ReleaseDeploymentMutationPlanBuilder.mjs`) produces
  one frozen `MutationPlan` whose `operations` is sorted by `(op, ref)`
  and whose `idempotency` is:

  ```ts
  {
    namespace: <context.namespace>,
    sourceAuthority: <manifest.sourceAuthority.externalId>,
    key: sha256(canonicalJson(validatedManifest))
  }
  ```

- `operations` is an ordered list of:
  - one `create-record` op per top-level record (release + each deployment
    + each unique component/build/code-snapshot/external-dependency that
    the manifest names in `contains[]`/`builtAs[]`); aliases
    `release_main`, `deployment_<index>`,
    `record_<hash(namespace|logicalId)>` make endpoint resolution within
    the plan explicit.
  - one `create-assertion` op per `releaseContains` / `deployedAs` /
    `builtAs` edge in the manifest; aliases `contains_<index>`,
    `deployed_<index>`, `builtAs_<index>`.

- Each `create-assertion` carries:
  - `namespace: assertion.source.namespace` (the assertion's
    source-of-record namespace).
  - `predicate: 'releaseContains' | 'deployedAs' | 'builtAs'`.
  - `category: 'logical' | 'evidentiary'` per the P4-03
    [`domain-model.md`](./domain-model.md) row for that predicate.
  - `definition: { kind: 'namespace-exact', namespace, definitionLogicalId:
    'relationship_definition_sdlc_<predicate>', definitionVersion: 1,
    moduleId: 'sdlc', moduleVersion: '1.0.0' }`.
  - `actor: { kind: <actorKind>, id: <actorId> }` from the manifest
    provenance.
  - `crossNamespace: source.namespace !== target.namespace` (mirrors the
    P4-04 `AssertionInput.crossNamespace` opt-in).

- Determinism: the plan-builder emits operations in sorted order and uses
  deterministic aliases; `MutationPlanService.fingerprintPlan` hashes only
  `{operations}` (per
  `src/core/mutations/MutationPlanService.ts:fingerprintPlan`) so an
  identical canonical payload yields an identical fingerprint across
  calls.
- Validation order: shape validation (`MutationPlanService.validate`) →
  per-op alias resolution → `RelationshipAssertionService.validateShape` →
  DB-level `chk_relationship_assertions_same_namespace` constraint
  (relaxed to permit `cross_namespace = true` with endpoints spanning
  namespaces via migration `033_cross_namespace_assertions.sql`).

### 4.4 Commit boundary

- The plan is committed by exactly one
  `context.mutationPlans.execute(plan)` call. The existing façade (per D9
  item 4 / P2-D5) handles validation, namespace-scoped advisory locking
  in ascending namespace-ID order (the same ascending lock order
  `phases/04/validation.md` documents for
  `CrossNamespaceAssertionCoordinator` applies here through the plan's
  transactional boundary), transaction, rollback,
  idempotency-receipt persistence, and receipt return.
- No `crossNamespaceAssertions.create` call and no
  `relationshipMutations.create` call is made by the SDLC module. This
  preserves P4-04's cross-namespace write path (its own facade,
  `context.crossNamespaceAssertions`) for any code that needs the
  P4-D2/P4-D3 policy + definition gates; this flow does not need them
  because (a) the predicates used here (`releaseContains` / `deployedAs` /
  `builtAs`) are all `crossNamespace: 'allow' | 'inherit'` per
  `domain-model.md`, and (b) the cross-namespace flag on the assertion is
  propagated by `RelationshipAssertionService.createInTransaction` →
  `PostgresRelationshipAssertionRepository.createInTransaction` → SQL
  `cross_namespace = true` (verified before this step at
  `PostgresRelationshipAssertionRepository.ts:43`).
- Records persist through the generic `logical_records` /
  `record_versions` tables; assertions persist through
  `relationship_assertions` with `cross_namespace = true` when endpoints
  span namespaces. The `mutation_idempotency_keys` table (migration
  `022_mutation_plan_idempotency.sql`) holds the durable receipt bound to
  `(namespace, source_authority, idempotency_key)`.

### 4.5 Receipt and recovery

The command returns:

```ts
{
  status: 'ingested' | 'unchanged' | 'conflict' | 'invalid',
  persisted: boolean,
  dryRun: boolean,
  manifestId: string,
  planFingerprint: string,
  operationCount: number,
  aliasReceipts: readonly { ref: string, op: string, resultId: string }[]
}
```

- An identical repeat with the same idempotency key replays the durable
  receipt from `mutation_idempotency_keys` (the receipt's
  `operationReceipts` are replayed verbatim). The `status` is
  `'unchanged'`; the row counts in `logical_records` /
  `record_versions` / `relationship_assertions` are unchanged across the
  repeat. The per-alias `resultId` returned on the replay equals the one
  persisted on the first commit.
- A `MUTATION_PLAN_INVALID` carries `details.reasonCode` in
  `{RELEASE_MANIFEST_INVALID, RELEASE_MANIFEST_REFERENCE_UNRESOLVED,
  RELEASE_MANIFEST_PREDICATE_UNDEFINED}`. A `MUTATION_PLAN_CONFLICT`
  (different canonical payload under the same idempotency key) is
  remapped to `details.reasonCode: RELEASE_MANIFEST_IDENTITY_CONFLICT`
  with the manifest's `manifestId` and the conflict's `planFingerprint`.
- Partial validation failure leaves zero durable side effects: the same
  rollback contract `MutationPlanService.execute` already enforces (no
  record write, no assertion write, no `mutation_idempotency_keys` row,
  no namespace lock held past the unit-of-work boundary). The
  integration test asserts this via row-count equality across
  `logical_records`/`record_versions`/`relationship_assertions`/
  `mutation_idempotency_keys` before vs. after the failed ingestion.
- The four module reason codes flow through `details.reasonCode` on the
  generic `MUTATION_PLAN_INVALID` / `MUTATION_PLAN_CONFLICT` envelopes
  (per the P4-08 `ImpactQueryInputError` precedent — module-local error
  class, not added to `VdbErrorCode`).
- `cross_namespace` column integrity is enforced at the DB level by
  `chk_relationship_assertions_same_namespace` (relaxed by migration
  `033_cross_namespace_assertions.sql` to permit explicitly-marked
  cross-namespace assertions). The current `MutationPlanReceipt` shape
  (`{operationReceipts: [{ref, op, resultId}]}`) does not enumerate
  per-alias `created`/`unchanged` flags; idempotent replays are
  observable by stable `resultId` values across calls and the absence of
  new `mutation_idempotency_keys` rows after the first commit.

### 4.6 Cross-namespace authorization gate (P4-D2/P4-D5)

- `context.mutationPlans.execute(plan)` is the only façade used; no module
  command receives `StorageProviderTx`, a repository handle, or a
  namespace-authorization bypass (per `reconciliation-ledger.md`).
- The cross-namespace posture is governed by the predicate's static
  declaration in `domain-model.md`: `releaseContains` / `builtAs` declare
  `crossNamespace: 'allow'`, `deployedAs` declares
  `crossNamespace: 'inherit'`. The integration test asserts the resulting
  `cross_namespace = true` row for each spanning-namespace edge.
- The P4-D5 disclosure invariants do not apply to this write flow (no
  graph/semantic expansion runs); they govern P4-07's federated traversal
  read path only.

### 4.7 Non-goals for this flow (carried forward)

- Proxy/alias collision detection and merge (P4-10) — not implemented
  here.
- Audit matrix row for release/deployment ingestion (P4-11) — not
  implemented here.
- Promotion of `release` / `deployment` / `component` / `build` out of
  `future-reserved` in `modules/sdlc/module-catalog.json` (P4-03 rule) —
  the integration test seeds records directly via SQL because the
  validator pipeline rejects `future-reserved` schemas.
- A new operator audit script — the new command registers through
  `vdbDomainModule.createCommands` and is covered by the existing
  `audit:module-contracts`, `audit:registry-collisions`, and
  `audit:sdlc-module` audits.
- A new `VdbErrorCode` member — the four module reason codes flow
  through `details.reasonCode` (per P4-08's `ImpactQueryInputError`
  precedent).
- Any `src/core/` edit, any new migration, any new table — the flow
  uses the existing `MutationPlanService` façade and the existing
  `logical_records` / `record_versions` / `relationship_assertions` /
  `mutation_idempotency_keys` tables unchanged.