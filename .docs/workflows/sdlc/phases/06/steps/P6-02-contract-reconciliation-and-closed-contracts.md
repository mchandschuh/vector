# Step P6-02 — Reconcile seams and publish closed contracts

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P6-02`. Workflow mapping: foundation.
Prerequisite: `P6-01` proven.

## Required reading

1. `../README.md`, `../todo.md`, `domain-model.md`, `role-runners-cli.md`, and `data-flows.md`
2. `../../02/{README,interfaces,commands,data-flows,validation}.md`
3. `../../../../workflow/workflow_module_detailed_design.md` §§5–7, 20–26, 38–40
4. `automation/README.md` and the automation lessons in `.docs/long-term-planning/`

## Objective

Publish closed contracts for target/provider, readiness, queue/lease, context bundle,
runner request/result, observed capture, and candidate completion. Reconcile current
CLI/library seams and identify each generic core migration/API requirement.

## Numbered delivery steps

1. **Design:** Map every contract field to its owner and existing Phase 02 seam;
   separate durable operational state from immutable knowledge/evidence records.
2. **Implementation:** Add closed schema/interface/receipt/error documentation and
   capability availability rules. Specify deterministic versus inferred fields.
3. **Tests/audit:** Add definition/static-boundary checks for closed contracts,
   no-SDLC-in-core generic interfaces, no direct module transaction access, and no
   runtime availability claim before registration.
4. **Commit:** Commit only reconciled contracts and their focused audit metadata.

## Explicit non-goals

Do not create database tables, register commands, start a service, or execute an agent.

## Definition of done

`P6-02` is `proven` with a complete owner/seam map and closed first-slice contracts.