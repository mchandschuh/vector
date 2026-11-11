# B0045-01 — Align P9-04 compatibility audit

## Contract

P9-04 compatibility evidence must prove that P8 retains valid feature usage as a distinct
scope/capability record while its product reference uses exact first-class `product`. It must
not require or admit feature-as-product behavior.

## Required implementation

- Replace the stale two-feature-payload source assertion with exact product/feature reference
  checks and the preserved minimal `input-scope` feature payload.
- Keep the existing feature relationship endpoint and carry-policy checks unchanged.
- Keep P9-04 static scope explicit; do not claim PostgreSQL behavior from source inspection.

## Required validation

```bash
npm run audit:phase9-p9-04-boundary
npm run check:audit-manifest
npm run check:phase9-p9-04-matrix
node --check scripts/test/phase9_p9_04_product_boundary_representation_test.js
git diff --check
```

Then rerun the strict provider-free aggregate and verify wrapper teardown/absence.

## Evidence

- Focused strict P9-04 passed H1/B1/B2/B3/B4/N1/T1 and all four invariants.
- Manifest and P9-04 matrix ownership checks, syntax, and diff checks passed.
- Provider-free aggregate `audit-log-all-1790873854-13355`: 173 selected, 171 passed,
  0 failed, 2 documented live-dependent blocks, strict exit 1.
- Aggregate P9-04 passed all four invariants; wrapper teardown and direct checks proved
  container/data/evidence absence.