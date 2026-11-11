# B0007-05 — Repair P6/P7 readiness fixture composition

## Contract

Repair the P6 automatic-fixture and P7 eligible-scoped-work audit compositions so the
exact SDLC readiness provider required by their target is registered in the fixture’s
module/provider registry. Preserve the core fail-closed result
`WORKFLOW_READINESS_PROVIDER_UNAVAILABLE` when a provider is genuinely absent or
ambiguous.

The fixtures must prove exact policy/readiness/queue behavior rather than bypassing the
provider registry or adding an SDLC branch to generic Workflow.

## Affected artifacts

- `/home/michael/src/personal/vector/scripts/test/phase6_automatic_fixture_test.js`;
- `/home/michael/src/personal/vector/scripts/test/phase7_eligible_scoped_work_test.js`;
- fixture module registry/composition helpers and focused tests, only where required;
- B0007 evidence.

## Evidence

- P6 H1/B1/B2/N1 and T1 pass in a fresh fixture;
- P7 H1/B1–B5/N1–N5/T1/T2 pass in a fresh fixture;
- separate missing-provider and ambiguous-provider unit tests remain fail-closed;
- no production core SDLC-specific branch is introduced.

## Dependencies

B0007-03 must be complete before aggregate evidence. B0007-04 should be complete before
using P6 lease results to diagnose the automatic fixture.

## Proposed commit

`B0007-05: Restore readiness provider composition in audit fixtures`

## Status

Implemented and proven on 2026-09-22. The current P6 and P7 fixtures already compose their
exact SDLC readiness providers correctly; C1 adds direct generic-registry resolution assertions
for `sdlc.planned-commit` and `sdlc.eligible-scoped-work` so future fixture drift is detected at
H1 without changing generic Workflow provider selection.

Evidence:

- final focused Docker run: `/tmp/b0007-05-c1-1790041003-835066-logs/`;
- P6 strict audit exited 0: H1/B1/B2/N1/T1 passed and all automatic-fixture invariants were
  proven;
- P7 strict audit exited 0: H1/B1–B5/N1–N5/T1/T2 passed and all U1 invariants were proven;
- readiness service unit suite passed 6/6, including missing and ambiguous provider rejection;
- Docker container and data directory were absent after cleanup.

Implementation commit: `e2ee54d`; evidence commit `4dfa19f`.