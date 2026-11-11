# Step P6-11 — Audit matrix and Phase 06 final gate

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P6-11`. Workflow mapping: final gate.
Prerequisites: `P6-01` through `P6-10` proven.

## Required reading

1. `../README.md#phase-gate`, `../todo.md`, and `../audit-matrix.md`
2. All prior Phase 06 dossiers and affected Phase 02 evidence
3. `../../../../workflow/workflow_module_detailed_design.md` §§57–59

## Objective

Promote only implemented audit rules and close Phase 06 only after every happy-path
invariant has fresh evidence following the final relevant change.

## Numbered delivery steps

1. **Design:** Re-read every Phase 06 row, W-series mapping, and gate criterion. Reopen
   stale or unproven prerequisites; do not reinterpret a gate to force closure.
2. **Implementation:** None. Correct any gap in its owning row and return here only
   after that row has fresh evidence.
3. **Tests/audit:** Run definitions/catalog, core/module/PostgreSQL, runner integration,
   Phase 02 regression, strict Phase 06 fixture, full suite, static, manifest/matrix,
   boundary, and documentation review.
4. **Commit:** Commit the evidence-only gate after final status/diff inspection.

## Explicit non-goals

Do not begin Phase 07 or add new implementation in this gate step.

## Definition of done

`P6-11` is `proven` only when every blocking/required Phase 06 row and gate criterion
has fresh named evidence.