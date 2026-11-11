# B0040 — Repair stale P8/P9 product fixtures on Workflow trust paths
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the remaining provider-free fixture drift in P8 bounded intake and the P9-40–P9-42
Workflow trust-path owners. Preserve exact product validation, readiness, queue/claim/session
authority, and all fail-closed assertions.

## Observed defect

The fresh provider-free aggregate `audit-log-all-1790870811-4071543` selected 173 owners and
completed with 165 passed, 6 failed, 2 blocked, exit 1, with teardown verified. The repaired
B0038/B0039 product owners passed. Remaining fixture failures included:

- P8-02 seeds `input-product` as `logicalType: 'feature'` and supplies a feature-shaped
  payload, so bounded intake rejects the product reference before durable provenance.
- P9-40/P9-41/P9-42 seed `product.*` identities as `feature` records. The exact repository-
  bound readiness provider returns `not-ready`, so queue/claim/manifest/session assertions
  cascade into null/undefined errors.

These are stale audit fixtures, not reasons to broaden product compatibility or weaken
Workflow fail-closed behavior.

## Scope

- Migrate P8-02 `input-product` to first-class `product` with `kind`, `status`, and closed
  `productBoundary`, preserving the independent feature scope record.
- Migrate P9-40/P9-41/P9-42 product fixtures to `logicalType: 'product'` with valid payload,
  preserving exact references and all Workflow/session/authority assertions.
- Rerun the four owners on a fresh disposable PostgreSQL fixture and verify teardown/absence.

## Explicit non-goals

- Do not accept feature-as-product references or weaken BoundedIntakeService/readiness gates.
- Do not change Workflow queue/claim/lease/session authority, production product services,
  schemas, migrations, live providers, or agent authority.
- Do not classify semantic-search, P9-63, or live-required failures in this item.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Migrate P8-02 and P9-40–P9-42 product fixtures. | Four audit owners; B0040/current-task dossier | syntax; focused fresh PostgreSQL owners; teardown/absence; diff check | `B0040-C1: Align P8 and P9 Workflow product fixtures` |
| C2 | Reclassify the aggregate after fixture repair. | B0040/current-task evidence; Phase 09 ledger if required | fresh provider-free aggregate and exact remaining queue | `B0040-C2: Validate Workflow product fixture repairs` |

## Status

The fixture repairs were implemented in B0040-C1. Fresh focused validation passed P8-02 and
P9-63; P9-40/P9-41/P9-42 reached exact product readiness but exposed the separate B0043
canonical tool-description defect. B0040 remains implementation-complete but unproven for
those three owners until B0043-C1 is validated. P9-76 remains `STOP_BLOCKED`.