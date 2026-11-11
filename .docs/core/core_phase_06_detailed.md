# Phase 6: Doctor Command

## Delivered

`vector doctor` is a read-only operational diagnostics command. It produces a structured report with:

- resolved configuration completeness (never credentials),
- database reachability,
- pgvector installation,
- required migration-table presence,
- selected namespace existence, and
- embedding provider/model readiness.

The command intentionally does **not** run migrations, create namespaces, or make a billable embedding request. Missing embedding credentials produce a warning and set `embeddingsReady` to `false`; they do not hide otherwise healthy storage diagnostics.

## Verification

- Unit coverage: `tests/unit/commands/doctor.command.test.ts`
- CLI routing coverage: `tests/unit/cli/main.test.ts`
- Operator audit: `npm run test:doctor`

The strict audit proves command help, the JSON diagnostics contract, a missing-namespace negative control, and that doctor leaves the absent namespace uncreated.