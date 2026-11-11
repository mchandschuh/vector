# B0036-02 — Validate P9-10 interaction profile owner

## Required validation

Run the repaired owner with a fresh disposable PostgreSQL fixture. It must pass all
P9-10 declared steps/invariants/use cases, including semantic isolation, authority
negative controls, stale CAS readback, and teardown/absence.

## Completion rule

If proven, update the earliest-failure queue and continue to the next non-exempt owner.
Focused P9-10 evidence does not satisfy fresh aggregate or P9-76 live promotion proof.

## Evidence

- Fresh strict owner namespace `p910_053d48ba8db6` passed H1/B1/B2/B3/B4/N1/N2/N3/N3R/T1/T2.
- All P9-10 invariants/use cases were proven; owner exited `0`.
- Container and data directory absence were verified after teardown.

## Status

Proven for the P9-10 owner fixture repair and presentation-only lifecycle behavior.
