# B0034-02 — Validate the composed P9-09 owner

## Required validation

Run the repaired P9-09 owner with a fresh disposable PostgreSQL fixture and explicit
database arguments. It must prove H1/B1–B6/N1–N3/C1/T1/T2 and all declared invariants,
including exact product/default/source/relationship provenance and rollback absence.

## Completion rule

If the owner passes, update the earliest-failure queue and continue to P9-10. Do not
claim aggregate promotion from a focused P9-09 result; fresh provider-free/live
aggregates and the P9-76 gate remain required.

## Findings

- Fresh P9-09 after the product migration passed H1/B1/B2/B3/B4/B5/B6/N1/N3/C1/T1/T2.
- N2 initially failed before its assertions because the same-key replay boundary used
  the original exclusion text while B1's accepted successor used `Cloud synchronization
  remains outside v1.`. The service correctly returned `IDEMPOTENCY_CONFLICT`; the owner
  fixture replay was not canonical-equivalent.
- The repair changes only N2's replay/stale payload to preserve the accepted successor's
  second exclusion while keeping changed-content and stale-key negatives distinct; the
  stale invocation also passes `built.context` to the command instead of the rejection
  wrapper.

## Evidence

- Fresh strict owner namespace `p909_7e9e6c18afa9` passed H1/B1/B2/B3/B4/B5/B6/N1/N2/N3/C1/T1/T2.
- All P9-09 invariants/use cases were proven; owner exited `0`.
- Container and data directory absence were verified after teardown.

## Status

Proven for the P9-09 composed owner and bounded fixture corrections.
