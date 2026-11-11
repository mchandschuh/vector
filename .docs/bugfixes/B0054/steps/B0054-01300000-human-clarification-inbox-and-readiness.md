---
schema: vector-bugfix-step/v1
bugfixId: B0054
stepUid: B0054-01300000
parentStepUid: B0054-01000000
orderKey: "01300000"
hierarchyDepth: 2
mode: composite
scopeState: pending
decompositionState: pending
---

# B0054-01300000 — Human clarification inbox and readiness

## Status

`planned`

## Objective

Make material ambiguity actionable through a bounded human decision inbox while preserving graph
context, explicit authority, answer attribution, invalidation, and deterministic reevaluation.

## In scope

- Typed planning issues and graph-before-ask classification.
- Clarification-request identity, ordering, batching, affected references, and blocked gates.
- Operator inbox visibility and the normal attributed answer path.
- Answer conflict/version checks and successor clarification records.
- Readiness invalidation and deterministic reevaluation after an answer.

## Vertical-slice endpoint

The cumulative fixture must intentionally contain a material ambiguity. It must prove:

```text
question created
  → visible in operator inbox
  → operator answer submitted through the normal path
  → answer attributed as human input
  → dependent readiness invalidated
  → deterministic reevaluation
  → requirements-ready or truthfully still blocked
```

The running agent/test driver may perform the operator action in the disposable fixture, but it
must not answer by model commentary, self-approve, or bypass the inbox command/API.

## Explicit non-goals

- No agent self-answer, silent safe default for a required human decision, or policy override.
- No broad graph retrieval because an answer is inconvenient.
- No architecture, implementation, review, or optimization claim.

## Dependencies

- B0054-01200000 requirements and acceptance foundation.
- Phase 07 human clarification and readiness contracts.
- Existing clarification-request answer/version and invalidation behavior.

## Required reading

- `/home/michael/src/personal/vector/.docs/bugfixes/B0054/README.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/07/README.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/07/audit-matrix.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/06/human-decision-inbox.md`
- `/home/michael/src/personal/vector/.docs/workflows/sdlc/phases/09/ambiguity-and-question-policy.md`

## Test/review

- Fresh operator-inbox fixture with generated IDs and exact affected references.
- Wrong-authority, stale-version, replay-conflict, duplicate-answer, and rejected-write tests.
- Read-after-answer readiness invalidation and deterministic reevaluation.
- Cumulative full-system fixture driven by an attributed operator action.
- Teardown/absence, redaction, and scoped diff checks.

## Promotion gate

Require a fresh idea-originating run with at least one required clarification. The gate fails if the
question is absent, the answer is not human-attributed, readiness is not invalidated/reevaluated,
or an agent output is treated as approval or evidence.

## Commit

This root is intentionally composite. The decomposer must replace it with independently
deliverable children, each naming one scoped B0054 commit, before implementation.
