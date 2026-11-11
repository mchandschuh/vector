# B0025-C3 — Add the application record schema

## Status

Proven in commit `12b4cdf` after focused schema tests, strict definition audit, catalog
freshness, typecheck, syntax, diff, and post-commit scope evidence; depends on B0025-C2.

## Objective

Add independently identifiable product-realizing `application` records. Application
identity must not depend on release version, deployment environment, or repository
binding.

## Scope and validation

Add the application definition artifact, catalog entry, fixtures, record-definition tests,
and Phase 01 schema documentation. The contract must describe lifecycle, ownership,
application kind/topology, and optional repository references with closed schema objects
and executable positive/negative checks.

Run the focused record-definition test, `npm run audit:definitions`, and
`npm run check:module-catalog`.

Pre-commit evidence passed: two colocated record-definition tests; strict definition
audit with 40 record definitions, 20 Phase 1 entries, 46 relationship definitions, and
zero issues; generated catalog freshness; `npm run typecheck -- --pretty false`;
`node --check scripts/test/definition_artifacts_test.js`; and `git diff --check`.

## Research references for the commit description

- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/planning-review.md` — repo-less discovery and Workflow boundary.
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/domain-model.md` — exact references and authority.
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/sdlc_deep_research.md` — sections 9.1 and 11.2.
- [S7](https://www.w3.org/TR/prov-o/)
- [S24](https://slsa.dev/spec/v1.2/provenance)
- [S31](https://docs.oasis-open-projects.org/oslc-op/core/v3.0/os/resource-shape.html)

## Planned commit

`B0025-C3: Add the SDLC application record schema`

## Evidence recorded

- Two colocated record-definition tests passed.
- Strict `npm run audit:definitions` passed with 40 record definitions, 20 Phase 1
  definitions, 46 relationship definitions, and zero issues.
- `npm run check:module-catalog` passed with 81 generated entries current.
- `npm run typecheck -- --pretty false` passed.
- `node --check scripts/test/definition_artifacts_test.js` and `git diff --check` passed.
- Post-commit inspection confirmed `12b4cdf` and a clean worktree.
- Evidence tier is schema/unit/static audit/documentation review; relationship, service,
  P9 consumer, and persistence behavior remain owned by later B0025 steps.