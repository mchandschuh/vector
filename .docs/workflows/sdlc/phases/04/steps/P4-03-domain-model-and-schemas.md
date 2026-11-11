# Step P4-03 — Domain model and schema definitions

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P4-03`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P4-01`, `P4-02` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/04/README.md` (in-scope records/relationships list)
2. `.docs/workflows/sdlc/sdlc_deep_research.md#184-phase-4-cross-repository-operation`
   (added records/relationship types)
3. `.docs/workflows/sdlc/phases/01/relationship-catalog.md` (catalog convention: logical
   ID, canonical direction, inverse label, category, endpoint types, cardinality,
   acyclic behavior, storage mode, cross-namespace posture, carry policy, owner)
4. `.docs/workflows/sdlc/phases/01/schemas/README.md` (artifact naming convention,
   module catalog, `DefinitionArtifactAuditor` field-description requirement)
5. `modules/sdlc/schemas/definitions/` (existing SDLC record/relationship artifacts)
6. `modules/sdlc/module-catalog.json` (installation-eligibility classification)

## Objective

Write `phases/04/domain-model.md` and add the Phase 04 record/relationship
definition artifacts: `Component`, `ExternalDependency`, `Release`/`Deployment`,
`WorkspaceSnapshot`, repository alias/proxy records; cross-namespace `dependsOn`,
`requires`, `implements`, `builtAs`, `deployedAs`, `compatibleWith`, `providedBy`,
`consumes`, `releaseContains` relationship-type definitions with an explicit
cross-namespace-permission field.

## Non-negotiable boundary for this step

| Core owns | Module (sdlc) owns |
| --- | --- |
| Generic schema/policy mechanics, `DefinitionArtifactAuditor` enforcement | All new record/relationship definition artifacts and their catalog entries |

## Numbered delivery steps

1. **Design:** Write `phases/04/domain-model.md` with logical ID, target type,
   cardinality, cross-namespace posture, and owner module for each new
   record/predicate, following the Phase 01 `relationship-catalog.md` convention.
   Every new predicate must declare whether cross-namespace use is permitted
   (per `P4-D2`).
2. **Implementation:** Add
   `modules/sdlc/schemas/definitions/records/sdlc-record-*.definition.json` for
   `component`, `external-dependency`, `release`, `deployment`, `workspace-snapshot`,
   and `repository-alias`; add
   `modules/sdlc/schemas/definitions/relationships/sdlc-relationship-*.definition.json`
   for each new predicate. Update `modules/sdlc/module-catalog.json` with
   `phase-4-enabled` or `future-reserved` classification per artifact. Every property
   needs a `description` of at least 20 characters.
3. **Tests/audit:** Run `npm run audit:definitions` and
   `npm run check:module-catalog`; add focused schema-materialization unit tests for
   each new definition under `modules/sdlc/tests/unit/`.
4. **Commit:** After audits and focused tests pass, commit
   `Add Phase 04 SDLC record and relationship definitions`.

## Explicit non-goals for this step

Do not implement any write path, CLI command, or persistence table — this step adds
schema/definition artifacts and catalog entries only.

## Definition of done

- `P4-03` in `phases/04/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- `npm run audit:definitions` and `npm run check:module-catalog` both pass with the
  new artifacts included exactly once.
