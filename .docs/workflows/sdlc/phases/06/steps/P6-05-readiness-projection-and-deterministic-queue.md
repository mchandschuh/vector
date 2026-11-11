# Step P6-05 — Readiness projection and deterministic queue

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P6-05`. Workflow mapping: W2–W3.
Prerequisite: `P6-04` proven.

## Required reading

1. `../data-flows.md` and `../readiness-and-chunking.md`
2. `../../../../workflow/workflow_module_detailed_design.md` §§15–18, 38–41, 51–52
3. `P6-04` evidence and generic storage migration conventions

## Objective

Create generic durable dirty-target/readiness/queue projections that reconcile to an
exact SDLC readiness result and expose one deterministic dispatchable order.

## Numbered delivery steps

1. **Design:** Specify projection/table ownership, stable scheduling key/tie-breakers,
   dirty marking, reconciliation, target de-duplication, and repository/branch write
   scope exclusion. Keep semantic readiness in the domain provider.
2. **Implementation:** Add only domain-neutral core-owned persistence and Workflow
   projection/queue services; connect the SDLC provider through the public target seam.
3. **Tests/audit:** Add PostgreSQL projection/reconciliation/order integration tests,
   including stale/not-ready dequeue, duplicate prevention, restart repair, and
   read-after-rejection non-persistence.
4. **Commit:** Commit generic projection/queue changes and focused tests/audit together.

## Explicit non-goals

Do not claim a target, create a lease, execute a runner, or implement priority inference.

## Definition of done

`P6-05` is `proven` with repeatable queue ordering and reconciliation from durable state.