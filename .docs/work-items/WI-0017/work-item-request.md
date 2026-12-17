---
title: "[intake V11] BUG: raising a module's version makes unchanged types unusable, and is refused when relationships exist"
priority: high
authoredBy: sdlc-claude-entry (owner's roadmap of 2026-12-17)
fromRepository: vector
---


Milestone M4; can start at once. Design v3 §6 "Repair existing upgrade defects first"; roadmap item V11. Replaces the draft `module-upgrade-version-bump-breaks-types`.

## Observed need

Found on 2026-12-16 at `69301c6` by calling the real built classes with stubbed database rows. Not yet reproduced against PostgreSQL; the roadmap review found that the source supports all three.

1. **Unchanged types stop working.** `installSchemaContribution` (`src/core/modules/PostgresModuleInstallationService.ts`) returns early when the schema payload is unchanged, so `metadata.moduleVersion` keeps the old version. `assertEligibleForResolution` (`src/core/schemas/SchemaService.ts`) then throws `SchemaModuleCompatibilityError`, reason `module-version-mismatch`. Adding one type to a module breaks all its others.
2. **Used relationships block every upgrade.** `assertRelationshipUpgradeCompatibility` compares whole policies, which contain `ownerModuleVersion`. With 3 stored relationships and only that value changed, it threw `ModuleUpgradeCompatibilityError`.
3. **Stale cache.** `install` clears only the relationship resolver. `SchemaResolver` also caches "no schema", and a type without a schema is accepted unvalidated: an invalid record stayed accepted after installation until `invalidateAll` was called.

## Required behavior

- First reproduce all three against PostgreSQL.
- After an upgrade every type and relationship of the module works, changed or not. The version that last changed a definition stays readable.
- A definition that differs only in the owning module's version is not a policy change. The owner is still checked. A real policy change over existing relationships is still refused, with nothing partly installed.
- A successful installation clears all cached answers of the changed namespaces: found, not found and fallback. A rolled-back installation leaves the old answers correct.
- Tests upgrade a module with an unchanged, a changed and a new type and stored relationships, then write valid and invalid records of each in the same process. They fail without the fix.
- Measure revalidation time by number of schemas.

Depends on: nothing open.

## Scope limits

No replacement of module code in a running process (V13, V14).
