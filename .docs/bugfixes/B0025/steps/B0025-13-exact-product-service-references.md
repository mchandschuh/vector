# B0025-C13 — Move services to exact product references

## Status

Proven in commit `53452f2` at unit/module-contract/static-audit/typecheck tiers; PostgreSQL
integration evidence is unavailable because the environment lacks explicit database
credentials. Depends on B0025-C2, C3, C10, and C11.

## Objective

Replace feature-as-product assumptions in SDLC module services, proposal DTOs, validators,
and fixtures with exact `product` references.

## Scope and validation

Update product-boundary, interaction-profile, requirements-readiness, architecture/design
context, criterion, and repository-bound readiness paths. Require namespace, logical ID,
record ID, version, and resolved `logicalType: "product"`; reject a feature reference
without mutation. Run affected module tests, typecheck, schema checks, and exact-reference
negative tests.

Affected-service evidence passed: 45 tests across product-boundary,
interaction-profile, architecture-ready, architecture-decision-finalization,
design-strategy-ready, and atomic-criterion mutation suites; `npm run typecheck --
--pretty false`; production source scan found no remaining feature-as-product type gate;
and `git diff --check` passed. The first run found and corrected two fixture-only stale
assumptions without changing production behavior.

The full `npm run test:modules` run passed the migrated module unit coverage but could not
initialize three unrelated PostgreSQL integration suites because
`VDB_DB_PASSWORD`/`VDB_POSTGRES_PASSWORD` were unavailable. Their teardown errors are
cascades from absent storage. PostgreSQL integration evidence remains unavailable and is
not claimed by C13.

Contract/static evidence also passed: `npm run audit:module-contracts`,
`npm run audit:sdlc-domain`, `npm run check:module-catalog`, `npm run audit:definitions`,
`npm run typecheck -- --pretty false`, production feature-as-product source scan, and
`git diff --check`.

Post-commit inspection confirmed `53452f2` and a clean worktree. C13 does not claim
PostgreSQL-backed service behavior until the missing explicit database credentials are
provided under the repository's disposable-fixture protocol.

## Research references for the commit description

- `/home/michael/src/personal/vector/.docs/bugfixes/B0008/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0010/README.md`
- `/home/michael/src/personal/vector/modules/sdlc/src/ProductBoundaryLifecycleService.mjs`
- `/home/michael/src/personal/vector/modules/sdlc/src/InteractionProfileLifecycleService.mjs`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/planning.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/domain-model.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/decisions.md` — P9-D01 and P9-D03.
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/sdlc_deep_research.md` — sections 9.1 and 11.2.
- [S2](https://doi.org/10.1109/ICRE.1994.292398)
- [S7](https://www.w3.org/TR/prov-o/)

## Planned commit

`B0025-C13: Move SDLC services to exact product references`