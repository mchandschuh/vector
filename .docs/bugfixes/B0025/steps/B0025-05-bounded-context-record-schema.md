# B0025-C5 — Add the bounded-context record schema

## Status

Proven in commit `09ec2e4` after focused schema tests, strict definition audit, catalog
freshness, typecheck, syntax, diff, and post-commit scope evidence; depends on B0025-C4.

## Objective

Represent explicit domain boundaries owned by applications. One application may contain
multiple bounded contexts; a bounded context is not an application identity.

## Scope and validation

Add the definition artifact, catalog entry, fixtures, record-definition tests, and Phase
09 architecture documentation. Run focused schema tests, strict definition audit, catalog
check, typecheck, and diff check with negative ownership/shape examples.

Pre-commit evidence passed: two colocated record-definition tests; strict definition
audit with 41 record definitions, 22 Phase 1 entries, 46 relationship definitions, and
zero issues; generated catalog freshness; `npm run typecheck -- --pretty false`;
`node --check scripts/test/definition_artifacts_test.js`; and `git diff --check`.

## Research references for the commit description

- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/domain-model.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/planning-review.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/sdlc_deep_research.md` — sections 1, 4, 9, and 11.
- [S7](https://www.w3.org/TR/prov-o/)
- [S31](https://docs.oasis-open-projects.org/oslc-op/core/v3.0/os/resource-shape.html)

## Planned commit

`B0025-C5: Add the SDLC bounded-context record schema`

## Evidence recorded

- Two colocated record-definition tests passed.
- Strict `npm run audit:definitions` passed with 41 record definitions, 22 Phase 1
  definitions, 46 relationship definitions, and zero issues.
- `npm run check:module-catalog` passed with 82 generated entries current.
- `npm run typecheck -- --pretty false` passed.
- `node --check scripts/test/definition_artifacts_test.js` and `git diff --check` passed.
- Post-commit inspection confirmed `09ec2e4` and a clean worktree.
- Evidence tier is schema/unit/static audit/documentation review; relationship, service,
  P9 consumer, and persistence behavior remain owned by later B0025 steps.