# B0037-02 — Validate P9-05 canonicalization owner

## Required validation

Run P9-05 with a fresh disposable PostgreSQL fixture. It must prove H1/B1/B2/B3/N1/N2/C1/T1/T2,
all declared invariants/use cases, direct/command-file canonical parity, exact provenance,
non-mutation, rollback, and teardown absence.

## Evidence

- Fresh strict owner namespace `p905_157409c7dd3c` passed H1/B1/B2/B3/N1/N2/C1/T1/T2.
- All P9-05 invariants/use cases were proven; owner exited successfully.
- Container and data directory absence were verified after teardown; task-owned logs were
  also removed after the command timeout interrupted its wrapper.

## Status

Proven for the P9-05 product-intake fixture repair and canonicalization owner.
