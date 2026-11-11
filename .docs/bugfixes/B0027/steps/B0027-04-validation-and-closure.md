# B0027-04 — Validate and close the bounded prompt repair

## Objective

Run final focused and strict provider-free evidence after the last source change,
inspect the scoped diff, and record any unavailable live evidence honestly.

## Required validation

```bash
npm test -- --run \
  tests/unit/core/agentTools/AgentFacadePrompt.test.ts \
  tests/unit/core/agentTools/AgentToolFacade.test.ts \
  tests/unit/runner/ClineAdapter.test.ts \
  tests/unit/runner/ClineAdapter.facade.test.ts \
  tests/unit/workflow/WorkflowAttemptManifestService.test.ts \
  --reporter=dot
npm run typecheck -- --pretty false
node --check scripts/test/phase9_selected_facade_prompt_test.js
npm run audit:phase9-selected-facade-prompt -- --strict
npm run check:audit-manifest
git diff --check
```

## Acceptance criteria

- Focused tests and strict audit pass after the final source change.
- Typecheck, syntax, and whitespace checks pass.
- B0027 status agrees with the evidence tier and any limitations.
- No provider-backed result is implied by provider-free evidence.

## Planned commit

`B0027-C4: Validate complete selected-facade prompt contract`

## Status

`proven`. Final focused, strict audit, typecheck, syntax, lint, manifest, and whitespace
checks passed. No live-provider evidence was required or claimed.
