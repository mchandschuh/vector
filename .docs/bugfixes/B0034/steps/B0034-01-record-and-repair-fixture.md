# B0034-01 — Record and repair the P9-09 product fixture

## Contract

P9-09 must compose public intake, exact product-boundary successor, attributed default,
governed relationship, and rollback paths over a first-class product record. The owner
must not use a feature record as a product identity.

## Required implementation

- Replace the P9-09 product fixture identity with `product.${suffix}` and
  `logicalType: 'product'`.
- Add product `kind: 'digital'` and retain `status`/closed boundary payload.
- Update the owner-local product reference variable and all downstream command/query
  uses; preserve the independent `input-scope` feature fixture.

## Required validation

```bash
node --check scripts/test/phase9_p9_09_deterministic_intake_boundary_default_postgresql_proof_test.js
npm run typecheck -- --pretty false
git diff --check
```

## Status

Proven as the first P9-09 owner-fixture repair; B0034-02 records the full composed owner
validation and later canonical replay correction.
