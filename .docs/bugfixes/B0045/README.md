# B0045 — Align P9-04 compatibility audit with first-class product migration
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Repair the stale P9-04 static compatibility assertion exposed by the fresh provider-free
aggregate without weakening feature compatibility or the exact first-class product contract.

## Observed defect

Fresh provider-free aggregate `audit-log-all-1790873242-4170360` selected 173 owners and
completed with 170 passed, 1 failed, 2 blocked, exit 1. The sole failed owner was
`audit.phase9.p9-04-product-boundary-representation` at B3. B3 still required both P8-02
`input-product` and `input-scope` to use minimal feature payloads.

B0040 intentionally migrated `input-product` to exact `product` while preserving
`input-scope` as the independent minimal `feature`. P9-D01 requires that distinction:
feature-as-product is rejected, while feature remains backward-compatible as a distinct
capability/scope type.

## Scope

- Update only the P9-04 static source-compatibility assertions and descriptions.
- Prove P8-02 uses exact `product` for the product reference and retains a minimal distinct
  feature scope.
- Preserve the existing feature schema and `contains`/`decomposes` endpoint/carry-policy checks.
- Rerun the strict P9-04 owner and the fresh provider-free aggregate.

## Explicit non-goals

- Do not restore feature-as-product compatibility.
- Do not alter P8-02, product/feature schemas, relationships, services, persistence, Workflow,
  live providers, or promotion authority.
- Do not treat static P9-04 evidence as a substitute for the P8-02 PostgreSQL owner.

## Numbered delivery plan

| Commit | Purpose | Affected files | Required evidence | Intended subject |
| --- | --- | --- | --- | --- |
| C1 | Align P9-04 compatibility checks with exact product plus distinct feature scope. | P9-04 owner; B0045/current-task evidence | strict P9-04; manifest/matrix; syntax; diff check | `B0045-C1: Align P9-04 product compatibility audit` |
| C2 | Revalidate the provider-free aggregate and classify permitted blocks. | B0045/current-task evidence | fresh strict provider-free aggregate; teardown/absence | `B0045-C2: Validate P9-04 aggregate correction` |

## Status

The aggregate and direct strict owner reproduced the stale source assertion. C1 aligned only
the P9-04 audit with P9-D01/B0040; focused evidence passed all four invariants plus
manifest/matrix, syntax, and diff checks. C2 aggregate `audit-log-all-1790873854-13355`
selected 173 owners and completed with 171 passed, 0 failed, and 2 documented live-dependent
blocks. P9-04 passed all four invariants in aggregate. Strict exit was 1 because blocked owners
remain fail-closed. Teardown proved
`container_absent=true data_absent=true evidence_absent=true`.