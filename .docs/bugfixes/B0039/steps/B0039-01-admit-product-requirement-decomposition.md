# B0039-01 — Admit product-to-requirement decomposition

## Contract

The generic relationship policy may optionally constrain exact source/target logical-type
pairs in addition to independent endpoint allowlists. The SDLC `decomposes` policy must
accept `product -> requirement`, preserve the existing feature/requirement/work-item
decomposition pairs, and reject `product -> work-item`.

## Required implementation

- Add `allowedEndpointPairs` to the core relationship definition type/schema.
- Validate duplicate/malformed pairs and reject a candidate outside the declared pairs.
- Apply the pair constraint to generic relationship-lint compatibility suggestions.
- Add the SDLC product pair and focused positive/negative tests.

## Required validation

```bash
npx vitest run tests/unit/relationships/RelationshipContractValidator.test.ts modules/sdlc/tests/unit/SdlcDirectRelationshipValidation.test.ts modules/sdlc/tests/unit/SdlcRelationshipDefinitionArtifacts.test.ts
npm run audit:definitions -- --strict
npm run check:core-schema-extracts
npm run check:module-catalog
npm run typecheck -- --pretty false
git diff --check
```

## Status

Implemented in B0039-C1. The 22-test focused relationship regression set, strict
definition audit, core-schema-extract check, module-catalog check, typecheck, and diff
check passed. B0039-C2 passed P9-14, P9-15, P9-17, P9-23, P9-58, P9-59, P9-65, and
P9-66 on fresh PostgreSQL with `prepare:test-db` and clean teardown/absence.