# B0035 — Repair bounded intake product reference migration
## STATUS: IMPLEMENTATION_COMPLETED

## Objective

Repair the P9-09 bounded intake service after the fresh composed owner reached B4 and
rejected a first-class product reference with `SDLC_INTAKE_REFERENCE_TYPE_MISMATCH`.
Complete the B0025 exact-product migration for bounded intake without broadening intake
authority or changing its supplied-reference-only semantics.

## Observed defect

After B0034 migrated the P9-09 product fixture and B1–B3 passed, B4 failed:

```text
SDLC_INTAKE_REFERENCE_TYPE_MISMATCH
The product reference must identify feature.
```

`BoundedIntakeService` still declares `SOURCE_TYPES.product: ['feature']`, and its unit
fixtures use a feature record as the product reference. This contradicts B0025-C13/C14,
which require exact first-class product references and reject feature-as-product paths.

## Scope

- Require `logicalType: 'product'` for bounded intake's `product` reference.
- Update bounded intake unit fixtures and descriptions to distinguish product identity
  from the independent feature/work-item scope input.
- Preserve repository, scope, policy, requirement, test-strategy, criterion, human
  attribution, canonical replay/conflict, mutation-plan, and no-Workflow boundaries.
- Rerun P9-09 after the service migration with fresh teardown evidence.

## Explicit non-goals

- Do not accept feature-as-product compatibility or silently reclassify records.
- Do not broaden raw intake into product/requirement/architecture inference.
- Do not change P9-09 relationship/default authority or P9-76 gates.
- Do not repair P9-10 or later aggregate owners here.
- Do not alter unrelated B0030 files.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Migrate bounded intake product references and tests to exact product identity. | BoundedIntakeService; bounded intake unit tests; B0035 dossier | focused intake unit tests; typecheck; syntax; diff check | `B0035-C1: Require product identity in bounded intake` |
| C2 | Validate P9-09 after the intake migration and classify the next owner. | B0035/current-task evidence; Phase 09 ledger if required | fresh full P9-09 owner; teardown/absence; exact invariants/use cases | `B0035-C2: Validate bounded intake product composition` |

## Status

The stale service gate was reproduced and C1 migrated bounded intake product references
to exact `product` identity. Focused bounded-intake tests/typecheck passed, and fresh
P9-09 namespace `p909_7e9e6c18afa9` passed the full composed owner after the repair.
P9-76 remains `STOP_BLOCKED` pending aggregates.
