# B0005-02 — Align workflow and clarification trace renderers

## Contract

Apply B0005-01 policy semantics to `ClineAdapter` and `AgentClarificationService` trace
previews. Do not change adapter validation, host authority, tool output validation, or
clarification persistence.

## Evidence

- focused adapter and clarification tests prove safe/verbose behavior;
- secret-like values remain absent in both modes.

## Status

Proven. `npx vitest run tests/unit/runner/ClineAdapter.test.ts
modules/sdlc/tests/unit/AgentClarificationService.test.ts --reporter=dot` passed 32 tests. The
adapter test retains schema/input-size enforcement while proving verbose tool source visibility;
the clarification test proves human-only persistence behavior remains unchanged.