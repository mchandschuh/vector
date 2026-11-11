# B0033-02 — Validate P9-06 product lifecycle integration

## Required validation

Run the repaired P9-06 owner against a fresh disposable PostgreSQL fixture with
explicit database arguments. It must pass H1/B1/B2/B3/N1/N2/T1/T2, all declared
invariants/use cases, and teardown/absence.

Record only safe fixture identity, outcome, exact owner result, and absence evidence.
The focused owner cannot substitute for fresh provider-free aggregate promotion proof.

## Completion rule

If P9-06 passes, classify B0032/B0033 as proven for their respective repair tiers,
update the earliest-failure queue, and continue to P9-09. Keep P9-76 `STOP_BLOCKED`
until a fresh provider-free aggregate and explicit-live aggregate satisfy their own
promotion contracts.

## Evidence

- Fresh strict P9-06 owner namespace: `p906_7e7ca07dd078`.
- H1/B1/B2/B3/N1/N2/T1/T2 passed; all P9-06 invariants/use cases were proven.
- Owner exited `0`; generated namespace, records, versions, container, and data
  directory were absent after teardown.
- This fresh run exercised the repaired first-class product schema and lifecycle
  provenance extension through the real PostgreSQL path.

## Status

Proven for the schema/service integration and P9-06 owner. Aggregate revalidation is
still required and P9-76 remains blocked.
