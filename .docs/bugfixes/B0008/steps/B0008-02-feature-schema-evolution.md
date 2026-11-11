# B0008-02 — Add backward-compatible feature boundary schema

## Status

Proven in C2/C2-COR1 commits `e9df7bb` and `f6a8b9c` after schema/catalog/definition
validation and the focused feature-definition regression passed. Broader module
integration evidence remains environment-limited as documented in the B0008 dossier.

## Objective

Implement the approved structured product-boundary fields on the existing `feature`
definition while preserving legacy feature usage and module/core boundaries.

## Implementation design

- Edit only the approved feature definition/catalog/test artifacts.
- Use Draft 2020-12 schema metadata and descriptions for every field.
- Keep existing valid feature payloads valid.
- Add positive examples for a complete repo-less boundary and an exact repository-bound
  disposition when the design selects both states.
- Add `x-negativeExamples` for missing/invalid boundary fields, invalid disposition
  combinations, unknown fields, or other real rejection paths.
- Preserve the existing `feature` logical ID and record/version identity.
- Do not change `contains`/`decomposes` unless B0008-01 proves a required endpoint gap;
  any relationship change must be a separate scoped correction with its own evidence.
- Do not add SQL, migration, private tables, or core module-ID branches.

## Affected artifacts

- `/home/michael/src/personal/vector/modules/sdlc/schemas/definitions/records/sdlc-record-feature.definition.json`;
- generated `/home/michael/src/personal/vector/modules/sdlc/module-catalog.json` if regeneration changes it;
- colocated module/schema tests and fixtures required by the schema contract.

## Dependencies

- Proven B0008-01 design commit;
- schema and domain-module skills;
- existing P8 feature seed/usage and relationship definitions.

## Validation

Required before commit:

```bash
npm run audit:definitions
npm run check:module-catalog
npm run test:module-catalog
npm run test:modules
git diff --check
```

Also run focused positive, negative, and legacy feature payload validation through the
production schema validator. If the schema skill requires a new executable example check,
add it in this step rather than relying on manual inspection.

Evidence tier: schema/static plus module unit/integration evidence. This step alone does
not prove P9-04 operator/persistence behavior.

## Planned commit

```text
B0008-02: Add backward-compatible feature boundary schema
```

Mark affected dossier criteria `implemented-unproven` after edits and `proven` only
after all fresh schema/catalog/module checks pass.

## Stop conditions

Stop and create a corrective numbered item if legacy P8 feature usage, catalog generation,
definition validation, or relationship compatibility fails. Do not weaken validation or
silently make existing records invalid.