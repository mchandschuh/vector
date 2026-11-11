# Phase 09 Readiness, Freshness, and Change Impact

## Principle

Phase 09 does not implement a new invalidation engine. It declares exact dependencies and relationship/carry policies for new semantics, then composes existing immutable successors, exact cited-input readiness, dirty projection/reconciliation, CAS, and temporal relationship behavior.

## Product-level evaluations

Before repository binding, Phase 09 may produce deterministic product-level receipts such as:

- `requirements-ready`: current product boundary, requirement/criteria, planning-issue/risk state, required authority satisfied;
- `architecture-ready`: current requirements/drivers/selected decisions/risk-security-privacy inputs satisfied;
- `design-strategy-ready`: selected architecture plus required system/component/interface/error/observability design is current;
- `test-strategy-linked`: current requirements/design/security obligations have exact planned-test mappings and the adopted P7 coverage state permits handoff.

These evaluations are readiness facts, not approval authority.

## Repository binding boundary

The first Phase 09 agentic slice is repository-bound unless P9-D04 is changed. Exact repository/branch binding materializes the repository-scoped work target required by existing Workflow/P7/P8 contracts. Repo-less deterministic discovery must not fabricate a repository or P7 eligible target.

## Downstream handoff

```text
Phase 09 product gates
  + exact repository/branch
  + exact current requirement/design/test inputs
  -> repository-scoped work-item
  -> existing P7 eligible-scoped-work evaluation/projection
  -> existing P7 focused decomposer/design explorer
  -> existing P6 planned-commit readiness
  -> existing P8 execution/review
```

Phase 09 does not add another `planned-commit-ready` authority.

## Exact freshness

Changing an upstream exact version marks only dependents that cited or semantically depend on that version stale/dirty. Presentation-only interaction profile changes do not stale semantic requirements/architecture/tests. A retained stable criterion ID across a requirement successor does not make old exact P7 mappings current. Historical artifacts remain immutable/readable.

## Change-impact examples

- boundary internal-users -> external-customers: reevaluate affected identity/security/privacy/deployment requirements, architecture, tests, and work; unrelated requirements remain current;
- local-only -> hosted: invalidate local-only architecture/design/work mappings that cite that decision;
- expired assumption: only dependent gates/work block;
- accepted human clarification: create successor semantic artifacts through approved mappings, dirty known dependent readiness, then let existing reconciliation decide queue membership;
- stale queued target: existing reconciliation removes it from active dispatch.

## P9-44 AgentWorkDefinition boundary

The adopted AgentWorkDefinition substrate does not add readiness semantics.
AgentWork discovery may register, refresh, or dirty exact targets; only the
existing `WorkflowReadinessProvider`, evaluated in the transaction-consistent
P9-49 bridge, decides dispatch readiness and queue eligibility.
