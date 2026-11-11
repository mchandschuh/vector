# Step P5A-04 — Mandatory embedding enforcement

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5A-04`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-02`, `P5A-03` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/05/decisions.md#P5-D1`
2. `phases/05/persistence.md` (P5A-02's queue table contract)
3. `src/core/storage/RecordService.ts` (`create`/`update`/`createInTransaction`
   current write routes)
4. `.docs/workflows/sdlc/phases/05/README.md#current-source-reconciliation`
   (`createInTransaction` never calls `embedCommittedRecord` today)

## Objective

Ensure every write producing a `user`/`imported`-kind version reaches the embedding
queue; a missing provider is queued, not skipped; `system`/`schema` records remain
exempt.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| Mandatory-embedding write-path enforcement, gated on `record_kind` (not on any module vocabulary) | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Reconcile `RecordService.create`/`update`/`createInTransaction` (the
   compound/mutation-plan path that today never calls `embedCommittedRecord`) against
   P5-D1; define exactly where the enqueue-to-queue-table call is inserted so it fires
   from every write route, including compound/mutation-plan writes, not only the
   public `create()`/`update()` wrappers.
2. **Implementation:** Insert a queue row (via the P5A-02 table) for every eligible
   version instead of (or in addition to, during transition) the current inline
   `embedCommittedRecord` call; gate strictly on `record_kind ∈ {user, imported}`.
3. **Tests/audit:** Add a fixture proving a compound/mutation-plan write's resulting
   version reaches a queue row; a fixture proving a `system`/`schema` write never
   creates a queue row; a fixture proving a write succeeds even when no embedding
   provider is configured, leaving a durable queued row.
4. **Commit:** `P5A-04-mandatory-embedding-enforcement: Enforce mandatory embedding for user and imported records`.

## Explicit non-goals for this step

Do not implement the worker command that processes the queue (P5A-05) or the
`--wait-for-embedding` flag (P5A-06) — this row only guarantees every eligible write
reaches the queue.

## Definition of done

- `P5A-04` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- A compound/mutation-plan write and a public `create()`/`update()` write both reach a
  queue row identically; no `system`/`schema` write ever creates one.
