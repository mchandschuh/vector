# B0032-02 — Validate and classify P9-06

## Required validation

Run the repaired P9-06 owner with a fresh disposable PostgreSQL fixture and explicit
database arguments. Record only safe fixture identity, owner totals, invariant results,
exit status, and teardown/absence. Do not reuse aggregate or focused evidence from the
stale fixture run.

## Completion rule

Mark P9-06 repaired only after the dedicated owner passes all declared invariants and
the generated namespace/data/container are absent. If it passes, update the current
aggregate failure queue and continue to the next earliest non-exempt owner; do not claim
P9-76 promotion from this focused result.

## Evidence

- Fresh strict owner namespace: `p906_7e7ca07dd078`.
- P9-06 owner passed H1, B1, B2, B3, N1, N2, T1, and T2.
- All declared P9-06 invariants and use cases were `PROVEN`.
- Owner exited `0`; generated namespace, records, versions, container, and data
  directory were absent after teardown.
- The wrapper process was interrupted by the command timeout after the owner completed;
  task-owned diagnostic cleanup was then performed and absence was independently verified.

## Status

Proven for the focused P9-06 owner and fixture repair. This does not satisfy aggregate
promotion evidence; fresh provider-free/live aggregates remain required.
