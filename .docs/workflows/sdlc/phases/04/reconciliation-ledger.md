# Phase 04 Current-Source Reconciliation Ledger

This ledger maps the current seams that Phase 04 extends to their future
cross-namespace/federated adapters, following the format proven in
[Phase 03's reconciliation ledger](../03/reconciliation-ledger.md). Every listed route
remains **fail-closed for cross-namespace input** until its owning future item
installs the named adapter in the same root transaction. It is not implementable
until this table is reconciled with the actual current contracts at implementation
time, since source may have moved since this document was written.

| Route / current seam | Source | Visibility | Future adapter / owner |
| --- | --- | --- | --- |
| Same-namespace direct relationship write | `RelationshipMutationCoordinator.createInTransaction` (`src/core/relationships/RelationshipMutationCoordinator.ts`) | Core-only composition seam | `CrossNamespacePolicy`-gated cross-namespace assertion adapter (P4-04) |
| Relationship persistence and CRUD | `RelationshipService` (`src/core/storage/RelationshipService.ts`) | Core-only composition seam | Qualified-endpoint resolution helper called before assertion creation (P4-04) |
| Append-only relationship assertion | `RelationshipAssertionService` (`src/core/assertions/RelationshipAssertionService.ts`) | Core-only, domain-neutral facade | Cross-namespace assertion creation reuses this facade with qualified endpoints and explicit authority provenance (P4-04) |
| Namespace/module installation and loading | `ModuleInstallationService`, `ModuleLoader`, `ModuleRegistry` (`src/core/modules/`) | Core-only composition seam | `CrossNamespacePolicy` evaluation reads each namespace's loaded applicable modules through the existing registry read path; no new loader capability required (P4-02/P4-04) |
| Single-repository snapshot capture | `SdlcSnapshotCaptureProvider` / `SnapshotCaptureService` (`modules/sdlc/src/`) | Module-private collaborator | `WorkspaceSnapshot` composition adapter calls this provider once per participating repository and binds results under one workspace record (P4-05) |
| Bounded graph traversal | `traverseGraph` core traversal service (Phase 01 §7) | Core-only, domain-neutral facade | Federated traversal authorization filter wraps this service, applying `CrossNamespacePolicy.canTraverse` per qualified node before expansion (P4-04/P4-11) |
| Command routing and context | `VdbCommandContext`, `ContextFactory` (`src/core/cli/`) | Public generic facade | New generic façades: `crossNamespacePolicy`, `workspaceSnapshots`, `federatedTraversal` (P4-07) |
| Migration inventory | `POSTGRES_MIGRATION_INVENTORY` (current through Phase 03's assigned range) | Core storage inventory | Additive Phase 04 migration numbers for qualified-ref indexes, workspace snapshot tables, and proxy/alias tables (P4-05) |

## Pre-migration disposition and compatibility

| Route | Pre-migration disposition | Compatibility |
| --- | --- | --- |
| Direct relationship write | `CROSS_NAMESPACE_ROUTE_UNAVAILABLE` before any cross-namespace endpoint write | Existing same-namespace direct authoring unchanged |
| Relationship persistence | Endpoint resolution rejects a bare ID crossing a namespace boundary | Existing same-namespace reads/writes unchanged |
| Relationship assertion | No cross-namespace-flagged assertion exists yet | Phase 02/03 assertion identity, append-only, and captured-policy guarantees preserved unchanged |
| Module installation/loading | Cross-namespace policy evaluation is unavailable; any cross-namespace write fails closed | Existing single-namespace installation/reload/upgrade/rollback behavior unchanged |
| Snapshot capture | `WorkspaceSnapshot` write is rejected if any participating repository's capture is incomplete or fails Phase 02 verification | Existing single-repository `Snapshot` capture, verification, and dirty/clean semantics unchanged |
| Graph traversal | Cross-namespace expansion is not attempted; traversal remains bounded to the current namespace | Existing same-namespace traversal depth/node/path caps and cycle protection unchanged |
| Command routing | No cross-namespace command routing exists; commands requiring it fail closed with a stable error | Existing command routing, help, and legacy command behavior unchanged |
| Migration inventory | No Phase 04 tables/routes exist before migration | Applied migrations remain immutable; Phase 04 migrations are additive only |

## Boundary rules

- Proposed DTO sketches in [interfaces.md](./interfaces.md) are not copied as public
  transaction APIs until reconciled against the actual current seam listed above.
- Modules receive only generic façades and immutable validation candidates; they
  never receive `StorageProviderTx`, a namespace-authorization bypass, or a raw
  cross-namespace repository handle.
- A route becomes cross-namespace-enabled only after its named future adapter has the
  root transaction and returns a stable receipt or a structured
  denied/unavailable/collision envelope.
- Namespace *installation* (a module being installed and loaded in a namespace) is
  never treated as namespace *isolation* (an authorization boundary). Every
  cross-namespace route must explicitly evaluate `CrossNamespacePolicy` rather than
  relying on the absence of a cross-namespace write path as an implicit control.
- Any adapter introduced by this ledger must remain domain-neutral in
  `src/core/`; SDLC-specific cross-namespace predicates and their permission
  declarations live in `modules/sdlc/schemas/definitions/relationships/`.
