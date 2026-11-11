# B0007-01 — Implement the bespoke `audit:log-all` runner

## Contract

Add a repository script and npm entrypoint named `audit:log-all` that runs the complete
strict aggregate audit against a fresh per-process Docker PostgreSQL fixture and writes
the complete combined preparation/audit output to `/home/michael/src/personal/vector/audit.log`.

The runner must source `.env` for credentials/defaults without printing secrets, allocate
a unique container/port/data directory, use the checked-in PostgreSQL image and read-only
initdb mount, export ephemeral `VDB_DB_*` and `VDB_TEST_DATABASE` values only to child
processes, run `npm run prepare:test-db`, run the requested strict aggregate audit, preserve
the real audit exit code, and prove teardown/absence even when the audit fails.

It must not mutate `.env`, use a shared Compose container/volume, enable live-provider
evidence implicitly, or make ordinary `test:all` perform migrations.

## Affected artifacts

- new script under `/home/michael/src/personal/vector/scripts/`;
- `/home/michael/src/personal/vector/package.json` npm scripts;
- focused runner test or shell-level validation fixture;
- B0007 README/current-task evidence after validation.

## Evidence

- shell syntax and argument/error-path checks;
- a fresh disposable Docker run proving `prepare:test-db` and aggregate invocation receive
  the ephemeral database environment;
- log completeness, preserved non-zero exit status, and no secret leakage;
- explicit container/data-directory absence after success and failure;
- `git diff --check` and npm-script discovery.

## Dependencies

No dependency on later B0007 repairs for the runner’s own lifecycle tests. The final passing
aggregate result depends on B0007-02 through B0007-07.

## Proposed commit

`B0007-01: Add bespoke Docker aggregate audit logger`

## Status

Implemented and proven on 2026-09-22. The controlled bespoke Docker run prepared the test
database, executed all 91 strict audits, wrote complete output to `audit.log`, preserved
`audit_exit_code=1`, and verified container/data teardown. The aggregate failures are
pre-repair B0007 evidence and are not claimed fixed by this step.

Implementation commit: `fa23ee8`; evidence/documentation commit: `55cb721`.