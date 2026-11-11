# B0035-01 — Require product identity in bounded intake

## Contract

The bounded intake `product` input must resolve to an exact current `product` record.
The separate `scope` input may remain a `feature` or `work-item`; intake does not infer
or convert scope into product identity.

## Required implementation

- Change `SOURCE_TYPES.product` from `['feature']` to `['product']`.
- Update source descriptions/errors to say product where the field means product identity.
- Update the bounded intake unit fixture's product reference to `logicalType: 'product'`.
- Preserve negative cross-namespace/actor/criterion/conflict/replay tests.

## Required validation

```bash
npm test -- --run modules/sdlc/tests/unit/BoundedIntakeService.test.ts
npm run typecheck -- --pretty false
git diff --check
```

## Status

Proven: focused bounded-intake unit tests, typecheck, syntax, and diff checks passed;
full P9-09 evidence is recorded by B0035-02.
