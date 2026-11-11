# Phase 03 Current-Source Reconciliation Ledger

This ledger replaces illustrative Phase 03 interfaces with current extension seams.
Every listed route remains **fail-closed for temporal input** until its owning later
item installs a core lifecycle adapter in the same root transaction.

| Route / current seam | Source | Visibility | Future adapter / owner | Transaction and lock owner | Pre-migration disposition | Compatibility |
| --- | --- | --- | --- | --- | --- | --- |
| Record successor | `RecordService.updateInTransaction` | Core-only composition seam | Core lifecycle transaction service (P3-06) | Lifecycle service; namespace → logical record → segment → projection | `TEMPORAL_ROUTE_UNAVAILABLE` before successor write | Existing unoptioned update unchanged |
| Plan record/direct/assertion composition | `PostgresMutationPlanOperationExecutor` | Internal core adapter | Lifecycle-plan adapter (P3-06) | Existing plan UOW until lifecycle replaces route | `TEMPORAL_ROUTE_UNAVAILABLE` for temporal plan input | Existing non-temporal plans unchanged |
| Direct governed relationship | `RelationshipMutationCoordinator.createInTransaction` | Core-only composition seam | Lifecycle relationship adapter (P3-06) | Lifecycle service total lock order | `TEMPORAL_ROUTE_UNAVAILABLE` for temporal inheritance | Existing direct authoring unchanged |
| Append-only assertion | `RelationshipAssertionService.createInTransaction` | Core-only composition seam | Canonical assertion-segment adapter (P3-06/P3-10) | Lifecycle service total lock order | `TEMPORAL_ROUTE_UNAVAILABLE` for temporal inheritance | Phase 02 authored assertions stay append-only |
| Import/replay | `JsonlTransferService.import` | Public generic facade | Temporal transfer adapter (P3-13) | One transfer transaction, then lifecycle rules | Reject temporal header as unavailable | Phase 02 v2 remains accepted |
| Module candidate validation | `ProposedMutation` / `DomainValidationRunner` | Read-only module contract | `record-update-transition` candidate (P3-09) | Core owns tx; validator gets read-only view | No temporal candidate exists yet | Existing operations unchanged |
| Command facades | `VdbCommandContext`; `createContext` | Public generic facade | `lifecycle`, `temporalQueries`, `currentProjections` (P3-16) | Services own transactions, never modules | No temporal command routing | Legacy commands unchanged |
| Migration inventory | `POSTGRES_MIGRATION_INVENTORY` through `022` | Core storage inventory | Additive 023–027 inventory (P3-10) | Migration installer advisory lock | No temporal tables/route | Applied migrations immutable |

## Boundary rules

- Proposed DTO sketches in `interfaces.md` are not copied as public transaction APIs.
- Modules receive only generic façades and immutable validation candidates; they never
  receive `StorageProviderTx`, a temporal repository, clock, or lifecycle writer.
- A route becomes temporal-enabled only after its named future adapter has the lifecycle
  root transaction and returns a temporal receipt.