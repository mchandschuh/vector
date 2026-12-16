---
title: Add npm run test:unit, with test files in parallel, and make it a merge gate
priority: medium
authoredBy: claude-main-session
fromRepository: vector
---


## Observed need

There is no command that runs only the unit tests. `npm test` runs the 175 files of `tests/unit` and the 37
files of `tests/integration` together, behind a disposable PostgreSQL container and a managed server.
`vitest.config.ts` sets `fileParallelism: false` because the integration tests share one database, and that
also serializes the unit tests, which use no database.

Measured on 2026-12-16 on the owner's machine:

- `npm test`: 47 s (1,030 tests passed, 4 skipped)
- `npx vitest run tests/unit src`: 24.4 s (899 tests passed)
- the same with `--fileParallelism`: 6.7 s (899 tests passed)

## Required behavior

- `npm run test:unit` runs every test file under `tests/unit` and no file under `tests/integration`, runs test
  files in parallel, and needs no database, container, server or `.env`.
- `npm run test:unit -- <path>` runs only the named test files.
- `npm test` is unchanged: it still runs the unit and the integration tests, one file at a time.
- `npm run test:unit` is a merge gate: the `gates` of `.sdlc/config.json` list it directly before `npm test`, so
  a failing unit test stops the gates before the slower run starts. The other gates keep their commands and
  order, and `npm test` stays a gate because it is the only one that runs the integration tests.
- The script and the gate reach `master` in the same merge, because the gate fails on a `master` without the
  script. The new gate is run on the work item's branch, and passes, before the merge.

## Scope limits

- No test is removed, skipped or changed to make it pass in parallel. A unit test that fails in parallel is
  reported.
- The audits (`npm run test:all` and the `audit:*` scripts) are not changed.
- In `.sdlc/config.json` only the one gate is added; nothing else in the file is changed.
