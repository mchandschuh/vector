# B0037 — Repair stale P9-05 product-intake fixture
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the P9-05 product-intake canonicalization owner after the fresh provider-free
aggregate exposed a stale feature-as-product source fixture. Align the six-input intake
fixture with the exact first-class product contract while preserving direct/command-file
canonical replay, conflict, exact source provenance, mutation-plan rollback, and teardown.

## Observed defect

Fresh P9-05 reproduction seeded `input-product` as `logicalType: "feature"`; B2 failed
with `SDLC_INTAKE_REFERENCE_TYPE_MISMATCH` because bounded intake now correctly requires
an exact product reference. The independent `input-scope` feature remains valid.

## Scope

- Seed `input-product` as `logicalType: 'product'` with valid product payload.
- Build the intake input with an exact product reference.
- Preserve the separate feature scope, policy, requirement, and test-strategy records,
  canonical direct/command-file parity, conflict/stale negatives, rollback, and teardown.

## Explicit non-goals

- Do not weaken BoundedIntakeService product validation or infer product from a feature.
- Do not change intake canonicalization, receipts, relationships, or authority semantics.
- Do not repair later P9-14/P9-15/P9-17 owners here.
- Do not alter unrelated B0030 files.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Migrate P9-05 input-product fixture to exact product identity. | P9-05 owner; B0037 dossier | syntax; focused strict owner; diff check | `B0037-C1: Migrate P9-05 fixture to product identity` |
| C2 | Validate P9-05 canonicalization owner and classify next failure. | B0037/current-task evidence; Phase 09 ledger if required | full strict owner; teardown/absence; exact invariants/use cases | `B0037-C2: Validate P9-05 product intake owner` |

## Status

The stale source fixture was reproduced and C1 migrated `input-product` to exact
first-class product identity while preserving the independent feature scope. Fresh
namespace `p905_157409c7dd3c` passed all invariants/use cases and teardown/absence.
P9-76 remains `STOP_BLOCKED` pending aggregate/live evidence.
