# B0050-02 — Support symbolic payload references

## Status

Proven in commit `83415eb`. Focused MutationPlanService evidence passes 16/16 and
typecheck passes, including nested forward/cyclic references, malformed/unknown/non-record
alias rejection before executor calls, rollback, relationships, assertions, and idempotency.

## Objective

Extend the domain-neutral mutation-plan core so every `create-record` identity is
preallocated before execution and symbolic aliases can be recursively resolved anywhere
inside record input payloads. Forward references and cycles must be valid; unknown or
malformed aliases must fail before any operation executes.

## Implementation boundary

- `src/core/mutations/contracts.ts` defines the generic symbolic reference shape;
- `src/core/mutations/MutationPlanService.ts` owns preallocation, substitution, and validation;
- `src/core/mutations/PostgresMutationPlanOperationExecutor.ts` remains a generic adapter;
- no SDLC-specific branch or module-owned storage is allowed.

## Required regressions

- payload alias substitution in nested objects and arrays;
- forward reference to a later create-record operation;
- cyclic references between two record payloads;
- unknown alias rejection before executor calls;
- malformed symbolic-reference rejection;
- existing relationship/assertion alias behavior remains unchanged;
- rollback and idempotency behavior remain unchanged.

## Evidence

Focused core unit evidence is required. PostgreSQL integration evidence is required if the
new preallocation requires persistence-specific behavior; otherwise the limitation must be
recorded explicitly.

## Planned commit

`B0050-C2: Support forward and cyclic mutation-plan payload references`
