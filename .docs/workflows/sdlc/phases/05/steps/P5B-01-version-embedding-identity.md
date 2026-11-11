# Step P5B-01 — Formalize version-embedding identity

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5B-01`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-11` proven, per `todo.md`'s "Two ordered checkpoints" section and
the "## 2. Version-embedding identity and derived documents (Phase 5B)" section
header's own prerequisite note.

## Local PostgreSQL credentials

For credentialed local PostgreSQL validation, use the repository-local environment
file `/home/michael/src/personal/vector/.env`. The relevant variables are
`VDB_POSTGRES_USER` and `VDB_POSTGRES_PASSWORD`.

Do not print, quote, copy, commit, or include either value in logs, prompts, dossiers,
event artifacts, or final reports. Use the process-local configuration procedure in
`/home/michael/src/personal/vector/docs/development-postgres.md`; map the PostgreSQL
values to the `VDB_DB_*` variables required by the application/tests only in the
child process that runs the validation command.

## Required reading (in order)

1. `.docs/workflows/sdlc/phases/05/README.md#current-source-reconciliation`
   (the already-existing `embedding_provider`/`embedding_model`/
   `embedding_dimensions`/`embedding_text_hash` columns, `001_init.sql`)
2. `phases/05/domain-model.md` (write this doc as part of step 1 if not yet present)
3. `src/core/storage/RecordService.ts` (current read/write of the embedding-identity
   columns)

## Objective

Fix the contract for the already-existing `embedding_provider`/`embedding_model`/
`embedding_dimensions`/`embedding_text_hash` columns as the durable per-version
embedding identity.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The version-embedding identity contract and any staleness-detection helper | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Write `domain-model.md`'s version-embedding identity section: what
   combination of columns uniquely identifies "this exact vector was produced by
   this exact provider/model/text-hash," and how staleness (text changed, model
   changed) is detected from existing columns without new ones.
2. **Implementation:** Add any missing read/comparison helper needed to detect
   staleness from existing columns; add no new columns unless Design finds a
   genuine gap.
3. **Tests/audit:** Add a unit test proving a changed `embedding_text_hash`
   (content/payload edited) is detected as stale against the stored identity.
4. **Commit:** `P5B-01-version-embedding-identity: Formalize version embedding identity contract`.

## Explicit non-goals for this step

Do not implement relationship-aware derived retrieval documents (P5B-02) — this row
only fixes the identity/staleness contract that P5B-02 and later rows will build on.

## Definition of done

- `P5B-01` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- The staleness-detection helper correctly flags a changed `embedding_text_hash`
  without requiring any new column.
