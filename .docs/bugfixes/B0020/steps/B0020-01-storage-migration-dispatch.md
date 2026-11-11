# B0020-01 — Fix value-bearing option dispatch

## Contract

Command-selection helpers must ignore values belonging to recognized value-bearing
options while retaining actual command positionals. `storage migrate` must be selected
before normal startup for explicit `--db-*` arguments in both `--option value` and
`--option=value` forms.

## Affected artifacts

- `src/cli/main.ts`
- `tests/unit/cli/main.test.ts`

## Evidence

- focused CLI unit tests;
- TypeScript check and `git diff --check`;
- fresh disposable PostgreSQL `prepare:test-db` run with explicit database arguments;
- schema inspection proving migration-created tables;
- container/data-directory teardown and absence.

## Proposed commit

`B0020-01: Preserve migration dispatch with explicit database options`

## Status

Implemented and proven: focused CLI/runtime tests passed 28/28; fresh Docker
preparation passed and migration-created tables were inspected; teardown/absence passed.
