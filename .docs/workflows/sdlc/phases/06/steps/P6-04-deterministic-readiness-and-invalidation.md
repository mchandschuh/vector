# Step P6-04 — Deterministic readiness and invalidation

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P6-04`. Workflow mapping: W1–W2.
Prerequisite: `P6-03` proven.

## Required reading

1. `../readiness-and-chunking.md` and `../domain-model.md`
2. `../../02/README.md` and `../../02/validation.md`
3. `../../../../workflow/workflow_module_detailed_design.md` §§6–7, 16–18

## Objective

Evaluate exact planned-commit inputs under selected policy and invalidate dispatch
eligibility when any required input changes. Deterministic hard blockers always precede
scores, attributed inference thresholds, and scheduling.

## Numbered delivery steps

1. **Design:** Fix required artifacts, selected policy precedence, hard-block order,
   attributed inference provenance/threshold/escalation, stable reason codes, input
   digest, auto-dispatch/human-question/human-approval outcomes, stale/unverifiable
   behavior, and scheduling hints.
2. **Implementation:** Add the SDLC evaluator/provider behavior and generic dirty-target
   notification seam without adding a queue.
3. **Tests/audit:** Prove hard blocks, deterministic normalization, policy provenance,
   changed requirement/decision/test/context/predecessor invalidation, no score or
   inference overriding a block, and auto-dispatch without universal human approval.
4. **Commit:** Commit focused evaluator/invalidation changes with their tests.

## Explicit non-goals

Do not implement automatic split/batch, human inbox ranking, queue rows, or leases.

## Definition of done

`P6-04` is `proven` with exact reproducible policy-selected eligibility and
blocked/stale/unverifiable results.