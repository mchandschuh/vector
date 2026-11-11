# B0026 — Honor command-file dry-run in installed SDLC add
## STATUS: COMPLETED_EVIDENCE_DOCUMENTED

## Objective

Make the installed `sdlc add` command honor the command-file runner's `--dry-run`
context. A dry-run invocation must not call the record persistence service, must not
allocate a durable record/version, and must return a bounded preview for every command
file entry, including repeated entries with the same logical identity.

The repair is intentionally command-local. The generic command-file runner remains a
sequential dispatcher: command-file dry-run is non-mutating per command, but it is not a
general transaction or atomicity promise for a non-dry-run file.

## Defect and root-cause classification

The installed SDLC module contributes `sdlc add` from
`/home/michael/src/personal/vector/modules/sdlc/src/CoreCommands.mjs`. Its `run` handler
constructs the normalized `RecordService` input and calls `context.records.create(...)`
unconditionally. The command-file runner correctly copies `--dry-run` into
`context.dryRun`, but the module handler ignores that flag.

As a result, a command file containing two identical `sdlc add` entries writes the first
record and then lets the second persistence attempt fail with `ALREADY_EXISTS`. The
second attempt is therefore not a safe dry-run and the file has already partially
persisted before the error is returned.

This is a module command contract defect at the dry-run/persistence boundary. It is not a
PostgreSQL atomicity defect and does not justify adding module-specific storage, DDL, or
transaction handling to core.

### Reproduction evidence

Before the repair, the installed command was invoked directly with the same normalized
input twice and `dryRun: true`:

```text
{
  "writes": 2,
  "failureCode": "ALREADY_EXISTS",
  "firstWrite": {
    "namespace": "test",
    "logicalType": "requirement",
    "logicalId": "duplicate-dry-run"
  }
}
```

The reproduction used a fake record service that records calls and returns
`ALREADY_EXISTS` on the second call. It demonstrates that the module implementation
reached persistence despite the dry-run context.

## Scope

### In scope

1. Add a dry-run branch to the installed SDLC `sdlc add` command before
   `context.records.create(...)`.
2. Return a structured, explicitly non-persisted preview containing the normalized
   record input and requested namespace/type/identity.
3. Preserve the existing non-dry-run create input and result behavior.
4. Add module-colocated regression coverage for direct dry-run execution and duplicate
   command-file entries executed with `runCommandFiles(..., { dryRun: true })`.
5. Record focused test, typecheck, syntax, diff, and relevant audit evidence.

### Explicit non-goals

- No general transaction or rollback feature for command files.
- No claim that `--dry-run` makes a non-dry-run command file atomic.
- No change to `runCommandFiles()` sequencing, stop-on-error behavior, or context
  propagation.
- No change to generic `RecordService`, PostgreSQL schema/migrations, or module loading.
- No change to `sdlc relate`, audit, context, or unrelated SDLC commands.
- No promise that a dry-run preview performs the full persistence-time domain/schema
  validation that `RecordService.create()` performs; the runner's normalized input
  schema validation remains authoritative for command-file admission.

## Architecture boundary

- `/home/michael/src/personal/vector/src/core/cli/commandFileRunner.ts` owns command-file
  reading, normalized input validation, sequential dispatch, and `dryRun` context
  propagation.
- `/home/michael/src/personal/vector/modules/sdlc/src/CoreCommands.mjs` owns the SDLC
  facade behavior and must decide whether its record mutation is only planned or
  persisted.
- `/home/michael/src/personal/vector/modules/sdlc/tests/unit/` owns the SDLC command
  regression tests.
- Generic record/version persistence remains owned by `RecordService`; no module-private
  DDL or persistence path is permitted.

## Acceptance criteria

| ID | Criterion | Priority | Evidence |
| --- | --- | --- | --- |
| B0026_R1 | `sdlc add` with `context.dryRun === true` never calls `context.records.create`. | blocking | module unit test and command-file regression |
| B0026_R2 | Repeated `sdlc add` command-file entries under dry-run return previews without `ALREADY_EXISTS` or durable writes. | blocking | `runCommandFiles` module regression |
| B0026_R3 | Non-dry-run `sdlc add` still delegates the unchanged normalized create input to `RecordService`. | required | module unit test |
| B0026_R4 | The repair does not change generic command-file sequencing or claim cross-entry atomicity. | required | architecture/documentation review and focused runner regression |

## Numbered steps

1. [Record the defect and bounded repair design](steps/B0026-01-record-and-design.md)
2. [Repair SDLC add and add regressions](steps/B0026-02-repair-sdlc-add.md)
3. [Validate and close the bugfix evidence](steps/B0026-03-validation-and-closure.md)

## Status

The defect was reproduced before the repair by showing two record-service calls under
`dryRun: true`, with the second mapped to `ALREADY_EXISTS`. C1 recorded the bounded
design as `c08a385`; C2 implemented the module guard and regressions as `95b58f8`.

The required B0026 criteria are proven at the focused unit/command-runner and static
review tiers. The full module and repository suites remain limited by unavailable
PostgreSQL credentials/connectivity and unrelated pre-existing catalog/migration
expectation failures; those limitations do not weaken or reopen the B0026-specific
regressions.

## Validation evidence

- `npm test -- --run modules/sdlc/tests/unit/CoreCommands.test.ts tests/unit/cli/commandFileRunner.test.ts --reporter=dot` — passed, 2 files and 14 tests.
- Expanded focused regression run over `CoreCommands`, `SdlcModuleManifest`,
  `SnapshotCommandFactory`, and `commandFileRunner` — passed, 4 files and 19 tests.
- `npm run typecheck -- --pretty false` — passed.
- `node --check modules/sdlc/src/CoreCommands.mjs` — passed.
- `npm run check:module-catalog` — passed; 92 entries current.
- `git diff --check` — passed.
- `npm run test:modules -- --reporter=dot` — blocked at the PostgreSQL integration tier:
  three integration suites (six tests) could not initialize because the required
  PostgreSQL password was unavailable; the module unit tests shown in that run passed.
- `npm test -- --reporter=dot` — 297 passed, 20 failed, and 5 skipped across 341 test
  files. The failures were PostgreSQL connection/credential failures and unrelated
  catalog/migration expectation drift; no B0026 focused test failed.

Evidence tier: B0026 behavior is proven by unit and command-runner regression tests,
static type/syntax/catalog checks, and architecture review. PostgreSQL persistence,
public CLI integration, and command-file transactionality are not claimed.

## Long-lived owner and research references

- `/home/michael/src/personal/vector/.docs/core/current.todo.md` — A6 command-file
  prevalidation/stop-on-failure/partial-commit/dry-run/restartability contract.
- `/home/michael/src/personal/vector/.docs/decisions.md` — D2 generic runner-level
  command-file handling.
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/02/commands.md` — SDLC
  command-file and dry-run contract.
- `/home/michael/src/personal/vector/.cline/skills/bugfixes/SKILL.md` — bugfix evidence
  and sequential commit discipline.
- `/home/michael/src/personal/vector/.cline/skills/process/SKILL.md` — current-task
  dossier and evidence ledger discipline.