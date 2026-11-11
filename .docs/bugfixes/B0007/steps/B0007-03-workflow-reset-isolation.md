# B0007-03 — Repair generic Workflow reset and audit isolation

## Contract

Make the dedicated aggregate-audit reset/isolation boundary remove all core-owned generic
Workflow state created by one fixture before the next fixture begins. The destructive reset
inventory must cover registrations, readiness/queue projections, dirty targets, attempts,
leases, operations, context bundles, candidates, runner sessions, waits, condition
notifications, execution requirements, and related profile/claim state introduced by the
current migration inventory.

The preferred design is a core-owned reset inventory used only for the intentionally
discarded dedicated audit database. It must not touch shared databases or weaken normal
namespace-scoped cleanup. The reset must preserve migration/init correctness and must be
covered by a cross-fixture contamination regression.

## Affected artifacts

- `/home/michael/src/personal/vector/src/commands/storage-migrate.command.ts` reset inventory;
- migration/reset tests and Workflow storage tests;
- aggregate audit/bootstrap documentation and B0007 evidence.

## Evidence

- create Workflow registrations/queue/attempt/lease/wait/context/candidate/session state;
- run destructive reset and `init` on the dedicated disposable database;
- assert every generic Workflow table is empty before a following fixture;
- rerun P8 worker and reconciliation audits and verify no foreign target/queue rows;
- migration/reset unit or integration coverage plus `git diff --check`.

## Dependencies

B0007-02 prevents stale local-module state from obscuring reset results. B0007-01 is the
eventual aggregate entrypoint but not required for the focused reset regression.

## Proposed commit

`B0007-03: Isolate generic Workflow state between audits`

## Status

Implemented and proven on 2026-09-22. The reset inventory now includes all 14 generic Workflow
tables created by migrations 037–049. A disposable PostgreSQL audit seeded every table, ran the
real `storage migrate --reset` and `init` CLI processes, verified every table was empty after
reinitialization, and reran the P8 worker-registration and reconciliation audits successfully.

Evidence:

- final focused Docker run: `/tmp/b0007-03-1790040194-820591-logs/`;
- S1 seeded one row in each of the 14 generic Workflow tables;
- R1 destructive reset exited 0; R2 `init` exited 0; R3 found count 0 in every table; R4
  confirmed the reset recreated the Workflow schema;
- P8 worker-registration and P8 reconciliation audits both exited 0 after reset;
- reset isolation audit result: 7 passed, 0 failed;
- Docker container and data directory were absent after cleanup.

Implementation commits: `391f5c2` and C2 evidence commit (committed).