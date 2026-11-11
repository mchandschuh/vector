# B0051-09 — Implement non-authoritative feature readiness

## Status

Implemented-unproven in the C9 implementation commit. `sdlc feature readiness` now verifies
exact feature/review inputs, returns deterministic blocker codes/order and exact citations,
and explicitly marks `authoritative: false`, `persistent: false`, `workflowEligible: false`,
and `finalizationAuthorized: false`. It performs no mutation or queue/lease operation.
Focused unit/static evidence passes; fresh CLI/PostgreSQL evidence remains blocked.

## Objective

Report deterministic feature prerequisites and blockers without granting authority or
mutating lifecycle state.

## Design

- Evaluate exact current feature/product/requirements and configured review/design/test
  prerequisites.
- Return `ready`, `blocked`, `incomplete`, or `stale` projection states with stable blocker
  codes, JSON Pointer paths, exact affected refs, policy/evaluator identity, and next actions.
- Reuse existing requirements/architecture/readiness policies where their inputs match;
  readiness must remain a projection and must not become a second Workflow readiness owner.
- Distinguish missing, invalid, stale, unresolved, and human-review-required conditions.
- Explicitly return `authoritative: false`, `persistent: false`, and no finalization/approval
  receipt.

## Required regressions

- complete draft with missing prerequisites;
- invalid or wrong-type exact refs;
- stale product/feature/requirement versions;
- unresolved planning issue/design/test dependency;
- human-review-required state;
- deterministic blocker ordering;
- no writes, no approval, no acceptance, no Workflow queue/lease mutation.

## Validation

- readiness evaluator matrix tests;
- authority-negative and stale-input tests;
- CLI JSON/introspection tests;
- typecheck/syntax/diff check.

## Planned commit

`B0051-C9: Add non-authoritative feature readiness`

## Evidence

- Shared focused C8/C9 suite passed 41 tests; see C8 evidence for exact command.
- `node --check modules/sdlc/src/FeatureReadinessCommands.mjs` — passed.
- `npm run typecheck -- --pretty false` and `git diff --check` — passed.