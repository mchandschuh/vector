# B0021 Category 01 — Repository-managed Vitest invocation

## Investigation

Several contract/static audits invoked `npx vitest` or bare `vitest`. In the aggregate
runner environment this produced `vitest: not found`, so the tests did not execute.

The repository package script already provides the stable local dependency route:
`npm test -- --run <test files>`.

## Repair

Updated the affected audit wrappers to invoke `npm test -- --run` with their existing
test-file selections. `sdlc_phase_four_test.js` now uses the same route for both provider
unit checks.

## Validation

Passed:

- module contract audit;
- SDLC domain contract audit;
- assertion contract audit;
- assertion validation contract audit;
- applicability contract audit;
- mutation-plan contract audit;
- context-facades audit;
- Phase 04 audit;
- JavaScript syntax and `git diff --check`.

The fresh 2026-09-27 aggregate passed both affected audit areas and reported zero
non-exempt failures. The remaining blocked row is the separately excluded
`audit.phase8-final-gate` live-evidence owner, not Vitest discovery.