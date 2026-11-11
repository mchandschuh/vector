# Phase 06 Implementation Steps — Interlaced Workflow Happy Path

This directory turns each row of [../todo.md](../todo.md) into a standalone,
agent-executable prompt. `todo.md` is authoritative: a step file executes only its
owning row and cited contracts. If a prompt conflicts with the ledger, correct the
prompt before implementation.

## Dossier requirement

Before starting any step, refresh `.docs/current-task/{todo,notes,review}.md` per
[`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
An item is not `proven` until its final relevant change has fresh named evidence and
the dossier review gate passes.

## Interlaced ownership

`../todo.md` owns delivery order and evidence for the first SDLC reference case.
[Workflow detailed design](../../../../workflow/workflow_module_detailed_design.md) is
the generic architecture source. Each step names its Workflow W-series mapping. A
generic capability must remain usable by future domain modules without SDLC-specific
branches, tables, or vocabulary.

## Execution order

| Order | Step | Workflow mapping | Depends on |
| --- | --- | --- | --- |
| 1 | [P6-01](./P6-01-interlaced-decisions-and-adoption.md) | W1–W7 boundary | Phase 05 closure |
| 2 | [P6-02](./P6-02-contract-reconciliation-and-closed-contracts.md) | Foundation | P6-01 |
| 3 | [P6-03](./P6-03-workflow-target-and-planned-commit-provider.md) | W1 | P6-01, P6-02 |
| 4 | [P6-04](./P6-04-deterministic-readiness-and-invalidation.md) | W1–W2 | P6-03 |
| 5 | [P6-05](./P6-05-readiness-projection-and-deterministic-queue.md) | W2–W3 | P6-04 |
| 6 | [P6-06](./P6-06-attempts-claims-and-leases.md) | W4 | P6-05 |
| 7 | [P6-07](./P6-07-deterministic-context-bundle-compilation.md) | W5 | P6-04, P6-06 |
| 8 | [P6-08](./P6-08-isolated-runner-and-observed-capture.md) | W6 | P6-06, P6-07 |
| 9 | [P6-09](./P6-09-automatic-phase2-ingestion-and-candidate-completion.md) | W6 + Phase 02 | P6-08 |
| 10 | [P6-10](./P6-10-automatic-simple-happy-path-fixture.md) | W1–W6 proof | P6-03 through P6-09 |
| 11 | [P6-11](./P6-11-audit-matrix-and-phase-gate.md) | Final gate | P6-01 through P6-10 |

## Boundary reminders

- **Agent result:** untrusted structured observation.
- **Runner capture:** independently observed Git/build/test fact.
- **Phase 02 ingestion:** durable observation/receipt.
- **Evidence/review policy:** proof eligibility and, later, acceptance.
- **Planning/package synthesis:** may use attributed inference before finalization.
- **Final-handoff compiler:** deterministic validator/renderer, not an agent role.
- **Implementor:** may use only runner-mediated tools in its assigned isolated
  workspace; it has no direct Vector/PostgreSQL authority.

No module may own private DDL. Generic Workflow storage belongs in core-owned,
domain-neutral numbered migrations with replay and compatibility evidence.