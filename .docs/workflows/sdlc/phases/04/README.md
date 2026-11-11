# Phase 04 — Cross-Repository Operation

**Status:** Proposed design; no Phase 04 runtime capability exists today.
**Parent:** [SDLC implementation plan](../../plan.md) §9 · [research roadmap](../../sdlc_deep_research.md#184-phase-4-cross-repository-operation)
**Predecessors:** [Phase 01 — Minimal Useful Topology](../01/README.md),
[Phase 02 — Traceability and Evidence](../02/README.md),
[Phase 03 — Temporal Correctness](../03/README.md)
**Owner:** [Phase 04 implementation todo](./todo.md)

## Purpose

Phase 04 extends Vector's single-namespace graph to cross-repository operation. It
adds explicit, governed, authorization-ready cross-namespace assertions; a
multi-repository `WorkspaceSnapshot`; shared-library/component impact behavior; and
release/deployment tracking — without making namespace *installation* equivalent to
namespace *isolation*. Namespace-qualified references, cross-namespace policy
evaluation, and partial/unknown-availability disclosure are the load-bearing
invariants of this phase.

## Current-source reconciliation

Phase 04 is additive to existing seams, not a replacement of them. Before any
implementation item proceeds, reconcile its design against the actual current
contracts named in [reconciliation-ledger.md](./reconciliation-ledger.md):
`RelationshipService`/`RelationshipMutationCoordinator` (same-namespace direct writes
today), `RelationshipAssertionService` (Phase 02 append-only assertions, Phase 03
canonical temporal segments), the module/namespace loader (namespace is currently
logical-isolation only, not an authorization boundary), and `SnapshotCaptureService`
(single-repository capture only, per Phase 02). A "qualified DTO" already exists in
places for future compatibility, but no code path may execute a cross-namespace write
or an authorization-scoped traversal until its Phase 04 adapter lands.

## Non-negotiable ownership boundary

| Core platform owns | SDLC module owns |
| --- | --- |
| `QualifiedLogicalRef` primitive; generic `CrossNamespacePolicy` evaluation seam (`canCreate`/`canTraverse`); cross-namespace assertion creation transaction; namespace-pair authorization-decision plumbing; partial/unknown-availability envelope shape; generic federated traversal authorization filter | SDLC cross-namespace relationship-type definitions (`dependsOn`, `requires`, `implements`, `builtAs`, `deployedAs`, `compatibleWith`, `providedBy`, `consumes`, `releaseContains`); `Component`, `ExternalDependency`, `Release`/`Deployment`, `WorkspaceSnapshot` record schemas; repository alias/proxy records and their reconciliation; SDLC-specific shared-library impact query; SDLC audit rules for collision/disclosure/proxy-dedupe |

No production code under `src/core/` may switch on `sdlc`, a specific namespace ID, or
an SDLC logical type/predicate. Cross-namespace policy decisions are evaluated through
the same generic seam used by any conforming module.

## Artifact map

**Not yet written:** `domain-model.md`, `interfaces.md`, `persistence.md`,
`migrations.md`, `data-flows.md`, `commands.md`, `examples.md`, `validation.md`,
`audit-matrix.md`, and `test-plan.md` are linked below as target filenames for their
owning `todo.md` row (`P4-02`–`P4-11`) to create. Each corresponding
[steps/](./steps/README.md) prompt writes its document as its own numbered "Design"
delivery step before implementing anything. Do not treat a link below as proof that
the document exists; check the row's status in [todo.md](./todo.md) first.

| Document | Purpose |
| --- | --- |
| [decisions.md](./decisions.md) | `P4-D#` decision drafts pending root decision-log adoption |
| [reconciliation-ledger.md](./reconciliation-ledger.md) | Current-seam → future-adapter mapping and fail-closed disposition |
| [domain-model.md](./domain-model.md) | New records, relationship types, identity and authorization semantics |
| [interfaces.md](./interfaces.md) | `QualifiedLogicalRef`, `CrossNamespacePolicy`, service/façade contracts, ownership |
| [persistence.md](./persistence.md) | Durable tables/projections, indexes, migration and legacy handling |
| [migrations.md](./migrations.md) | Physical DDL, indexes, replay, health, and rollback appendix |
| [data-flows.md](./data-flows.md) | Cross-namespace assertion, federated traversal, workspace snapshot, and proxy/alias flows |
| [commands.md](./commands.md) | CLI grammar, normalized inputs, output/error contracts |
| [examples.md](./examples.md) | Canonical qualified-ref, cross-namespace link, and availability envelopes |
| [validation.md](./validation.md) | Authorization/disclosure invariants, collision handling, partial/unknown-availability rules |
| [audit-matrix.md](./audit-matrix.md) | Stable Phase 04 audit rules and ownership |
| [test-plan.md](./test-plan.md) | Unit/integration/gold-fixture coverage and phase gate evidence plan |
| [todo.md](./todo.md) | Authoritative ordered implementation checklist and phase gate |
| [steps/README.md](./steps/README.md) | Per-step agent-executable implementation prompts |

## Reading and implementation order

Read this overview, then [decisions](./decisions.md) and
[reconciliation-ledger](./reconciliation-ledger.md) before treating any interface,
persistence, or command snippet as implementable. Next read
[domain-model](./domain-model.md) and [interfaces](./interfaces.md); then
persistence/migrations, flows, commands/examples; then validation and the audit
matrix (the highest-risk area, per the phase gate below); finally use the test-plan
and todo documents as the completion ledger. The [steps/](./steps/README.md) package
turns each todo row into a standalone agent prompt and must not be treated as an
independent source of scope — it only executes what the design documents already
specify.

## In scope

1. `QualifiedLogicalRef` (`namespace`, `logicalId`, optional `versionId`) as the only
   form of public cross-namespace reference; bare IDs remain local-only shorthand.
2. `CrossNamespacePolicy.canCreate`/`canTraverse` evaluated against both endpoint
   namespaces' loaded applicable modules before any cross-namespace write or
   traversal.
3. Cross-namespace relationship assertions with explicit authority/provenance,
   created inside one transaction after both namespace policies permit the pair.
4. `WorkspaceSnapshot` generalizing Phase 02's single-repository snapshot to bind
   immutable revisions/digests for every participating repository plus
   dirty/configuration/toolchain data.
5. New SDLC records: `Component`, `ExternalDependency`, `Release`/`Deployment`,
   repository aliases/proxies, and authorization/source-authority metadata.
6. New SDLC relationship types: cross-namespace `dependsOn`/`requires`/`implements`,
   plus `builtAs`, `deployedAs`, `compatibleWith`, `providedBy`, `consumes`,
   `releaseContains`.
7. CLI capabilities: namespace-qualified resolution, explicit cross-namespace
   relationship creation, authorized federated traversal, multi-repository snapshot
   capture, shared-library impact query, release/deployment manifest ingestion,
   proxy/alias reconciliation, and partial-availability reporting.
8. Authorization-safe disclosure: existence/type/title disclosure is restricted before
   any graph or semantic expansion; unavailable namespaces return a structured
   partial/unknown status, never false absence.

## Explicitly deferred

- Broad cross-organization RDF federation, unless a concrete integration requires it.
- Relationship-aware derived retrieval documents and their invalidation watermarks
  (Phase 5).
- Semantic-link proposals, hybrid reranking, learned retrieval, cached context
  summaries (Phase 5).
- Any weakening of Phase 02 exact-evidence scope or Phase 03 temporal/carry-policy
  guarantees; a cross-namespace assertion is still subject to Phase 03 carry-policy
  execution once that phase is available for the owning predicate.

## Phase gate

The phase is complete only when a fixture proves all of the following without
information leakage:

1. a public cross-namespace reference is always namespace-qualified; a bare local ID
   is never accepted as a cross-namespace endpoint;
2. a cross-namespace relationship write is rejected unless both endpoint namespaces'
   applicable modules and the governing relationship-type definition permit the pair;
3. `WorkspaceSnapshot` reproduces exact revisions/digests for every participating
   repository, including at least one dirty repository;
4. a shared-library/component impact query returns correct, deterministic results
   across a three-repository fixture (service, UI, shared library);
5. authorized versus unauthorized traversal is distinguishable and an unauthorized
   traversal discloses no existence/type/title information beyond policy;
6. an unavailable external namespace returns a structured partial/unknown status, not
   a false absence, and never silently disappears from a result set;
7. namespace collision and duplicated shared-library proxy detection are deterministic
   and only mergeable through an auditable operation; and
8. every fixture's setup/teardown is proven, including namespace-absence checks after
   cleanup.
