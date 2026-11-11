# B0040-01 — Migrate P8/P9 Workflow product fixtures

## Contract

Every owner product reference must resolve to a first-class `product` record with the closed
product payload. P8-02 retains a separate feature scope input. P9-40–P9-42 must reach the
repository-bound readiness/queue/claim/session path only after exact product validation passes.

## Required implementation

- Add product payload helpers or inline closed product payloads consistent with B0037/B0038.
- Change only owner fixture logical types/identities/payloads and preserve exact refs.
- Do not change assertions to hide readiness or session failures.

## Required validation

```bash
node --check <each changed owner>
npm run typecheck -- --pretty false
git diff --check
```

Then run all four owners against one fresh disposable PostgreSQL fixture and record teardown.