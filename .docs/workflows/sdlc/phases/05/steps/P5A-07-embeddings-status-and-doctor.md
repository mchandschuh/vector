# Step P5A-07 — `vector embeddings status` and `doctor` hard error

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5A-07`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-05` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/05/decisions.md#P5-D6`
2. `phases/05/commands.md` (P5A-05's grammar; extend with the status command)
3. `phases/05/validation.md` (write this doc as part of step 1 if not yet present)
4. `src/commands/doctor.command.ts` (current warning-tier embedding check)
5. Step `P5A-05`'s worker/queue-row output (status reports against the same queue
   rows the worker claims)

## Objective

Add a dedicated `vector embeddings status` command reporting queue depth/throughput/
ETA; extend `doctor` with a hard-error check and a brief pointer, without conflating
"backlog exists" with "broken."

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| `vector embeddings status` command; `doctor`'s embedding-queue health check | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Extend `commands.md`/`validation.md` defining the status command's
   output shape (pending/processing/failed counts, rolling-window throughput, ETA)
   and `doctor`'s new hard-error condition (no provider configured while eligible
   records are pending) versus its existing warning-tier embedding check.
2. **Implementation:** Add `vector embeddings status`; update
   `src/commands/doctor.command.ts` to add the hard-error check and a one-line
   pointer to the status command; the rolling-window throughput calculation is
   in-memory only, per P5-D6 (no persistence required, cold-start is acceptable).
3. **Tests/audit:** Add a fixture proving `doctor` reports a hard error under the
   no-provider/pending-backlog condition; a fixture proving `vector embeddings
   status` reports an ETA that changes in response to a synthetic throughput sample.
4. **Commit:** `P5A-07-embeddings-status-and-doctor: Add embeddings status command and doctor hard error`.

## Explicit non-goals for this step

Do not implement JSONL import reconciliation (P5A-08) or the model/provider-change
procedure (P5A-09) — this row only adds observability.

## Definition of done

- `P5A-07` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- `doctor`'s new check is a hard error, not a warning, distinguishable from its
  existing embedding-provider warning-tier check.
