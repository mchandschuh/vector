# B0033-01 — Repair the product extension contract

## Contract

The first-class product payload remains closed except for the repository-standard
namespaced `extensions` map. `ProductBoundaryLifecycleService` may persist its exact
`sdlc.product-boundary-lifecycle` provenance/idempotency object there; arbitrary
unnamespaced extension keys and unrelated payload fields remain invalid.

## Required implementation

- Add the core extension `$ref` and a context-specific description to the product
  payload schema.
- Add a valid namespaced extension to the product schema examples.
- Add a negative invalid-extension-namespace example and execute it through the existing
  definition-artifact validator.
- Align the service unit fixture with the required product `kind` field.

## Required validation

```bash
npm test -- --run \
  modules/sdlc/tests/unit/SdlcRecordDefinitionArtifacts.test.ts \
  modules/sdlc/tests/unit/ProductBoundaryLifecycleService.test.ts
npm run audit:definitions
npm run check:module-catalog
npm run typecheck -- --pretty false
git diff --check
```

## Evidence

- Focused schema/service suite: 11 tests passed.
- Strict definition audit passed all 45 record and 52 relationship definitions.
- Module catalog check passed with 92 entries current.
- Typecheck, P9-06 syntax, and `git diff --check` passed.

## Status

Proven at schema/unit/static tiers. B0033-02 records the fresh PostgreSQL owner
integration evidence.
