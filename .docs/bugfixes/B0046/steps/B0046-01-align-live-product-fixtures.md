# B0046-01 — Align live product fixtures

Requirement-author and architecture-proposal fixtures must seed exact first-class products
with `kind`, `status`, and closed `productBoundary`. A null claim must report the safe
reconciliation outcome/reason codes before failing. Production readiness remains unchanged.

## Evidence

- Focused source-contract regression: 2/2 passed.
- Syntax and typecheck passed.
- Live run `b0046-live-1790875335-93180`: both admission diagnostics reported
  `outcome=auto-dispatch`, `status=queued`, zero reason codes.
- Architecture owner passed and recorded its receipt; requirement-author reached the claimed
  manifest and then failed at the independently owned facade prompt-size boundary.
- Teardown: `container_absent=true data_absent=true artifacts_absent=true`.