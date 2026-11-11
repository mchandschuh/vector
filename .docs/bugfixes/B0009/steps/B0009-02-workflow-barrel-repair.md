# B0009-02 — Correct Workflow barrel exports and regression coverage

## Status

Proven in `5b47b50`. Scoped typecheck, lint, focused tests, and whitespace checks pass;
affected strict audit evidence also passed after the final source state.

## Objective

Repair the stale Workflow barrel and add focused regression coverage without inventing
unimplemented runner APIs.

## Planned implementation

1. Remove the nonexistent runner names from the `contracts.ts` export list in
   `src/core/workflow/index.ts`.
2. Move implemented runner-control type exports to
   `WorkflowRunnerControlService.ts` where the public barrel is intended to expose them.
3. Re-export implemented session types from
   `PostgresWorkflowRunnerSessionRepository.ts` only if the contract review confirms
   that the workflow barrel should expose those host/storage types.
4. Add the smallest regression check that fails if the barrel again refers to nonexistent
   contracts. Prefer the repository's existing TypeScript/test conventions; do not add
   a runtime test for a type-only correction when `npm run typecheck` provides the direct
   compile evidence.

## Constraints

- Do not add aliases for phantom session receipt/failure/observation types.
- Do not alter `WorkflowRunnerControlService` method behavior.
- Do not alter `RunnerDispositionService`, session persistence, SQL, or migration inventory
  unless the contract review finds an independently proven export-only dependency.
- Keep the diff limited to the barrel and focused regression artifacts.

## Validation before commit

```bash
npm run typecheck
npm run lint
npx vitest run tests/unit/workflow/WorkflowRunnerControlService.test.ts
git diff --check
```

The exact focused test may be adjusted to the repository's discovered public-barrel test
convention, but it must prove the implemented runner-control imports remain usable.

## Planned commit

```text
B0009-02: Repair Workflow barrel exports
```