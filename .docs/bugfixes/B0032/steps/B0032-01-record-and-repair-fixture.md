# B0032-01 — Record and repair the P9-06 product fixture

## Contract

P9-06 must exercise the public product-boundary lifecycle command against the exact
first-class `product` record contract selected by B0025. The owner must not use a
legacy `feature` record as a product substitute.

## Reproduction

```bash
node --import tsx scripts/test/phase9_p9_06_exact_product_boundary_lifecycle_test.js --strict <explicit disposable DB args>
```

Observed after fresh setup:

- H1 and B1 passed;
- B2 failed `SDLC_PRODUCT_BOUNDARY_TYPE_INVALID`;
- B3/N1/N2 consequently failed with the same type-invalid result;
- T1/T2 passed and fixture absence was verified.

## Required implementation

- Rename the owner fixture identity from `feature.product.*` to `product.*`.
- Seed the record with `logicalType: 'product'`.
- Seed the closed product payload with `kind: 'digital'`, `status: 'draft'`, and
  `productBoundary`; do not carry the legacy feature-only extension field.
- Keep all input refs, successor-history assertions, current-version queries, and
  teardown checks bound to the same exact product identity.

## Required validation

```bash
node --check scripts/test/phase9_p9_06_exact_product_boundary_lifecycle_test.js
npm run typecheck -- --pretty false
git diff --check
```

The focused owner must additionally pass all declared P9-06 invariants/use cases and
verify disposable PostgreSQL teardown/absence.

## Status

Proven as an owner-fixture repair. Fresh owner validation is recorded by B0032-02.
