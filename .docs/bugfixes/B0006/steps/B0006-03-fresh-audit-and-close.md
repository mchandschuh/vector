# B0006-03 — Run fresh audit and close evidence

## Contract

Run a fresh strict P8-19 PostgreSQL/Git/OpenRouter audit. Require exact C2-H1, aggregate C2/C3,
C4/C5, verbose diagnostic visibility, API-key absence, and container/data teardown.

## Evidence

- fresh-process disposable live audit log;
- post-run secret search and teardown absence checks;
- scoped commit and dossier review.

## Status

Proven. Final evidence `/tmp/b0006-p819-final-1789844972.log` passed strict P8-19 C2-H1 through
C5, C6 authority negatives, verbose V1, Python owner B1, T1, and
`container-absent=true data-absent=true`. The configured-key search and V1 gate found no API-key
leakage.