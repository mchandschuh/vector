# B0025-C10 — Add product/application structural relationships

## Status

Proven in commit `8bbd625` after focused relationship/boundary tests, strict definition
audit, catalog freshness, typecheck, syntax, diff, and post-commit scope evidence; depends
on B0025-C2 through C5.

## Objective

Connect product hierarchy, application realization, application internals, and
application dependencies with governed relationship definitions.

## Scope

Add or extend `contains`, add `realizes`, and extend `dependsOn` for the approved product,
application, feature, requirement, component, and bounded-context endpoints. Preserve
existing endpoint/carry behavior and reject unrelated widening.

## Validation

Run focused relationship-definition and Phase 1 vocabulary tests, strict definition audit,
catalog check, typecheck, and diff check. Include positive endpoint and cardinality checks
and negative release/deployment/unapproved-endpoint fixtures.

Pre-commit evidence passed: eight focused relationship/Phase 1 boundary tests; strict
definition audit with 45 record definitions, 27 Phase 1 entries, 47 relationship
definitions, and zero issues; generated catalog freshness; `npm run typecheck -- --pretty false`;
`node --check scripts/test/definition_artifacts_test.js`; and `git diff --check`.

## Research references for the commit description

- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/01/relationship-catalog.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/02/decisions.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/domain-model.md`
- Existing `sdlc-relationship-contains.definition.json` and `sdlc-relationship-depends-on.definition.json`.
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/sdlc_deep_research.md` — section 11.2.
- [S7](https://www.w3.org/TR/prov-o/)
- [S31](https://docs.oasis-open-projects.org/oslc-op/core/v3.0/os/resource-shape.html)

## Planned commit

`B0025-C10: Add product and application structural relationships`

## Evidence recorded

- Eight focused relationship/Phase 1 boundary tests passed.
- Strict `npm run audit:definitions` passed with 45 record definitions, 27 Phase 1
  definitions, 47 relationship definitions, and zero issues.
- `npm run check:module-catalog` passed with 87 generated entries current.
- `npm run typecheck -- --pretty false` passed.
- `node --check scripts/test/definition_artifacts_test.js` and `git diff --check` passed.
- Post-commit inspection confirmed `8bbd625` and a clean worktree.
- Evidence tier is static relationship/unit/audit/documentation review; runtime writes,
  PostgreSQL, services, and P9 consumer behavior remain later B0025 work.