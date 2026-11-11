# Step P5A-09 — Model/provider-change procedure

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5A-09`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-05`, `P5A-07` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/05/decisions.md#P5-D6`
2. `phases/05/commands.md` (P5A-05's/P5A-07's existing grammar/status output to
   extend)
3. `phases/05/data-flows.md` (write this doc as part of step 1 if not yet present)
4. Step `P5A-07`'s `vector embeddings status`/ETA output (this procedure's
   monitoring reuses it, not a new mechanism)

## Objective

Formalize the acknowledged-major-operation re-embed-everything path: document and
implement the operator-facing procedure for changing the configured provider/model.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The model/provider-change procedure and its re-queue trigger | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Write the operator-facing procedure in `commands.md`/`data-flows.md`:
   how to change the configured provider/model, how every eligible record is
   re-queued, and how to monitor progress via `vector embeddings status`.
2. **Implementation:** Add the CLI trigger (or documented manual procedure using
   existing commands, per Design's decision) that re-queues every eligible record
   under the new provider/model.
3. **Tests/audit:** Add a fixture proving a simulated provider/model change enqueues
   every eligible record exactly once.
4. **Commit:** `P5A-09-model-change-procedure: Document and implement the model/provider change procedure`.

## Explicit non-goals for this step

Do not implement the audit matrix (P5A-10), the Phase 5A phase gate (P5A-11), or
embedding/model migration's dual-vector retention (P5B-10, which formalizes what
happens to old vectors during this procedure's re-embed window) — this row only
documents and triggers the re-queue itself.

## Definition of done

- `P5A-09` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- The simulated provider/model change fixture proves every eligible record is
  enqueued exactly once, with no duplicate or missed record.
