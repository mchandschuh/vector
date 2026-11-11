# B0038 — Repair stale P9-14 through P9-66 product fixtures
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the next provider-free Phase 09 aggregate blockers caused by audit fixtures that
still use the pre-B0025 feature-as-product contract or omit required first-class product
payload fields. Preserve the production exact-product gates and all owner assertions.

## Observed defect

The fresh provider-free aggregate `audit-log-all-1790805446-3694435` completed with
173 selected owners, 154 passed, 17 failed, 2 blocked, and exit 1. The earliest
non-exempt failures included these fixture errors:

- P9-14/P9-17/P9-65: first-class `product` records omitted required `payload.kind`
  and/or a complete `productBoundary`.
- P9-15/P9-37/P9-56/P9-58/P9-59/P9-66: owners still seeded `feature` records as
  products, so exact product-reference gates rejected them.
- P9-23: the same product migration was stale, and its owner-local rollback fixture
  also used an invalid `external-reference` payload shape.
- P9-36: the product identity was correct but its payload omitted required `kind`.

These are audit-fixture contract defects. B0025-C13/C14 and B0032–B0037 establish the
approved first-class product identity; production validation must not be weakened.

## Scope

- Migrate the affected owner fixtures to `logicalType: 'product'` and `product.*`
  identities where the record represents a product.
- Add the required product `kind`, `status`, and closed `productBoundary` payload.
- Preserve independent feature/scope records, exact references, assertions, teardown,
  and owner non-goals.
- Repair only the P9-23 owner-local invalid external-reference rollback payload exposed
  after its product fixture is corrected.

## Explicit non-goals

- Do not relax production product-reference or schema validation.
- Do not change production services, schemas, migrations, relationships, Workflow
  authority, agent authority, or provider/live behavior.
- Do not modify P9-40–P9-42, semantic-search, P9-63, or live-agent owners in this item.
- Do not claim P9-76/P9-80 promotion from focused owner evidence.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Repair stale first-class product fixtures and the P9-23 owner-local rollback payload. | P9-14, P9-15, P9-17, P9-23, P9-36, P9-37, P9-56, P9-58, P9-59, P9-65, P9-66 owners; B0038/current-task dossier | strict focused owners; syntax; diff check | `B0038-C1: Align Phase 09 product audit fixtures` |
| C2 | Validate the repaired owners and reclassify the next earliest aggregate blockers. | B0038/current-task dossier; Phase 09 ledger only if fresh evidence requires it | focused PostgreSQL owners with teardown/absence; aggregate revalidation | `B0038-C2: Validate Phase 09 product fixture repairs` |

## Status

The aggregate reproduction is complete and the fixture-only root cause is established.
B0038-C1 changed the eleven owner fixtures and passed syntax/diff checks. Fresh focused
PostgreSQL validation passed P9-36, P9-37, and P9-56; B0039-C2 subsequently passed
P9-14, P9-15, P9-17, P9-23, P9-58, P9-59, P9-65, and P9-66 on a fresh fixture after
the relationship-contract repair. The dependent owner teardown/absence checks passed.

P9-76 remains `STOP_BLOCKED` until the dependent owner repairs, fresh provider-free and
explicit-live aggregates, current aggregate-owned live test-planner evidence, and the
promotion gates pass.