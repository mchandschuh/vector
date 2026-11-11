# B0025-C8 — Add the application-interface record schema

## Status

Proven in commit `f8d8aa8` after focused schema tests, strict definition audit, catalog
freshness, typecheck, syntax, diff, and post-commit scope evidence; depends on B0025-C5.

## Objective

Represent callable, query, command, and integration boundaries exposed by applications
or bounded contexts without storing credentials or deployment-specific endpoints as
canonical identity.

## Scope and validation

Add the definition, catalog entry, fixtures, focused schema tests, and architecture
documentation. Include protocol/direction/operation identity, ownership, lifecycle, and
compatibility policy. Run schema tests, strict definition audit, catalog check, typecheck,
and diff check.

Pre-commit evidence passed: two colocated record-definition tests; strict definition
audit with 44 record definitions, 25 Phase 1 entries, 46 relationship definitions, and
zero issues; generated catalog freshness; `npm run typecheck -- --pretty false`;
`node --check scripts/test/definition_artifacts_test.js`; and `git diff --check`.

## Research references for the commit description

- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/domain-model.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/planning-review.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/sdlc_deep_research.md` — sections 1, 9.1, and 11.2.
- [S4](https://docs.oasis-open-projects.org/oslc-op/rm/v2.1/ps02/requirements-management-spec.html)
- [S7](https://www.w3.org/TR/prov-o/)
- [S31](https://docs.oasis-open-projects.org/oslc-op/core/v3.0/os/resource-shape.html)

## Planned commit

`B0025-C8: Add the SDLC application-interface record schema`

## Evidence recorded

- Two colocated record-definition tests passed.
- Strict `npm run audit:definitions` passed with 44 record definitions, 25 Phase 1
  definitions, 46 relationship definitions, and zero issues.
- `npm run check:module-catalog` passed with 85 generated entries current.
- `npm run typecheck -- --pretty false` passed.
- `node --check scripts/test/definition_artifacts_test.js` and `git diff --check` passed.
- Post-commit inspection confirmed `f8d8aa8` and a clean worktree.
- Evidence tier is schema/unit/static audit/documentation review; relationship, service,
  P9 consumer, and persistence behavior remain owned by later B0025 steps.