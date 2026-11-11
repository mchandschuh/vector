# Step P6-09 — Automatic Phase 02 ingestion and candidate completion

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P6-09`. Workflow mapping: W6 + Phase 02.
Prerequisite: `P6-08` proven.

## Required reading

1. `../data-flows.md` and `role-runners-cli.md`
2. `../../02/{README,commands,data-flows,validation}.md`
3. `../../../../workflow/workflow_module_detailed_design.md` §§32, 51–53

## Objective

Automatically ingest each runner-captured candidate/validation checkpoint as a durable
Phase 02 receipt, return policy-bounded sanitized validation feedback for repair, and
only then transition the workflow attempt to candidate completion.

## Numbered delivery steps

1. **Design:** Specify attempt-to-candidate/snapshot/run/result links, source
   idempotency, observed-versus-agent-claimed fields, validation checkpoint/feedback
   envelope, repair budget, required receipt set, candidate-complete predicate, and
   `executed-not-recorded` retry/reconciliation behavior.
2. **Implementation:** Add runner ingestion coordination and generic candidate state
   transition using existing Phase 02 public ingestion façades; return only permitted
   redacted captured failure feedback; preserve exact receipt references and reject
   incomplete/self-claimed submissions.
3. **Tests/audit:** Fault-inject capture/ingestion and prove no repeated unknown effect,
   duplicate ingestion idempotency, read-after-rejection, absent-capture rejection,
   candidate sequence preservation, repair-budget termination, and candidate-complete
   only after required durable observations.
4. **Commit:** Commit the bridge and fault/retry evidence together.

## Explicit non-goals

Do not accept or review a candidate; those are Phase 07 W7 responsibilities.

## Definition of done

`P6-09` is `proven` with automatic, truthful Phase 02 result ingestion and candidate state.