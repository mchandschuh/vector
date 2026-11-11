# B0009-03 — Revalidate affected Workflow capabilities

## Status

Proven in the B0009-03 closure commit. Static, focused, and fresh PostgreSQL-backed
affected-capability evidence passed with verified disposable-fixture teardown.

## Objective

Prove that the export correction resolves the compiler blocker and does not regress the
Workflow capabilities whose public types are affected.

## Required validation

### Static and focused evidence

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/workflow/WorkflowRunnerControlService.test.ts
npx vitest run tests/unit/workflow/WorkflowAttemptManifestService.test.ts
npm run check:audit-manifest
git diff --check
```

### Affected strict audits

Run the existing strict audits for:

- P8-09 worker control;
- P8-11 attempt manifest/pull worker;
- P8-16 runner disposition/crash recovery.

The P8-16 audit is PostgreSQL-backed. If its database is unavailable, use the process
skill's unique disposable `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2` container
procedure, including explicit `VDB_DB_*` variables, `prepare:test-db`, trap cleanup, and
verified container/data absence. Do not claim the strict audit passed from unit or static
evidence alone.

### B0008 handoff

After B0009 evidence is complete, update the active B0008/current-task handoff only with
the exact B0009 commit and fresh result. Resolving the typecheck failure alone does not
resolve B0008's separate design-brief or PostgreSQL module-test blockers.

### Evidence recorded

- `npm run typecheck` passed.
- `npm run lint` passed.
- `npm run check:audit-manifest` passed.
- Focused Workflow runner-control, attempt-manifest/pull-worker, and SDLC disposition
  tests passed: 3 files / 15 tests.
- Fresh disposable fixture `/tmp/vector-b0009-pg-1790115953-1860164-data` using container
  `vector-b0009-pg-1790115953-1860164`, image
  `vector-postgres:pg17-age-1.6.0-pgvector-0.8.2`, and host port `36164` passed
  `npm run prepare:test-db`, P8-09 worker-control, P8-11 attempt-manifest, and P8-16
  runner-disposition strict audits.
- The run reported `teardown=verified container_absent=true data_absent=true`; independent
  checks confirmed the dedicated container and data directory were absent.

## Acceptance criteria

- `npm run typecheck` passes after the final B0009 source change.
- The implemented P8-09/P8-11/P8-16 surfaces remain importable and their focused/strict
  evidence passes at the required tier.
- No phantom runner API is added.
- No raw authority, credential, transcript, or storage payload becomes public.
- All remaining B0008 blockers are reported separately and truthfully.

## Planned commit

```text
B0009-03: Revalidate Workflow export repair
```