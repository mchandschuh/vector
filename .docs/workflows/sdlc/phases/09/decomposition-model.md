# Phase 09 Decomposition and Downstream Composition Model

## Scope boundary

Phase 09 owns progressive product discovery, requirements, architecture/system design, test planning, and materialization of exact repository-scoped work that satisfies the inputs expected by Phase 07. It does **not** create a parallel planned-commit decomposition/execution subsystem.

## Progressive decomposition

```text
product idea
  -> product boundary
  -> independently addressable requirements/criteria
  -> architecture drivers and selected decisions
  -> design-spec system/component/interface/state/failure details
  -> test strategy and test-case/test-step mappings
  -> bounded repository-scoped work-item
  -> P7 eligible-scoped-work
  -> P7 focused decomposer planned-commit proposals
  -> P7 commit-scoped design explorer / existing design-brief
  -> P6 planned-commit readiness and execution package
  -> P8 capability-matched worker / lease / restricted session
  -> host-observed candidate/test/result ingestion and independent review
```

## Decomposition rules

- Split compound epics and oversized work before planned-commit handoff.
- Preserve exact requirement/criterion/test mappings and dependency direction.
- Reject cycles rather than guessing an ordering.
- Preserve repository scope; do not force cross-repository work through the single-repository P8 path.
- Require migration/compatibility/rollback/repair/observability design before identifier/schema migration commits become ready.
- Agents may propose decomposition but cannot finalize unauthorized scope, dispatch directly, or fabricate evidence.

## Planned-commit production

P9-77 composes the existing P7 focused decomposer; P9-78 composes the existing commit-scoped design explorer plus P6 readiness. Any planned commit must therefore continue to satisfy the existing exact contract: repository/base snapshot, bounded change boundary, requirement/criterion and test/step mappings, predecessors, checkpoints, rollback boundary, execution policy, readiness inputs, and completion policy.

## Automation boundary

Once exact registered work evaluates `auto-dispatch`, existing Workflow projection/queue/lease mechanisms may route it to a capability-matched worker. Phase 09 does not introduce arbitrary queue insertion. Newly created artifacts must be registered/evaluated through the approved target/provider path; target discovery beyond the planned registered/successor paths is not silently assumed.

## P9-44 AgentWorkDefinition boundary

The adopted AgentWorkDefinition substrate is a generic Workflow composition
mechanism for future model-backed planning roles. It does not replace P7
focused decomposition, P6 readiness, or P8 execution, and P9-44 itself makes
no runtime or promotion claim.
