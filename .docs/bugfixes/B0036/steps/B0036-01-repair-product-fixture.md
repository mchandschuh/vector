# B0036-01 — Record and repair the P9-10 product fixture

## Contract

The interaction-profile lifecycle operates on one exact current first-class product.
The profile is presentation-only and must not create semantic product dependencies,
Workflow state, agent profiles, model/tool authority, or readiness mutation.

## Required implementation

- Replace `feature.product.*`/`logicalType: 'feature'` with `product.*`/`logicalType: 'product'`.
- Seed `kind: 'digital'`, `status: 'draft'`, and the closed product boundary.
- Preserve all profile preference, replay, successor, authority-negative, stale-CAS,
  read-after-rejection, and teardown assertions.

## Required validation

```bash
node --check scripts/test/phase9_p9_10_interaction_profile_record_and_lifecycle_test.js
npm run typecheck -- --pretty false
git diff --check
```

## Status

Proven as a fixture-only repair; fresh owner evidence is recorded by B0036-02.
