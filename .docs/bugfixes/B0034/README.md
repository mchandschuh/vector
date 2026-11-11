# B0034 — Repair stale P9-09 product composition fixture
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the P9-09 deterministic intake/boundary/default PostgreSQL owner after fresh
aggregate evidence exposed the same pre-B0025 feature-as-product fixture drift repaired
for P9-06. Preserve the exact first-class product service contract while keeping the
composed intake, assumption, relationship, replay/conflict, rollback, and teardown
assertions intact.

## Observed defect

Fresh P9-09 reproduction passed H1 but B1 failed at the exact product-boundary successor
because the owner seeded `logicalType: "feature"` with logical ID `feature.product.*`.
The production lifecycle service requires `logicalType: "product"`; all downstream B2–B6
failures are cascades from the missing product successor.

P9-06/B0032/B0033 already established the approved repair: first-class product identity,
closed product payload (`kind`, `status`, `productBoundary`), and namespaced lifecycle
extensions.

## Scope

- Seed P9-09 with `product.*`, `logicalType: 'product'`, and the exact product payload.
- Rename the owner-local `feature` reference variables/labels where they represent the
  product identity, preserving the separate `input-scope` feature fixture.
- Preserve assumption product refs, governed relationship source, intake composition,
  command-file replay, rejection/readback, rollback, and teardown assertions.

## Explicit non-goals

- Do not relax product type validation or reintroduce feature-as-product compatibility.
- Do not change production services, schemas, relationships, defaults, intake authority,
  or Workflow behavior; B0033 owns the product extension schema repair.
- Do not repair P9-10 or later aggregate owners in this bounded bugfix.
- Do not alter unrelated B0030 files.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Record and migrate the P9-09 stale product fixture/reference. | P9-09 owner; B0034/current-task dossier | syntax; focused strict owner; diff check | `B0034-C1: Migrate P9-09 fixture to product identity` |
| C2 | Validate composed P9-09 PostgreSQL behavior and classify the next failure. | B0034/current-task dossier; Phase 09 ledger if required | full strict owner; teardown/absence; exact invariants/use cases | `B0034-C2: Validate P9-09 product composition owner` |

## Status

The stale fixture was reproduced and C1 migrated the composed owner to first-class
product identity. C2 exposed and repaired owner-only canonical replay and context
forwarding mismatches in N2. Fresh P9-09 namespace `p909_7e9e6c18afa9` passed all
invariants/use cases and teardown/absence. P9-76 remains `STOP_BLOCKED` pending fresh
aggregates.
