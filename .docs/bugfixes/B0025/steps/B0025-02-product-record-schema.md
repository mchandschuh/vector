# B0025-C2 — Add the product record schema

## Status

Proven in commit `eb78e4c` after focused schema tests, strict definition audit, catalog
freshness, typecheck, syntax, diff, and post-commit scope evidence; depends on B0025-C1.

## Objective

Add a first-class closed `product` record schema for durable product identity and
boundary facts without reclassifying existing `feature` records.

## Scope

- `modules/sdlc/schemas/definitions/records/sdlc-record-product.definition.json`;
- `modules/sdlc/module-catalog.json` and generated catalogs;
- product fixtures and `SdlcRecordDefinitionArtifacts` coverage;
- `scripts/test/definition_artifacts_test.js` expected-count gate;
- Phase 01 SDLC record-schema documentation.

The schema must use Draft 2020-12, complete descriptions, closed objects, meaningful
positive examples, negative examples, and executable Ajv/`SchemaValidator` checks.

## Dependencies and validation

Depends on C1's amended P9-D01/P9-D21 contract. Run the focused record-definition test,
`npm run audit:definitions`, and `npm run check:module-catalog` before commit.

Pre-commit evidence passed: two colocated record-definition tests; strict definition
audit with 39 record definitions, 19 Phase 1 entries, 46 relationship definitions, and
zero issues; generated catalog freshness; `npm run typecheck -- --pretty false`;
`node --check scripts/test/definition_artifacts_test.js`; and `git diff --check`.

## Research references for the commit description

- `/home/michael/src/personal/vector/.cline/skills/schemas/SKILL.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0008/README.md`
- `/home/michael/src/personal/vector/modules/sdlc/schemas/definitions/records/sdlc-record-feature.definition.json`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/decisions.md` — amended P9-D01.
- [S2](https://doi.org/10.1109/ICRE.1994.292398)
- [S4](https://docs.oasis-open-projects.org/oslc-op/rm/v2.1/ps02/requirements-management-spec.html)
- [S31](https://docs.oasis-open-projects.org/oslc-op/core/v3.0/os/resource-shape.html)

## Planned commit

`B0025-C2: Add the SDLC product record schema`

## Evidence recorded

- Two colocated record-definition tests passed.
- Strict `npm run audit:definitions` passed with 39 record definitions, 19 Phase 1
  definitions, 46 relationship definitions, and zero issues.
- `npm run check:module-catalog` passed with 80 generated entries current.
- `npm run typecheck -- --pretty false` passed.
- `node --check scripts/test/definition_artifacts_test.js` and `git diff --check` passed.
- Post-commit inspection confirmed `eb78e4c` and a clean worktree.
- Evidence tier is schema/unit/static audit/documentation review; runtime consumer and
  persistence behavior remain owned by later B0025 steps.