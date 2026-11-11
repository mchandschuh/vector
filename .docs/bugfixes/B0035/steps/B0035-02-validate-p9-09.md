# B0035-02 — Validate P9-09 after bounded intake migration

## Required validation

Run the full P9-09 strict owner against a fresh disposable PostgreSQL fixture. It must
pass B4–B6 and all downstream replay/conflict/readback assertions in addition to the
already-proven B1–B3 path, then prove T1/T2 teardown absence.

If a later application-owned mismatch is exposed, classify it as a new bounded follow-up
before changing unrelated services. Do not treat focused P9-09 evidence as aggregate
promotion proof.

## Evidence

- Fresh strict owner namespace `p909_7e9e6c18afa9` passed H1/B1/B2/B3/B4/B5/B6/N1/N2/N3/C1/T1/T2.
- All P9-09 invariants/use cases were proven; owner exited `0`.
- Container and data directory absence were verified after teardown.

## Status

Proven for bounded intake product migration and full P9-09 composition.
