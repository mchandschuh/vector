# B0025-C14 — Migrate P9 consumers and topology fixtures

## Status

Proven at available unit/provider-free/static tiers in commit `9a47dc4`; PostgreSQL/P9 DB
owner evidence remains unavailable because required explicit database arguments/credentials
were not supplied. Depends on B0025-C13.

## Objective

Update P9 consumers so product references resolve to `product`, then prove monolith and
distributed-system product/application topology.

## Required fixtures

- monolith: one product, one application, multiple components/contexts/interfaces/data
  records;
- distributed system: one product, multiple independently identifiable applications,
  explicit `dependsOn`, interface, event-contract, data-domain, and data-store edges;
- negative feature-as-product, release-as-application, deployment-as-application, and
  missing-contract/data-role cases.

## Validation

Run affected P9 unit/strict owners, module tests, typecheck, catalog checks, and Phase 09
ledger consistency. PostgreSQL owners use fresh disposable fixtures and prove teardown.

Pre-commit evidence passed: focused topology/P9 consumer tests (20 tests), P9-72 strict
provider-free owner with all invariants proven, six P9 script syntax checks, module unit
coverage, typecheck, module-catalog freshness, and `git diff --check`. Three unrelated
PostgreSQL module integration suites and five PostgreSQL P9 owners remain unavailable in
this environment because explicit database credentials/arguments were not supplied.

Post-commit inspection confirmed `9a47dc4` and a clean worktree. No live-provider or
PostgreSQL persistence claim is made.

## Research references for the commit description

- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/todo.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/planning.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/audit-matrix.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/domain-model.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0008/README.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/sdlc_deep_research.md` — sections 1, 9.1, and 11.2.
- [S2](https://doi.org/10.1109/ICRE.1994.292398)
- [S4](https://docs.oasis-open-projects.org/oslc-op/rm/v2.1/ps02/requirements-management-spec.html)
- [S7](https://www.w3.org/TR/prov-o/)

## Planned commit

`B0025-C14: Migrate P9 consumers to first-class product references`