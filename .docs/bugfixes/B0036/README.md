# B0036 — Repair stale P9-10 interaction-profile product fixture
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the P9-10 presentation-only interaction-profile PostgreSQL owner after the fresh
aggregate failure exposed a stale feature-as-product seed. Align the fixture with the
B0025 exact product migration while preserving interaction-profile semantic isolation,
human authority, replay/successor/CAS, and teardown contracts.

## Observed defect

The P9-10 owner seeds `logicalType: "feature"` with logical ID `feature.product.*`,
then invokes `InteractionProfileLifecycleService`, which correctly requires an exact
current `product` record. The resulting product validation failure cascades through the
profile lifecycle assertions. This is owner-fixture drift, not a production interaction
profile authority decision.

## Scope

- Seed P9-10 with `product.*`, `logicalType: 'product'`, and valid product payload
  (`kind`, `status`, `productBoundary`).
- Preserve the requirement record and all presentation-only profile assertions.
- Preserve no Workflow/model/tool authority and teardown/absence checks.

## Explicit non-goals

- Do not relax `InteractionProfileLifecycleService` to accept feature-as-product.
- Do not change interaction-profile schema/service authority, semantic relationship rules,
  or P9-10 production behavior beyond the stale fixture.
- Do not modify P9-76 gates, live evidence, or unrelated B0030 files.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Record and migrate P9-10 product fixture to exact product identity. | P9-10 owner; B0036/current-task dossier | syntax; focused strict owner; diff check | `B0036-C1: Migrate P9-10 fixture to product identity` |
| C2 | Validate the P9-10 owner and classify the next aggregate failure. | B0036/current-task evidence; Phase 09 ledger if required | full strict owner; teardown/absence; exact invariants/use cases | `B0036-C2: Validate P9-10 interaction profile owner` |

## Status

The stale fixture was reproduced and C1 migrated the P9-10 owner to exact product
identity and payload. Fresh namespace `p910_053d48ba8db6` passed all invariants/use cases
and teardown/absence. P9-76 remains `STOP_BLOCKED` pending fresh aggregates.
