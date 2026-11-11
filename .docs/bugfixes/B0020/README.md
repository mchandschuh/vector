# B0020 — Preserve storage migration dispatch with explicit database options

## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Ensure `storage migrate` remains on its migration-safe startup path when explicit
database CLI options are supplied. This prevents normal module-aware startup from
querying `installed_modules` before migration 010 has created it.

## Reproduction

On 2026-09-25, a fresh repository PostgreSQL container reached `pg_isready`, but:

```text
npm run prepare:test-db -- --db-host 127.0.0.1 --db-port 31817 --db-name vdb_test \
  --db-user vdb --db-password <redacted> --no-db-ssl
```

failed before any migration with PostgreSQL:

```text
ERROR: relation "installed_modules" does not exist
STATEMENT: SELECT * FROM installed_modules ORDER BY namespace, module_id
```

The database was empty and the migration command was misclassified because option
values were counted as positional command tokens.

## Scope

- Fix CLI command-selection positional scanning.
- Add regression coverage for explicit database arguments in both separated and
  equals forms.
- Re-run a fresh database preparation and verify migration tables exist.

Non-goals: reorder the append-only migration inventory or change normal module startup.

## Status

Implemented and proven. Focused CLI regression tests passed, and a fresh disposable
PostgreSQL container successfully ran `prepare:test-db` with explicit database CLI
arguments. The prepared database contained `active_relationship_definitions`,
`installed_modules`, `namespaces`, and `workflow_attempts`. Container and root-owned
data-directory teardown were verified.

Implementation commit: pending commit.
