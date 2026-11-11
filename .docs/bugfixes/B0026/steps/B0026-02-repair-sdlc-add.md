# B0026-02 — Repair SDLC add and add regressions

## Objective

Make the installed `sdlc add` command stop before persistence when the command context is
dry-run, while preserving its normal generic record-service delegation.

## Required work

- Build one normalized record input as today.
- Return a bounded `{ status, persisted, dryRun, record }` preview when
  `context.dryRun` is true; do not call `context.records.create`.
- Keep the existing normalized input unchanged on the non-dry-run path.
- Add module-colocated coverage for direct preview behavior, normal create delegation,
  and duplicate command-file entries under dry-run.

## Acceptance criteria

- A dry-run `sdlc add` never reaches record persistence.
- Two identical dry-run command-file entries both complete as previews and produce zero
  record-service writes; no `ALREADY_EXISTS` error is possible from this path.
- A normal `sdlc add` still returns the record-service result and receives the existing
  namespace/type/content/payload/title/summary/metadata/tags/logical-ID fields.

## Planned commit

`B0026-C2: Honor command-file dry-run in installed SDLC add`

## Status and evidence

Implemented and proven in commit `95b58f8`.

- Direct dry-run coverage proves `records.create` is not called.
- Duplicate command-file entries run through `runCommandFiles` as two non-persisted
  previews without reaching the fake `ALREADY_EXISTS` path.
- Normal-path coverage proves the existing normalized create input and service result
  delegation remain unchanged.
- Focused command-file/module tests, typecheck, module syntax, catalog freshness, and
  `git diff --check` passed.

## Validation

```bash
npm test -- --run modules/sdlc/tests/unit/CoreCommands.test.ts tests/unit/cli/commandFileRunner.test.ts --reporter=dot
npm run typecheck -- --pretty false
node --check modules/sdlc/src/CoreCommands.mjs
git diff --check
```

The module regression is unit/command-runner evidence. It does not claim PostgreSQL
persistence evidence or command-file transactionality.