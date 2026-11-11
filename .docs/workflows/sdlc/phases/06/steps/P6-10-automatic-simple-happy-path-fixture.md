# Step P6-10 — Automatic simple happy-path fixture

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P6-10`. Workflow mapping: W1–W6 proof.
Prerequisites: `P6-03` through `P6-09` proven.

## Required reading

1. `../README.md#phase-gate`, `../todo.md`, `../audit-matrix.md`, and `../data-flows.md`
2. Every prior P6 dossier and the Phase 02 operator-audit conventions
3. `../../../../workflow/workflow_module_detailed_design.md` §§51–53, 58

## Objective
Prove automatic dispatch/candidate completion with one simple real source change and
real declared validation, plus a separate bounded validation-failure/repair fixture,
and real declared validation in fresh processes against real PostgreSQL and Git.

## Numbered delivery steps

1. **Design:** Specify a minimal policy-auto-dispatchable planned-commit fixture,
   generated identifiers, expected exact package/context/queue/lease/candidate/capture/
   ingestion receipts, candidate repair history, and teardown.
2. **Implementation:** Add a strict operator fixture and manifest entry. It must drive
   auto-dispatch → queue → claim → isolated implementor → candidate commit → actual
   validation capture/ingestion → candidate-complete without a human manually advancing
   the run; add a separate bounded failed-validation feedback/repair case.
3. **Tests/audit:** Prove agent self-claims alone do not advance candidate state; prove
   exact provenance, auto-dispatch without universal approval, `executed-not-recorded`
   recovery, immutable candidate history, bounded repair feedback, and fixture teardown.
4. **Commit:** Commit only the fixture/audit artifacts after real fresh-process evidence.

## Explicit non-goals

Do not add autonomous planning, decomposition, independent review, acceptance, or merge.

## Definition of done

`P6-10` is `proven` by its registered strict fixture and all P6 gate facts are observable.