# B0029-03 — Validation and live closure

## Required validation

```bash
npm test -- --run modules/sdlc/tests/unit/RepositoryScopedWorkItemMaterialization.test.ts \
  modules/sdlc/tests/unit/RepositoryBoundPlanningWorkflowContextProvider.test.ts \
  tests/unit/modules/AgentToolDefinitions.test.ts \
  tests/unit/modules/P9TestPlannerLiveTaskForwarding.test.ts
npx vitest run modules/sdlc/tests/unit
npm run typecheck -- --pretty false
npm run lint
npm run check:audit-manifest -- --check
npm run check:audit-matrix-coverage
git diff --check
```

The fresh provider-backed owner must prove H1/H2/H3/B1/B2/B3/B4/T1 and persist a
current-run receipt only after proposal validation and teardown pass. Private transcripts,
event logs, and temporary database state are removed after bounded classification.

## Completion evidence

- Final planner-focused suite: 34 tests passed.
- Module unit suite: 140 files / 687 tests passed.
- Typecheck, lint, syntax, manifest, matrix, and diff checks passed.
- Fresh live owner `b0029-live-final-1790746236-2880127` passed all live invariants and
  persisted a valid provider-backed current-run receipt before temporary artifact removal.

## Status

Complete.