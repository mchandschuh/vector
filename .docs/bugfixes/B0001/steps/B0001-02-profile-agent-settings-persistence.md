# B0001-02 — Persist agent settings in Workflow profiles

## Objective

Make the breaking `agentSettings` contract durable in generic Workflow profile
declarations and ensure exact profile reads return the complete immutable object.

## Dependencies

- `/home/michael/src/personal/vector/.docs/bugfixes/B0001/steps/B0001-01-profile-agent-settings-contract.md`

The contract and service validation must be complete before changing persistence.

## Scope

Primary files:

- `/home/michael/src/personal/vector/src/core/storage/postgres/sql/049_workflow_profile_agent_settings.sql`
- `/home/michael/src/personal/vector/src/core/storage/postgres/migrationInventory.ts`
- `/home/michael/src/personal/vector/src/core/workflow/PostgresWorkflowProfileRepository.ts`
- `/home/michael/src/personal/vector/tests/unit/PostgresStorageProvider.test.ts`
- profile repository integration coverage, if an existing profile integration fixture is
  available

The migration must be a numbered core migration. Do not add SQL or DDL under
`/home/michael/src/personal/vector/modules/sdlc/`.

## Breaking migration requirements

This release does not support old persisted declarations. Do not fabricate a system
prompt, provider, or model for rows containing the old `model_constraints` shape.

Choose and document one explicit breaking migration strategy, subject to the existing
append-only migration rules:

- rename/replace the old persistence field with `agent_settings` and enforce the new
  object shape; or
- add the new field, explicitly require old declarations to be disabled/redeclared, and
  make autonomous execution fail closed until the new field is populated.

The selected strategy must not silently treat a legacy row as runnable. It must preserve
the immutable declaration/digest rule and must be safe to apply to the repository's
supported database initialization/upgrade path. If existing rows require an operator
reseed or declaration supersession, document the exact order and make the audit fixture
exercise it.

The final schema must enforce at least:

- `agent_settings` is a JSON object;
- the profile declaration cannot be accepted by the autonomous runtime without the
  required `systemPrompt` and non-empty `modelChain` fields;
- existing descriptor, lifecycle, source-idempotency, and enabled-profile constraints
  remain intact.

Do not put API keys or other secrets in the database profile representation.

## Repository changes

Update the repository row type, insert parameters, returned-row conversion, and frozen
object construction. The exact `agentSettings` object must round-trip without changing
provider/model order or prompt text. Do not expose `modelConstraints` as a compatibility
property.

Update the migration inventory test to include the new migration at the end without
reordering or modifying previous entries.

## Tests

Add or update coverage for:

- migration inventory ordering;
- profile declaration insert/round-trip;
- exact and enabled lookup returning `agentSettings`;
- idempotent redeclaration with the same descriptor digest;
- source conflict when agent settings differ;
- rejection/fail-closed behavior for old or incomplete persisted data;
- no secret value appears in generated SQL parameters, logs, or safe receipts.

If the repository integration requires PostgreSQL, use the existing integration test
skip convention and identify the required disposable database command; do not substitute
a unit mock for a required persistence assertion.

## Validation

```bash
npm test -- tests/unit/PostgresStorageProvider.test.ts tests/unit/workflow/WorkflowProfileService.test.ts
npm run typecheck
npm run lint
git diff --check
```

Run the affected PostgreSQL integration test with a disposable database when available.

## Completion evidence

Record migration, repository round-trip, and fail-closed legacy behavior separately.
Unit evidence does not promote persistence or migration criteria that require PostgreSQL
integration evidence.

## Non-goals

- No SDLC-specific SQL.
- No automatic legacy prompt/model inference.
- No model fallback/escalation.
- No API-key persistence.

## Intended commit

`B0001: Persist workflow agent settings`
