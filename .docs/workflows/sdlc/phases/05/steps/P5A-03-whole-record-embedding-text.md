# Step P5A-03 — Whole-record embedding-text builder

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5A-03`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-01` proven.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/05/decisions.md#P5-D2`
2. `src/core/storage/RecordService.ts` (current `buildEmbeddingText`/
   `embedCommittedRecord`, `MAX_EMBEDDING_TEXT_LENGTH`)
3. `.docs/workflows/sdlc/phases/05/README.md#current-source-reconciliation`
   (content-only gate, metadata-exclusion rationale)

## Objective

Replace the content-only gate with a builder composing content, payload, title,
summary, and tags (metadata excluded).

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The whole-record embedding-text builder | Any module-specific field-selection extension point beyond the generic default (an explicit open question per `decisions.md`, not resolved by this row) |

## Numbered delivery steps

1. **Design:** Reconcile against `RecordService.buildEmbeddingText`'s current
   content-only implementation and P5-D2; define the exact field-composition order
   and truncation rule if the combined text exceeds `MAX_EMBEDDING_TEXT_LENGTH`.
2. **Implementation:** Replace `buildEmbeddingText` and its content-only gate in
   `embedCommittedRecord` with the whole-record builder; do not change the
   `metadata`-exclusion behavior.
3. **Tests/audit:** Add a unit test proving a payload-only record (no `content`)
   produces non-empty embedding text; a unit test proving `metadata` fields never
   appear in the built text; a regression test proving an existing content-bearing
   record's text still includes content.
4. **Commit:** `P5A-03-whole-record-embedding-text: Build embedding text from the whole record`.

## Explicit non-goals for this step

Do not implement mandatory-embedding enforcement wiring (P5A-04) or the process
worker command (P5A-05) — this row only changes what text is built, not when or
whether it is embedded.

## Definition of done

- `P5A-03` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- No `metadata` field appears in the built embedding text for any fixture record.
