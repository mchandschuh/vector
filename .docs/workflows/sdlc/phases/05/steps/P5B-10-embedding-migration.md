# Step P5B-10 — Formalize embedding/model migration

## Ledger row

Owning row: [`../todo.md`](../todo.md) → `P5B-10`. Refresh
`.docs/current-task/{todo,notes,review}.md` for this step before making any change,
per [`.cline/skills/process/SKILL.md`](../../../../../../.cline/skills/process/SKILL.md).
Prerequisite: `P5A-11` proven (per `todo.md`'s "Two ordered checkpoints" section and
the Phase 5B section header's prerequisite note), and `P5A-09` proven.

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

1. `phases/05/data-flows.md` (extend with this row's own new section; reconcile
   against P5A-09's existing model-change-procedure flow and P5B-02's derived-
   document invalidation flow)
2. `.docs/workflows/sdlc/sdlc_deep_research.md#18.5` "Migration implications" (keep
   old and new indexes during evaluation)
3. Step `P5A-09`'s re-embed procedure output (this row formalizes what happens to
   the old vector during that procedure's re-embed window, not a new re-queue
   mechanism)

## Objective

Old and new indexes/vectors must coexist during an evaluation window; search can
compare them.

## Non-negotiable boundary for this step

| Core owns | Module owns |
| --- | --- |
| The dual-vector-retention (or equivalent) mechanism | Nothing new in this step |

## Numbered delivery steps

1. **Design:** Write `data-flows.md`'s migration flow: how a record's prior vector
   is retained (or how comparison is done) while its new vector is being computed by
   the P5A-09 re-embed procedure; define when the old vector is finally discarded.
2. **Implementation:** Add the dual-vector-retention or equivalent mechanism Design
   specifies.
3. **Tests/audit:** Add a fixture proving search results remain available (using the
   old vector) for a record still awaiting its new vector during an active
   migration, per §18.5's "keep old and new indexes during evaluation."
4. **Commit:** `P5B-10-embedding-migration: Formalize embedding and model migration`.

## Explicit non-goals for this step

Do not implement the retrieval evaluation runner (P5B-11) or retrieval safety
enforcement (P5B-12) — this row only formalizes the old/new vector coexistence
mechanism during a model/provider change.

## Definition of done

- `P5B-10` in `phases/05/todo.md` is checked and `proven` with fresh named evidence.
- `.docs/current-task/review.md` has a passing finding for this step.
- Search remains available (via the old vector) for a record still awaiting its new
  vector during an active migration, per the fixture.
