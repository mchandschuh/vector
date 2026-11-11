# Step P5A-06 — `--wait-for-embedding` flag

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5A-06`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-04`, `P5A-05` proven.

## Required reading (in order)

1. `phases/05/commands.md` (P5A-05's `vector embeddings process` grammar; extend for
   `add`/`update`'s new flag)
2. `src/commands/add.command.ts`, `src/commands/update.command.ts` (current command
   surface)
3. Step `P5A-04`'s mandatory-embedding enforcement output and Step `P5A-05`'s
   worker/claim-complete-fail loop (this flag observes their queue-row outcome, not a
   new mechanism)

## Objective

Add `--wait-for-embedding` to `add`/`update`. The default remains background/
non-blocking; the flag blocks until the queued embedding completes or fails.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The `--wait-for-embedding` flag and its poll/timeout mechanism | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Extend `commands.md` for `add`/`update`'s new flag; define the
   poll/notify mechanism used to detect completion (e.g. bounded polling of the
   queue row) and its timeout behavior.
2. **Implementation:** Add the flag to `src/commands/add.command.ts` and
   `update.command.ts`; wire the wait behavior after the normal write commits.
3. **Tests/audit:** Add a unit/integration test proving `--wait-for-embedding`
   returns only after a real completion/failure state is observed; a test proving
   the default path returns immediately regardless of embedding outcome.
4. **Commit:** `P5A-06-wait-for-embedding-flag: Add --wait-for-embedding to add and update`.

## Explicit non-goals for this step

Do not implement `vector embeddings status`/`doctor` (P5A-07) or JSONL import
reconciliation (P5A-08) — this row only adds the wait flag to `add`/`update`.

## Definition of done

- `P5A-06` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- The default (no-flag) path never blocks on embedding outcome in any fixture.
