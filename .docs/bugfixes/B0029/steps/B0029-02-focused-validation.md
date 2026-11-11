# B0029-02 — Focused validation and live classification

## Required validation

```bash
npm test -- --run \
  modules/sdlc/tests/unit/RepositoryBoundPlanningWorkflowContextProvider.test.ts \
  tests/unit/modules/P9TestPlannerLiveTaskForwarding.test.ts \
  tests/unit/modules/P9TestPlannerProvenance.test.ts
npm run typecheck -- --pretty false
node --check modules/sdlc/src/RepositoryBoundPlanningWorkflowContextProvider.mjs
node --check scripts/test/phase9_test_planner_live_test.js
git diff --check
```

If a fresh provider-backed live owner is run, it remains separate evidence. No receipt is
valid unless proposal validation, owner provenance, and teardown all pass.

## Status

Not yet validated.