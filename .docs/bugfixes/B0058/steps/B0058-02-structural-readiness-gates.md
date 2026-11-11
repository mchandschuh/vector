# B0058-02 — Add reusable structural readiness gates

## Objective

Provide core structural readiness gates that fail closed on invalid exact targets/inputs
without replacing module-owned semantic readiness providers.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/README.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/.cline-iterate/prompt.md`
- `/home/michael/src/personal/vector/.docs/bugfixes/B0058/steps/B0058-01-trigger-matching-and-source-selection.md`
- `/home/michael/src/personal/vector/src/core/workflow/contracts.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowReadinessService.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowLeaseService.ts`
- `/home/michael/src/personal/vector/src/core/workflow/WorkflowReconciliationService.ts`
- Existing SDLC readiness providers under `/home/michael/src/personal/vector/modules/sdlc/src/`.

## Design

Core structural gates may verify exact target resolution, logical type, provider identity,
namespace scope, exact input resolution, freshness/current-target policy, digest/provenance
completeness, and scheduling-envelope validity. They may return `unverifiable`, `stale`, or
`blocked` with deterministic reason codes.

The module provider remains the authority for domain semantic outcomes. The composition order
must make stale/invalid structural input fail closed before queue admission, and must recheck
the final target/readiness identity during claim.

## Implement

- Add a reusable structural gate interface and core composition service.
- Refactor `WorkflowReadinessService`/reconciliation/claim revalidation to use the gates
  without duplicating target identity checks.
- Preserve exact provider/evaluator/policy/input digests and reason refs.
- Keep existing outcome compatibility until B0056's generic migration has a proven replacement.

## Test

- Missing target, wrong logical type, provider mismatch, unresolved exact input, namespace
  mismatch, stale target, invalid digest, and invalid schedule fail closed.
- A structurally valid target still requires the module semantic provider before `auto-dispatch`.
- Claim revalidation rejects changed target/input digests.
- Existing representative SDLC providers retain their expected outcomes and reason ordering.
- Run focused Workflow/AgentWork tests, typecheck, build, and applicable PostgreSQL tests.

## Review

- Confirm no core code knows `sdlc`, `habits`, `work-item`, `score`, or another module ID.
- Confirm structural gates cannot grant approval, human answers, evidence, or domain readiness.
- Confirm existing leases and idempotency remain authoritative.

## Commit

`B0058-C03: Add generic AgentWork structural readiness gates`

## Completion record

Record gate matrix, outcome compatibility, tests, database evidence, limitations, and commit
hash. Do not introduce YAML or namespace scope in this step.
