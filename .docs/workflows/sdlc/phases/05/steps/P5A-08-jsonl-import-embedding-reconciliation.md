# Step P5A-08 — JSONL import embedding reconciliation

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5A-08`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-04` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/05/decisions.md#P5-D1`
2. `src/core/storage/JsonlTransferService.ts` (current pass-through behavior)
3. `phases/05/persistence.md` (P5A-02's queue table contract, for inserting a queue
   row post-import)
4. Step `P5A-04`'s mandatory-embedding gate (the `record_kind ∈ {user, imported}` gate
   this row must reuse, not reimplement)

## Objective

Reconcile JSONL import with mandatory embedding: trust a declared provider/model;
enqueue on mismatch/absence without blocking import.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| JSONL import's post-import mandatory-embedding reconciliation | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Reconcile `JsonlTransferService`'s current pass-through of
   `embedding_state`/`embedding_provider`/`embedding_model` against P5-D1; define
   the exact mismatch condition (declared model/provider differs from the currently
   configured one, or is absent) that triggers an enqueue.
2. **Implementation:** After import, for each `user`/`imported`-kind row whose
   declared provider/model doesn't match (or is missing), insert a queue row
   (P5A-02) instead of trusting the imported `embedding_state` as final; leave a
   matching declared-and-current row untouched.
3. **Tests/audit:** Add a fixture proving an imported row with a matching declared
   provider/model is not re-queued; a fixture proving a mismatched or absent
   declaration is enqueued and import still completes without blocking.
4. **Commit:** `P5A-08-jsonl-import-embedding-reconciliation: Reconcile JSONL import with mandatory embedding`.

## Explicit non-goals for this step

Do not implement the audit matrix (P5A-10) or the Phase 5A phase gate (P5A-11) — this
row only reconciles import behavior with the mandatory-embedding gate.

## Definition of done

- `P5A-08` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- Import never blocks on the enqueue decision for a mismatched/absent declaration.
