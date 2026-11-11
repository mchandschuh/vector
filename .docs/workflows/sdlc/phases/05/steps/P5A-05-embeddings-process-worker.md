# Step P5A-05 — `vector embeddings process` worker command

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5A-05`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-02`, `P5A-04` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/05/decisions.md#P5-D4`, `#P5-D5`
2. `phases/05/persistence.md` (P5A-02's queue table's claim query contract)
3. `phases/05/commands.md` (write this doc as part of step 1 if not yet present)
4. Step `P5A-04`'s mandatory-embedding enforcement output (this worker consumes the
   queue rows P5A-04 guarantees exist)

## Objective

Add a worker command that claims pending/retry-eligible rows, embeds them, and writes
completed/failed outcomes back, safely under concurrent invocation.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| `vector embeddings process` command, its core service, and the claim/embed/write-outcome loop with bounded-retry-with-backoff | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Write `commands.md`'s `vector embeddings process` grammar:
   global-by-default scope, `--namespace <name>` (repeatable) to narrow, and the
   claim/complete/fail transaction shape reusing P5A-02's claim query.
2. **Implementation:** Add the command, its core service, and the claim/embed/
   write-outcome loop, applying P5-D4's bounded-retry-with-backoff policy on
   failure.
3. **Tests/audit:** Add `tests/integration/embeddingQueue.integration.test.ts` (real
   PostgreSQL) proving: a pending row is claimed and completes; a rigged failure
   retries with observable backoff and reaches terminal `failed` after its bound;
   two concurrent worker processes against a shared backlog never double-process a
   row (P5-D5); a `--namespace`-scoped run only claims that namespace's rows.
4. **Commit:** `P5A-05-embeddings-process-worker: Add embeddings process worker command`.

## Explicit non-goals for this step

Do not implement `--wait-for-embedding` (P5A-06) or `vector embeddings status`/
`doctor` (P5A-07) — this row only adds the worker command itself.

## Definition of done

- `P5A-05` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- The two-concurrent-worker fixture proves the claimed-row count across both
  processes equals the queue depth exactly once each, with no duplicate completion
  writes.
