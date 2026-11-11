# B0031-02 — Revalidate the provider-free promotion aggregate

## Contract

After the P9-02 registry repair, the previous provider-free aggregate is invalidated
for the affected owner and cannot be reused as current promotion evidence. A fresh
aggregate must execute against a unique disposable PostgreSQL fixture and preserve the
existing teardown/absence contract.

## Required validation

```bash
npm run audit:log-all --strict
```

Record only safe run identity, totals, exact remaining failed/blocked owners, exit
status, and verified container/data/evidence absence. The documented direct P8 live
owner exception remains visibly blocked but does not excuse any other failure.

## Evidence

- Fresh aggregate run: `audit-log-all-1790789243-3321837`.
- Result: 171 total, 151 passed, 18 failed, 2 blocked, overall exit 1.
- P9-02 passed in the fresh aggregate after the registry repair.
- Remaining failed owners: P9-06, P9-09, P9-10, P9-14, P9-15, P9-17, P9-23,
  P9-36, P9-37, P9-40, P9-41, P9-42, P9-56, P9-58, P9-59, P9-63, P9-65,
  and P9-66.
- Remaining blocks: the permitted P8 final-gate dependency and P9-80 final gate;
  the latter remains fail-closed because current-run live evidence is absent.
- Wrapper teardown verified `container_absent=true data_absent=true evidence_absent=true`.
- Direct post-run checks confirmed the wrapper container, data directory, and evidence
  file were absent.

## Status

Complete for the required fresh aggregate revalidation and truthful classification. The
provider-free aggregate remains blocked by unrelated/non-exempt owner failures; the
exact remaining owners are the next corrective-work queue.
