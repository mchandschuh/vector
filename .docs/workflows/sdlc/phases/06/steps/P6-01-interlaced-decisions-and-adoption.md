# Step P6-01 — Adopt interlaced Workflow/SDLC decisions

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P6-01`. Workflow mapping: W1–W7 boundary.
Refresh `.docs/current-task/` before changes. Prerequisite: Phase 05 closure.

## Required reading

1. `../README.md` and `../todo.md`
2. `../../../../workflow/workflow_module_detailed_design.md` §§3, 38–40, 57, 59
3. `../../02/README.md` and `.docs/decisions.md` D9
4. `.docs/long-term-planning/automation_role_pipeline_and_decomposition_lessons.md`

## Objective

Adopt the joint architecture: generic Workflow owns durable control state; SDLC is the
first target provider; selected policy chooses auto-dispatch versus human escalation;
planning may use attributed inference; deterministic final handoff validates the
finalized execution package; and the runner owns isolated execution, checkpoint capture,
automatic Phase 02 ingestion, and bounded repair feedback.

## Numbered delivery steps

1. **Design:** Reconcile W1–W7 with Phase 02 evidence and the local automation
   lessons. Record unresolved execution/transport/isolation questions rather than
   treating them as adopted behavior.
2. **Implementation:** Add a root decision/adoption registry that maps every adopted
   Phase 06 decision to generic Workflow, SDLC, runner, or Phase 02 ownership.
3. **Tests/audit:** Add a focused decision-adoption audit rejecting missing ownership,
   universal-human-approval or inference-as-authority claims, prompt-compiler-as-agent
   claims, agent self-evidence, module-private Workflow DDL, or direct agent database
   authority.
4. **Commit:** Commit only decision/adoption/audit artifacts after focused evidence.

## Explicit non-goals

Do not add runtime targets, tables, queue, leases, runner code, schemas, or roles.

## Definition of done

`P6-01` is `proven` with fresh decision-review/audit evidence and all unresolved
questions are explicit.