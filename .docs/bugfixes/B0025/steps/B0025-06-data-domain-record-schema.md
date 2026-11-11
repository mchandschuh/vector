# B0025-C6 — Add the data-domain record schema

## Status

Proven in commit `8a12f94` after focused schema tests, strict definition audit, catalog
freshness, typecheck, syntax, diff, and post-commit scope evidence; depends on B0025-C5.

## Objective

Represent a governed business/data ownership domain independently from physical storage.

## Scope and validation

Add the closed data-domain definition, catalog entry, fixtures, tests, and architecture
documentation. Keep ownership, authority, sensitivity/classification, and lifecycle
explicit. Do not embed data-store identity as ownership. Run focused schema tests, strict
definition audit, catalog check, typecheck, and diff check.

Pre-commit evidence passed: two colocated record-definition tests; strict definition
audit with 42 record definitions, 23 Phase 1 entries, 46 relationship definitions, and
zero issues; generated catalog freshness; `npm run typecheck -- --pretty false`;
`node --check scripts/test/definition_artifacts_test.js`; and `git diff --check`.

## Research references for the commit description

- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/domain-model.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/planning-review.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/sdlc_deep_research.md` — sections 1, 9.1, and 11.2.
- [S7](https://www.w3.org/TR/prov-o/)
- [S24](https://slsa.dev/spec/v1.2/provenance)

## Planned commit

`B0025-C6: Add the SDLC data-domain record schema`

## Evidence recorded

- Two colocated record-definition tests passed.
- Strict `npm run audit:definitions` passed with 42 record definitions, 23 Phase 1
  definitions, 46 relationship definitions, and zero issues.
- `npm run check:module-catalog` passed with 83 generated entries current.
- `npm run typecheck -- --pretty false` passed.
- `node --check scripts/test/definition_artifacts_test.js` and `git diff --check` passed.
- Post-commit inspection confirmed `8a12f94` and a clean worktree.
- The post-commit ledger review found and corrected one duplicate C6 row and restored the
  missing planned C7 row in the evidence documentation commit.
- Evidence tier is schema/unit/static audit/documentation review; data-store relationships,
  services, P9 consumer, and persistence behavior remain later B0025 work.