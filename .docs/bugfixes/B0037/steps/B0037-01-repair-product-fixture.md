# B0037-01 — Record and repair the P9-05 product fixture

## Contract

The P9-05 bounded intake owner supplies six exact records. `input-product` must resolve
to first-class `product`; `input-scope` remains a feature scope record and is not product
identity.

## Required implementation

- Change `buildInput()` product type from feature to product.
- Seed `input-product` with `kind: 'digital'`, `status`, and a complete closed product
  boundary.
- Preserve all exact references and receipt/canonicalization/rollback assertions.

## Required validation

```bash
node --check scripts/test/phase9_p9_05_product_intake_canonicalization_and_source_idempotency_test.js
npm run typecheck -- --pretty false
git diff --check
```

## Status

Proven as a fixture-only repair; fresh owner evidence is recorded by B0037-02.
