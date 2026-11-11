# B0010-02 — Register the planning-issue assumption schema

## Status

Planned. This step implements only the closed schema/catalog contract; it does not implement evaluator, lifecycle, relationship, or CLI behavior.

## Objective

Register the first-class `planning-issue` logical family with an assumption-only v1 schema that is schema-addressable, closed, version-compatible with generic records, and free of module-private persistence.

## Required v1 payload

The schema must enforce the B0010-D2 contract:

- `kind: assumption` only;
- `state: active | review-required | expired | resolved`;
- `materiality: non-blocking | blocking`;
- non-empty `statement`;
- exact `product` reference;
- `owner` actor reference;
- exact `sourceRefs` and `affectedRefs`;
- bounded `affectedGates`;
- `assumption.origin: policy-default`;
- stable `defaultId`;
- JSON-compatible `appliedValue` and canonical `appliedValueDigest`;
- exact policy `id`, `version`, and `digest`;
- evaluator `id` and `version`;
- applicability result `eligible-low-risk`, exact `inputRefs`, and `inputDigest`;
- deterministic `appliedBy` actor reference;
- one or more closed review triggers and optional RFC3339 `expiresAt`.

Unknown fields must be rejected. Required semantics must not be hidden inside an unconstrained extension object. Generic record metadata may remain system-managed according to existing schema conventions.

## Affected artifacts

- `/home/michael/src/personal/vector/modules/sdlc/schemas/definitions/records/sdlc-record-planning-issue.definition.json`
- `/home/michael/src/personal/vector/modules/sdlc/module-catalog.json`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/01/generated/module-catalog.json`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/01/generated/module-catalog.md`
- `/home/michael/src/personal/vector/modules/sdlc/tests/unit/SdlcPlanningIssueDefinitionArtifacts.test.ts`
- Existing definition/catalog tests only where required to register the new artifact

No SQL, migration, table, core logical-type branch, relationship definition, or runtime service belongs in this step.

## Dependencies

- Proven B0010-01 adoption commit.
- Schema skill and domain-module skill.
- Existing record-definition/catalog conventions and generic schema resolver.

## Validation

```bash
npm run audit:definitions
npm run check:module-catalog
npm run test:module-catalog
npm run test:modules
git diff --check
```

Focused schema evidence must cover valid assumption payloads, every state/materiality branch, missing required fields, invalid enum values, malformed refs, invalid digest/timestamp fields, unknown properties, and incompatible non-assumption kinds. Evidence tier: schema/static plus module unit evidence; no persistence or operator claim.

## Planned commit

```text
B0010-02: Register planning-issue assumption schema
```

## Stop conditions

Stop if the schema requires private DDL, creates a second issue type, permits arbitrary payload extension, weakens exact references, or makes existing generic record validation incompatible.