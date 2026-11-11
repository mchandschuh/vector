# B0032 — Repair stale P9-06 product-boundary fixture
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the P9-06 exact product-boundary lifecycle owner after the fresh provider-free
aggregate exposed a stale feature-as-product fixture. Align the owner with the approved
B0025 first-class `product` contract without weakening the production type gate or
changing product-boundary lifecycle authority.

## Observed defect

Fresh P9-06 reproduction against a new disposable PostgreSQL fixture passed setup and
teardown but failed the successor path:

```text
SDLC_PRODUCT_BOUNDARY_TYPE_INVALID
Product boundary lifecycle requires an exact product record.
```

The owner seeded `logicalType: "feature"` with logical ID `feature.product.*`, while
`ProductBoundaryLifecycleService` correctly requires `logicalType: "product"`. B0025-C13
and B0025-C14 approved and implemented this exact product-reference migration. The
failure is stale owner-fixture/audit contract drift, not database setup or production
service behavior.

## Scope

- Seed P9-06 with a first-class `product` record and `product.*` identity.
- Update the owner’s current-version/count/teardown labels to the product identity.
- Preserve all successor, provenance, stale-CAS, idempotency, repo-less, and teardown
  assertions.
- Record fresh disposable-fixture evidence before changing the Phase 09 failure
  classification.

## Explicit non-goals

- Do not relax `ProductBoundaryLifecycleService` to accept feature-as-product records.
- Do not silently migrate persisted feature records or add a compatibility branch.
- Do not change schemas, migrations, production lifecycle behavior, Workflow authority,
  or live-provider evidence.
- Do not repair later P9-09/P9-10 owners in this bounded step; they are separate follow-up
  work after P9-06 is proven.
- Do not alter unrelated B0030 files.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Record and repair the stale P9-06 first-class product fixture. | P9-06 owner; B0032/current-task dossier | focused strict P9-06 owner; syntax; diff check | `B0032-C1: Migrate P9-06 fixture to product identity` |
| C2 | Reclassify the repaired P9-06 evidence and identify the next aggregate owner. | B0032/current-task dossier; Phase 09 ledger if required | fresh owner teardown/absence; focused/static checks | `B0032-C2: Validate P9-06 product lifecycle owner` |

## Status

The stale fixture was reproduced and C1 repaired the exact first-class product identity
and payload shape (`kind`, `status`, and closed `productBoundary`). C2 passed the fresh
strict P9-06 owner with PostgreSQL teardown/absence. P9-76 remains `STOP_BLOCKED` on the
remaining aggregate failures and missing live promotion evidence.
